import { z } from "zod";
import { CompOffGrantUnit, OvertimeCompensationMode } from "@prisma/client";

export const punchSchema = z.object({
  action: z.enum(["CHECK_IN", "CHECK_OUT"]),
  isWfh: z.boolean().optional().default(false),
  notes: z.string().trim().max(300).optional(),
});

export const createCorrectionSchema = z
  .object({
    attendanceDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be YYYY-MM-DD"),
    requestedCheckInAt: z.string().datetime({ offset: true }).optional().nullable(),
    requestedCheckOutAt: z.string().datetime({ offset: true }).optional().nullable(),
    reason: z.string().trim().min(5, "Please explain the missed punch or correction").max(500),
  })
  .refine((v) => v.requestedCheckInAt || v.requestedCheckOutAt, {
    message: "Provide at least one proposed check-in or check-out timestamp",
  });

export const reviewActionSchema = z.object({
  decision: z.enum(["APPROVED", "REJECTED"]),
  comment: z.string().trim().max(500).optional(),
});

export const createOvertimeSchema = z.object({
  workDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be YYYY-MM-DD"),
  extraMinutes: z.number().int().min(15, "Minimum 15 minutes").max(720, "Maximum 12 hours"),
  compensationMode: z.nativeEnum(OvertimeCompensationMode).default(OvertimeCompensationMode.PAYROLL_OT),
  reason: z.string().trim().min(5, "Provide reason for overtime").max(500),
});

export const reviewOvertimeSchema = z.object({
  decision: z.enum(["APPROVED", "REJECTED"]),
  approvedMinutes: z.number().int().min(0).max(720).optional(),
  compensationMode: z.nativeEnum(OvertimeCompensationMode).optional(),
  compOffGrantUnit: z.nativeEnum(CompOffGrantUnit).optional(),
  comment: z.string().trim().max(500).optional(),
});

export const manualAllocateOvertimeSchema = z
  .object({
    employeeId: z.string().uuid(),
    mode: z.enum(["SINGLE_DATE", "MULTIPLE_DATES", "DATE_RANGE"]),
    workDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    dates: z.array(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)).optional(),
    startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    extraMinutes: z.number().int().min(15).max(720),
    autoApprove: z.boolean().default(false),
    reason: z.string().trim().min(5, "Reason is required").max(500),
  })
  .refine(
    (v) =>
      (v.mode === "SINGLE_DATE" && Boolean(v.workDate)) ||
      (v.mode === "MULTIPLE_DATES" && Boolean(v.dates && v.dates.length > 0)) ||
      (v.mode === "DATE_RANGE" && Boolean(v.startDate && v.endDate)),
    { message: "Provide valid date(s) for the selected allocation mode" }
  );

export const createOvertimeScheduleSchema = z.object({
  employeeId: z.string().uuid(),
  label: z.string().trim().min(2).max(120),
  weekdays: z.array(z.number().int().min(0).max(6)).min(1, "Select at least one weekday"),
  minutesPerDay: z.number().int().min(15).max(720),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  autoApprove: z.boolean().default(false),
  reason: z.string().trim().min(5, "Reason is required").max(500),
});
