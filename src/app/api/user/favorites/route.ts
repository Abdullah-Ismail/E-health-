import { NextRequest } from "next/server";
import { z } from "zod";
import { requirePatient } from "@/lib/patient-guard";
import { query } from "@/lib/db";
import { ok, fail, parseBody } from "@/lib/api";

const MAX_FAVORITES = 12;
const schema = z.object({ href: z.string().regex(/^\/dashboard(\/[a-z-]+)?$/, "Not a portal page"), favorite: z.boolean() });

/** GET: my pinned pages. PUT {href, favorite}: pin or unpin one (e-Nabız "Favorilerim"). */
export async function GET() {
  const [session, deny] = await requirePatient();
  if (deny) return deny;
  const r = await query<{ favorite_pages: string[] }>("SELECT favorite_pages FROM users WHERE id = $1", [session.user.id]);
  return ok(r.rows[0]?.favorite_pages ?? []);
}

export async function PUT(req: NextRequest) {
  try {
    const [session, deny] = await requirePatient();
    if (deny) return deny;
    const [body, err] = await parseBody(req, schema);
    if (err) return err;
    const r = await query<{ favorite_pages: string[] }>(
      body.favorite
        ? `UPDATE users SET favorite_pages = CASE WHEN $2 = ANY(favorite_pages) THEN favorite_pages ELSE array_append(favorite_pages, $2) END
           WHERE id = $1 AND (cardinality(favorite_pages) < ${MAX_FAVORITES} OR $2 = ANY(favorite_pages)) RETURNING favorite_pages`
        : "UPDATE users SET favorite_pages = array_remove(favorite_pages, $2) WHERE id = $1 RETURNING favorite_pages",
      [session.user.id, body.href]);
    if (!r.rows.length) return fail(`You can pin up to ${MAX_FAVORITES} pages`, 400);
    return ok(r.rows[0].favorite_pages);
  } catch (e) {
    console.error("Favorites error:", e);
    return fail("Server error", 500);
  }
}
