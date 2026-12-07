import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { extractRequestIp, recordAuditLog } from "@/lib/audit";
import { ApiError, handleApiError, jsonOk, requireAuth } from "@/lib/http";
import { canAccessEmployeeDocument } from "@/lib/rbac";
import { readStoredFile } from "@/lib/storage";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ docId: string }> }
) {
  try {
    const ctx = await requireAuth(req);
    const { docId } = await context.params;

    const doc = await prisma.employeeDocument.findUnique({
      where: { id: docId },
      include: { employee: { select: { companyId: true } } },
    });

    if (!doc || doc.deletedAt || doc.employee.companyId !== ctx.companyId) {
      throw new ApiError(404, "Document not found");
    }

    if (!canAccessEmployeeDocument(ctx, doc.employeeId, false)) {
      throw new ApiError(403, "Forbidden: you cannot access this document");
    }

    const buffer = await readStoredFile(doc.storageKey);

    await recordAuditLog({
      companyId: ctx.companyId,
      actorUserId: ctx.userId,
      action: "DOCUMENT_DOWNLOADED",
      entityType: "EmployeeDocument",
      entityId: doc.id,
      ipAddress: extractRequestIp(req.headers),
    });

    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type": doc.mimeType,
        "Content-Disposition": `attachment; filename="${doc.fileName}"`,
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ docId: string }> }
) {
  try {
    const ctx = await requireAuth(req);
    const { docId } = await context.params;

    const doc = await prisma.employeeDocument.findUnique({
      where: { id: docId },
      include: { employee: { select: { companyId: true } } },
    });

    if (!doc || doc.deletedAt || doc.employee.companyId !== ctx.companyId) {
      throw new ApiError(404, "Document not found");
    }

    if (!canAccessEmployeeDocument(ctx, doc.employeeId, true)) {
      throw new ApiError(403, "Forbidden: only HR/Admin can delete documents");
    }

    await prisma.employeeDocument.update({
      where: { id: doc.id },
      data: { deletedAt: new Date() },
    });

    await recordAuditLog({
      companyId: ctx.companyId,
      actorUserId: ctx.userId,
      action: "DOCUMENT_DELETED",
      entityType: "EmployeeDocument",
      entityId: doc.id,
      ipAddress: extractRequestIp(req.headers),
    });

    return jsonOk({ deleted: true });
  } catch (err) {
    return handleApiError(err);
  }
}
