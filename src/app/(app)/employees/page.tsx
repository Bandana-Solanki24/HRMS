"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Plus, Search } from "lucide-react";
import { useSession } from "@/components/layout/AppShell";
import { apiFetch } from "@/lib/client-api";
import { Badge, statusVariant } from "@/components/ui/Badge";
import { Card } from "@/components/ui/Card";
import { EmptyState, ErrorBanner, LoadingState } from "@/components/ui/StateViews";

interface EmployeeRow {
  id: string;
  employeeCode: string;
  firstName: string;
  lastName: string;
  employmentType: string;
  employmentStatus: string;
  joiningDate: string;
  user: { email: string; isActive: boolean };
  department: { id: string; name: string } | null;
  designation: { id: string; title: string } | null;
  reportingManager: { firstName: string; lastName: string } | null;
}

interface Dept {
  id: string;
  name: string;
}

interface Desig {
  id: string;
  title: string;
}

export default function EmployeesPage() {
  const { user } = useSession();
  const [employees, setEmployees] = useState<EmployeeRow[]>([]);
  const [departments, setDepartments] = useState<Dept[]>([]);
  const [designations, setDesignations] = useState<Desig[]>([]);
  const [search, setSearch] = useState("");
  const [departmentId, setDepartmentId] = useState("");
  const [designationId, setDesignationId] = useState("");
  const [status, setStatus] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const canCreate = user?.permissions.includes("employees.create");

  const loadData = async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams();
      if (search) qs.set("search", search);
      if (departmentId) qs.set("departmentId", departmentId);
      if (designationId) qs.set("designationId", designationId);
      if (status) qs.set("status", status);

      const [emps, depts, desigs] = await Promise.all([
        apiFetch<EmployeeRow[]>(`/api/employees?${qs.toString()}`),
        apiFetch<Dept[]>("/api/departments"),
        apiFetch<Desig[]>("/api/designations"),
      ]);
      setEmployees(emps);
      setDepartments(depts);
      setDesignations(desigs);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load employees");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [departmentId, designationId, status]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Employee Directory</h1>
          <p className="text-xs text-slate-500">
            Centralized employee records scoped to your access level
          </p>
        </div>
        {canCreate && (
          <Link
            href="/employees/new"
            className="inline-flex items-center gap-2 rounded-lg bg-teal-700 px-4 py-2 text-sm font-medium text-white hover:bg-teal-800"
          >
            <Plus className="h-4 w-4" />
            Add Employee
          </Link>
        )}
      </div>

      <ErrorBanner message={error} />

      <Card className="p-4">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            loadData();
          }}
          className="grid gap-3 md:grid-cols-5"
        >
          <div className="relative md:col-span-2">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, ID, or email..."
              className="w-full rounded-lg border border-slate-300 py-2 pl-9 pr-3 text-sm focus:border-teal-600 focus:outline-none"
            />
          </div>

          <select
            value={departmentId}
            onChange={(e) => setDepartmentId(e.target.value)}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          >
            <option value="">All Departments</option>
            {departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>

          <select
            value={designationId}
            onChange={(e) => setDesignationId(e.target.value)}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          >
            <option value="">All Designations</option>
            {designations.map((d) => (
              <option key={d.id} value={d.id}>
                {d.title}
              </option>
            ))}
          </select>

          <div className="flex gap-2">
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              <option value="">All Statuses</option>
              <option value="ACTIVE">Active</option>
              <option value="PROBATION">Probation</option>
              <option value="NOTICE_PERIOD">Notice Period</option>
              <option value="INACTIVE">Inactive</option>
            </select>
            <button
              type="submit"
              className="rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-slate-800"
            >
              Filter
            </button>
          </div>
        </form>
      </Card>

      {loading ? (
        <LoadingState label="Loading employees..." />
      ) : employees.length === 0 ? (
        <EmptyState
          title="No employees found"
          description="Try adjusting your search or filter criteria."
        />
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3">Employee</th>
                  <th className="px-4 py-3">ID</th>
                  <th className="px-4 py-3">Department</th>
                  <th className="px-4 py-3">Designation</th>
                  <th className="px-4 py-3">Reporting Manager</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {employees.map((emp) => (
                  <tr key={emp.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3">
                      <p className="font-medium text-slate-900">
                        {emp.firstName} {emp.lastName}
                      </p>
                      <p className="text-xs text-slate-500">{emp.user.email}</p>
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-700">
                      {emp.employeeCode}
                    </td>
                    <td className="px-4 py-3 text-slate-600">{emp.department?.name ?? "—"}</td>
                    <td className="px-4 py-3 text-slate-600">{emp.designation?.title ?? "—"}</td>
                    <td className="px-4 py-3 text-slate-600">
                      {emp.reportingManager
                        ? `${emp.reportingManager.firstName} ${emp.reportingManager.lastName}`
                        : "—"}
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant={statusVariant(emp.employmentStatus)}>
                        {emp.employmentStatus}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Link
                        href={`/employees/${emp.id}`}
                        className="text-xs font-medium text-teal-700 hover:underline"
                      >
                        View Profile
                      </Link>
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
