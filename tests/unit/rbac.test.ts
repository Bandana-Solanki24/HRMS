import { describe, expect, it } from "vitest";
import { RoleCode } from "@prisma/client";
import {
  AuthContext,
  canAccessEmployeeDocument,
  canApproveForEmployee,
  canViewEmployeeAttendanceOrLeave,
  canViewEmployeeProfile,
  canViewPayrollRecord,
  hasPermission,
  PERMISSIONS,
  ROLE_PERMISSION_DEFAULTS,
} from "@/lib/rbac";

function makeCtx(overrides: Partial<AuthContext> = {}): AuthContext {
  const roles = overrides.roles ?? [RoleCode.EMPLOYEE];
  const perms = new Set<string>();
  for (const r of roles) {
    for (const p of ROLE_PERMISSION_DEFAULTS[r]) perms.add(p);
  }
  return {
    userId: overrides.userId ?? "user-1",
    email: overrides.email ?? "test@softrica.in",
    companyId: overrides.companyId ?? "comp-1",
    employeeId: overrides.employeeId !== undefined ? overrides.employeeId : "emp-1",
    employeeCode: overrides.employeeCode ?? "SFT-001",
    fullName: overrides.fullName ?? "Test User",
    roles,
    permissions: overrides.permissions ?? perms,
    directReportIds: overrides.directReportIds ?? [],
    projectMemberIds: overrides.projectMemberIds ?? [],
  };
}

describe("RBAC & Scoped Data Isolation", () => {
  it("isolates Project Manager from confidential attendance, leave, and documents", () => {
    const pmCtx = makeCtx({
      employeeId: "emp-pm",
      roles: [RoleCode.PROJECT_MANAGER, RoleCode.EMPLOYEE],
      projectMemberIds: ["emp-dev"],
    });

    // Can see project member basic profile
    expect(canViewEmployeeProfile(pmCtx, "emp-dev")).toBe(true);
    // Cannot see project member attendance/leave or documents
    expect(canViewEmployeeAttendanceOrLeave(pmCtx, "emp-dev")).toBe(false);
    expect(canAccessEmployeeDocument(pmCtx, "emp-dev", false)).toBe(false);
    // Can still see own records
    expect(canViewEmployeeAttendanceOrLeave(pmCtx, "emp-pm")).toBe(true);
    expect(canAccessEmployeeDocument(pmCtx, "emp-pm", false)).toBe(true);
  });

  it("supports combined Reporting Manager + Project Manager without leaking across teams", () => {
    const dualCtx = makeCtx({
      employeeId: "emp-dual",
      roles: [RoleCode.REPORTING_MANAGER, RoleCode.PROJECT_MANAGER, RoleCode.EMPLOYEE],
      directReportIds: ["emp-direct"],
      projectMemberIds: ["emp-project-only"],
    });

    expect(canViewEmployeeAttendanceOrLeave(dualCtx, "emp-direct")).toBe(true);
    expect(
      canApproveForEmployee(
        dualCtx,
        "emp-direct",
        PERMISSIONS.LEAVES_APPROVE_ALL,
        PERMISSIONS.LEAVES_APPROVE_TEAM
      )
    ).toBe(true);

    // Project-only member remains blocked from HR/leave/attendance approvals
    expect(canViewEmployeeAttendanceOrLeave(dualCtx, "emp-project-only")).toBe(false);
    expect(
      canApproveForEmployee(
        dualCtx,
        "emp-project-only",
        PERMISSIONS.LEAVES_APPROVE_ALL,
        PERMISSIONS.LEAVES_APPROVE_TEAM
      )
    ).toBe(false);
  });

  it("blocks self-approval even for Reporting Manager or HR Admin", () => {
    const hrCtx = makeCtx({
      employeeId: "emp-hr",
      roles: [RoleCode.HR_ADMIN, RoleCode.EMPLOYEE],
    });

    expect(
      canApproveForEmployee(
        hrCtx,
        "emp-hr",
        PERMISSIONS.LEAVES_APPROVE_ALL,
        PERMISSIONS.LEAVES_APPROVE_TEAM
      )
    ).toBe(false);
  });

  it("restricts payroll management and unpublished payslips from employees and managers", () => {
    const empCtx = makeCtx({ employeeId: "emp-dev", roles: [RoleCode.EMPLOYEE] });
    const pmCtx = makeCtx({ employeeId: "emp-pm", roles: [RoleCode.PROJECT_MANAGER] });
    const rmCtx = makeCtx({ employeeId: "emp-rm", roles: [RoleCode.REPORTING_MANAGER] });
    const hrCtx = makeCtx({ employeeId: "emp-hr", roles: [RoleCode.HR_ADMIN] });

    expect(hasPermission(pmCtx, PERMISSIONS.PAYROLL_MANAGE)).toBe(false);
    expect(hasPermission(rmCtx, PERMISSIONS.PAYROLL_READ_ALL)).toBe(false);
    expect(hasPermission(hrCtx, PERMISSIONS.PAYROLL_MANAGE)).toBe(true);

    // Employee cannot view draft/unpublished own slip or anyone else's published slip
    expect(canViewPayrollRecord(empCtx, "emp-dev", false)).toBe(false);
    expect(canViewPayrollRecord(empCtx, "emp-other", true)).toBe(false);
    expect(canViewPayrollRecord(empCtx, "emp-dev", true)).toBe(true);

    // HR can view any record even before publication
    expect(canViewPayrollRecord(hrCtx, "emp-dev", false)).toBe(true);
  });

  it("restricts payroll reopen exclusively to Super Admin and leave classification override to HR/Super Admin", () => {
    const superCtx = makeCtx({ employeeId: null, roles: [RoleCode.SUPER_ADMIN] });
    const hrCtx = makeCtx({ employeeId: "emp-hr", roles: [RoleCode.HR_ADMIN] });
    const rmCtx = makeCtx({ employeeId: "emp-rm", roles: [RoleCode.REPORTING_MANAGER] });
    const empCtx = makeCtx({ employeeId: "emp-dev", roles: [RoleCode.EMPLOYEE] });

    expect(hasPermission(superCtx, PERMISSIONS.PAYROLL_REOPEN)).toBe(true);
    expect(hasPermission(hrCtx, PERMISSIONS.PAYROLL_REOPEN)).toBe(false);
    expect(hasPermission(rmCtx, PERMISSIONS.PAYROLL_REOPEN)).toBe(false);
    expect(hasPermission(empCtx, PERMISSIONS.PAYROLL_REOPEN)).toBe(false);

    expect(hasPermission(superCtx, PERMISSIONS.LEAVES_OVERRIDE_CLASSIFICATION)).toBe(true);
    expect(hasPermission(hrCtx, PERMISSIONS.LEAVES_OVERRIDE_CLASSIFICATION)).toBe(true);
    expect(hasPermission(rmCtx, PERMISSIONS.LEAVES_OVERRIDE_CLASSIFICATION)).toBe(false);
    expect(hasPermission(empCtx, PERMISSIONS.LEAVES_OVERRIDE_CLASSIFICATION)).toBe(false);
  });
});
