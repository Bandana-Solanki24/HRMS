import { NextRequest, NextResponse } from "next/server";
import { ApiError, handleApiError, jsonOk, requireAuth } from "@/lib/http";
import { generateReportRows, toCsvString } from "@/modules/reports/reports.service";

export async function GET(req: NextRequest) {
  try {
    const ctx = await requireAuth(req);
    const { searchParams } = new URL(req.url);
    const typeParam = searchParams.get("type") || "attendance";
    if (
      typeParam !== "attendance" &&
      typeParam !== "leave" &&
      typeParam !== "employees" &&
      typeParam !== "payroll"
    ) {
      throw new ApiError(400, "Invalid report type");
    }

    const yearParam = searchParams.get("year");
    const monthParam = searchParams.get("month");

    const rows = await generateReportRows(ctx, {
      type: typeParam,
      startDate: searchParams.get("startDate") || undefined,
      endDate: searchParams.get("endDate") || undefined,
      departmentId: searchParams.get("departmentId") || undefined,
      employeeId: searchParams.get("employeeId") || undefined,
      year: yearParam ? Number(yearParam) : undefined,
      month: monthParam ? Number(monthParam) : undefined,
    });

    if (searchParams.get("format") === "csv") {
      const csv = toCsvString(rows);
      return new NextResponse(csv, {
        status: 200,
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="softrica-${typeParam}-report.csv"`,
        },
      });
    }

    return jsonOk(rows);
  } catch (err) {
    return handleApiError(err);
  }
}
