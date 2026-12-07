import { NextRequest } from "next/server";
import { extractRequestIp } from "@/lib/audit";
import { handleApiError, jsonOk, parseBody, requireAuth } from "@/lib/http";
import { generatePayrollSchema } from "@/lib/validation/payroll";
import {
  generateMonthlyPayroll,
  listPayrollPeriods,
} from "@/modules/payroll/payroll.service";

export async function GET(req: NextRequest) {
  try {
    const ctx = await requireAuth(req);
    const periods = await listPayrollPeriods(ctx);
    return jsonOk(periods);
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const ctx = await requireAuth(req);
    const body = await parseBody(req, generatePayrollSchema);
    const result = await generateMonthlyPayroll(
      ctx,
      body,
      extractRequestIp(req.headers)
    );
    return jsonOk(result, 201);
  } catch (err) {
    return handleApiError(err);
  }
}
