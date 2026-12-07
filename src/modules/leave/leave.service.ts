import {
  AttendanceSource,
  AttendanceStatus,
  CalendarDayType,
  LeaveApplicationStatus,
  LeaveDayPortion,
  LeaveHistoryAction,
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
import { formatDateOnly, toDateOnly } from "@/lib/timezone";
import {
  calculateAvailableLeaveBalance,
  calculateRequestedLeaveDays,
  hasOverlappingLeave,
} from "@/modules/leave/leave.calculator";
import { getShiftRuleForEmployee } from "@/modules/attendance/attendance.service";
import { round2 } from "@/modules/payroll/payroll.calculator";

export async function getLeaveBalancesForEmployee(
  ctx: AuthContext,
  targetEmployeeId: string,
  cycleYear: number
) {
  if (!canViewEmployeeAttendanceOrLeave(ctx, targetEmployeeId)) {
    throw new ApiError(403, "Forbidden: cannot view leave balances for this employee");
  }

  const leaveTypes = await prisma.leaveType.findMany({
    where: { companyId: ctx.companyId, isActive: true },
    orderBy: { name: "asc" },
  });

  const existing = await prisma.leaveBalance.findMany({
    where: { employeeId: targetEmployeeId, cycleYear },
    include: { leaveType: true },
  });
  const byType = new Map(existing.map((b) => [b.leaveTypeId, b]));

  return leaveTypes.map((lt) => {
    const bal = byType.get(lt.id);
    const opening = Number(bal?.openingBalance ?? (lt.isPaid ? lt.annualQuota : 0));
    const accrued = Number(bal?.accrued ?? 0);
    const adjusted = Number(bal?.adjusted ?? 0);
    const used = Number(bal?.used ?? 0);
    const pending = Number(bal?.pending ?? 0);
    const compOffHoursBalance = Number(bal?.compOffHoursBalance ?? 0);
    const compOffHoursUsed = Number(bal?.compOffHoursUsed ?? 0);
    return {
      leaveTypeId: lt.id,
      code: lt.code,
      name: lt.name,
      isPaid: lt.isPaid,
      allowsHalfDay: lt.allowsHalfDay,
      requiresDocument: lt.requiresDocument,
      cycleYear,
      openingBalance: opening,
      accrued,
      adjusted,
      used,
      pending,
      compOffHoursBalance,
      compOffHoursUsed,
      compOffHoursAvailable: round2(Math.max(0, compOffHoursBalance - compOffHoursUsed)),
      available: calculateAvailableLeaveBalance({
        openingBalance: opening,
        accrued,
        adjusted,
        used,
        pending,
      }),
    };
  });
}

export async function applyForLeave(
  ctx: AuthContext,
  input: {
    leaveTypeId: string;
    startDate: string;
    endDate: string;
    dayPortion: LeaveDayPortion;
    reason: string;
    attachmentKey?: string | null;
  },
  ipAddress: string | null
) {
  if (!ctx.employeeId) {
    throw new ApiError(400, "No employee profile linked");
  }

  const [company, leaveType, employee, holidays] = await Promise.all([
    prisma.companySettings.findUniqueOrThrow({ where: { id: ctx.companyId } }),
    prisma.leaveType.findFirst({
      where: { id: input.leaveTypeId, companyId: ctx.companyId, isActive: true },
    }),
    prisma.employee.findUnique({
      where: { id: ctx.employeeId },
      include: { reportingManager: { select: { id: true, userId: true } } },
    }),
    prisma.holiday.findMany({
      where: {
        companyId: ctx.companyId,
        holidayDate: { gte: toDateOnly(input.startDate), lte: toDateOnly(input.endDate) },
      },
    }),
  ]);

  if (!leaveType) {
    throw new ApiError(404, "Leave type not found");
  }
  if (!employee) {
    throw new ApiError(404, "Employee profile not found");
  }
  if (leaveType.requiresDocument && !input.attachmentKey) {
    throw new ApiError(400, "Supporting document is required for this leave type");
  }

  const shiftRule = await getShiftRuleForEmployee(ctx.companyId, ctx.employeeId, input.startDate);
  const workingDays = shiftRule.config.workingDays;
  const holidayDatesIso = new Set(
    holidays
      .filter((h) => h.dayType !== CalendarDayType.SPECIAL_WORKING_DAY && !h.isOptional)
      .map((h) => formatDateOnly(h.holidayDate))
  );

  let calc: { totalDays: number; chargeableDates: string[] };
  try {
    calc = calculateRequestedLeaveDays({
      startDateIso: input.startDate,
      endDateIso: input.endDate,
      dayPortion: input.dayPortion,
      allowsHalfDay: leaveType.allowsHalfDay,
      workingDays,
      holidayDatesIso,
    });
  } catch (err) {
    throw new ApiError(400, err instanceof Error ? err.message : "Invalid leave dates");
  }

  const startDateObj = toDateOnly(input.startDate);
  const endDateObj = toDateOnly(input.endDate);
  const cycleYear = startDateObj.getUTCFullYear();

  const existingLeaves = await prisma.leaveApplication.findMany({
    where: {
      employeeId: ctx.employeeId,
      status: {
        in: [
          LeaveApplicationStatus.PENDING,
          LeaveApplicationStatus.APPROVED,
          LeaveApplicationStatus.CANCELLATION_REQUESTED,
        ],
      },
      startDate: { lte: endDateObj },
      endDate: { gte: startDateObj },
    },
  });

  const overlaps = hasOverlappingLeave(
    input.startDate,
    input.endDate,
    input.dayPortion,
    existingLeaves.map((l) => ({
      startDateIso: formatDateOnly(l.startDate),
      endDateIso: formatDateOnly(l.endDate),
      dayPortion: l.dayPortion,
    }))
  );

  if (overlaps) {
    throw new ApiError(409, "You already have an overlapping pending or approved leave");
  }

  const application = await prisma.$transaction(async (tx) => {
    let balance = await tx.leaveBalance.findUnique({
      where: {
        employeeId_leaveTypeId_cycleYear: {
          employeeId: ctx.employeeId!,
          leaveTypeId: leaveType.id,
          cycleYear,
        },
      },
    });

    if (!balance) {
      balance = await tx.leaveBalance.create({
        data: {
          employeeId: ctx.employeeId!,
          leaveTypeId: leaveType.id,
          cycleYear,
          openingBalance: leaveType.isPaid ? leaveType.annualQuota : 0,
        },
      });
    }

    let paidDays = 0;
    let unpaidDays = calc.totalDays;

    if (leaveType.isPaid) {
      const available = Math.max(
        0,
        calculateAvailableLeaveBalance({
          openingBalance: Number(balance.openingBalance),
          accrued: Number(balance.accrued),
          adjusted: Number(balance.adjusted),
          used: Number(balance.used),
          pending: Number(balance.pending),
        })
      );
      if (available >= calc.totalDays) {
        paidDays = calc.totalDays;
        unpaidDays = 0;
      } else if (company.allowExcessLeaveAsUnpaid) {
        paidDays = available;
        unpaidDays = round2(calc.totalDays - paidDays);
      } else {
        throw new ApiError(
          400,
          `Insufficient ${leaveType.name} balance. Available: ${available}, Requested: ${calc.totalDays}`
        );
      }
    }

    if (paidDays > 0) {
      await tx.leaveBalance.update({
        where: { id: balance.id },
        data: { pending: { increment: paidDays } },
      });
    }

    const created = await tx.leaveApplication.create({
      data: {
        companyId: ctx.companyId,
        employeeId: ctx.employeeId!,
        leaveTypeId: leaveType.id,
        startDate: startDateObj,
        endDate: endDateObj,
        dayPortion: input.dayPortion,
        totalDays: calc.totalDays,
        paidDays,
        unpaidDays,
        reason: input.reason,
        attachmentKey: input.attachmentKey ?? null,
        status: LeaveApplicationStatus.PENDING,
        currentApproverId: employee.reportingManager?.id ?? null,
      },
      include: { leaveType: true },
    });

    await tx.leaveApprovalHistory.create({
      data: {
        leaveApplicationId: created.id,
        action: LeaveHistoryAction.SUBMITTED,
        actedByUserId: ctx.userId,
        comment: input.reason,
      },
    });

    if (employee.reportingManager?.userId) {
      await createNotification(
        {
          companyId: ctx.companyId,
          userId: employee.reportingManager.userId,
          category: "LEAVE",
          title: "New Leave Application",
          body: `${ctx.fullName} applied for ${calc.totalDays} day(s) of ${leaveType.name} (${input.startDate} to ${input.endDate}).`,
          actionUrl: "/leaves/approvals",
        },
        tx
      );
    }

    await recordAuditLog(
      {
        companyId: ctx.companyId,
        actorUserId: ctx.userId,
        action: "LEAVE_APPLIED",
        entityType: "LeaveApplication",
        entityId: created.id,
        after: {
          leaveType: leaveType.code,
          startDate: input.startDate,
          endDate: input.endDate,
          totalDays: calc.totalDays,
        },
        ipAddress,
      },
      tx
    );

    return created;
  });

  return application;
}

export async function processLeaveAction(
  ctx: AuthContext,
  leaveId: string,
  action:
    | "APPROVED"
    | "REJECTED"
    | "CANCELLED"
    | "CANCELLATION_REQUESTED"
    | "CANCELLATION_APPROVED"
    | "CANCELLATION_REJECTED",
  comment: string | undefined,
  ipAddress: string | null
) {
  const leave = await prisma.leaveApplication.findUnique({
    where: { id: leaveId },
    include: {
      leaveType: true,
      employee: {
        select: {
          id: true,
          userId: true,
          firstName: true,
          lastName: true,
          shiftId: true,
          reportingManager: { select: { userId: true } },
        },
      },
    },
  });

  if (!leave || leave.companyId !== ctx.companyId) {
    throw new ApiError(404, "Leave application not found");
  }

  const isOwner = ctx.employeeId === leave.employeeId;
  const totalDays = Number(leave.totalDays);
  const storedPaid = Number(leave.paidDays);
  const storedUnpaid = Number(leave.unpaidDays);
  const effectivePaidDays =
    storedPaid + storedUnpaid > 0 ? storedPaid : leave.leaveType.isPaid ? totalDays : 0;
  const cycleYear = leave.startDate.getUTCFullYear();

  if (action === "CANCELLED") {
    if (!isOwner) {
      throw new ApiError(403, "Only the applicant can cancel a pending leave");
    }
    if (leave.status !== LeaveApplicationStatus.PENDING) {
      throw new ApiError(400, "Only pending leave applications can be cancelled directly");
    }
    return prisma.$transaction(async (tx) => {
      if (effectivePaidDays > 0) {
        await tx.leaveBalance.updateMany({
          where: {
            employeeId: leave.employeeId,
            leaveTypeId: leave.leaveTypeId,
            cycleYear,
          },
          data: { pending: { decrement: effectivePaidDays } },
        });
      }
      const updated = await tx.leaveApplication.update({
        where: { id: leave.id },
        data: { status: LeaveApplicationStatus.CANCELLED },
      });
      await tx.leaveApprovalHistory.create({
        data: {
          leaveApplicationId: leave.id,
          action: LeaveHistoryAction.CANCELLED,
          actedByUserId: ctx.userId,
          comment: comment ?? "Cancelled by employee",
        },
      });
      await recordAuditLog(
        {
          companyId: ctx.companyId,
          actorUserId: ctx.userId,
          action: "LEAVE_CANCELLED",
          entityType: "LeaveApplication",
          entityId: leave.id,
          ipAddress,
        },
        tx
      );
      return updated;
    });
  }

  if (action === "CANCELLATION_REQUESTED") {
    if (!isOwner) {
      throw new ApiError(403, "Only the applicant can request cancellation");
    }
    if (leave.status !== LeaveApplicationStatus.APPROVED) {
      throw new ApiError(400, "Only approved leaves can request cancellation");
    }
    return prisma.$transaction(async (tx) => {
      const updated = await tx.leaveApplication.update({
        where: { id: leave.id },
        data: { status: LeaveApplicationStatus.CANCELLATION_REQUESTED },
      });
      await tx.leaveApprovalHistory.create({
        data: {
          leaveApplicationId: leave.id,
          action: LeaveHistoryAction.CANCELLATION_REQUESTED,
          actedByUserId: ctx.userId,
          comment: comment ?? "Cancellation requested",
        },
      });
      if (leave.employee.reportingManager?.userId) {
        await createNotification(
          {
            companyId: ctx.companyId,
            userId: leave.employee.reportingManager.userId,
            category: "LEAVE",
            title: "Leave Cancellation Requested",
            body: `${leave.employee.firstName} ${leave.employee.lastName} requested cancellation of approved leave.`,
            actionUrl: "/leaves/approvals",
          },
          tx
        );
      }
      return updated;
    });
  }

  // Manager / HR actions below: block self-approval!
  if (
    !canApproveForEmployee(
      ctx,
      leave.employeeId,
      PERMISSIONS.LEAVES_APPROVE_ALL,
      PERMISSIONS.LEAVES_APPROVE_TEAM
    )
  ) {
    throw new ApiError(403, "Forbidden: you cannot approve or reject this leave request");
  }

  if (action === "APPROVED") {
    if (leave.status !== LeaveApplicationStatus.PENDING) {
      throw new ApiError(400, "Only pending leaves can be approved");
    }

    const company = await prisma.companySettings.findUniqueOrThrow({
      where: { id: ctx.companyId },
    });
    const workingDays = Array.isArray(company.workingDaysJson)
      ? (company.workingDaysJson as number[])
      : [1, 2, 3, 4, 5];

    const holidays = await prisma.holiday.findMany({
      where: {
        companyId: ctx.companyId,
        holidayDate: { gte: leave.startDate, lte: leave.endDate },
      },
    });
    const holidaySet = new Set(
      holidays
        .filter((h) => h.dayType !== CalendarDayType.SPECIAL_WORKING_DAY && !h.isOptional)
        .map((h) => formatDateOnly(h.holidayDate))
    );
    const shiftRule = await getShiftRuleForEmployee(
      ctx.companyId,
      leave.employeeId,
      formatDateOnly(leave.startDate)
    );
    const { chargeableDates } = calculateRequestedLeaveDays({
      startDateIso: formatDateOnly(leave.startDate),
      endDateIso: formatDateOnly(leave.endDate),
      dayPortion: leave.dayPortion,
      allowsHalfDay: leave.leaveType.allowsHalfDay,
      workingDays: shiftRule.config.workingDays,
      holidayDatesIso: holidaySet,
    });

    return prisma.$transaction(async (tx) => {
      if (effectivePaidDays > 0) {
        await tx.leaveBalance.updateMany({
          where: {
            employeeId: leave.employeeId,
            leaveTypeId: leave.leaveTypeId,
            cycleYear,
          },
          data: {
            pending: { decrement: effectivePaidDays },
            used: { increment: effectivePaidDays },
            ...(leave.leaveType.code === "CO"
              ? {
                  compOffHoursUsed: {
                    increment: round2(effectivePaidDays * shiftRule.config.regularWorkingHours),
                  },
                }
              : {}),
          },
        });
      }

      const updated = await tx.leaveApplication.update({
        where: { id: leave.id },
        data: { status: LeaveApplicationStatus.APPROVED },
      });

      await tx.leaveApprovalHistory.create({
        data: {
          leaveApplicationId: leave.id,
          action: LeaveHistoryAction.APPROVED,
          actedByUserId: ctx.userId,
          comment: comment ?? null,
        },
      });

      // Sync approved leave to AttendanceRecord when no manual punch exists
      for (const iso of chargeableDates) {
        const d = toDateOnly(iso);
        const existingAtt = await tx.attendanceRecord.findUnique({
          where: {
            employeeId_attendanceDate: {
              employeeId: leave.employeeId,
              attendanceDate: d,
            },
          },
        });
        if (!existingAtt) {
          await tx.attendanceRecord.create({
            data: {
              companyId: ctx.companyId,
              employeeId: leave.employeeId,
              attendanceDate: d,
              shiftId: leave.employee.shiftId,
              status:
                leave.dayPortion === LeaveDayPortion.FULL
                  ? AttendanceStatus.ON_LEAVE
                  : AttendanceStatus.HALF_DAY,
              source: AttendanceSource.LEAVE_SYNC,
              notes: `${leave.leaveType.name} (${leave.dayPortion})`,
            },
          });
        }
      }

      await createNotification(
        {
          companyId: ctx.companyId,
          userId: leave.employee.userId,
          category: "LEAVE",
          title: "Leave Approved",
          body: `Your ${leave.leaveType.name} request (${formatDateOnly(leave.startDate)} to ${formatDateOnly(leave.endDate)}) was approved.`,
          actionUrl: "/leaves",
        },
        tx
      );

      await recordAuditLog(
        {
          companyId: ctx.companyId,
          actorUserId: ctx.userId,
          action: "LEAVE_APPROVED",
          entityType: "LeaveApplication",
          entityId: leave.id,
          after: { totalDays, comment },
          ipAddress,
        },
        tx
      );

      return updated;
    });
  }

  if (action === "REJECTED") {
    if (leave.status !== LeaveApplicationStatus.PENDING) {
      throw new ApiError(400, "Only pending leaves can be rejected");
    }
    if (!comment || comment.trim().length < 2) {
      throw new ApiError(400, "A rejection comment is required");
    }

    return prisma.$transaction(async (tx) => {
      if (effectivePaidDays > 0) {
        await tx.leaveBalance.updateMany({
          where: {
            employeeId: leave.employeeId,
            leaveTypeId: leave.leaveTypeId,
            cycleYear,
          },
          data: { pending: { decrement: effectivePaidDays } },
        });
      }

      const updated = await tx.leaveApplication.update({
        where: { id: leave.id },
        data: { status: LeaveApplicationStatus.REJECTED },
      });

      await tx.leaveApprovalHistory.create({
        data: {
          leaveApplicationId: leave.id,
          action: LeaveHistoryAction.REJECTED,
          actedByUserId: ctx.userId,
          comment,
        },
      });

      await createNotification(
        {
          companyId: ctx.companyId,
          userId: leave.employee.userId,
          category: "LEAVE",
          title: "Leave Rejected",
          body: `Your ${leave.leaveType.name} request was rejected: ${comment}`,
          actionUrl: "/leaves",
        },
        tx
      );

      await recordAuditLog(
        {
          companyId: ctx.companyId,
          actorUserId: ctx.userId,
          action: "LEAVE_REJECTED",
          entityType: "LeaveApplication",
          entityId: leave.id,
          after: { comment },
          ipAddress,
        },
        tx
      );

      return updated;
    });
  }

  if (action === "CANCELLATION_APPROVED") {
    if (leave.status !== LeaveApplicationStatus.CANCELLATION_REQUESTED) {
      throw new ApiError(400, "Leave does not have a pending cancellation request");
    }

    const shiftRule = await getShiftRuleForEmployee(
      ctx.companyId,
      leave.employeeId,
      formatDateOnly(leave.startDate)
    );

    return prisma.$transaction(async (tx) => {
      if (effectivePaidDays > 0) {
        await tx.leaveBalance.updateMany({
          where: {
            employeeId: leave.employeeId,
            leaveTypeId: leave.leaveTypeId,
            cycleYear,
          },
          data: {
            used: { decrement: effectivePaidDays },
            ...(leave.leaveType.code === "CO"
              ? {
                  compOffHoursUsed: {
                    decrement: round2(effectivePaidDays * shiftRule.config.regularWorkingHours),
                  },
                }
              : {}),
          },
        });
      }

      const updated = await tx.leaveApplication.update({
        where: { id: leave.id },
        data: { status: LeaveApplicationStatus.CANCELLED },
      });

      await tx.attendanceRecord.deleteMany({
        where: {
          employeeId: leave.employeeId,
          attendanceDate: { gte: leave.startDate, lte: leave.endDate },
          source: AttendanceSource.LEAVE_SYNC,
        },
      });

      await tx.leaveApprovalHistory.create({
        data: {
          leaveApplicationId: leave.id,
          action: LeaveHistoryAction.CANCELLATION_APPROVED,
          actedByUserId: ctx.userId,
          comment: comment ?? "Cancellation approved",
        },
      });

      await createNotification(
        {
          companyId: ctx.companyId,
          userId: leave.employee.userId,
          category: "LEAVE",
          title: "Leave Cancellation Approved",
          body: `Your leave cancellation request was approved and ${totalDays} day(s) restored to balance.`,
          actionUrl: "/leaves",
        },
        tx
      );

      await recordAuditLog(
        {
          companyId: ctx.companyId,
          actorUserId: ctx.userId,
          action: "LEAVE_CANCELLATION_APPROVED",
          entityType: "LeaveApplication",
          entityId: leave.id,
          after: { restoredDays: totalDays },
          ipAddress,
        },
        tx
      );

      return updated;
    });
  }

  if (action === "CANCELLATION_REJECTED") {
    if (leave.status !== LeaveApplicationStatus.CANCELLATION_REQUESTED) {
      throw new ApiError(400, "Leave does not have a pending cancellation request");
    }

    return prisma.$transaction(async (tx) => {
      const updated = await tx.leaveApplication.update({
        where: { id: leave.id },
        data: { status: LeaveApplicationStatus.APPROVED },
      });

      await tx.leaveApprovalHistory.create({
        data: {
          leaveApplicationId: leave.id,
          action: LeaveHistoryAction.CANCELLATION_REJECTED,
          actedByUserId: ctx.userId,
          comment: comment ?? "Cancellation rejected",
        },
      });

      await createNotification(
        {
          companyId: ctx.companyId,
          userId: leave.employee.userId,
          category: "LEAVE",
          title: "Leave Cancellation Rejected",
          body: `Your cancellation request was rejected. The leave remains approved.`,
          actionUrl: "/leaves",
        },
        tx
      );

      return updated;
    });
  }

  throw new ApiError(400, "Unsupported leave action");
}

export async function listLeaveApplications(
  ctx: AuthContext,
  params: { scope?: "self" | "team" | "all"; status?: LeaveApplicationStatus }
) {
  let whereEmployee: Prisma.LeaveApplicationWhereInput = {};
  if (params.scope === "all") {
    if (!hasPermission(ctx, PERMISSIONS.LEAVES_READ_ALL)) {
      throw new ApiError(403, "Forbidden");
    }
  } else if (params.scope === "team") {
    if (hasPermission(ctx, PERMISSIONS.LEAVES_READ_ALL)) {
      whereEmployee = {};
    } else if (hasPermission(ctx, PERMISSIONS.LEAVES_READ_TEAM)) {
      whereEmployee = { employeeId: { in: ctx.directReportIds } };
    } else {
      throw new ApiError(403, "Forbidden: team leave access denied");
    }
  } else {
    if (!ctx.employeeId) throw new ApiError(400, "No employee profile linked");
    whereEmployee = { employeeId: ctx.employeeId };
  }

  return prisma.leaveApplication.findMany({
    where: {
      companyId: ctx.companyId,
      ...whereEmployee,
      ...(params.status ? { status: params.status } : {}),
    },
    include: {
      leaveType: true,
      employee: {
        select: {
          id: true,
          employeeCode: true,
          firstName: true,
          lastName: true,
          department: { select: { name: true } },
        },
      },
      history: {
        orderBy: { actedAt: "asc" },
        include: { actedBy: { select: { email: true } } },
      },
    },
    orderBy: { createdAt: "desc" },
    take: 200,
  });
}

export async function overrideLeaveClassification(
  ctx: AuthContext,
  leaveId: string,
  input: { paidDays: number; unpaidDays: number; reason: string },
  ipAddress: string | null
) {
  if (!hasPermission(ctx, PERMISSIONS.LEAVES_OVERRIDE_CLASSIFICATION)) {
    throw new ApiError(403, "Forbidden: only HR/Admin can override leave classification");
  }

  const leave = await prisma.leaveApplication.findUnique({
    where: { id: leaveId },
    include: { leaveType: true, employee: { select: { userId: true } } },
  });
  if (!leave || leave.companyId !== ctx.companyId) {
    throw new ApiError(404, "Leave application not found");
  }

  const totalDays = Number(leave.totalDays);
  if (Math.abs(input.paidDays + input.unpaidDays - totalDays) > 0.01) {
    throw new ApiError(
      400,
      `Paid days (${input.paidDays}) + Unpaid days (${input.unpaidDays}) must equal total leave days (${totalDays})`
    );
  }

  const year = leave.startDate.getUTCFullYear();
  const month = leave.startDate.getUTCMonth() + 1;
  const lockedPeriod = await prisma.payrollPeriod.findUnique({
    where: { companyId_year_month: { companyId: ctx.companyId, year, month } },
  });
  if (lockedPeriod?.status === PayrollPeriodStatus.FINALIZED) {
    throw new ApiError(409, "Cannot override leave classification for a finalized payroll month");
  }

  const oldPaid =
    Number(leave.paidDays) + Number(leave.unpaidDays) > 0
      ? Number(leave.paidDays)
      : leave.leaveType.isPaid
        ? totalDays
        : 0;
  const paidDelta = round2(input.paidDays - oldPaid);

  return prisma.$transaction(async (tx) => {
    if (paidDelta !== 0) {
      if (leave.status === LeaveApplicationStatus.APPROVED) {
        await tx.leaveBalance.updateMany({
          where: {
            employeeId: leave.employeeId,
            leaveTypeId: leave.leaveTypeId,
            cycleYear: year,
          },
          data: { used: { increment: paidDelta } },
        });
      } else if (leave.status === LeaveApplicationStatus.PENDING) {
        await tx.leaveBalance.updateMany({
          where: {
            employeeId: leave.employeeId,
            leaveTypeId: leave.leaveTypeId,
            cycleYear: year,
          },
          data: { pending: { increment: paidDelta } },
        });
      }
    }

    const updated = await tx.leaveApplication.update({
      where: { id: leave.id },
      data: {
        paidDays: input.paidDays,
        unpaidDays: input.unpaidDays,
        isClassificationOverridden: true,
        overrideReason: input.reason,
        overriddenByUserId: ctx.userId,
        overriddenAt: new Date(),
      },
    });

    await tx.leaveApprovalHistory.create({
      data: {
        leaveApplicationId: leave.id,
        action: LeaveHistoryAction.CLASSIFICATION_OVERRIDDEN,
        actedByUserId: ctx.userId,
        comment: `Paid: ${input.paidDays}d, Unpaid: ${input.unpaidDays}d — ${input.reason}`,
      },
    });

    await recordAuditLog(
      {
        companyId: ctx.companyId,
        actorUserId: ctx.userId,
        action: "LEAVE_CLASSIFICATION_OVERRIDDEN",
        entityType: "LeaveApplication",
        entityId: leave.id,
        before: { paidDays: oldPaid, unpaidDays: round2(totalDays - oldPaid) },
        after: { paidDays: input.paidDays, unpaidDays: input.unpaidDays, reason: input.reason },
        ipAddress,
      },
      tx
    );

    return updated;
  });
}
