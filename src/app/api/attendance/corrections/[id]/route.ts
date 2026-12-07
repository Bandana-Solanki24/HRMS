import { NextRequest } from "next/server";
import { extractRequestIp } from "@/lib/audit";
import { handleApiError, jsonOk, parseBody, requireAuth } from "@/lib/http";
import { reviewActionSchema } from "@/lib/validation/attendance";
import { reviewAttendanceCorrection } from "@/modules/attendance/attendance.service";

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requireAuth(req);
    const { id } = await context.params;
    const body = await parseBody(req, reviewActionSchema);
    const updated = await reviewAttendanceCorrection(
      ctx,
      id,
      body.decision,
      body.comment,
      extractRequestIp(req.headers)
    );
    return jsonOk(updated);
  } catch (err) {
    return handleApiError(err);
  }
}
