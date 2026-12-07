import { NextRequest } from "next/server";
import { EmploymentStatus } from "@prisma/client";
import { extractRequestIp } from "@/lib/audit";
import { handleApiError, jsonOk, parseBody, requireAuth } from "@/lib/http";
import { createEmployeeSchema } from "@/lib/validation/employee";
import { createEmployee, listEmployees } from "@/modules/employee/employee.service";

export async function GET(req: NextRequest) {
  try {
    const ctx = await requireAuth(req);
    const { searchParams } = new URL(req.url);
    const statusParam = searchParams.get("status");
    const status =
      statusParam && Object.values(EmploymentStatus).includes(statusParam as EmploymentStatus)
        ? (statusParam as EmploymentStatus)
        : undefined;

    const employees = await listEmployees(ctx, {
      search: searchParams.get("search") || undefined,
      departmentId: searchParams.get("departmentId") || undefined,
      designationId: searchParams.get("designationId") || undefined,
      status,
    });

    return jsonOk(employees);
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const ctx = await requireAuth(req);
    const body = await parseBody(req, createEmployeeSchema);
    const employee = await createEmployee(ctx, body, extractRequestIp(req.headers));
    return jsonOk(employee, 201);
  } catch (err) {
    return handleApiError(err);
  }
}
