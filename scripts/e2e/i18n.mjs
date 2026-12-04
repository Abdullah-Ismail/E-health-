// Languages: English, Arabic and Kurdish (Sorani), with right-to-left layout.
import { check, done, BASE } from "./lib.mjs";

console.log("Arabic and Kurdish, right to left");
const page = async (path, headers) => (await fetch(BASE + path, { headers })).text();
let h = await page("/", {});
check("English by default, left to right", /<html[^>]*lang="en"[^>]*dir="ltr"/.test(h));
h = await page("/", { Cookie: "ehealth_lang=ar" });
check("Arabic from the language cookie, right to left", /<html[^>]*lang="ar"[^>]*dir="rtl"/.test(h) && h.includes("سجلك الصحي"));
h = await page("/login", { Cookie: "ehealth_lang=ckb" });
check("Kurdish (Sorani) sign-in page, right to left", /<html[^>]*lang="ckb"[^>]*dir="rtl"/.test(h) && h.includes("بەخێربێیتەوە"));
h = await page("/", { "Accept-Language": "ar-IQ,ar;q=0.9,en;q=0.5" });
check("browser language is used when no choice was saved", /dir="rtl"/.test(h));
h = await page("/", { Cookie: "ehealth_lang=xx" });
check("unknown language falls back to English", /lang="en"/.test(h));
done();
