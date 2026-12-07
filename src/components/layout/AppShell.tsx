"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Bell,
  Building2,
  CalendarDays,
  Clock,
  FileBarChart2,
  IndianRupee,
  LayoutDashboard,
  LogOut,
  Menu,
  Settings,
  Users,
  X,
} from "lucide-react";
import { apiFetch, SessionUser } from "@/lib/client-api";

export const SessionContext = React.createContext<{
  user: SessionUser | null;
  refreshUser: () => Promise<void>;
}>({
  user: null,
  refreshUser: async () => {},
});

export function useSession() {
  return React.useContext(SessionContext);
}

interface NavItem {
  label: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  visible: (user: SessionUser) => boolean;
}

const NAV_ITEMS: NavItem[] = [
  {
    label: "Dashboard",
    href: "/dashboard",
    icon: LayoutDashboard,
    visible: () => true,
  },
  {
    label: "Employees",
    href: "/employees",
    icon: Users,
    visible: (u) =>
      u.permissions.some((p) =>
        ["employees.read.all", "employees.read.team", "employees.read.project"].includes(p)
      ) || Boolean(u.employeeId),
  },
  {
    label: "Attendance",
    href: "/attendance",
    icon: Clock,
    visible: () => true,
  },
  {
    label: "Leave Management",
    href: "/leaves",
    icon: CalendarDays,
    visible: () => true,
  },
  {
    label: "Payroll",
    href: "/payroll",
    icon: IndianRupee,
    visible: (u) =>
      u.permissions.some((p) =>
        ["payroll.read.all", "payroll.manage", "salary_structure.manage"].includes(p)
      ),
  },
  {
    label: "My Payslips",
    href: "/payroll/my-payslips",
    icon: IndianRupee,
    visible: (u) =>
      !u.permissions.some((p) =>
        ["payroll.read.all", "payroll.manage", "salary_structure.manage"].includes(p)
      ) && Boolean(u.employeeId),
  },
  {
    label: "Reports",
    href: "/reports",
    icon: FileBarChart2,
    visible: (u) =>
      u.permissions.some((p) =>
        ["reports.attendance", "reports.leave", "reports.company"].includes(p)
      ),
  },
  {
    label: "Notifications",
    href: "/notifications",
    icon: Bell,
    visible: () => true,
  },
  {
    label: "Settings",
    href: "/settings",
    icon: Settings,
    visible: (u) =>
      u.permissions.some((p) =>
        [
          "company_settings.read",
          "company_settings.update",
          "departments.manage",
          "shifts.manage",
          "leaves.manage.policies",
          "roles.manage",
          "audit_logs.read",
        ].includes(p)
      ),
  },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [user, setUser] = useState<SessionUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [mobileOpen, setMobileOpen] = useState(false);

  const loadUser = async () => {
    try {
      const me = await apiFetch<SessionUser>("/api/auth/me");
      setUser(me);
    } catch {
      setUser(null);
      router.replace("/login");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadUser();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleLogout = async () => {
    await apiFetch("/api/auth/logout", { method: "POST" }).catch(() => {});
    router.replace("/login");
  };

  if (loading || !user) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50">
        <div className="text-center">
          <div className="mx-auto h-7 w-7 animate-spin rounded-full border-2 border-teal-700 border-t-transparent" />
          <p className="mt-3 text-sm text-slate-600">Loading Softrica HRMS...</p>
        </div>
      </div>
    );
  }

  const visibleNav = NAV_ITEMS.filter((item) => item.visible(user));

  const sidebarContent = (
    <div className="flex h-full flex-col bg-slate-900 text-slate-100">
      <div className="flex items-center gap-2.5 border-b border-slate-800 px-5 py-4">
        <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-teal-600 text-white">
          <Building2 className="h-5 w-5" />
        </div>
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold text-white">Softrica HRMS</p>
          <p className="truncate text-[11px] text-slate-400">
            {user.company?.companyName ?? "Softrica Innovation"}
          </p>
        </div>
      </div>

      <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
        {visibleNav.map((item) => {
          const active = pathname === item.href || pathname.startsWith(item.href + "/");
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={() => setMobileOpen(false)}
              className={`flex items-center justify-between rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${
                active
                  ? "bg-teal-700 text-white"
                  : "text-slate-300 hover:bg-slate-800 hover:text-white"
              }`}
            >
              <span className="flex items-center gap-3">
                <Icon className="h-4 w-4 shrink-0" />
                {item.label}
              </span>
              {item.href === "/notifications" && user.unreadNotifications > 0 && (
                <span className="rounded-full bg-rose-500 px-2 py-0.5 text-[11px] font-semibold text-white">
                  {user.unreadNotifications}
                </span>
              )}
            </Link>
          );
        })}
      </nav>

      <div className="border-t border-slate-800 p-4">
        <div className="mb-3">
          <p className="truncate text-sm font-medium text-white">{user.fullName}</p>
          <p className="truncate text-xs text-slate-400">{user.email}</p>
          <div className="mt-1.5 flex flex-wrap gap-1">
            {user.roles.map((r) => (
              <span
                key={r}
                className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] font-medium text-teal-300"
              >
                {r.replace("_", " ")}
              </span>
            ))}
          </div>
        </div>
        <button
          type="button"
          onClick={handleLogout}
          className="flex w-full items-center justify-center gap-2 rounded-lg border border-slate-700 px-3 py-2 text-xs font-medium text-slate-300 hover:bg-slate-800 hover:text-white"
        >
          <LogOut className="h-3.5 w-3.5" />
          Sign out
        </button>
      </div>
    </div>
  );

  return (
    <SessionContext.Provider value={{ user, refreshUser: loadUser }}>
      <div className="flex min-h-screen bg-slate-50">
        {/* Desktop Sidebar */}
        <aside className="hidden w-64 shrink-0 lg:block">{sidebarContent}</aside>

        {/* Mobile Drawer */}
        {mobileOpen && (
          <div className="fixed inset-0 z-50 flex lg:hidden">
            <div className="w-64">{sidebarContent}</div>
            <button
              type="button"
              aria-label="Close navigation"
              className="flex-1 bg-slate-900/50"
              onClick={() => setMobileOpen(false)}
            />
          </div>
        )}

        {/* Main Content */}
        <div className="flex min-w-0 flex-1 flex-col">
          <header className="sticky top-0 z-30 flex items-center justify-between border-b border-slate-200 bg-white px-4 py-3 sm:px-6">
            <div className="flex items-center gap-3">
              <button
                type="button"
                aria-label="Open menu"
                onClick={() => setMobileOpen(!mobileOpen)}
                className="rounded-lg border border-slate-200 p-2 text-slate-600 lg:hidden"
              >
                {mobileOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
              </button>
              <div className="text-xs text-slate-500">
                Timezone: <span className="font-medium text-slate-700">{user.company?.timezone ?? "Asia/Kolkata"}</span>
              </div>
            </div>

            <div className="flex items-center gap-3">
              <Link
                href="/attendance"
                className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
              >
                {user.todayAttendance?.checkInAt
                  ? user.todayAttendance.checkOutAt
                    ? "Checked Out"
                    : "Checked In"
                  : "Not Checked In"}
              </Link>
              <Link
                href="/notifications"
                className="relative rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-50"
                aria-label="Notifications"
              >
                <Bell className="h-4 w-4" />
                {user.unreadNotifications > 0 && (
                  <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-bold text-white">
                    {user.unreadNotifications}
                  </span>
                )}
              </Link>
            </div>
          </header>

          <main className="flex-1 p-4 sm:p-6">{children}</main>
        </div>
      </div>
    </SessionContext.Provider>
  );
}
