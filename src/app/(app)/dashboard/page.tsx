"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useSession } from "@/components/layout/AppShell";
import {
  apiFetch,
  formatINR,
  formatMinutesAsHours,
  formatTimeIST,
  monthName,
} from "@/lib/client-api";
import { Badge, statusVariant } from "@/components/ui/Badge";
import { Card, CardHeader, StatCard } from "@/components/ui/Card";
import { ErrorBanner, LoadingState, SuccessBanner } from "@/components/ui/StateViews";

interface DashboardData {
  todayIso: string;
  timezone: string;
  employeeSummary: {
    todayAttendance: {
      id: string;
      status: string;
      checkInAt: string | null;
      checkOutAt: string | null;
      workedMinutes: number;
      lateMinutes: number;
      isWfh: boolean;
    } | null;
    myLeaveBalances: {
      leaveTypeId: string;
      code: string;
      name: string;
      isPaid: boolean;
      available: number;
      used: number;
      pending: number;
    }[];
    myPendingLeaves: number;
    recentNotifications: {
      id: string;
      title: string;
      body: string;
      isRead: boolean;
      createdAt: string;
    }[];
    upcomingHolidays: {
      id: string;
      name: string;
      holidayDate: string;
    }[];
    myMonthlySummary: {
      presentDays: number;
      absentDays: number;
      paidLeaveDays: number;
      unpaidLeaveDays: number;
      payableDays: number;
      totalCalendarDays: number;
      approvedOvertimeHours: number;
    } | null;
    latestPayslip: {
      id: string;
      year: number;
      month: number;
      payslipNumber: string | null;
      netPayableSalary: number;
      payableDays: number;
      totalCalendarDays: number;
    } | null;
  };
  managerSummary: {
    teamSize: number;
    presentToday: number;
    lateToday: number;
    onLeaveToday: number;
    pendingTeamLeaves: number;
    pendingCorrections: number;
    pendingOvertime: number;
  } | null;
  hrAdminSummary: {
    totalEmployees: number;
    activeEmployees: number;
    probationEmployees: number;
    presentToday: number;
    lateToday: number;
    onLeaveToday: number;
    pendingAllLeaves: number;
    pendingAllCorrections: number;
    pendingAllOvertimes: number;
    departmentDistribution: { name: string; count: number }[];
    payrollStatus: {
      id: string;
      year: number;
      month: number;
      status: string;
      employeeCount: number;
      totalNetPayable: number;
    } | null;
  } | null;
  projectSummary: {
    assignedTeamMembers: number;
    note: string;
  } | null;
}

export default function DashboardPage() {
  const { user, refreshUser } = useSession();
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [punching, setPunching] = useState(false);
  const [isWfh, setIsWfh] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const loadDashboard = async () => {
    try {
      const res = await apiFetch<DashboardData>("/api/dashboard");
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load dashboard");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDashboard();
  }, []);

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
      await Promise.all([loadDashboard(), refreshUser()]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Attendance action failed");
    } finally {
      setPunching(false);
    }
  };

  if (loading) return <LoadingState label="Loading dashboard..." />;

  const att = data?.employeeSummary.todayAttendance;
  const tz = data?.timezone ?? "Asia/Kolkata";

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Welcome, {user?.fullName}</h1>
          <p className="text-xs text-slate-500">
            {data?.todayIso} ({tz}) — Employee ID: {user?.employeeCode ?? "System"}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link
            href="/leaves"
            className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            Apply Leave
          </Link>
          <Link
            href="/attendance/corrections"
            className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            Request Correction
          </Link>
        </div>
      </div>

      <ErrorBanner message={error} />
      <SuccessBanner message={success} />

      {/* Employee Self-Service Section */}
      <Card>
        <CardHeader
          title="Today's Attendance"
          subtitle={
            user?.assignedShift
              ? `Assigned Shift: ${user.assignedShift.name} (${user.assignedShift.startTime} - ${user.assignedShift.endTime}, Break ${user.assignedShift.breakDurationMinutes}m, Regular ${user.assignedShift.regularWorkingHours}h · ${user.assignedShift.source})`
              : "Check in and check out according to your assigned shift"
          }
          action={att ? <Badge variant={statusVariant(att.status)}>{att.status}</Badge> : undefined}
        />
        <div className="flex flex-wrap items-center justify-between gap-4 p-5">
          <div className="grid grid-cols-2 gap-6 sm:grid-cols-4">
            <div>
              <p className="text-xs text-slate-500">Check In</p>
              <p className="mt-1 text-sm font-semibold text-slate-900">
                {formatTimeIST(att?.checkInAt, tz)}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500">Check Out</p>
              <p className="mt-1 text-sm font-semibold text-slate-900">
                {formatTimeIST(att?.checkOutAt, tz)}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500">Worked Hours</p>
              <p className="mt-1 text-sm font-semibold text-slate-900">
                {att ? formatMinutesAsHours(att.workedMinutes) : "0h 00m"}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500">Pending Leaves</p>
              <p className="mt-1 text-sm font-semibold text-slate-900">
                {data?.employeeSummary.myPendingLeaves ?? 0}
              </p>
            </div>
          </div>

          {user?.employeeId && (
            <div className="flex flex-wrap items-center gap-3">
              {!att?.checkInAt && user.company?.wfhEnabled && (
                <label className="flex items-center gap-2 text-xs text-slate-700">
                  <input
                    type="checkbox"
                    checked={isWfh}
                    onChange={(e) => setIsWfh(e.target.checked)}
                    className="rounded border-slate-300 text-teal-700"
                  />
                  Work from Home
                </label>
              )}
              {!att?.checkInAt ? (
                <button
                  type="button"
                  disabled={punching}
                  onClick={() => handlePunch("CHECK_IN")}
                  className="rounded-lg bg-teal-700 px-4 py-2 text-sm font-medium text-white hover:bg-teal-800 disabled:opacity-60"
                >
                  {punching ? "Recording..." : "Check In"}
                </button>
              ) : !att.checkOutAt ? (
                <button
                  type="button"
                  disabled={punching}
                  onClick={() => handlePunch("CHECK_OUT")}
                  className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-60"
                >
                  {punching ? "Recording..." : "Check Out"}
                </button>
              ) : (
                <span className="text-xs font-medium text-emerald-700">Day completed</span>
              )}
            </div>
          )}
        </div>
      </Card>

      {/* Monthly Attendance & Latest Payslip */}
      {(data?.employeeSummary.myMonthlySummary || data?.employeeSummary.latestPayslip) && (
        <div className="grid gap-6 lg:grid-cols-3">
          {data.employeeSummary.myMonthlySummary && (
            <Card className="lg:col-span-2">
              <CardHeader
                title="This Month Attendance & Overtime"
                action={
                  <Link href="/attendance" className="text-xs font-medium text-teal-700 hover:underline">
                    Full Summary
                  </Link>
                }
              />
              <div className="grid grid-cols-2 gap-3 p-5 text-xs sm:grid-cols-5">
                <div className="rounded-lg bg-slate-50 p-3">
                  <p className="text-slate-500">Present</p>
                  <p className="mt-1 text-lg font-bold text-emerald-700">
                    {data.employeeSummary.myMonthlySummary.presentDays}
                  </p>
                </div>
                <div className="rounded-lg bg-slate-50 p-3">
                  <p className="text-slate-500">Paid / LOP Leave</p>
                  <p className="mt-1 text-lg font-bold text-slate-900">
                    {data.employeeSummary.myMonthlySummary.paidLeaveDays} /{" "}
                    {data.employeeSummary.myMonthlySummary.unpaidLeaveDays}
                  </p>
                </div>
                <div className="rounded-lg bg-slate-50 p-3">
                  <p className="text-slate-500">Absent</p>
                  <p className="mt-1 text-lg font-bold text-rose-700">
                    {data.employeeSummary.myMonthlySummary.absentDays}
                  </p>
                </div>
                <div className="rounded-lg bg-slate-50 p-3">
                  <p className="text-slate-500">Approved OT</p>
                  <p className="mt-1 text-lg font-bold text-teal-700">
                    {data.employeeSummary.myMonthlySummary.approvedOvertimeHours.toFixed(1)}h
                  </p>
                </div>
                <div className="rounded-lg bg-teal-50 p-3">
                  <p className="text-teal-800">Payable Days</p>
                  <p className="mt-1 text-lg font-bold text-teal-900">
                    {data.employeeSummary.myMonthlySummary.payableDays} /{" "}
                    {data.employeeSummary.myMonthlySummary.totalCalendarDays}
                  </p>
                </div>
              </div>
            </Card>
          )}

          <Card>
            <CardHeader
              title="Latest Finalized Payslip"
              action={
                <Link
                  href="/payroll/my-payslips"
                  className="text-xs font-medium text-teal-700 hover:underline"
                >
                  View Slips
                </Link>
              }
            />
            <div className="p-5">
              {data?.employeeSummary.latestPayslip ? (
                <div>
                  <p className="text-xs text-slate-500">
                    {monthName(
                      data.employeeSummary.latestPayslip.year,
                      data.employeeSummary.latestPayslip.month
                    )}
                  </p>
                  <p className="mt-1 text-2xl font-bold text-teal-800">
                    {formatINR(data.employeeSummary.latestPayslip.netPayableSalary)}
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    Payable: {data.employeeSummary.latestPayslip.payableDays} /{" "}
                    {data.employeeSummary.latestPayslip.totalCalendarDays} days
                  </p>
                  <a
                    href={`/api/payroll/records/${data.employeeSummary.latestPayslip.id}/pdf`}
                    target="_blank"
                    rel="noreferrer"
                    className="mt-3 inline-block rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    Download PDF Slip
                  </a>
                </div>
              ) : (
                <p className="text-xs text-slate-500">
                  No finalized salary slip published yet.
                </p>
              )}
            </div>
          </Card>
        </div>
      )}

      {/* Leave Balances + Notifications + Holidays */}
      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader
            title="My Leave Balances"
            action={
              <Link href="/leaves" className="text-xs font-medium text-teal-700 hover:underline">
                View all
              </Link>
            }
          />
          <div className="grid gap-3 p-5 sm:grid-cols-3">
            {data?.employeeSummary.myLeaveBalances
              .filter((b) => b.isPaid || b.used > 0)
              .map((b) => (
                <div key={b.leaveTypeId} className="rounded-lg border border-slate-200 p-3.5">
                  <p className="text-xs font-medium text-slate-500">{b.name}</p>
                  <p className="mt-1 text-2xl font-bold text-slate-900">{b.available}</p>
                  <p className="mt-1 text-[11px] text-slate-500">
                    Used: {b.used} · Pending: {b.pending}
                  </p>
                </div>
              ))}
          </div>
        </Card>

        <Card>
          <CardHeader title="Upcoming Holidays" />
          <div className="divide-y divide-slate-100 px-5 py-2">
            {(data?.employeeSummary.upcomingHolidays ?? []).length === 0 ? (
              <p className="py-6 text-center text-xs text-slate-500">No upcoming holidays</p>
            ) : (
              data?.employeeSummary.upcomingHolidays.map((h) => (
                <div key={h.id} className="flex items-center justify-between py-2.5 text-sm">
                  <span className="font-medium text-slate-800">{h.name}</span>
                  <span className="text-xs text-slate-500">{h.holidayDate.slice(0, 10)}</span>
                </div>
              ))
            )}
          </div>
        </Card>
      </div>

      {/* Reporting Manager Summary */}
      {data?.managerSummary && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-600">
              Reporting Manager Overview
            </h2>
            <div className="flex gap-3 text-xs font-medium text-teal-700">
              <Link href="/leaves/approvals" className="hover:underline">
                Leave Approvals ({data.managerSummary.pendingTeamLeaves})
              </Link>
              <Link href="/attendance/corrections" className="hover:underline">
                Corrections ({data.managerSummary.pendingCorrections})
              </Link>
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard label="Direct Reports" value={data.managerSummary.teamSize} />
            <StatCard label="Present / WFH Today" value={data.managerSummary.presentToday} tone="teal" />
            <StatCard label="Late Today" value={data.managerSummary.lateToday} tone="amber" />
            <StatCard
              label="Pending Approvals"
              value={
                data.managerSummary.pendingTeamLeaves +
                data.managerSummary.pendingCorrections +
                data.managerSummary.pendingOvertime
              }
              tone="rose"
            />
          </div>
        </div>
      )}

      {/* HR / Admin Summary */}
      {data?.hrAdminSummary && (
        <div className="space-y-3">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-600">
            HR & Organization Overview
          </h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard
              label="Active Employees"
              value={data.hrAdminSummary.activeEmployees}
              helper={`Total records: ${data.hrAdminSummary.totalEmployees}`}
            />
            <StatCard
              label="Present Today"
              value={data.hrAdminSummary.presentToday}
              helper={`Late: ${data.hrAdminSummary.lateToday} · On Leave: ${data.hrAdminSummary.onLeaveToday}`}
              tone="teal"
            />
            <StatCard
              label="On Probation"
              value={data.hrAdminSummary.probationEmployees}
              tone="amber"
            />
            <StatCard
              label="Company Pending Actions"
              value={
                data.hrAdminSummary.pendingAllLeaves +
                data.hrAdminSummary.pendingAllCorrections +
                data.hrAdminSummary.pendingAllOvertimes
              }
              helper={`Leaves: ${data.hrAdminSummary.pendingAllLeaves} · Corrections: ${data.hrAdminSummary.pendingAllCorrections} · OT: ${data.hrAdminSummary.pendingAllOvertimes}`}
              tone="rose"
            />
          </div>

          <Card>
            <CardHeader
              title="Current Month Payroll Status"
              action={
                <Link href="/payroll" className="text-xs font-medium text-teal-700 hover:underline">
                  Manage Payroll
                </Link>
              }
            />
            <div className="flex flex-wrap items-center justify-between gap-4 p-5 text-sm">
              {data.hrAdminSummary.payrollStatus ? (
                <>
                  <div>
                    <p className="font-semibold text-slate-900">
                      {monthName(
                        data.hrAdminSummary.payrollStatus.year,
                        data.hrAdminSummary.payrollStatus.month
                      )}
                    </p>
                    <p className="text-xs text-slate-500">
                      {data.hrAdminSummary.payrollStatus.employeeCount} employee(s) calculated
                    </p>
                  </div>
                  <div className="flex items-center gap-4">
                    <Badge variant={statusVariant(data.hrAdminSummary.payrollStatus.status)}>
                      {data.hrAdminSummary.payrollStatus.status}
                    </Badge>
                    <span className="text-base font-bold text-slate-900">
                      {formatINR(data.hrAdminSummary.payrollStatus.totalNetPayable)}
                    </span>
                  </div>
                </>
              ) : (
                <p className="text-xs text-slate-500">
                  Payroll has not been generated for the current month yet.
                </p>
              )}
            </div>
          </Card>

          <Card>
            <CardHeader title="Department Headcount" />
            <div className="grid gap-3 p-5 sm:grid-cols-3">
              {data.hrAdminSummary.departmentDistribution.map((d) => (
                <div key={d.name} className="flex items-center justify-between rounded-lg bg-slate-50 px-4 py-3">
                  <span className="text-sm font-medium text-slate-700">{d.name}</span>
                  <span className="text-sm font-bold text-slate-900">{d.count}</span>
                </div>
              ))}
            </div>
          </Card>
        </div>
      )}

      {/* Project Manager Isolated Summary */}
      {data?.projectSummary && (
        <Card>
          <CardHeader title="Project Team Scope" />
          <div className="p-5 text-sm text-slate-600">
            Assigned project team members:{" "}
            <span className="font-semibold text-slate-900">
              {data.projectSummary.assignedTeamMembers}
            </span>
            <p className="mt-1 text-xs text-slate-500">{data.projectSummary.note}</p>
          </div>
        </Card>
      )}
    </div>
  );
}
