import { cookies, headers } from "next/headers";
import { LANG_COOKIE, isLocale, translator, type Locale } from "./messages";

/** The visitor's language: cookie, else the browser's Accept-Language, else English. */
export function getLocale(): Locale {
  const c = cookies().get(LANG_COOKIE)?.value;
  if (isLocale(c)) return c;
  const accept = (headers().get("accept-language") || "").toLowerCase();
  for (const part of accept.split(",")) {
    const tag = part.trim().split(";")[0];
    if (tag.startsWith("ckb") || tag === "ku-iq" || tag.startsWith("ku-arab")) return "ckb";
    if (tag.startsWith("ar")) return "ar";
    if (tag.startsWith("en")) return "en";
  }
  return "en";
}

export function getT() {
  return translator(getLocale());
}
