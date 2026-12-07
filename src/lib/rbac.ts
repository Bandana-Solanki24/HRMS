import { RoleCode } from "@prisma/client";

export const PERMISSIONS = {
  COMPANY_SETTINGS_READ: "company_settings.read",
  COMPANY_SETTINGS_UPDATE: "company_settings.update",
  ROLES_MANAGE: "roles.manage",
  AUDIT_LOGS_READ: "audit_logs.read",
  DEPARTMENTS_MANAGE: "departments.manage",
  DESIGNATIONS_MANAGE: "designations.manage",
  SHIFTS_MANAGE: "shifts.manage",
  HOLIDAYS_MANAGE: "holidays.manage",

  EMPLOYEES_READ_ALL: "employees.read.all",
  EMPLOYEES_READ_TEAM: "employees.read.team",
  EMPLOYEES_READ_PROJECT: "employees.read.project",
  EMPLOYEES_CREATE: "employees.create",
  EMPLOYEES_UPDATE: "employees.update",
  EMPLOYEES_DEACTIVATE: "employees.deactivate",

  DOCUMENTS_READ_ALL: "documents.read.all",
  DOCUMENTS_MANAGE_ALL: "documents.manage.all",

  ATTENDANCE_READ_ALL: "attendance.read.all",
  ATTENDANCE_READ_TEAM: "attendance.read.team",
  ATTENDANCE_MANAGE_ALL: "attendance.manage.all",
  ATTENDANCE_APPROVE_TEAM: "attendance.approve.team",

  OVERTIME_APPROVE_TEAM: "overtime.approve.team",
  OVERTIME_APPROVE_ALL: "overtime.approve.all",

  LEAVES_MANAGE_POLICIES: "leaves.manage.policies",
  LEAVES_READ_ALL: "leaves.read.all",
  LEAVES_READ_TEAM: "leaves.read.team",
  LEAVES_APPROVE_TEAM: "leaves.approve.team",
  LEAVES_APPROVE_ALL: "leaves.approve.all",
  LEAVES_ADJUST_BALANCE: "leaves.adjust.balance",
  LEAVES_OVERRIDE_CLASSIFICATION: "leaves.override.classification",

  REPORTS_ATTENDANCE: "reports.attendance",
  REPORTS_LEAVE: "reports.leave",
  REPORTS_COMPANY: "reports.company",
  REPORTS_PAYROLL: "reports.payroll",
  REPORTS_EXPORT: "reports.export",

  PAYROLL_READ_ALL: "payroll.read.all",
  PAYROLL_MANAGE: "payroll.manage",
  PAYROLL_REOPEN: "payroll.reopen",
  SALARY_STRUCTURE_MANAGE: "salary_structure.manage",
} as const;

export type PermissionCode = (typeof PERMISSIONS)[keyof typeof PERMISSIONS];

export const ROLE_PERMISSION_DEFAULTS: Record<RoleCode, PermissionCode[]> = {
  SUPER_ADMIN: Object.values(PERMISSIONS),
  HR_ADMIN: [
    PERMISSIONS.COMPANY_SETTINGS_READ,
    PERMISSIONS.DEPARTMENTS_MANAGE,
    PERMISSIONS.DESIGNATIONS_MANAGE,
    PERMISSIONS.SHIFTS_MANAGE,
    PERMISSIONS.HOLIDAYS_MANAGE,
    PERMISSIONS.EMPLOYEES_READ_ALL,
    PERMISSIONS.EMPLOYEES_CREATE,
    PERMISSIONS.EMPLOYEES_UPDATE,
    PERMISSIONS.EMPLOYEES_DEACTIVATE,
    PERMISSIONS.DOCUMENTS_READ_ALL,
    PERMISSIONS.DOCUMENTS_MANAGE_ALL,
    PERMISSIONS.ATTENDANCE_READ_ALL,
    PERMISSIONS.ATTENDANCE_MANAGE_ALL,
    PERMISSIONS.OVERTIME_APPROVE_ALL,
    PERMISSIONS.LEAVES_MANAGE_POLICIES,
    PERMISSIONS.LEAVES_READ_ALL,
    PERMISSIONS.LEAVES_APPROVE_ALL,
    PERMISSIONS.LEAVES_ADJUST_BALANCE,
    PERMISSIONS.LEAVES_OVERRIDE_CLASSIFICATION,
    PERMISSIONS.REPORTS_ATTENDANCE,
    PERMISSIONS.REPORTS_LEAVE,
    PERMISSIONS.REPORTS_COMPANY,
    PERMISSIONS.REPORTS_PAYROLL,
    PERMISSIONS.REPORTS_EXPORT,
    PERMISSIONS.PAYROLL_READ_ALL,
    PERMISSIONS.PAYROLL_MANAGE,
    PERMISSIONS.SALARY_STRUCTURE_MANAGE,
    PERMISSIONS.AUDIT_LOGS_READ,
  ],
  REPORTING_MANAGER: [
    PERMISSIONS.EMPLOYEES_READ_TEAM,
    PERMISSIONS.ATTENDANCE_READ_TEAM,
    PERMISSIONS.ATTENDANCE_APPROVE_TEAM,
    PERMISSIONS.OVERTIME_APPROVE_TEAM,
    PERMISSIONS.LEAVES_READ_TEAM,
    PERMISSIONS.LEAVES_APPROVE_TEAM,
    PERMISSIONS.REPORTS_ATTENDANCE,
    PERMISSIONS.REPORTS_LEAVE,
    PERMISSIONS.REPORTS_EXPORT,
  ],
  // Project Manager intentionally has NO HR, attendance, leave, or document permissions.
  PROJECT_MANAGER: [PERMISSIONS.EMPLOYEES_READ_PROJECT],
  EMPLOYEE: [],
};

export interface AuthContext {
  userId: string;
  email: string;
  companyId: string;
  employeeId: string | null;
  employeeCode: string | null;
  fullName: string;
  roles: RoleCode[];
  permissions: Set<string>;
  directReportIds: string[];
  projectMemberIds: string[];
}

export function hasRole(ctx: AuthContext, role: RoleCode): boolean {
  return ctx.roles.includes(role);
}

export function hasPermission(ctx: AuthContext, permission: PermissionCode | string): boolean {
  if (ctx.roles.includes(RoleCode.SUPER_ADMIN)) return true;
  return ctx.permissions.has(permission);
}

export function hasAnyPermission(ctx: AuthContext, permissions: (PermissionCode | string)[]): boolean {
  return permissions.some((p) => hasPermission(ctx, p));
}

export function canViewEmployeeProfile(ctx: AuthContext, targetEmployeeId: string): boolean {
  if (ctx.employeeId === targetEmployeeId) return true;
  if (hasPermission(ctx, PERMISSIONS.EMPLOYEES_READ_ALL)) return true;
  if (hasPermission(ctx, PERMISSIONS.EMPLOYEES_READ_TEAM) && ctx.directReportIds.includes(targetEmployeeId)) {
    return true;
  }
  if (hasPermission(ctx, PERMISSIONS.EMPLOYEES_READ_PROJECT) && ctx.projectMemberIds.includes(targetEmployeeId)) {
    return true;
  }
  return false;
}

export function canViewEmployeeAttendanceOrLeave(ctx: AuthContext, targetEmployeeId: string): boolean {
  if (ctx.employeeId === targetEmployeeId) return true;
  if (hasAnyPermission(ctx, [PERMISSIONS.ATTENDANCE_READ_ALL, PERMISSIONS.LEAVES_READ_ALL])) {
    return true;
  }
  if (
    hasAnyPermission(ctx, [PERMISSIONS.ATTENDANCE_READ_TEAM, PERMISSIONS.LEAVES_READ_TEAM]) &&
    ctx.directReportIds.includes(targetEmployeeId)
  ) {
    return true;
  }
  // Explicitly returns false for PROJECT_MANAGER-only relationships
  return false;
}

export function canApproveForEmployee(
  ctx: AuthContext,
  targetEmployeeId: string,
  allPermission: PermissionCode,
  teamPermission: PermissionCode
): boolean {
  // Block self-approval at all times
  if (ctx.employeeId === targetEmployeeId) return false;
  if (hasPermission(ctx, allPermission)) return true;
  if (hasPermission(ctx, teamPermission) && ctx.directReportIds.includes(targetEmployeeId)) {
    return true;
  }
  return false;
}

export function canAccessEmployeeDocument(
  ctx: AuthContext,
  targetEmployeeId: string,
  write: boolean = false
): boolean {
  if (write) {
    return hasPermission(ctx, PERMISSIONS.DOCUMENTS_MANAGE_ALL);
  }
  if (ctx.employeeId === targetEmployeeId) return true;
  return hasPermission(ctx, PERMISSIONS.DOCUMENTS_READ_ALL);
}

export function canViewPayrollRecord(
  ctx: AuthContext,
  targetEmployeeId: string,
  isPublished: boolean
): boolean {
  if (hasAnyPermission(ctx, [PERMISSIONS.PAYROLL_READ_ALL, PERMISSIONS.PAYROLL_MANAGE])) {
    return true;
  }
  // Employees can view only their own finalized/published salary slips
  return ctx.employeeId === targetEmployeeId && isPublished;
}
