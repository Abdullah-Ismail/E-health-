"use client";
import { createContext, useContext, useMemo } from "react";
import { LANG_COOKIE, translator, type Locale } from "./messages";

const Ctx = createContext<Locale>("en");

export function I18nProvider({ locale, children }: { locale: Locale; children: React.ReactNode }) {
  return <Ctx.Provider value={locale}>{children}</Ctx.Provider>;
}

export function useLocale() { return useContext(Ctx); }

export function useT() {
  const locale = useContext(Ctx);
  return useMemo(() => translator(locale), [locale]);
}

/** Save the choice for a year and reload so server-rendered text and direction change too. */
export function setLocale(locale: Locale) {
  document.cookie = `${LANG_COOKIE}=${locale}; path=/; max-age=${60 * 60 * 24 * 365}; samesite=lax`;
  window.location.reload();
}
