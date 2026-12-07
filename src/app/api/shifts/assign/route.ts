import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { extractRequestIp, recordAuditLog } from "@/lib/audit";
import { handleApiError, jsonOk, parseBody, requireAnyPermission, requireAuth } from "@/lib/http";
import { PERMISSIONS } from "@/lib/rbac";
import { toDateOnly } from "@/lib/timezone";
import { assignShiftSchema } from "@/lib/validation/settings";

export async function POST(req: NextRequest) {
  try {
    const ctx = await requireAuth(req);
    requireAnyPermission(ctx, [PERMISSIONS.SHIFTS_MANAGE]);
    const body = await parseBody(req, assignShiftSchema);
    const effectiveDate = body.effectiveFrom ? toDateOnly(body.effectiveFrom) : new Date();

    if (body.targetType === "DEPARTMENT") {
      const updated = await prisma.department.updateMany({
        where: { id: body.targetId, companyId: ctx.companyId },
        data: {
          defaultShiftId: body.shiftId,
          shiftEffectiveFrom: body.shiftId ? effectiveDate : null,
        },
      });
      await recordAuditLog({
        companyId: ctx.companyId,
        actorUserId: ctx.userId,
        action: "DEPARTMENT_SHIFT_ASSIGNED",
        entityType: "Department",
        entityId: body.targetId,
        after: body,
        ipAddress: extractRequestIp(req.headers),
      });
      return jsonOk(updated);
    }

    const updated = await prisma.employee.updateMany({
      where: { id: body.targetId, companyId: ctx.companyId },
      data: {
        shiftId: body.shiftId,
        shiftEffectiveFrom: body.shiftId ? effectiveDate : null,
      },
    });
    await recordAuditLog({
      companyId: ctx.companyId,
      actorUserId: ctx.userId,
      action: "EMPLOYEE_SHIFT_ASSIGNED",
      entityType: "Employee",
      entityId: body.targetId,
      after: body,
      ipAddress: extractRequestIp(req.headers),
    });
    return jsonOk(updated);
  } catch (err) {
    return handleApiError(err);
  }
}
