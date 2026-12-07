import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { handleApiError, requireAuth } from "@/lib/http";
import { getPayrollRecordDetail } from "@/modules/payroll/payroll.service";
import { generatePayslipPdfBytes } from "@/modules/payroll/payslip.pdf";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requireAuth(req);
    const { id } = await context.params;
    const record = await getPayrollRecordDetail(ctx, id);
    const company = await prisma.companySettings.findUniqueOrThrow({
      where: { id: ctx.companyId },
    });

    const periodLabel = new Intl.DateTimeFormat("en-IN", {
      month: "long",
      year: "numeric",
    }).format(new Date(Date.UTC(record.payrollPeriod.year, record.payrollPeriod.month - 1, 1)));

    const pdfBytes = await generatePayslipPdfBytes({
      companyName: company.companyName,
      payslipNumber:
        record.payslipNumber ??
        `DRAFT-${record.payrollPeriod.year}${String(record.payrollPeriod.month).padStart(2, "0")}-${record.employee.employeeCode}`,
      periodLabel,
      employeeCode: record.employee.employeeCode,
      employeeName: `${record.employee.firstName} ${record.employee.lastName}`,
      department: record.employee.department?.name ?? "—",
      designation: record.employee.designation?.title ?? "—",
      monthlyFixedSalary: Number(record.monthlyFixedSalary),
      totalWorkingDays: record.totalWorkingDays || record.totalCalendarDays,
      totalCalendarDays: record.totalCalendarDays,
      presentDays: Number(record.presentDays),
      paidLeaveDays: Number(record.paidLeaveDays),
      unpaidLeaveDays: Number(record.unpaidLeaveDays),
      absentDays: Number(record.absentDays),
      payableDays: Number(record.payableDays),
      dailySalary: Number(record.dailySalary),
      attendanceSalary: Number(record.attendanceSalary),
      approvedOvertimeHours: Number(record.approvedOvertimeHours),
      overtimeHourlyRate: Number(record.overtimeHourlyRate),
      overtimeAmount: Number(record.overtimeAmount),
      additionalAllowances: Number(record.additionalAllowances),
      lateArrivalsCount: record.lateArrivalsCount,
      lateDeductionAmount: Number(record.lateDeductionAmount),
      earlyDeparturesCount: record.earlyDeparturesCount,
      earlyDepartureDeductionAmount: Number(record.earlyDepartureDeductionAmount),
      fixedDeductions: Number(record.salaryStructure.fixedDeductions),
      totalDeductions: Number(record.deductionsAmount),
      manualAdjustmentAmount: Number(record.manualAdjustmentAmount),
      netPayableSalary: Number(record.netPayableSalary),
      paymentStatus: record.paymentStatus,
      adjustments: record.adjustments.map((a) => ({
        label: a.label,
        adjustmentType: a.adjustmentType,
        amount: Number(a.amount),
        reason: a.reason,
      })),
    });

    const filename = `payslip-${record.employee.employeeCode}-${record.payrollPeriod.year}-${String(record.payrollPeriod.month).padStart(2, "0")}.pdf`;
    return new NextResponse(new Uint8Array(pdfBytes), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${filename}"`,
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
