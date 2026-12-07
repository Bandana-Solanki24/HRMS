import React from "react";

type Variant = "neutral" | "success" | "warning" | "danger" | "info";

const STYLES: Record<Variant, string> = {
  neutral: "bg-slate-100 text-slate-700 border-slate-200",
  success: "bg-emerald-50 text-emerald-700 border-emerald-200",
  warning: "bg-amber-50 text-amber-700 border-amber-200",
  danger: "bg-rose-50 text-rose-700 border-rose-200",
  info: "bg-teal-50 text-teal-700 border-teal-200",
};

export function statusVariant(status: string): Variant {
  switch (status) {
    case "PRESENT":
    case "APPROVED":
    case "ACTIVE":
    case "WFH":
    case "FINALIZED":
    case "PAID":
      return "success";
    case "LATE":
    case "HALF_DAY":
    case "PENDING":
    case "PROBATION":
    case "CANCELLATION_REQUESTED":
    case "PARTIALLY_PAID":
      return "warning";
    case "ABSENT":
    case "REJECTED":
    case "INACTIVE":
    case "MISSED_PUNCH":
      return "danger";
    case "ON_LEAVE":
    case "HOLIDAY":
    case "NOTICE_PERIOD":
    case "CALCULATED":
    case "REVIEWED":
      return "info";
    default:
      return "neutral";
  }
}

export function Badge({
  children,
  variant,
}: {
  children: React.ReactNode;
  variant?: Variant;
}) {
  const v = variant ?? "neutral";
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${STYLES[v]}`}
    >
      {children}
    </span>
  );
}
