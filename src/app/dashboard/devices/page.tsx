import { redirect } from "next/navigation";
import { Cpu, Glasses } from "lucide-react";
import { getSession } from "@/lib/auth";
import { query } from "@/lib/db";
import { EmptyState, FacilityTag, PageHeader, Pill, fmtDate } from "@/components/portal-ui";

export const dynamic = "force-dynamic";

const MRI: Record<string, { l: string; t: "green" | "amber" | "red" | "slate" }> = {
  safe: { l: "MRI safe", t: "green" }, conditional: { l: "MRI only under conditions", t: "amber" }, unsafe: { l: "No MRI", t: "red" }, unknown: { l: "MRI safety unknown", t: "slate" },
};
const dio = (v: string | null) => (v == null ? "—" : `${Number(v) > 0 ? "+" : ""}${Number(v).toFixed(2)}`);

/** Medical devices and implants, and glasses prescriptions (e-Nabız "Tıbbi cihazlarım", "Gözlük reçetelerim"). */
export default async function DevicesPage() {
  const session = await getSession();
  if (!session) redirect("/login");
  const [devices, optical] = await Promise.all([
    query(`SELECT x.*, f.name AS facility_name FROM medical_devices x LEFT JOIN facilities f ON f.id = x.facility_id
           WHERE x.patient_id = $1 ORDER BY (x.removed_at IS NULL) DESC, x.implanted_at DESC NULLS LAST`, [session.user.id]),
    query(`SELECT x.*, f.name AS facility_name, u.first_name || ' ' || u.last_name AS doctor_name FROM optical_prescriptions x
           LEFT JOIN facilities f ON f.id = x.facility_id LEFT JOIN users u ON u.id = x.doctor_id
           WHERE x.patient_id = $1 ORDER BY x.prescribed_at DESC`, [session.user.id]),
  ]);
  return (
    <div className="mx-auto max-w-5xl p-4 sm:p-6 lg:p-8">
      <PageHeader icon={Cpu} title="Devices & glasses" subtitle="Implants and medical devices in your body, and your glasses and contact lens prescriptions" />
      <h2 className="mb-3 font-semibold text-slate-900">Devices and implants</h2>
      {devices.rows.length === 0 ? <EmptyState icon={Cpu} title="No devices recorded" body="Pacemakers, stents, joint replacements and other implants your doctors record will appear here." /> : (
        <div className="card divide-y divide-slate-100 p-0">
          {devices.rows.map((d) => (
            <div key={d.id} className="p-4" data-device={d.device_type}>
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-medium text-slate-900">{d.device_type}</span>
                {d.body_site && <span className="text-sm text-slate-500">· {d.body_site}</span>}
                <Pill tone={MRI[d.mri_safety].t}>{MRI[d.mri_safety].l}</Pill>
                {d.removed_at && <Pill>Removed {fmtDate(d.removed_at)}</Pill>}
              </div>
              <div className="mt-1 text-sm text-slate-600">{[d.manufacturer, d.model, d.serial_number && `serial ${d.serial_number}`].filter(Boolean).join(" · ")}</div>
              <div className="mt-1 flex flex-wrap gap-x-4 text-xs text-slate-500">{d.implanted_at && <span>Since {fmtDate(d.implanted_at)}</span>}<FacilityTag name={d.facility_name} /></div>
              {d.notes && <p className="mt-1 text-sm text-slate-500">{d.notes}</p>}
            </div>
          ))}
        </div>
      )}
      <h2 className="mb-3 mt-8 flex items-center gap-2 font-semibold text-slate-900"><Glasses className="h-5 w-5 text-slate-400" /> Glasses and contact lenses</h2>
      {optical.rows.length === 0 ? <p className="text-sm text-slate-500">No glasses prescriptions recorded.</p> : (
        <div className="grid gap-4 md:grid-cols-2">
          {optical.rows.map((o, i) => (
            <div key={o.id} className="card" data-optical={o.id}>
              <div className="flex items-center justify-between">
                <span className="font-medium text-slate-900">{o.lens_type === "contact" ? "Contact lenses" : "Glasses"}</span>
                {i === 0 ? <Pill tone="green">Latest</Pill> : <span className="text-xs text-slate-400">{fmtDate(o.prescribed_at)}</span>}
              </div>
              <table className="mt-3 w-full text-sm">
                <thead><tr className="text-xs text-slate-400"><th className="text-start font-medium">Eye</th><th className="font-medium">Sphere</th><th className="font-medium">Cylinder</th><th className="font-medium">Axis</th></tr></thead>
                <tbody className="text-center">
                  <tr><td className="text-start text-slate-600">Right</td><td>{dio(o.re_sph)}</td><td>{dio(o.re_cyl)}</td><td>{o.re_axis ?? "—"}</td></tr>
                  <tr><td className="text-start text-slate-600">Left</td><td>{dio(o.le_sph)}</td><td>{dio(o.le_cyl)}</td><td>{o.le_axis ?? "—"}</td></tr>
                </tbody>
              </table>
              <div className="mt-2 text-xs text-slate-500">{[o.add_power && `Add ${dio(o.add_power)}`, o.pd_mm && `PD ${Number(o.pd_mm)} mm`, fmtDate(o.prescribed_at), o.doctor_name && `Dr. ${o.doctor_name}`, o.facility_name].filter(Boolean).join(" · ")}</div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
