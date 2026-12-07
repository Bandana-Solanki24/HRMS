import { z } from "zod";
import {
  AttendanceStatus,
  PayrollAdjustmentType,
  PayrollPaymentStatus,
  RevisionCalculationMode,
} from "@prisma/client";

export const salaryTemplateSchema = z.object({
  name: z.string().trim().min(2).max(100),
  description: z.string().trim().max(300).optional().nullable(),
  basicSalary: z.number().min(0).max(10000000),
  hra: z.number().min(0).max(10000000).default(0),
  conveyanceAllowance: z.number().min(0).max(10000000).default(0),
  medicalAllowance: z.number().min(0).max(10000000).default(0),
  specialAllowance: z.number().min(0).max(10000000).default(0),
  otherAllowance: z.number().min(0).max(10000000).default(0),
  additionalAllowances: z.number().min(0).max(10000000).default(0),
  fixedDeductions: z.number().min(0).max(10000000).default(0),
});

export const upsertSalaryStructureSchema = z.object({
  employeeId: z.string().uuid(),
  templateId: z.string().uuid().nullable().optional(),
  effectiveFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be YYYY-MM-DD"),
  basicSalary: z.number().min(0).max(10000000),
  hra: z.number().min(0).max(10000000).default(0),
  conveyanceAllowance: z.number().min(0).max(10000000).default(0),
  medicalAllowance: z.number().min(0).max(10000000).default(0),
  specialAllowance: z.number().min(0).max(10000000).default(0),
  otherAllowance: z.number().min(0).max(10000000).default(0),
  additionalAllowances: z.number().min(0).max(10000000).default(0),
  fixedDeductions: z.number().min(0).max(10000000).default(0),
  overtimeHourlyRateOverride: z.number().min(0).max(100000).nullable().optional(),
  revisionCalculationMode: z
    .nativeEnum(RevisionCalculationMode)
    .default(RevisionCalculationMode.PROPORTIONATE),
  revisionReason: z.string().trim().max(500).optional().nullable(),
  notes: z.string().trim().max(500).optional().nullable(),
});

export const reopenPayrollSchema = z.object({
  reason: z.string().trim().min(5, "Mandatory reason required to reopen finalized payroll").max(500),
});

export const generatePayrollSchema = z.object({
  year: z.number().int().min(2020).max(2100),
  month: z.number().int().min(1).max(12),
  notes: z.string().trim().max(500).optional(),
});

export const addPayrollAdjustmentSchema = z.object({
  payrollRecordId: z.string().uuid(),
  adjustmentType: z.nativeEnum(PayrollAdjustmentType),
  label: z.string().trim().min(2, "Adjustment label is required").max(120),
  amount: z.number().positive("Amount must be greater than zero").max(10000000),
  reason: z.string().trim().min(3, "Mandatory reason required for audit trail").max(500),
});

export const updatePayrollPaymentSchema = z.object({
  paymentStatus: z.nativeEnum(PayrollPaymentStatus),
  paidAmount: z.number().min(0).max(100000000).optional(),
});

export const manualAttendanceSchema = z.object({
  employeeId: z.string().uuid(),
  attendanceDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be YYYY-MM-DD"),
  status: z.nativeEnum(AttendanceStatus),
  checkInTime: z.string().regex(/^\d{2}:\d{2}$/).optional().nullable().or(z.literal("")),
  checkOutTime: z.string().regex(/^\d{2}:\d{2}$/).optional().nullable().or(z.literal("")),
  isWfh: z.boolean().optional().default(false),
  reason: z.string().trim().min(3, "Reason is required for manual attendance updates").max(500),
});
