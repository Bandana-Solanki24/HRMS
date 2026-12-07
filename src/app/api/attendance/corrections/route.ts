import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { extractRequestIp } from "@/lib/audit";
import { ApiError, handleApiError, jsonOk, parseBody, requireAuth } from "@/lib/http";
import { hasPermission, PERMISSIONS } from "@/lib/rbac";
import { createCorrectionSchema } from "@/lib/validation/attendance";
import { submitAttendanceCorrection } from "@/modules/attendance/attendance.service";

export async function GET(req: NextRequest) {
  try {
    const ctx = await requireAuth(req);
    const { searchParams } = new URL(req.url);
    const scope = searchParams.get("scope") || "self";

    let where = {};
    if (scope === "team") {
      if (hasPermission(ctx, PERMISSIONS.ATTENDANCE_MANAGE_ALL)) {
        where = { employee: { companyId: ctx.companyId } };
      } else if (hasPermission(ctx, PERMISSIONS.ATTENDANCE_APPROVE_TEAM)) {
        where = { employeeId: { in: ctx.directReportIds } };
      } else {
        throw new ApiError(403, "Forbidden: cannot view team corrections");
      }
    } else {
      if (!ctx.employeeId) throw new ApiError(400, "No employee profile linked");
      where = { employeeId: ctx.employeeId };
    }

    const items = await prisma.attendanceCorrection.findMany({
      where,
      include: {
        attendanceRecord: {
          select: {
            attendanceDate: true,
            status: true,
            checkInAt: true,
            checkOutAt: true,
            originalCheckInAt: true,
            originalCheckOutAt: true,
          },
        },
        employee: {
          select: { id: true, employeeCode: true, firstName: true, lastName: true },
        },
        reviewedBy: { select: { email: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 100,
    });

    return jsonOk(items);
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const ctx = await requireAuth(req);
    const body = await parseBody(req, createCorrectionSchema);
    const created = await submitAttendanceCorrection(ctx, body, extractRequestIp(req.headers));
    return jsonOk(created, 201);
  } catch (err) {
    return handleApiError(err);
  }
}
