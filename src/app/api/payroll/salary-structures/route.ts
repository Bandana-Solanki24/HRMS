import { NextRequest } from "next/server";
import { extractRequestIp } from "@/lib/audit";
import { handleApiError, jsonOk, parseBody, requireAuth } from "@/lib/http";
import { upsertSalaryStructureSchema } from "@/lib/validation/payroll";
import {
  listSalaryStructures,
  upsertSalaryStructure,
} from "@/modules/payroll/payroll.service";

export async function GET(req: NextRequest) {
  try {
    const ctx = await requireAuth(req);
    const items = await listSalaryStructures(ctx);
    return jsonOk(items);
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const ctx = await requireAuth(req);
    const body = await parseBody(req, upsertSalaryStructureSchema);
    const created = await upsertSalaryStructure(
      ctx,
      body,
      extractRequestIp(req.headers)
    );
    return jsonOk(created, 201);
  } catch (err) {
    return handleApiError(err);
  }
}
