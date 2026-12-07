import { LeaveDayPortion } from "@prisma/client";
import { enumerateDateStrings, toDateOnly } from "@/lib/timezone";

export interface LeaveCalculationInput {
  startDateIso: string;
  endDateIso: string;
  dayPortion: LeaveDayPortion;
  allowsHalfDay: boolean;
  workingDays: number[]; // 0 (Sun) - 6 (Sat)
  holidayDatesIso: Set<string>;
}

export interface LeaveBalanceSnapshot {
  openingBalance: number;
  accrued: number;
  adjusted: number;
  used: number;
  pending: number;
}

export function calculateAvailableLeaveBalance(b: LeaveBalanceSnapshot): number {
  const total = b.openingBalance + b.accrued + b.adjusted - b.used - b.pending;
  return Math.round(total * 100) / 100;
}

export function calculateRequestedLeaveDays(input: LeaveCalculationInput): {
  totalDays: number;
  chargeableDates: string[];
} {
  if (input.dayPortion !== LeaveDayPortion.FULL) {
    if (!input.allowsHalfDay) {
      throw new Error("Selected leave type does not allow half-day leave");
    }
    if (input.startDateIso !== input.endDateIso) {
      throw new Error("Half-day leave can only be applied for a single date");
    }
  }

  const allDates = enumerateDateStrings(input.startDateIso, input.endDateIso);
  const chargeableDates = allDates.filter((iso) => {
    const d = toDateOnly(iso);
    const weekday = d.getUTCDay();
    const isWorkingDay = input.workingDays.includes(weekday);
    const isHoliday = input.holidayDatesIso.has(iso);
    return isWorkingDay && !isHoliday;
  });

  if (chargeableDates.length === 0) {
    throw new Error("Selected date range contains only weekly offs or company holidays");
  }

  const totalDays =
    input.dayPortion === LeaveDayPortion.FULL ? chargeableDates.length : 0.5;

  return { totalDays, chargeableDates };
}

export interface ExistingLeaveRange {
  startDateIso: string;
  endDateIso: string;
  dayPortion: LeaveDayPortion;
}

export function hasOverlappingLeave(
  startDateIso: string,
  endDateIso: string,
  dayPortion: LeaveDayPortion,
  existingRanges: ExistingLeaveRange[]
): boolean {
  for (const existing of existingRanges) {
    const overlapsDates =
      startDateIso <= existing.endDateIso && endDateIso >= existing.startDateIso;
    if (!overlapsDates) continue;

    // Two different halves on the same single date (FIRST_HALF + SECOND_HALF) are valid
    if (
      startDateIso === endDateIso &&
      existing.startDateIso === existing.endDateIso &&
      startDateIso === existing.startDateIso &&
      dayPortion !== LeaveDayPortion.FULL &&
      existing.dayPortion !== LeaveDayPortion.FULL &&
      dayPortion !== existing.dayPortion
    ) {
      continue;
    }

    return true;
  }

  return false;
}
