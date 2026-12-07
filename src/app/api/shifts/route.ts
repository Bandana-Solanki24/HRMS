import { NextRequest } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { extractRequestIp, recordAuditLog } from "@/lib/audit";
import { handleApiError, jsonOk, parseBody, requireAnyPermission, requireAuth } from "@/lib/http";
import { PERMISSIONS } from "@/lib/rbac";
import { toDateOnly } from "@/lib/timezone";
import { createShiftSchema } from "@/lib/validation/settings";

export async function GET(req: NextRequest) {
  try {
    const ctx = await requireAuth(req);
    const items = await prisma.shift.findMany({
      where: { companyId: ctx.companyId, isActive: true },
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
    requireAnyPermission(ctx, [PERMISSIONS.SHIFTS_MANAGE]);
    const body = await parseBody(req, createShiftSchema);

    const created = await prisma.$transaction(async (tx) => {
      if (body.isDefault) {
        await tx.shift.updateMany({
          where: { companyId: ctx.companyId, isDefault: true },
          data: { isDefault: false },
        });
      }
      const shift = await tx.shift.create({
        data: {
          companyId: ctx.companyId,
          name: body.name,
          startTime: body.startTime,
          endTime: body.endTime,
          breakDurationMinutes: body.breakDurationMinutes,
          regularWorkingHours: body.regularWorkingHours,
          workingDaysJson: body.workingDaysJson
            ? (body.workingDaysJson as Prisma.InputJsonValue)
            : Prisma.JsonNull,
          effectiveFrom: body.effectiveFrom ? toDateOnly(body.effectiveFrom) : new Date(),
          graceMinutes: body.graceMinutes,
          halfDayMinutes: body.halfDayMinutes,
          fullDayMinutes: body.fullDayMinutes,
          isDefault: body.isDefault,
        },
      });
      await recordAuditLog(
        {
          companyId: ctx.companyId,
          actorUserId: ctx.userId,
          action: "SHIFT_CREATED",
          entityType: "Shift",
          entityId: shift.id,
          after: body,
          ipAddress: extractRequestIp(req.headers),
        },
        tx
      );
      return shift;
    });

    return jsonOk(created, 201);
  } catch (err) {
    return handleApiError(err);
  }
}
