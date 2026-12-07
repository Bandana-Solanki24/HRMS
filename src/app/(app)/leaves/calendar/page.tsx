"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { apiFetch, formatDateShort } from "@/lib/client-api";
import { Badge, statusVariant } from "@/components/ui/Badge";
import { Card, CardHeader } from "@/components/ui/Card";
import { ErrorBanner, LoadingState } from "@/components/ui/StateViews";

interface HolidayRow {
  id: string;
  name: string;
  holidayDate: string;
  isOptional: boolean;
  description: string | null;
}

interface TeamLeaveRow {
  id: string;
  startDate: string;
  endDate: string;
  totalDays: string | number;
  status: string;
  leaveType: { name: string };
  employee: { firstName: string; lastName: string };
}

export default function LeaveCalendarPage() {
  const [holidays, setHolidays] = useState<HolidayRow[]>([]);
  const [teamLeaves, setTeamLeaves] = useState<TeamLeaveRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([
      apiFetch<HolidayRow[]>("/api/holidays"),
      apiFetch<TeamLeaveRow[]>("/api/leaves/applications?scope=team&status=APPROVED").catch(() => []),
    ])
      .then(([h, l]) => {
        setHolidays(h);
        setTeamLeaves(l);
      })
      .catch((err) => setError(err instanceof Error ? err.message : "Failed to load calendar"))
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <LoadingState label="Loading holidays and team calendar..." />;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Holiday & Team Availability Calendar</h1>
          <p className="text-xs text-slate-500">Company holidays and approved team absences</p>
        </div>
        <Link href="/leaves" className="text-xs font-medium text-teal-700 hover:underline">
          Back to Leaves
        </Link>
      </div>

      <ErrorBanner message={error} />

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title="Company Holidays" />
          <div className="divide-y divide-slate-100 px-5">
            {holidays.length === 0 ? (
              <p className="py-6 text-center text-xs text-slate-500">No holidays configured.</p>
            ) : (
              holidays.map((h) => (
                <div key={h.id} className="flex items-center justify-between py-3 text-sm">
                  <div>
                    <p className="font-medium text-slate-900">{h.name}</p>
                    {h.description && <p className="text-xs text-slate-500">{h.description}</p>}
                  </div>
                  <div className="text-right">
                    <p className="text-xs font-semibold text-slate-700">
                      {formatDateShort(h.holidayDate)}
                    </p>
                    {h.isOptional && <Badge variant="info">Optional</Badge>}
                  </div>
                </div>
              ))
            )}
          </div>
        </Card>

        <Card>
          <CardHeader title="Approved Team Leaves" />
          <div className="divide-y divide-slate-100 px-5">
            {teamLeaves.length === 0 ? (
              <p className="py-6 text-center text-xs text-slate-500">
                No approved team leaves scheduled.
              </p>
            ) : (
              teamLeaves.map((l) => (
                <div key={l.id} className="flex items-center justify-between py-3 text-sm">
                  <div>
                    <p className="font-medium text-slate-900">
                      {l.employee.firstName} {l.employee.lastName}
                    </p>
                    <p className="text-xs text-slate-500">
                      {l.leaveType.name} ({Number(l.totalDays)}d)
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-xs text-slate-700">
                      {formatDateShort(l.startDate)} - {formatDateShort(l.endDate)}
                    </p>
                    <Badge variant={statusVariant(l.status)}>{l.status}</Badge>
                  </div>
                </div>
              ))
            )}
          </div>
        </Card>
      </div>
    </div>
  );
}
