import { NextRequest } from "next/server";
import { getSession } from "@/lib/auth";
import { logAudit } from "@/lib/audit";
import { ok, fail } from "@/lib/api";
import { randomUUID } from "crypto";
import { mkdir, writeFile } from "fs/promises";
import path from "path";

export const runtime = "nodejs";

const MAX_BYTES = 5 * 1024 * 1024; // 5MB
const ALLOWED: Record<string, string> = {
  "image/png": ".png",
  "image/jpeg": ".jpg",
  "image/gif": ".gif",
  "image/webp": ".webp",
  "application/pdf": ".pdf",
};

export async function POST(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session) return fail("Unauthorized", 401);

    const form = await req.formData();
    const file = form.get("file");
    if (!(file instanceof File)) return fail("No file provided", 400);
    if (file.size > MAX_BYTES) return fail("File is too large (max 5MB)", 400);

    const ext = ALLOWED[file.type];
    if (!ext) return fail("Only images (PNG, JPG, GIF, WebP) and PDFs are allowed", 400);

    const dir = path.join(process.cwd(), "public", "uploads");
    await mkdir(dir, { recursive: true });
    const filename = `${randomUUID()}${ext}`;
    await writeFile(path.join(dir, filename), Buffer.from(await file.arrayBuffer()));

    await logAudit(session.user.id, "UPLOAD_FILE", "uploads", null, req, { filename, type: file.type, size: file.size });
    return ok({ url: `/uploads/${filename}`, type: file.type });
  } catch (err) {
    console.error("Upload error:", err);
    return fail("Upload failed", 500);
  }
}
