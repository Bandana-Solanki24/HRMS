import { EmploymentStatus, Prisma, RoleCode } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { hashPassword, revokeAllUserSessions } from "@/lib/auth";
import { recordAuditLog } from "@/lib/audit";
import { ApiError } from "@/lib/http";
import {
  AuthContext,
  canViewEmployeeProfile,
  hasPermission,
  PERMISSIONS,
} from "@/lib/rbac";
import { toDateOnly } from "@/lib/timezone";
import { z } from "zod";
import {
  createEmployeeSchema,
  selfUpdateProfileSchema,
  updateEmployeeSchema,
} from "@/lib/validation/employee";

export interface EmployeeListFilters {
  search?: string;
  departmentId?: string;
  designationId?: string;
  status?: EmploymentStatus;
}

export async function listEmployees(ctx: AuthContext, filters: EmployeeListFilters) {
  const canAll = hasPermission(ctx, PERMISSIONS.EMPLOYEES_READ_ALL);
  const canTeam = hasPermission(ctx, PERMISSIONS.EMPLOYEES_READ_TEAM);
  const canProject = hasPermission(ctx, PERMISSIONS.EMPLOYEES_READ_PROJECT);

  const scopeOr: Prisma.EmployeeWhereInput[] = [];
  if (ctx.employeeId) {
    scopeOr.push({ id: ctx.employeeId });
  }
  if (canTeam && ctx.directReportIds.length > 0) {
    scopeOr.push({ id: { in: ctx.directReportIds } });
  }
  if (canProject && ctx.projectMemberIds.length > 0) {
    scopeOr.push({ id: { in: ctx.projectMemberIds } });
  }

  const where: Prisma.EmployeeWhereInput = {
    companyId: ctx.companyId,
    ...(canAll ? {} : { OR: scopeOr.length > 0 ? scopeOr : [{ id: "__none__" }] }),
    ...(filters.departmentId ? { departmentId: filters.departmentId } : {}),
    ...(filters.designationId ? { designationId: filters.designationId } : {}),
    ...(filters.status ? { employmentStatus: filters.status } : {}),
    ...(filters.search
      ? {
          OR: [
            { firstName: { contains: filters.search, mode: "insensitive" } },
            { lastName: { contains: filters.search, mode: "insensitive" } },
            { employeeCode: { contains: filters.search, mode: "insensitive" } },
            { user: { email: { contains: filters.search, mode: "insensitive" } } },
          ],
        }
      : {}),
  };

  const rows = await prisma.employee.findMany({
    where,
    orderBy: [{ employeeCode: "asc" }],
    include: {
      user: { select: { id: true, email: true, isActive: true, userRoles: { include: { role: true } } } },
      department: { select: { id: true, name: true, code: true } },
      designation: { select: { id: true, title: true } },
      reportingManager: { select: { id: true, firstName: true, lastName: true, employeeCode: true } },
      projectManager: { select: { id: true, firstName: true, lastName: true, employeeCode: true } },
      shift: { select: { id: true, name: true, startTime: true, endTime: true } },
    },
  });

  return rows.map((emp) => sanitizeEmployeeForViewer(ctx, emp));
}

export async function getEmployeeDetail(ctx: AuthContext, targetEmployeeId: string) {
  if (!canViewEmployeeProfile(ctx, targetEmployeeId)) {
    throw new ApiError(403, "Forbidden: you do not have access to this employee profile");
  }

  const emp = await prisma.employee.findFirst({
    where: { id: targetEmployeeId, companyId: ctx.companyId },
    include: {
      user: {
        select: {
          id: true,
          email: true,
          isActive: true,
          lastLoginAt: true,
          userRoles: { include: { role: true } },
        },
      },
      department: true,
      designation: true,
      shift: true,
      reportingManager: { select: { id: true, firstName: true, lastName: true, employeeCode: true } },
      projectManager: { select: { id: true, firstName: true, lastName: true, employeeCode: true } },
      documents: {
        where: { deletedAt: null },
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          category: true,
          fileName: true,
          mimeType: true,
          sizeBytes: true,
          isConfidential: true,
          createdAt: true,
        },
      },
    },
  });

  if (!emp) {
    throw new ApiError(404, "Employee not found");
  }

  const canSeeDocs =
    ctx.employeeId === emp.id || hasPermission(ctx, PERMISSIONS.DOCUMENTS_READ_ALL);

  const sanitized = sanitizeEmployeeForViewer(ctx, emp);
  return {
    ...sanitized,
    documents: canSeeDocs ? emp.documents : [],
  };
}

function sanitizeEmployeeForViewer<
  T extends {
    id: string;
    dob?: Date | null;
    phone?: string | null;
    personalEmail?: string | null;
    address?: string | null;
    emergencyContactName?: string | null;
    emergencyContactPhone?: string | null;
    emergencyContactRelation?: string | null;
    probationStartDate?: Date | null;
    probationEndDate?: Date | null;
  }
>(ctx: AuthContext, emp: T) {
  const isSelf = ctx.employeeId === emp.id;
  const isHrOrAdmin = hasPermission(ctx, PERMISSIONS.EMPLOYEES_READ_ALL);
  const isDirectMgr =
    hasPermission(ctx, PERMISSIONS.EMPLOYEES_READ_TEAM) && ctx.directReportIds.includes(emp.id);

  if (isSelf || isHrOrAdmin || isDirectMgr) {
    return emp;
  }

  // Project-only viewers receive work identity only, never personal/confidential details
  return {
    ...emp,
    dob: null,
    phone: null,
    personalEmail: null,
    address: null,
    emergencyContactName: null,
    emergencyContactPhone: null,
    emergencyContactRelation: null,
    probationStartDate: null,
    probationEndDate: null,
  };
}

export async function createEmployee(
  ctx: AuthContext,
  input: z.infer<typeof createEmployeeSchema>,
  ipAddress: string | null
) {
  if (!hasPermission(ctx, PERMISSIONS.EMPLOYEES_CREATE)) {
    throw new ApiError(403, "Forbidden: cannot create employees");
  }

  const passwordHash = await hashPassword(input.password);
  const rolesToAssign = Array.from(new Set([...input.roles, RoleCode.EMPLOYEE]));
  if (rolesToAssign.includes(RoleCode.SUPER_ADMIN) && !hasPermission(ctx, PERMISSIONS.ROLES_MANAGE)) {
    throw new ApiError(403, "Only Super Admin can assign Super Admin role");
  }

  const roleRecords = await prisma.role.findMany({
    where: { code: { in: rolesToAssign } },
  });
  const leaveTypes = await prisma.leaveType.findMany({
    where: { companyId: ctx.companyId, isActive: true },
  });
  const currentYear = new Date().getUTCFullYear();

  try {
    const created = await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          companyId: ctx.companyId,
          email: input.email,
          passwordHash,
          isActive: true,
        },
      });

      await tx.userRole.createMany({
        data: roleRecords.map((r) => ({
          userId: user.id,
          roleId: r.id,
          assignedById: ctx.userId,
        })),
      });

      const employee = await tx.employee.create({
        data: {
          companyId: ctx.companyId,
          userId: user.id,
          employeeCode: input.employeeCode,
          firstName: input.firstName,
          lastName: input.lastName,
          dob: input.dob ? toDateOnly(input.dob) : null,
          gender: input.gender || null,
          phone: input.phone || null,
          personalEmail: input.personalEmail || null,
          address: input.address || null,
          emergencyContactName: input.emergencyContactName || null,
          emergencyContactPhone: input.emergencyContactPhone || null,
          emergencyContactRelation: input.emergencyContactRelation || null,
          departmentId: input.departmentId || null,
          designationId: input.designationId || null,
          reportingManagerId: input.reportingManagerId || null,
          projectManagerId: input.projectManagerId || null,
          shiftId: input.shiftId || null,
          employmentType: input.employmentType,
          employmentStatus: input.employmentStatus,
          joiningDate: toDateOnly(input.joiningDate),
          probationStartDate: input.probationStartDate ? toDateOnly(input.probationStartDate) : null,
          probationEndDate: input.probationEndDate ? toDateOnly(input.probationEndDate) : null,
        },
        include: {
          department: true,
          designation: true,
          user: { select: { email: true, isActive: true } },
        },
      });

      if (leaveTypes.length > 0) {
        await tx.leaveBalance.createMany({
          data: leaveTypes.map((lt) => ({
            employeeId: employee.id,
            leaveTypeId: lt.id,
            cycleYear: currentYear,
            openingBalance: lt.isPaid ? lt.annualQuota : 0,
          })),
        });
      }

      await recordAuditLog(
        {
          companyId: ctx.companyId,
          actorUserId: ctx.userId,
          action: "EMPLOYEE_CREATED",
          entityType: "Employee",
          entityId: employee.id,
          after: {
            employeeCode: employee.employeeCode,
            email: input.email,
            roles: rolesToAssign,
          },
          ipAddress,
        },
        tx
      );

      return employee;
    });

    return created;
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      throw new ApiError(409, "An employee with this email or employee ID already exists");
    }
    throw err;
  }
}

export async function updateEmployee(
  ctx: AuthContext,
  targetEmployeeId: string,
  rawBody: unknown,
  ipAddress: string | null
) {
  const existing = await prisma.employee.findFirst({
    where: { id: targetEmployeeId, companyId: ctx.companyId },
    include: { user: true },
  });
  if (!existing) {
    throw new ApiError(404, "Employee not found");
  }

  const isHrUpdate = hasPermission(ctx, PERMISSIONS.EMPLOYEES_UPDATE);
  const isSelf = ctx.employeeId === targetEmployeeId;

  if (!isHrUpdate && !isSelf) {
    throw new ApiError(403, "Forbidden: cannot edit this employee");
  }

  if (!isHrUpdate && isSelf) {
    const selfInput = selfUpdateProfileSchema.parse(rawBody);
    const updated = await prisma.$transaction(async (tx) => {
      const emp = await tx.employee.update({
        where: { id: targetEmployeeId },
        data: {
          phone: selfInput.phone ?? undefined,
          personalEmail: selfInput.personalEmail === "" ? null : selfInput.personalEmail,
          address: selfInput.address ?? undefined,
          emergencyContactName: selfInput.emergencyContactName ?? undefined,
          emergencyContactPhone: selfInput.emergencyContactPhone ?? undefined,
          emergencyContactRelation: selfInput.emergencyContactRelation ?? undefined,
        },
      });
      await recordAuditLog(
        {
          companyId: ctx.companyId,
          actorUserId: ctx.userId,
          action: "EMPLOYEE_SELF_UPDATED",
          entityType: "Employee",
          entityId: emp.id,
          before: { phone: existing.phone, address: existing.address },
          after: selfInput,
          ipAddress,
        },
        tx
      );
      return emp;
    });
    return updated;
  }

  const input = updateEmployeeSchema.parse(rawBody);

  const updated = await prisma.$transaction(async (tx) => {
    const emp = await tx.employee.update({
      where: { id: targetEmployeeId },
      data: {
        firstName: input.firstName,
        lastName: input.lastName,
        dob: input.dob === "" ? null : input.dob ? toDateOnly(input.dob) : undefined,
        gender: input.gender,
        phone: input.phone,
        personalEmail: input.personalEmail === "" ? null : input.personalEmail,
        address: input.address,
        emergencyContactName: input.emergencyContactName,
        emergencyContactPhone: input.emergencyContactPhone,
        emergencyContactRelation: input.emergencyContactRelation,
        departmentId: input.departmentId === "" ? null : input.departmentId,
        designationId: input.designationId === "" ? null : input.designationId,
        reportingManagerId: input.reportingManagerId === "" ? null : input.reportingManagerId,
        projectManagerId: input.projectManagerId === "" ? null : input.projectManagerId,
        shiftId: input.shiftId === "" ? null : input.shiftId,
        employmentType: input.employmentType,
        employmentStatus: input.employmentStatus,
        joiningDate: input.joiningDate ? toDateOnly(input.joiningDate) : undefined,
        probationStartDate:
          input.probationStartDate === ""
            ? null
            : input.probationStartDate
              ? toDateOnly(input.probationStartDate)
              : undefined,
        probationEndDate:
          input.probationEndDate === ""
            ? null
            : input.probationEndDate
              ? toDateOnly(input.probationEndDate)
              : undefined,
      },
    });

    if (typeof input.isLoginActive === "boolean") {
      await tx.user.update({
        where: { id: existing.userId },
        data: { isActive: input.isLoginActive },
      });
      if (!input.isLoginActive) {
        await tx.session.updateMany({
          where: { userId: existing.userId, revokedAt: null },
          data: { revokedAt: new Date() },
        });
      }
    }

    if (input.roles && hasPermission(ctx, PERMISSIONS.ROLES_MANAGE)) {
      const uniqueRoles = Array.from(new Set([...input.roles, RoleCode.EMPLOYEE]));
      const roleRecs = await tx.role.findMany({ where: { code: { in: uniqueRoles } } });
      await tx.userRole.deleteMany({ where: { userId: existing.userId } });
      await tx.userRole.createMany({
        data: roleRecs.map((r) => ({
          userId: existing.userId,
          roleId: r.id,
          assignedById: ctx.userId,
        })),
      });
    }

    await recordAuditLog(
      {
        companyId: ctx.companyId,
        actorUserId: ctx.userId,
        action: "EMPLOYEE_UPDATED",
        entityType: "Employee",
        entityId: emp.id,
        before: {
          employmentStatus: existing.employmentStatus,
          departmentId: existing.departmentId,
          reportingManagerId: existing.reportingManagerId,
        },
        after: input,
        ipAddress,
      },
      tx
    );

    return emp;
  });

  return updated;
}

export async function deactivateEmployee(
  ctx: AuthContext,
  targetEmployeeId: string,
  reason: string,
  ipAddress: string | null
) {
  if (!hasPermission(ctx, PERMISSIONS.EMPLOYEES_DEACTIVATE)) {
    throw new ApiError(403, "Forbidden: cannot deactivate employees");
  }
  if (ctx.employeeId === targetEmployeeId) {
    throw new ApiError(400, "You cannot deactivate your own active account");
  }

  const existing = await prisma.employee.findFirst({
    where: { id: targetEmployeeId, companyId: ctx.companyId },
  });
  if (!existing) {
    throw new ApiError(404, "Employee not found");
  }

  const result = await prisma.$transaction(async (tx) => {
    const emp = await tx.employee.update({
      where: { id: targetEmployeeId },
      data: {
        employmentStatus: EmploymentStatus.INACTIVE,
        deactivatedAt: new Date(),
        deactivationReason: reason,
      },
    });
    await tx.user.update({
      where: { id: existing.userId },
      data: { isActive: false },
    });
    await recordAuditLog(
      {
        companyId: ctx.companyId,
        actorUserId: ctx.userId,
        action: "EMPLOYEE_DEACTIVATED",
        entityType: "Employee",
        entityId: emp.id,
        before: { employmentStatus: existing.employmentStatus },
        after: { employmentStatus: EmploymentStatus.INACTIVE, reason },
        ipAddress,
      },
      tx
    );
    return emp;
  });

  // Immediately revoke all active sessions for the deactivated user
  await revokeAllUserSessions(existing.userId);
  return result;
}
