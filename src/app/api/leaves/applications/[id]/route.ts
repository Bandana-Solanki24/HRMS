import { NextRequest } from "next/server";
import { extractRequestIp } from "@/lib/audit";
import { handleApiError, jsonOk, parseBody, requireAuth } from "@/lib/http";
import { leaveDecisionSchema } from "@/lib/validation/leave";
import { processLeaveAction } from "@/modules/leave/leave.service";

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requireAuth(req);
    const { id } = await context.params;
    const body = await parseBody(req, leaveDecisionSchema);
    const updated = await processLeaveAction(
      ctx,
      id,
      body.action,
      body.comment,
      extractRequestIp(req.headers)
    );
    return jsonOk(updated);
  } catch (err) {
    return handleApiError(err);
  }
}
