import { NextRequest } from "next/server";
import { query } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { logAudit } from "@/lib/audit";
import { ok, fail } from "@/lib/api";
import { randomUUID } from "crypto";
import { mkdir, writeFile } from "fs/promises";
import path from "path";

export const runtime = "nodejs";

const MAX_BYTES = 3 * 1024 * 1024; // 3MB
const ALLOWED: Record<string, string> = {
  "image/png": ".png",
  "image/jpeg": ".jpg",
  "image/webp": ".webp",
};

export async function POST(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session) return fail("Unauthorized", 401);

    const form = await req.formData();
    const file = form.get("file");
    if (!(file instanceof File)) return fail("No file provided", 400);
    if (file.size > MAX_BYTES) return fail("Photo is too large (max 3MB)", 400);

    const ext = ALLOWED[file.type];
    if (!ext) return fail("Only PNG, JPG, or WebP images are allowed", 400);

    const dir = path.join(process.cwd(), "public", "avatars");
    await mkdir(dir, { recursive: true });
    const filename = `${randomUUID()}${ext}`;
    await writeFile(path.join(dir, filename), Buffer.from(await file.arrayBuffer()));

    const url = `/avatars/${filename}`;
    await query("UPDATE users SET avatar_url = $1, updated_at = NOW() WHERE id = $2", [url, session.user.id]);

    await logAudit(session.user.id, "UPDATE_AVATAR", "users", session.user.id, req);
    return ok({ url }, { message: "Profile photo updated" });
  } catch (err) {
    console.error("Avatar upload error:", err);
    return fail("Upload failed", 500);
  }
}
