import { NextRequest } from "next/server";
import { extractRequestIp } from "@/lib/audit";
import { handleApiError, jsonOk, parseBody, requireAuth } from "@/lib/http";
import { overrideLeaveClassificationSchema } from "@/lib/validation/leave";
import { overrideLeaveClassification } from "@/modules/leave/leave.service";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requireAuth(req);
    const { id } = await context.params;
    const body = await parseBody(req, overrideLeaveClassificationSchema);
    const updated = await overrideLeaveClassification(
      ctx,
      id,
      body,
      extractRequestIp(req.headers)
    );
    return jsonOk(updated);
  } catch (err) {
    return handleApiError(err);
  }
}
