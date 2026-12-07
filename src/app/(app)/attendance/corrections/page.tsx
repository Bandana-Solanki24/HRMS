"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useSession } from "@/components/layout/AppShell";
import { apiFetch, formatDateShort, formatTimeIST } from "@/lib/client-api";
import { Badge, statusVariant } from "@/components/ui/Badge";
import { Card, CardHeader } from "@/components/ui/Card";
import { EmptyState, ErrorBanner, LoadingState, SuccessBanner } from "@/components/ui/StateViews";

interface CorrectionRow {
  id: string;
  requestedCheckInAt: string | null;
  requestedCheckOutAt: string | null;
  reason: string;
  status: string;
  reviewComment: string | null;
  createdAt: string;
  employee: { id: string; employeeCode: string; firstName: string; lastName: string };
  attendanceRecord: {
    attendanceDate: string;
    originalCheckInAt: string | null;
    originalCheckOutAt: string | null;
  };
}

export default function AttendanceCorrectionsPage() {
  const { user } = useSession();
  const [myItems, setMyItems] = useState<CorrectionRow[]>([]);
  const [teamItems, setTeamItems] = useState<CorrectionRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [attendanceDate, setAttendanceDate] = useState(new Date().toISOString().slice(0, 10));
  const [inTime, setInTime] = useState("09:30");
  const [outTime, setOutTime] = useState("18:30");
  const [reason, setReason] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const canApprove = user?.permissions.some((p) =>
    ["attendance.approve.team", "attendance.manage.all"].includes(p)
  );
  const tz = user?.company?.timezone ?? "Asia/Kolkata";

  const loadAll = async () => {
    setLoading(true);
    try {
      const mine = await apiFetch<CorrectionRow[]>("/api/attendance/corrections?scope=self");
      setMyItems(mine);
      if (canApprove) {
        const team = await apiFetch<CorrectionRow[]>("/api/attendance/corrections?scope=team");
        setTeamItems(team);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load corrections");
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
    setSubmitting(true);
    try {
      // Build ISO8601 timestamps with +05:30 offset for IST default
      const requestedCheckInAt = inTime ? `${attendanceDate}T${inTime}:00+05:30` : null;
      const requestedCheckOutAt = outTime ? `${attendanceDate}T${outTime}:00+05:30` : null;
      await apiFetch("/api/attendance/corrections", {
        method: "POST",
        body: JSON.stringify({
          attendanceDate,
          requestedCheckInAt,
          requestedCheckOutAt,
          reason,
        }),
      });
      setReason("");
      setSuccess("Correction request submitted to your reporting manager.");
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to submit correction");
    } finally {
      setSubmitting(false);
    }
  };

  const handleDecision = async (id: string, decision: "APPROVED" | "REJECTED") => {
    const comment =
      decision === "REJECTED" ? window.prompt("Enter rejection reason:") ?? undefined : undefined;
    if (decision === "REJECTED" && !comment) return;
    setError(null);
    setSuccess(null);
    try {
      await apiFetch(`/api/attendance/corrections/${id}`, {
        method: "PATCH",
        body: JSON.stringify({ decision, comment }),
      });
      setSuccess(`Correction ${decision.toLowerCase()}.`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Review failed");
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Missed-Punch Corrections</h1>
          <p className="text-xs text-slate-500">
            Original punch timestamps are preserved for audit history even after approval
          </p>
        </div>
        <Link href="/attendance" className="text-xs font-medium text-teal-700 hover:underline">
          Back to Attendance
        </Link>
      </div>

      <ErrorBanner message={error} />
      <SuccessBanner message={success} />

      <Card>
        <CardHeader title="Request Attendance Correction" />
        <form onSubmit={handleSubmit} className="grid gap-4 p-5 sm:grid-cols-4">
          <div>
            <label className="block text-xs font-medium text-slate-700">Date *</label>
            <input
              type="date"
              required
              value={attendanceDate}
              onChange={(e) => setAttendanceDate(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700">Proposed Check-In</label>
            <input
              type="time"
              value={inTime}
              onChange={(e) => setInTime(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700">Proposed Check-Out</label>
            <input
              type="time"
              value={outTime}
              onChange={(e) => setOutTime(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div className="sm:col-span-4">
            <label className="block text-xs font-medium text-slate-700">Reason *</label>
            <input
              required
              minLength={5}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Explain missed punch or timing discrepancy..."
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div className="sm:col-span-4 flex justify-end">
            <button
              type="submit"
              disabled={submitting}
              className="rounded-lg bg-teal-700 px-4 py-2 text-sm font-medium text-white hover:bg-teal-800 disabled:opacity-60"
            >
              {submitting ? "Submitting..." : "Submit Request"}
            </button>
          </div>
        </form>
      </Card>

      {canApprove && (
        <Card className="overflow-hidden">
          <CardHeader title="Team Correction Approvals" />
          {teamItems.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500">
              No team correction requests.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Employee</th>
                    <th className="px-4 py-3">Date</th>
                    <th className="px-4 py-3">Original Punch</th>
                    <th className="px-4 py-3">Proposed Punch</th>
                    <th className="px-4 py-3">Reason</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {teamItems.map((item) => (
                    <tr key={item.id}>
                      <td className="px-4 py-3 font-medium">
                        {item.employee.firstName} {item.employee.lastName}
                      </td>
                      <td className="px-4 py-3">
                        {formatDateShort(item.attendanceRecord.attendanceDate)}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-500">
                        {formatTimeIST(item.attendanceRecord.originalCheckInAt, tz)} -{" "}
                        {formatTimeIST(item.attendanceRecord.originalCheckOutAt, tz)}
                      </td>
                      <td className="px-4 py-3 text-xs font-medium text-slate-800">
                        {formatTimeIST(item.requestedCheckInAt, tz)} -{" "}
                        {formatTimeIST(item.requestedCheckOutAt, tz)}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600">{item.reason}</td>
                      <td className="px-4 py-3">
                        <Badge variant={statusVariant(item.status)}>{item.status}</Badge>
                      </td>
                      <td className="px-4 py-3 text-right">
                        {item.status === "PENDING" && item.employee.id !== user?.employeeId && (
                          <div className="flex justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => handleDecision(item.id, "APPROVED")}
                              className="rounded bg-emerald-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-emerald-700"
                            >
                              Approve
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDecision(item.id, "REJECTED")}
                              className="rounded bg-rose-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-rose-700"
                            >
                              Reject
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      {loading ? (
        <LoadingState />
      ) : myItems.length === 0 ? (
        <EmptyState
          title="No correction requests"
          description="Requests you submit for missed punches will appear here."
        />
      ) : (
        <Card className="overflow-hidden">
          <CardHeader title="My Correction Requests" />
          <div className="divide-y divide-slate-100 px-5">
            {myItems.map((item) => (
              <div key={item.id} className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm">
                <div>
                  <p className="font-medium text-slate-900">
                    {formatDateShort(item.attendanceRecord.attendanceDate)} —{" "}
                    {formatTimeIST(item.requestedCheckInAt, tz)} to{" "}
                    {formatTimeIST(item.requestedCheckOutAt, tz)}
                  </p>
                  <p className="text-xs text-slate-500">{item.reason}</p>
                </div>
                <Badge variant={statusVariant(item.status)}>{item.status}</Badge>
              </div>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}
