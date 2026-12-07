"use client";

import React, { useEffect, useState } from "react";
import { useSession } from "@/components/layout/AppShell";
import { apiFetch } from "@/lib/client-api";
import { Badge } from "@/components/ui/Badge";
import { Card, CardHeader } from "@/components/ui/Card";
import { ErrorBanner, LoadingState, SuccessBanner } from "@/components/ui/StateViews";

interface CompanySettingsData {
  companyName: string;
  timezone: string;
  workingDaysJson: number[];
  gracePeriodMinutes: number;
  earlyDepartureGraceMinutes: number;
  lateDeductionAmount: string | number;
  earlyDepartureDeductionAmount: string | number;
  allowExcessLeaveAsUnpaid: boolean;
  wfhEnabled: boolean;
  halfDayThresholdHours: string | number;
  fullDayThresholdHours: string | number;
  overtimeThresholdMins: number;
  overtimeRateMode: "MULTIPLIER" | "FIXED_HOURLY";
  overtimeMultiplier: string | number;
  overtimeFixedHourlyRate: string | number;
}

interface Dept {
  id: string;
  name: string;
  code: string;
  defaultShift: { id: string; name: string; startTime: string; endTime: string } | null;
  _count: { employees: number };
}

interface EmployeeLite {
  id: string;
  employeeCode: string;
  firstName: string;
  lastName: string;
  shift: { id: string; name: string } | null;
}

interface ShiftItem {
  id: string;
  name: string;
  startTime: string;
  endTime: string;
  breakDurationMinutes: number;
  regularWorkingHours: string | number;
  graceMinutes: number;
  isDefault: boolean;
}

interface HolidayItem {
  id: string;
  name: string;
  holidayDate: string;
  dayType: string;
}

interface AuditLogItem {
  id: string;
  action: string;
  entityType: string;
  entityId: string | null;
  createdAt: string;
  actor: { email: string } | null;
}

interface RoleUserRow {
  id: string;
  email: string;
  isActive: boolean;
  employee: { employeeCode: string; firstName: string; lastName: string } | null;
  userRoles: { role: { code: string; name: string } }[];
}

const WEEKDAYS = [
  { val: 1, label: "Mon" },
  { val: 2, label: "Tue" },
  { val: 3, label: "Wed" },
  { val: 4, label: "Thu" },
  { val: 5, label: "Fri" },
  { val: 6, label: "Sat" },
  { val: 0, label: "Sun" },
];

export default function SettingsPage() {
  const { user } = useSession();
  const [tab, setTab] = useState<"company" | "org" | "leaves" | "roles" | "audit">("company");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [company, setCompany] = useState<CompanySettingsData | null>(null);
  const [departments, setDepartments] = useState<Dept[]>([]);
  const [employees, setEmployees] = useState<EmployeeLite[]>([]);
  const [shifts, setShifts] = useState<ShiftItem[]>([]);
  const [holidays, setHolidays] = useState<HolidayItem[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogItem[]>([]);
  const [roleUsers, setRoleUsers] = useState<RoleUserRow[]>([]);

  const [newDeptName, setNewDeptName] = useState("");
  const [newDeptCode, setNewDeptCode] = useState("");
  const [newHolidayName, setNewHolidayName] = useState("");
  const [newHolidayDate, setNewHolidayDate] = useState("");
  const [newHolidayType, setNewHolidayType] = useState("PUBLIC_HOLIDAY");

  // New Shift form
  const [shiftForm, setShiftForm] = useState({
    name: "",
    startTime: "09:30",
    endTime: "18:30",
    breakDurationMinutes: 60,
    regularWorkingHours: 9,
    graceMinutes: 10,
    effectiveFrom: new Date().toISOString().slice(0, 10),
    workingDaysJson: [1, 2, 3, 4, 5],
    isDefault: false,
  });

  // Shift Assignment form
  const [assignType, setAssignType] = useState<"DEPARTMENT" | "EMPLOYEE">("DEPARTMENT");
  const [assignTargetId, setAssignTargetId] = useState("");
  const [assignShiftId, setAssignShiftId] = useState("");
  const [assignEffective, setAssignEffective] = useState(new Date().toISOString().slice(0, 10));

  const isSuperAdmin = user?.permissions.includes("roles.manage");
  const canUpdateCompany = user?.permissions.includes("company_settings.update");

  const loadAll = async () => {
    setLoading(true);
    setError(null);
    try {
      const [comp, depts, sfts, hols, emps] = await Promise.all([
        apiFetch<CompanySettingsData>("/api/settings/company").catch(() => null),
        apiFetch<Dept[]>("/api/departments"),
        apiFetch<ShiftItem[]>("/api/shifts"),
        apiFetch<HolidayItem[]>("/api/holidays"),
        apiFetch<EmployeeLite[]>("/api/employees").catch(() => []),
      ]);
      setCompany(comp);
      setDepartments(depts);
      setShifts(sfts);
      setHolidays(hols);
      setEmployees(emps);
      if (!assignTargetId && depts.length > 0) setAssignTargetId(depts[0].id);
      if (!assignShiftId && sfts.length > 0) setAssignShiftId(sfts[0].id);

      if (user?.permissions.includes("audit_logs.read")) {
        apiFetch<AuditLogItem[]>("/api/audit-logs").then(setAuditLogs).catch(() => {});
      }
      if (isSuperAdmin) {
        apiFetch<{ users: RoleUserRow[] }>("/api/settings/roles")
          .then((d) => setRoleUsers(d.users))
          .catch(() => {});
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load settings");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (user) loadAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  const saveCompany = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!company) return;
    setError(null);
    setSuccess(null);
    try {
      await apiFetch("/api/settings/company", {
        method: "PATCH",
        body: JSON.stringify({
          companyName: company.companyName,
          timezone: company.timezone,
          workingDaysJson: company.workingDaysJson,
          gracePeriodMinutes: Number(company.gracePeriodMinutes),
          earlyDepartureGraceMinutes: Number(company.earlyDepartureGraceMinutes),
          lateDeductionAmount: Number(company.lateDeductionAmount),
          earlyDepartureDeductionAmount: Number(company.earlyDepartureDeductionAmount),
          allowExcessLeaveAsUnpaid: company.allowExcessLeaveAsUnpaid,
          wfhEnabled: company.wfhEnabled,
          halfDayThresholdHours: Number(company.halfDayThresholdHours),
          fullDayThresholdHours: Number(company.fullDayThresholdHours),
          overtimeThresholdMins: Number(company.overtimeThresholdMins),
          overtimeRateMode: company.overtimeRateMode,
          overtimeMultiplier: Number(company.overtimeMultiplier),
          overtimeFixedHourlyRate: Number(company.overtimeFixedHourlyRate),
        }),
      });
      setSuccess("Company, deduction, and overtime policy settings updated.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update settings");
    }
  };

  const toggleCompanyWorkingDay = (wd: number) => {
    if (!company) return;
    const current = Array.isArray(company.workingDaysJson) ? company.workingDaysJson : [1, 2, 3, 4, 5];
    const next = current.includes(wd) ? current.filter((d) => d !== wd) : [...current, wd];
    if (next.length === 0) return;
    setCompany({ ...company, workingDaysJson: next });
  };

  const addDepartment = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await apiFetch("/api/departments", {
        method: "POST",
        body: JSON.stringify({ name: newDeptName, code: newDeptCode }),
      });
      setNewDeptName("");
      setNewDeptCode("");
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create department");
    }
  };

  const addShift = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    try {
      await apiFetch("/api/shifts", {
        method: "POST",
        body: JSON.stringify({
          ...shiftForm,
          breakDurationMinutes: Number(shiftForm.breakDurationMinutes),
          regularWorkingHours: Number(shiftForm.regularWorkingHours),
          graceMinutes: Number(shiftForm.graceMinutes),
        }),
      });
      setShiftForm({ ...shiftForm, name: "" });
      setSuccess("Shift created.");
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create shift");
    }
  };

  const assignShift = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    try {
      await apiFetch("/api/shifts/assign", {
        method: "POST",
        body: JSON.stringify({
          targetType: assignType,
          targetId: assignTargetId,
          shiftId: assignShiftId || null,
          effectiveFrom: assignEffective,
        }),
      });
      setSuccess(`Shift assigned at ${assignType.toLowerCase()} level.`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to assign shift");
    }
  };

  const addHoliday = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await apiFetch("/api/holidays", {
        method: "POST",
        body: JSON.stringify({
          name: newHolidayName,
          holidayDate: newHolidayDate,
          dayType: newHolidayType,
        }),
      });
      setNewHolidayName("");
      setNewHolidayDate("");
      setSuccess("Calendar entry added.");
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to add calendar entry");
    }
  };

  const toggleUserRole = async (targetUser: RoleUserRow, roleCode: string) => {
    const current = targetUser.userRoles.map((r) => r.role.code);
    const next = current.includes(roleCode)
      ? current.filter((c) => c !== roleCode)
      : [...current, roleCode];
    setError(null);
    try {
      await apiFetch("/api/settings/roles", {
        method: "PATCH",
        body: JSON.stringify({ userId: targetUser.id, roles: next.length ? next : ["EMPLOYEE"] }),
      });
      setSuccess(`Updated roles for ${targetUser.email}.`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update roles");
    }
  };

  if (loading) return <LoadingState label="Loading settings..." />;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-slate-900">System, Shifts & Working Calendar Settings</h1>
        <p className="text-xs text-slate-500">
          Configure company policies, late/early deductions, shifts (Company/Dept/Employee), working calendar, roles, and audit logs
        </p>
      </div>

      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
        {[
          { id: "company", label: "Policies, Deductions & OT" },
          { id: "org", label: "Departments & Shifts" },
          { id: "leaves", label: "Working Calendar & Holidays" },
          ...(isSuperAdmin ? [{ id: "roles", label: "Roles & Access" }] : []),
          { id: "audit", label: "Audit Logs" },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id as typeof tab)}
            className={`rounded-lg px-3.5 py-1.5 text-xs font-medium ${
              tab === t.id ? "bg-slate-900 text-white" : "bg-white text-slate-700 border border-slate-200"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <ErrorBanner message={error} />
      <SuccessBanner message={success} />

      {tab === "company" && company && (
        <Card>
          <CardHeader title="Company, Grace Periods, Deductions & Overtime Policies" />
          <form onSubmit={saveCompany} className="grid gap-4 p-5 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-slate-700">Company Name</label>
              <input
                disabled={!canUpdateCompany}
                value={company.companyName}
                onChange={(e) => setCompany({ ...company, companyName: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-50"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Timezone</label>
              <input
                disabled={!canUpdateCompany}
                value={company.timezone}
                onChange={(e) => setCompany({ ...company, timezone: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-50"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700">
                Company Default Working Days (Weekly Offs are unselected days)
              </label>
              <div className="mt-1.5 flex flex-wrap gap-2">
                {WEEKDAYS.map((wd) => {
                  const active = (company.workingDaysJson ?? [1, 2, 3, 4, 5]).includes(wd.val);
                  return (
                    <button
                      key={wd.val}
                      type="button"
                      disabled={!canUpdateCompany}
                      onClick={() => toggleCompanyWorkingDay(wd.val)}
                      className={`rounded-lg border px-3 py-1.5 text-xs font-medium ${
                        active
                          ? "border-teal-700 bg-teal-700 text-white"
                          : "border-slate-300 bg-white text-slate-600"
                      }`}
                    >
                      {wd.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700">
                Late Arrival Grace Period (minutes)
              </label>
              <input
                type="number"
                disabled={!canUpdateCompany}
                value={company.gracePeriodMinutes}
                onChange={(e) =>
                  setCompany({ ...company, gracePeriodMinutes: Number(e.target.value) })
                }
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">
                Fixed Deduction Per Late Arrival (₹)
              </label>
              <input
                type="number"
                min={0}
                disabled={!canUpdateCompany}
                value={company.lateDeductionAmount}
                onChange={(e) => setCompany({ ...company, lateDeductionAmount: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700">
                Early Departure Grace Period (minutes)
              </label>
              <input
                type="number"
                disabled={!canUpdateCompany}
                value={company.earlyDepartureGraceMinutes}
                onChange={(e) =>
                  setCompany({ ...company, earlyDepartureGraceMinutes: Number(e.target.value) })
                }
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">
                Fixed Deduction Per Early Departure (₹)
              </label>
              <input
                type="number"
                min={0}
                disabled={!canUpdateCompany}
                value={company.earlyDepartureDeductionAmount}
                onChange={(e) =>
                  setCompany({ ...company, earlyDepartureDeductionAmount: e.target.value })
                }
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700">
                Overtime Detection Threshold (minutes after shift end)
              </label>
              <input
                type="number"
                disabled={!canUpdateCompany}
                value={company.overtimeThresholdMins}
                onChange={(e) =>
                  setCompany({ ...company, overtimeThresholdMins: Number(e.target.value) })
                }
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Overtime Rate Policy</label>
              <select
                disabled={!canUpdateCompany}
                value={company.overtimeRateMode}
                onChange={(e) =>
                  setCompany({
                    ...company,
                    overtimeRateMode: e.target.value as "MULTIPLIER" | "FIXED_HOURLY",
                  })
                }
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="MULTIPLIER">Normal Hourly Rate × Multiplier (Default 2×)</option>
                <option value="FIXED_HOURLY">Fixed Hourly Rate (INR)</option>
              </select>
            </div>

            {company.overtimeRateMode === "MULTIPLIER" ? (
              <div>
                <label className="block text-xs font-medium text-slate-700">
                  Overtime Multiplier (e.g. 2.0)
                </label>
                <input
                  type="number"
                  step="0.1"
                  min={0.5}
                  max={5}
                  disabled={!canUpdateCompany}
                  value={company.overtimeMultiplier}
                  onChange={(e) => setCompany({ ...company, overtimeMultiplier: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            ) : (
              <div>
                <label className="block text-xs font-medium text-slate-700">
                  Fixed Overtime Hourly Rate (INR)
                </label>
                <input
                  type="number"
                  min={0}
                  disabled={!canUpdateCompany}
                  value={company.overtimeFixedHourlyRate}
                  onChange={(e) =>
                    setCompany({ ...company, overtimeFixedHourlyRate: e.target.value })
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            )}

            <div className="sm:col-span-2 flex flex-wrap gap-6 pt-2">
              <label className="flex items-center gap-2 text-sm text-slate-700">
                <input
                  type="checkbox"
                  disabled={!canUpdateCompany}
                  checked={company.wfhEnabled}
                  onChange={(e) => setCompany({ ...company, wfhEnabled: e.target.checked })}
                />
                Enable Work From Home (WFH) Check-In
              </label>
              <label className="flex items-center gap-2 text-sm text-slate-700">
                <input
                  type="checkbox"
                  disabled={!canUpdateCompany}
                  checked={company.allowExcessLeaveAsUnpaid}
                  onChange={(e) =>
                    setCompany({ ...company, allowExcessLeaveAsUnpaid: e.target.checked })
                  }
                />
                Auto-treat excess leave beyond paid balance as Unpaid Leave
              </label>
            </div>

            {canUpdateCompany && (
              <div className="sm:col-span-2 flex justify-end">
                <button
                  type="submit"
                  className="rounded-lg bg-teal-700 px-4 py-2 text-sm font-medium text-white"
                >
                  Save Policy Settings
                </button>
              </div>
            )}
          </form>
        </Card>
      )}

      {tab === "org" && (
        <div className="space-y-6">
          <div className="grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader title="Create Shift" />
              <form onSubmit={addShift} className="grid gap-3 p-5 text-sm sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700">Shift Name *</label>
                  <input
                    required
                    placeholder="Morning Shift / Night Shift"
                    value={shiftForm.name}
                    onChange={(e) => setShiftForm({ ...shiftForm, name: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">Start Time</label>
                  <input
                    type="time"
                    required
                    value={shiftForm.startTime}
                    onChange={(e) => setShiftForm({ ...shiftForm, startTime: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">End Time</label>
                  <input
                    type="time"
                    required
                    value={shiftForm.endTime}
                    onChange={(e) => setShiftForm({ ...shiftForm, endTime: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    Break Duration (mins)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={shiftForm.breakDurationMinutes}
                    onChange={(e) =>
                      setShiftForm({ ...shiftForm, breakDurationMinutes: Number(e.target.value) })
                    }
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    Regular Working Hours
                  </label>
                  <input
                    type="number"
                    step="0.5"
                    min={1}
                    value={shiftForm.regularWorkingHours}
                    onChange={(e) =>
                      setShiftForm({ ...shiftForm, regularWorkingHours: Number(e.target.value) })
                    }
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">Effective Date</label>
                  <input
                    type="date"
                    value={shiftForm.effectiveFrom}
                    onChange={(e) => setShiftForm({ ...shiftForm, effectiveFrom: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                  />
                </div>
                <div className="flex items-end pb-1">
                  <label className="flex items-center gap-2 text-xs text-slate-700">
                    <input
                      type="checkbox"
                      checked={shiftForm.isDefault}
                      onChange={(e) => setShiftForm({ ...shiftForm, isDefault: e.target.checked })}
                    />
                    Company Default Shift
                  </label>
                </div>
                <div className="sm:col-span-2 flex justify-end">
                  <button
                    type="submit"
                    className="rounded-lg bg-teal-700 px-4 py-1.5 text-xs font-medium text-white"
                  >
                    Create Shift
                  </button>
                </div>
              </form>
            </Card>

            <Card>
              <CardHeader
                title="Assign Shift (Individual > Department > Company)"
                subtitle="Configure department-level or individual employee shifts with effective dates"
              />
              <form onSubmit={assignShift} className="space-y-3 p-5 text-sm">
                <div>
                  <label className="block text-xs font-medium text-slate-700">Assignment Level</label>
                  <select
                    value={assignType}
                    onChange={(e) => {
                      const t = e.target.value as "DEPARTMENT" | "EMPLOYEE";
                      setAssignType(t);
                      setAssignTargetId(
                        t === "DEPARTMENT" ? departments[0]?.id ?? "" : employees[0]?.id ?? ""
                      );
                    }}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                  >
                    <option value="DEPARTMENT">Department Shift</option>
                    <option value="EMPLOYEE">Individual Employee Shift</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    {assignType === "DEPARTMENT" ? "Select Department" : "Select Employee"}
                  </label>
                  <select
                    required
                    value={assignTargetId}
                    onChange={(e) => setAssignTargetId(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                  >
                    {assignType === "DEPARTMENT"
                      ? departments.map((d) => (
                          <option key={d.id} value={d.id}>
                            {d.name} ({d.defaultShift?.name ?? "Company Default"})
                          </option>
                        ))
                      : employees.map((e) => (
                          <option key={e.id} value={e.id}>
                            {e.firstName} {e.lastName} ({e.employeeCode})
                          </option>
                        ))}
                  </select>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700">Shift</label>
                    <select
                      value={assignShiftId}
                      onChange={(e) => setAssignShiftId(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                    >
                      <option value="">Inherit Fallback</option>
                      {shifts.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name} ({s.startTime}-{s.endTime})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700">
                      Effective From
                    </label>
                    <input
                      type="date"
                      value={assignEffective}
                      onChange={(e) => setAssignEffective(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                    />
                  </div>
                </div>
                <div className="flex justify-end">
                  <button
                    type="submit"
                    className="rounded-lg bg-slate-900 px-4 py-1.5 text-xs font-medium text-white"
                  >
                    Save Shift Assignment
                  </button>
                </div>
              </form>
            </Card>
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader title="Departments" />
              <div className="p-5 space-y-4">
                <form onSubmit={addDepartment} className="flex gap-2">
                  <input
                    required
                    placeholder="Name (e.g. Finance)"
                    value={newDeptName}
                    onChange={(e) => setNewDeptName(e.target.value)}
                    className="flex-1 rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                  />
                  <input
                    required
                    placeholder="Code (FIN)"
                    value={newDeptCode}
                    onChange={(e) => setNewDeptCode(e.target.value)}
                    className="w-24 rounded-lg border border-slate-300 px-3 py-1.5 text-sm uppercase"
                  />
                  <button
                    type="submit"
                    className="rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-medium text-white"
                  >
                    Add
                  </button>
                </form>
                <div className="divide-y divide-slate-100">
                  {departments.map((d) => (
                    <div key={d.id} className="flex items-center justify-between py-2.5 text-sm">
                      <div>
                        <span>
                          {d.name}{" "}
                          <span className="font-mono text-xs text-slate-400">({d.code})</span>
                        </span>
                        <p className="text-[11px] text-slate-500">
                          Shift: {d.defaultShift?.name ?? "Company Default"}
                        </p>
                      </div>
                      <span className="text-xs text-slate-500">{d._count.employees} employees</span>
                    </div>
                  ))}
                </div>
              </div>
            </Card>

            <Card>
              <CardHeader title="Configured Shifts" />
              <div className="divide-y divide-slate-100 px-5">
                {shifts.map((s) => (
                  <div key={s.id} className="flex items-center justify-between py-3 text-sm">
                    <div>
                      <p className="font-medium text-slate-900">{s.name}</p>
                      <p className="text-xs text-slate-500">
                        {s.startTime} - {s.endTime} · Break: {s.breakDurationMinutes}m · Regular:{" "}
                        {Number(s.regularWorkingHours)}h · Grace: {s.graceMinutes}m
                      </p>
                    </div>
                    {s.isDefault && <Badge variant="info">Default</Badge>}
                  </div>
                ))}
              </div>
            </Card>
          </div>
        </div>
      )}

      {tab === "leaves" && (
        <Card>
          <CardHeader
            title="Company Working Calendar (Public Holidays, Company Holidays & Special Working Days)"
            subtitle="Special Working Days add to monthly working days; Holidays are excluded from working-day denominator"
          />
          <div className="p-5 space-y-4">
            <form onSubmit={addHoliday} className="flex flex-wrap gap-2">
              <input
                required
                placeholder="Holiday or Special Working Day Name"
                value={newHolidayName}
                onChange={(e) => setNewHolidayName(e.target.value)}
                className="flex-1 rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
              />
              <select
                value={newHolidayType}
                onChange={(e) => setNewHolidayType(e.target.value)}
                className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
              >
                <option value="PUBLIC_HOLIDAY">Public Holiday</option>
                <option value="COMPANY_HOLIDAY">Company Holiday</option>
                <option value="SPECIAL_WORKING_DAY">Special Working Day</option>
              </select>
              <input
                type="date"
                required
                value={newHolidayDate}
                onChange={(e) => setNewHolidayDate(e.target.value)}
                className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
              />
              <button
                type="submit"
                className="rounded-lg bg-teal-700 px-4 py-1.5 text-xs font-medium text-white"
              >
                Add Entry
              </button>
            </form>
            <div className="divide-y divide-slate-100">
              {holidays.map((h) => (
                <div key={h.id} className="flex items-center justify-between py-2.5 text-sm">
                  <div className="flex items-center gap-2">
                    <span className="font-medium">{h.name}</span>
                    <Badge variant={h.dayType === "SPECIAL_WORKING_DAY" ? "warning" : "info"}>
                      {h.dayType.replace(/_/g, " ")}
                    </Badge>
                  </div>
                  <span className="text-xs text-slate-500">{h.holidayDate.slice(0, 10)}</span>
                </div>
              ))}
            </div>
          </div>
        </Card>
      )}

      {tab === "roles" && isSuperAdmin && (
        <Card className="overflow-hidden">
          <CardHeader title="User Role Assignments" />
          <div className="divide-y divide-slate-100 px-5">
            {roleUsers.map((u) => {
              const activeCodes = u.userRoles.map((r) => r.role.code);
              return (
                <div key={u.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <div>
                    <p className="text-sm font-medium text-slate-900">
                      {u.employee
                        ? `${u.employee.firstName} ${u.employee.lastName} (${u.employee.employeeCode})`
                        : u.email}
                    </p>
                    <p className="text-xs text-slate-500">{u.email}</p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {[
                      "SUPER_ADMIN",
                      "HR_ADMIN",
                      "REPORTING_MANAGER",
                      "PROJECT_MANAGER",
                      "EMPLOYEE",
                    ].map((code) => (
                      <label
                        key={code}
                        className="flex items-center gap-1.5 rounded border border-slate-200 px-2 py-1 text-[11px]"
                      >
                        <input
                          type="checkbox"
                          checked={activeCodes.includes(code)}
                          onChange={() => toggleUserRole(u, code)}
                        />
                        {code.replace("_", " ")}
                      </label>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </Card>
      )}

      {tab === "audit" && (
        <Card className="overflow-hidden">
          <CardHeader title="System Audit Trail" />
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-2.5">Timestamp</th>
                  <th className="px-4 py-2.5">Actor</th>
                  <th className="px-4 py-2.5">Action</th>
                  <th className="px-4 py-2.5">Entity</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {auditLogs.map((log) => (
                  <tr key={log.id}>
                    <td className="px-4 py-2.5 text-slate-500">
                      {new Date(log.createdAt).toLocaleString()}
                    </td>
                    <td className="px-4 py-2.5">{log.actor?.email ?? "System"}</td>
                    <td className="px-4 py-2.5 font-mono font-medium text-slate-800">
                      {log.action}
                    </td>
                    <td className="px-4 py-2.5 text-slate-600">{log.entityType}</td>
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
