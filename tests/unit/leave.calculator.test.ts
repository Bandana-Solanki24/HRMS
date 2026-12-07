import { describe, expect, it } from "vitest";
import { LeaveDayPortion } from "@prisma/client";
import {
  calculateAvailableLeaveBalance,
  calculateRequestedLeaveDays,
  hasOverlappingLeave,
} from "@/modules/leave/leave.calculator";

describe("Leave Calculator", () => {
  const monToFri = [1, 2, 3, 4, 5];

  it("calculates available balance accurately with floating point precision", () => {
    expect(
      calculateAvailableLeaveBalance({
        openingBalance: 12,
        accrued: 1.5,
        adjusted: -1,
        used: 2.5,
        pending: 0.5,
      })
    ).toBe(9.5);
  });

  it("excludes weekends and holidays when counting full-day leave", () => {
    // 2026-12-04 (Fri) to 2026-12-07 (Mon) -> Sat 5 & Sun 6 excluded = 2 days
    const res = calculateRequestedLeaveDays({
      startDateIso: "2026-12-04",
      endDateIso: "2026-12-07",
      dayPortion: LeaveDayPortion.FULL,
      allowsHalfDay: true,
      workingDays: monToFri,
      holidayDatesIso: new Set(),
    });
    expect(res.totalDays).toBe(2);
    expect(res.chargeableDates).toEqual(["2026-12-04", "2026-12-07"]);

    // With 2026-12-04 as a holiday -> only 1 chargeable day
    const withHol = calculateRequestedLeaveDays({
      startDateIso: "2026-12-04",
      endDateIso: "2026-12-07",
      dayPortion: LeaveDayPortion.FULL,
      allowsHalfDay: true,
      workingDays: monToFri,
      holidayDatesIso: new Set(["2026-12-04"]),
    });
    expect(withHol.totalDays).toBe(1);
  });

  it("deducts 0.5 day for valid half-day leave and rejects multi-day half-day", () => {
    const half = calculateRequestedLeaveDays({
      startDateIso: "2026-12-03",
      endDateIso: "2026-12-03",
      dayPortion: LeaveDayPortion.FIRST_HALF,
      allowsHalfDay: true,
      workingDays: monToFri,
      holidayDatesIso: new Set(),
    });
    expect(half.totalDays).toBe(0.5);

    expect(() =>
      calculateRequestedLeaveDays({
        startDateIso: "2026-12-03",
        endDateIso: "2026-12-04",
        dayPortion: LeaveDayPortion.FIRST_HALF,
        allowsHalfDay: true,
        workingDays: monToFri,
        holidayDatesIso: new Set(),
      })
    ).toThrow();
  });

  it("prevents overlapping leaves while allowing FIRST_HALF + SECOND_HALF on same day", () => {
    const existing = [
      {
        startDateIso: "2026-12-10",
        endDateIso: "2026-12-10",
        dayPortion: LeaveDayPortion.FIRST_HALF,
      },
    ];

    expect(
      hasOverlappingLeave("2026-12-10", "2026-12-10", LeaveDayPortion.SECOND_HALF, existing)
    ).toBe(false);

    expect(
      hasOverlappingLeave("2026-12-10", "2026-12-10", LeaveDayPortion.FIRST_HALF, existing)
    ).toBe(true);

    expect(
      hasOverlappingLeave("2026-12-09", "2026-12-11", LeaveDayPortion.FULL, existing)
    ).toBe(true);
  });
});
