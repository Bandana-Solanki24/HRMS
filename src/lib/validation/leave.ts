import { z } from "zod";
import { AccrualMode, CalendarDayType, LeaveDayPortion } from "@prisma/client";

export const createLeaveTypeSchema = z.object({
  code: z
    .string()
    .trim()
    .min(2)
    .max(20)
    .toUpperCase()
    .regex(/^[A-Z0-9_]+$/),
  name: z.string().trim().min(2).max(80),
  isPaid: z.boolean().default(true),
  allowsHalfDay: z.boolean().default(true),
  requiresDocument: z.boolean().default(false),
  annualQuota: z.number().min(0).max(365),
  accrualMode: z.nativeEnum(AccrualMode).default(AccrualMode.UPFRONT),
  maxCarryForward: z.number().min(0).max(365).default(0),
});

export const applyLeaveSchema = z.object({
  leaveTypeId: z.string().uuid("Select a valid leave type"),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Start date must be YYYY-MM-DD"),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "End date must be YYYY-MM-DD"),
  dayPortion: z.nativeEnum(LeaveDayPortion).default(LeaveDayPortion.FULL),
  reason: z.string().trim().min(5, "Reason is required").max(600),
});

export const leaveDecisionSchema = z.object({
  action: z.enum([
    "APPROVED",
    "REJECTED",
    "CANCELLED",
    "CANCELLATION_REQUESTED",
    "CANCELLATION_APPROVED",
    "CANCELLATION_REJECTED",
  ]),
  comment: z.string().trim().max(500).optional(),
});

export const adjustLeaveBalanceSchema = z.object({
  employeeId: z.string().uuid(),
  leaveTypeId: z.string().uuid(),
  cycleYear: z.number().int().min(2020).max(2100),
  openingBalance: z.number().min(0).max(365).optional(),
  adjustedDelta: z.number().min(-365).max(365).optional(),
  reason: z.string().trim().min(3).max(300),
});

export const createHolidaySchema = z.object({
  name: z.string().trim().min(2).max(120),
  holidayDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  dayType: z.nativeEnum(CalendarDayType).default(CalendarDayType.PUBLIC_HOLIDAY),
  isOptional: z.boolean().default(false),
  description: z.string().trim().max(300).optional(),
});

export const overrideLeaveClassificationSchema = z.object({
  paidDays: z.number().min(0).max(365),
  unpaidDays: z.number().min(0).max(365),
  reason: z.string().trim().min(5, "Audit reason is required for classification override").max(500),
});
