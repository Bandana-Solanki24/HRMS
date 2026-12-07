import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { extractRequestIp, recordAuditLog } from "@/lib/audit";
import { handleApiError, jsonOk, parseBody, requireAnyPermission, requireAuth } from "@/lib/http";
import { PERMISSIONS } from "@/lib/rbac";
import { createDepartmentSchema } from "@/lib/validation/settings";

export async function GET(req: NextRequest) {
  try {
    const ctx = await requireAuth(req);
    const items = await prisma.department.findMany({
      where: { companyId: ctx.companyId, isActive: true },
      include: {
        defaultShift: { select: { id: true, name: true, startTime: true, endTime: true } },
        _count: { select: { employees: true } },
      },
      orderBy: { name: "asc" },
    });
    return jsonOk(items);
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const ctx = await requireAuth(req);
    requireAnyPermission(ctx, [PERMISSIONS.DEPARTMENTS_MANAGE]);
    const body = await parseBody(req, createDepartmentSchema);

    const created = await prisma.department.create({
      data: {
        companyId: ctx.companyId,
        name: body.name,
        code: body.code,
        headEmployeeId: body.headEmployeeId || null,
      },
    });

    await recordAuditLog({
      companyId: ctx.companyId,
      actorUserId: ctx.userId,
      action: "DEPARTMENT_CREATED",
      entityType: "Department",
      entityId: created.id,
      after: body,
      ipAddress: extractRequestIp(req.headers),
    });

    return jsonOk(created, 201);
  } catch (err) {
    return handleApiError(err);
  }
}
