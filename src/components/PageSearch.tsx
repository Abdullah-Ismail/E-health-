"use client";
import { useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Search } from "lucide-react";
import { useT } from "@/lib/i18n/client";
import { ALL_NAV_ITEMS } from "@/components/Sidebar";

/** Header search box that jumps to a portal page by name (e-Nabız has one on every screen). */
export default function PageSearch() {
  const t = useT();
  const router = useRouter();
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [sel, setSel] = useState(0);
  const box = useRef<HTMLInputElement>(null);
  const items = useMemo(() => ALL_NAV_ITEMS.map((n) => ({ ...n, text: t(n.label) })), [t]);
  const hits = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!s) return [];
    return items.filter((n) => `${n.text} ${n.keywords ?? ""} ${n.href.split("/").pop()}`.toLowerCase().includes(s)).slice(0, 8);
  }, [q, items]);

  function go(href: string) { setQ(""); setOpen(false); box.current?.blur(); router.push(href); }

  return (
    <div className="relative hidden w-56 md:block">
      <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
      <input ref={box} type="search" value={q} placeholder={t("portal.search")} aria-label={t("portal.search")}
        className="w-full rounded-xl border border-slate-200 bg-slate-50 py-1.5 pe-3 ps-9 text-sm focus:border-health-300 focus:bg-white focus:outline-none"
        onChange={(e) => { setQ(e.target.value); setOpen(true); setSel(0); }}
        onFocus={() => setOpen(true)} onBlur={() => setTimeout(() => setOpen(false), 150)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") { e.preventDefault(); setSel((x) => Math.min(x + 1, hits.length - 1)); }
          else if (e.key === "ArrowUp") { e.preventDefault(); setSel((x) => Math.max(x - 1, 0)); }
          else if (e.key === "Enter" && hits[sel]) { e.preventDefault(); go(hits[sel].href); }
          else if (e.key === "Escape") setOpen(false);
        }} />
      {open && q.trim() && (
        <ul className="absolute inset-x-0 top-full z-30 mt-1 overflow-hidden rounded-xl border border-slate-200 bg-white py-1 shadow-lg" role="listbox">
          {hits.length === 0 ? <li className="px-3 py-2 text-sm text-slate-500">{t("portal.searchEmpty")}</li> : hits.map((n, i) => (
            <li key={n.href} role="option" aria-selected={i === sel}>
              <button onMouseDown={(e) => { e.preventDefault(); go(n.href); }}
                className={`flex w-full items-center gap-2 px-3 py-2 text-start text-sm ${i === sel ? "bg-health-50 text-health-800" : "text-slate-700 hover:bg-slate-50"}`}>
                <n.icon className="h-4 w-4 shrink-0" /> {n.text}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
