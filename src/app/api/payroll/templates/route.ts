import { NextRequest } from "next/server";
import { extractRequestIp } from "@/lib/audit";
import { handleApiError, jsonOk, parseBody, requireAuth } from "@/lib/http";
import { salaryTemplateSchema } from "@/lib/validation/payroll";
import { createSalaryTemplate, listSalaryTemplates } from "@/modules/payroll/payroll.service";

export async function GET(req: NextRequest) {
  try {
    const ctx = await requireAuth(req);
    const templates = await listSalaryTemplates(ctx);
    return jsonOk(templates);
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const ctx = await requireAuth(req);
    const body = await parseBody(req, salaryTemplateSchema);
    const created = await createSalaryTemplate(ctx, body, extractRequestIp(req.headers));
    return jsonOk(created, 201);
  } catch (err) {
    return handleApiError(err);
  }
}
