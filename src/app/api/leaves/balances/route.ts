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
import { adjustLeaveBalanceSchema } from "@/lib/validation/leave";
import { getLeaveBalancesForEmployee } from "@/modules/leave/leave.service";

export async function GET(req: NextRequest) {
  try {
    const ctx = await requireAuth(req);
    const { searchParams } = new URL(req.url);
    const employeeId = searchParams.get("employeeId") || ctx.employeeId;
    if (!employeeId) throw new ApiError(400, "No employee specified");

    const year = Number(searchParams.get("year") || new Date().getUTCFullYear());
    const balances = await getLeaveBalancesForEmployee(ctx, employeeId, year);
    return jsonOk(balances);
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const ctx = await requireAuth(req);
    requireAnyPermission(ctx, [PERMISSIONS.LEAVES_ADJUST_BALANCE]);
    const body = await parseBody(req, adjustLeaveBalanceSchema);

    const emp = await prisma.employee.findFirst({
      where: { id: body.employeeId, companyId: ctx.companyId },
    });
    if (!emp) throw new ApiError(404, "Employee not found");

    const updated = await prisma.$transaction(async (tx) => {
      const existing = await tx.leaveBalance.findUnique({
        where: {
          employeeId_leaveTypeId_cycleYear: {
            employeeId: body.employeeId,
            leaveTypeId: body.leaveTypeId,
            cycleYear: body.cycleYear,
          },
        },
      });

      const saved = existing
        ? await tx.leaveBalance.update({
            where: { id: existing.id },
            data: {
              ...(body.openingBalance !== undefined ? { openingBalance: body.openingBalance } : {}),
              ...(body.adjustedDelta !== undefined
                ? { adjusted: { increment: body.adjustedDelta } }
                : {}),
            },
          })
        : await tx.leaveBalance.create({
            data: {
              employeeId: body.employeeId,
              leaveTypeId: body.leaveTypeId,
              cycleYear: body.cycleYear,
              openingBalance: body.openingBalance ?? 0,
              adjusted: body.adjustedDelta ?? 0,
            },
          });

      await recordAuditLog(
        {
          companyId: ctx.companyId,
          actorUserId: ctx.userId,
          action: "LEAVE_BALANCE_ADJUSTED",
          entityType: "LeaveBalance",
          entityId: saved.id,
          after: body,
          ipAddress: extractRequestIp(req.headers),
        },
        tx
      );

      return saved;
    });

    return jsonOk(updated);
  } catch (err) {
    return handleApiError(err);
  }
}
