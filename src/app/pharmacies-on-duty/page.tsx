import Link from "next/link";
import { Moon, Phone, MapPin, Heart } from "lucide-react";
import { pharmaciesOnDuty, dutyRoster } from "@/lib/public-health";
import { fmtDate } from "@/components/portal-ui";

export const dynamic = "force-dynamic";
export const metadata = { title: "Pharmacies on duty · eHealth" };

/** Public page: pharmacies open tonight and the rota for the week (e-Nabız "Nöbetçi eczaneler"). No sign-in. */
export default async function DutyPharmaciesPage() {
  const [now, roster] = await Promise.all([pharmaciesOnDuty(), dutyRoster(7)]);
  const days = Array.from(new Set(roster.map((r) => r.duty_date)));
  return (
    <div className="min-h-screen bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-3xl items-center gap-2 px-4 py-4">
          <Link href="/" className="flex items-center gap-2"><span className="grid h-8 w-8 place-items-center rounded-xl bg-health-600 text-white"><Heart className="h-4 w-4" /></span><span className="font-semibold text-slate-900">eHealth</span></Link>
        </div>
      </header>
      <main className="mx-auto max-w-3xl p-4 sm:p-6">
        <h1 className="flex items-center gap-2 text-2xl font-bold text-slate-900"><Moon className="h-6 w-6 text-indigo-500" /> Pharmacies on duty</h1>
        <p className="mt-1 text-sm text-slate-500">Pharmacies open at night and on holidays. Night duty runs from the evening to the next morning.</p>

        <section className="mt-6" data-section="now">
          <h2 className="mb-3 font-semibold text-slate-900">Open now</h2>
          {now.length === 0 ? <p className="card text-sm text-slate-600">No pharmacy is on night duty right now. Daytime pharmacies keep their normal hours; the rota below shows tonight.</p> : now.map((p) => (
            <div key={p.id} className="card mb-3 flex flex-wrap items-center gap-3 border-indigo-200">
              <div className="min-w-0 flex-1">
                <div className="font-semibold text-slate-900">{p.name}{p.name_ar && <span className="mx-2 font-normal text-slate-500" dir="rtl">{p.name_ar}</span>}</div>
                <div className="mt-0.5 flex items-center gap-1 text-sm text-slate-500"><MapPin className="h-3.5 w-3.5" /> {p.address ?? p.district}</div>
                <div className="text-xs text-slate-500">Until {p.ends_at}</div>
              </div>
              {p.phone && <a href={`tel:${p.phone.replace(/\s/g, "")}`} className="btn-primary inline-flex items-center gap-1.5 text-sm"><Phone className="h-4 w-4" /> {p.phone}</a>}
              {p.latitude && <a href={`https://www.openstreetmap.org/?mlat=${p.latitude}&mlon=${p.longitude}#map=17/${p.latitude}/${p.longitude}`} target="_blank" rel="noreferrer" className="btn-secondary text-sm">Map</a>}
            </div>
          ))}
        </section>

        <section className="mt-8">
          <h2 className="mb-3 font-semibold text-slate-900">This week</h2>
          <div className="card divide-y divide-slate-100 p-0">
            {days.map((d) => (
              <div key={d} className="flex flex-wrap gap-3 p-3 text-sm">
                <span className="w-32 font-medium text-slate-700">{fmtDate(`${d}T12:00:00`, "EEE d MMM")}</span>
                <span className="flex-1 text-slate-800">{roster.filter((r) => r.duty_date === d).map((r) => `${r.name} (${r.district}, ${r.starts_at} to ${r.ends_at})`).join(" · ")}</span>
              </div>
            ))}
            {days.length === 0 && <p className="p-3 text-sm text-slate-500">No rota published yet.</p>}
          </div>
        </section>
      </main>
    </div>
  );
}
