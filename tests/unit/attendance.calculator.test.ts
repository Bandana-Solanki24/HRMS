import { describe, expect, it } from "vitest";
import { AttendanceStatus } from "@prisma/client";
import {
  evaluateCheckIn,
  evaluateCheckOut,
  ShiftRuleConfig,
} from "@/modules/attendance/attendance.calculator";

const IST_SHIFT: ShiftRuleConfig = {
  startTime: "09:30",
  endTime: "18:30",
  breakDurationMinutes: 60,
  regularWorkingHours: 9,
  workingDays: [1, 2, 3, 4, 5],
  graceMinutes: 10,
  earlyDepartureGraceMinutes: 10,
  halfDayMinutes: 240,
  fullDayMinutes: 480,
  overtimeThresholdMinutes: 30,
  timezone: "Asia/Kolkata",
};

describe("Attendance Calculator (Asia/Kolkata)", () => {
  it("marks on-time check-in as PRESENT", () => {
    // 09:30 IST = 04:00 UTC
    const res = evaluateCheckIn(new Date("2026-12-03T04:00:00.000Z"), IST_SHIFT, false);
    expect(res.initialStatus).toBe(AttendanceStatus.PRESENT);
    expect(res.lateMinutes).toBe(0);
  });

  it("allows exact 10-minute grace boundary without marking LATE", () => {
    // 09:40 IST = 04:10 UTC
    const res = evaluateCheckIn(new Date("2026-12-03T04:10:00.000Z"), IST_SHIFT, false);
    expect(res.initialStatus).toBe(AttendanceStatus.PRESENT);
    expect(res.lateMinutes).toBe(0);
  });

  it("marks check-in after 10-minute grace as LATE with exact lateMinutes", () => {
    // 09:41 IST = 04:11 UTC (11 mins after 09:30)
    const res = evaluateCheckIn(new Date("2026-12-03T04:11:00.000Z"), IST_SHIFT, false);
    expect(res.initialStatus).toBe(AttendanceStatus.LATE);
    expect(res.lateMinutes).toBe(11);
  });

  it("marks on-time WFH check-in as WFH, and late WFH as LATE", () => {
    const onTime = evaluateCheckIn(new Date("2026-12-03T04:05:00.000Z"), IST_SHIFT, true);
    expect(onTime.initialStatus).toBe(AttendanceStatus.WFH);

    const lateWfh = evaluateCheckIn(new Date("2026-12-03T04:20:00.000Z"), IST_SHIFT, true);
    expect(lateWfh.initialStatus).toBe(AttendanceStatus.LATE);
    expect(lateWfh.lateMinutes).toBe(20);
  });

  it("measures overtime strictly past fixed shift end (18:30) regardless of break duration", () => {
    const inAt = new Date("2026-12-03T04:00:00.000Z"); // 09:30 IST

    // 20:00 IST = 14:30 UTC -> 90 mins past fixed 18:30 shift end (break does NOT extend shift end)
    const otAt8pm = evaluateCheckOut(
      inAt,
      new Date("2026-12-03T14:30:00.000Z"),
      IST_SHIFT,
      false
    );
    expect(otAt8pm.finalStatus).toBe(AttendanceStatus.PRESENT);
    expect(otAt8pm.workedMinutes).toBe(630);
    expect(otAt8pm.overtimeMinutes).toBe(90);
    expect(otAt8pm.earlyDepartureMinutes).toBe(0);
  });

  it("detects early departure past grace period while still evaluating day status", () => {
    const inAt = new Date("2026-12-03T04:00:00.000Z"); // 09:30 IST

    // 18:22 IST = 12:52 UTC (8 mins early <= 10 min grace -> no early departure flag)
    const withinGrace = evaluateCheckOut(
      inAt,
      new Date("2026-12-03T12:52:00.000Z"),
      IST_SHIFT,
      false
    );
    expect(withinGrace.earlyDepartureMinutes).toBe(0);

    // 18:05 IST = 12:35 UTC (25 mins early > 10 min grace -> 25m early departure, 515m worked >= 480m)
    const earlyLeave = evaluateCheckOut(
      inAt,
      new Date("2026-12-03T12:35:00.000Z"),
      IST_SHIFT,
      false
    );
    expect(earlyLeave.earlyDepartureMinutes).toBe(25);
    expect(earlyLeave.overtimeMinutes).toBe(0);
    expect(earlyLeave.finalStatus).toBe(AttendanceStatus.PRESENT);
  });

  it("computes half day, absent, and off-day full duration as overtime", () => {
    const inAt = new Date("2026-12-03T04:00:00.000Z"); // 09:30 IST

    // 14:30 IST = 09:00 UTC -> 300 mins worked (5h) -> HALF_DAY
    const halfDay = evaluateCheckOut(
      inAt,
      new Date("2026-12-03T09:00:00.000Z"),
      IST_SHIFT,
      false
    );
    expect(halfDay.finalStatus).toBe(AttendanceStatus.HALF_DAY);
    expect(halfDay.overtimeMinutes).toBe(0);

    // 11:30 IST = 06:00 UTC -> 120 mins worked (2h) -> ABSENT
    const absent = evaluateCheckOut(
      inAt,
      new Date("2026-12-03T06:00:00.000Z"),
      IST_SHIFT,
      false
    );
    expect(absent.finalStatus).toBe(AttendanceStatus.ABSENT);

    // Off-day work (e.g. Saturday 10:00 - 15:00 = 300 mins) -> entire worked duration is OT
    const offDay = evaluateCheckOut(
      new Date("2026-12-05T04:30:00.000Z"),
      new Date("2026-12-05T09:30:00.000Z"),
      IST_SHIFT,
      false,
      { isOffDay: true }
    );
    expect(offDay.workedMinutes).toBe(300);
    expect(offDay.overtimeMinutes).toBe(300);
    expect(offDay.earlyDepartureMinutes).toBe(0);
  });

  it("rejects check-out earlier than check-in", () => {
    expect(() =>
      evaluateCheckOut(
        new Date("2026-12-03T10:00:00.000Z"),
        new Date("2026-12-03T09:00:00.000Z"),
        IST_SHIFT,
        false
      )
    ).toThrow();
  });
});
