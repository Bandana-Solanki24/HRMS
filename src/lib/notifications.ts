import { prisma } from "@/lib/prisma";
import type { Prisma } from "@prisma/client";

export interface NotificationInput {
  companyId: string;
  userId: string;
  category: string;
  title: string;
  body: string;
  actionUrl?: string;
}

export async function createNotification(
  input: NotificationInput,
  tx?: Prisma.TransactionClient
): Promise<void> {
  const client = tx ?? prisma;
  await client.notification.create({
    data: {
      companyId: input.companyId,
      userId: input.userId,
      category: input.category,
      title: input.title,
      body: input.body,
      actionUrl: input.actionUrl ?? null,
    },
  });
}

export async function createNotificationsBulk(
  items: NotificationInput[],
  tx?: Prisma.TransactionClient
): Promise<void> {
  if (items.length === 0) return;
  const client = tx ?? prisma;
  await client.notification.createMany({
    data: items.map((item) => ({
      companyId: item.companyId,
      userId: item.userId,
      category: item.category,
      title: item.title,
      body: item.body,
      actionUrl: item.actionUrl ?? null,
    })),
  });
}
