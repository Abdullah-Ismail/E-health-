"use client";
import { Languages } from "lucide-react";
import { LOCALES, LOCALE_NAMES, type Locale } from "@/lib/i18n/messages";
import { setLocale, useLocale, useT } from "@/lib/i18n/client";

export default function LanguageSwitcher({ compact = false }: { compact?: boolean }) {
  const locale = useLocale();
  const t = useT();
  return (
    <label className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2 py-1 text-sm text-slate-600" title={t("common.language")}>
      <Languages className="w-4 h-4 shrink-0" aria-hidden />
      <span className="sr-only">{t("common.language")}</span>
      <select value={locale} onChange={(e) => setLocale(e.target.value as Locale)}
        className={`bg-transparent outline-none ${compact ? "max-w-[5.5rem]" : ""}`} aria-label={t("common.language")}>
        {LOCALES.map((l) => <option key={l} value={l}>{LOCALE_NAMES[l]}</option>)}
      </select>
    </label>
  );
}
