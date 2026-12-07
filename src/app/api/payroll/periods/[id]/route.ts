import { NextRequest } from "next/server";
import { z } from "zod";
import { extractRequestIp } from "@/lib/audit";
import { handleApiError, jsonOk, parseBody, requireAuth } from "@/lib/http";
import {
  finalizeOrReviewPayrollPeriod,
  getPayrollPeriodDetail,
} from "@/modules/payroll/payroll.service";

const periodActionSchema = z.object({
  action: z.enum(["REVIEWED", "FINALIZED"]),
});

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requireAuth(req);
    const { id } = await context.params;
    const detail = await getPayrollPeriodDetail(ctx, id);
    return jsonOk(detail);
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requireAuth(req);
    const { id } = await context.params;
    const body = await parseBody(req, periodActionSchema);
    const updated = await finalizeOrReviewPayrollPeriod(
      ctx,
      id,
      body.action,
      extractRequestIp(req.headers)
    );
    return jsonOk(updated);
  } catch (err) {
    return handleApiError(err);
  }
}
