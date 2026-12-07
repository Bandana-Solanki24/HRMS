import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { extractRequestIp } from "@/lib/audit";
import { ApiError, handleApiError, jsonOk, parseBody, requireAuth } from "@/lib/http";
import { hasPermission, PERMISSIONS } from "@/lib/rbac";
import { createOvertimeSchema } from "@/lib/validation/attendance";
import { submitOvertime } from "@/modules/attendance/attendance.service";

export async function GET(req: NextRequest) {
  try {
    const ctx = await requireAuth(req);
    const { searchParams } = new URL(req.url);
    const scope = searchParams.get("scope") || "self";

    let where = {};
    if (scope === "team") {
      if (hasPermission(ctx, PERMISSIONS.OVERTIME_APPROVE_ALL)) {
        where = { companyId: ctx.companyId };
      } else if (hasPermission(ctx, PERMISSIONS.OVERTIME_APPROVE_TEAM)) {
        where = { companyId: ctx.companyId, employeeId: { in: ctx.directReportIds } };
      } else {
        throw new ApiError(403, "Forbidden: cannot view team overtime");
      }
    } else {
      if (!ctx.employeeId) throw new ApiError(400, "No employee profile linked");
      where = { companyId: ctx.companyId, employeeId: ctx.employeeId };
    }

    const items = await prisma.overtimeRecord.findMany({
      where,
      include: {
        employee: { select: { id: true, employeeCode: true, firstName: true, lastName: true } },
        reviewedBy: { select: { email: true } },
      },
      orderBy: { workDate: "desc" },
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
    const body = await parseBody(req, createOvertimeSchema);
    const created = await submitOvertime(ctx, body, extractRequestIp(req.headers));
    return jsonOk(created, 201);
  } catch (err) {
    return handleApiError(err);
  }
}
