import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { handleApiError, jsonOk, requireAnyPermission, requireAuth } from "@/lib/http";
import { PERMISSIONS } from "@/lib/rbac";

export async function GET(req: NextRequest) {
  try {
    const ctx = await requireAuth(req);
    requireAnyPermission(ctx, [PERMISSIONS.AUDIT_LOGS_READ]);

    const logs = await prisma.auditLog.findMany({
      where: { companyId: ctx.companyId },
      include: {
        actor: {
          select: {
            email: true,
            employee: { select: { firstName: true, lastName: true, employeeCode: true } },
          },
        },
      },
      orderBy: { createdAt: "desc" },
      take: 150,
    });

    return jsonOk(logs);
  } catch (err) {
    return handleApiError(err);
  }
}
