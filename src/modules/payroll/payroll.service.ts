import {
  ApprovalStatus,
  EmploymentStatus,
  LeaveApplicationStatus,
  OvertimeCompensationMode,
  PayrollAdjustmentType,
  PayrollPaymentStatus,
  PayrollPeriodStatus,
  Prisma,
  RevisionCalculationMode,
} from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { ApiError } from "@/lib/http";
import {
  AuthContext,
  canViewPayrollRecord,
  hasAnyPermission,
  hasPermission,
  PERMISSIONS,
} from "@/lib/rbac";
import { recordAuditLog } from "@/lib/audit";
import { createNotificationsBulk } from "@/lib/notifications";
import { formatDateOnly, getZonedParts, toDateOnly } from "@/lib/timezone";
import { getShiftRuleForEmployee } from "@/modules/attendance/attendance.service";
import {
  CalendarOverrideEntry,
  calculateMonthlySalary,
  getMonthCalendarInfo,
  round2,
  summarizeMonthlyAttendance,
} from "@/modules/payroll/payroll.calculator";

export async function listSalaryTemplates(ctx: AuthContext) {
  if (!hasAnyPermission(ctx, [PERMISSIONS.PAYROLL_READ_ALL, PERMISSIONS.SALARY_STRUCTURE_MANAGE])) {
    throw new ApiError(403, "Forbidden: salary template access restricted to HR/Admin");
  }
  return prisma.salaryTemplate.findMany({
    where: { companyId: ctx.companyId, isActive: true },
    orderBy: { name: "asc" },
  });
}

export async function createSalaryTemplate(
  ctx: AuthContext,
  input: {
    name: string;
    description?: string | null;
    basicSalary: number;
    hra: number;
    conveyanceAllowance: number;
    medicalAllowance: number;
    specialAllowance: number;
    otherAllowance: number;
    additionalAllowances: number;
    fixedDeductions: number;
  },
  ipAddress: string | null
) {
  if (!hasPermission(ctx, PERMISSIONS.SALARY_STRUCTURE_MANAGE)) {
    throw new ApiError(403, "Forbidden: cannot manage salary templates");
  }
  const monthlyFixedSalary = round2(
    input.basicSalary +
      input.hra +
      input.conveyanceAllowance +
      input.medicalAllowance +
      input.specialAllowance +
      input.otherAllowance
  );
  if (monthlyFixedSalary <= 0) {
    throw new ApiError(400, "Monthly fixed salary must be greater than zero");
  }

  const created = await prisma.salaryTemplate.create({
    data: {
      companyId: ctx.companyId,
      name: input.name,
      description: input.description ?? null,
      basicSalary: input.basicSalary,
      hra: input.hra,
      conveyanceAllowance: input.conveyanceAllowance,
      medicalAllowance: input.medicalAllowance,
      specialAllowance: input.specialAllowance,
      otherAllowance: input.otherAllowance,
      monthlyFixedSalary,
      additionalAllowances: input.additionalAllowances,
      fixedDeductions: input.fixedDeductions,
      createdByUserId: ctx.userId,
    },
  });

  await recordAuditLog({
    companyId: ctx.companyId,
    actorUserId: ctx.userId,
    action: "SALARY_TEMPLATE_CREATED",
    entityType: "SalaryTemplate",
    entityId: created.id,
    after: { name: input.name, monthlyFixedSalary },
    ipAddress,
  });

  return created;
}

export async function listSalaryStructures(ctx: AuthContext) {
  if (!hasAnyPermission(ctx, [PERMISSIONS.PAYROLL_READ_ALL, PERMISSIONS.SALARY_STRUCTURE_MANAGE])) {
    throw new ApiError(403, "Forbidden: salary structure access restricted to HR/Admin");
  }

  const employees = await prisma.employee.findMany({
    where: { companyId: ctx.companyId, employmentStatus: { not: EmploymentStatus.INACTIVE } },
    orderBy: { employeeCode: "asc" },
    select: {
      id: true,
      employeeCode: true,
      firstName: true,
      lastName: true,
      employmentStatus: true,
      department: { select: { name: true } },
      designation: { select: { title: true } },
      salaryStructures: {
        orderBy: [{ effectiveFrom: "desc" }, { createdAt: "desc" }],
        include: {
          template: { select: { id: true, name: true } },
          createdBy: { select: { email: true } },
        },
      },
    },
  });

  return employees.map((e) => ({
    employeeId: e.id,
    employeeCode: e.employeeCode,
    fullName: `${e.firstName} ${e.lastName}`,
    department: e.department?.name ?? "—",
    designation: e.designation?.title ?? "—",
    activeStructure: e.salaryStructures.find((s) => s.isActive) ?? e.salaryStructures[0] ?? null,
    revisionHistory: e.salaryStructures,
  }));
}

export async function upsertSalaryStructure(
  ctx: AuthContext,
  input: {
    employeeId: string;
    templateId?: string | null;
    effectiveFrom: string;
    basicSalary: number;
    hra: number;
    conveyanceAllowance: number;
    medicalAllowance: number;
    specialAllowance: number;
    otherAllowance: number;
    additionalAllowances: number;
    fixedDeductions: number;
    overtimeHourlyRateOverride?: number | null;
    revisionCalculationMode?: RevisionCalculationMode;
    revisionReason?: string | null;
    notes?: string | null;
  },
  ipAddress: string | null
) {
  if (!hasPermission(ctx, PERMISSIONS.SALARY_STRUCTURE_MANAGE)) {
    throw new ApiError(403, "Forbidden: cannot manage salary structures");
  }

  const emp = await prisma.employee.findFirst({
    where: { id: input.employeeId, companyId: ctx.companyId },
  });
  if (!emp) {
    throw new ApiError(404, "Employee not found");
  }

  const monthlyFixedSalary = round2(
    input.basicSalary +
      input.hra +
      input.conveyanceAllowance +
      input.medicalAllowance +
      input.specialAllowance +
      input.otherAllowance
  );

  if (monthlyFixedSalary <= 0) {
    throw new ApiError(400, "Monthly fixed salary must be greater than zero");
  }

  const effectiveDate = toDateOnly(input.effectiveFrom);
  const dayBeforeEffective = new Date(effectiveDate.getTime() - 24 * 60 * 60 * 1000);

  return prisma.$transaction(async (tx) => {
    const previous = await tx.salaryStructure.findFirst({
      where: { employeeId: input.employeeId, isActive: true },
      orderBy: { effectiveFrom: "desc" },
    });

    if (previous) {
      await tx.salaryStructure.update({
        where: { id: previous.id },
        data: {
          isActive: false,
          effectiveTo:
            dayBeforeEffective >= previous.effectiveFrom ? dayBeforeEffective : previous.effectiveFrom,
        },
      });
    }

    const created = await tx.salaryStructure.create({
      data: {
        companyId: ctx.companyId,
        employeeId: input.employeeId,
        templateId: input.templateId ?? null,
        effectiveFrom: effectiveDate,
        basicSalary: input.basicSalary,
        hra: input.hra,
        conveyanceAllowance: input.conveyanceAllowance,
        medicalAllowance: input.medicalAllowance,
        specialAllowance: input.specialAllowance,
        otherAllowance: input.otherAllowance,
        monthlyFixedSalary,
        additionalAllowances: input.additionalAllowances,
        fixedDeductions: input.fixedDeductions,
        overtimeHourlyRateOverride: input.overtimeHourlyRateOverride ?? null,
        revisionCalculationMode:
          input.revisionCalculationMode ?? RevisionCalculationMode.PROPORTIONATE,
        revisionReason: input.revisionReason ?? null,
        notes: input.notes ?? null,
        isActive: true,
        createdByUserId: ctx.userId,
      },
    });

    await recordAuditLog(
      {
        companyId: ctx.companyId,
        actorUserId: ctx.userId,
        action: previous ? "SALARY_REVISION_CREATED" : "SALARY_STRUCTURE_CREATED",
        entityType: "SalaryStructure",
        entityId: created.id,
        before: previous
          ? {
              monthlyFixedSalary: Number(previous.monthlyFixedSalary),
              fixedDeductions: Number(previous.fixedDeductions),
              effectiveFrom: formatDateOnly(previous.effectiveFrom),
            }
          : null,
        after: {
          employeeId: input.employeeId,
          effectiveFrom: input.effectiveFrom,
          monthlyFixedSalary,
          additionalAllowances: input.additionalAllowances,
          fixedDeductions: input.fixedDeductions,
          revisionCalculationMode: created.revisionCalculationMode,
          revisionReason: input.revisionReason ?? null,
        },
        ipAddress,
      },
      tx
    );

    return created;
  });
}

export async function listPayrollPeriods(ctx: AuthContext) {
  if (!hasAnyPermission(ctx, [PERMISSIONS.PAYROLL_READ_ALL, PERMISSIONS.PAYROLL_MANAGE])) {
    throw new ApiError(403, "Forbidden: payroll access denied");
  }

  return prisma.payrollPeriod.findMany({
    where: { companyId: ctx.companyId },
    include: {
      _count: { select: { records: true } },
      records: {
        select: {
          netPayableSalary: true,
          overtimeAmount: true,
          paymentStatus: true,
        },
      },
    },
    orderBy: [{ year: "desc" }, { month: "desc" }],
  });
}

export async function getPayrollPeriodDetail(ctx: AuthContext, periodId: string) {
  if (!hasAnyPermission(ctx, [PERMISSIONS.PAYROLL_READ_ALL, PERMISSIONS.PAYROLL_MANAGE])) {
    throw new ApiError(403, "Forbidden: payroll access denied");
  }

  const period = await prisma.payrollPeriod.findFirst({
    where: { id: periodId, companyId: ctx.companyId },
    include: {
      generatedBy: { select: { email: true } },
      approvedBy: { select: { email: true } },
      finalizedBy: { select: { email: true } },
      reopenedBy: { select: { email: true } },
      records: {
        orderBy: { employee: { employeeCode: "asc" } },
        include: {
          employee: {
            select: {
              id: true,
              employeeCode: true,
              firstName: true,
              lastName: true,
              department: { select: { name: true } },
              designation: { select: { title: true } },
            },
          },
          salaryStructure: true,
          adjustments: {
            orderBy: { createdAt: "asc" },
            include: { createdBy: { select: { email: true } } },
          },
        },
      },
    },
  });

  if (!period) {
    throw new ApiError(404, "Payroll period not found");
  }

  // Identify pending attendance corrections / overtime approvals for this month
  const [pendingCorrections, pendingOvertimes, pendingLeaves, missingSalaryCount] =
    await Promise.all([
      prisma.attendanceCorrection.count({
        where: {
          status: ApprovalStatus.PENDING,
          attendanceRecord: {
            companyId: ctx.companyId,
            attendanceDate: { gte: period.startDate, lte: period.endDate },
          },
        },
      }),
      prisma.overtimeRecord.count({
        where: {
          companyId: ctx.companyId,
          status: ApprovalStatus.PENDING,
          workDate: { gte: period.startDate, lte: period.endDate },
        },
      }),
      prisma.leaveApplication.count({
        where: {
          companyId: ctx.companyId,
          status: {
            in: [
              LeaveApplicationStatus.PENDING,
              LeaveApplicationStatus.CANCELLATION_REQUESTED,
            ],
          },
          startDate: { lte: period.endDate },
          endDate: { gte: period.startDate },
        },
      }),
      prisma.employee.count({
        where: {
          companyId: ctx.companyId,
          employmentStatus: { not: EmploymentStatus.INACTIVE },
          salaryStructures: { none: { isActive: true } },
        },
      }),
    ]);

  const missingAttendanceTotal = period.records.reduce((sum, rec) => {
    const snap = rec.breakdownJson as { attendance?: { missingAttendanceDays?: number } } | null;
    return sum + (snap?.attendance?.missingAttendanceDays ?? 0);
  }, 0);

  return {
    period,
    warnings: {
      pendingCorrections,
      pendingOvertimes,
      pendingLeaves,
      missingSalaryCount,
      missingAttendanceTotal,
    },
  };
}

export async function generateMonthlyPayroll(
  ctx: AuthContext,
  input: { year: number; month: number; notes?: string },
  ipAddress: string | null
) {
  if (!hasPermission(ctx, PERMISSIONS.PAYROLL_MANAGE)) {
    throw new ApiError(403, "Forbidden: only authorized HR/Admin can generate payroll");
  }

  const cal = getMonthCalendarInfo(input.year, input.month);
  const startDate = toDateOnly(cal.startDateIso);
  const endDate = toDateOnly(cal.endDateIso);

  const existingPeriod = await prisma.payrollPeriod.findUnique({
    where: {
      companyId_year_month: {
        companyId: ctx.companyId,
        year: input.year,
        month: input.month,
      },
    },
  });

  if (existingPeriod?.status === PayrollPeriodStatus.FINALIZED) {
    throw new ApiError(
      409,
      "Payroll for this month is finalized and locked. Only an Admin can reopen it before recalculating."
    );
  }

  const [company, holidays, employees] = await Promise.all([
    prisma.companySettings.findUniqueOrThrow({ where: { id: ctx.companyId } }),
    prisma.holiday.findMany({
      where: {
        companyId: ctx.companyId,
        holidayDate: { gte: startDate, lte: endDate },
      },
    }),
    prisma.employee.findMany({
      where: {
        companyId: ctx.companyId,
        joiningDate: { lte: endDate },
        OR: [{ deactivatedAt: null }, { deactivatedAt: { gte: startDate } }],
      },
      include: {
        salaryStructures: {
          where: { effectiveFrom: { lte: endDate } },
          orderBy: [{ effectiveFrom: "asc" }, { createdAt: "asc" }],
        },
      },
      orderBy: { employeeCode: "asc" },
    }),
  ]);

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
  const todayIso = getZonedParts(new Date(), company.timezone).isoDate;
  const evaluateAbsentUpToIso =
    cal.endDateIso < todayIso ? cal.endDateIso : todayIso;

  const employeeIds = employees.map((e) => e.id);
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

  const skippedWithoutSalary: { employeeCode: string; fullName: string }[] = [];

  const result = await prisma.$transaction(async (tx) => {
    const period = existingPeriod
      ? await tx.payrollPeriod.update({
          where: { id: existingPeriod.id },
          data: {
            status: PayrollPeriodStatus.CALCULATED,
            generatedByUserId: ctx.userId,
            generatedAt: new Date(),
            notes: input.notes ?? existingPeriod.notes,
          },
        })
      : await tx.payrollPeriod.create({
          data: {
            companyId: ctx.companyId,
            year: input.year,
            month: input.month,
            startDate,
            endDate,
            totalCalendarDays: cal.totalCalendarDays,
            status: PayrollPeriodStatus.CALCULATED,
            generatedByUserId: ctx.userId,
            generatedAt: new Date(),
            notes: input.notes ?? null,
          },
        });

    for (const emp of employees) {
      if (emp.salaryStructures.length === 0) {
        skippedWithoutSalary.push({
          employeeCode: emp.employeeCode,
          fullName: `${emp.firstName} ${emp.lastName}`,
        });
        continue;
      }

      // Filter structures active at any point in this month (latest <= monthStart + any effective inside month)
      const beforeOrAtStart = emp.salaryStructures.filter(
        (s) => formatDateOnly(s.effectiveFrom) <= cal.startDateIso
      );
      const insideMonth = emp.salaryStructures.filter(
        (s) =>
          formatDateOnly(s.effectiveFrom) > cal.startDateIso &&
          formatDateOnly(s.effectiveFrom) <= cal.endDateIso
      );
      const structuresInMonth = [
        ...(beforeOrAtStart.length > 0 ? [beforeOrAtStart[beforeOrAtStart.length - 1]] : []),
        ...insideMonth,
      ];
      const latestStructure =
        structuresInMonth[structuresInMonth.length - 1] ??
        emp.salaryStructures[emp.salaryStructures.length - 1];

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

      const empOtRows = approvedOvertimes.filter((o) => o.employeeId === emp.id);
      const approvedOtMins = empOtRows.reduce((sum, o) => sum + o.approvedMinutes, 0);

      const summary = summarizeMonthlyAttendance({
        year: input.year,
        month: input.month,
        workingDays: shiftRule.config.workingDays,
        calendarOverrides,
        attendanceByDate: empAttMap,
        approvedLeaves: empLeaves,
        approvedPayrollOvertimeMinutes: approvedOtMins,
        joiningDateIso: formatDateOnly(emp.joiningDate),
        deactivatedDateIso: emp.deactivatedAt ? formatDateOnly(emp.deactivatedAt) : null,
        evaluateAbsentUpToIso,
      });

      const existingRecord = await tx.payrollRecord.findUnique({
        where: {
          payrollPeriodId_employeeId: {
            payrollPeriodId: period.id,
            employeeId: emp.id,
          },
        },
        include: { adjustments: true },
      });

      const salaryCalc = calculateMonthlySalary({
        monthlyFixedSalary: Number(latestStructure.monthlyFixedSalary),
        additionalAllowances: Number(latestStructure.additionalAllowances),
        fixedDeductions: Number(latestStructure.fixedDeductions),
        salaryVersionsInMonth: structuresInMonth.map((s) => ({
          id: s.id,
          effectiveFromIso: formatDateOnly(s.effectiveFrom),
          monthlyFixedSalary: Number(s.monthlyFixedSalary),
          additionalAllowances: Number(s.additionalAllowances),
          fixedDeductions: Number(s.fixedDeductions),
          overtimeHourlyRateOverride: s.overtimeHourlyRateOverride
            ? Number(s.overtimeHourlyRateOverride)
            : null,
          revisionCalculationMode: s.revisionCalculationMode,
        })),
        attendance: summary,
        regularDailyWorkingHours: shiftRule.config.regularWorkingHours,
        overtimeRateMode: company.overtimeRateMode,
        overtimeMultiplier: Number(company.overtimeMultiplier),
        overtimeFixedHourlyRate: Number(company.overtimeFixedHourlyRate),
        overtimeHourlyRateOverride: latestStructure.overtimeHourlyRateOverride
          ? Number(latestStructure.overtimeHourlyRateOverride)
          : null,
        lateDeductionPerOccurrence: Number(company.lateDeductionAmount),
        earlyDepartureDeductionPerOccurrence: Number(company.earlyDepartureDeductionAmount),
        adjustments: (existingRecord?.adjustments ?? []).map((a) => ({
          type: a.adjustmentType,
          amount: Number(a.amount),
        })),
      });

      const breakdownSnapshot = {
        components: {
          basicSalary: Number(latestStructure.basicSalary),
          hra: Number(latestStructure.hra),
          conveyanceAllowance: Number(latestStructure.conveyanceAllowance),
          medicalAllowance: Number(latestStructure.medicalAllowance),
          specialAllowance: Number(latestStructure.specialAllowance),
          otherAllowance: Number(latestStructure.otherAllowance),
          baseAdditionalAllowances: Number(latestStructure.additionalAllowances),
          fixedDeductions: Number(latestStructure.fixedDeductions),
        },
        shift: {
          name: shiftRule.shiftName,
          source: shiftRule.shiftSource,
          regularDailyWorkingHours: shiftRule.config.regularWorkingHours,
        },
        attendance: {
          ...summary,
          dayDetails: undefined,
        },
        salary: salaryCalc,
        overtimeBreakdown: {
          autoDetectedMinutes: empOtRows
            .filter((o) => o.sourceType === "AUTO_DETECTED")
            .reduce((s, o) => s + o.approvedMinutes, 0),
          manualAllocatedMinutes: empOtRows
            .filter((o) => o.sourceType === "MANUAL_ALLOCATION")
            .reduce((s, o) => s + o.approvedMinutes, 0),
          recurringAllocatedMinutes: empOtRows
            .filter((o) => o.sourceType === "RECURRING_ALLOCATION")
            .reduce((s, o) => s + o.approvedMinutes, 0),
          employeeClaimMinutes: empOtRows
            .filter((o) => o.sourceType === "EMPLOYEE_CLAIM")
            .reduce((s, o) => s + o.approvedMinutes, 0),
        },
        overtimePolicy: {
          mode: company.overtimeRateMode,
          multiplier: Number(company.overtimeMultiplier),
          fixedHourlyRate: Number(company.overtimeFixedHourlyRate),
          employeeOverride: latestStructure.overtimeHourlyRateOverride
            ? Number(latestStructure.overtimeHourlyRateOverride)
            : null,
        },
        deductionPolicy: {
          lateGraceMinutes: company.gracePeriodMinutes,
          lateDeductionPerOccurrence: Number(company.lateDeductionAmount),
          earlyDepartureGraceMinutes: company.earlyDepartureGraceMinutes,
          earlyDepartureDeductionPerOccurrence: Number(company.earlyDepartureDeductionAmount),
        },
      };

      const recordPayload = {
        salaryStructureId: latestStructure.id,
        monthlyFixedSalary: salaryCalc.monthlyFixedSalary,
        totalCalendarDays: summary.totalCalendarDays,
        totalWorkingDays: summary.totalWorkingDays,
        presentDays: summary.presentDays,
        paidLeaveDays: summary.paidLeaveDays,
        unpaidLeaveDays: summary.unpaidLeaveDays,
        absentDays: summary.absentDays,
        holidayDays: summary.holidayDays,
        weeklyOffDays: summary.weeklyOffDays,
        payableDays: summary.payableDays,
        dailySalary: salaryCalc.dailySalary,
        attendanceSalary: salaryCalc.attendanceSalary,
        approvedOvertimeMinutes: summary.approvedOvertimeMinutes,
        approvedOvertimeHours: summary.approvedOvertimeHours,
        overtimeHourlyRate: salaryCalc.overtimeHourlyRate,
        overtimeAmount: salaryCalc.overtimeAmount,
        additionalAllowances: salaryCalc.additionalAllowances,
        lateArrivalsCount: summary.lateArrivalsCount,
        lateDeductionAmount: salaryCalc.lateDeductionAmount,
        earlyDeparturesCount: summary.earlyDeparturesCount,
        earlyDepartureDeductionAmount: salaryCalc.earlyDepartureDeductionAmount,
        deductionsAmount: salaryCalc.deductionsAmount,
        manualAdjustmentAmount: salaryCalc.manualAdjustmentAmount,
        netPayableSalary: salaryCalc.netPayableSalary,
        breakdownJson: breakdownSnapshot as unknown as Prisma.InputJsonValue,
      };

      if (existingRecord) {
        await tx.payrollRecord.update({
          where: { id: existingRecord.id },
          data: recordPayload,
        });
      } else {
        await tx.payrollRecord.create({
          data: {
            companyId: ctx.companyId,
            payrollPeriodId: period.id,
            employeeId: emp.id,
            ...recordPayload,
          },
        });
      }
    }

    await recordAuditLog(
      {
        companyId: ctx.companyId,
        actorUserId: ctx.userId,
        action: "PAYROLL_GENERATED",
        entityType: "PayrollPeriod",
        entityId: period.id,
        after: {
          year: input.year,
          month: input.month,
          processedCount: employees.length - skippedWithoutSalary.length,
          skippedWithoutSalaryCount: skippedWithoutSalary.length,
        },
        ipAddress,
      },
      tx
    );

    return period;
  });

  return { period: result, skippedWithoutSalary };
}

export async function addPayrollAdjustment(
  ctx: AuthContext,
  input: {
    payrollRecordId: string;
    adjustmentType: PayrollAdjustmentType;
    label: string;
    amount: number;
    reason: string;
  },
  ipAddress: string | null
) {
  if (!hasPermission(ctx, PERMISSIONS.PAYROLL_MANAGE)) {
    throw new ApiError(403, "Forbidden: cannot adjust payroll records");
  }

  const record = await prisma.payrollRecord.findUnique({
    where: { id: input.payrollRecordId },
    include: {
      payrollPeriod: true,
      salaryStructure: true,
      adjustments: true,
    },
  });

  if (!record || record.companyId !== ctx.companyId) {
    throw new ApiError(404, "Payroll record not found");
  }
  if (record.payrollPeriod.status === PayrollPeriodStatus.FINALIZED) {
    throw new ApiError(409, "Payroll period is finalized and locked against adjustments");
  }

  return prisma.$transaction(async (tx) => {
    const adj = await tx.payrollAdjustment.create({
      data: {
        payrollRecordId: record.id,
        adjustmentType: input.adjustmentType,
        label: input.label,
        amount: input.amount,
        reason: input.reason,
        createdByUserId: ctx.userId,
      },
    });

    const allAdjustments = [...record.adjustments, adj];
    let extraAllowances = Number(record.salaryStructure.additionalAllowances);
    let totalDeductions =
      Number(record.salaryStructure.fixedDeductions) +
      Number(record.lateDeductionAmount) +
      Number(record.earlyDepartureDeductionAmount);
    let manualNetDelta = 0;

    for (const item of allAdjustments) {
      const amt = Number(item.amount);
      switch (item.adjustmentType) {
        case PayrollAdjustmentType.ALLOWANCE:
        case PayrollAdjustmentType.BONUS:
          extraAllowances += amt;
          break;
        case PayrollAdjustmentType.DEDUCTION:
          totalDeductions += amt;
          break;
        case PayrollAdjustmentType.MANUAL_ADDITION:
          manualNetDelta += amt;
          break;
        case PayrollAdjustmentType.MANUAL_DEDUCTION:
          manualNetDelta -= amt;
          break;
      }
    }

    extraAllowances = round2(extraAllowances);
    totalDeductions = round2(totalDeductions);
    manualNetDelta = round2(manualNetDelta);

    const netPayableSalary = round2(
      Math.max(
        0,
        Number(record.attendanceSalary) +
          Number(record.overtimeAmount) +
          extraAllowances -
          totalDeductions +
          manualNetDelta
      )
    );

    const updated = await tx.payrollRecord.update({
      where: { id: record.id },
      data: {
        additionalAllowances: extraAllowances,
        deductionsAmount: totalDeductions,
        manualAdjustmentAmount: manualNetDelta,
        netPayableSalary,
      },
    });

    await recordAuditLog(
      {
        companyId: ctx.companyId,
        actorUserId: ctx.userId,
        action: "PAYROLL_ADJUSTMENT_ADDED",
        entityType: "PayrollRecord",
        entityId: record.id,
        before: { netPayableSalary: Number(record.netPayableSalary) },
        after: { ...input, netPayableSalary },
        ipAddress,
      },
      tx
    );

    return updated;
  });
}

export async function finalizeOrReviewPayrollPeriod(
  ctx: AuthContext,
  periodId: string,
  action: "REVIEWED" | "FINALIZED",
  ipAddress: string | null
) {
  if (!hasPermission(ctx, PERMISSIONS.PAYROLL_MANAGE)) {
    throw new ApiError(403, "Forbidden: cannot approve or finalize payroll");
  }

  const period = await prisma.payrollPeriod.findFirst({
    where: { id: periodId, companyId: ctx.companyId },
    include: {
      records: {
        include: {
          employee: { select: { id: true, userId: true, employeeCode: true } },
        },
      },
    },
  });

  if (!period) {
    throw new ApiError(404, "Payroll period not found");
  }
  if (period.status === PayrollPeriodStatus.FINALIZED) {
    throw new ApiError(409, "Payroll period is already finalized and locked");
  }
  if (period.records.length === 0) {
    throw new ApiError(400, "Cannot finalize an empty payroll period");
  }

  return prisma.$transaction(async (tx) => {
    if (action === "REVIEWED") {
      const updated = await tx.payrollPeriod.update({
        where: { id: period.id },
        data: {
          status: PayrollPeriodStatus.REVIEWED,
          approvedByUserId: ctx.userId,
          approvedAt: new Date(),
        },
      });
      await recordAuditLog(
        {
          companyId: ctx.companyId,
          actorUserId: ctx.userId,
          action: "PAYROLL_REVIEWED",
          entityType: "PayrollPeriod",
          entityId: period.id,
          ipAddress,
        },
        tx
      );
      return updated;
    }

    // FINALIZED: lock period, issue payslip numbers, publish to employees
    const ym = `${period.year}${String(period.month).padStart(2, "0")}`;
    const now = new Date();

    for (const rec of period.records) {
      const slipNo = rec.payslipNumber ?? `SFT-PAY-${ym}-${rec.employee.employeeCode}`;
      await tx.payrollRecord.update({
        where: { id: rec.id },
        data: {
          isPublished: true,
          publishedAt: now,
          payslipNumber: slipNo,
        },
      });
    }

    const updated = await tx.payrollPeriod.update({
      where: { id: period.id },
      data: {
        status: PayrollPeriodStatus.FINALIZED,
        approvedByUserId: period.approvedByUserId ?? ctx.userId,
        approvedAt: period.approvedAt ?? now,
        finalizedByUserId: ctx.userId,
        finalizedAt: now,
      },
    });

    await createNotificationsBulk(
      period.records.map((rec) => ({
        companyId: ctx.companyId,
        userId: rec.employee.userId,
        category: "PAYROLL",
        title: `Salary Slip Published (${period.year}-${String(period.month).padStart(2, "0")})`,
        body: `Your monthly salary slip is finalized. Net payable: INR ${Number(rec.netPayableSalary).toFixed(2)}.`,
        actionUrl: "/payroll/my-payslips",
      })),
      tx
    );

    await recordAuditLog(
      {
        companyId: ctx.companyId,
        actorUserId: ctx.userId,
        action: "PAYROLL_FINALIZED",
        entityType: "PayrollPeriod",
        entityId: period.id,
        after: { recordCount: period.records.length, finalizedAt: now.toISOString() },
        ipAddress,
      },
      tx
    );

    return updated;
  });
}

export async function reopenPayrollPeriod(
  ctx: AuthContext,
  periodId: string,
  reason: string,
  ipAddress: string | null
) {
  if (!hasPermission(ctx, PERMISSIONS.PAYROLL_REOPEN)) {
    throw new ApiError(403, "Forbidden: only authorized Super Admin can reopen finalized payroll");
  }

  const period = await prisma.payrollPeriod.findFirst({
    where: { id: periodId, companyId: ctx.companyId },
  });
  if (!period) {
    throw new ApiError(404, "Payroll period not found");
  }
  if (period.status !== PayrollPeriodStatus.FINALIZED) {
    throw new ApiError(400, "Only finalized payroll periods can be reopened");
  }

  return prisma.$transaction(async (tx) => {
    await tx.payrollRecord.updateMany({
      where: { payrollPeriodId: period.id },
      data: { isPublished: false },
    });

    const updated = await tx.payrollPeriod.update({
      where: { id: period.id },
      data: {
        status: PayrollPeriodStatus.REVIEWED,
        reopenedByUserId: ctx.userId,
        reopenedAt: new Date(),
        reopenReason: reason,
      },
    });

    await recordAuditLog(
      {
        companyId: ctx.companyId,
        actorUserId: ctx.userId,
        action: "PAYROLL_REOPENED",
        entityType: "PayrollPeriod",
        entityId: period.id,
        before: { status: PayrollPeriodStatus.FINALIZED },
        after: { status: PayrollPeriodStatus.REVIEWED, reason },
        ipAddress,
      },
      tx
    );

    return updated;
  });
}

export async function updatePayrollRecordPayment(
  ctx: AuthContext,
  recordId: string,
  paymentStatus: PayrollPaymentStatus,
  paidAmount: number | undefined,
  ipAddress: string | null
) {
  if (!hasPermission(ctx, PERMISSIONS.PAYROLL_MANAGE)) {
    throw new ApiError(403, "Forbidden: cannot update payment status");
  }

  const record = await prisma.payrollRecord.findUnique({
    where: { id: recordId },
  });
  if (!record || record.companyId !== ctx.companyId) {
    throw new ApiError(404, "Payroll record not found");
  }

  const net = Number(record.netPayableSalary);
  const resolvedPaid =
    paymentStatus === PayrollPaymentStatus.PAID
      ? (paidAmount ?? net)
      : paymentStatus === PayrollPaymentStatus.PENDING
        ? 0
        : (paidAmount ?? Number(record.paidAmount));

  const updated = await prisma.payrollRecord.update({
    where: { id: recordId },
    data: {
      paymentStatus,
      paidAmount: resolvedPaid,
    },
  });

  await recordAuditLog({
    companyId: ctx.companyId,
    actorUserId: ctx.userId,
    action: "PAYROLL_PAYMENT_UPDATED",
    entityType: "PayrollRecord",
    entityId: record.id,
    before: { paymentStatus: record.paymentStatus, paidAmount: Number(record.paidAmount) },
    after: { paymentStatus, paidAmount: resolvedPaid },
    ipAddress,
  });

  return updated;
}

export async function listMyPayslips(ctx: AuthContext) {
  if (!ctx.employeeId) {
    throw new ApiError(400, "No employee profile linked to this account");
  }

  return prisma.payrollRecord.findMany({
    where: {
      companyId: ctx.companyId,
      employeeId: ctx.employeeId,
      isPublished: true,
      payrollPeriod: { status: PayrollPeriodStatus.FINALIZED },
    },
    include: {
      payrollPeriod: {
        select: { year: true, month: true, startDate: true, endDate: true, finalizedAt: true },
      },
      adjustments: true,
    },
    orderBy: [{ payrollPeriod: { year: "desc" } }, { payrollPeriod: { month: "desc" } }],
  });
}

export async function getPayrollRecordDetail(ctx: AuthContext, recordId: string) {
  const record = await prisma.payrollRecord.findUnique({
    where: { id: recordId },
    include: {
      payrollPeriod: true,
      employee: {
        select: {
          id: true,
          employeeCode: true,
          firstName: true,
          lastName: true,
          joiningDate: true,
          department: { select: { name: true } },
          designation: { select: { title: true } },
        },
      },
      salaryStructure: true,
      adjustments: {
        include: { createdBy: { select: { email: true } } },
        orderBy: { createdAt: "asc" },
      },
    },
  });

  if (!record || record.companyId !== ctx.companyId) {
    throw new ApiError(404, "Payroll record not found");
  }

  if (!canViewPayrollRecord(ctx, record.employeeId, record.isPublished)) {
    throw new ApiError(403, "Forbidden: you do not have access to this salary record");
  }

  return record;
}
