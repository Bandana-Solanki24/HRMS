"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Edit3 } from "lucide-react";
import { useSession } from "@/components/layout/AppShell";
import {
  apiFetch,
  formatDateShort,
  formatMinutesAsHours,
  formatTimeIST,
  monthName,
} from "@/lib/client-api";
import { Badge, statusVariant } from "@/components/ui/Badge";
import { Card, CardHeader } from "@/components/ui/Card";
import { EmptyState, ErrorBanner, LoadingState, SuccessBanner } from "@/components/ui/StateViews";

interface TeamAttendanceRow {
  id: string;
  attendanceDate: string;
  status: string;
  checkInAt: string | null;
  checkOutAt: string | null;
  workedMinutes: number;
  lateMinutes: number;
  isWfh: boolean;
  source: string;
  employee: {
    id: string;
    employeeCode: string;
    firstName: string;
    lastName: string;
    department: { name: string } | null;
  };
}

interface MonthlyTeamSummaryRow {
  employee: {
    id: string;
    employeeCode: string;
    fullName: string;
    department: string;
  };
  summary: {
    totalCalendarDays: number;
    presentDays: number;
    paidLeaveDays: number;
    unpaidLeaveDays: number;
    absentDays: number;
    holidayDays: number;
    weeklyOffDays: number;
    lateArrivalsCount: number;
    payableDays: number;
    approvedOvertimeHours: number;
  };
}

interface EmployeeOpt {
  id: string;
  employeeCode: string;
  firstName: string;
  lastName: string;
}

export default function TeamAttendancePage() {
  const { user } = useSession();
  const now = new Date();
  const [tab, setTab] = useState<"daily" | "monthly">("monthly");
  const [rows, setRows] = useState<TeamAttendanceRow[]>([]);
  const [monthlyRows, setMonthlyRows] = useState<MonthlyTeamSummaryRow[]>([]);
  const [employees, setEmployees] = useState<EmployeeOpt[]>([]);
  const [startDate, setStartDate] = useState(new Date().toISOString().slice(0, 10));
  const [endDate, setEndDate] = useState(new Date().toISOString().slice(0, 10));
  const [year, setYear] = useState(now.getUTCFullYear());
  const [month, setMonth] = useState(now.getUTCMonth() + 1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [manualOpen, setManualOpen] = useState(false);
  const [manualForm, setManualForm] = useState({
    employeeId: "",
    attendanceDate: new Date().toISOString().slice(0, 10),
    status: "PRESENT",
    checkInTime: "09:30",
    checkOutTime: "18:30",
    isWfh: false,
    reason: "",
  });

  const tz = user?.company?.timezone ?? "Asia/Kolkata";
  const canManualEdit = user?.permissions.includes("attendance.manage.all");

  const loadTeam = async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({ team: "true", startDate, endDate });
      const [dailyData, monthlyData] = await Promise.all([
        apiFetch<TeamAttendanceRow[]>(`/api/attendance?${qs.toString()}`),
        apiFetch<MonthlyTeamSummaryRow[]>(
          `/api/attendance/summary?scope=team&year=${year}&month=${month}`
        ),
      ]);
      setRows(dailyData);
      setMonthlyRows(monthlyData);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Access denied or failed to load");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadTeam();
    if (canManualEdit) {
      apiFetch<EmployeeOpt[]>("/api/employees")
        .then((emps) => {
          setEmployees(emps);
          if (!manualForm.employeeId && emps.length > 0) {
            setManualForm((prev) => ({ ...prev, employeeId: emps[0].id }));
          }
        })
        .catch(() => {});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [year, month, canManualEdit]);

  const handleManualSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    try {
      await apiFetch("/api/attendance/manual", {
        method: "POST",
        body: JSON.stringify(manualForm),
      });
      setManualOpen(false);
      setManualForm((prev) => ({ ...prev, reason: "" }));
      setSuccess("Attendance manually updated and audited.");
      await loadTeam();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update attendance");
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Team Attendance & Monthly Summary</h1>
          <p className="text-xs text-slate-500">
            Monthly summary, daily punches, and authorized HR manual attendance updates
          </p>
        </div>
        <div className="flex items-center gap-2">
          {canManualEdit && (
            <button
              type="button"
              onClick={() => setManualOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3.5 py-2 text-xs font-medium text-white hover:bg-teal-800"
            >
              <Edit3 className="h-3.5 w-3.5" />
              Manual Attendance Update
            </button>
          )}
          <Link href="/attendance" className="text-xs font-medium text-teal-700 hover:underline">
            My Attendance
          </Link>
        </div>
      </div>

      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => setTab("monthly")}
          className={`rounded-lg px-3.5 py-1.5 text-xs font-medium ${
            tab === "monthly" ? "bg-slate-900 text-white" : "border border-slate-200 bg-white text-slate-700"
          }`}
        >
          Monthly Summary
        </button>
        <button
          type="button"
          onClick={() => setTab("daily")}
          className={`rounded-lg px-3.5 py-1.5 text-xs font-medium ${
            tab === "daily" ? "bg-slate-900 text-white" : "border border-slate-200 bg-white text-slate-700"
          }`}
        >
          Daily Punches
        </button>
      </div>

      <ErrorBanner message={error} />
      <SuccessBanner message={success} />

      {tab === "monthly" ? (
        <>
          <Card className="p-4">
            <div className="flex flex-wrap items-end gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700">Month</label>
                <select
                  value={month}
                  onChange={(e) => setMonth(Number(e.target.value))}
                  className="mt-1 rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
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
                  className="mt-1 w-24 rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                />
              </div>
            </div>
          </Card>

          {loading ? (
            <LoadingState />
          ) : (
            <Card className="overflow-hidden">
              <CardHeader title={`Attendance Summary — ${monthName(year, month)}`} />
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 bg-slate-50 uppercase text-slate-500">
                    <tr>
                      <th className="px-4 py-3">Employee</th>
                      <th className="px-3 py-3 text-right">Present</th>
                      <th className="px-3 py-3 text-right">Paid Leave</th>
                      <th className="px-3 py-3 text-right">Unpaid Leave</th>
                      <th className="px-3 py-3 text-right">Absent</th>
                      <th className="px-3 py-3 text-right">Holidays/Offs</th>
                      <th className="px-3 py-3 text-right">Late Count</th>
                      <th className="px-3 py-3 text-right">Approved OT</th>
                      <th className="px-4 py-3 text-right">Payable / Cal</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {monthlyRows.map((m) => (
                      <tr key={m.employee.id} className="hover:bg-slate-50">
                        <td className="px-4 py-3">
                          <p className="font-medium text-slate-900">{m.employee.fullName}</p>
                          <p className="text-[11px] text-slate-500">
                            {m.employee.employeeCode} · {m.employee.department}
                          </p>
                        </td>
                        <td className="px-3 py-3 text-right font-medium text-emerald-700">
                          {m.summary.presentDays}
                        </td>
                        <td className="px-3 py-3 text-right">{m.summary.paidLeaveDays}</td>
                        <td className="px-3 py-3 text-right text-rose-700">
                          {m.summary.unpaidLeaveDays}
                        </td>
                        <td className="px-3 py-3 text-right text-rose-700">
                          {m.summary.absentDays}
                        </td>
                        <td className="px-3 py-3 text-right text-slate-600">
                          {m.summary.holidayDays + m.summary.weeklyOffDays}
                        </td>
                        <td className="px-3 py-3 text-right text-amber-700">
                          {m.summary.lateArrivalsCount}
                        </td>
                        <td className="px-3 py-3 text-right text-teal-700">
                          {m.summary.approvedOvertimeHours.toFixed(2)}h
                        </td>
                        <td className="px-4 py-3 text-right font-bold text-slate-900">
                          {m.summary.payableDays} / {m.summary.totalCalendarDays}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          )}
        </>
      ) : (
        <>
          <Card className="p-4">
            <div className="flex flex-wrap items-end gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700">From</label>
                <input
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="mt-1 rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">To</label>
                <input
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="mt-1 rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                />
              </div>
              <button
                type="button"
                onClick={loadTeam}
                className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white"
              >
                Apply Filter
              </button>
            </div>
          </Card>

          {loading ? (
            <LoadingState />
          ) : rows.length === 0 ? (
            <EmptyState
              title="No records in range"
              description="Adjust the date filters to view team attendance."
            />
          ) : (
            <Card className="overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500">
                    <tr>
                      <th className="px-4 py-3">Date</th>
                      <th className="px-4 py-3">Employee</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3">Check In</th>
                      <th className="px-4 py-3">Check Out</th>
                      <th className="px-4 py-3">Worked</th>
                      <th className="px-4 py-3">Source</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {rows.map((r) => (
                      <tr key={r.id}>
                        <td className="px-4 py-3">{formatDateShort(r.attendanceDate)}</td>
                        <td className="px-4 py-3 font-medium">
                          {r.employee.firstName} {r.employee.lastName} ({r.employee.employeeCode})
                        </td>
                        <td className="px-4 py-3">
                          <Badge variant={statusVariant(r.status)}>{r.status}</Badge>
                        </td>
                        <td className="px-4 py-3">{formatTimeIST(r.checkInAt, tz)}</td>
                        <td className="px-4 py-3">{formatTimeIST(r.checkOutAt, tz)}</td>
                        <td className="px-4 py-3">{formatMinutesAsHours(r.workedMinutes)}</td>
                        <td className="px-4 py-3 text-xs text-slate-500">{r.source}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          )}
        </>
      )}

      {manualOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="w-full max-w-lg rounded-xl border border-slate-200 bg-white p-6 shadow-xl">
            <h3 className="text-base font-bold text-slate-900">HR Manual Attendance Update</h3>
            <p className="mt-1 text-xs text-slate-500">
              Original punches are preserved and every manual change is audit-logged.
            </p>
            <form onSubmit={handleManualSubmit} className="mt-4 grid gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700">Employee *</label>
                <select
                  required
                  value={manualForm.employeeId}
                  onChange={(e) => setManualForm({ ...manualForm, employeeId: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                >
                  {employees.map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.firstName} {e.lastName} ({e.employeeCode})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">Date *</label>
                <input
                  type="date"
                  required
                  value={manualForm.attendanceDate}
                  onChange={(e) =>
                    setManualForm({ ...manualForm, attendanceDate: e.target.value })
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">Status *</label>
                <select
                  value={manualForm.status}
                  onChange={(e) => setManualForm({ ...manualForm, status: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                >
                  <option value="PRESENT">PRESENT</option>
                  <option value="WFH">WFH</option>
                  <option value="LATE">LATE</option>
                  <option value="HALF_DAY">HALF_DAY</option>
                  <option value="ABSENT">ABSENT</option>
                  <option value="ON_LEAVE">ON_LEAVE</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">Check In</label>
                <input
                  type="time"
                  value={manualForm.checkInTime}
                  onChange={(e) => setManualForm({ ...manualForm, checkInTime: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">Check Out</label>
                <input
                  type="time"
                  value={manualForm.checkOutTime}
                  onChange={(e) => setManualForm({ ...manualForm, checkOutTime: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700">
                  Mandatory Reason *
                </label>
                <input
                  required
                  minLength={3}
                  value={manualForm.reason}
                  onChange={(e) => setManualForm({ ...manualForm, reason: e.target.value })}
                  placeholder="Biometric failure / field visit / HR correction..."
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="sm:col-span-2 flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setManualOpen(false)}
                  className="rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-medium text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-teal-700 px-4 py-2 text-xs font-medium text-white"
                >
                  Save Update
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
