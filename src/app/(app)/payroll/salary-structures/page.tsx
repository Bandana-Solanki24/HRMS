"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { apiFetch, formatDateShort, formatINR } from "@/lib/client-api";
import { Badge } from "@/components/ui/Badge";
import { Card, CardHeader } from "@/components/ui/Card";
import { ErrorBanner, LoadingState, SuccessBanner } from "@/components/ui/StateViews";

interface SalaryStructureItem {
  id: string;
  effectiveFrom: string;
  effectiveTo: string | null;
  basicSalary: string | number;
  hra: string | number;
  conveyanceAllowance: string | number;
  medicalAllowance: string | number;
  specialAllowance: string | number;
  otherAllowance: string | number;
  monthlyFixedSalary: string | number;
  additionalAllowances: string | number;
  fixedDeductions: string | number;
  overtimeHourlyRateOverride: string | number | null;
  revisionCalculationMode: string;
  revisionReason: string | null;
  notes: string | null;
  isActive: boolean;
  template: { id: string; name: string } | null;
  createdBy: { email: string };
}

interface SalaryRow {
  employeeId: string;
  employeeCode: string;
  fullName: string;
  department: string;
  designation: string;
  activeStructure: SalaryStructureItem | null;
  revisionHistory: SalaryStructureItem[];
}

interface SalaryTemplateItem {
  id: string;
  name: string;
  description: string | null;
  basicSalary: string | number;
  hra: string | number;
  conveyanceAllowance: string | number;
  medicalAllowance: string | number;
  specialAllowance: string | number;
  otherAllowance: string | number;
  monthlyFixedSalary: string | number;
  additionalAllowances: string | number;
  fixedDeductions: string | number;
}

export default function SalaryStructuresPage() {
  const [rows, setRows] = useState<SalaryRow[]>([]);
  const [templates, setTemplates] = useState<SalaryTemplateItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<SalaryRow | null>(null);
  const [historyRow, setHistoryRow] = useState<SalaryRow | null>(null);
  const [tplOpen, setTplOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [tplForm, setTplForm] = useState({
    name: "",
    description: "",
    basicSalary: 20000,
    hra: 6000,
    specialAllowance: 4000,
    fixedDeductions: 0,
  });

  const [form, setForm] = useState({
    templateId: "",
    effectiveFrom: new Date().toISOString().slice(0, 10),
    basicSalary: 0,
    hra: 0,
    conveyanceAllowance: 0,
    medicalAllowance: 0,
    specialAllowance: 0,
    otherAllowance: 0,
    additionalAllowances: 0,
    fixedDeductions: 0,
    overtimeHourlyRateOverride: "",
    revisionCalculationMode: "PROPORTIONATE",
    revisionReason: "",
    notes: "",
  });

  const loadStructures = async () => {
    setLoading(true);
    try {
      const [data, tpls] = await Promise.all([
        apiFetch<SalaryRow[]>("/api/payroll/salary-structures"),
        apiFetch<SalaryTemplateItem[]>("/api/payroll/templates"),
      ]);
      setRows(data);
      setTemplates(tpls);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load salary structures");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadStructures();
  }, []);

  const openEditor = (row: SalaryRow) => {
    const s = row.activeStructure;
    setEditing(row);
    setForm({
      templateId: s?.template?.id ?? "",
      effectiveFrom: new Date().toISOString().slice(0, 10),
      basicSalary: Number(s?.basicSalary ?? 0),
      hra: Number(s?.hra ?? 0),
      conveyanceAllowance: Number(s?.conveyanceAllowance ?? 0),
      medicalAllowance: Number(s?.medicalAllowance ?? 0),
      specialAllowance: Number(s?.specialAllowance ?? 0),
      otherAllowance: Number(s?.otherAllowance ?? 0),
      additionalAllowances: Number(s?.additionalAllowances ?? 0),
      fixedDeductions: Number(s?.fixedDeductions ?? 0),
      overtimeHourlyRateOverride: s?.overtimeHourlyRateOverride
        ? String(Number(s.overtimeHourlyRateOverride))
        : "",
      revisionCalculationMode: s?.revisionCalculationMode ?? "PROPORTIONATE",
      revisionReason: "",
      notes: s?.notes ?? "",
    });
  };

  const applyTemplate = (tplId: string) => {
    const tpl = templates.find((t) => t.id === tplId);
    if (!tpl) {
      setForm({ ...form, templateId: "" });
      return;
    }
    setForm({
      ...form,
      templateId: tpl.id,
      basicSalary: Number(tpl.basicSalary),
      hra: Number(tpl.hra),
      conveyanceAllowance: Number(tpl.conveyanceAllowance),
      medicalAllowance: Number(tpl.medicalAllowance),
      specialAllowance: Number(tpl.specialAllowance),
      otherAllowance: Number(tpl.otherAllowance),
      additionalAllowances: Number(tpl.additionalAllowances),
      fixedDeductions: Number(tpl.fixedDeductions),
    });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    setError(null);
    setSuccess(null);
    try {
      await apiFetch("/api/payroll/salary-structures", {
        method: "POST",
        body: JSON.stringify({
          employeeId: editing.employeeId,
          templateId: form.templateId || null,
          effectiveFrom: form.effectiveFrom,
          basicSalary: Number(form.basicSalary),
          hra: Number(form.hra),
          conveyanceAllowance: Number(form.conveyanceAllowance),
          medicalAllowance: Number(form.medicalAllowance),
          specialAllowance: Number(form.specialAllowance),
          otherAllowance: Number(form.otherAllowance),
          additionalAllowances: Number(form.additionalAllowances),
          fixedDeductions: Number(form.fixedDeductions),
          overtimeHourlyRateOverride: form.overtimeHourlyRateOverride
            ? Number(form.overtimeHourlyRateOverride)
            : null,
          revisionCalculationMode: form.revisionCalculationMode,
          revisionReason: form.revisionReason || null,
          notes: form.notes || null,
        }),
      });
      setSuccess(`Saved salary revision for ${editing.fullName}. Previous records preserved.`);
      setEditing(null);
      await loadStructures();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save salary structure");
    }
  };

  const handleCreateTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    try {
      await apiFetch("/api/payroll/templates", {
        method: "POST",
        body: JSON.stringify({
          name: tplForm.name,
          description: tplForm.description || null,
          basicSalary: Number(tplForm.basicSalary),
          hra: Number(tplForm.hra),
          specialAllowance: Number(tplForm.specialAllowance),
          fixedDeductions: Number(tplForm.fixedDeductions),
        }),
      });
      setTplOpen(false);
      setTplForm({ ...tplForm, name: "", description: "" });
      setSuccess("Reusable salary template created.");
      await loadStructures();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create template");
    }
  };

  const previewFixedTotal =
    Number(form.basicSalary) +
    Number(form.hra) +
    Number(form.conveyanceAllowance) +
    Number(form.medicalAllowance) +
    Number(form.specialAllowance) +
    Number(form.otherAllowance);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            Salary Templates, Structures & Revisions
          </h1>
          <p className="text-xs text-slate-500">
            Create reusable templates, assign/customize employee salaries, and track effective-dated revisions
          </p>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setTplOpen(true)}
            className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            + New Salary Template
          </button>
          <Link
            href="/payroll"
            className="rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-medium text-white"
          >
            Back to Payroll Runs
          </Link>
        </div>
      </div>

      <ErrorBanner message={error} />
      <SuccessBanner message={success} />

      {templates.length > 0 && (
        <Card>
          <CardHeader title="Reusable Salary Templates" />
          <div className="grid gap-3 p-5 sm:grid-cols-3">
            {templates.map((t) => (
              <div key={t.id} className="rounded-lg border border-slate-200 p-3.5 text-xs">
                <p className="font-semibold text-slate-900">{t.name}</p>
                {t.description && <p className="mt-0.5 text-slate-500">{t.description}</p>}
                <p className="mt-2 text-sm font-bold text-teal-800">
                  {formatINR(t.monthlyFixedSalary)}
                </p>
                <p className="text-[11px] text-slate-500">
                  Basic: {formatINR(t.basicSalary)} · Deductions: {formatINR(t.fixedDeductions)}
                </p>
              </div>
            ))}
          </div>
        </Card>
      )}

      {loading ? (
        <LoadingState />
      ) : (
        <Card className="overflow-hidden">
          <CardHeader title="Employee Compensation & Revisions" />
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3">Employee</th>
                  <th className="px-4 py-3">Template</th>
                  <th className="px-4 py-3 text-right">Monthly Fixed</th>
                  <th className="px-4 py-3 text-right">Fixed Deductions</th>
                  <th className="px-4 py-3">Effective From</th>
                  <th className="px-4 py-3">Revision Mode</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((r) => (
                  <tr key={r.employeeId} className="hover:bg-slate-50">
                    <td className="px-4 py-3">
                      <p className="font-medium text-slate-900">{r.fullName}</p>
                      <p className="text-xs text-slate-500">
                        {r.employeeCode} · {r.department}
                      </p>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">
                      {r.activeStructure?.template?.name ?? "Custom"}
                    </td>
                    <td className="px-4 py-3 text-right font-semibold text-slate-900">
                      {r.activeStructure ? formatINR(r.activeStructure.monthlyFixedSalary) : "Not set"}
                    </td>
                    <td className="px-4 py-3 text-right text-rose-700">
                      {r.activeStructure ? formatINR(r.activeStructure.fixedDeductions) : "—"}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-500">
                      {r.activeStructure ? formatDateShort(r.activeStructure.effectiveFrom) : "—"}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">
                      {r.activeStructure?.revisionCalculationMode ?? "—"}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="flex justify-end gap-3 text-xs font-medium">
                        {r.revisionHistory.length > 0 && (
                          <button
                            type="button"
                            onClick={() => setHistoryRow(r)}
                            className="text-slate-600 hover:underline"
                          >
                            History ({r.revisionHistory.length})
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => openEditor(r)}
                          className="text-teal-700 hover:underline"
                        >
                          {r.activeStructure ? "Revise / Customize" : "Assign Salary"}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {editing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-xl border border-slate-200 bg-white p-6 shadow-xl">
            <h3 className="text-base font-bold text-slate-900">
              {editing.activeStructure ? "Create Salary Revision" : "Assign Salary Structure"} —{" "}
              {editing.fullName}
            </h3>
            <p className="mt-1 text-xs text-slate-500">
              Previous salary records are preserved as historical revisions.
            </p>
            <form onSubmit={handleSave} className="mt-4 grid gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700">
                  Apply Salary Template (optional)
                </label>
                <select
                  value={form.templateId}
                  onChange={(e) => applyTemplate(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                >
                  <option value="">Custom Components</option>
                  {templates.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name} ({formatINR(t.monthlyFixedSalary)})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">Effective From *</label>
                <input
                  type="date"
                  required
                  value={form.effectiveFrom}
                  onChange={(e) => setForm({ ...form, effectiveFrom: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">
                  Mid-Month Revision Calculation Mode
                </label>
                <select
                  value={form.revisionCalculationMode}
                  onChange={(e) =>
                    setForm({ ...form, revisionCalculationMode: e.target.value })
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                >
                  <option value="PROPORTIONATE">Proportionate Split (Old + New)</option>
                  <option value="FULL_MONTH_REVISED">Full Month at Revised Salary</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">Basic Salary (₹)</label>
                <input
                  type="number"
                  min={0}
                  required
                  value={form.basicSalary}
                  onChange={(e) => setForm({ ...form, basicSalary: Number(e.target.value) })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">HRA (₹)</label>
                <input
                  type="number"
                  min={0}
                  value={form.hra}
                  onChange={(e) => setForm({ ...form, hra: Number(e.target.value) })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">
                  Special Allowance (₹)
                </label>
                <input
                  type="number"
                  min={0}
                  value={form.specialAllowance}
                  onChange={(e) => setForm({ ...form, specialAllowance: Number(e.target.value) })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">
                  Conveyance / Medical / Other (₹)
                </label>
                <input
                  type="number"
                  min={0}
                  value={form.otherAllowance}
                  onChange={(e) => setForm({ ...form, otherAllowance: Number(e.target.value) })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">
                  Additional Allowances (₹)
                </label>
                <input
                  type="number"
                  min={0}
                  value={form.additionalAllowances}
                  onChange={(e) =>
                    setForm({ ...form, additionalAllowances: Number(e.target.value) })
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">
                  Fixed Deductions (₹)
                </label>
                <input
                  type="number"
                  min={0}
                  value={form.fixedDeductions}
                  onChange={(e) => setForm({ ...form, fixedDeductions: Number(e.target.value) })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">
                  OT Rate Override (₹/hr optional)
                </label>
                <input
                  type="number"
                  min={0}
                  placeholder="Default 2× normal hourly rate"
                  value={form.overtimeHourlyRateOverride}
                  onChange={(e) =>
                    setForm({ ...form, overtimeHourlyRateOverride: e.target.value })
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">Revision Reason</label>
                <input
                  placeholder="Annual appraisal / promotion / correction"
                  value={form.revisionReason}
                  onChange={(e) => setForm({ ...form, revisionReason: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                />
              </div>
              <div className="sm:col-span-2 rounded-lg bg-slate-50 p-3 text-xs">
                Computed Monthly Fixed Salary:{" "}
                <span className="font-bold text-slate-900">{formatINR(previewFixedTotal)}</span>
              </div>
              <div className="sm:col-span-2 flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditing(null)}
                  className="rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-medium text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-teal-700 px-4 py-2 text-xs font-medium text-white hover:bg-teal-800"
                >
                  Save Revision
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {historyRow && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="max-h-[85vh] w-full max-w-xl overflow-y-auto rounded-xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-base font-bold text-slate-900">
                Salary Revision History — {historyRow.fullName}
              </h3>
              <button
                type="button"
                onClick={() => setHistoryRow(null)}
                className="rounded border border-slate-200 px-2.5 py-1 text-xs"
              >
                Close
              </button>
            </div>
            <div className="mt-4 divide-y divide-slate-100">
              {historyRow.revisionHistory.map((rev) => (
                <div key={rev.id} className="py-3 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-slate-900">
                      {formatINR(rev.monthlyFixedSalary)} / month
                    </span>
                    <Badge variant={rev.isActive ? "success" : "neutral"}>
                      {rev.isActive ? "ACTIVE" : "HISTORICAL"}
                    </Badge>
                  </div>
                  <p className="mt-1 text-slate-500">
                    Effective: {formatDateShort(rev.effectiveFrom)}
                    {rev.effectiveTo ? ` to ${formatDateShort(rev.effectiveTo)}` : ""} · Mode:{" "}
                    {rev.revisionCalculationMode}
                  </p>
                  {rev.revisionReason && (
                    <p className="mt-0.5 text-slate-700">Reason: {rev.revisionReason}</p>
                  )}
                  <p className="mt-0.5 text-[11px] text-slate-400">
                    Created by {rev.createdBy.email}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {tplOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-xl">
            <h3 className="text-base font-bold text-slate-900">Create Reusable Salary Template</h3>
            <form onSubmit={handleCreateTemplate} className="mt-4 grid gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700">Template Name *</label>
                <input
                  required
                  placeholder="Senior Engineer Grade A"
                  value={tplForm.name}
                  onChange={(e) => setTplForm({ ...tplForm, name: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">Basic (₹)</label>
                <input
                  type="number"
                  min={0}
                  required
                  value={tplForm.basicSalary}
                  onChange={(e) => setTplForm({ ...tplForm, basicSalary: Number(e.target.value) })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">HRA (₹)</label>
                <input
                  type="number"
                  min={0}
                  value={tplForm.hra}
                  onChange={(e) => setTplForm({ ...tplForm, hra: Number(e.target.value) })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">
                  Special Allowance (₹)
                </label>
                <input
                  type="number"
                  min={0}
                  value={tplForm.specialAllowance}
                  onChange={(e) =>
                    setTplForm({ ...tplForm, specialAllowance: Number(e.target.value) })
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">
                  Fixed Deductions (₹)
                </label>
                <input
                  type="number"
                  min={0}
                  value={tplForm.fixedDeductions}
                  onChange={(e) =>
                    setTplForm({ ...tplForm, fixedDeductions: Number(e.target.value) })
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                />
              </div>
              <div className="sm:col-span-2 flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setTplOpen(false)}
                  className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-teal-700 px-4 py-1.5 text-xs font-medium text-white"
                >
                  Save Template
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
