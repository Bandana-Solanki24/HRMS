import { NextRequest } from "next/server";
import { extractRequestIp } from "@/lib/audit";
import { handleApiError, jsonOk, parseBody, requireAuth } from "@/lib/http";
import { reopenPayrollSchema } from "@/lib/validation/payroll";
import { reopenPayrollPeriod } from "@/modules/payroll/payroll.service";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requireAuth(req);
    const { id } = await context.params;
    const body = await parseBody(req, reopenPayrollSchema);
    const updated = await reopenPayrollPeriod(
      ctx,
      id,
      body.reason,
      extractRequestIp(req.headers)
    );
    return jsonOk(updated);
  } catch (err) {
    return handleApiError(err);
  }
}
