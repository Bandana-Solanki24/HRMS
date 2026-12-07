import { NextRequest } from "next/server";
import { DocumentCategory } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { extractRequestIp, recordAuditLog } from "@/lib/audit";
import { ApiError, handleApiError, jsonOk, requireAuth } from "@/lib/http";
import { canAccessEmployeeDocument } from "@/lib/rbac";
import { saveUploadedFile } from "@/lib/storage";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requireAuth(req);
    const { id: employeeId } = await context.params;

    if (!canAccessEmployeeDocument(ctx, employeeId, true)) {
      throw new ApiError(403, "Forbidden: only HR/Admin can upload employee documents");
    }

    const emp = await prisma.employee.findFirst({
      where: { id: employeeId, companyId: ctx.companyId },
    });
    if (!emp) {
      throw new ApiError(404, "Employee not found");
    }

    const formData = await req.formData();
    const file = formData.get("file");
    const categoryRaw = String(formData.get("category") || "OTHER");

    if (!(file instanceof File)) {
      throw new ApiError(400, "File is required");
    }

    const category = Object.values(DocumentCategory).includes(categoryRaw as DocumentCategory)
      ? (categoryRaw as DocumentCategory)
      : DocumentCategory.OTHER;

    const buffer = Buffer.from(await file.arrayBuffer());
    const stored = await saveUploadedFile(employeeId, file.name, file.type, buffer);

    const doc = await prisma.employeeDocument.create({
      data: {
        employeeId,
        category,
        fileName: stored.sanitizedName,
        storageKey: stored.storageKey,
        mimeType: file.type,
        sizeBytes: stored.sizeBytes,
        uploadedById: ctx.userId,
      },
    });

    await recordAuditLog({
      companyId: ctx.companyId,
      actorUserId: ctx.userId,
      action: "DOCUMENT_UPLOADED",
      entityType: "EmployeeDocument",
      entityId: doc.id,
      after: { employeeId, category, fileName: doc.fileName },
      ipAddress: extractRequestIp(req.headers),
    });

    return jsonOk(doc, 201);
  } catch (err) {
    return handleApiError(err);
  }
}
