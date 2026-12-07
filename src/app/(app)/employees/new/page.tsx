"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { apiFetch } from "@/lib/client-api";
import { Card, CardHeader } from "@/components/ui/Card";
import { ErrorBanner } from "@/components/ui/StateViews";

interface OptionItem {
  id: string;
  name?: string;
  title?: string;
  firstName?: string;
  lastName?: string;
  employeeCode?: string;
}

const ALL_ROLES = [
  "EMPLOYEE",
  "REPORTING_MANAGER",
  "PROJECT_MANAGER",
  "HR_ADMIN",
  "SUPER_ADMIN",
];

export default function NewEmployeePage() {
  const router = useRouter();
  const [departments, setDepartments] = useState<OptionItem[]>([]);
  const [designations, setDesignations] = useState<OptionItem[]>([]);
  const [shifts, setShifts] = useState<OptionItem[]>([]);
  const [managers, setManagers] = useState<OptionItem[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [form, setForm] = useState({
    employeeCode: "",
    firstName: "",
    lastName: "",
    email: "",
    password: "",
    phone: "",
    dob: "",
    departmentId: "",
    designationId: "",
    shiftId: "",
    reportingManagerId: "",
    projectManagerId: "",
    employmentType: "FULL_TIME",
    employmentStatus: "PROBATION",
    joiningDate: new Date().toISOString().slice(0, 10),
    probationStartDate: new Date().toISOString().slice(0, 10),
    probationEndDate: "",
    roles: ["EMPLOYEE"],
  });

  useEffect(() => {
    Promise.all([
      apiFetch<OptionItem[]>("/api/departments"),
      apiFetch<OptionItem[]>("/api/designations"),
      apiFetch<OptionItem[]>("/api/shifts"),
      apiFetch<OptionItem[]>("/api/employees"),
    ])
      .then(([depts, desigs, sfts, emps]) => {
        setDepartments(depts);
        setDesignations(desigs);
        setShifts(sfts);
        setManagers(emps);
      })
      .catch(() => {});
  }, []);

  const toggleRole = (role: string) => {
    setForm((prev) => {
      const exists = prev.roles.includes(role);
      const next = exists ? prev.roles.filter((r) => r !== role) : [...prev.roles, role];
      return { ...prev, roles: next.length > 0 ? next : ["EMPLOYEE"] };
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const created = await apiFetch<{ id: string }>("/api/employees", {
        method: "POST",
        body: JSON.stringify(form),
      });
      router.push(`/employees/${created.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create employee");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Onboard New Employee</h1>
          <p className="text-xs text-slate-500">
            Creates employee profile, login credentials, roles, and initial leave balances
          </p>
        </div>
        <Link href="/employees" className="text-xs font-medium text-slate-600 hover:underline">
          Back to Directory
        </Link>
      </div>

      <ErrorBanner message={error} />

      <form onSubmit={handleSubmit} className="space-y-6">
        <Card>
          <CardHeader title="Account & Personal Details" />
          <div className="grid gap-4 p-5 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-slate-700">Employee ID *</label>
              <input
                required
                value={form.employeeCode}
                onChange={(e) => setForm({ ...form, employeeCode: e.target.value })}
                placeholder="SFT-007"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Company Email *</label>
              <input
                type="email"
                required
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                placeholder="name@softrica.in"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">First Name *</label>
              <input
                required
                value={form.firstName}
                onChange={(e) => setForm({ ...form, firstName: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Last Name *</label>
              <input
                required
                value={form.lastName}
                onChange={(e) => setForm({ ...form, lastName: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Initial Password *</label>
              <input
                type="password"
                required
                minLength={8}
                value={form.password}
                onChange={(e) => setForm({ ...form, password: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Contact Number</label>
              <input
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>
        </Card>

        <Card>
          <CardHeader title="Professional & Reporting Structure" />
          <div className="grid gap-4 p-5 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-slate-700">Department</label>
              <select
                value={form.departmentId}
                onChange={(e) => setForm({ ...form, departmentId: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="">Select department</option>
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Designation</label>
              <select
                value={form.designationId}
                onChange={(e) => setForm({ ...form, designationId: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="">Select designation</option>
                {designations.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.title}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Reporting Manager</label>
              <select
                value={form.reportingManagerId}
                onChange={(e) => setForm({ ...form, reportingManagerId: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="">None</option>
                {managers.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.firstName} {m.lastName} ({m.employeeCode})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Project Manager</label>
              <select
                value={form.projectManagerId}
                onChange={(e) => setForm({ ...form, projectManagerId: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="">None</option>
                {managers.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.firstName} {m.lastName} ({m.employeeCode})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Work Shift</label>
              <select
                value={form.shiftId}
                onChange={(e) => setForm({ ...form, shiftId: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="">Company Default</option>
                {shifts.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Joining Date *</label>
              <input
                type="date"
                required
                value={form.joiningDate}
                onChange={(e) => setForm({ ...form, joiningDate: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Employment Type</label>
              <select
                value={form.employmentType}
                onChange={(e) => setForm({ ...form, employmentType: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="FULL_TIME">Full Time</option>
                <option value="PART_TIME">Part Time</option>
                <option value="INTERN">Intern</option>
                <option value="CONTRACT">Contract</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Status</label>
              <select
                value={form.employmentStatus}
                onChange={(e) => setForm({ ...form, employmentStatus: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="PROBATION">Probation</option>
                <option value="ACTIVE">Active</option>
              </select>
            </div>
          </div>
        </Card>

        <Card>
          <CardHeader
            title="Role Assignment"
            subtitle="Multiple roles can coexist on a single employee account"
          />
          <div className="flex flex-wrap gap-3 p-5">
            {ALL_ROLES.map((role) => (
              <label
                key={role}
                className="flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700"
              >
                <input
                  type="checkbox"
                  checked={form.roles.includes(role)}
                  onChange={() => toggleRole(role)}
                />
                {role.replace("_", " ")}
              </label>
            ))}
          </div>
        </Card>

        <div className="flex justify-end gap-3">
          <Link
            href="/employees"
            className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700"
          >
            Cancel
          </Link>
          <button
            type="submit"
            disabled={submitting}
            className="rounded-lg bg-teal-700 px-5 py-2 text-sm font-medium text-white hover:bg-teal-800 disabled:opacity-60"
          >
            {submitting ? "Creating..." : "Create Employee"}
          </button>
        </div>
      </form>
    </div>
  );
}
