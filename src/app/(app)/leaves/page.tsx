"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useSession } from "@/components/layout/AppShell";
import { apiFetch, formatDateShort } from "@/lib/client-api";
import { Badge, statusVariant } from "@/components/ui/Badge";
import { Card, CardHeader } from "@/components/ui/Card";
import { EmptyState, ErrorBanner, LoadingState, SuccessBanner } from "@/components/ui/StateViews";

interface LeaveBalanceRow {
  leaveTypeId: string;
  code: string;
  name: string;
  isPaid: boolean;
  allowsHalfDay: boolean;
  openingBalance: number;
  used: number;
  pending: number;
  compOffHoursBalance?: number;
  compOffHoursUsed?: number;
  compOffHoursAvailable?: number;
  available: number;
}

interface LeaveApplicationRow {
  id: string;
  startDate: string;
  endDate: string;
  dayPortion: string;
  totalDays: string | number;
  paidDays: string | number;
  unpaidDays: string | number;
  isClassificationOverridden: boolean;
  reason: string;
  status: string;
  leaveType: { name: string; code: string };
  history: { action: string; comment: string | null; actedAt: string }[];
}

export default function LeavesPage() {
  const { user } = useSession();
  const [balances, setBalances] = useState<LeaveBalanceRow[]>([]);
  const [apps, setApps] = useState<LeaveApplicationRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [leaveTypeId, setLeaveTypeId] = useState("");
  const [startDate, setStartDate] = useState(new Date().toISOString().slice(0, 10));
  const [endDate, setEndDate] = useState(new Date().toISOString().slice(0, 10));
  const [dayPortion, setDayPortion] = useState("FULL");
  const [reason, setReason] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const canApprove = user?.permissions.some((p) =>
    ["leaves.approve.team", "leaves.approve.all"].includes(p)
  );

  const loadData = async () => {
    setLoading(true);
    try {
      const [bals, list] = await Promise.all([
        apiFetch<LeaveBalanceRow[]>("/api/leaves/balances"),
        apiFetch<LeaveApplicationRow[]>("/api/leaves/applications?scope=self"),
      ]);
      setBalances(bals);
      if (!leaveTypeId && bals.length > 0) {
        setLeaveTypeId(bals[0].leaveTypeId);
      }
      setApps(list);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load leaves");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleApply = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    setSubmitting(true);
    try {
      await apiFetch("/api/leaves/applications", {
        method: "POST",
        body: JSON.stringify({
          leaveTypeId,
          startDate,
          endDate: dayPortion === "FULL" ? endDate : startDate,
          dayPortion,
          reason,
        }),
      });
      setReason("");
      setSuccess("Leave application submitted.");
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Leave application failed");
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancelAction = async (
    id: string,
    action: "CANCELLED" | "CANCELLATION_REQUESTED"
  ) => {
    setError(null);
    setSuccess(null);
    try {
      await apiFetch(`/api/leaves/applications/${id}`, {
        method: "PATCH",
        body: JSON.stringify({ action }),
      });
      setSuccess(
        action === "CANCELLED"
          ? "Pending leave cancelled and balance restored."
          : "Cancellation request sent to manager."
      );
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Action failed");
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Leave Management</h1>
          <p className="text-xs text-slate-500">View balances, apply for leave, and track approvals</p>
        </div>
        <div className="flex gap-2">
          <Link
            href="/leaves/calendar"
            className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700"
          >
            Holiday & Team Calendar
          </Link>
          {canApprove && (
            <Link
              href="/leaves/approvals"
              className="rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-medium text-white"
            >
              Team Approvals
            </Link>
          )}
        </div>
      </div>

      <ErrorBanner message={error} />
      <SuccessBanner message={success} />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        {balances.map((b) => (
          <Card key={b.leaveTypeId} className="p-4">
            <p className="text-xs font-medium text-slate-500">{b.name}</p>
            <p className="mt-1 text-2xl font-bold text-slate-900">
              {b.isPaid ? b.available : "Unpaid"}
            </p>
            <p className="mt-1 text-[11px] text-slate-500">
              Used: {b.used} · Pending: {b.pending}
            </p>
            {b.code === "CO" && (
              <p className="mt-0.5 text-[11px] font-medium text-teal-700">
                Hours: {b.compOffHoursAvailable ?? 0}h avail ({b.compOffHoursUsed ?? 0}h used)
              </p>
            )}
          </Card>
        ))}
      </div>

      <Card>
        <CardHeader title="Apply for Leave" />
        <form onSubmit={handleApply} className="grid gap-4 p-5 sm:grid-cols-4">
          <div>
            <label className="block text-xs font-medium text-slate-700">Leave Type *</label>
            <select
              required
              value={leaveTypeId}
              onChange={(e) => setLeaveTypeId(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              {balances.map((b) => (
                <option key={b.leaveTypeId} value={b.leaveTypeId}>
                  {b.name} {b.isPaid ? `(Avail: ${b.available})` : "(Unpaid)"}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700">Duration *</label>
            <select
              value={dayPortion}
              onChange={(e) => setDayPortion(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              <option value="FULL">Full Day(s)</option>
              <option value="FIRST_HALF">First Half (0.5 day)</option>
              <option value="SECOND_HALF">Second Half (0.5 day)</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700">Start Date *</label>
            <input
              type="date"
              required
              value={startDate}
              onChange={(e) => {
                setStartDate(e.target.value);
                if (e.target.value > endDate) setEndDate(e.target.value);
              }}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700">End Date *</label>
            <input
              type="date"
              required
              disabled={dayPortion !== "FULL"}
              value={dayPortion === "FULL" ? endDate : startDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-100"
            />
          </div>
          <div className="sm:col-span-4">
            <label className="block text-xs font-medium text-slate-700">Reason *</label>
            <input
              required
              minLength={5}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Provide reason for leave..."
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div className="sm:col-span-4 flex justify-end">
            <button
              type="submit"
              disabled={submitting}
              className="rounded-lg bg-teal-700 px-4 py-2 text-sm font-medium text-white hover:bg-teal-800 disabled:opacity-60"
            >
              {submitting ? "Submitting..." : "Submit Leave Application"}
            </button>
          </div>
        </form>
      </Card>

      {loading ? (
        <LoadingState />
      ) : apps.length === 0 ? (
        <EmptyState
          title="No leave applications"
          description="Your submitted leave requests and approval history will appear here."
        />
      ) : (
        <Card className="overflow-hidden">
          <CardHeader title="My Leave History" />
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3">Type</th>
                  <th className="px-4 py-3">Dates</th>
                  <th className="px-4 py-3">Days</th>
                  <th className="px-4 py-3">Reason</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {apps.map((app) => (
                  <tr key={app.id}>
                    <td className="px-4 py-3 font-medium">
                      {app.leaveType.name}
                      {app.isClassificationOverridden && (
                        <span className="ml-1.5 text-[10px] text-amber-700">(HR Override)</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-slate-700">
                      {formatDateShort(app.startDate)}
                      {app.endDate !== app.startDate ? ` to ${formatDateShort(app.endDate)}` : ""}
                    </td>
                    <td className="px-4 py-3">
                      {Number(app.totalDays)}
                      {Number(app.paidDays) + Number(app.unpaidDays) > 0 && (
                        <p className="text-[10px] text-slate-500">
                          Paid: {Number(app.paidDays)} · Unpaid: {Number(app.unpaidDays)}
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">{app.reason}</td>
                    <td className="px-4 py-3">
                      <Badge variant={statusVariant(app.status)}>{app.status}</Badge>
                    </td>
                    <td className="px-4 py-3 text-right">
                      {app.status === "PENDING" && (
                        <button
                          type="button"
                          onClick={() => handleCancelAction(app.id, "CANCELLED")}
                          className="text-xs font-medium text-rose-600 hover:underline"
                        >
                          Cancel
                        </button>
                      )}
                      {app.status === "APPROVED" && (
                        <button
                          type="button"
                          onClick={() => handleCancelAction(app.id, "CANCELLATION_REQUESTED")}
                          className="text-xs font-medium text-amber-700 hover:underline"
                        >
                          Request Cancellation
                        </button>
                      )}
                    </td>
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
