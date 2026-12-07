import {
  ApprovalStatus,
  AttendanceSource,
  AttendanceStatus,
  CalendarDayType,
  CompOffGrantUnit,
  EmploymentStatus,
  LeaveApplicationStatus,
  OvertimeCompensationMode,
  OvertimeSource,
  PayrollPeriodStatus,
  Prisma,
} from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { ApiError } from "@/lib/http";
import {
  AuthContext,
  canApproveForEmployee,
  canViewEmployeeAttendanceOrLeave,
  hasPermission,
  PERMISSIONS,
} from "@/lib/rbac";
import { recordAuditLog } from "@/lib/audit";
import { createNotification } from "@/lib/notifications";
import {
  enumerateDateStrings,
  formatDateOnly,
  getZonedParts,
  toDateOnly,
  zonedDateTimeToUtc,
} from "@/lib/timezone";
import {
  evaluateCheckIn,
  evaluateCheckOut,
  ShiftRuleConfig,
} from "@/modules/attendance/attendance.calculator";
import {
  CalendarOverrideEntry,
  getMonthCalendarInfo,
  isScheduledWorkingDay,
  round2,
  summarizeMonthlyAttendance,
} from "@/modules/payroll/payroll.calculator";

export async function getShiftRuleForEmployee(
  companyId: string,
  employeeId: string,
  targetDateIso?: string
): Promise<{
  shiftId: string | null;
  shiftName: string;
  shiftSource: "EMPLOYEE" | "DEPARTMENT" | "COMPANY_DEFAULT";
  config: ShiftRuleConfig;
  wfhEnabled: boolean;
}> {
  const [company, employee, defaultShift] = await Promise.all([
    prisma.companySettings.findUniqueOrThrow({ where: { id: companyId } }),
    prisma.employee.findUnique({
      where: { id: employeeId },
      include: {
        shift: true,
        department: {
          include: { defaultShift: true },
        },
      },
    }),
    prisma.shift.findFirst({
      where: { companyId, isDefault: true, isActive: true },
    }),
  ]);

  const checkIso = targetDateIso ?? getZonedParts(new Date(), company.timezone).isoDate;
  const companyWorkingDays = Array.isArray(company.workingDaysJson)
    ? (company.workingDaysJson as number[])
    : [1, 2, 3, 4, 5];

  // Priority: Individual employee shift > Department shift > Company default shift
  let shift = defaultShift;
  let shiftSource: "EMPLOYEE" | "DEPARTMENT" | "COMPANY_DEFAULT" = "COMPANY_DEFAULT";

  const empShiftActive =
    employee?.shift &&
    employee.shift.isActive &&
    (!employee.shiftEffectiveFrom || formatDateOnly(employee.shiftEffectiveFrom) <= checkIso);

  const deptShiftActive =
    employee?.department?.defaultShift &&
    employee.department.defaultShift.isActive &&
    (!employee.department.shiftEffectiveFrom ||
      formatDateOnly(employee.department.shiftEffectiveFrom) <= checkIso);

  if (empShiftActive && employee?.shift) {
    shift = employee.shift;
    shiftSource = "EMPLOYEE";
  } else if (deptShiftActive && employee?.department?.defaultShift) {
    shift = employee.department.defaultShift;
    shiftSource = "DEPARTMENT";
  }

  const workingDays =
    shift?.workingDaysJson && Array.isArray(shift.workingDaysJson)
      ? (shift.workingDaysJson as number[])
      : companyWorkingDays;

  const config: ShiftRuleConfig = {
    startTime: shift?.startTime ?? "09:30",
    endTime: shift?.endTime ?? "18:30",
    breakDurationMinutes: shift?.breakDurationMinutes ?? 60,
    regularWorkingHours: shift ? Number(shift.regularWorkingHours) : 9,
    workingDays,
    graceMinutes: shift?.graceMinutes ?? company.gracePeriodMinutes,
    earlyDepartureGraceMinutes: company.earlyDepartureGraceMinutes,
    halfDayMinutes: shift?.halfDayMinutes ?? Math.round(Number(company.halfDayThresholdHours) * 60),
    fullDayMinutes: shift?.fullDayMinutes ?? Math.round(Number(company.fullDayThresholdHours) * 60),
    overtimeThresholdMinutes: company.overtimeThresholdMins,
    timezone: company.timezone,
  };

  return {
    shiftId: shift?.id ?? null,
    shiftName: shift?.name ?? "Default Shift",
    shiftSource,
    config,
    wfhEnabled: company.wfhEnabled,
  };
}

async function checkOffDayForDate(
  companyId: string,
  dateIso: string,
  workingDays: number[]
): Promise<{ isOffDay: boolean; offDayType: "HOLIDAY" | "WEEKLY_OFF" | null }> {
  const holiday = await prisma.holiday.findUnique({
    where: {
      companyId_holidayDate: {
        companyId,
        holidayDate: toDateOnly(dateIso),
      },
    },
  });
  const overrides = new Map<string, CalendarOverrideEntry>();
  if (holiday) {
    overrides.set(dateIso, {
      dateIso,
      dayType: holiday.dayType,
      isOptional: holiday.isOptional,
    });
  }
  const dayMeta = isScheduledWorkingDay(dateIso, workingDays, overrides);
  if (dayMeta.isHoliday) return { isOffDay: true, offDayType: "HOLIDAY" };
  if (dayMeta.isWeeklyOff) return { isOffDay: true, offDayType: "WEEKLY_OFF" };
  return { isOffDay: false, offDayType: null };
}

async function syncAutoDetectedOvertime(
  tx: Prisma.TransactionClient,
  params: {
    companyId: string;
    employeeId: string;
    attendanceRecordId: string;
    workDate: Date;
    overtimeMinutes: number;
    isOffDayWork: boolean;
    offDayType: string | null;
    reportingManagerUserId?: string | null;
    employeeName: string;
  }
) {
  if (params.overtimeMinutes <= 0) return;

  const existingAuto = await tx.overtimeRecord.findFirst({
    where: {
      attendanceRecordId: params.attendanceRecordId,
      sourceType: OvertimeSource.AUTO_DETECTED,
    },
  });

  const reason = params.isOffDayWork
    ? `Worked on ${params.offDayType === "HOLIDAY" ? "Holiday" : "Weekly Off"}`
    : "Auto-detected overtime beyond fixed shift end time";

  if (existingAuto) {
    if (existingAuto.status === ApprovalStatus.PENDING) {
      await tx.overtimeRecord.update({
        where: { id: existingAuto.id },
        data: {
          extraMinutes: params.overtimeMinutes,
          isOffDayWork: params.isOffDayWork,
          offDayType: params.offDayType,
          reason,
        },
      });
    }
    return;
  }

  await tx.overtimeRecord.create({
    data: {
      companyId: params.companyId,
      employeeId: params.employeeId,
      attendanceRecordId: params.attendanceRecordId,
      workDate: params.workDate,
      extraMinutes: params.overtimeMinutes,
      sourceType: OvertimeSource.AUTO_DETECTED,
      compensationMode: OvertimeCompensationMode.PAYROLL_OT,
      isOffDayWork: params.isOffDayWork,
      offDayType: params.offDayType,
      reason,
      status: ApprovalStatus.PENDING,
    },
  });

  if (params.reportingManagerUserId) {
    await createNotification(
      {
        companyId: params.companyId,
        userId: params.reportingManagerUserId,
        category: "OVERTIME",
        title: params.isOffDayWork
          ? "Holiday / Weekly-Off Work Pending Review"
          : "Overtime Detected — Pending Approval",
        body: `${params.employeeName} logged ${params.overtimeMinutes} mins extra work on ${formatDateOnly(params.workDate)}.`,
        actionUrl: "/attendance/overtime",
      },
      tx
    );
  }
}

export async function performPunch(
  ctx: AuthContext,
  action: "CHECK_IN" | "CHECK_OUT",
  isWfh: boolean,
  notes: string | undefined,
  ipAddress: string | null
) {
  if (!ctx.employeeId) {
    throw new ApiError(400, "No employee profile linked to this account");
  }

  const { shiftId, config, wfhEnabled } = await getShiftRuleForEmployee(
    ctx.companyId,
    ctx.employeeId
  );

  if (isWfh && !wfhEnabled) {
    throw new ApiError(400, "Work from home check-in is disabled by company policy");
  }

  const now = new Date();
  const todayIso = getZonedParts(now, config.timezone).isoDate;
  const todayDate = toDateOnly(todayIso);

  const existing = await prisma.attendanceRecord.findUnique({
    where: {
      employeeId_attendanceDate: {
        employeeId: ctx.employeeId,
        attendanceDate: todayDate,
      },
    },
  });

  if (action === "CHECK_IN") {
    if (existing?.checkInAt) {
      throw new ApiError(409, "You have already checked in today");
    }

    const evalIn = evaluateCheckIn(now, config, isWfh);

    const record = await prisma.$transaction(async (tx) => {
      const saved = existing
        ? await tx.attendanceRecord.update({
            where: { id: existing.id },
            data: {
              shiftId,
              status: evalIn.initialStatus,
              checkInAt: now,
              originalCheckInAt: existing.originalCheckInAt ?? now,
              lateMinutes: evalIn.lateMinutes,
              isWfh,
              source: AttendanceSource.WEB,
              notes: notes ?? existing.notes,
            },
          })
        : await tx.attendanceRecord.create({
            data: {
              companyId: ctx.companyId,
              employeeId: ctx.employeeId!,
              attendanceDate: todayDate,
              shiftId,
              status: evalIn.initialStatus,
              checkInAt: now,
              originalCheckInAt: now,
              lateMinutes: evalIn.lateMinutes,
              isWfh,
              source: AttendanceSource.WEB,
              notes: notes ?? null,
            },
          });

      if (evalIn.lateMinutes > 0) {
        await createNotification(
          {
            companyId: ctx.companyId,
            userId: ctx.userId,
            category: "ATTENDANCE",
            title: "Late Check-In Recorded",
            body: `You checked in ${evalIn.lateMinutes} minute(s) after shift start + ${config.graceMinutes}m grace period.`,
            actionUrl: "/attendance",
          },
          tx
        );
      }

      await recordAuditLog(
        {
          companyId: ctx.companyId,
          actorUserId: ctx.userId,
          action: "ATTENDANCE_CHECK_IN",
          entityType: "AttendanceRecord",
          entityId: saved.id,
          after: { checkInAt: now.toISOString(), status: saved.status, isWfh },
          ipAddress,
        },
        tx
      );

      return saved;
    });

    return record;
  }

  // CHECK_OUT
  if (!existing || !existing.checkInAt) {
    throw new ApiError(400, "Cannot check out before checking in today");
  }
  if (existing.checkOutAt) {
    throw new ApiError(409, "You have already checked out today");
  }

  const offDay = await checkOffDayForDate(ctx.companyId, todayIso, config.workingDays);
  const evalOut = evaluateCheckOut(existing.checkInAt, now, config, existing.isWfh, {
    isOffDay: offDay.isOffDay,
  });

  const empInfo = await prisma.employee.findUnique({
    where: { id: ctx.employeeId },
    include: { reportingManager: { select: { userId: true } } },
  });

  const updated = await prisma.$transaction(async (tx) => {
    const saved = await tx.attendanceRecord.update({
      where: { id: existing.id },
      data: {
        checkOutAt: now,
        originalCheckOutAt: existing.originalCheckOutAt ?? now,
        workedMinutes: evalOut.workedMinutes,
        earlyDepartureMinutes: evalOut.earlyDepartureMinutes,
        overtimeMinutes: evalOut.overtimeMinutes,
        status: evalOut.finalStatus,
        notes: notes ?? existing.notes,
      },
    });

    await syncAutoDetectedOvertime(tx, {
      companyId: ctx.companyId,
      employeeId: ctx.employeeId!,
      attendanceRecordId: saved.id,
      workDate: saved.attendanceDate,
      overtimeMinutes: evalOut.overtimeMinutes,
      isOffDayWork: offDay.isOffDay,
      offDayType: offDay.offDayType,
      reportingManagerUserId: empInfo?.reportingManager?.userId,
      employeeName: ctx.fullName,
    });

    await recordAuditLog(
      {
        companyId: ctx.companyId,
        actorUserId: ctx.userId,
        action: "ATTENDANCE_CHECK_OUT",
        entityType: "AttendanceRecord",
        entityId: saved.id,
        after: {
          checkOutAt: now.toISOString(),
          workedMinutes: evalOut.workedMinutes,
          earlyDepartureMinutes: evalOut.earlyDepartureMinutes,
          overtimeMinutes: evalOut.overtimeMinutes,
          status: evalOut.finalStatus,
        },
        ipAddress,
      },
      tx
    );

    return saved;
  });

  return updated;
}

export async function listAttendanceRecords(
  ctx: AuthContext,
  params: { employeeId?: string; startDate?: string; endDate?: string; teamOnly?: boolean }
) {
  let targetEmployeeFilter: Prisma.AttendanceRecordWhereInput = {};

  if (params.employeeId) {
    if (!canViewEmployeeAttendanceOrLeave(ctx, params.employeeId)) {
      throw new ApiError(403, "Forbidden: cannot view attendance for this employee");
    }
    targetEmployeeFilter = { employeeId: params.employeeId };
  } else if (params.teamOnly) {
    if (hasPermission(ctx, PERMISSIONS.ATTENDANCE_READ_ALL)) {
      targetEmployeeFilter = {};
    } else if (hasPermission(ctx, PERMISSIONS.ATTENDANCE_READ_TEAM)) {
      targetEmployeeFilter = { employeeId: { in: ctx.directReportIds } };
    } else {
      throw new ApiError(403, "Forbidden: team attendance access denied");
    }
  } else {
    if (!ctx.employeeId) {
      throw new ApiError(400, "No employee profile linked");
    }
    targetEmployeeFilter = { employeeId: ctx.employeeId };
  }

  return prisma.attendanceRecord.findMany({
    where: {
      companyId: ctx.companyId,
      ...targetEmployeeFilter,
      ...(params.startDate || params.endDate
        ? {
            attendanceDate: {
              ...(params.startDate ? { gte: toDateOnly(params.startDate) } : {}),
              ...(params.endDate ? { lte: toDateOnly(params.endDate) } : {}),
            },
          }
        : {}),
    },
    include: {
      employee: {
        select: {
          id: true,
          employeeCode: true,
          firstName: true,
          lastName: true,
          department: { select: { name: true } },
        },
      },
      shift: { select: { name: true, startTime: true, endTime: true } },
    },
    orderBy: [{ attendanceDate: "desc" }],
    take: 200,
  });
}

export async function submitAttendanceCorrection(
  ctx: AuthContext,
  input: {
    attendanceDate: string;
    requestedCheckInAt?: string | null;
    requestedCheckOutAt?: string | null;
    reason: string;
  },
  ipAddress: string | null
) {
  if (!ctx.employeeId) {
    throw new ApiError(400, "No employee profile linked");
  }

  const targetDate = toDateOnly(input.attendanceDate);
  const { shiftId } = await getShiftRuleForEmployee(ctx.companyId, ctx.employeeId);

  const employee = await prisma.employee.findUnique({
    where: { id: ctx.employeeId },
    include: { reportingManager: { select: { userId: true } } },
  });

  const result = await prisma.$transaction(async (tx) => {
    let attRecord = await tx.attendanceRecord.findUnique({
      where: {
        employeeId_attendanceDate: {
          employeeId: ctx.employeeId!,
          attendanceDate: targetDate,
        },
      },
    });

    if (!attRecord) {
      attRecord = await tx.attendanceRecord.create({
        data: {
          companyId: ctx.companyId,
          employeeId: ctx.employeeId!,
          attendanceDate: targetDate,
          shiftId,
          status: AttendanceStatus.MISSED_PUNCH,
          source: AttendanceSource.SYSTEM,
        },
      });
    }

    const pendingCount = await tx.attendanceCorrection.count({
      where: { attendanceRecordId: attRecord.id, status: ApprovalStatus.PENDING },
    });
    if (pendingCount > 0) {
      throw new ApiError(409, "A pending correction request already exists for this date");
    }

    const correction = await tx.attendanceCorrection.create({
      data: {
        attendanceRecordId: attRecord.id,
        employeeId: ctx.employeeId!,
        requestedCheckInAt: input.requestedCheckInAt ? new Date(input.requestedCheckInAt) : null,
        requestedCheckOutAt: input.requestedCheckOutAt ? new Date(input.requestedCheckOutAt) : null,
        reason: input.reason,
        status: ApprovalStatus.PENDING,
      },
    });

    if (employee?.reportingManager?.userId) {
      await createNotification(
        {
          companyId: ctx.companyId,
          userId: employee.reportingManager.userId,
          category: "ATTENDANCE_CORRECTION",
          title: "Attendance Correction Requested",
          body: `${ctx.fullName} requested an attendance correction for ${input.attendanceDate}.`,
          actionUrl: "/attendance/corrections",
        },
        tx
      );
    }

    await recordAuditLog(
      {
        companyId: ctx.companyId,
        actorUserId: ctx.userId,
        action: "ATTENDANCE_CORRECTION_SUBMITTED",
        entityType: "AttendanceCorrection",
        entityId: correction.id,
        after: input,
        ipAddress,
      },
      tx
    );

    return correction;
  });

  return result;
}

export async function reviewAttendanceCorrection(
  ctx: AuthContext,
  correctionId: string,
  decision: "APPROVED" | "REJECTED",
  comment: string | undefined,
  ipAddress: string | null
) {
  const correction = await prisma.attendanceCorrection.findUnique({
    where: { id: correctionId },
    include: {
      attendanceRecord: true,
      employee: {
        select: {
          id: true,
          userId: true,
          companyId: true,
          firstName: true,
          lastName: true,
          reportingManager: { select: { userId: true } },
        },
      },
    },
  });

  if (!correction || correction.employee.companyId !== ctx.companyId) {
    throw new ApiError(404, "Correction request not found");
  }
  if (correction.status !== ApprovalStatus.PENDING) {
    throw new ApiError(400, "Only pending correction requests can be reviewed");
  }
  if (
    !canApproveForEmployee(
      ctx,
      correction.employeeId,
      PERMISSIONS.ATTENDANCE_MANAGE_ALL,
      PERMISSIONS.ATTENDANCE_APPROVE_TEAM
    )
  ) {
    throw new ApiError(403, "Forbidden: you cannot approve or reject this correction");
  }

  const attDateIso = formatDateOnly(correction.attendanceRecord.attendanceDate);
  const { config } = await getShiftRuleForEmployee(
    ctx.companyId,
    correction.employeeId,
    attDateIso
  );
  const offDay = await checkOffDayForDate(ctx.companyId, attDateIso, config.workingDays);

  const updated = await prisma.$transaction(async (tx) => {
    const rev = await tx.attendanceCorrection.update({
      where: { id: correction.id },
      data: {
        status: decision === "APPROVED" ? ApprovalStatus.APPROVED : ApprovalStatus.REJECTED,
        reviewedByUserId: ctx.userId,
        reviewedAt: new Date(),
        reviewComment: comment ?? null,
      },
    });

    if (decision === "APPROVED") {
      const rec = correction.attendanceRecord;
      const effectiveIn = correction.requestedCheckInAt ?? rec.checkInAt;
      const effectiveOut = correction.requestedCheckOutAt ?? rec.checkOutAt;

      let status = rec.status;
      let lateMinutes = rec.lateMinutes;
      let earlyDepartureMinutes = rec.earlyDepartureMinutes;
      let workedMinutes = rec.workedMinutes;
      let overtimeMinutes = rec.overtimeMinutes;

      if (effectiveIn && effectiveOut) {
        const evalOut = evaluateCheckOut(effectiveIn, effectiveOut, config, rec.isWfh, {
          isOffDay: offDay.isOffDay,
        });
        const evalIn = evaluateCheckIn(effectiveIn, config, rec.isWfh);
        status = evalOut.finalStatus;
        lateMinutes = offDay.isOffDay ? 0 : evalIn.lateMinutes;
        earlyDepartureMinutes = evalOut.earlyDepartureMinutes;
        workedMinutes = evalOut.workedMinutes;
        overtimeMinutes = evalOut.overtimeMinutes;
      } else if (effectiveIn) {
        const evalIn = evaluateCheckIn(effectiveIn, config, rec.isWfh);
        status = evalIn.initialStatus;
        lateMinutes = offDay.isOffDay ? 0 : evalIn.lateMinutes;
      }

      await tx.attendanceRecord.update({
        where: { id: rec.id },
        data: {
          checkInAt: effectiveIn,
          checkOutAt: effectiveOut,
          // originalCheckInAt and originalCheckOutAt intentionally preserved untouched
          lateMinutes,
          earlyDepartureMinutes,
          workedMinutes,
          overtimeMinutes,
          status,
          source: AttendanceSource.CORRECTION,
        },
      });

      await syncAutoDetectedOvertime(tx, {
        companyId: ctx.companyId,
        employeeId: correction.employeeId,
        attendanceRecordId: rec.id,
        workDate: rec.attendanceDate,
        overtimeMinutes,
        isOffDayWork: offDay.isOffDay,
        offDayType: offDay.offDayType,
        reportingManagerUserId: correction.employee.reportingManager?.userId,
        employeeName: `${correction.employee.firstName} ${correction.employee.lastName}`,
      });
    }

    await createNotification(
      {
        companyId: ctx.companyId,
        userId: correction.employee.userId,
        category: "ATTENDANCE_CORRECTION",
        title: `Attendance Correction ${decision === "APPROVED" ? "Approved" : "Rejected"}`,
        body: comment
          ? `Your correction request was ${decision.toLowerCase()}: ${comment}`
          : `Your correction request was ${decision.toLowerCase()}.`,
        actionUrl: "/attendance/corrections",
      },
      tx
    );

    await recordAuditLog(
      {
        companyId: ctx.companyId,
        actorUserId: ctx.userId,
        action: `ATTENDANCE_CORRECTION_${decision}`,
        entityType: "AttendanceCorrection",
        entityId: correction.id,
        after: { decision, comment },
        ipAddress,
      },
      tx
    );

    return rev;
  });

  return updated;
}

export async function submitOvertime(
  ctx: AuthContext,
  input: {
    workDate: string;
    extraMinutes: number;
    compensationMode: OvertimeCompensationMode;
    reason: string;
  },
  ipAddress: string | null
) {
  if (!ctx.employeeId) {
    throw new ApiError(400, "No employee profile linked");
  }

  const workDate = toDateOnly(input.workDate);
  const att = await prisma.attendanceRecord.findUnique({
    where: {
      employeeId_attendanceDate: {
        employeeId: ctx.employeeId,
        attendanceDate: workDate,
      },
    },
  });

  const employee = await prisma.employee.findUnique({
    where: { id: ctx.employeeId },
    include: { reportingManager: { select: { userId: true } } },
  });

  return prisma.$transaction(async (tx) => {
    const ot = await tx.overtimeRecord.create({
      data: {
        companyId: ctx.companyId,
        employeeId: ctx.employeeId!,
        attendanceRecordId: att?.id ?? null,
        workDate,
        extraMinutes: input.extraMinutes,
        compensationMode: input.compensationMode,
        reason: input.reason,
        status: ApprovalStatus.PENDING,
      },
    });

    if (employee?.reportingManager?.userId) {
      await createNotification(
        {
          companyId: ctx.companyId,
          userId: employee.reportingManager.userId,
          category: "OVERTIME",
          title: "Overtime Approval Requested",
          body: `${ctx.fullName} submitted ${input.extraMinutes} mins overtime for ${input.workDate}.`,
          actionUrl: "/attendance/overtime",
        },
        tx
      );
    }

    await recordAuditLog(
      {
        companyId: ctx.companyId,
        actorUserId: ctx.userId,
        action: "OVERTIME_SUBMITTED",
        entityType: "OvertimeRecord",
        entityId: ot.id,
        after: input,
        ipAddress,
      },
      tx
    );

    return ot;
  });
}

export async function reviewOvertime(
  ctx: AuthContext,
  overtimeId: string,
  decision: "APPROVED" | "REJECTED",
  approvedMinutes: number | undefined,
  comment: string | undefined,
  ipAddress: string | null,
  options?: {
    compensationMode?: OvertimeCompensationMode;
    compOffGrantUnit?: CompOffGrantUnit;
  }
) {
  const ot = await prisma.overtimeRecord.findUnique({
    where: { id: overtimeId },
    include: { employee: { select: { id: true, userId: true, companyId: true } } },
  });

  if (!ot || ot.companyId !== ctx.companyId) {
    throw new ApiError(404, "Overtime record not found");
  }
  if (ot.status !== ApprovalStatus.PENDING) {
    throw new ApiError(400, "Overtime request is already reviewed");
  }
  if (
    !canApproveForEmployee(
      ctx,
      ot.employeeId,
      PERMISSIONS.OVERTIME_APPROVE_ALL,
      PERMISSIONS.OVERTIME_APPROVE_TEAM
    )
  ) {
    throw new ApiError(403, "Forbidden: cannot review this overtime request");
  }

  const workDateIso = formatDateOnly(ot.workDate);
  const { config } = await getShiftRuleForEmployee(ctx.companyId, ot.employeeId, workDateIso);
  const finalMode = options?.compensationMode ?? ot.compensationMode;

  return prisma.$transaction(async (tx) => {
    let finalApprovedMins = 0;
    let compOffDaysGranted = 0;
    let compOffHoursGranted = 0;
    let compOffGrantUnit: CompOffGrantUnit | null = null;

    if (decision === "APPROVED") {
      if (finalMode === OvertimeCompensationMode.COMP_OFF) {
        // Option 2: Compensatory Leave (never paid in payroll)
        compOffGrantUnit = options?.compOffGrantUnit ?? CompOffGrantUnit.HOURS;
        const rawMinutes = approvedMinutes ?? ot.extraMinutes;
        const regHours = config.regularWorkingHours > 0 ? config.regularWorkingHours : 9;

        if (compOffGrantUnit === CompOffGrantUnit.FULL_DAY) {
          compOffDaysGranted = 1.0;
          compOffHoursGranted = round2(regHours);
        } else {
          compOffHoursGranted = round2(rawMinutes / 60);
          compOffDaysGranted = round2(compOffHoursGranted / regHours);
        }

        const coLeaveType = await tx.leaveType.findUnique({
          where: { companyId_code: { companyId: ctx.companyId, code: "CO" } },
        });
        if (!coLeaveType) {
          throw new ApiError(400, "Compensatory Off (CO) leave type is not configured");
        }

        const cycleYear = ot.workDate.getUTCFullYear();
        const existingBal = await tx.leaveBalance.findUnique({
          where: {
            employeeId_leaveTypeId_cycleYear: {
              employeeId: ot.employeeId,
              leaveTypeId: coLeaveType.id,
              cycleYear,
            },
          },
        });

        if (existingBal) {
          await tx.leaveBalance.update({
            where: { id: existingBal.id },
            data: {
              accrued: { increment: compOffDaysGranted },
              compOffHoursBalance: { increment: compOffHoursGranted },
            },
          });
        } else {
          await tx.leaveBalance.create({
            data: {
              employeeId: ot.employeeId,
              leaveTypeId: coLeaveType.id,
              cycleYear,
              openingBalance: 0,
              accrued: compOffDaysGranted,
              compOffHoursBalance: compOffHoursGranted,
            },
          });
        }
      } else {
        // Option 1: Overtime Payment at 2x hourly rate
        finalApprovedMins = approvedMinutes ?? ot.extraMinutes;
      }
    }

    const updated = await tx.overtimeRecord.update({
      where: { id: ot.id },
      data: {
        status: decision === "APPROVED" ? ApprovalStatus.APPROVED : ApprovalStatus.REJECTED,
        compensationMode: finalMode,
        approvedMinutes: finalApprovedMins,
        compOffGrantUnit,
        compOffDaysGranted,
        compOffHoursGranted,
        reviewedByUserId: ctx.userId,
        reviewedAt: new Date(),
        reviewComment: comment ?? null,
      },
    });

    if (decision === "APPROVED" && ot.attendanceRecordId && finalMode === OvertimeCompensationMode.PAYROLL_OT) {
      await tx.attendanceRecord.update({
        where: { id: ot.attendanceRecordId },
        data: { overtimeMinutes: finalApprovedMins },
      });
    }

    await createNotification(
      {
        companyId: ctx.companyId,
        userId: ot.employee.userId,
        category: "OVERTIME",
        title: `Overtime ${decision === "APPROVED" ? "Approved" : "Rejected"}`,
        body:
          decision === "APPROVED" && finalMode === OvertimeCompensationMode.COMP_OFF
            ? `Your work on ${workDateIso} was compensated with ${compOffDaysGranted} day (${compOffHoursGranted} hrs) Compensatory Leave.`
            : `Your overtime request (${ot.extraMinutes} mins) was ${decision.toLowerCase()}.`,
        actionUrl: "/attendance/overtime",
      },
      tx
    );

    await recordAuditLog(
      {
        companyId: ctx.companyId,
        actorUserId: ctx.userId,
        action: `OVERTIME_${decision}`,
        entityType: "OvertimeRecord",
        entityId: ot.id,
        after: {
          decision,
          compensationMode: finalMode,
          approvedMinutes: finalApprovedMins,
          compOffDaysGranted,
          compOffHoursGranted,
          comment,
        },
        ipAddress,
      },
      tx
    );

    return updated;
  });
}

export async function allocateManualOvertime(
  ctx: AuthContext,
  input: {
    employeeId: string;
    mode: "SINGLE_DATE" | "MULTIPLE_DATES" | "DATE_RANGE";
    workDate?: string;
    dates?: string[];
    startDate?: string;
    endDate?: string;
    extraMinutes: number;
    autoApprove: boolean;
    reason: string;
  },
  ipAddress: string | null
) {
  if (!hasPermission(ctx, PERMISSIONS.OVERTIME_APPROVE_ALL)) {
    throw new ApiError(403, "Forbidden: only HR/Admin can allocate overtime");
  }

  const emp = await prisma.employee.findFirst({
    where: { id: input.employeeId, companyId: ctx.companyId },
    select: { id: true, userId: true, firstName: true, lastName: true },
  });
  if (!emp) throw new ApiError(404, "Employee not found");

  let targetDates: string[] = [];
  if (input.mode === "SINGLE_DATE" && input.workDate) {
    targetDates = [input.workDate];
  } else if (input.mode === "MULTIPLE_DATES" && input.dates) {
    targetDates = Array.from(new Set(input.dates)).sort();
  } else if (input.mode === "DATE_RANGE" && input.startDate && input.endDate) {
    targetDates = enumerateDateStrings(input.startDate, input.endDate);
  }

  if (targetDates.length === 0 || targetDates.length > 62) {
    throw new ApiError(400, "Select between 1 and 62 dates for manual allocation");
  }

  return prisma.$transaction(async (tx) => {
    const created = [];
    for (const dateIso of targetDates) {
      const workDate = toDateOnly(dateIso);
      const rec = await tx.overtimeRecord.create({
        data: {
          companyId: ctx.companyId,
          employeeId: emp.id,
          workDate,
          extraMinutes: input.extraMinutes,
          approvedMinutes: input.autoApprove ? input.extraMinutes : 0,
          sourceType: OvertimeSource.MANUAL_ALLOCATION,
          compensationMode: OvertimeCompensationMode.PAYROLL_OT,
          reason: input.reason,
          status: input.autoApprove ? ApprovalStatus.APPROVED : ApprovalStatus.PENDING,
          reviewedByUserId: input.autoApprove ? ctx.userId : null,
          reviewedAt: input.autoApprove ? new Date() : null,
        },
      });
      created.push(rec);
    }

    await createNotification(
      {
        companyId: ctx.companyId,
        userId: emp.userId,
        category: "OVERTIME",
        title: "Overtime Allocated by HR",
        body: `HR allocated ${input.extraMinutes} mins overtime for ${targetDates.length} date(s): ${input.reason}`,
        actionUrl: "/attendance/overtime",
      },
      tx
    );

    await recordAuditLog(
      {
        companyId: ctx.companyId,
        actorUserId: ctx.userId,
        action: "OVERTIME_MANUAL_ALLOCATED",
        entityType: "OvertimeRecord",
        entityId: emp.id,
        after: { targetDates, extraMinutes: input.extraMinutes, autoApprove: input.autoApprove },
        ipAddress,
      },
      tx
    );

    return created;
  });
}

export async function listOvertimeSchedules(ctx: AuthContext) {
  if (!hasPermission(ctx, PERMISSIONS.OVERTIME_APPROVE_ALL)) {
    throw new ApiError(403, "Forbidden: HR/Admin access required");
  }
  return prisma.overtimeSchedule.findMany({
    where: { companyId: ctx.companyId },
    include: {
      employee: { select: { id: true, employeeCode: true, firstName: true, lastName: true } },
    },
    orderBy: { createdAt: "desc" },
  });
}

export async function createOvertimeSchedule(
  ctx: AuthContext,
  input: {
    employeeId: string;
    label: string;
    weekdays: number[];
    minutesPerDay: number;
    startDate: string;
    endDate: string;
    autoApprove: boolean;
    reason: string;
  },
  ipAddress: string | null
) {
  if (!hasPermission(ctx, PERMISSIONS.OVERTIME_APPROVE_ALL)) {
    throw new ApiError(403, "Forbidden: only HR/Admin can create recurring overtime schedules");
  }

  const emp = await prisma.employee.findFirst({
    where: { id: input.employeeId, companyId: ctx.companyId },
    select: { id: true, userId: true },
  });
  if (!emp) throw new ApiError(404, "Employee not found");

  const allDates = enumerateDateStrings(input.startDate, input.endDate);
  const matchingDates = allDates.filter((d) => {
    const wd = new Date(`${d}T00:00:00.000Z`).getUTCDay();
    return input.weekdays.includes(wd);
  });

  if (matchingDates.length === 0) {
    throw new ApiError(400, "No dates match the selected weekdays inside this date range");
  }
  if (matchingDates.length > 180) {
    throw new ApiError(400, "Recurring schedule range exceeds 180 occurrences");
  }

  return prisma.$transaction(async (tx) => {
    const schedule = await tx.overtimeSchedule.create({
      data: {
        companyId: ctx.companyId,
        employeeId: emp.id,
        label: input.label,
        weekdaysJson: input.weekdays,
        minutesPerDay: input.minutesPerDay,
        startDate: toDateOnly(input.startDate),
        endDate: toDateOnly(input.endDate),
        reason: input.reason,
        createdByUserId: ctx.userId,
      },
    });

    for (const dateIso of matchingDates) {
      await tx.overtimeRecord.create({
        data: {
          companyId: ctx.companyId,
          employeeId: emp.id,
          overtimeScheduleId: schedule.id,
          workDate: toDateOnly(dateIso),
          extraMinutes: input.minutesPerDay,
          approvedMinutes: input.autoApprove ? input.minutesPerDay : 0,
          sourceType: OvertimeSource.RECURRING_ALLOCATION,
          compensationMode: OvertimeCompensationMode.PAYROLL_OT,
          reason: `${input.label}: ${input.reason}`,
          status: input.autoApprove ? ApprovalStatus.APPROVED : ApprovalStatus.PENDING,
          reviewedByUserId: input.autoApprove ? ctx.userId : null,
          reviewedAt: input.autoApprove ? new Date() : null,
        },
      });
    }

    await recordAuditLog(
      {
        companyId: ctx.companyId,
        actorUserId: ctx.userId,
        action: "OVERTIME_SCHEDULE_CREATED",
        entityType: "OvertimeSchedule",
        entityId: schedule.id,
        after: { ...input, generatedCount: matchingDates.length },
        ipAddress,
      },
      tx
    );

    return { schedule, generatedCount: matchingDates.length };
  });
}

export async function manualUpsertAttendance(
  ctx: AuthContext,
  input: {
    employeeId: string;
    attendanceDate: string;
    status: AttendanceStatus;
    checkInTime?: string | null;
    checkOutTime?: string | null;
    isWfh: boolean;
    reason: string;
  },
  ipAddress: string | null
) {
  if (!hasPermission(ctx, PERMISSIONS.ATTENDANCE_MANAGE_ALL)) {
    throw new ApiError(403, "Forbidden: only HR or Super Admin can manually edit attendance");
  }

  const targetEmp = await prisma.employee.findFirst({
    where: { id: input.employeeId, companyId: ctx.companyId },
    select: { id: true, userId: true, firstName: true, lastName: true },
  });
  if (!targetEmp) {
    throw new ApiError(404, "Employee not found");
  }

  const targetDate = toDateOnly(input.attendanceDate);
  const year = targetDate.getUTCFullYear();
  const month = targetDate.getUTCMonth() + 1;
  const lockedPeriod = await prisma.payrollPeriod.findUnique({
    where: { companyId_year_month: { companyId: ctx.companyId, year, month } },
  });
  if (lockedPeriod?.status === PayrollPeriodStatus.FINALIZED) {
    throw new ApiError(409, "Cannot modify attendance for a finalized payroll month");
  }

  const { shiftId, config } = await getShiftRuleForEmployee(
    ctx.companyId,
    input.employeeId,
    input.attendanceDate
  );
  const offDay = await checkOffDayForDate(ctx.companyId, input.attendanceDate, config.workingDays);
  const checkInAt = input.checkInTime
    ? zonedDateTimeToUtc(input.attendanceDate, input.checkInTime, config.timezone)
    : null;
  const checkOutAt = input.checkOutTime
    ? zonedDateTimeToUtc(input.attendanceDate, input.checkOutTime, config.timezone)
    : null;

  let lateMinutes = 0;
  let earlyDepartureMinutes = 0;
  let workedMinutes = 0;
  let overtimeMinutes = 0;
  if (checkInAt && checkOutAt) {
    const outEval = evaluateCheckOut(checkInAt, checkOutAt, config, input.isWfh, {
      isOffDay: offDay.isOffDay,
    });
    const inEval = evaluateCheckIn(checkInAt, config, input.isWfh);
    lateMinutes = offDay.isOffDay ? 0 : inEval.lateMinutes;
    earlyDepartureMinutes = outEval.earlyDepartureMinutes;
    workedMinutes = outEval.workedMinutes;
    overtimeMinutes = outEval.overtimeMinutes;
  } else if (checkInAt) {
    const inEval = evaluateCheckIn(checkInAt, config, input.isWfh);
    lateMinutes = offDay.isOffDay ? 0 : inEval.lateMinutes;
  }

  const existing = await prisma.attendanceRecord.findUnique({
    where: {
      employeeId_attendanceDate: {
        employeeId: input.employeeId,
        attendanceDate: targetDate,
      },
    },
  });

  return prisma.$transaction(async (tx) => {
    const saved = existing
      ? await tx.attendanceRecord.update({
          where: { id: existing.id },
          data: {
            shiftId,
            status: input.status,
            checkInAt: checkInAt ?? existing.checkInAt,
            checkOutAt: checkOutAt ?? existing.checkOutAt,
            // Preserve originalCheckInAt and originalCheckOutAt
            lateMinutes,
            earlyDepartureMinutes,
            workedMinutes,
            overtimeMinutes,
            isWfh: input.isWfh,
            source: AttendanceSource.MANUAL,
            notes: input.reason,
            manualUpdatedByUserId: ctx.userId,
            manualUpdateReason: input.reason,
            manualUpdatedAt: new Date(),
          },
        })
      : await tx.attendanceRecord.create({
          data: {
            companyId: ctx.companyId,
            employeeId: input.employeeId,
            attendanceDate: targetDate,
            shiftId,
            status: input.status,
            checkInAt,
            checkOutAt,
            originalCheckInAt: checkInAt,
            originalCheckOutAt: checkOutAt,
            lateMinutes,
            earlyDepartureMinutes,
            workedMinutes,
            overtimeMinutes,
            isWfh: input.isWfh,
            source: AttendanceSource.MANUAL,
            notes: input.reason,
            manualUpdatedByUserId: ctx.userId,
            manualUpdateReason: input.reason,
            manualUpdatedAt: new Date(),
          },
        });

    await syncAutoDetectedOvertime(tx, {
      companyId: ctx.companyId,
      employeeId: input.employeeId,
      attendanceRecordId: saved.id,
      workDate: saved.attendanceDate,
      overtimeMinutes,
      isOffDayWork: offDay.isOffDay,
      offDayType: offDay.offDayType,
      employeeName: `${targetEmp.firstName} ${targetEmp.lastName}`,
    });

    await createNotification(
      {
        companyId: ctx.companyId,
        userId: targetEmp.userId,
        category: "ATTENDANCE",
        title: "Attendance Record Updated by HR",
        body: `Your attendance for ${input.attendanceDate} was updated to ${input.status}. Reason: ${input.reason}`,
        actionUrl: "/attendance",
      },
      tx
    );

    await recordAuditLog(
      {
        companyId: ctx.companyId,
        actorUserId: ctx.userId,
        action: "ATTENDANCE_MANUAL_UPDATED",
        entityType: "AttendanceRecord",
        entityId: saved.id,
        before: existing
          ? {
              status: existing.status,
              checkInAt: existing.checkInAt,
              checkOutAt: existing.checkOutAt,
            }
          : null,
        after: {
          status: saved.status,
          checkInAt: saved.checkInAt,
          checkOutAt: saved.checkOutAt,
          reason: input.reason,
        },
        ipAddress,
      },
      tx
    );

    return saved;
  });
}

export async function getMonthlyAttendanceSummaries(
  ctx: AuthContext,
  params: { year: number; month: number; scope: "self" | "team" | "all"; employeeId?: string }
) {
  let targetEmployeesWhere: Prisma.EmployeeWhereInput = { companyId: ctx.companyId };

  if (params.employeeId) {
    if (!canViewEmployeeAttendanceOrLeave(ctx, params.employeeId)) {
      throw new ApiError(403, "Forbidden: cannot view attendance summary for this employee");
    }
    targetEmployeesWhere = { companyId: ctx.companyId, id: params.employeeId };
  } else if (params.scope === "all") {
    if (!hasPermission(ctx, PERMISSIONS.ATTENDANCE_READ_ALL)) {
      throw new ApiError(403, "Forbidden: company-wide attendance summary requires HR/Admin");
    }
    targetEmployeesWhere = {
      companyId: ctx.companyId,
      employmentStatus: { not: EmploymentStatus.INACTIVE },
    };
  } else if (params.scope === "team") {
    if (hasPermission(ctx, PERMISSIONS.ATTENDANCE_READ_ALL)) {
      targetEmployeesWhere = {
        companyId: ctx.companyId,
        employmentStatus: { not: EmploymentStatus.INACTIVE },
      };
    } else if (hasPermission(ctx, PERMISSIONS.ATTENDANCE_READ_TEAM)) {
      targetEmployeesWhere = { companyId: ctx.companyId, id: { in: ctx.directReportIds } };
    } else {
      throw new ApiError(403, "Forbidden: team attendance summary access denied");
    }
  } else {
    if (!ctx.employeeId) throw new ApiError(400, "No employee profile linked");
    targetEmployeesWhere = { companyId: ctx.companyId, id: ctx.employeeId };
  }

  const company = await prisma.companySettings.findUniqueOrThrow({
    where: { id: ctx.companyId },
  });
  const cal = getMonthCalendarInfo(params.year, params.month);
  const startDate = toDateOnly(cal.startDateIso);
  const endDate = toDateOnly(cal.endDateIso);
  const workingDays = Array.isArray(company.workingDaysJson)
    ? (company.workingDaysJson as number[])
    : [1, 2, 3, 4, 5];
  const todayIso = getZonedParts(new Date(), company.timezone).isoDate;

  const [employees, holidays] = await Promise.all([
    prisma.employee.findMany({
      where: targetEmployeesWhere,
      orderBy: { employeeCode: "asc" },
      select: {
        id: true,
        employeeCode: true,
        firstName: true,
        lastName: true,
        joiningDate: true,
        deactivatedAt: true,
        department: { select: { name: true } },
        designation: { select: { title: true } },
      },
    }),
    prisma.holiday.findMany({
      where: {
        companyId: ctx.companyId,
        holidayDate: { gte: startDate, lte: endDate },
        isOptional: false,
      },
    }),
  ]);

  const employeeIds = employees.map((e) => e.id);
  const calendarOverrides = new Map<string, CalendarOverrideEntry>(
    holidays.map((h) => [
      formatDateOnly(h.holidayDate),
      {
        dateIso: formatDateOnly(h.holidayDate),
        dayType: h.dayType,
        isOptional: h.isOptional,
      },
    ])
  );

  const [attendanceRecords, approvedLeaves, approvedOvertimes] = await Promise.all([
    prisma.attendanceRecord.findMany({
      where: {
        employeeId: { in: employeeIds },
        attendanceDate: { gte: startDate, lte: endDate },
      },
    }),
    prisma.leaveApplication.findMany({
      where: {
        employeeId: { in: employeeIds },
        status: LeaveApplicationStatus.APPROVED,
        startDate: { lte: endDate },
        endDate: { gte: startDate },
      },
      include: { leaveType: { select: { isPaid: true } } },
    }),
    prisma.overtimeRecord.findMany({
      where: {
        employeeId: { in: employeeIds },
        status: ApprovalStatus.APPROVED,
        compensationMode: OvertimeCompensationMode.PAYROLL_OT,
        workDate: { gte: startDate, lte: endDate },
      },
    }),
  ]);

  const results = [];
  for (const emp of employees) {
    const shiftRule = await getShiftRuleForEmployee(ctx.companyId, emp.id, cal.endDateIso);
    const empAttMap = new Map(
      attendanceRecords
        .filter((r) => r.employeeId === emp.id)
        .map((r) => [
          formatDateOnly(r.attendanceDate),
          {
            dateIso: formatDateOnly(r.attendanceDate),
            status: r.status,
            lateMinutes: r.lateMinutes,
            earlyDepartureMinutes: r.earlyDepartureMinutes,
            workedMinutes: r.workedMinutes,
          },
        ])
    );

    const empLeaves = approvedLeaves
      .filter((l) => l.employeeId === emp.id)
      .map((l) => {
        const total = Number(l.totalDays);
        const storedPaid = Number(l.paidDays);
        const storedUnpaid = Number(l.unpaidDays);
        const hasSplit = storedPaid + storedUnpaid > 0;
        return {
          startDateIso: formatDateOnly(l.startDate),
          endDateIso: formatDateOnly(l.endDate),
          dayPortion: l.dayPortion,
          paidDays: hasSplit ? storedPaid : l.leaveType.isPaid ? total : 0,
          unpaidDays: hasSplit ? storedUnpaid : l.leaveType.isPaid ? 0 : total,
          totalDays: total,
        };
      });

    const approvedOtMins = approvedOvertimes
      .filter((o) => o.employeeId === emp.id)
      .reduce((sum, o) => sum + o.approvedMinutes, 0);

    const summary = summarizeMonthlyAttendance({
      year: params.year,
      month: params.month,
      workingDays: shiftRule.config.workingDays ?? workingDays,
      calendarOverrides,
      attendanceByDate: empAttMap,
      approvedLeaves: empLeaves,
      approvedPayrollOvertimeMinutes: approvedOtMins,
      joiningDateIso: formatDateOnly(emp.joiningDate),
      deactivatedDateIso: emp.deactivatedAt ? formatDateOnly(emp.deactivatedAt) : null,
      evaluateAbsentUpToIso: todayIso,
    });

    results.push({
      employee: {
        id: emp.id,
        employeeCode: emp.employeeCode,
        fullName: `${emp.firstName} ${emp.lastName}`,
        department: emp.department?.name ?? "—",
        designation: emp.designation?.title ?? "—",
      },
      summary,
    });
  }
  return results;
}
