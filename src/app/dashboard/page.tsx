import Link from "next/link";
import { redirect } from "next/navigation";
import { format } from "date-fns";
import {
  AlertTriangle, ArrowRight, Building2, Calendar, CalendarDays, ClipboardList, FileBadge, MapPin, MessageSquare, Phone,
  Pill, Settings, ShieldCheck, Siren, Stethoscope, TrendingUp, HeartPulse, type LucideIcon,
} from "lucide-react";
import { getSession } from "@/lib/auth";
import { closedSections } from "@/lib/section-lock";
import { query } from "@/lib/db";
import { getDiseases, getFamilyPhysician, getScreenings, getUpcoming, getVisits } from "@/lib/portal";
import { screeningStatus } from "@/lib/screening";
import { todaysDoses } from "@/lib/self-records";
import { EncounterBadge } from "@/components/portal-ui";
import MiniCalendar from "@/components/MiniCalendar";
import { getT } from "@/lib/i18n/server";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const session = await getSession();
  if (!session) redirect("/login");
  const u = session.user;
  const uid = u.id;
  const t = getT();

  const closed = await closedSections(session); // protected sections stay hidden here too until unlocked
  const [visits, upcoming, family, diseases, screenings, vitals, meds, alerts, doses] = await Promise.all([
    closed.has("visits") ? Promise.resolve([]) : getVisits(uid, { limit: 4 }),
    getUpcoming(uid, 20),
    getFamilyPhysician(uid),
    getDiseases(uid),
    getScreenings(uid),
    query<Record<string, string | number | null>>("SELECT * FROM vital_signs WHERE patient_id = $1 ORDER BY recorded_at DESC LIMIT 1", [uid]),
    query<{ name: string; dosage: string; frequency: string }>(
      `SELECT DISTINCT ON (name) name, dosage, frequency FROM medications
       WHERE patient_id = $1 AND status = 'active' ORDER BY name, start_date DESC LIMIT 6`, [uid]),
    query<{ title: string; body: string | null; type: string }>(
      "SELECT title, body, type FROM notifications WHERE user_id = $1 AND read = FALSE ORDER BY created_at DESC LIMIT 2", [uid]),
    todaysDoses(uid),
  ]);

  const screeningDue = screeningStatus(u.dateOfBirth, u.gender, screenings, diseases).filter((s) => s.status === "overdue" || s.status === "due");
  const conditions = closed.has("diseases") ? [] : [...diseases].reverse().filter((d) => d.status !== "resolved") // oldest first, so "since" is the first diagnosis
    .filter((d, i, arr) => arr.findIndex((x) => x.description === d.description) === i).slice(0, 5);

  const v = vitals.rows[0];
  const vitalRows = v ? [
    v.blood_pressure_systolic != null && { label: "Blood pressure", value: `${v.blood_pressure_systolic}/${v.blood_pressure_diastolic}`, unit: "mmHg", normal: Number(v.blood_pressure_systolic) < 130 },
    v.heart_rate != null && { label: "Heart rate", value: String(v.heart_rate), unit: "bpm", normal: Number(v.heart_rate) >= 60 && Number(v.heart_rate) <= 100 },
    v.blood_glucose != null && { label: "Blood glucose", value: String(parseFloat(String(v.blood_glucose))), unit: "mg/dL", normal: parseFloat(String(v.blood_glucose)) < 126 },
    v.bmi != null && { label: "BMI", value: String(parseFloat(String(v.bmi))), unit: "kg/m²", normal: parseFloat(String(v.bmi)) < 25 },
  ].filter(Boolean) as { label: string; value: string; unit: string; normal: boolean }[] : [];

  const hour = new Date().getHours();
  const greeting = hour < 12 ? t("home.morning") : hour < 18 ? t("home.afternoon") : t("home.evening");

  const actions: { label: string; hint: string; href: string; icon: LucideIcon; tone: string }[] = [
    { label: t("home.qa.medication"), hint: t("home.qa.medicationHint"), href: "/dashboard/prescriptions", icon: Pill, tone: "bg-blue-50 text-blue-600" },
    { label: t("home.qa.book"), hint: t("home.qa.bookHint"), href: "/dashboard/appointments", icon: Calendar, tone: "bg-health-50 text-health-600" },
    { label: t("home.qa.emergency"), hint: t("home.qa.emergencyHint"), href: "/dashboard/emergency", icon: Siren, tone: "bg-red-50 text-red-600" },
    { label: t("home.qa.nearby"), hint: t("home.qa.nearbyHint"), href: "/dashboard/map", icon: MapPin, tone: "bg-amber-50 text-amber-600" },
    { label: t("home.qa.reports"), hint: t("home.qa.reportsHint"), href: "/dashboard/reports", icon: FileBadge, tone: "bg-indigo-50 text-indigo-600" },
    { label: t("home.qa.settings"), hint: t("home.qa.settingsHint"), href: "/dashboard/settings", icon: Settings, tone: "bg-slate-100 text-slate-600" },
  ];

  return (
    <div className="mx-auto max-w-7xl p-4 sm:p-6 lg:p-8">
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-slate-900">{greeting}, {u.firstName}</h1>
        <p className="mt-1 text-sm text-slate-500">{format(new Date(), "EEEE d MMMM yyyy")} · {t("home.sub")}</p>
      </div>

      {/* Alerts */}
      <div className="space-y-2">
        {screeningDue.map((s) => (
          <Link key={s.program.key} href="/dashboard/screening"
            className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 hover:bg-amber-100/60">
            <ShieldCheck className="mt-0.5 w-4 h-4 shrink-0" />
            <span className="flex-1">
              <span className="font-medium">{s.program.name} screening is {s.status === "overdue" ? "overdue" : "due"}.</span>{" "}
              {s.program.test} — {s.program.every.toLowerCase()} for {s.program.who.toLowerCase()}. Book at {family?.facility_name ?? "your primary health care center"}.
            </span>
            <ArrowRight className="mt-0.5 w-4 h-4 shrink-0" />
          </Link>
        ))}
        {alerts.rows.map((a, i) => (
          <Link key={i} href="/dashboard/notifications"
            className="flex items-start gap-3 rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-900 hover:bg-blue-100/60">
            <AlertTriangle className="mt-0.5 w-4 h-4 shrink-0" />
            <span><span className="font-medium">{a.title}.</span> {a.body}</span>
          </Link>
        ))}
      </div>

      {/* Recent visits + family physician */}
      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-3">
        <section className="card lg:col-span-2">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="font-semibold text-slate-900">{t("home.recentVisits")}</h2>
            <Link href="/dashboard/visits" className="inline-flex items-center gap-1 text-sm font-medium text-health-600 hover:underline">
              All visits <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
          {visits.length === 0 ? (
            <p className="text-sm text-slate-500">No visits on your record yet.</p>
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {visits.map((vi) => (
                <Link key={vi.id} href={`/dashboard/visits#${vi.id}`}
                  className="group rounded-xl border border-slate-200 p-4 transition hover:border-health-200 hover:bg-health-50/30">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                      <CalendarDays className="w-4 h-4 text-health-600" /> {format(new Date(vi.scheduled_at), "d MMM yyyy")}
                    </div>
                    <EncounterBadge type={vi.encounter_type} />
                  </div>
                  <div className="mt-3 flex items-start gap-2 text-sm text-slate-700">
                    <Building2 className="mt-0.5 w-4 h-4 shrink-0 text-slate-400" />
                    <span className="line-clamp-2">{vi.facility_name ?? "—"}</span>
                  </div>
                  <div className="mt-1.5 flex items-center gap-2 text-sm text-slate-600">
                    <Stethoscope className="w-4 h-4 shrink-0 text-slate-400" />
                    <span className="truncate">{vi.department} · Dr. {vi.doctor_name}</span>
                  </div>
                  {vi.diagnoses[0] && <div className="mt-2 truncate text-xs text-slate-500">{vi.diagnoses[0].description}</div>}
                </Link>
              ))}
            </div>
          )}
        </section>

        <section className="card flex flex-col">
          <h2 className="mb-4 font-semibold text-slate-900">{t("home.familyPhysician")}</h2>
          {family ? (
            <>
              <div className="flex items-center gap-3">
                <span className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-health-100 text-base font-semibold text-health-800">
                  {family.name.split(" ").map((p) => p[0]).slice(0, 2).join("")}
                </span>
                <div className="min-w-0">
                  <div className="font-semibold text-slate-900">Dr. {family.name}</div>
                  <div className="text-sm text-slate-500">{family.specialization}</div>
                </div>
              </div>
              <div className="mt-4 space-y-2 text-sm text-slate-600">
                <div className="flex items-start gap-2"><Building2 className="mt-0.5 w-4 h-4 shrink-0 text-slate-400" />{family.facility_name}</div>
                {family.facility_phone && (
                  <a href={`tel:${family.facility_phone.replace(/\s/g, "")}`} className="flex items-center gap-2 hover:text-health-700">
                    <Phone className="w-4 h-4 shrink-0 text-slate-400" />{family.facility_phone}
                  </a>
                )}
                <div className="flex items-center gap-2"><ClipboardList className="w-4 h-4 shrink-0 text-slate-400" />
                  {family.last_visit ? `Last seen ${format(new Date(family.last_visit), "d MMM yyyy")}` : "No visit with your family physician yet"}
                </div>
              </div>
              <div className="mt-auto grid grid-cols-2 gap-2 pt-5">
                <Link href="/dashboard/appointments" className="btn-primary justify-center px-3 text-xs">Book visit</Link>
                <Link href="/dashboard/chat" className="btn-secondary justify-center px-3 text-xs"><MessageSquare className="w-3.5 h-3.5" /> Message</Link>
              </div>
            </>
          ) : (
            <p className="text-sm text-slate-500">You are not registered with a family physician yet. Visit your nearest primary health care center to register.</p>
          )}
        </section>
      </div>

      {/* Calendar + quick actions */}
      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-3">
        <section className="card">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-semibold text-slate-900">{t("home.myAppointments")}</h2>
            <span className="text-xs text-slate-500">{upcoming.length} upcoming</span>
          </div>
          <MiniCalendar events={upcoming.map((a) => ({
            id: a.id, at: a.scheduled_at, title: `Dr. ${a.doctor_name}`, subtitle: `${a.department} · ${a.facility_name ?? ""}`,
          }))} />
        </section>

        <section className="card lg:col-span-2">
          <h2 className="mb-4 font-semibold text-slate-900">{t("home.quickActions")}</h2>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
            {actions.map((a) => (
              <Link key={a.label} href={a.href}
                className="flex flex-col gap-3 rounded-xl border border-slate-200 p-4 transition hover:border-health-200 hover:shadow-sm">
                <span className={`grid h-10 w-10 place-items-center rounded-xl ${a.tone}`}><a.icon className="w-5 h-5" /></span>
                <span>
                  <span className="block text-sm font-semibold text-slate-800">{a.label}</span>
                  <span className="mt-0.5 block text-xs text-slate-500">{a.hint}</span>
                </span>
              </Link>
            ))}
          </div>
        </section>
      </div>

      {/* Health summary */}
      <div className="mt-6 grid grid-cols-1 gap-6 md:grid-cols-3">
        <section className="card">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-semibold text-slate-900">{t("home.latestVitals")}</h2>
            <TrendingUp className="w-4 h-4 text-health-600" />
          </div>
          {vitalRows.length === 0 ? <p className="text-sm text-slate-500">No vitals recorded yet.</p> : (
            <div>
              {vitalRows.map((row) => (
                <div key={row.label} className="flex items-center justify-between border-b border-slate-100 py-2 last:border-0">
                  <span className="text-sm text-slate-600">{row.label}</span>
                  <span className="flex items-center gap-2">
                    <span className="font-semibold text-slate-900">{row.value}</span>
                    <span className="text-xs text-slate-400">{row.unit}</span>
                    <span className={row.normal ? "badge-normal" : "badge-high"}>{row.normal ? "normal" : "high"}</span>
                  </span>
                </div>
              ))}
              {v && <p className="pt-2 text-[11px] text-slate-400">Recorded {format(new Date(String(v.recorded_at)), "d MMM yyyy")}</p>}
            </div>
          )}
        </section>

        <section className="card">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-semibold text-slate-900">{t("home.conditions")}</h2>
            <Link href="/dashboard/diseases" className="text-xs font-medium text-health-600 hover:underline">View all</Link>
          </div>
          {conditions.length === 0 ? <p className="text-sm text-slate-500">No ongoing conditions.</p> : (
            <ul className="space-y-2.5">
              {conditions.map((d) => (
                <li key={d.id} className="flex items-start gap-2.5">
                  <HeartPulse className="mt-0.5 w-4 h-4 shrink-0 text-red-400" />
                  <span className="min-w-0">
                    <span className="block text-sm text-slate-800">{d.description}</span>
                    <span className="block text-xs text-slate-400">{d.icd_code} · since {format(new Date(d.diagnosed_at), "MMM yyyy")}</span>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="card">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-semibold text-slate-900">{t("home.medications")}</h2>
            <Link href="/dashboard/prescriptions" className="text-xs font-medium text-health-600 hover:underline">Prescriptions</Link>
          </div>
          {doses.length > 0 && (
            <div className="mb-3 rounded-xl bg-blue-50/60 p-3" data-card="today-doses">
              <div className="mb-1.5 flex items-center justify-between">
                <span className="text-xs font-semibold text-blue-900">{t("home.todayDoses")}</span>
                <Link href="/dashboard/medicines" className="text-xs font-medium text-health-600 hover:underline">{doses.filter((d) => d.taken).length}/{doses.length}</Link>
              </div>
              {doses.every((d) => d.taken) ? <p className="text-xs text-blue-900">{t("home.allTaken")}</p> : (
                <ul className="space-y-1">
                  {doses.filter((d) => !d.taken).slice(0, 4).map((d) => (
                    <li key={d.reminderId + d.time} className="flex gap-2 text-xs text-slate-700"><span className="w-10 font-mono text-slate-500">{d.time}</span>{d.medicine}{d.dose && <span className="text-slate-400">{d.dose}</span>}</li>
                  ))}
                </ul>
              )}
            </div>
          )}
          {meds.rows.length === 0 ? <p className="text-sm text-slate-500">No active medications.</p> : (
            <ul className="space-y-2.5">
              {meds.rows.map((m) => (
                <li key={m.name} className="flex items-start gap-2.5">
                  <Pill className="mt-0.5 w-4 h-4 shrink-0 text-blue-400" />
                  <span className="min-w-0">
                    <span className="block text-sm text-slate-800">{m.name} <span className="text-slate-500">{m.dosage}</span></span>
                    <span className="block text-xs text-slate-400">{m.frequency}</span>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
