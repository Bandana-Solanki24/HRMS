"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useSession } from "@/components/layout/AppShell";
import { apiFetch, formatDateShort } from "@/lib/client-api";
import { Badge, statusVariant } from "@/components/ui/Badge";
import { Card, CardHeader } from "@/components/ui/Card";
import { EmptyState, ErrorBanner, LoadingState, SuccessBanner } from "@/components/ui/StateViews";

interface TeamLeaveRow {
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
  leaveType: { name: string; isPaid: boolean };
  employee: {
    id: string;
    employeeCode: string;
    firstName: string;
    lastName: string;
    department: { name: string } | null;
  };
}

export default function LeaveApprovalsPage() {
  const { user } = useSession();
  const [items, setItems] = useState<TeamLeaveRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [overrideTarget, setOverrideTarget] = useState<TeamLeaveRow | null>(null);
  const [ovPaid, setOvPaid] = useState(0);
  const [ovUnpaid, setOvUnpaid] = useState(0);
  const [ovReason, setOvReason] = useState("");

  const canOverride = user?.permissions.includes("leaves.override.classification");

  const loadApprovals = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiFetch<TeamLeaveRow[]>("/api/leaves/applications?scope=team");
      setItems(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load team leave requests");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadApprovals();
  }, []);

  const handleAction = async (
    id: string,
    action: "APPROVED" | "REJECTED" | "CANCELLATION_APPROVED" | "CANCELLATION_REJECTED"
  ) => {
    let comment: string | undefined;
    if (action === "REJECTED") {
      const input = window.prompt("Enter rejection comment (required):");
      if (!input || input.trim().length < 2) return;
      comment = input.trim();
    }

    setError(null);
    setSuccess(null);
    try {
      await apiFetch(`/api/leaves/applications/${id}`, {
        method: "PATCH",
        body: JSON.stringify({ action, comment }),
      });
      setSuccess(`Updated leave request (${action.replace("_", " ").toLowerCase()}).`);
      await loadApprovals();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Action failed");
    }
  };

  const openOverride = (item: TeamLeaveRow) => {
    const total = Number(item.totalDays);
    const paid =
      Number(item.paidDays) + Number(item.unpaidDays) > 0
        ? Number(item.paidDays)
        : item.leaveType.isPaid
          ? total
          : 0;
    setOverrideTarget(item);
    setOvPaid(paid);
    setOvUnpaid(Math.max(0, total - paid));
    setOvReason("");
  };

  const submitOverride = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!overrideTarget) return;
    setError(null);
    setSuccess(null);
    try {
      await apiFetch(`/api/leaves/applications/${overrideTarget.id}/override`, {
        method: "POST",
        body: JSON.stringify({
          paidDays: Number(ovPaid),
          unpaidDays: Number(ovUnpaid),
          reason: ovReason,
        }),
      });
      setOverrideTarget(null);
      setSuccess("Leave classification override saved and audited.");
      await loadApprovals();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Override failed");
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Team Leave Approvals & HR Overrides</h1>
          <p className="text-xs text-slate-500">
            Review leave requests, cancellations, and HR paid/unpaid classifications
          </p>
        </div>
        <Link href="/leaves" className="text-xs font-medium text-teal-700 hover:underline">
          My Leaves
        </Link>
      </div>

      <ErrorBanner message={error} />
      <SuccessBanner message={success} />

      {loading ? (
        <LoadingState />
      ) : items.length === 0 ? (
        <EmptyState
          title="No team leave requests"
          description="Pending and historical leave requests for your team will appear here."
        />
      ) : (
        <Card className="overflow-hidden">
          <CardHeader title="Leave Queue" />
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3">Employee</th>
                  <th className="px-4 py-3">Leave Type</th>
                  <th className="px-4 py-3">Dates</th>
                  <th className="px-4 py-3">Days (Paid/Unpaid)</th>
                  <th className="px-4 py-3">Reason</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {items.map((item) => (
                  <tr key={item.id}>
                    <td className="px-4 py-3 font-medium">
                      {item.employee.firstName} {item.employee.lastName}
                      <p className="text-xs font-normal text-slate-500">
                        {item.employee.department?.name ?? item.employee.employeeCode}
                      </p>
                    </td>
                    <td className="px-4 py-3">
                      {item.leaveType.name}
                      {item.isClassificationOverridden && (
                        <p className="text-[10px] font-medium text-amber-700">HR Overridden</p>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      {formatDateShort(item.startDate)}
                      {item.endDate !== item.startDate
                        ? ` to ${formatDateShort(item.endDate)}`
                        : ""}
                    </td>
                    <td className="px-4 py-3">
                      {Number(item.totalDays)}
                      <p className="text-[11px] text-slate-500">
                        P: {Number(item.paidDays)} / U: {Number(item.unpaidDays)}
                      </p>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">{item.reason}</td>
                    <td className="px-4 py-3">
                      <Badge variant={statusVariant(item.status)}>{item.status}</Badge>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="flex justify-end gap-2">
                        {item.employee.id !== user?.employeeId && item.status === "PENDING" && (
                          <>
                            <button
                              type="button"
                              onClick={() => handleAction(item.id, "APPROVED")}
                              className="rounded bg-emerald-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-emerald-700"
                            >
                              Approve
                            </button>
                            <button
                              type="button"
                              onClick={() => handleAction(item.id, "REJECTED")}
                              className="rounded bg-rose-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-rose-700"
                            >
                              Reject
                            </button>
                          </>
                        )}
                        {item.employee.id !== user?.employeeId &&
                          item.status === "CANCELLATION_REQUESTED" && (
                            <>
                              <button
                                type="button"
                                onClick={() => handleAction(item.id, "CANCELLATION_APPROVED")}
                                className="rounded bg-teal-700 px-2.5 py-1 text-xs font-medium text-white"
                              >
                                Approve Cancel
                              </button>
                              <button
                                type="button"
                                onClick={() => handleAction(item.id, "CANCELLATION_REJECTED")}
                                className="rounded border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700"
                              >
                                Keep Leave
                              </button>
                            </>
                          )}
                        {canOverride &&
                          (item.status === "APPROVED" || item.status === "PENDING") && (
                            <button
                              type="button"
                              onClick={() => openOverride(item)}
                              className="rounded border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                            >
                              Override Paid/Unpaid
                            </button>
                          )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {overrideTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-xl">
            <h3 className="text-base font-bold text-slate-900">
              Override Paid / Unpaid Classification
            </h3>
            <p className="mt-1 text-xs text-slate-500">
              {overrideTarget.employee.firstName} {overrideTarget.employee.lastName} · Total:{" "}
              {Number(overrideTarget.totalDays)} day(s)
            </p>
            <form onSubmit={submitOverride} className="mt-4 space-y-3 text-sm">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700">Paid Days</label>
                  <input
                    type="number"
                    step="0.5"
                    min={0}
                    max={Number(overrideTarget.totalDays)}
                    required
                    value={ovPaid}
                    onChange={(e) => {
                      const p = Number(e.target.value);
                      setOvPaid(p);
                      setOvUnpaid(Math.max(0, Number(overrideTarget.totalDays) - p));
                    }}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">Unpaid Days</label>
                  <input
                    type="number"
                    step="0.5"
                    min={0}
                    max={Number(overrideTarget.totalDays)}
                    required
                    value={ovUnpaid}
                    onChange={(e) => setOvUnpaid(Number(e.target.value))}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">
                  Audit Reason *
                </label>
                <input
                  required
                  minLength={5}
                  value={ovReason}
                  onChange={(e) => setOvReason(e.target.value)}
                  placeholder="HR special medical approval / policy exception..."
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setOverrideTarget(null)}
                  className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-teal-700 px-4 py-1.5 text-xs font-medium text-white"
                >
                  Save Override
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
