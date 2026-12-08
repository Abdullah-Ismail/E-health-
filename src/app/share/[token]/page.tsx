import Link from "next/link";
import { headers } from "next/headers";
import { getSession } from "@/lib/auth";
import { openShare } from "@/lib/sharing";
import SharedRecordView from "@/components/SharedRecordView";

export const dynamic = "force-dynamic";
export const metadata = { title: "Shared health record", robots: { index: false, follow: false } };

/** Public page for a shared link. Each opening is logged in the patient's access log. */
export default async function SharedLinkPage({ params }: { params: { token: string } }) {
  const session = await getSession();
  const h = headers();
  const req = new Request("http://share.local", { headers: { "x-forwarded-for": h.get("x-forwarded-for") ?? "", "user-agent": h.get("user-agent") ?? "" } });
  const r = /^[A-Za-z0-9_-]{20,64}$/.test(params.token)
    ? await openShare({ token: params.token }, { userId: session ? session.actingAs?.guardianId ?? session.user.id : null, name: null }, req)
    : { ok: false as const, status: 404, error: "This link is not valid." };
  if (!r.ok) {
    return (
      <div className="mx-auto max-w-md p-8">
        <div className="card text-center">
          <h1 className="text-lg font-semibold text-slate-900">Shared record unavailable</h1>
          <p className="mt-2 text-sm text-slate-600">{r.error}</p>
          {r.status === 401 && <Link className="btn-primary mt-4 inline-flex" href={`/login?redirect=${encodeURIComponent(`/share/${params.token}`)}`}>Sign in</Link>}
        </div>
      </div>
    );
  }
  return <SharedRecordView patient={r.patient} share={r.share} record={r.record} />;
}
