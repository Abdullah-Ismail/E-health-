import { NextRequest } from "next/server";
import { z } from "zod";
import { query } from "@/lib/db";
import { requirePatient } from "@/lib/patient-guard";
import {
  SHARE_CATEGORIES, SHARE_CATEGORY_LABELS, TEMPORARY_DAYS, MAX_ACTIVE_SHARES,
  createShare, countActiveShares, listMyShares, listSharedWithMe,
} from "@/lib/sharing";
import { logAudit } from "@/lib/audit";
import { createNotification } from "@/lib/notifications";
import { ok, fail, parseBody } from "@/lib/api";

/** My shares, the ones shared with me, and the options for a new share. */
export async function GET() {
  try {
    const [session, deny] = await requirePatient();
    if (deny) return deny;
    const [mine, withMe] = await Promise.all([
      listMyShares(session.user.id),
      // "Shared with me" belongs to the person signed in, not to a child they are viewing
      session.actingAs ? Promise.resolve([]) : listSharedWithMe(session.user.id),
    ]);
    return ok({
      mine, withMe,
      categories: SHARE_CATEGORIES.map((id) => ({ id, label: SHARE_CATEGORY_LABELS[id] })),
      temporaryDays: TEMPORARY_DAYS,
    });
  } catch (e) {
    console.error("Shares GET error:", e);
    return fail("Server error", 500);
  }
}

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD").refine((d) => !Number.isNaN(Date.parse(d)), "Not a real date");
const schema = z.object({
  categories: z.array(z.enum(SHARE_CATEGORIES)).min(1, "Choose at least one part of your record"),
  dataFrom: isoDate.nullable().optional(),
  dataTo: isoDate.nullable().optional(),
  mode: z.enum(["temporary", "ongoing"]),
  days: z.number().int().refine((d) => (TEMPORARY_DAYS as readonly number[]).includes(d), "Choose 1, 3, 7 or 30 days").optional(),
  recipientLabel: z.string().trim().max(120).optional(),
  recipientNationalId: z.string().regex(/^\d{12}$/, "A national ID has 12 digits").optional(),
}).refine((b) => b.mode === "ongoing" || b.days, { message: "Choose how many days", path: ["days"] })
  .refine((b) => !b.dataFrom || !b.dataTo || b.dataFrom <= b.dataTo, { message: "The start date is after the end date", path: ["dataTo"] });

export async function POST(req: NextRequest) {
  try {
    const [session, deny] = await requirePatient();
    if (deny) return deny;
    const [body, err] = await parseBody(req, schema);
    if (err) return err;
    const patientId = session.user.id;
    if ((await countActiveShares(patientId)) >= MAX_ACTIVE_SHARES) return fail(`You can have ${MAX_ACTIVE_SHARES} open shares at a time. Stop one first.`, 409);

    let recipient: { id: string; first_name: string; last_name: string } | null = null;
    if (body.recipientNationalId) {
      const r = await query<{ id: string; first_name: string; last_name: string; role: string }>(
        "SELECT id, first_name, last_name, role FROM users WHERE national_id = $1 AND account_status = 'active'", [body.recipientNationalId]);
      const u = r.rows[0];
      if (!u || u.role !== "patient") return fail("No eHealth account with this national ID", 404, { recipientNationalId: "No account found" });
      if (u.id === patientId) return fail("You cannot share with yourself", 400, { recipientNationalId: "That is your own ID" });
      recipient = u;
    }

    const share = await createShare({
      patientId, createdBy: session.actingAs?.guardianId ?? patientId, categories: Array.from(new Set(body.categories)),
      dataFrom: body.dataFrom ?? null, dataTo: body.dataTo ?? null, mode: body.mode, days: body.days ?? null,
      recipientLabel: body.recipientLabel || (recipient ? `${recipient.first_name} ${recipient.last_name}` : null),
      recipientUserId: recipient?.id ?? null,
    });
    await logAudit(session.actingAs?.guardianId ?? patientId, "CREATE_SHARE", "record_shares", share.id, req, {
      patientId, categories: body.categories, mode: body.mode, days: body.days ?? null, toAccount: !!recipient,
    });
    if (recipient) {
      await createNotification(recipient.id, "system", "Health records shared with you",
        `${session.user.firstName} ${session.user.lastName} shared part of their health record with you. Open it from Sharing, under "Shared with me".`,
        { shareId: share.id });
    }
    const base = process.env.NEXT_PUBLIC_APP_URL || new URL(req.url).origin;
    return ok({ id: share.id, link: recipient ? null : `${base}/share/${share.token}`, shares: await listMyShares(patientId) },
      { status: 201, message: recipient ? `Shared with ${recipient.first_name}` : "Link created. Copy it now: it is shown only once." });
  } catch (e) {
    console.error("Shares POST error:", e);
    return fail("Server error", 500);
  }
}
