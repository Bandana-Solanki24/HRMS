import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";

const MAX_UPLOAD_MB = Number(process.env.MAX_UPLOAD_SIZE_MB || "10");
export const MAX_UPLOAD_BYTES = MAX_UPLOAD_MB * 1024 * 1024;

export const ALLOWED_MIME_TYPES = new Set([
  "application/pdf",
  "image/png",
  "image/jpeg",
  "image/webp",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
]);

export function getStorageRoot(): string {
  return path.resolve(process.cwd(), process.env.UPLOAD_STORAGE_DIR || "./storage/uploads");
}

export function sanitizeFileName(fileName: string): string {
  const base = path.basename(fileName).replace(/[^a-zA-Z0-9._-]/g, "_");
  return base.slice(0, 140) || "document";
}

export async function saveUploadedFile(
  employeeId: string,
  fileName: string,
  mimeType: string,
  buffer: Buffer
): Promise<{ storageKey: string; sanitizedName: string; sizeBytes: number }> {
  if (!ALLOWED_MIME_TYPES.has(mimeType)) {
    throw new Error("Unsupported file type. Allowed: PDF, PNG, JPEG, WEBP, DOC, DOCX.");
  }
  if (buffer.byteLength === 0 || buffer.byteLength > MAX_UPLOAD_BYTES) {
    throw new Error(`File size must be between 1 byte and ${MAX_UPLOAD_MB} MB.`);
  }

  const sanitizedName = sanitizeFileName(fileName);
  const uniquePrefix = crypto.randomUUID();
  const storageKey = `${employeeId}/${uniquePrefix}-${sanitizedName}`;
  const fullPath = resolveSafeStoragePath(storageKey);

  await fs.mkdir(path.dirname(fullPath), { recursive: true });
  await fs.writeFile(fullPath, buffer);

  return {
    storageKey,
    sanitizedName,
    sizeBytes: buffer.byteLength,
  };
}

export async function readStoredFile(storageKey: string): Promise<Buffer> {
  const fullPath = resolveSafeStoragePath(storageKey);
  return fs.readFile(fullPath);
}

export function resolveSafeStoragePath(storageKey: string): string {
  const root = getStorageRoot();
  const resolved = path.resolve(root, storageKey);
  if (!resolved.startsWith(root + path.sep)) {
    throw new Error("Invalid storage key path traversal attempt");
  }
  return resolved;
}
