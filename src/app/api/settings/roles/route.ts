import { NextRequest } from "next/server";
import { RoleCode } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { extractRequestIp, recordAuditLog } from "@/lib/audit";
import { ApiError, handleApiError, jsonOk, parseBody, requireAnyPermission, requireAuth } from "@/lib/http";
import { PERMISSIONS } from "@/lib/rbac";
import { updateUserRolesSchema } from "@/lib/validation/settings";

export async function GET(req: NextRequest) {
  try {
    const ctx = await requireAuth(req);
    requireAnyPermission(ctx, [PERMISSIONS.ROLES_MANAGE]);

    const [roles, users] = await Promise.all([
      prisma.role.findMany({ orderBy: { code: "asc" } }),
      prisma.user.findMany({
        where: { companyId: ctx.companyId, deletedAt: null },
        select: {
          id: true,
          email: true,
          isActive: true,
          employee: { select: { id: true, employeeCode: true, firstName: true, lastName: true } },
          userRoles: { include: { role: true } },
        },
        orderBy: { email: "asc" },
      }),
    ]);

    return jsonOk({ roles, users });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const ctx = await requireAuth(req);
    requireAnyPermission(ctx, [PERMISSIONS.ROLES_MANAGE]);
    const body = await parseBody(req, updateUserRolesSchema);

    const targetUser = await prisma.user.findFirst({
      where: { id: body.userId, companyId: ctx.companyId },
    });
    if (!targetUser) throw new ApiError(404, "User not found");

    const rolesToSet = Array.from(new Set([...body.roles, RoleCode.EMPLOYEE]));
    const roleRecs = await prisma.role.findMany({
      where: { code: { in: rolesToSet } },
    });

    await prisma.$transaction(async (tx) => {
      await tx.userRole.deleteMany({ where: { userId: targetUser.id } });
      await tx.userRole.createMany({
        data: roleRecs.map((r) => ({
          userId: targetUser.id,
          roleId: r.id,
          assignedById: ctx.userId,
        })),
      });

      await recordAuditLog(
        {
          companyId: ctx.companyId,
          actorUserId: ctx.userId,
          action: "USER_ROLES_UPDATED",
          entityType: "User",
          entityId: targetUser.id,
          after: { roles: rolesToSet },
          ipAddress: extractRequestIp(req.headers),
        },
        tx
      );
    });

    return jsonOk({ userId: targetUser.id, roles: rolesToSet });
  } catch (err) {
    return handleApiError(err);
  }
}
