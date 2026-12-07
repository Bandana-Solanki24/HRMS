import { NextRequest } from "next/server";
import { ApiError, handleApiError, jsonOk, requireAuth } from "@/lib/http";
import { getMonthlyAttendanceSummaries } from "@/modules/attendance/attendance.service";

export async function GET(req: NextRequest) {
  try {
    const ctx = await requireAuth(req);
    const { searchParams } = new URL(req.url);
    const now = new Date();
    const year = Number(searchParams.get("year") || now.getUTCFullYear());
    const month = Number(searchParams.get("month") || now.getUTCMonth() + 1);
    const scopeParam = searchParams.get("scope") || "self";

    if (Number.isNaN(year) || Number.isNaN(month) || month < 1 || month > 12) {
      throw new ApiError(400, "Valid year and month (1-12) are required");
    }

    const scope =
      scopeParam === "all" || scopeParam === "team" ? scopeParam : "self";

    const summaries = await getMonthlyAttendanceSummaries(ctx, {
      year,
      month,
      scope,
      employeeId: searchParams.get("employeeId") || undefined,
    });

    return jsonOk(summaries);
  } catch (err) {
    return handleApiError(err);
  }
}
