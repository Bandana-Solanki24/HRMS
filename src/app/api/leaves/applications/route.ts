import { NextRequest } from "next/server";
import { LeaveApplicationStatus } from "@prisma/client";
import { extractRequestIp } from "@/lib/audit";
import { handleApiError, jsonOk, parseBody, requireAuth } from "@/lib/http";
import { applyLeaveSchema } from "@/lib/validation/leave";
import { applyForLeave, listLeaveApplications } from "@/modules/leave/leave.service";

export async function GET(req: NextRequest) {
  try {
    const ctx = await requireAuth(req);
    const { searchParams } = new URL(req.url);
    const scopeParam = searchParams.get("scope");
    const scope =
      scopeParam === "team" || scopeParam === "all" ? scopeParam : "self";
    const statusParam = searchParams.get("status");
    const status =
      statusParam &&
      Object.values(LeaveApplicationStatus).includes(statusParam as LeaveApplicationStatus)
        ? (statusParam as LeaveApplicationStatus)
        : undefined;

    const apps = await listLeaveApplications(ctx, { scope, status });
    return jsonOk(apps);
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const ctx = await requireAuth(req);
    const body = await parseBody(req, applyLeaveSchema);
    const created = await applyForLeave(ctx, body, extractRequestIp(req.headers));
    return jsonOk(created, 201);
  } catch (err) {
    return handleApiError(err);
  }
}
