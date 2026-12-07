"use client";

import React, { useEffect, useState } from "react";
import { Download } from "lucide-react";
import { useSession } from "@/components/layout/AppShell";
import { apiFetch } from "@/lib/client-api";
import { Card } from "@/components/ui/Card";
import { EmptyState, ErrorBanner, LoadingState } from "@/components/ui/StateViews";

interface Dept {
  id: string;
  name: string;
}

export default function ReportsPage() {
  const { user } = useSession();
  const [reportType, setReportType] = useState<"attendance" | "leave" | "employees" | "payroll">(
    "attendance"
  );
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [year, setYear] = useState(new Date().getUTCFullYear());
  const [month, setMonth] = useState(new Date().getUTCMonth() + 1);
  const [departmentId, setDepartmentId] = useState("");
  const [departments, setDepartments] = useState<Dept[]>([]);
  const [rows, setRows] = useState<Record<string, unknown>[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const canPayroll = user?.permissions.some((p) =>
    ["payroll.read.all", "payroll.manage", "reports.payroll"].includes(p)
  );

  const buildQuery = (format?: "csv") => {
    const qs = new URLSearchParams({ type: reportType });
    if (reportType === "payroll") {
      qs.set("year", String(year));
      qs.set("month", String(month));
    } else {
      if (startDate) qs.set("startDate", startDate);
      if (endDate) qs.set("endDate", endDate);
    }
    if (departmentId) qs.set("departmentId", departmentId);
    if (format) qs.set("format", format);
    return qs.toString();
  };

  const loadReport = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiFetch<Record<string, unknown>[]>(`/api/reports/export?${buildQuery()}`);
      setRows(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load report");
      setRows([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    apiFetch<Dept[]>("/api/departments").then(setDepartments).catch(() => {});
  }, []);

  useEffect(() => {
    loadReport();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reportType]);

  const columns = rows.length > 0 ? Object.keys(rows[0]) : [];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">HR & Operations Reports</h1>
          <p className="text-xs text-slate-500">
            Role-scoped attendance, leave, and directory summaries with CSV export
          </p>
        </div>
        <a
          href={`/api/reports/export?${buildQuery("csv")}`}
          className="inline-flex items-center gap-2 rounded-lg bg-teal-700 px-4 py-2 text-xs font-medium text-white hover:bg-teal-800"
        >
          <Download className="h-4 w-4" />
          Export CSV
        </a>
      </div>

      <ErrorBanner message={error} />

      <Card className="p-4">
        <div className="grid gap-3 md:grid-cols-5">
          <div>
            <label className="block text-xs font-medium text-slate-700">Report</label>
            <select
              value={reportType}
              onChange={(e) =>
                setReportType(e.target.value as "attendance" | "leave" | "employees" | "payroll")
              }
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              <option value="attendance">Attendance Report</option>
              <option value="leave">Leave Report</option>
              <option value="employees">Employee Directory</option>
              {canPayroll && <option value="payroll">Monthly Payroll Report</option>}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700">Department</label>
            <select
              value={departmentId}
              onChange={(e) => setDepartmentId(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              <option value="">All Departments</option>
              {departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </div>
          {reportType === "payroll" ? (
            <>
              <div>
                <label className="block text-xs font-medium text-slate-700">Month</label>
                <input
                  type="number"
                  min={1}
                  max={12}
                  value={month}
                  onChange={(e) => setMonth(Number(e.target.value))}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">Year</label>
                <input
                  type="number"
                  min={2020}
                  max={2100}
                  value={year}
                  onChange={(e) => setYear(Number(e.target.value))}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            </>
          ) : (
            <>
              <div>
                <label className="block text-xs font-medium text-slate-700">Start Date</label>
                <input
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">End Date</label>
                <input
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            </>
          )}
          <div className="flex items-end">
            <button
              type="button"
              onClick={loadReport}
              className="w-full rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800"
            >
              Run Report
            </button>
          </div>
        </div>
      </Card>

      {loading ? (
        <LoadingState />
      ) : rows.length === 0 ? (
        <EmptyState title="No rows matched" description="Try broadening your filters." />
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 font-semibold uppercase text-slate-500">
                <tr>
                  {columns.map((c) => (
                    <th key={c} className="px-4 py-3 whitespace-nowrap">
                      {c}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((row, idx) => (
                  <tr key={idx} className="hover:bg-slate-50">
                    {columns.map((c) => (
                      <td key={c} className="px-4 py-2.5 whitespace-nowrap text-slate-700">
                        {String(row[c] ?? "")}
                      </td>
                    ))}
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
