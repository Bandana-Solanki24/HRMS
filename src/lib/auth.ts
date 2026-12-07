import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import { cookies } from "next/headers";
import { prisma } from "@/lib/prisma";
import { AuthContext, ROLE_PERMISSION_DEFAULTS } from "@/lib/rbac";
import { EmploymentStatus, RoleCode } from "@prisma/client";

export const SESSION_COOKIE_NAME = "softrica_hrms_session";
const SESSION_TTL_HOURS = Number(process.env.SESSION_TTL_HOURS || "168");

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 12);
}

export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

export function hashSessionToken(token: string): string {
  const secret = process.env.SESSION_SECRET || "dev-only-secret-change-in-production";
  return crypto.createHmac("sha256", secret).update(token).digest("hex");
}

export async function createUserSession(
  userId: string,
  ipAddress?: string | null,
  userAgent?: string | null
): Promise<{ rawToken: string; expiresAt: Date }> {
  const rawToken = crypto.randomBytes(32).toString("hex");
  const tokenHash = hashSessionToken(rawToken);
  const expiresAt = new Date(Date.now() + SESSION_TTL_HOURS * 60 * 60 * 1000);

  await prisma.session.create({
    data: {
      userId,
      tokenHash,
      expiresAt,
      ipAddress: ipAddress ?? null,
      userAgent: userAgent ?? null,
    },
  });

  return { rawToken, expiresAt };
}

export async function revokeSessionByToken(rawToken: string): Promise<void> {
  const tokenHash = hashSessionToken(rawToken);
  await prisma.session.updateMany({
    where: { tokenHash, revokedAt: null },
    data: { revokedAt: new Date() },
  });
}

export async function revokeAllUserSessions(userId: string): Promise<void> {
  await prisma.session.updateMany({
    where: { userId, revokedAt: null },
    data: { revokedAt: new Date() },
  });
}

export async function getAuthContextFromToken(rawToken: string | undefined): Promise<AuthContext | null> {
  if (!rawToken) return null;

  const tokenHash = hashSessionToken(rawToken);
  const session = await prisma.session.findUnique({
    where: { tokenHash },
    include: {
      user: {
        include: {
          userRoles: {
            include: {
              role: {
                include: {
                  rolePermissions: {
                    include: { permission: true },
                  },
                },
              },
            },
          },
          employee: {
            include: {
              directReports: { select: { id: true } },
              projectMembers: { select: { id: true } },
            },
          },
        },
      },
    },
  });

  if (!session || session.revokedAt || session.expiresAt <= new Date()) {
    return null;
  }

  const { user } = session;
  if (!user.isActive || user.deletedAt) {
    return null;
  }

  if (user.employee && user.employee.employmentStatus === EmploymentStatus.INACTIVE) {
    return null;
  }

  const roles: RoleCode[] = user.userRoles.map((ur) => ur.role.code);
  if (roles.length === 0) {
    roles.push(RoleCode.EMPLOYEE);
  }

  const permissions = new Set<string>();
  for (const ur of user.userRoles) {
    for (const rp of ur.role.rolePermissions) {
      permissions.add(rp.permission.code);
    }
    // Fallback union with code defaults in case new permissions were added before re-seed
    for (const defaultPerm of ROLE_PERMISSION_DEFAULTS[ur.role.code] ?? []) {
      permissions.add(defaultPerm);
    }
  }

  const fullName = user.employee
    ? `${user.employee.firstName} ${user.employee.lastName}`.trim()
    : user.email;

  return {
    userId: user.id,
    email: user.email,
    companyId: user.companyId,
    employeeId: user.employee?.id ?? null,
    employeeCode: user.employee?.employeeCode ?? null,
    fullName,
    roles,
    permissions,
    directReportIds: user.employee?.directReports.map((e) => e.id) ?? [],
    projectMemberIds: user.employee?.projectMembers.map((e) => e.id) ?? [],
  };
}

export async function getCurrentAuthContext(): Promise<AuthContext | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  return getAuthContextFromToken(token);
}
