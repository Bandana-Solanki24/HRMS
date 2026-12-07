import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { extractRequestIp } from "@/lib/audit";
import { ApiError, handleApiError, jsonOk, parseBody, requireAnyPermission, requireAuth } from "@/lib/http";
import { PERMISSIONS } from "@/lib/rbac";
import { createOvertimeScheduleSchema } from "@/lib/validation/attendance";
import {
  createOvertimeSchedule,
  listOvertimeSchedules,
} from "@/modules/attendance/attendance.service";

export async function GET(req: NextRequest) {
  try {
    const ctx = await requireAuth(req);
    const schedules = await listOvertimeSchedules(ctx);
    return jsonOk(schedules);
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const ctx = await requireAuth(req);
    const body = await parseBody(req, createOvertimeScheduleSchema);
    const result = await createOvertimeSchedule(ctx, body, extractRequestIp(req.headers));
    return jsonOk(result, 201);
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const ctx = await requireAuth(req);
    requireAnyPermission(ctx, [PERMISSIONS.OVERTIME_APPROVE_ALL]);
    const id = new URL(req.url).searchParams.get("id");
    if (!id) throw new ApiError(400, "Schedule id is required");

    await prisma.overtimeSchedule.updateMany({
      where: { id, companyId: ctx.companyId },
      data: { isActive: false },
    });
    return jsonOk({ deactivated: true });
  } catch (err) {
    return handleApiError(err);
  }
}
