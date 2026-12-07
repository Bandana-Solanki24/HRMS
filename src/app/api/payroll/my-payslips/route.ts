import { NextRequest } from "next/server";
import { handleApiError, jsonOk, requireAuth } from "@/lib/http";
import { listMyPayslips } from "@/modules/payroll/payroll.service";

export async function GET(req: NextRequest) {
  try {
    const ctx = await requireAuth(req);
    const slips = await listMyPayslips(ctx);
    return jsonOk(slips);
  } catch (err) {
    return handleApiError(err);
  }
}
