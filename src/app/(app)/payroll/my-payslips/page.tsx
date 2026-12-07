"use client";

import React, { useEffect, useState } from "react";
import { Download, Printer } from "lucide-react";
import { useSession } from "@/components/layout/AppShell";
import { apiFetch, formatINR, monthName } from "@/lib/client-api";
import { Badge, statusVariant } from "@/components/ui/Badge";
import { Card, CardHeader } from "@/components/ui/Card";
import { EmptyState, ErrorBanner, LoadingState } from "@/components/ui/StateViews";

interface PayslipItem {
  id: string;
  payslipNumber: string | null;
  monthlyFixedSalary: string | number;
  totalCalendarDays: number;
  totalWorkingDays: number;
  presentDays: string | number;
  paidLeaveDays: string | number;
  unpaidLeaveDays: string | number;
  absentDays: string | number;
  holidayDays: string | number;
  weeklyOffDays: string | number;
  payableDays: string | number;
  lateArrivalsCount: number;
  lateDeductionAmount: string | number;
  earlyDeparturesCount: number;
  earlyDepartureDeductionAmount: string | number;
  dailySalary: string | number;
  attendanceSalary: string | number;
  approvedOvertimeHours: string | number;
  overtimeHourlyRate: string | number;
  overtimeAmount: string | number;
  additionalAllowances: string | number;
  deductionsAmount: string | number;
  manualAdjustmentAmount: string | number;
  netPayableSalary: string | number;
  paymentStatus: string;
  payrollPeriod: {
    year: number;
    month: number;
    finalizedAt: string | null;
  };
  adjustments: {
    id: string;
    adjustmentType: string;
    label: string;
    amount: string | number;
    reason: string;
  }[];
}

export default function MyPayslipsPage() {
  const { user } = useSession();
  const [slips, setSlips] = useState<PayslipItem[]>([]);
  const [selected, setSelected] = useState<PayslipItem | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiFetch<PayslipItem[]>("/api/payroll/my-payslips")
      .then((data) => {
        setSlips(data);
        if (data.length > 0) setSelected(data[0]);
      })
      .catch((err) => setError(err instanceof Error ? err.message : "Failed to load payslips"))
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <LoadingState label="Loading salary slips..." />;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">My Finalized Salary Slips</h1>
          <p className="text-xs text-slate-500">
            Monthly salary breakdowns published after HR finalization
          </p>
        </div>
        {selected && (
          <div className="flex flex-wrap gap-2 print:hidden">
            <a
              href={`/api/payroll/records/${selected.id}/pdf`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-2 rounded-lg bg-teal-700 px-3.5 py-2 text-xs font-medium text-white hover:bg-teal-800"
            >
              <Download className="h-4 w-4" />
              Download PDF Slip
            </a>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <Printer className="h-4 w-4" />
              Print
            </button>
          </div>
        )}
      </div>

      <ErrorBanner message={error} />

      {slips.length === 0 ? (
        <EmptyState
          title="No finalized payslips yet"
          description="Your monthly salary slip will appear here once HR reviews and finalizes payroll."
        />
      ) : (
        <div className="grid gap-6 lg:grid-cols-4">
          <div className="space-y-2 print:hidden">
            {slips.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setSelected(s)}
                className={`w-full rounded-xl border p-4 text-left transition-colors ${
                  selected?.id === s.id
                    ? "border-teal-700 bg-teal-50/50"
                    : "border-slate-200 bg-white hover:bg-slate-50"
                }`}
              >
                <div className="flex items-center justify-between">
                  <p className="text-sm font-semibold text-slate-900">
                    {monthName(s.payrollPeriod.year, s.payrollPeriod.month)}
                  </p>
                  <Badge variant={statusVariant(s.paymentStatus)}>{s.paymentStatus}</Badge>
                </div>
                <p className="mt-1 text-base font-bold text-teal-800">
                  {formatINR(s.netPayableSalary)}
                </p>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  Payable: {Number(s.payableDays)} / {s.totalCalendarDays} days
                </p>
              </button>
            ))}
          </div>

          {selected && (
            <Card className="lg:col-span-3">
              <CardHeader
                title={`${user?.company?.companyName ?? "Softrica Innovation Private Limited"} — Payslip`}
                subtitle={`Payslip #${selected.payslipNumber ?? "—"} · ${monthName(
                  selected.payrollPeriod.year,
                  selected.payrollPeriod.month
                )}`}
                action={
                  <Badge variant={statusVariant(selected.paymentStatus)}>
                    {selected.paymentStatus}
                  </Badge>
                }
              />
              <div className="space-y-6 p-6 text-sm">
                <div className="grid grid-cols-2 gap-4 rounded-lg bg-slate-50 p-4 text-xs sm:grid-cols-4">
                  <div>
                    <p className="text-slate-500">Employee</p>
                    <p className="mt-0.5 font-semibold text-slate-900">{user?.fullName}</p>
                  </div>
                  <div>
                    <p className="text-slate-500">Employee ID</p>
                    <p className="mt-0.5 font-semibold text-slate-900">{user?.employeeCode}</p>
                  </div>
                  <div>
                    <p className="text-slate-500">Payable / Working Days</p>
                    <p className="mt-0.5 font-semibold text-slate-900">
                      {Number(selected.payableDays)} /{" "}
                      {selected.totalWorkingDays || selected.totalCalendarDays} work (
                      {selected.totalCalendarDays} cal)
                    </p>
                  </div>
                  <div>
                    <p className="text-slate-500">Daily Salary</p>
                    <p className="mt-0.5 font-semibold text-slate-900">
                      {formatINR(selected.dailySalary)}
                    </p>
                  </div>
                </div>

                <div>
                  <h4 className="mb-2 text-xs font-semibold uppercase text-slate-500">
                    Attendance & Leave Summary
                  </h4>
                  <div className="grid grid-cols-3 gap-3 text-xs sm:grid-cols-6">
                    <div className="rounded border border-slate-200 p-2.5">
                      <p className="text-slate-500">Present</p>
                      <p className="font-bold text-slate-900">{Number(selected.presentDays)}</p>
                    </div>
                    <div className="rounded border border-slate-200 p-2.5">
                      <p className="text-slate-500">Paid Leave</p>
                      <p className="font-bold text-slate-900">{Number(selected.paidLeaveDays)}</p>
                    </div>
                    <div className="rounded border border-slate-200 p-2.5">
                      <p className="text-slate-500">Unpaid Leave</p>
                      <p className="font-bold text-rose-700">{Number(selected.unpaidLeaveDays)}</p>
                    </div>
                    <div className="rounded border border-slate-200 p-2.5">
                      <p className="text-slate-500">Absent</p>
                      <p className="font-bold text-rose-700">{Number(selected.absentDays)}</p>
                    </div>
                    <div className="rounded border border-slate-200 p-2.5">
                      <p className="text-slate-500">Holidays/Offs</p>
                      <p className="font-bold text-slate-900">
                        {Number(selected.holidayDays) + Number(selected.weeklyOffDays)}
                      </p>
                    </div>
                    <div className="rounded border border-slate-200 p-2.5">
                      <p className="text-slate-500">Approved OT</p>
                      <p className="font-bold text-teal-700">
                        {Number(selected.approvedOvertimeHours).toFixed(2)}h
                      </p>
                    </div>
                  </div>
                </div>

                <div className="divide-y divide-slate-100 rounded-lg border border-slate-200">
                  <div className="flex justify-between px-4 py-2.5">
                    <span className="text-slate-600">Monthly Fixed Salary</span>
                    <span className="font-medium text-slate-900">
                      {formatINR(selected.monthlyFixedSalary)}
                    </span>
                  </div>
                  <div className="flex justify-between px-4 py-2.5">
                    <span className="text-slate-600">
                      Attendance-Based Salary ({Number(selected.payableDays)} days ×{" "}
                      {formatINR(selected.dailySalary)})
                    </span>
                    <span className="font-medium text-slate-900">
                      {formatINR(selected.attendanceSalary)}
                    </span>
                  </div>
                  <div className="flex justify-between px-4 py-2.5">
                    <span className="text-slate-600">
                      Approved Overtime ({Number(selected.approvedOvertimeHours).toFixed(2)} hrs @{" "}
                      {formatINR(selected.overtimeHourlyRate)}/hr)
                    </span>
                    <span className="font-medium text-emerald-700">
                      +{formatINR(selected.overtimeAmount)}
                    </span>
                  </div>
                  <div className="flex justify-between px-4 py-2.5">
                    <span className="text-slate-600">Additional Allowances & Bonuses</span>
                    <span className="font-medium text-emerald-700">
                      +{formatINR(selected.additionalAllowances)}
                    </span>
                  </div>
                  <div className="flex justify-between px-4 py-2.5">
                    <span className="text-slate-600">
                      Total Deductions
                      {(selected.lateArrivalsCount > 0 || selected.earlyDeparturesCount > 0) && (
                        <span className="ml-2 text-xs text-slate-400">
                          (Late {selected.lateArrivalsCount}×:{" "}
                          {formatINR(selected.lateDeductionAmount)}, Early{" "}
                          {selected.earlyDeparturesCount}×:{" "}
                          {formatINR(selected.earlyDepartureDeductionAmount)})
                        </span>
                      )}
                    </span>
                    <span className="font-medium text-rose-700">
                      -{formatINR(selected.deductionsAmount)}
                    </span>
                  </div>
                  {Number(selected.manualAdjustmentAmount) !== 0 && (
                    <div className="flex justify-between px-4 py-2.5">
                      <span className="text-slate-600">Manual Adjustments</span>
                      <span className="font-medium text-slate-900">
                        {formatINR(selected.manualAdjustmentAmount)}
                      </span>
                    </div>
                  )}
                  <div className="flex justify-between bg-teal-50 px-4 py-3.5 text-base font-bold text-teal-900">
                    <span>Final Net Payable Salary</span>
                    <span>{formatINR(selected.netPayableSalary)}</span>
                  </div>
                </div>
              </div>
            </Card>
          )}
        </div>
      )}
    </div>
  );
}
