import { NextRequest } from "next/server";
import { extractRequestIp } from "@/lib/audit";
import { handleApiError, jsonOk, parseBody, requireAuth } from "@/lib/http";
import { addPayrollAdjustmentSchema } from "@/lib/validation/payroll";
import { addPayrollAdjustment } from "@/modules/payroll/payroll.service";

export async function POST(req: NextRequest) {
  try {
    const ctx = await requireAuth(req);
    const body = await parseBody(req, addPayrollAdjustmentSchema);
    const updated = await addPayrollAdjustment(
      ctx,
      body,
      extractRequestIp(req.headers)
    );
    return jsonOk(updated, 201);
  } catch (err) {
    return handleApiError(err);
  }
}
