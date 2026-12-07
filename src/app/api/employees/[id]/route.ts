import { NextRequest } from "next/server";
import { extractRequestIp } from "@/lib/audit";
import { handleApiError, jsonOk, parseBody, requireAuth } from "@/lib/http";
import { deactivateEmployeeSchema } from "@/lib/validation/employee";
import {
  deactivateEmployee,
  getEmployeeDetail,
  updateEmployee,
} from "@/modules/employee/employee.service";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requireAuth(req);
    const { id } = await context.params;
    const employee = await getEmployeeDetail(ctx, id);
    return jsonOk(employee);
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
    const rawBody = await req.json();
    const updated = await updateEmployee(ctx, id, rawBody, extractRequestIp(req.headers));
    return jsonOk(updated);
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requireAuth(req);
    const { id } = await context.params;
    const body = await parseBody(req, deactivateEmployeeSchema);
    const deactivated = await deactivateEmployee(
      ctx,
      id,
      body.reason,
      extractRequestIp(req.headers)
    );
    return jsonOk(deactivated);
  } catch (err) {
    return handleApiError(err);
  }
}
