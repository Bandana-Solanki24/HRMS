export interface ApiResponse<T> {
  ok: boolean;
  data?: T;
  error?: string;
  details?: unknown;
}

export async function apiFetch<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      ...(init?.body instanceof FormData ? {} : { "Content-Type": "application/json" }),
      ...(init?.headers ?? {}),
    },
  });

  const payload = (await res.json().catch(() => ({ ok: false, error: "Unexpected response" }))) as ApiResponse<T>;

  if (!res.ok || !payload.ok) {
    throw new Error(payload.error || `Request failed (${res.status})`);
  }

  return payload.data as T;
}

export interface SessionUser {
  userId: string;
  email: string;
  employeeId: string | null;
  employeeCode: string | null;
  fullName: string;
  roles: string[];
  permissions: string[];
  unreadNotifications: number;
  company: {
    companyName: string;
    timezone: string;
    wfhEnabled: boolean;
  } | null;
  todayAttendance: {
    id: string;
    status: string;
    checkInAt: string | null;
    checkOutAt: string | null;
    workedMinutes: number;
    lateMinutes: number;
    isWfh: boolean;
  } | null;
  assignedShift?: {
    name: string;
    source: string;
    startTime: string;
    endTime: string;
    breakDurationMinutes: number;
    regularWorkingHours: number;
    workingDays: number[];
  } | null;
}

export function formatMinutesAsHours(mins: number): string {
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return `${h}h ${String(m).padStart(2, "0")}m`;
}

export function formatTimeIST(iso: string | null | undefined, tz = "Asia/Kolkata"): string {
  if (!iso) return "—";
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: tz,
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  }).format(new Date(iso));
}

export function formatDateShort(iso: string | null | undefined): string {
  if (!iso) return "—";
  return iso.slice(0, 10);
}

export function formatINR(amount: number | string | null | undefined): string {
  const num = Number(amount ?? 0);
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number.isFinite(num) ? num : 0);
}

export function monthName(year: number, month: number): string {
  return new Intl.DateTimeFormat("en-IN", { month: "long", year: "numeric" }).format(
    new Date(Date.UTC(year, month - 1, 1))
  );
}
