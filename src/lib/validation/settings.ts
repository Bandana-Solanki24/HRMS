import { z } from "zod";
import { OvertimeRateMode, RoleCode } from "@prisma/client";

export const updateCompanySettingsSchema = z.object({
  companyName: z.string().trim().min(2).max(150).optional(),
  timezone: z.string().trim().min(2).max(80).optional(),
  workingDaysJson: z.array(z.number().int().min(0).max(6)).min(1).max(7).optional(),
  gracePeriodMinutes: z.number().int().min(0).max(120).optional(),
  earlyDepartureGraceMinutes: z.number().int().min(0).max(120).optional(),
  lateDeductionAmount: z.number().min(0).max(100000).optional(),
  earlyDepartureDeductionAmount: z.number().min(0).max(100000).optional(),
  allowExcessLeaveAsUnpaid: z.boolean().optional(),
  wfhEnabled: z.boolean().optional(),
  halfDayThresholdHours: z.number().min(1).max(12).optional(),
  fullDayThresholdHours: z.number().min(2).max(16).optional(),
  overtimeThresholdMins: z.number().int().min(0).max(240).optional(),
  overtimeRateMode: z.nativeEnum(OvertimeRateMode).optional(),
  overtimeMultiplier: z.number().min(0.5).max(5).optional(),
  overtimeFixedHourlyRate: z.number().min(0).max(50000).optional(),
});

export const createDepartmentSchema = z.object({
  name: z.string().trim().min(2).max(100),
  code: z.string().trim().min(2).max(20).toUpperCase(),
  headEmployeeId: z.string().uuid().optional().nullable().or(z.literal("")),
});

export const createDesignationSchema = z.object({
  title: z.string().trim().min(2).max(100),
  level: z.number().int().min(1).max(20).optional().nullable(),
});

export const createShiftSchema = z.object({
  name: z.string().trim().min(2).max(80),
  startTime: z.string().regex(/^\d{2}:\d{2}$/, "Use HH:mm 24-hour format"),
  endTime: z.string().regex(/^\d{2}:\d{2}$/, "Use HH:mm 24-hour format"),
  breakDurationMinutes: z.number().int().min(0).max(240).default(60),
  regularWorkingHours: z.number().min(1).max(24).default(9),
  workingDaysJson: z.array(z.number().int().min(0).max(6)).min(1).max(7).optional().nullable(),
  effectiveFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  graceMinutes: z.number().int().min(0).max(120).default(10),
  halfDayMinutes: z.number().int().min(60).max(720).default(240),
  fullDayMinutes: z.number().int().min(120).max(960).default(480),
  isDefault: z.boolean().default(false),
});

export const assignShiftSchema = z.object({
  targetType: z.enum(["DEPARTMENT", "EMPLOYEE"]),
  targetId: z.string().uuid(),
  shiftId: z.string().uuid().nullable(),
  effectiveFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable(),
});

export const updateUserRolesSchema = z.object({
  userId: z.string().uuid(),
  roles: z.array(z.nativeEnum(RoleCode)).min(1),
});
