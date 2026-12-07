import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { extractRequestIp, recordAuditLog } from "@/lib/audit";
import { handleApiError, jsonOk, parseBody, requireAnyPermission, requireAuth } from "@/lib/http";
import { PERMISSIONS } from "@/lib/rbac";
import { createLeaveTypeSchema } from "@/lib/validation/leave";

export async function GET(req: NextRequest) {
  try {
    const ctx = await requireAuth(req);
    const types = await prisma.leaveType.findMany({
      where: { companyId: ctx.companyId, isActive: true },
      orderBy: { name: "asc" },
    });
    return jsonOk(types);
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const ctx = await requireAuth(req);
    requireAnyPermission(ctx, [PERMISSIONS.LEAVES_MANAGE_POLICIES]);
    const body = await parseBody(req, createLeaveTypeSchema);

    const created = await prisma.leaveType.create({
      data: {
        companyId: ctx.companyId,
        code: body.code,
        name: body.name,
        isPaid: body.isPaid,
        allowsHalfDay: body.allowsHalfDay,
        requiresDocument: body.requiresDocument,
        annualQuota: body.annualQuota,
        accrualMode: body.accrualMode,
        maxCarryForward: body.maxCarryForward,
      },
    });

    await recordAuditLog({
      companyId: ctx.companyId,
      actorUserId: ctx.userId,
      action: "LEAVE_TYPE_CREATED",
      entityType: "LeaveType",
      entityId: created.id,
      after: body,
      ipAddress: extractRequestIp(req.headers),
    });

    return jsonOk(created, 201);
  } catch (err) {
    return handleApiError(err);
  }
}
