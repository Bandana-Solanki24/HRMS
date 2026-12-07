import { prisma } from "@/lib/prisma";
import type { Prisma } from "@prisma/client";

export interface AuditInput {
  companyId: string;
  actorUserId?: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  before?: unknown;
  after?: unknown;
  ipAddress?: string | null;
}

export async function recordAuditLog(
  input: AuditInput,
  tx?: Prisma.TransactionClient
): Promise<void> {
  const client = tx ?? prisma;
  await client.auditLog.create({
    data: {
      companyId: input.companyId,
      actorUserId: input.actorUserId ?? null,
      action: input.action,
      entityType: input.entityType,
      entityId: input.entityId ?? null,
      beforeJson: input.before !== undefined ? (input.before as Prisma.InputJsonValue) : undefined,
      afterJson: input.after !== undefined ? (input.after as Prisma.InputJsonValue) : undefined,
      ipAddress: input.ipAddress ?? null,
    },
  });
}

export function extractRequestIp(headers: Headers): string | null {
  const forwarded = headers.get("x-forwarded-for");
  if (forwarded) {
    return forwarded.split(",")[0]?.trim() || null;
  }
  return headers.get("x-real-ip");
}
