import { NextRequest, NextResponse } from "next/server";
import { z, ZodError } from "zod";
import { getAuthContextFromToken, SESSION_COOKIE_NAME } from "@/lib/auth";
import { AuthContext, hasAnyPermission, PermissionCode } from "@/lib/rbac";

export class ApiError extends Error {
  status: number;
  details?: unknown;

  constructor(status: number, message: string, details?: unknown) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

export function jsonOk<T>(data: T, status: number = 200): NextResponse {
  return NextResponse.json({ ok: true, data }, { status });
}

export function jsonError(status: number, message: string, details?: unknown): NextResponse {
  return NextResponse.json(
    { ok: false, error: message, ...(details !== undefined ? { details } : {}) },
    { status }
  );
}

export async function requireAuth(req: NextRequest): Promise<AuthContext> {
  const cookieToken = req.cookies.get(SESSION_COOKIE_NAME)?.value;
  const headerToken = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  const ctx = await getAuthContextFromToken(cookieToken || headerToken);
  if (!ctx) {
    throw new ApiError(401, "Authentication required");
  }
  return ctx;
}

export function requireAnyPermission(ctx: AuthContext, permissions: PermissionCode[]): void {
  if (!hasAnyPermission(ctx, permissions)) {
    throw new ApiError(403, "Forbidden: insufficient permissions");
  }
}

export async function parseBody<S extends z.ZodTypeAny>(
  req: NextRequest,
  schema: S
): Promise<z.output<S>> {
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    throw new ApiError(400, "Invalid JSON request body");
  }
  return schema.parse(raw);
}

export function handleApiError(err: unknown): NextResponse {
  if (err instanceof ApiError) {
    return jsonError(err.status, err.message, err.details);
  }
  if (err instanceof ZodError) {
    return jsonError(400, "Validation failed", err.flatten());
  }
  if (err instanceof Error) {
    // Do not leak internal stack traces in API responses
    console.error("[API_ERROR]", err);
    return jsonError(500, err.message || "Internal server error");
  }
  console.error("[API_ERROR_UNKNOWN]", err);
  return jsonError(500, "Internal server error");
}
