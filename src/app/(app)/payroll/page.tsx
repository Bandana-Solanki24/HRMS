"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { AlertTriangle, CheckCircle2, Download, FileText, Lock, RefreshCw, Unlock } from "lucide-react";
import { useSession } from "@/components/layout/AppShell";
import { apiFetch, formatINR, monthName } from "@/lib/client-api";
import { Badge, statusVariant } from "@/components/ui/Badge";
import { Card, CardHeader, StatCard } from "@/components/ui/Card";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { EmptyState, ErrorBanner, LoadingState, SuccessBanner } from "@/components/ui/StateViews";

interface PayrollPeriodSummary {
  id: string;
  year: number;
  month: number;
  totalCalendarDays: number;
  status: string;
  finalizedAt: string | null;
  _count: { records: number };
  records: {
    netPayableSalary: string | number;
    overtimeAmount: string | number;
    paymentStatus: string;
  }[];
}

interface PayrollAdjustmentItem {
  id: string;
  adjustmentType: string;
  label: string;
  amount: string | number;
  reason: string;
  createdAt: string;
  createdBy: { email: string };
}

interface PayrollRecordItem {
  id: string;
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
  approvedOvertimeMinutes: number;
  approvedOvertimeHours: string | number;
  overtimeHourlyRate: string | number;
  overtimeAmount: string | number;
  additionalAllowances: string | number;
  deductionsAmount: string | number;
  manualAdjustmentAmount: string | number;
  netPayableSalary: string | number;
  paymentStatus: string;
  paidAmount: string | number;
  payslipNumber: string | null;
  employee: {
    id: string;
    employeeCode: string;
    firstName: string;
    lastName: string;
    department: { name: string } | null;
    designation: { title: string } | null;
  };
  adjustments: PayrollAdjustmentItem[];
}

interface PeriodDetailResponse {
  period: {
    id: string;
    year: number;
    month: number;
    totalCalendarDays: number;
    status: string;
    finalizedAt: string | null;
    reopenReason?: string | null;
    reopenedAt?: string | null;
    reopenedBy?: { email: string } | null;
    records: PayrollRecordItem[];
  };
  warnings: {
    pendingCorrections: number;
    pendingOvertimes: number;
    pendingLeaves: number;
    missingSalaryCount: number;
    missingAttendanceTotal: number;
  };
}

export default function PayrollPage() {
  const { user } = useSession();
  const now = new Date();
  const [year, setYear] = useState(now.getUTCFullYear());
  const [month, setMonth] = useState(now.getUTCMonth() + 1);

  const [periods, setPeriods] = useState<PayrollPeriodSummary[]>([]);
  const [selectedDetail, setSelectedDetail] = useState<PeriodDetailResponse | null>(null);
  const [inspectRecord, setInspectRecord] = useState<PayrollRecordItem | null>(null);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [finalizeOpen, setFinalizeOpen] = useState(false);
  const [reopenOpen, setReopenOpen] = useState(false);
  const [reopenReason, setReopenReason] = useState("");
  const [reopening, setReopening] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [adjType, setAdjType] = useState("BONUS");
  const [adjLabel, setAdjLabel] = useState("");
  const [adjAmount, setAdjAmount] = useState("");
  const [adjReason, setAdjReason] = useState("");

  const canManage = user?.permissions.includes("payroll.manage");
  const canReopen = user?.permissions.includes("payroll.reopen");

  const loadPeriods = async (selectId?: string) => {
    setLoading(true);
    setError(null);
    try {
      const list = await apiFetch<PayrollPeriodSummary[]>("/api/payroll/periods");
      setPeriods(list);
      const targetId = selectId ?? selectedDetail?.period.id ?? list[0]?.id;
      if (targetId) {
        const detail = await apiFetch<PeriodDetailResponse>(`/api/payroll/periods/${targetId}`);
        setSelectedDetail(detail);
        if (inspectRecord) {
          const refreshed = detail.period.records.find((r) => r.id === inspectRecord.id) ?? null;
          setInspectRecord(refreshed);
        }
      } else {
        setSelectedDetail(null);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load payroll");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadPeriods();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    setGenerating(true);
    try {
      const res = await apiFetch<{
        period: { id: string };
        skippedWithoutSalary: { employeeCode: string; fullName: string }[];
      }>("/api/payroll/periods", {
        method: "POST",
        body: JSON.stringify({ year: Number(year), month: Number(month) }),
      });
      const skipMsg =
        res.skippedWithoutSalary.length > 0
          ? ` (${res.skippedWithoutSalary.length} employee(s) skipped — configure their salary structure first.)`
          : "";
      setSuccess(`Payroll calculated for ${monthName(year, month)}.${skipMsg}`);
      await loadPeriods(res.period.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Payroll generation failed");
    } finally {
      setGenerating(false);
    }
  };

  const handlePeriodAction = async (action: "REVIEWED" | "FINALIZED") => {
    if (!selectedDetail) return;
    setError(null);
    setSuccess(null);
    try {
      await apiFetch(`/api/payroll/periods/${selectedDetail.period.id}`, {
        method: "PATCH",
        body: JSON.stringify({ action }),
      });
      setFinalizeOpen(false);
      setSuccess(
        action === "FINALIZED"
          ? "Payroll finalized, locked, and salary slips published to employees."
          : "Payroll marked as reviewed."
      );
      await loadPeriods(selectedDetail.period.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Action failed");
    }
  };

  const handleAddAdjustment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inspectRecord) return;
    setError(null);
    setSuccess(null);
    try {
      await apiFetch("/api/payroll/adjustments", {
        method: "POST",
        body: JSON.stringify({
          payrollRecordId: inspectRecord.id,
          adjustmentType: adjType,
          label: adjLabel,
          amount: Number(adjAmount),
          reason: adjReason,
        }),
      });
      setAdjLabel("");
      setAdjAmount("");
      setAdjReason("");
      setSuccess("Adjustment recorded and net payable salary updated.");
      await loadPeriods(selectedDetail?.period.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to add adjustment");
    }
  };

  const handlePaymentUpdate = async (recordId: string, paymentStatus: string) => {
    setError(null);
    try {
      await apiFetch(`/api/payroll/records/${recordId}`, {
        method: "PATCH",
        body: JSON.stringify({ paymentStatus }),
      });
      await loadPeriods(selectedDetail?.period.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update payment status");
    }
  };

  const handleReopenPayroll = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedDetail) return;
    setError(null);
    setSuccess(null);
    setReopening(true);
    try {
      await apiFetch(`/api/payroll/periods/${selectedDetail.period.id}/reopen`, {
        method: "POST",
        body: JSON.stringify({ reason: reopenReason }),
      });
      setReopenOpen(false);
      setReopenReason("");
      setSuccess("Payroll period reopened and unlocked for recalculation/adjustments.");
      await loadPeriods(selectedDetail.period.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to reopen payroll");
    } finally {
      setReopening(false);
    }
  };

  const activePeriod = selectedDetail?.period;
  const isLocked = activePeriod?.status === "FINALIZED";
  const totalNet = (activePeriod?.records ?? []).reduce(
    (sum, r) => sum + Number(r.netPayableSalary),
    0
  );
  const totalOt = (activePeriod?.records ?? []).reduce(
    (sum, r) => sum + Number(r.overtimeAmount),
    0
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Payroll & Monthly Salary Engine</h1>
          <p className="text-xs text-slate-500">
            Automated attendance-driven salary calculation, overtime pay, adjustments & payslips
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            href="/payroll/salary-structures"
            className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            Salary Structures
          </Link>
          {user?.employeeId && (
            <Link
              href="/payroll/my-payslips"
              className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              My Payslips
            </Link>
          )}
        </div>
      </div>

      <ErrorBanner message={error} />
      <SuccessBanner message={success} />

      {canManage && (
        <Card className="p-4">
          <form onSubmit={handleGenerate} className="flex flex-wrap items-end gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700">Month</label>
              <select
                value={month}
                onChange={(e) => setMonth(Number(e.target.value))}
                className="mt-1 rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                {Array.from({ length: 12 }, (_, idx) => idx + 1).map((m) => (
                  <option key={m} value={m}>
                    {monthName(year, m).split(" ")[0]}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Year</label>
              <input
                type="number"
                min={2020}
                max={2100}
                value={year}
                onChange={(e) => setYear(Number(e.target.value))}
                className="mt-1 w-28 rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <button
              type="submit"
              disabled={generating}
              className="inline-flex items-center gap-2 rounded-lg bg-teal-700 px-4 py-2 text-sm font-medium text-white hover:bg-teal-800 disabled:opacity-60"
            >
              <RefreshCw className={`h-4 w-4 ${generating ? "animate-spin" : ""}`} />
              {generating ? "Calculating..." : "Generate / Recalculate Payroll"}
            </button>
          </form>
        </Card>
      )}

      {periods.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {periods.map((p) => {
            const active = activePeriod?.id === p.id;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => loadPeriods(p.id)}
                className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-xs font-medium ${
                  active
                    ? "border-slate-900 bg-slate-900 text-white"
                    : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                }`}
              >
                <span>{monthName(p.year, p.month)}</span>
                <Badge variant={statusVariant(p.status)}>{p.status}</Badge>
              </button>
            );
          })}
        </div>
      )}

      {loading ? (
        <LoadingState label="Loading payroll data..." />
      ) : !activePeriod ? (
        <EmptyState
          title="No payroll runs generated yet"
          description="Select a month and year above to automatically calculate employee salaries from attendance, leaves, and approved overtime."
        />
      ) : (
        <>
          {selectedDetail &&
            (selectedDetail.warnings.pendingCorrections > 0 ||
              selectedDetail.warnings.pendingOvertimes > 0 ||
              selectedDetail.warnings.pendingLeaves > 0 ||
              selectedDetail.warnings.missingSalaryCount > 0 ||
              selectedDetail.warnings.missingAttendanceTotal > 0) && (
              <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                <div>
                  <p className="font-semibold">Pre-Finalization Checks:</p>
                  <p className="mt-0.5">
                    Pending Corrections: {selectedDetail.warnings.pendingCorrections} · Pending
                    Overtime: {selectedDetail.warnings.pendingOvertimes} · Pending Leaves:{" "}
                    {selectedDetail.warnings.pendingLeaves} · Active Employees Missing Salary
                    Structure: {selectedDetail.warnings.missingSalaryCount} · Unmarked Working Days
                    (Absent): {selectedDetail.warnings.missingAttendanceTotal}
                  </p>
                </div>
              </div>
            )}

          {activePeriod.reopenReason && (
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700">
              <span className="font-semibold">Reopen Audit Note:</span> {activePeriod.reopenReason}
              {activePeriod.reopenedBy ? ` (by ${activePeriod.reopenedBy.email})` : ""}
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard
              label="Payroll Period"
              value={monthName(activePeriod.year, activePeriod.month)}
              helper={`${activePeriod.totalCalendarDays} calendar days · ${activePeriod.status}`}
            />
            <StatCard label="Employees Processed" value={activePeriod.records.length} />
            <StatCard
              label="Approved Overtime Pay"
              value={formatINR(totalOt)}
              tone="teal"
            />
            <StatCard label="Total Net Payable" value={formatINR(totalNet)} />
          </div>

          <Card className="overflow-hidden">
            <CardHeader
              title={`Salary Sheet — ${monthName(activePeriod.year, activePeriod.month)}`}
              subtitle={
                isLocked
                  ? "Finalized and locked. Salary calculations cannot be modified."
                  : "Review calculated breakdowns, apply authorized adjustments, and finalize."
              }
              action={
                <div className="flex flex-wrap gap-2">
                  <a
                    href={`/api/reports/export?type=payroll&year=${activePeriod.year}&month=${activePeriod.month}&format=csv`}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Download CSV
                  </a>
                  {canManage && !isLocked && (
                    <>
                      {activePeriod.status === "CALCULATED" && (
                        <button
                          type="button"
                          onClick={() => handlePeriodAction("REVIEWED")}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Mark Reviewed
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setFinalizeOpen(true)}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-teal-800"
                      >
                        <Lock className="h-3.5 w-3.5" />
                        Approve & Finalize
                      </button>
                    </>
                  )}
                  {isLocked && canReopen && (
                    <button
                      type="button"
                      onClick={() => setReopenOpen(true)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3.5 py-1.5 text-xs font-medium text-amber-900 hover:bg-amber-100"
                    >
                      <Unlock className="h-3.5 w-3.5" />
                      Reopen Payroll
                    </button>
                  )}
                </div>
              }
            />
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 uppercase text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Employee</th>
                    <th className="px-3 py-3 text-right">Fixed Salary</th>
                    <th className="px-3 py-3 text-right">Payable / Cal</th>
                    <th className="px-3 py-3 text-right">Daily Rate</th>
                    <th className="px-3 py-3 text-right">Att. Salary</th>
                    <th className="px-3 py-3 text-right">OT (Hrs / ₹)</th>
                    <th className="px-3 py-3 text-right">Allow / Ded</th>
                    <th className="px-3 py-3 text-right">Net Payable</th>
                    <th className="px-3 py-3">Payment</th>
                    <th className="px-4 py-3 text-right">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {activePeriod.records.map((rec) => (
                    <tr key={rec.id} className="hover:bg-slate-50">
                      <td className="px-4 py-3">
                        <p className="font-medium text-slate-900">
                          {rec.employee.firstName} {rec.employee.lastName}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {rec.employee.employeeCode} · {rec.employee.department?.name ?? "—"}
                        </p>
                      </td>
                      <td className="px-3 py-3 text-right font-medium">
                        {formatINR(rec.monthlyFixedSalary)}
                      </td>
                      <td className="px-3 py-3 text-right">
                        <span className="font-semibold text-slate-900">
                          {Number(rec.payableDays)}
                        </span>{" "}
                        / {rec.totalWorkingDays || rec.totalCalendarDays}w ({rec.totalCalendarDays}c)
                        <p className="text-[10px] text-slate-400">
                          P:{Number(rec.presentDays)} PL:{Number(rec.paidLeaveDays)} LOP:
                          {Number(rec.unpaidLeaveDays)} A:{Number(rec.absentDays)}
                        </p>
                      </td>
                      <td className="px-3 py-3 text-right text-slate-600">
                        {formatINR(rec.dailySalary)}
                      </td>
                      <td className="px-3 py-3 text-right font-medium">
                        {formatINR(rec.attendanceSalary)}
                      </td>
                      <td className="px-3 py-3 text-right">
                        <span>{Number(rec.approvedOvertimeHours).toFixed(2)}h</span>
                        <p className="text-[10px] text-teal-700">
                          +{formatINR(rec.overtimeAmount)}
                        </p>
                      </td>
                      <td className="px-3 py-3 text-right text-[11px]">
                        <span className="text-emerald-700">
                          +{formatINR(rec.additionalAllowances)}
                        </span>
                        <br />
                        <span className="text-rose-700">-{formatINR(rec.deductionsAmount)}</span>
                      </td>
                      <td className="px-3 py-3 text-right text-sm font-bold text-slate-900">
                        {formatINR(rec.netPayableSalary)}
                      </td>
                      <td className="px-3 py-3">
                        {canManage ? (
                          <select
                            value={rec.paymentStatus}
                            onChange={(e) => handlePaymentUpdate(rec.id, e.target.value)}
                            className="rounded border border-slate-200 bg-white px-2 py-1 text-[11px]"
                          >
                            <option value="PENDING">PENDING</option>
                            <option value="PARTIALLY_PAID">PARTIALLY_PAID</option>
                            <option value="PAID">PAID</option>
                          </select>
                        ) : (
                          <Badge variant={statusVariant(rec.paymentStatus)}>
                            {rec.paymentStatus}
                          </Badge>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setInspectRecord(rec)}
                            className="font-medium text-teal-700 hover:underline"
                          >
                            {isLocked ? "Breakdown" : "Breakdown / Adjust"}
                          </button>
                          <a
                            href={`/api/payroll/records/${rec.id}/pdf`}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 rounded border border-slate-200 px-2 py-0.5 text-[11px] text-slate-700 hover:bg-slate-50"
                            title="Download PDF Payslip"
                          >
                            <FileText className="h-3 w-3" />
                            PDF
                          </a>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </>
      )}

      {/* Detailed Breakdown & Adjustment Modal */}
      {inspectRecord && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="flex items-start justify-between border-b border-slate-100 pb-4">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Monthly Salary Breakdown — {inspectRecord.employee.firstName}{" "}
                  {inspectRecord.employee.lastName}
                </h3>
                <p className="text-xs text-slate-500">
                  {inspectRecord.employee.employeeCode} ·{" "}
                  {activePeriod ? monthName(activePeriod.year, activePeriod.month) : ""}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setInspectRecord(null)}
                className="rounded-lg border border-slate-200 px-3 py-1 text-xs font-medium text-slate-600"
              >
                Close
              </button>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-3 text-xs sm:grid-cols-3">
              <div className="rounded-lg bg-slate-50 p-3">
                <p className="text-slate-500">Monthly Fixed Salary</p>
                <p className="mt-1 font-semibold text-slate-900">
                  {formatINR(inspectRecord.monthlyFixedSalary)}
                </p>
              </div>
              <div className="rounded-lg bg-slate-50 p-3">
                <p className="text-slate-500">Daily Salary</p>
                <p className="mt-1 font-semibold text-slate-900">
                  {formatINR(inspectRecord.dailySalary)}
                </p>
              </div>
              <div className="rounded-lg bg-slate-50 p-3">
                <p className="text-slate-500">Attendance Breakdown</p>
                <p className="mt-1 font-semibold text-slate-900">
                  Payable {Number(inspectRecord.payableDays)} /{" "}
                  {inspectRecord.totalWorkingDays || inspectRecord.totalCalendarDays} working days (
                  {inspectRecord.totalCalendarDays} cal)
                </p>
                <p className="text-[11px] text-slate-500">
                  P:{Number(inspectRecord.presentDays)} · PL:{Number(inspectRecord.paidLeaveDays)} ·
                  UL:{Number(inspectRecord.unpaidLeaveDays)} · A:{Number(inspectRecord.absentDays)}{" "}
                  · H:{Number(inspectRecord.holidayDays)} · WO:
                  {Number(inspectRecord.weeklyOffDays)}
                </p>
              </div>
              <div className="rounded-lg bg-slate-50 p-3">
                <p className="text-slate-500">Attendance-Based Salary</p>
                <p className="mt-1 font-semibold text-slate-900">
                  {formatINR(inspectRecord.attendanceSalary)}
                </p>
              </div>
              <div className="rounded-lg bg-slate-50 p-3">
                <p className="text-slate-500">
                  Approved OT ({Number(inspectRecord.approvedOvertimeHours).toFixed(2)}h @{" "}
                  {formatINR(inspectRecord.overtimeHourlyRate)}/hr)
                </p>
                <p className="mt-1 font-semibold text-teal-700">
                  +{formatINR(inspectRecord.overtimeAmount)}
                </p>
              </div>
              <div className="rounded-lg bg-slate-50 p-3">
                <p className="text-slate-500">Attendance & Other Deductions</p>
                <p className="mt-1 font-semibold text-rose-700">
                  -{formatINR(inspectRecord.deductionsAmount)}
                </p>
                <p className="text-[11px] text-slate-500">
                  Late ({inspectRecord.lateArrivalsCount}×): -
                  {formatINR(inspectRecord.lateDeductionAmount)} · Early (
                  {inspectRecord.earlyDeparturesCount}×): -
                  {formatINR(inspectRecord.earlyDepartureDeductionAmount)}
                </p>
              </div>
              <div className="rounded-lg bg-teal-50 p-3 sm:col-span-2">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-teal-800">Final Net Payable</p>
                    <p className="mt-1 text-base font-bold text-teal-900">
                      {formatINR(inspectRecord.netPayableSalary)}
                    </p>
                  </div>
                  <a
                    href={`/api/payroll/records/${inspectRecord.id}/pdf`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-lg border border-teal-300 bg-white px-3 py-1.5 text-xs font-medium text-teal-900 hover:bg-teal-100"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Download PDF Slip
                  </a>
                </div>
              </div>
            </div>

            {inspectRecord.adjustments.length > 0 && (
              <div className="mt-5">
                <h4 className="text-xs font-semibold uppercase text-slate-500">
                  Authorized Adjustments History
                </h4>
                <div className="mt-2 divide-y divide-slate-100 rounded-lg border border-slate-200 px-3">
                  {inspectRecord.adjustments.map((a) => (
                    <div key={a.id} className="flex items-center justify-between py-2 text-xs">
                      <div>
                        <p className="font-medium text-slate-900">
                          {a.label} ({a.adjustmentType})
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {a.reason} — by {a.createdBy.email}
                        </p>
                      </div>
                      <span className="font-semibold text-slate-900">{formatINR(a.amount)}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {canManage && !isLocked && (
              <form
                onSubmit={handleAddAdjustment}
                className="mt-5 space-y-3 rounded-lg border border-slate-200 p-4"
              >
                <h4 className="text-xs font-semibold uppercase text-slate-600">
                  Add Manual Adjustment (Audited)
                </h4>
                <div className="grid gap-3 sm:grid-cols-3">
                  <select
                    value={adjType}
                    onChange={(e) => setAdjType(e.target.value)}
                    className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                  >
                    <option value="BONUS">Bonus (+)</option>
                    <option value="ALLOWANCE">Allowance (+)</option>
                    <option value="MANUAL_ADDITION">Manual Addition (+)</option>
                    <option value="DEDUCTION">Deduction (-)</option>
                    <option value="MANUAL_DEDUCTION">Manual Deduction (-)</option>
                  </select>
                  <input
                    required
                    placeholder="Label (e.g. Performance Bonus)"
                    value={adjLabel}
                    onChange={(e) => setAdjLabel(e.target.value)}
                    className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                  />
                  <input
                    required
                    type="number"
                    min={1}
                    step="0.01"
                    placeholder="Amount (INR)"
                    value={adjAmount}
                    onChange={(e) => setAdjAmount(e.target.value)}
                    className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                  />
                </div>
                <input
                  required
                  minLength={3}
                  placeholder="Mandatory reason for audit log..."
                  value={adjReason}
                  onChange={(e) => setAdjReason(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                />
                <div className="flex justify-end">
                  <button
                    type="submit"
                    className="rounded-lg bg-slate-900 px-3.5 py-1.5 text-xs font-medium text-white"
                  >
                    Apply Adjustment
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      <ConfirmDialog
        open={finalizeOpen}
        title="Approve & Finalize Monthly Payroll"
        description="Finalizing locks all salary calculations and attendance records for this month against changes, generates official payslip numbers, and publishes salary slips to employees."
        confirmLabel="Finalize & Publish"
        onCancel={() => setFinalizeOpen(false)}
        onConfirm={() => handlePeriodAction("FINALIZED")}
      />

      {reopenOpen && activePeriod && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <form
            onSubmit={handleReopenPayroll}
            className="w-full max-w-md space-y-4 rounded-xl border border-slate-200 bg-white p-6 shadow-xl"
          >
            <div>
              <h3 className="text-base font-bold text-slate-900">
                Reopen Finalized Payroll — {monthName(activePeriod.year, activePeriod.month)}
              </h3>
              <p className="mt-1 text-xs text-slate-500">
                Super Admin override: unlocking payroll re-enables attendance edits, recalculation,
                and manual adjustments. An audit log entry will be created.
              </p>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">
                Mandatory Audit Reason *
              </label>
              <textarea
                required
                minLength={5}
                rows={3}
                value={reopenReason}
                onChange={(e) => setReopenReason(e.target.value)}
                placeholder="Explain why finalized payroll needs to be reopened..."
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setReopenOpen(false)}
                className="rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-medium text-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={reopening}
                className="rounded-lg bg-amber-600 px-4 py-2 text-xs font-medium text-white hover:bg-amber-700 disabled:opacity-60"
              >
                {reopening ? "Reopening..." : "Confirm Reopen"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
