import { describe, expect, it } from "vitest";
import {
  AttendanceStatus,
  CalendarDayType,
  LeaveDayPortion,
  OvertimeRateMode,
  PayrollAdjustmentType,
  RevisionCalculationMode,
} from "@prisma/client";
import {
  calculateMonthlySalary,
  DayPayabilityDetail,
  getMonthCalendarInfo,
  summarizeMonthlyAttendance,
} from "@/modules/payroll/payroll.calculator";
import { generatePayslipPdfBytes } from "@/modules/payroll/payslip.pdf";

function makeWorkingDayDetails(datesIso: string[], workingSet: Set<string>): DayPayabilityDetail[] {
  return datesIso.map((dateIso) => ({
    dateIso,
    isWorkingDay: workingSet.has(dateIso),
    payableCredit: workingSet.has(dateIso) ? 1 : 0,
  }));
}

describe("Payroll & Monthly Attendance Calculator", () => {
  it("computes exact calendar days for 28, 29, 30, and 31-day months", () => {
    expect(getMonthCalendarInfo(2024, 2).totalCalendarDays).toBe(29);
    expect(getMonthCalendarInfo(2026, 2).totalCalendarDays).toBe(28);
    expect(getMonthCalendarInfo(2026, 4).totalCalendarDays).toBe(30);
    expect(getMonthCalendarInfo(2026, 1).totalCalendarDays).toBe(31);
  });

  it("matches exact Working Days denominator & 2x normal hourly OT formula (30,000 / 22 / 9 * 2 * 2 = 606.06)", () => {
    const result = calculateMonthlySalary({
      monthlyFixedSalary: 30000,
      additionalAllowances: 0,
      fixedDeductions: 0,
      attendance: {
        year: 2026,
        month: 4,
        totalCalendarDays: 30,
        totalWorkingDays: 22,
        presentDays: 22,
        halfDays: 0,
        paidLeaveDays: 0,
        unpaidLeaveDays: 0,
        absentDays: 0,
        holidayDays: 0,
        weeklyOffDays: 8,
        lateArrivalsCount: 0,
        earlyDeparturesCount: 0,
        missingAttendanceDays: 0,
        payableDays: 22,
        approvedOvertimeMinutes: 120, // 2 hours
        approvedOvertimeHours: 2,
        dayDetails: [],
      },
      regularDailyWorkingHours: 9,
      overtimeRateMode: OvertimeRateMode.MULTIPLIER,
      overtimeMultiplier: 2,
      overtimeFixedHourlyRate: 0,
    });

    expect(result.dailySalary).toBe(1363.64); // 30000 / 22
    expect(result.normalHourlyRate).toBe(151.52); // 30000 / 22 / 9
    expect(result.overtimeHourlyRate).toBe(303.03); // * 2
    expect(result.overtimeAmount).toBe(606.06); // * 2 hrs
    expect(result.attendanceSalary).toBe(30000);
    expect(result.netPayableSalary).toBe(30606.06);
  });

  it("applies late arrival and early departure deductions alongside fixed & manual adjustments", () => {
    const result = calculateMonthlySalary({
      monthlyFixedSalary: 22000,
      additionalAllowances: 0,
      fixedDeductions: 500,
      attendance: {
        year: 2026,
        month: 4,
        totalCalendarDays: 30,
        totalWorkingDays: 22,
        presentDays: 20,
        halfDays: 0,
        paidLeaveDays: 1,
        unpaidLeaveDays: 0,
        absentDays: 1,
        holidayDays: 0,
        weeklyOffDays: 8,
        lateArrivalsCount: 3,
        earlyDeparturesCount: 2,
        missingAttendanceDays: 0,
        payableDays: 21,
        approvedOvertimeMinutes: 0,
        approvedOvertimeHours: 0,
        dayDetails: [],
      },
      regularDailyWorkingHours: 9,
      overtimeRateMode: OvertimeRateMode.MULTIPLIER,
      overtimeMultiplier: 2,
      overtimeFixedHourlyRate: 0,
      lateDeductionPerOccurrence: 150, // 3 * 150 = 450
      earlyDepartureDeductionPerOccurrence: 100, // 2 * 100 = 200
      adjustments: [
        { type: PayrollAdjustmentType.BONUS, amount: 1000 },
        { type: PayrollAdjustmentType.MANUAL_DEDUCTION, amount: 250 },
      ],
    });

    expect(result.dailySalary).toBe(1000);
    expect(result.attendanceSalary).toBe(21000);
    expect(result.lateDeductionAmount).toBe(450);
    expect(result.earlyDepartureDeductionAmount).toBe(200);
    expect(result.deductionsAmount).toBe(1150); // 500 + 450 + 200
    expect(result.additionalAllowances).toBe(1000);
    expect(result.manualAdjustmentAmount).toBe(-250);
    expect(result.netPayableSalary).toBe(20600); // 21000 + 1000 - 1150 - 250
  });

  it("supports mid-month salary revisions in both PROPORTIONATE and FULL_MONTH_REVISED modes", () => {
    const cal = getMonthCalendarInfo(2026, 4); // April 2026: 22 Mon-Fri working days
    const workingDates = cal.allDatesIso.filter((d) => {
      const wd = new Date(`${d}T00:00:00.000Z`).getUTCDay();
      return wd >= 1 && wd <= 5;
    });
    expect(workingDates).toHaveLength(22);

    const dayDetails = makeWorkingDayDetails(cal.allDatesIso, new Set(workingDates));
    const baseSummary = {
      year: 2026,
      month: 4,
      totalCalendarDays: 30,
      totalWorkingDays: 22,
      presentDays: 22,
      halfDays: 0,
      paidLeaveDays: 0,
      unpaidLeaveDays: 0,
      absentDays: 0,
      holidayDays: 0,
      weeklyOffDays: 8,
      lateArrivalsCount: 0,
      earlyDeparturesCount: 0,
      missingAttendanceDays: 0,
      payableDays: 22,
      approvedOvertimeMinutes: 0,
      approvedOvertimeHours: 0,
      dayDetails,
    };

    // April 1..15 has 11 Mon-Fri working days; April 16..30 has 11 Mon-Fri working days
    const versions = [
      {
        id: "ver-1",
        monthlyFixedSalary: 22000,
        additionalAllowances: 0,
        fixedDeductions: 0,
        overtimeHourlyRateOverride: null,
        effectiveFromIso: "2026-01-01",
        revisionCalculationMode: RevisionCalculationMode.PROPORTIONATE,
      },
      {
        id: "ver-2",
        monthlyFixedSalary: 44000,
        additionalAllowances: 0,
        fixedDeductions: 0,
        overtimeHourlyRateOverride: null,
        effectiveFromIso: "2026-04-16",
        revisionCalculationMode: RevisionCalculationMode.PROPORTIONATE,
      },
    ];

    const propResult = calculateMonthlySalary({
      monthlyFixedSalary: 44000,
      additionalAllowances: 0,
      fixedDeductions: 0,
      attendance: baseSummary,
      regularDailyWorkingHours: 9,
      overtimeRateMode: OvertimeRateMode.MULTIPLIER,
      overtimeMultiplier: 2,
      overtimeFixedHourlyRate: 0,
      salaryVersionsInMonth: versions,
    });
    // 11 * (22000/22) + 11 * (44000/22) = 11,000 + 22,000 = 33,000
    expect(propResult.revisionApplied).toBe(true);
    expect(propResult.attendanceSalary).toBe(33000);

    const fullMonthResult = calculateMonthlySalary({
      monthlyFixedSalary: 44000,
      additionalAllowances: 0,
      fixedDeductions: 0,
      attendance: baseSummary,
      regularDailyWorkingHours: 9,
      overtimeRateMode: OvertimeRateMode.MULTIPLIER,
      overtimeMultiplier: 2,
      overtimeFixedHourlyRate: 0,
      salaryVersionsInMonth: [
        versions[0],
        { ...versions[1], revisionCalculationMode: RevisionCalculationMode.FULL_MONTH_REVISED },
      ],
    });
    expect(fullMonthResult.revisionApplied).toBe(true);
    expect(fullMonthResult.attendanceSalary).toBe(44000);
  });

  it("summarizes working days with public holidays, special working days, excess-to-unpaid leave split, and early departures", () => {
    const attMap = new Map<
      string,
      {
        dateIso: string;
        status: AttendanceStatus;
        lateMinutes: number;
        earlyDepartureMinutes?: number;
        workedMinutes: number;
      }
    >();

    const cal = getMonthCalendarInfo(2026, 4); // 22 Mon-Fri
    for (const d of cal.allDatesIso) {
      const wd = new Date(`${d}T00:00:00.000Z`).getUTCDay();
      if (wd >= 1 && wd <= 5) {
        attMap.set(d, {
          dateIso: d,
          status: AttendanceStatus.PRESENT,
          lateMinutes: 0,
          earlyDepartureMinutes: 0,
          workedMinutes: 540,
        });
      }
    }

    // Apr 2: Late + Early departure
    attMap.set("2026-04-02", {
      dateIso: "2026-04-02",
      status: AttendanceStatus.LATE,
      lateMinutes: 15,
      earlyDepartureMinutes: 20,
      workedMinutes: 500,
    });
    // Apr 3: Half day (0.5 present, 0.5 absent)
    attMap.set("2026-04-03", {
      dateIso: "2026-04-03",
      status: AttendanceStatus.HALF_DAY,
      lateMinutes: 0,
      earlyDepartureMinutes: 0,
      workedMinutes: 270,
    });
    // Apr 6: Missing punch -> Absent (missingAttendanceDays + 1)
    attMap.delete("2026-04-06");
    // Apr 14: Public holiday -> remove from working days
    attMap.delete("2026-04-14");
    // Apr 11 (Saturday): Special Working Day worked
    attMap.set("2026-04-11", {
      dateIso: "2026-04-11",
      status: AttendanceStatus.PRESENT,
      lateMinutes: 0,
      workedMinutes: 540,
    });

    const overrides = new Map([
      [
        "2026-04-14",
        { dateIso: "2026-04-14", dayType: CalendarDayType.PUBLIC_HOLIDAY, isOptional: false },
      ],
      [
        "2026-04-11",
        { dateIso: "2026-04-11", dayType: CalendarDayType.SPECIAL_WORKING_DAY, isOptional: false },
      ],
    ]);

    const summary = summarizeMonthlyAttendance({
      year: 2026,
      month: 4,
      workingDays: [1, 2, 3, 4, 5],
      calendarOverrides: overrides,
      attendanceByDate: attMap,
      approvedLeaves: [
        // 2-day leave split: 1 paid, 1 excess unpaid
        {
          startDateIso: "2026-04-15",
          endDateIso: "2026-04-16",
          dayPortion: LeaveDayPortion.FULL,
          paidDays: 1,
          unpaidDays: 1,
          totalDays: 2,
        },
      ],
      approvedPayrollOvertimeMinutes: 180,
      evaluateAbsentUpToIso: "2026-04-30",
    });

    // 22 weekdays - 1 holiday + 1 special working day = 22 working days
    expect(summary.totalCalendarDays).toBe(30);
    expect(summary.totalWorkingDays).toBe(22);
    expect(summary.holidayDays).toBe(1);
    expect(summary.weeklyOffDays).toBe(7); // 8 weekend days minus 1 special working Saturday
    expect(summary.lateArrivalsCount).toBe(1);
    expect(summary.earlyDeparturesCount).toBe(1);
    expect(summary.missingAttendanceDays).toBe(1);
    expect(summary.paidLeaveDays).toBe(1);
    expect(summary.unpaidLeaveDays).toBe(1);
    expect(summary.absentDays).toBe(1.5); // 0.5 half day + 1 missing attendance day
    expect(summary.payableDays).toBe(19.5); // 22 working - 1 unpaid leave - 1.5 absent
    expect(summary.approvedOvertimeHours).toBe(3);
  });

  it("generates a valid PDF payslip binary starting with %PDF-", async () => {
    const bytes = await generatePayslipPdfBytes({
      companyName: "Softrica Innovation Private Limited",
      payslipNumber: "PAY-202604-SFT001",
      periodLabel: "April 2026",
      employeeCode: "SFT-001",
      employeeName: "Test Employee",
      department: "Engineering",
      designation: "Senior Engineer",
      monthlyFixedSalary: 30000,
      totalWorkingDays: 22,
      totalCalendarDays: 30,
      presentDays: 22,
      paidLeaveDays: 0,
      unpaidLeaveDays: 0,
      absentDays: 0,
      payableDays: 22,
      dailySalary: 1363.64,
      attendanceSalary: 30000,
      approvedOvertimeHours: 2,
      overtimeHourlyRate: 303.03,
      overtimeAmount: 606.06,
      additionalAllowances: 0,
      lateArrivalsCount: 0,
      lateDeductionAmount: 0,
      earlyDeparturesCount: 0,
      earlyDepartureDeductionAmount: 0,
      fixedDeductions: 0,
      totalDeductions: 0,
      manualAdjustmentAmount: 0,
      netPayableSalary: 30606.06,
      paymentStatus: "PAID",
      adjustments: [],
    });

    expect(bytes.length).toBeGreaterThan(500);
    const header = Buffer.from(bytes.slice(0, 5)).toString("ascii");
    expect(header).toBe("%PDF-");
  });
});
