import { redirect } from "next/navigation";
import { headers } from "next/headers";
import Link from "next/link";
import { getSession } from "@/lib/auth";
import { openShare } from "@/lib/sharing";
import SharedRecordView from "@/components/SharedRecordView";

export const dynamic = "force-dynamic";

/** A share someone sent to my account: opens only while I am signed in. */
export default async function ReceivedSharePage({ params }: { params: { id: string } }) {
  const session = await getSession();
  if (!session) redirect(`/login?redirect=${encodeURIComponent(`/share/r/${params.id}`)}`);
  const h = headers();
  const req = new Request("http://share.local", { headers: { "x-forwarded-for": h.get("x-forwarded-for") ?? "", "user-agent": h.get("user-agent") ?? "" } });
  const r = /^[0-9a-f-]{36}$/i.test(params.id)
    ? await openShare({ id: params.id }, { userId: session.actingAs?.guardianId ?? session.user.id, name: null }, req)
    : { ok: false as const, status: 404, error: "Not found" };
  if (!r.ok) {
    return <div className="mx-auto max-w-md p-8"><div className="card text-center"><p className="text-sm text-slate-600">{r.error}</p>
      <Link className="btn-secondary mt-4 inline-flex" href="/dashboard/sharing">Back to Sharing</Link></div></div>;
  }
  return <SharedRecordView patient={r.patient} share={r.share} record={r.record} />;
}
