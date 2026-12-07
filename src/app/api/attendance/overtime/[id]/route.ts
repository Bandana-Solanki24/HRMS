import { NextRequest } from "next/server";
import { extractRequestIp } from "@/lib/audit";
import { handleApiError, jsonOk, parseBody, requireAuth } from "@/lib/http";
import { reviewOvertimeSchema } from "@/lib/validation/attendance";
import { reviewOvertime } from "@/modules/attendance/attendance.service";

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requireAuth(req);
    const { id } = await context.params;
    const body = await parseBody(req, reviewOvertimeSchema);
    const updated = await reviewOvertime(
      ctx,
      id,
      body.decision,
      body.approvedMinutes,
      body.comment,
      extractRequestIp(req.headers),
      {
        compensationMode: body.compensationMode,
        compOffGrantUnit: body.compOffGrantUnit,
      }
    );
    return jsonOk(updated);
  } catch (err) {
    return handleApiError(err);
  }
}
