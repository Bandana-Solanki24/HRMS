import { NextRequest } from "next/server";
import { extractRequestIp } from "@/lib/audit";
import { handleApiError, jsonOk, parseBody, requireAuth } from "@/lib/http";
import { updatePayrollPaymentSchema } from "@/lib/validation/payroll";
import {
  getPayrollRecordDetail,
  updatePayrollRecordPayment,
} from "@/modules/payroll/payroll.service";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requireAuth(req);
    const { id } = await context.params;
    const record = await getPayrollRecordDetail(ctx, id);
    return jsonOk(record);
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
    const body = await parseBody(req, updatePayrollPaymentSchema);
    const updated = await updatePayrollRecordPayment(
      ctx,
      id,
      body.paymentStatus,
      body.paidAmount,
      extractRequestIp(req.headers)
    );
    return jsonOk(updated);
  } catch (err) {
    return handleApiError(err);
  }
}
