"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useSession } from "@/components/layout/AppShell";
import { apiFetch, formatDateShort } from "@/lib/client-api";
import { Badge, statusVariant } from "@/components/ui/Badge";
import { Card, CardHeader } from "@/components/ui/Card";
import { EmptyState, ErrorBanner, LoadingState, SuccessBanner } from "@/components/ui/StateViews";

interface OvertimeRow {
  id: string;
  workDate: string;
  extraMinutes: number;
  approvedMinutes: number;
  sourceType: string;
  compensationMode: string;
  isOffDayWork: boolean;
  offDayType: string | null;
  compOffDaysGranted: string | number;
  compOffHoursGranted: string | number;
  reason: string;
  status: string;
  employee: { id: string; employeeCode: string; firstName: string; lastName: string };
}

interface ScheduleRow {
  id: string;
  label: string;
  weekdaysJson: number[];
  minutesPerDay: number;
  startDate: string;
  endDate: string;
  isActive: boolean;
  employee: { employeeCode: string; firstName: string; lastName: string };
}

interface EmployeeOption {
  id: string;
  employeeCode: string;
  firstName: string;
  lastName: string;
}

const WEEKDAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export default function OvertimePage() {
  const { user } = useSession();
  const [myItems, setMyItems] = useState<OvertimeRow[]>([]);
  const [teamItems, setTeamItems] = useState<OvertimeRow[]>([]);
  const [schedules, setSchedules] = useState<ScheduleRow[]>([]);
  const [employees, setEmployees] = useState<EmployeeOption[]>([]);
  const [loading, setLoading] = useState(true);

  const [workDate, setWorkDate] = useState(new Date().toISOString().slice(0, 10));
  const [extraMinutes, setExtraMinutes] = useState(60);
  const [compensationMode, setCompensationMode] = useState("PAYROLL_OT");
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // HR Manual Allocation
  const [allocMode, setAllocMode] = useState<"SINGLE_DATE" | "MULTIPLE_DATES" | "DATE_RANGE">(
    "SINGLE_DATE"
  );
  const [allocEmpId, setAllocEmpId] = useState("");
  const [allocDate, setAllocDate] = useState(new Date().toISOString().slice(0, 10));
  const [allocMultiDates, setAllocMultiDates] = useState("");
  const [allocStart, setAllocStart] = useState(new Date().toISOString().slice(0, 10));
  const [allocEnd, setAllocEnd] = useState(new Date().toISOString().slice(0, 10));
  const [allocMinutes, setAllocMinutes] = useState(120);
  const [allocAutoApprove, setAllocAutoApprove] = useState(true);
  const [allocReason, setAllocReason] = useState("");

  // HR Recurring Schedule
  const [recEmpId, setRecEmpId] = useState("");
  const [recLabel, setRecLabel] = useState("");
  const [recWeekdays, setRecWeekdays] = useState<number[]>([6]);
  const [recMinutes, setRecMinutes] = useState(120);
  const [recStart, setRecStart] = useState(new Date().toISOString().slice(0, 10));
  const [recEnd, setRecEnd] = useState(new Date().toISOString().slice(0, 10));
  const [recAutoApprove, setRecAutoApprove] = useState(false);
  const [recReason, setRecReason] = useState("");

  // Review modal state (supports PAYROLL_OT 2x vs COMP_OFF FULL_DAY / HOURS)
  const [reviewingOt, setReviewingOt] = useState<OvertimeRow | null>(null);
  const [revCompMode, setRevCompMode] = useState<"PAYROLL_OT" | "COMP_OFF">("PAYROLL_OT");
  const [revCompUnit, setRevCompUnit] = useState<"FULL_DAY" | "HOURS">("HOURS");
  const [revApprovedMins, setRevApprovedMins] = useState(60);
  const [revComment, setRevComment] = useState("");

  const canApprove = user?.permissions.some((p) =>
    ["overtime.approve.team", "overtime.approve.all"].includes(p)
  );
  const isHrAdmin = user?.permissions.includes("overtime.approve.all");

  const loadAll = async () => {
    setLoading(true);
    try {
      const mine = await apiFetch<OvertimeRow[]>("/api/attendance/overtime?scope=self");
      setMyItems(mine);
      if (canApprove) {
        const team = await apiFetch<OvertimeRow[]>("/api/attendance/overtime?scope=team");
        setTeamItems(team);
      }
      if (isHrAdmin) {
        const [scheds, emps] = await Promise.all([
          apiFetch<ScheduleRow[]>("/api/attendance/overtime/schedules").catch(() => []),
          apiFetch<EmployeeOption[]>("/api/employees").catch(() => []),
        ]);
        setSchedules(scheds);
        setEmployees(emps);
        if (!allocEmpId && emps.length > 0) setAllocEmpId(emps[0].id);
        if (!recEmpId && emps.length > 0) setRecEmpId(emps[0].id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load overtime records");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (user) loadAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    try {
      await apiFetch("/api/attendance/overtime", {
        method: "POST",
        body: JSON.stringify({
          workDate,
          extraMinutes: Number(extraMinutes),
          compensationMode,
          reason,
        }),
      });
      setReason("");
      setSuccess("Overtime claim submitted for review.");
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to submit overtime");
    }
  };

  const handleAllocateManual = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    try {
      const dates = allocMultiDates
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      await apiFetch("/api/attendance/overtime/allocate", {
        method: "POST",
        body: JSON.stringify({
          employeeId: allocEmpId,
          mode: allocMode,
          workDate: allocMode === "SINGLE_DATE" ? allocDate : undefined,
          dates: allocMode === "MULTIPLE_DATES" ? dates : undefined,
          startDate: allocMode === "DATE_RANGE" ? allocStart : undefined,
          endDate: allocMode === "DATE_RANGE" ? allocEnd : undefined,
          extraMinutes: Number(allocMinutes),
          autoApprove: allocAutoApprove,
          reason: allocReason,
        }),
      });
      setAllocReason("");
      setSuccess("Manual overtime allocated.");
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to allocate overtime");
    }
  };

  const handleCreateSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    try {
      const res = await apiFetch<{ generatedCount: number }>("/api/attendance/overtime/schedules", {
        method: "POST",
        body: JSON.stringify({
          employeeId: recEmpId,
          label: recLabel,
          weekdays: recWeekdays,
          minutesPerDay: Number(recMinutes),
          startDate: recStart,
          endDate: recEnd,
          autoApprove: recAutoApprove,
          reason: recReason,
        }),
      });
      setRecLabel("");
      setRecReason("");
      setSuccess(`Recurring overtime schedule created (${res.generatedCount} occurrences generated).`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create schedule");
    }
  };

  const openReviewModal = (ot: OvertimeRow) => {
    setReviewingOt(ot);
    setRevCompMode(ot.compensationMode === "COMP_OFF" ? "COMP_OFF" : "PAYROLL_OT");
    setRevCompUnit("HOURS");
    setRevApprovedMins(ot.extraMinutes);
    setRevComment("");
  };

  const handleReviewSubmit = async (decision: "APPROVED" | "REJECTED") => {
    if (!reviewingOt) return;
    setError(null);
    setSuccess(null);
    try {
      await apiFetch(`/api/attendance/overtime/${reviewingOt.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          decision,
          approvedMinutes: Number(revApprovedMins),
          compensationMode: revCompMode,
          compOffGrantUnit: revCompMode === "COMP_OFF" ? revCompUnit : undefined,
          comment: revComment || undefined,
        }),
      });
      setReviewingOt(null);
      setSuccess(`Overtime ${decision.toLowerCase()}.`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to review overtime");
    }
  };

  const toggleRecWeekday = (wd: number) => {
    setRecWeekdays((prev) =>
      prev.includes(wd) ? prev.filter((x) => x !== wd) : [...prev, wd]
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Overtime & Off-Day Work Management</h1>
          <p className="text-xs text-slate-500">
            Auto-detected fixed-shift OT, HR manual/recurring allocations, and 2× OT vs Comp-Off approvals
          </p>
        </div>
        <Link href="/attendance" className="text-xs font-medium text-teal-700 hover:underline">
          Back to Attendance
        </Link>
      </div>

      <ErrorBanner message={error} />
      <SuccessBanner message={success} />

      {isHrAdmin && (
        <div className="grid gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader title="A. Manual Overtime Allocation (HR)" />
            <form onSubmit={handleAllocateManual} className="space-y-3 p-5 text-sm">
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-slate-700">Employee</label>
                  <select
                    required
                    value={allocEmpId}
                    onChange={(e) => setAllocEmpId(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                  >
                    {employees.map((e) => (
                      <option key={e.id} value={e.id}>
                        {e.firstName} {e.lastName} ({e.employeeCode})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">Allocation Mode</label>
                  <select
                    value={allocMode}
                    onChange={(e) =>
                      setAllocMode(
                        e.target.value as "SINGLE_DATE" | "MULTIPLE_DATES" | "DATE_RANGE"
                      )
                    }
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                  >
                    <option value="SINGLE_DATE">Specific Single Date</option>
                    <option value="MULTIPLE_DATES">Multiple Selected Dates</option>
                    <option value="DATE_RANGE">Defined Date Range</option>
                  </select>
                </div>
              </div>

              {allocMode === "SINGLE_DATE" && (
                <div>
                  <label className="block text-xs font-medium text-slate-700">Date</label>
                  <input
                    type="date"
                    required
                    value={allocDate}
                    onChange={(e) => setAllocDate(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                  />
                </div>
              )}

              {allocMode === "MULTIPLE_DATES" && (
                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    Dates (comma-separated YYYY-MM-DD)
                  </label>
                  <input
                    required
                    placeholder="2026-12-05, 2026-12-12"
                    value={allocMultiDates}
                    onChange={(e) => setAllocMultiDates(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                  />
                </div>
              )}

              {allocMode === "DATE_RANGE" && (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700">Start Date</label>
                    <input
                      type="date"
                      required
                      value={allocStart}
                      onChange={(e) => setAllocStart(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700">End Date</label>
                    <input
                      type="date"
                      required
                      value={allocEnd}
                      onChange={(e) => setAllocEnd(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                    />
                  </div>
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700">Minutes / Day</label>
                  <input
                    type="number"
                    min={15}
                    max={720}
                    required
                    value={allocMinutes}
                    onChange={(e) => setAllocMinutes(Number(e.target.value))}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                  />
                </div>
                <div className="flex items-end pb-1.5">
                  <label className="flex items-center gap-2 text-xs text-slate-700">
                    <input
                      type="checkbox"
                      checked={allocAutoApprove}
                      onChange={(e) => setAllocAutoApprove(e.target.checked)}
                    />
                    Auto-approve immediately
                  </label>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700">Reason *</label>
                <input
                  required
                  minLength={5}
                  value={allocReason}
                  onChange={(e) => setAllocReason(e.target.value)}
                  placeholder="Scheduled release window / client go-live..."
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                />
              </div>
              <div className="flex justify-end">
                <button
                  type="submit"
                  className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white"
                >
                  Allocate Overtime
                </button>
              </div>
            </form>
          </Card>

          <Card>
            <CardHeader title="B. Recurring Overtime Schedule (HR)" />
            <form onSubmit={handleCreateSchedule} className="space-y-3 p-5 text-sm">
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-slate-700">Employee</label>
                  <select
                    required
                    value={recEmpId}
                    onChange={(e) => setRecEmpId(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                  >
                    {employees.map((e) => (
                      <option key={e.id} value={e.id}>
                        {e.firstName} {e.lastName} ({e.employeeCode})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">Schedule Label *</label>
                  <input
                    required
                    placeholder="Saturday Support"
                    value={recLabel}
                    onChange={(e) => setRecLabel(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700">Recurring Days</label>
                <div className="mt-1 flex flex-wrap gap-1.5">
                  {WEEKDAY_NAMES.map((name, idx) => (
                    <button
                      key={name}
                      type="button"
                      onClick={() => toggleRecWeekday(idx)}
                      className={`rounded border px-2.5 py-1 text-xs font-medium ${
                        recWeekdays.includes(idx)
                          ? "border-teal-700 bg-teal-700 text-white"
                          : "border-slate-300 bg-white text-slate-700"
                      }`}
                    >
                      {name}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700">Start Date</label>
                  <input
                    type="date"
                    required
                    value={recStart}
                    onChange={(e) => setRecStart(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">End Date</label>
                  <input
                    type="date"
                    required
                    value={recEnd}
                    onChange={(e) => setRecEnd(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">Mins / Day</label>
                  <input
                    type="number"
                    min={15}
                    max={720}
                    required
                    value={recMinutes}
                    onChange={(e) => setRecMinutes(Number(e.target.value))}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between gap-2">
                <input
                  required
                  minLength={5}
                  value={recReason}
                  onChange={(e) => setRecReason(e.target.value)}
                  placeholder="Reason for recurring overtime..."
                  className="flex-1 rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                />
                <label className="flex items-center gap-1.5 text-xs text-slate-700">
                  <input
                    type="checkbox"
                    checked={recAutoApprove}
                    onChange={(e) => setRecAutoApprove(e.target.checked)}
                  />
                  Auto-approve
                </label>
              </div>
              <div className="flex justify-end">
                <button
                  type="submit"
                  className="rounded-lg bg-teal-700 px-4 py-2 text-xs font-medium text-white"
                >
                  Create Recurring Schedule
                </button>
              </div>
            </form>

            {schedules.filter((s) => s.isActive).length > 0 && (
              <div className="border-t border-slate-100 px-5 py-3">
                <p className="mb-2 text-[11px] font-semibold uppercase text-slate-500">
                  Active Recurring Schedules
                </p>
                <div className="space-y-1.5 text-xs">
                  {schedules
                    .filter((s) => s.isActive)
                    .map((s) => (
                      <div key={s.id} className="flex justify-between text-slate-700">
                        <span>
                          {s.employee.firstName} {s.employee.lastName}: <b>{s.label}</b> (
                          {s.weekdaysJson.map((d) => WEEKDAY_NAMES[d]).join(", ")})
                        </span>
                        <span>{s.minutesPerDay}m</span>
                      </div>
                    ))}
                </div>
              </div>
            )}
          </Card>
        </div>
      )}

      <Card>
        <CardHeader title="Submit Overtime Claim (Employee)" />
        <form onSubmit={handleSubmit} className="grid gap-4 p-5 sm:grid-cols-3">
          <div>
            <label className="block text-xs font-medium text-slate-700">Work Date</label>
            <input
              type="date"
              required
              value={workDate}
              onChange={(e) => setWorkDate(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700">Extra Minutes</label>
            <input
              type="number"
              min={15}
              max={720}
              required
              value={extraMinutes}
              onChange={(e) => setExtraMinutes(Number(e.target.value))}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700">Requested Mode</label>
            <select
              value={compensationMode}
              onChange={(e) => setCompensationMode(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              <option value="PAYROLL_OT">Payroll Overtime (2×)</option>
              <option value="COMP_OFF">Compensatory Leave</option>
            </select>
          </div>
          <div className="sm:col-span-3">
            <label className="block text-xs font-medium text-slate-700">Work Description / Reason</label>
            <input
              required
              minLength={5}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Production deployment / release support..."
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div className="sm:col-span-3 flex justify-end">
            <button
              type="submit"
              className="rounded-lg bg-teal-700 px-4 py-2 text-sm font-medium text-white hover:bg-teal-800"
            >
              Submit Overtime
            </button>
          </div>
        </form>
      </Card>

      {canApprove && teamItems.length > 0 && (
        <Card className="overflow-hidden">
          <CardHeader title="Team Overtime & Off-Day Approvals" />
          <div className="divide-y divide-slate-100 px-5">
            {teamItems.map((ot) => (
              <div key={ot.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium text-slate-900">
                      {ot.employee.firstName} {ot.employee.lastName} · {formatDateShort(ot.workDate)} ·{" "}
                      {ot.extraMinutes} mins
                    </span>
                    <Badge variant="info">{ot.sourceType.replace("_", " ")}</Badge>
                    {ot.isOffDayWork && (
                      <Badge variant="warning">{ot.offDayType ?? "OFF DAY"}</Badge>
                    )}
                  </div>
                  <p className="mt-0.5 text-xs text-slate-500">
                    {ot.reason} · Mode:{" "}
                    {ot.compensationMode === "COMP_OFF"
                      ? `Compensatory Leave (${ot.compOffDaysGranted}d / ${ot.compOffHoursGranted}h)`
                      : "2× Overtime Pay"}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant={statusVariant(ot.status)}>{ot.status}</Badge>
                  {ot.status === "PENDING" && ot.employee.id !== user?.employeeId && (
                    <button
                      type="button"
                      onClick={() => openReviewModal(ot)}
                      className="rounded bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800"
                    >
                      Review
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      {loading ? (
        <LoadingState />
      ) : myItems.length === 0 ? (
        <EmptyState title="No overtime records" description="Auto-detected, allocated, and submitted overtime entries appear here." />
      ) : (
        <Card className="overflow-hidden">
          <CardHeader title="My Overtime & Off-Day Work History" />
          <div className="divide-y divide-slate-100 px-5">
            {myItems.map((ot) => (
              <div key={ot.id} className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-medium text-slate-900">
                      {formatDateShort(ot.workDate)} — {ot.extraMinutes} mins
                    </span>
                    <Badge variant="neutral">{ot.sourceType.replace("_", " ")}</Badge>
                    {ot.isOffDayWork && <Badge variant="warning">{ot.offDayType}</Badge>}
                  </div>
                  <p className="text-xs text-slate-500">
                    {ot.reason} ·{" "}
                    {ot.compensationMode === "COMP_OFF"
                      ? `Comp-Off: ${ot.compOffDaysGranted}d (${ot.compOffHoursGranted}h)`
                      : `Payroll OT: ${ot.approvedMinutes} mins approved`}
                  </p>
                </div>
                <Badge variant={statusVariant(ot.status)}>{ot.status}</Badge>
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* Overtime / Off-Day Review Modal */}
      {reviewingOt && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-xl">
            <h3 className="text-base font-bold text-slate-900">
              Review {reviewingOt.isOffDayWork ? "Off-Day / Holiday Work" : "Overtime"}
            </h3>
            <p className="mt-1 text-xs text-slate-500">
              {reviewingOt.employee.firstName} {reviewingOt.employee.lastName} ·{" "}
              {formatDateShort(reviewingOt.workDate)} ({reviewingOt.extraMinutes} mins)
            </p>

            <div className="mt-4 space-y-3 text-sm">
              <div>
                <label className="block text-xs font-medium text-slate-700">
                  Compensation Method (Mutually Exclusive)
                </label>
                <select
                  value={revCompMode}
                  onChange={(e) => setRevCompMode(e.target.value as "PAYROLL_OT" | "COMP_OFF")}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                >
                  <option value="PAYROLL_OT">Option 1: Overtime Payment (2× Hourly Rate)</option>
                  <option value="COMP_OFF">Option 2: Compensatory Leave Credit</option>
                </select>
              </div>

              {revCompMode === "COMP_OFF" && (
                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    Compensatory Leave Grant Type
                  </label>
                  <select
                    value={revCompUnit}
                    onChange={(e) => setRevCompUnit(e.target.value as "FULL_DAY" | "HOURS")}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  >
                    <option value="HOURS">Hours-Based (based on worked minutes)</option>
                    <option value="FULL_DAY">Full Day (1.0 day)</option>
                  </select>
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-700">
                  Approved Minutes
                </label>
                <input
                  type="number"
                  min={0}
                  max={720}
                  value={revApprovedMins}
                  onChange={(e) => setRevApprovedMins(Number(e.target.value))}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700">Comment</label>
                <input
                  value={revComment}
                  onChange={(e) => setRevComment(e.target.value)}
                  placeholder="Optional review note..."
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            </div>

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setReviewingOt(null)}
                className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => handleReviewSubmit("REJECTED")}
                className="rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-medium text-white"
              >
                Reject
              </button>
              <button
                type="button"
                onClick={() => handleReviewSubmit("APPROVED")}
                className="rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-medium text-white"
              >
                Approve
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
