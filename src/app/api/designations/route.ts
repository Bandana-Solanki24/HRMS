import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { extractRequestIp, recordAuditLog } from "@/lib/audit";
import { handleApiError, jsonOk, parseBody, requireAnyPermission, requireAuth } from "@/lib/http";
import { PERMISSIONS } from "@/lib/rbac";
import { createDesignationSchema } from "@/lib/validation/settings";

export async function GET(req: NextRequest) {
  try {
    const ctx = await requireAuth(req);
    const items = await prisma.designation.findMany({
      where: { companyId: ctx.companyId, isActive: true },
      orderBy: [{ level: "desc" }, { title: "asc" }],
    });
    return jsonOk(items);
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const ctx = await requireAuth(req);
    requireAnyPermission(ctx, [PERMISSIONS.DESIGNATIONS_MANAGE]);
    const body = await parseBody(req, createDesignationSchema);

    const created = await prisma.designation.create({
      data: {
        companyId: ctx.companyId,
        title: body.title,
        level: body.level ?? null,
      },
    });

    await recordAuditLog({
      companyId: ctx.companyId,
      actorUserId: ctx.userId,
      action: "DESIGNATION_CREATED",
      entityType: "Designation",
      entityId: created.id,
      after: body,
      ipAddress: extractRequestIp(req.headers),
    });

    return jsonOk(created, 201);
  } catch (err) {
    return handleApiError(err);
  }
}
