import { z } from "zod";
import { EmploymentStatus, EmploymentType, RoleCode } from "@prisma/client";

const isoDateOptional = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be YYYY-MM-DD")
  .optional()
  .nullable()
  .or(z.literal(""));

export const createEmployeeSchema = z.object({
  email: z.string().trim().email("Valid company email required").toLowerCase(),
  password: z.string().min(8, "Initial password must be at least 8 characters"),
  employeeCode: z
    .string()
    .trim()
    .min(2)
    .max(30)
    .regex(/^[A-Za-z0-9_-]+$/, "Employee ID may contain letters, numbers, - and _"),
  firstName: z.string().trim().min(1, "First name is required").max(80),
  lastName: z.string().trim().min(1, "Last name is required").max(80),
  dob: isoDateOptional,
  gender: z.string().trim().max(30).optional().nullable(),
  phone: z.string().trim().max(30).optional().nullable(),
  personalEmail: z.string().trim().email().optional().nullable().or(z.literal("")),
  address: z.string().trim().max(500).optional().nullable(),
  emergencyContactName: z.string().trim().max(100).optional().nullable(),
  emergencyContactPhone: z.string().trim().max(30).optional().nullable(),
  emergencyContactRelation: z.string().trim().max(60).optional().nullable(),
  departmentId: z.string().uuid().optional().nullable().or(z.literal("")),
  designationId: z.string().uuid().optional().nullable().or(z.literal("")),
  reportingManagerId: z.string().uuid().optional().nullable().or(z.literal("")),
  projectManagerId: z.string().uuid().optional().nullable().or(z.literal("")),
  shiftId: z.string().uuid().optional().nullable().or(z.literal("")),
  employmentType: z.nativeEnum(EmploymentType).default(EmploymentType.FULL_TIME),
  employmentStatus: z.nativeEnum(EmploymentStatus).default(EmploymentStatus.ACTIVE),
  joiningDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Joining date must be YYYY-MM-DD"),
  probationStartDate: isoDateOptional,
  probationEndDate: isoDateOptional,
  roles: z.array(z.nativeEnum(RoleCode)).min(1).default([RoleCode.EMPLOYEE]),
});

export const updateEmployeeSchema = createEmployeeSchema
  .omit({ email: true, password: true, employeeCode: true })
  .partial()
  .extend({
    isLoginActive: z.boolean().optional(),
  });

export const selfUpdateProfileSchema = z.object({
  phone: z.string().trim().max(30).optional().nullable(),
  personalEmail: z.string().trim().email().optional().nullable().or(z.literal("")),
  address: z.string().trim().max(500).optional().nullable(),
  emergencyContactName: z.string().trim().max(100).optional().nullable(),
  emergencyContactPhone: z.string().trim().max(30).optional().nullable(),
  emergencyContactRelation: z.string().trim().max(60).optional().nullable(),
});

export const deactivateEmployeeSchema = z.object({
  reason: z.string().trim().min(3, "Deactivation reason is required").max(400),
});
