import { AttendanceStatus } from "@prisma/client";
import { getZonedParts, parseTimeToMinutes, zonedDateTimeToUtc } from "@/lib/timezone";

export interface ShiftRuleConfig {
  startTime: string; // HH:mm
  endTime: string; // HH:mm
  breakDurationMinutes: number;
  regularWorkingHours: number;
  workingDays: number[];
  graceMinutes: number;
  earlyDepartureGraceMinutes: number;
  halfDayMinutes: number;
  fullDayMinutes: number;
  overtimeThresholdMinutes: number;
  timezone: string;
}

export interface CheckInEvaluation {
  lateMinutes: number;
  initialStatus: AttendanceStatus;
}

export interface CheckOutEvaluation {
  workedMinutes: number;
  earlyDepartureMinutes: number;
  overtimeMinutes: number;
  finalStatus: AttendanceStatus;
}

/**
 * Computes the UTC Date for the shift's fixed end time on the check-in's local date
 * (handling overnight shifts where endTime <= startTime).
 */
export function getScheduledShiftBoundsUtc(
  attendanceDateIso: string,
  shift: Pick<ShiftRuleConfig, "startTime" | "endTime" | "timezone">
): { shiftStartUtc: Date; shiftEndUtc: Date } {
  const shiftStartUtc = zonedDateTimeToUtc(attendanceDateIso, shift.startTime, shift.timezone);
  let shiftEndUtc = zonedDateTimeToUtc(attendanceDateIso, shift.endTime, shift.timezone);

  const startMins = parseTimeToMinutes(shift.startTime);
  const endMins = parseTimeToMinutes(shift.endTime);
  if (endMins <= startMins) {
    shiftEndUtc = new Date(shiftEndUtc.getTime() + 24 * 60 * 60 * 1000);
  }

  return { shiftStartUtc, shiftEndUtc };
}

/**
 * Evaluates check-in timestamp against shift start + late grace period in company timezone.
 */
export function evaluateCheckIn(
  checkInAt: Date,
  shift: ShiftRuleConfig,
  isWfh: boolean
): CheckInEvaluation {
  const zoned = getZonedParts(checkInAt, shift.timezone);
  const punchMinutes = zoned.hour * 60 + zoned.minute;
  const shiftStartMinutes = parseTimeToMinutes(shift.startTime);
  const delta = punchMinutes - shiftStartMinutes;

  const isLate = delta > shift.graceMinutes;
  const lateMinutes = isLate ? delta : 0;

  let initialStatus: AttendanceStatus;
  if (isWfh) {
    initialStatus = isLate ? AttendanceStatus.LATE : AttendanceStatus.WFH;
  } else {
    initialStatus = isLate ? AttendanceStatus.LATE : AttendanceStatus.PRESENT;
  }

  return {
    lateMinutes,
    initialStatus,
  };
}

/**
 * Evaluates full attendance day upon check-out, correction approval, or HR manual edit.
 * Overtime is measured strictly after fixed shift end time (breaks do not extend shift end).
 */
export function evaluateCheckOut(
  checkInAt: Date,
  checkOutAt: Date,
  shift: ShiftRuleConfig,
  isWfh: boolean,
  options?: { isOffDay?: boolean }
): CheckOutEvaluation {
  if (checkOutAt.getTime() < checkInAt.getTime()) {
    throw new Error("Check-out time cannot be earlier than check-in time");
  }

  const workedMinutes = Math.floor((checkOutAt.getTime() - checkInAt.getTime()) / 60000);
  const checkInDateIso = getZonedParts(checkInAt, shift.timezone).isoDate;
  const { shiftEndUtc } = getScheduledShiftBoundsUtc(checkInDateIso, shift);

  // Off-day / holiday work: entire worked duration is extra work for HR compensation choice
  if (options?.isOffDay) {
    return {
      workedMinutes,
      earlyDepartureMinutes: 0,
      overtimeMinutes: workedMinutes >= shift.overtimeThresholdMinutes ? workedMinutes : 0,
      finalStatus: isWfh ? AttendanceStatus.WFH : AttendanceStatus.PRESENT,
    };
  }

  const checkInEval = evaluateCheckIn(checkInAt, shift, isWfh);

  // Fixed shift end time overtime detection (break duration never pushes shiftEndUtc)
  const extraAfterShiftEnd = Math.floor((checkOutAt.getTime() - shiftEndUtc.getTime()) / 60000);
  const overtimeMinutes =
    extraAfterShiftEnd >= shift.overtimeThresholdMinutes ? extraAfterShiftEnd : 0;

  // Early departure check against fixed shift end time minus early departure grace
  const rawEarlyMinutes = Math.floor((shiftEndUtc.getTime() - checkOutAt.getTime()) / 60000);
  const earlyDepartureMinutes =
    rawEarlyMinutes > shift.earlyDepartureGraceMinutes ? rawEarlyMinutes : 0;

  let finalStatus: AttendanceStatus;
  if (workedMinutes < shift.halfDayMinutes) {
    finalStatus = AttendanceStatus.ABSENT;
  } else if (workedMinutes < shift.fullDayMinutes) {
    finalStatus = AttendanceStatus.HALF_DAY;
  } else if (checkInEval.lateMinutes > 0) {
    finalStatus = AttendanceStatus.LATE;
  } else if (isWfh) {
    finalStatus = AttendanceStatus.WFH;
  } else {
    finalStatus = AttendanceStatus.PRESENT;
  }

  return {
    workedMinutes,
    earlyDepartureMinutes,
    overtimeMinutes,
    finalStatus,
  };
}
