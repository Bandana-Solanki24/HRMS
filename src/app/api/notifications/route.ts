import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { handleApiError, jsonOk, requireAuth } from "@/lib/http";

export async function GET(req: NextRequest) {
  try {
    const ctx = await requireAuth(req);
    const items = await prisma.notification.findMany({
      where: { userId: ctx.userId },
      orderBy: { createdAt: "desc" },
      take: 60,
    });
    return jsonOk(items);
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const ctx = await requireAuth(req);
    const body = (await req.json()) as { id?: string; markAll?: boolean };
    if (body.markAll) {
      await prisma.notification.updateMany({
        where: { userId: ctx.userId, isRead: false },
        data: { isRead: true, readAt: new Date() },
      });
    } else if (body.id) {
      await prisma.notification.updateMany({
        where: { id: body.id, userId: ctx.userId },
        data: { isRead: true, readAt: new Date() },
      });
    }
    return jsonOk({ updated: true });
  } catch (err) {
    return handleApiError(err);
  }
}
