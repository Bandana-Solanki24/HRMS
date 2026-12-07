import { NextRequest } from "next/server";
import { handleApiError, jsonOk, requireAuth } from "@/lib/http";
import { listAttendanceRecords } from "@/modules/attendance/attendance.service";

export async function GET(req: NextRequest) {
  try {
    const ctx = await requireAuth(req);
    const { searchParams } = new URL(req.url);
    const records = await listAttendanceRecords(ctx, {
      employeeId: searchParams.get("employeeId") || undefined,
      startDate: searchParams.get("startDate") || undefined,
      endDate: searchParams.get("endDate") || undefined,
      teamOnly: searchParams.get("team") === "true",
    });
    return jsonOk(records);
  } catch (err) {
    return handleApiError(err);
  }
}
