import { NextRequest } from "next/server";
import { extractRequestIp } from "@/lib/audit";
import { handleApiError, jsonOk, parseBody, requireAuth } from "@/lib/http";
import { punchSchema } from "@/lib/validation/attendance";
import { performPunch } from "@/modules/attendance/attendance.service";

export async function POST(req: NextRequest) {
  try {
    const ctx = await requireAuth(req);
    const body = await parseBody(req, punchSchema);
    const record = await performPunch(
      ctx,
      body.action,
      body.isWfh,
      body.notes,
      extractRequestIp(req.headers)
    );
    return jsonOk(record);
  } catch (err) {
    return handleApiError(err);
  }
}
