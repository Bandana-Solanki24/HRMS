import {
  AttendanceStatus,
  CalendarDayType,
  LeaveDayPortion,
  OvertimeRateMode,
  PayrollAdjustmentType,
  RevisionCalculationMode,
} from "@prisma/client";

export function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export interface MonthCalendarInfo {
  year: number;
  month: number; // 1-12
  totalCalendarDays: number;
  startDateIso: string;
  endDateIso: string;
  allDatesIso: string[];
}

export function getMonthCalendarInfo(year: number, month: number): MonthCalendarInfo {
  if (month < 1 || month > 12) {
    throw new Error(`Invalid month: ${month}`);
  }
  const totalCalendarDays = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const mm = String(month).padStart(2, "0");
  const allDatesIso: string[] = [];
  for (let d = 1; d <= totalCalendarDays; d++) {
    allDatesIso.push(`${year}-${mm}-${String(d).padStart(2, "0")}`);
  }
  return {
    year,
    month,
    totalCalendarDays,
    startDateIso: allDatesIso[0],
    endDateIso: allDatesIso[allDatesIso.length - 1],
    allDatesIso,
  };
}

export interface CalendarOverrideEntry {
  dateIso: string;
  dayType: CalendarDayType;
  isOptional: boolean;
}

export function isScheduledWorkingDay(
  dateIso: string,
  workingDays: number[],
  calendarOverrides: Map<string, CalendarOverrideEntry>
): { isWorkingDay: boolean; isHoliday: boolean; isWeeklyOff: boolean } {
  const override = calendarOverrides.get(dateIso);
  if (override) {
    if (override.dayType === CalendarDayType.SPECIAL_WORKING_DAY) {
      return { isWorkingDay: true, isHoliday: false, isWeeklyOff: false };
    }
    if (!override.isOptional) {
      return { isWorkingDay: false, isHoliday: true, isWeeklyOff: false };
    }
  }
  const weekday = new Date(`${dateIso}T00:00:00.000Z`).getUTCDay();
  if (workingDays.includes(weekday)) {
    return { isWorkingDay: true, isHoliday: false, isWeeklyOff: false };
  }
  return { isWorkingDay: false, isHoliday: false, isWeeklyOff: true };
}

export interface AttendanceDayInput {
  dateIso: string;
  status: AttendanceStatus;
  lateMinutes: number;
  earlyDepartureMinutes?: number;
  workedMinutes: number;
}

export interface ApprovedLeaveSpanInput {
  startDateIso: string;
  endDateIso: string;
  dayPortion: LeaveDayPortion;
  paidDays: number;
  unpaidDays: number;
  totalDays: number;
}

export interface MonthlyAttendanceSummaryInput {
  year: number;
  month: number;
  workingDays: number[]; // 0 (Sun) - 6 (Sat)
  calendarOverrides?: Map<string, CalendarOverrideEntry>;
  holidayDatesIso?: Set<string>;
  attendanceByDate: Map<string, AttendanceDayInput>;
  approvedLeaves: ApprovedLeaveSpanInput[];
  approvedPayrollOvertimeMinutes: number;
  joiningDateIso?: string;
  deactivatedDateIso?: string | null;
  evaluateAbsentUpToIso?: string;
}

export interface DayPayabilityDetail {
  dateIso: string;
  isWorkingDay: boolean;
  payableCredit: number; // 0, 0.5, or 1 on working days
}

export interface MonthlyAttendanceSummary {
  year: number;
  month: number;
  totalCalendarDays: number;
  totalWorkingDays: number;
  presentDays: number;
  halfDays: number;
  paidLeaveDays: number;
  unpaidLeaveDays: number;
  absentDays: number;
  holidayDays: number;
  weeklyOffDays: number;
  lateArrivalsCount: number;
  earlyDeparturesCount: number;
  missingAttendanceDays: number;
  payableDays: number;
  approvedOvertimeMinutes: number;
  approvedOvertimeHours: number;
  dayDetails: DayPayabilityDetail[];
}

export function summarizeMonthlyAttendance(
  input: MonthlyAttendanceSummaryInput
): MonthlyAttendanceSummary {
  const cal = getMonthCalendarInfo(input.year, input.month);

  const overridesMap = new Map<string, CalendarOverrideEntry>(input.calendarOverrides ?? []);
  for (const hIso of input.holidayDatesIso ?? []) {
    if (!overridesMap.has(hIso)) {
      overridesMap.set(hIso, {
        dateIso: hIso,
        dayType: CalendarDayType.PUBLIC_HOLIDAY,
        isOptional: false,
      });
    }
  }

  let totalWorkingDays = 0;
  let presentDays = 0;
  let halfDays = 0;
  let paidLeaveDays = 0;
  let unpaidLeaveDays = 0;
  let absentDays = 0;
  let holidayDays = 0;
  let weeklyOffDays = 0;
  let lateArrivalsCount = 0;
  let earlyDeparturesCount = 0;
  let missingAttendanceDays = 0;
  let payableDays = 0;
  const dayDetails: DayPayabilityDetail[] = [];

  for (const dateIso of cal.allDatesIso) {
    const dayMeta = isScheduledWorkingDay(dateIso, input.workingDays, overridesMap);

    if (dayMeta.isWorkingDay) {
      totalWorkingDays += 1;
    } else if (dayMeta.isHoliday) {
      holidayDays += 1;
    } else if (dayMeta.isWeeklyOff) {
      weeklyOffDays += 1;
    }

    // Pro-rata bounds for mid-month joiners / exits
    if (input.joiningDateIso && dateIso < input.joiningDateIso) {
      dayDetails.push({ dateIso, isWorkingDay: dayMeta.isWorkingDay, payableCredit: 0 });
      continue;
    }
    if (input.deactivatedDateIso && dateIso > input.deactivatedDateIso) {
      dayDetails.push({ dateIso, isWorkingDay: dayMeta.isWorkingDay, payableCredit: 0 });
      continue;
    }

    const att = input.attendanceByDate.get(dateIso);

    // Late & early counts apply to scheduled working days where punch exists
    if (dayMeta.isWorkingDay && att) {
      if (att.lateMinutes > 0) lateArrivalsCount += 1;
      if ((att.earlyDepartureMinutes ?? 0) > 0) earlyDeparturesCount += 1;
    }

    if (!dayMeta.isWorkingDay) {
      // Weekly offs & holidays do not contribute to working-day payableDays or absences
      dayDetails.push({ dateIso, isWorkingDay: false, payableCredit: 0 });
      continue;
    }

    // Scheduled working day: check approved leaves first
    const leavesOnDay = input.approvedLeaves.filter(
      (l) => dateIso >= l.startDateIso && dateIso <= l.endDateIso
    );

    const fullLeave = leavesOnDay.find((l) => l.dayPortion === LeaveDayPortion.FULL);
    if (fullLeave) {
      // Allocate proportional paid vs unpaid ratio if leave span was partially unpaid
      const total = fullLeave.totalDays > 0 ? fullLeave.totalDays : 1;
      const paidShare = round2(fullLeave.paidDays / total);
      const unpaidShare = round2(1 - paidShare);
      paidLeaveDays += paidShare;
      unpaidLeaveDays += unpaidShare;
      payableDays += paidShare;
      dayDetails.push({ dateIso, isWorkingDay: true, payableCredit: paidShare });
      continue;
    }

    const halfLeaves = leavesOnDay.filter((l) => l.dayPortion !== LeaveDayPortion.FULL);
    if (halfLeaves.length > 0) {
      let dayPayCredit = 0;
      for (const hl of halfLeaves.slice(0, 2)) {
        const isPaidHalf = hl.paidDays > 0 && hl.unpaidDays === 0;
        if (isPaidHalf) {
          paidLeaveDays += 0.5;
          dayPayCredit += 0.5;
        } else {
          unpaidLeaveDays += 0.5;
        }
      }
      if (halfLeaves.length === 1) {
        if (
          att &&
          (att.status === AttendanceStatus.PRESENT ||
            att.status === AttendanceStatus.WFH ||
            att.status === AttendanceStatus.LATE ||
            att.status === AttendanceStatus.HALF_DAY)
        ) {
          presentDays += 0.5;
          dayPayCredit += 0.5;
        } else if (!input.evaluateAbsentUpToIso || dateIso <= input.evaluateAbsentUpToIso) {
          absentDays += 0.5;
        } else {
          dayPayCredit += 0.5;
        }
      }
      payableDays += dayPayCredit;
      dayDetails.push({ dateIso, isWorkingDay: true, payableCredit: dayPayCredit });
      continue;
    }

    if (att) {
      switch (att.status) {
        case AttendanceStatus.PRESENT:
        case AttendanceStatus.WFH:
        case AttendanceStatus.LATE:
          presentDays += 1;
          payableDays += 1;
          dayDetails.push({ dateIso, isWorkingDay: true, payableCredit: 1 });
          break;
        case AttendanceStatus.HALF_DAY:
          halfDays += 1;
          presentDays += 0.5;
          absentDays += 0.5;
          payableDays += 0.5;
          dayDetails.push({ dateIso, isWorkingDay: true, payableCredit: 0.5 });
          break;
        case AttendanceStatus.ON_LEAVE:
          paidLeaveDays += 1;
          payableDays += 1;
          dayDetails.push({ dateIso, isWorkingDay: true, payableCredit: 1 });
          break;
        case AttendanceStatus.ABSENT:
        case AttendanceStatus.MISSED_PUNCH:
          absentDays += 1;
          if (att.status === AttendanceStatus.MISSED_PUNCH) missingAttendanceDays += 1;
          dayDetails.push({ dateIso, isWorkingDay: true, payableCredit: 0 });
          break;
        case AttendanceStatus.HOLIDAY:
        case AttendanceStatus.WEEKLY_OFF:
          dayDetails.push({ dateIso, isWorkingDay: true, payableCredit: 1 });
          payableDays += 1;
          break;
      }
      continue;
    }

    // Working day with no attendance and no leave
    if (!input.evaluateAbsentUpToIso || dateIso <= input.evaluateAbsentUpToIso) {
      absentDays += 1;
      missingAttendanceDays += 1;
      dayDetails.push({ dateIso, isWorkingDay: true, payableCredit: 0 });
    } else {
      // Future working day in active month preview: scheduled payable until missed
      payableDays += 1;
      dayDetails.push({ dateIso, isWorkingDay: true, payableCredit: 1 });
    }
  }

  return {
    year: input.year,
    month: input.month,
    totalCalendarDays: cal.totalCalendarDays,
    totalWorkingDays,
    presentDays: round2(presentDays),
    halfDays,
    paidLeaveDays: round2(paidLeaveDays),
    unpaidLeaveDays: round2(unpaidLeaveDays),
    absentDays: round2(absentDays),
    holidayDays,
    weeklyOffDays,
    lateArrivalsCount,
    earlyDeparturesCount,
    missingAttendanceDays,
    payableDays: round2(payableDays),
    approvedOvertimeMinutes: input.approvedPayrollOvertimeMinutes,
    approvedOvertimeHours: round2(input.approvedPayrollOvertimeMinutes / 60),
    dayDetails,
  };
}

export interface SalaryStructureVersionInput {
  id: string;
  effectiveFromIso: string;
  monthlyFixedSalary: number;
  additionalAllowances: number;
  fixedDeductions: number;
  overtimeHourlyRateOverride?: number | null;
  revisionCalculationMode?: RevisionCalculationMode;
}

export interface SalaryCalculationInput {
  monthlyFixedSalary: number;
  additionalAllowances: number;
  fixedDeductions: number;
  /** Optional chronological salary versions active during this month for mid-month revisions */
  salaryVersionsInMonth?: SalaryStructureVersionInput[];
  attendance: MonthlyAttendanceSummary;
  regularDailyWorkingHours: number;
  overtimeRateMode: OvertimeRateMode;
  overtimeMultiplier: number;
  overtimeFixedHourlyRate: number;
  overtimeHourlyRateOverride?: number | null;
  lateDeductionPerOccurrence?: number;
  earlyDepartureDeductionPerOccurrence?: number;
  adjustments?: { type: PayrollAdjustmentType; amount: number }[];
}

export interface SalaryCalculationResult {
  monthlyFixedSalary: number;
  totalCalendarDays: number;
  totalWorkingDays: number;
  payableDays: number;
  dailySalary: number;
  normalHourlyRate: number;
  attendanceSalary: number;
  approvedOvertimeHours: number;
  overtimeHourlyRate: number;
  overtimeAmount: number;
  additionalAllowances: number;
  lateArrivalsCount: number;
  lateDeductionAmount: number;
  earlyDeparturesCount: number;
  earlyDepartureDeductionAmount: number;
  deductionsAmount: number;
  manualAdjustmentAmount: number;
  netPayableSalary: number;
  revisionApplied: boolean;
}

export function calculateMonthlySalary(
  input: SalaryCalculationInput
): SalaryCalculationResult {
  const { attendance } = input;
  const denominatorDays =
    attendance.totalWorkingDays > 0
      ? attendance.totalWorkingDays
      : attendance.totalCalendarDays;

  const workingHoursPerDay =
    input.regularDailyWorkingHours > 0 ? input.regularDailyWorkingHours : 9;

  // Handle mid-month salary revisions (Proportionate vs Full Month Revised)
  let effectiveMonthlySalary = input.monthlyFixedSalary;
  let effectiveAdditionalAllowances = input.additionalAllowances;
  let effectiveFixedDeductions = input.fixedDeductions;
  let effectiveOtOverride = input.overtimeHourlyRateOverride;
  let attendanceSalary = 0;
  let revisionApplied = false;

  const versions = (input.salaryVersionsInMonth ?? [])
    .slice()
    .sort((a, b) => a.effectiveFromIso.localeCompare(b.effectiveFromIso));

  const latestVersion = versions[versions.length - 1];
  const monthStartIso = `${attendance.year}-${String(attendance.month).padStart(2, "0")}-01`;

  if (
    versions.length > 1 &&
    latestVersion &&
    latestVersion.effectiveFromIso > monthStartIso &&
    latestVersion.revisionCalculationMode === RevisionCalculationMode.PROPORTIONATE
  ) {
    revisionApplied = true;
    effectiveMonthlySalary = latestVersion.monthlyFixedSalary;
    effectiveAdditionalAllowances = latestVersion.additionalAllowances;
    effectiveFixedDeductions = latestVersion.fixedDeductions;
    effectiveOtOverride = latestVersion.overtimeHourlyRateOverride;

    for (const day of attendance.dayDetails) {
      if (!day.isWorkingDay || day.payableCredit === 0) continue;
      // Pick the latest version whose effectiveFromIso <= day.dateIso (fallback to first)
      let activeVer = versions[0];
      for (const v of versions) {
        if (v.effectiveFromIso <= day.dateIso) {
          activeVer = v;
        }
      }
      attendanceSalary += (activeVer.monthlyFixedSalary / denominatorDays) * day.payableCredit;
    }
    attendanceSalary = round2(attendanceSalary);
  } else {
    if (versions.length > 1 && latestVersion) {
      revisionApplied = true;
      effectiveMonthlySalary = latestVersion.monthlyFixedSalary;
      effectiveAdditionalAllowances = latestVersion.additionalAllowances;
      effectiveFixedDeductions = latestVersion.fixedDeductions;
      effectiveOtOverride = latestVersion.overtimeHourlyRateOverride;
    }

    const exactDailySalary = effectiveMonthlySalary / denominatorDays;
    attendanceSalary =
      attendance.payableDays === denominatorDays
        ? round2(effectiveMonthlySalary)
        : round2(exactDailySalary * attendance.payableDays);
  }

  // Exact daily and normal hourly rates from effective monthly salary & working days
  const exactDailySalary = effectiveMonthlySalary / denominatorDays;
  const dailySalary = round2(exactDailySalary);
  const exactNormalHourly = exactDailySalary / workingHoursPerDay;
  const normalHourlyRate = round2(exactNormalHourly);

  let exactOvertimeHourlyRate = 0;
  if (
    effectiveOtOverride !== null &&
    effectiveOtOverride !== undefined &&
    effectiveOtOverride > 0
  ) {
    exactOvertimeHourlyRate = effectiveOtOverride;
  } else if (input.overtimeRateMode === OvertimeRateMode.FIXED_HOURLY) {
    exactOvertimeHourlyRate = input.overtimeFixedHourlyRate;
  } else {
    exactOvertimeHourlyRate = exactNormalHourly * input.overtimeMultiplier;
  }

  const overtimeHourlyRate = round2(exactOvertimeHourlyRate);
  const overtimeAmount = round2(
    (attendance.approvedOvertimeMinutes / 60) * exactOvertimeHourlyRate
  );

  // Late arrival & early departure deductions
  const lateDeductionAmount = round2(
    attendance.lateArrivalsCount * (input.lateDeductionPerOccurrence ?? 0)
  );
  const earlyDepartureDeductionAmount = round2(
    attendance.earlyDeparturesCount * (input.earlyDepartureDeductionPerOccurrence ?? 0)
  );

  let extraAllowances = effectiveAdditionalAllowances;
  let totalDeductions =
    effectiveFixedDeductions + lateDeductionAmount + earlyDepartureDeductionAmount;
  let manualNetDelta = 0;

  for (const adj of input.adjustments ?? []) {
    switch (adj.type) {
      case PayrollAdjustmentType.ALLOWANCE:
      case PayrollAdjustmentType.BONUS:
        extraAllowances += adj.amount;
        break;
      case PayrollAdjustmentType.DEDUCTION:
        totalDeductions += adj.amount;
        break;
      case PayrollAdjustmentType.MANUAL_ADDITION:
        manualNetDelta += adj.amount;
        break;
      case PayrollAdjustmentType.MANUAL_DEDUCTION:
        manualNetDelta -= adj.amount;
        break;
    }
  }

  extraAllowances = round2(extraAllowances);
  totalDeductions = round2(totalDeductions);
  manualNetDelta = round2(manualNetDelta);

  const rawNet =
    attendanceSalary + overtimeAmount + extraAllowances - totalDeductions + manualNetDelta;
  const netPayableSalary = round2(Math.max(0, rawNet));

  return {
    monthlyFixedSalary: round2(effectiveMonthlySalary),
    totalCalendarDays: attendance.totalCalendarDays,
    totalWorkingDays: attendance.totalWorkingDays,
    payableDays: attendance.payableDays,
    dailySalary,
    normalHourlyRate,
    attendanceSalary,
    approvedOvertimeHours: attendance.approvedOvertimeHours,
    overtimeHourlyRate,
    overtimeAmount,
    additionalAllowances: extraAllowances,
    lateArrivalsCount: attendance.lateArrivalsCount,
    lateDeductionAmount,
    earlyDeparturesCount: attendance.earlyDeparturesCount,
    earlyDepartureDeductionAmount,
    deductionsAmount: totalDeductions,
    manualAdjustmentAmount: manualNetDelta,
    netPayableSalary,
    revisionApplied,
  };
}
