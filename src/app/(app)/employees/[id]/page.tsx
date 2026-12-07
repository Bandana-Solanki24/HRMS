"use client";

import React, { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { Download, Trash2, Upload, UserX } from "lucide-react";
import { useSession } from "@/components/layout/AppShell";
import { apiFetch, formatDateShort } from "@/lib/client-api";
import { Badge, statusVariant } from "@/components/ui/Badge";
import { Card, CardHeader } from "@/components/ui/Card";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { ErrorBanner, LoadingState, SuccessBanner } from "@/components/ui/StateViews";

interface EmployeeDetail {
  id: string;
  employeeCode: string;
  firstName: string;
  lastName: string;
  dob: string | null;
  gender: string | null;
  phone: string | null;
  personalEmail: string | null;
  address: string | null;
  emergencyContactName: string | null;
  emergencyContactPhone: string | null;
  emergencyContactRelation: string | null;
  employmentType: string;
  employmentStatus: string;
  joiningDate: string;
  probationStartDate: string | null;
  probationEndDate: string | null;
  deactivatedAt: string | null;
  deactivationReason: string | null;
  user: {
    id: string;
    email: string;
    isActive: boolean;
    userRoles: { role: { code: string; name: string } }[];
  };
  department: { id: string; name: string } | null;
  designation: { id: string; title: string } | null;
  shift: { id: string; name: string; startTime: string; endTime: string } | null;
  reportingManager: { id: string; firstName: string; lastName: string; employeeCode: string } | null;
  projectManager: { id: string; firstName: string; lastName: string; employeeCode: string } | null;
  documents: {
    id: string;
    category: string;
    fileName: string;
    mimeType: string;
    sizeBytes: number;
    createdAt: string;
  }[];
}

export default function EmployeeProfilePage() {
  const { id } = useParams<{ id: string }>();
  const { user } = useSession();
  const [emp, setEmp] = useState<EmployeeDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [editMode, setEditMode] = useState(false);
  const [phone, setPhone] = useState("");
  const [personalEmail, setPersonalEmail] = useState("");
  const [address, setAddress] = useState("");
  const [emergencyContactName, setEmergencyContactName] = useState("");
  const [emergencyContactPhone, setEmergencyContactPhone] = useState("");
  const [employmentStatus, setEmploymentStatus] = useState("ACTIVE");

  const [docCategory, setDocCategory] = useState("IDENTITY");
  const [uploading, setUploading] = useState(false);
  const [deactivateOpen, setDeactivateOpen] = useState(false);
  const [deactivateReason, setDeactivateReason] = useState("");

  const canHrEdit = user?.permissions.includes("employees.update");
  const canDeactivate = user?.permissions.includes("employees.deactivate");
  const canManageDocs = user?.permissions.includes("documents.manage.all");
  const isSelf = user?.employeeId === id;

  const loadDetail = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiFetch<EmployeeDetail>(`/api/employees/${id}`);
      setEmp(data);
      setPhone(data.phone || "");
      setPersonalEmail(data.personalEmail || "");
      setAddress(data.address || "");
      setEmergencyContactName(data.emergencyContactName || "");
      setEmergencyContactPhone(data.emergencyContactPhone || "");
      setEmploymentStatus(data.employmentStatus);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load profile");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (id) loadDetail();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    try {
      await apiFetch(`/api/employees/${id}`, {
        method: "PATCH",
        body: JSON.stringify({
          phone,
          personalEmail,
          address,
          emergencyContactName,
          emergencyContactPhone,
          ...(canHrEdit ? { employmentStatus } : {}),
        }),
      });
      setSuccess("Profile updated.");
      setEditMode(false);
      await loadDetail();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Update failed");
    }
  };

  const handleUploadDoc = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setSuccess(null);
    setUploading(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("category", docCategory);
      await apiFetch(`/api/employees/${id}/documents`, {
        method: "POST",
        body: formData,
      });
      setSuccess("Document uploaded securely.");
      await loadDetail();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setUploading(false);
      e.target.value = "";
    }
  };

  const handleDeleteDoc = async (docId: string) => {
    setError(null);
    try {
      await apiFetch(`/api/documents/${docId}`, { method: "DELETE" });
      await loadDetail();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete document");
    }
  };

  const handleDeactivate = async () => {
    setError(null);
    try {
      await apiFetch(`/api/employees/${id}`, {
        method: "DELETE",
        body: JSON.stringify({ reason: deactivateReason }),
      });
      setDeactivateOpen(false);
      setSuccess("Employee deactivated and login sessions revoked. Historical records preserved.");
      await loadDetail();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to deactivate employee");
    }
  };

  if (loading) return <LoadingState label="Loading employee profile..." />;
  if (!emp) return <ErrorBanner message={error || "Employee not found"} />;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-xl font-bold text-slate-900">
              {emp.firstName} {emp.lastName}
            </h1>
            <Badge variant={statusVariant(emp.employmentStatus)}>{emp.employmentStatus}</Badge>
          </div>
          <p className="text-xs text-slate-500">
            {emp.employeeCode} · {emp.user.email} · Login:{" "}
            {emp.user.isActive ? "Active" : "Disabled"}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            href="/employees"
            className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700"
          >
            Directory
          </Link>
          {(canHrEdit || isSelf) && (
            <button
              type="button"
              onClick={() => setEditMode(!editMode)}
              className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              {editMode ? "Cancel Edit" : "Edit Profile"}
            </button>
          )}
          {canDeactivate && emp.employmentStatus !== "INACTIVE" && !isSelf && (
            <button
              type="button"
              onClick={() => setDeactivateOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-rose-700"
            >
              <UserX className="h-3.5 w-3.5" />
              Deactivate
            </button>
          )}
        </div>
      </div>

      <ErrorBanner message={error} />
      <SuccessBanner message={success} />

      {editMode ? (
        <Card>
          <CardHeader title="Update Profile Information" />
          <form onSubmit={handleSaveProfile} className="grid gap-4 p-5 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-slate-700">Phone</label>
              <input
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Personal Email</label>
              <input
                type="email"
                value={personalEmail}
                onChange={(e) => setPersonalEmail(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700">Address</label>
              <input
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Emergency Contact Name</label>
              <input
                value={emergencyContactName}
                onChange={(e) => setEmergencyContactName(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Emergency Contact Phone</label>
              <input
                value={emergencyContactPhone}
                onChange={(e) => setEmergencyContactPhone(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            {canHrEdit && (
              <div>
                <label className="block text-xs font-medium text-slate-700">Employment Status</label>
                <select
                  value={employmentStatus}
                  onChange={(e) => setEmploymentStatus(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                >
                  <option value="PROBATION">Probation</option>
                  <option value="ACTIVE">Active</option>
                  <option value="NOTICE_PERIOD">Notice Period</option>
                </select>
              </div>
            )}
            <div className="flex justify-end sm:col-span-2">
              <button
                type="submit"
                className="rounded-lg bg-teal-700 px-4 py-2 text-sm font-medium text-white hover:bg-teal-800"
              >
                Save Changes
              </button>
            </div>
          </form>
        </Card>
      ) : (
        <div className="grid gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader title="Professional Details" />
            <dl className="grid grid-cols-2 gap-4 p-5 text-sm">
              <div>
                <dt className="text-xs text-slate-500">Department</dt>
                <dd className="mt-0.5 font-medium text-slate-900">{emp.department?.name ?? "—"}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Designation</dt>
                <dd className="mt-0.5 font-medium text-slate-900">{emp.designation?.title ?? "—"}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Reporting Manager</dt>
                <dd className="mt-0.5 font-medium text-slate-900">
                  {emp.reportingManager
                    ? `${emp.reportingManager.firstName} ${emp.reportingManager.lastName}`
                    : "—"}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Project Manager</dt>
                <dd className="mt-0.5 font-medium text-slate-900">
                  {emp.projectManager
                    ? `${emp.projectManager.firstName} ${emp.projectManager.lastName}`
                    : "—"}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Work Shift</dt>
                <dd className="mt-0.5 font-medium text-slate-900">
                  {emp.shift ? `${emp.shift.name} (${emp.shift.startTime}-${emp.shift.endTime})` : "Default"}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Joining Date</dt>
                <dd className="mt-0.5 font-medium text-slate-900">
                  {formatDateShort(emp.joiningDate)}
                </dd>
              </div>
              <div className="col-span-2">
                <dt className="text-xs text-slate-500">Assigned Roles</dt>
                <dd className="mt-1 flex flex-wrap gap-1.5">
                  {emp.user.userRoles.map((ur) => (
                    <Badge key={ur.role.code} variant="info">
                      {ur.role.name}
                    </Badge>
                  ))}
                </dd>
              </div>
            </dl>
          </Card>

          <Card>
            <CardHeader title="Personal & Contact Details" />
            <dl className="grid grid-cols-2 gap-4 p-5 text-sm">
              <div>
                <dt className="text-xs text-slate-500">Phone</dt>
                <dd className="mt-0.5 font-medium text-slate-900">{emp.phone ?? "Restricted / Not set"}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Personal Email</dt>
                <dd className="mt-0.5 font-medium text-slate-900">{emp.personalEmail ?? "—"}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Date of Birth</dt>
                <dd className="mt-0.5 font-medium text-slate-900">{formatDateShort(emp.dob)}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Emergency Contact</dt>
                <dd className="mt-0.5 font-medium text-slate-900">
                  {emp.emergencyContactName ? `${emp.emergencyContactName} (${emp.emergencyContactPhone})` : "—"}
                </dd>
              </div>
              <div className="col-span-2">
                <dt className="text-xs text-slate-500">Address</dt>
                <dd className="mt-0.5 font-medium text-slate-900">{emp.address ?? "—"}</dd>
              </div>
            </dl>
          </Card>
        </div>
      )}

      {/* Document Vault */}
      {(isSelf || canManageDocs || user?.permissions.includes("documents.read.all")) && (
        <Card>
          <CardHeader
            title="Employee Documents"
            subtitle="Confidential documents are stored outside web root and download-audited"
            action={
              canManageDocs ? (
                <div className="flex items-center gap-2">
                  <select
                    value={docCategory}
                    onChange={(e) => setDocCategory(e.target.value)}
                    className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                  >
                    <option value="RESUME">Resume</option>
                    <option value="IDENTITY">Identity</option>
                    <option value="EMPLOYMENT">Employment</option>
                    <option value="OTHER">Other</option>
                  </select>
                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-teal-800">
                    <Upload className="h-3.5 w-3.5" />
                    {uploading ? "Uploading..." : "Upload"}
                    <input
                      type="file"
                      className="hidden"
                      disabled={uploading}
                      onChange={handleUploadDoc}
                    />
                  </label>
                </div>
              ) : undefined
            }
          />
          <div className="divide-y divide-slate-100 px-5">
            {emp.documents.length === 0 ? (
              <p className="py-6 text-center text-xs text-slate-500">No documents uploaded.</p>
            ) : (
              emp.documents.map((doc) => (
                <div key={doc.id} className="flex items-center justify-between py-3 text-sm">
                  <div>
                    <p className="font-medium text-slate-800">{doc.fileName}</p>
                    <p className="text-xs text-slate-500">
                      {doc.category} · {(doc.sizeBytes / 1024).toFixed(1)} KB
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <a
                      href={`/api/documents/${doc.id}`}
                      className="inline-flex items-center gap-1 rounded border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Download
                    </a>
                    {canManageDocs && (
                      <button
                        type="button"
                        onClick={() => handleDeleteDoc(doc.id)}
                        className="rounded border border-rose-200 p-1.5 text-rose-600 hover:bg-rose-50"
                        title="Delete document"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </Card>
      )}

      <ConfirmDialog
        open={deactivateOpen}
        title="Deactivate Employee Account"
        description="This immediately disables login access and revokes all active sessions while retaining historical attendance, leave, and audit records."
        confirmLabel="Deactivate Employee"
        danger
        onCancel={() => setDeactivateOpen(false)}
        onConfirm={handleDeactivate}
      >
        <label className="block text-xs font-medium text-slate-700">Reason *</label>
        <textarea
          rows={3}
          required
          value={deactivateReason}
          onChange={(e) => setDeactivateReason(e.target.value)}
          placeholder="Resignation / Contract completion..."
          className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
        />
      </ConfirmDialog>
    </div>
  );
}
