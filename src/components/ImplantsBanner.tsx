// Warning line on clinical charts: implants (with MRI safety) and donation declarations.
import { Cpu, HandHeart } from "lucide-react";

const MRI: Record<string, string> = { safe: "MRI safe", conditional: "MRI conditional", unsafe: "NO MRI", unknown: "MRI safety unknown" };
const DONOR: Record<string, string> = { organ: "organ donor", bone_marrow: "bone marrow donor", blood: "blood donor" };

/* eslint-disable @typescript-eslint/no-explicit-any */
export default function ImplantsBanner({ devices = [], donations = [] }: { devices?: any[]; donations?: any[] }) {
  const active = devices.filter((d) => !d.removed_at);
  if (!active.length && !donations.length) return null;
  return (
    <div className="flex flex-wrap items-center gap-x-5 gap-y-1 rounded-xl border border-violet-200 bg-violet-50 px-4 py-2.5 text-sm text-violet-900" data-banner="implants">
      {active.length > 0 && (
        <span className="inline-flex items-center gap-1.5"><Cpu className="h-4 w-4 shrink-0" /><b>Implants:</b>
          {active.map((d) => `${d.device_type}${d.body_site ? ` (${d.body_site})` : ""}, ${MRI[d.mri_safety]}`).join("; ")}</span>
      )}
      {donations.length > 0 && (
        <span className="inline-flex items-center gap-1.5"><HandHeart className="h-4 w-4 shrink-0" />Registered {donations.map((d) => DONOR[d.kind]).join(", ")}</span>
      )}
    </div>
  );
}
