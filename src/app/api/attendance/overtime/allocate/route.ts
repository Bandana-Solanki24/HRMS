import { NextRequest } from "next/server";
import { extractRequestIp } from "@/lib/audit";
import { handleApiError, jsonOk, parseBody, requireAuth } from "@/lib/http";
import { manualAllocateOvertimeSchema } from "@/lib/validation/attendance";
import { allocateManualOvertime } from "@/modules/attendance/attendance.service";

export async function POST(req: NextRequest) {
  try {
    const ctx = await requireAuth(req);
    const body = await parseBody(req, manualAllocateOvertimeSchema);
    const created = await allocateManualOvertime(ctx, body, extractRequestIp(req.headers));
    return jsonOk(created, 201);
  } catch (err) {
    return handleApiError(err);
  }
}
