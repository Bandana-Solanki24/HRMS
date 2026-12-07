import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { extractRequestIp, recordAuditLog } from "@/lib/audit";
import {
  ApiError,
  handleApiError,
  jsonOk,
  parseBody,
  requireAnyPermission,
  requireAuth,
} from "@/lib/http";
import { PERMISSIONS } from "@/lib/rbac";
import { toDateOnly } from "@/lib/timezone";
import { createHolidaySchema } from "@/lib/validation/leave";

export async function GET(req: NextRequest) {
  try {
    const ctx = await requireAuth(req);
    const holidays = await prisma.holiday.findMany({
      where: { companyId: ctx.companyId },
      orderBy: { holidayDate: "asc" },
    });
    return jsonOk(holidays);
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const ctx = await requireAuth(req);
    requireAnyPermission(ctx, [PERMISSIONS.HOLIDAYS_MANAGE]);
    const body = await parseBody(req, createHolidaySchema);

    const created = await prisma.holiday.create({
      data: {
        companyId: ctx.companyId,
        name: body.name,
        holidayDate: toDateOnly(body.holidayDate),
        dayType: body.dayType,
        isOptional: body.isOptional,
        description: body.description ?? null,
      },
    });

    await recordAuditLog({
      companyId: ctx.companyId,
      actorUserId: ctx.userId,
      action: "HOLIDAY_CREATED",
      entityType: "Holiday",
      entityId: created.id,
      after: body,
      ipAddress: extractRequestIp(req.headers),
    });

    return jsonOk(created, 201);
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const ctx = await requireAuth(req);
    requireAnyPermission(ctx, [PERMISSIONS.HOLIDAYS_MANAGE]);
    const { searchParams } = new URL(req.url);
    const id = searchParams.get("id");
    if (!id) throw new ApiError(400, "Holiday id is required");

    await prisma.holiday.deleteMany({
      where: { id, companyId: ctx.companyId },
    });

    return jsonOk({ deleted: true });
  } catch (err) {
    return handleApiError(err);
  }
}
