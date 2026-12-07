import { NextRequest } from "next/server";
import { extractRequestIp } from "@/lib/audit";
import { handleApiError, jsonOk, parseBody, requireAuth } from "@/lib/http";
import { manualAttendanceSchema } from "@/lib/validation/payroll";
import { manualUpsertAttendance } from "@/modules/attendance/attendance.service";

export async function POST(req: NextRequest) {
  try {
    const ctx = await requireAuth(req);
    const body = await parseBody(req, manualAttendanceSchema);
    const saved = await manualUpsertAttendance(ctx, body, extractRequestIp(req.headers));
    return jsonOk(saved);
  } catch (err) {
    return handleApiError(err);
  }
}
