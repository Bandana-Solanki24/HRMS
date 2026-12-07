"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { CheckCheck } from "lucide-react";
import { useSession } from "@/components/layout/AppShell";
import { apiFetch } from "@/lib/client-api";
import { Badge } from "@/components/ui/Badge";
import { Card } from "@/components/ui/Card";
import { EmptyState, ErrorBanner, LoadingState } from "@/components/ui/StateViews";

interface NotificationRow {
  id: string;
  category: string;
  title: string;
  body: string;
  actionUrl: string | null;
  isRead: boolean;
  createdAt: string;
}

export default function NotificationsPage() {
  const { refreshUser } = useSession();
  const [items, setItems] = useState<NotificationRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadNotifications = async () => {
    setLoading(true);
    try {
      const data = await apiFetch<NotificationRow[]>("/api/notifications");
      setItems(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load notifications");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadNotifications();
  }, []);

  const markRead = async (opts: { id?: string; markAll?: boolean }) => {
    await apiFetch("/api/notifications", {
      method: "PATCH",
      body: JSON.stringify(opts),
    });
    await Promise.all([loadNotifications(), refreshUser()]);
  };

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Notifications</h1>
          <p className="text-xs text-slate-500">Attendance, leave, and HR action updates</p>
        </div>
        <button
          type="button"
          onClick={() => markRead({ markAll: true })}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
        >
          <CheckCheck className="h-4 w-4" />
          Mark All Read
        </button>
      </div>

      <ErrorBanner message={error} />

      {loading ? (
        <LoadingState />
      ) : items.length === 0 ? (
        <EmptyState
          title="All caught up"
          description="Notifications about attendance, leave approvals, and reminders appear here."
        />
      ) : (
        <Card className="divide-y divide-slate-100">
          {items.map((n) => (
            <div
              key={n.id}
              className={`flex flex-wrap items-start justify-between gap-3 p-4 ${
                n.isRead ? "bg-white" : "bg-teal-50/40"
              }`}
            >
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <Badge variant={n.isRead ? "neutral" : "info"}>{n.category}</Badge>
                  <p className="text-sm font-semibold text-slate-900">{n.title}</p>
                </div>
                <p className="text-sm text-slate-600">{n.body}</p>
                <p className="text-[11px] text-slate-400">
                  {new Date(n.createdAt).toLocaleString()}
                </p>
              </div>
              <div className="flex items-center gap-2">
                {n.actionUrl && (
                  <Link
                    href={n.actionUrl}
                    className="rounded border border-slate-200 px-2.5 py-1 text-xs font-medium text-teal-700 hover:bg-slate-50"
                  >
                    Open
                  </Link>
                )}
                {!n.isRead && (
                  <button
                    type="button"
                    onClick={() => markRead({ id: n.id })}
                    className="text-xs font-medium text-slate-600 hover:underline"
                  >
                    Mark read
                  </button>
                )}
              </div>
            </div>
          ))}
        </Card>
      )}
    </div>
  );
}
