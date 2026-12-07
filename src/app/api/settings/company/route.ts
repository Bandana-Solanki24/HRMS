import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { extractRequestIp, recordAuditLog } from "@/lib/audit";
import { handleApiError, jsonOk, parseBody, requireAnyPermission, requireAuth } from "@/lib/http";
import { PERMISSIONS } from "@/lib/rbac";
import { updateCompanySettingsSchema } from "@/lib/validation/settings";

export async function GET(req: NextRequest) {
  try {
    const ctx = await requireAuth(req);
    requireAnyPermission(ctx, [
      PERMISSIONS.COMPANY_SETTINGS_READ,
      PERMISSIONS.COMPANY_SETTINGS_UPDATE,
    ]);
    const settings = await prisma.companySettings.findUnique({
      where: { id: ctx.companyId },
    });
    return jsonOk(settings);
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const ctx = await requireAuth(req);
    requireAnyPermission(ctx, [PERMISSIONS.COMPANY_SETTINGS_UPDATE]);
    const body = await parseBody(req, updateCompanySettingsSchema);

    const before = await prisma.companySettings.findUnique({ where: { id: ctx.companyId } });
    const updated = await prisma.companySettings.update({
      where: { id: ctx.companyId },
      data: {
        ...(body.companyName !== undefined ? { companyName: body.companyName } : {}),
        ...(body.timezone !== undefined ? { timezone: body.timezone } : {}),
        ...(body.workingDaysJson !== undefined ? { workingDaysJson: body.workingDaysJson } : {}),
        ...(body.gracePeriodMinutes !== undefined
          ? { gracePeriodMinutes: body.gracePeriodMinutes }
          : {}),
        ...(body.earlyDepartureGraceMinutes !== undefined
          ? { earlyDepartureGraceMinutes: body.earlyDepartureGraceMinutes }
          : {}),
        ...(body.lateDeductionAmount !== undefined
          ? { lateDeductionAmount: body.lateDeductionAmount }
          : {}),
        ...(body.earlyDepartureDeductionAmount !== undefined
          ? { earlyDepartureDeductionAmount: body.earlyDepartureDeductionAmount }
          : {}),
        ...(body.allowExcessLeaveAsUnpaid !== undefined
          ? { allowExcessLeaveAsUnpaid: body.allowExcessLeaveAsUnpaid }
          : {}),
        ...(body.wfhEnabled !== undefined ? { wfhEnabled: body.wfhEnabled } : {}),
        ...(body.halfDayThresholdHours !== undefined
          ? { halfDayThresholdHours: body.halfDayThresholdHours }
          : {}),
        ...(body.fullDayThresholdHours !== undefined
          ? { fullDayThresholdHours: body.fullDayThresholdHours }
          : {}),
        ...(body.overtimeThresholdMins !== undefined
          ? { overtimeThresholdMins: body.overtimeThresholdMins }
          : {}),
        ...(body.overtimeRateMode !== undefined
          ? { overtimeRateMode: body.overtimeRateMode }
          : {}),
        ...(body.overtimeMultiplier !== undefined
          ? { overtimeMultiplier: body.overtimeMultiplier }
          : {}),
        ...(body.overtimeFixedHourlyRate !== undefined
          ? { overtimeFixedHourlyRate: body.overtimeFixedHourlyRate }
          : {}),
      },
    });

    await recordAuditLog({
      companyId: ctx.companyId,
      actorUserId: ctx.userId,
      action: "COMPANY_SETTINGS_UPDATED",
      entityType: "CompanySettings",
      entityId: ctx.companyId,
      before,
      after: body,
      ipAddress: extractRequestIp(req.headers),
    });

    return jsonOk(updated);
  } catch (err) {
    return handleApiError(err);
  }
}
