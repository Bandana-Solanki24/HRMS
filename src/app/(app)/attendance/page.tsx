"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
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

interface MonthlySummaryData {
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
}

interface AttendanceRow {
  id: string;
  attendanceDate: string;
  status: string;
  checkInAt: string | null;
  checkOutAt: string | null;
  originalCheckInAt: string | null;
  originalCheckOutAt: string | null;
  lateMinutes: number;
  workedMinutes: number;
  overtimeMinutes: number;
  isWfh: boolean;
  source: string;
  shift: { name: string; startTime: string; endTime: string } | null;
}

export default function AttendancePage() {
  const { user, refreshUser } = useSession();
  const now = new Date();
  const [summaryYear, setSummaryYear] = useState(now.getUTCFullYear());
  const [summaryMonth, setSummaryMonth] = useState(now.getUTCMonth() + 1);
  const [monthlySummary, setMonthlySummary] = useState<MonthlySummaryData | null>(null);
  const [records, setRecords] = useState<AttendanceRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [punching, setPunching] = useState(false);
  const [isWfh, setIsWfh] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const canTeam = user?.permissions.some((p) =>
    ["attendance.read.all", "attendance.read.team"].includes(p)
  );
  const tz = user?.company?.timezone ?? "Asia/Kolkata";

  const loadRecords = async () => {
    setLoading(true);
    try {
      const [rows, summaryRows] = await Promise.all([
        apiFetch<AttendanceRow[]>("/api/attendance"),
        apiFetch<{ summary: MonthlySummaryData }[]>(
          `/api/attendance/summary?scope=self&year=${summaryYear}&month=${summaryMonth}`
        ).catch(() => []),
      ]);
      setRecords(rows);
      setMonthlySummary(summaryRows[0]?.summary ?? null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load attendance");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadRecords();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [summaryYear, summaryMonth]);

  const handlePunch = async (action: "CHECK_IN" | "CHECK_OUT") => {
    setError(null);
    setSuccess(null);
    setPunching(true);
    try {
      await apiFetch("/api/attendance/punch", {
        method: "POST",
        body: JSON.stringify({ action, isWfh }),
      });
      setSuccess(action === "CHECK_IN" ? "Checked in successfully." : "Checked out successfully.");
      await Promise.all([loadRecords(), refreshUser()]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Punch failed");
    } finally {
      setPunching(false);
    }
  };

  const todayAtt = user?.todayAttendance;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Attendance & Working Hours</h1>
          <p className="text-xs text-slate-500">Track daily check-ins, working hours, and overtime</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            href="/attendance/corrections"
            className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            Missed-Punch Corrections
          </Link>
          <Link
            href="/attendance/overtime"
            className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            Overtime Requests
          </Link>
          {canTeam && (
            <Link
              href="/attendance/team"
              className="rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-slate-800"
            >
              Team Attendance
            </Link>
          )}
        </div>
      </div>

      <ErrorBanner message={error} />
      <SuccessBanner message={success} />

      {monthlySummary && (
        <Card>
          <CardHeader
            title={`Monthly Attendance Summary — ${monthName(summaryYear, summaryMonth)}`}
            action={
              <div className="flex gap-2">
                <select
                  value={summaryMonth}
                  onChange={(e) => setSummaryMonth(Number(e.target.value))}
                  className="rounded border border-slate-300 px-2 py-1 text-xs"
                >
                  {Array.from({ length: 12 }, (_, idx) => idx + 1).map((m) => (
                    <option key={m} value={m}>
                      {monthName(summaryYear, m).split(" ")[0]}
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  min={2020}
                  max={2100}
                  value={summaryYear}
                  onChange={(e) => setSummaryYear(Number(e.target.value))}
                  className="w-20 rounded border border-slate-300 px-2 py-1 text-xs"
                />
              </div>
            }
          />
          <div className="grid grid-cols-2 gap-3 p-5 text-xs sm:grid-cols-4 lg:grid-cols-8">
            <div className="rounded-lg bg-slate-50 p-3">
              <p className="text-slate-500">Present</p>
              <p className="mt-1 text-base font-bold text-emerald-700">
                {monthlySummary.presentDays}
              </p>
            </div>
            <div className="rounded-lg bg-slate-50 p-3">
              <p className="text-slate-500">Paid Leave</p>
              <p className="mt-1 text-base font-bold text-slate-900">
                {monthlySummary.paidLeaveDays}
              </p>
            </div>
            <div className="rounded-lg bg-slate-50 p-3">
              <p className="text-slate-500">Unpaid Leave</p>
              <p className="mt-1 text-base font-bold text-rose-700">
                {monthlySummary.unpaidLeaveDays}
              </p>
            </div>
            <div className="rounded-lg bg-slate-50 p-3">
              <p className="text-slate-500">Absent</p>
              <p className="mt-1 text-base font-bold text-rose-700">
                {monthlySummary.absentDays}
              </p>
            </div>
            <div className="rounded-lg bg-slate-50 p-3">
              <p className="text-slate-500">Holidays / Offs</p>
              <p className="mt-1 text-base font-bold text-slate-900">
                {monthlySummary.holidayDays + monthlySummary.weeklyOffDays}
              </p>
            </div>
            <div className="rounded-lg bg-slate-50 p-3">
              <p className="text-slate-500">Late Arrivals</p>
              <p className="mt-1 text-base font-bold text-amber-700">
                {monthlySummary.lateArrivalsCount}
              </p>
            </div>
            <div className="rounded-lg bg-slate-50 p-3">
              <p className="text-slate-500">Approved OT</p>
              <p className="mt-1 text-base font-bold text-teal-700">
                {monthlySummary.approvedOvertimeHours.toFixed(2)}h
              </p>
            </div>
            <div className="rounded-lg bg-teal-50 p-3">
              <p className="text-teal-800">Payable Days</p>
              <p className="mt-1 text-base font-bold text-teal-900">
                {monthlySummary.payableDays} / {monthlySummary.totalCalendarDays}
              </p>
            </div>
          </div>
        </Card>
      )}

      <Card>
        <CardHeader
          title="Today's Punch"
          action={
            todayAtt ? (
              <Badge variant={statusVariant(todayAtt.status)}>{todayAtt.status}</Badge>
            ) : undefined
          }
        />
        <div className="flex flex-wrap items-center justify-between gap-4 p-5">
          <div className="flex flex-wrap gap-8 text-sm">
            <div>
              <p className="text-xs text-slate-500">Check In</p>
              <p className="mt-0.5 font-semibold text-slate-900">
                {formatTimeIST(todayAtt?.checkInAt, tz)}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500">Check Out</p>
              <p className="mt-0.5 font-semibold text-slate-900">
                {formatTimeIST(todayAtt?.checkOutAt, tz)}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500">Worked</p>
              <p className="mt-0.5 font-semibold text-slate-900">
                {todayAtt ? formatMinutesAsHours(todayAtt.workedMinutes) : "0h 00m"}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            {!todayAtt?.checkInAt && user?.company?.wfhEnabled && (
              <label className="flex items-center gap-2 text-xs text-slate-700">
                <input
                  type="checkbox"
                  checked={isWfh}
                  onChange={(e) => setIsWfh(e.target.checked)}
                />
                Work from Home
              </label>
            )}
            {!todayAtt?.checkInAt ? (
              <button
                type="button"
                disabled={punching}
                onClick={() => handlePunch("CHECK_IN")}
                className="rounded-lg bg-teal-700 px-4 py-2 text-sm font-medium text-white hover:bg-teal-800 disabled:opacity-60"
              >
                Check In
              </button>
            ) : !todayAtt.checkOutAt ? (
              <button
                type="button"
                disabled={punching}
                onClick={() => handlePunch("CHECK_OUT")}
                className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-60"
              >
                Check Out
              </button>
            ) : (
              <span className="text-xs font-medium text-emerald-700">Checked out for today</span>
            )}
          </div>
        </div>
      </Card>

      {loading ? (
        <LoadingState label="Loading attendance history..." />
      ) : records.length === 0 ? (
        <EmptyState
          title="No attendance records yet"
          description="Your daily check-in and check-out records will appear here."
        />
      ) : (
        <Card className="overflow-hidden">
          <CardHeader title="Attendance History" />
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Check In</th>
                  <th className="px-4 py-3">Check Out</th>
                  <th className="px-4 py-3">Late</th>
                  <th className="px-4 py-3">Worked</th>
                  <th className="px-4 py-3">OT</th>
                  <th className="px-4 py-3">Source</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {records.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-medium text-slate-900">
                      {formatDateShort(r.attendanceDate)}
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant={statusVariant(r.status)}>
                        {r.status}
                        {r.isWfh ? " (WFH)" : ""}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-slate-700">{formatTimeIST(r.checkInAt, tz)}</td>
                    <td className="px-4 py-3 text-slate-700">{formatTimeIST(r.checkOutAt, tz)}</td>
                    <td className="px-4 py-3 text-slate-600">
                      {r.lateMinutes > 0 ? `${r.lateMinutes}m` : "—"}
                    </td>
                    <td className="px-4 py-3 text-slate-700">
                      {formatMinutesAsHours(r.workedMinutes)}
                    </td>
                    <td className="px-4 py-3 text-slate-600">
                      {r.overtimeMinutes > 0 ? `${r.overtimeMinutes}m` : "—"}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-500">{r.source}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}
