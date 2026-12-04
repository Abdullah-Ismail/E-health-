// Family accounts (parent sees child's record) and SMS one-time code sign-in.
import { Client, check, done, db, one } from "./lib.mjs";

console.log("Family accounts");
const sara = await one(`SELECT id, national_id, phone FROM users WHERE email = 'sara@example.com'`);
const yusuf = await one(`SELECT c.id, c.national_id, c.date_of_birth FROM guardian_links g JOIN users c ON c.id = g.child_id WHERE g.guardian_id = $1 AND g.status = 'active'`, [sara.id]);

const mom = new Client(); await mom.login("sara@example.com");
let r = await mom.get("/api/family");
check("parent sees her verified child", r.json.data?.links?.some((l) => l.child_id === yusuf.id && l.status === "active"), r.json);

r = await mom.post("/api/family/switch", { childId: yusuf.id });
check("parent switches to the child's record", r.json.success, r.json);
r = await mom.get("/api/health-records/vaccinations");
const vax = r.json.data || [];
check("portal now shows the child's vaccinations", Array.isArray(vax) && vax.length > 3 && vax.every((v) => v.patient_id === yusuf.id), { n: vax.length });
r = await mom.post("/api/user/password", { currentPassword: "password123", newPassword: "whatever123", confirmPassword: "whatever123" });
check("password change is blocked while viewing a child", r.status === 403, r.status);
const log = await one(`SELECT COUNT(*)::int AS n FROM audit_logs WHERE patient_id = $1 AND action = 'GUARDIAN_VIEW' AND created_at > NOW() - INTERVAL '1 minute'`, [yusuf.id]);
check("switch is written to the child's access log", log.n >= 1, log);
r = await mom.post("/api/family/switch", { childId: null });
r = await mom.get("/api/user/profile");
check("back to her own record", r.json.data?.id === sara.id, r.json.data?.id);

// A stranger can't switch to someone else's child
const stranger = new Client(); await stranger.login("dr.mansour@example.com");
r = await stranger.post("/api/family/switch", { childId: yusuf.id });
check("non-patients can't use family switching", r.status === 403, r.status);

// New link request -> desk verifies
const kid = await one(
  `SELECT c.id, c.national_id, to_char(c.date_of_birth, 'YYYY-MM-DD') AS dob FROM users c
   WHERE c.role = 'patient' AND c.date_of_birth > CURRENT_DATE - INTERVAL '17 years' AND c.id != $1
     AND NOT EXISTS (SELECT 1 FROM guardian_links g WHERE g.guardian_id = $2 AND g.child_id = c.id) LIMIT 1`, [yusuf.id, sara.id]);
r = await mom.post("/api/family/links", { nationalId: kid.national_id, dateOfBirth: "2001-01-01", relationship: "mother" });
check("wrong date of birth is refused", r.status === 404, r.json);
r = await mom.post("/api/family/links", { nationalId: kid.national_id, dateOfBirth: kid.dob, relationship: "mother" });
check("link request created as pending", r.json.success && r.json.data.status === "pending", r.json);
const linkId = r.json.data?.id;
r = await mom.post("/api/family/switch", { childId: kid.id });
check("pending link does not open the record", r.status === 403, r.status);

const desk = new Client(); await desk.login("admin.gth@town.ehealth.iq");
r = await desk.get(`/api/hospital/family-links?q=${sara.national_id}`);
check("desk finds the request by the parent's national ID", r.json.data?.some((x) => x.id === linkId), r.json);
r = await desk.req("PATCH", `/api/hospital/family-links/${linkId}`, { action: "verify" });
check("desk must confirm documents were checked", r.status === 400, r.json);
r = await desk.req("PATCH", `/api/hospital/family-links/${linkId}`, { action: "verify", documentsChecked: true });
check("desk verifies the link", r.json.success, r.json);
r = await mom.post("/api/family/switch", { childId: kid.id });
check("verified link opens the record", r.json.success, r.json);
await mom.post("/api/family/switch", { childId: null });
await db.query(`DELETE FROM guardian_links WHERE id = $1`, [linkId]);

const adult = await one(`SELECT national_id, to_char(date_of_birth,'YYYY-MM-DD') AS dob FROM users WHERE role='patient' AND date_of_birth < CURRENT_DATE - INTERVAL '30 years' AND id != $1 LIMIT 1`, [sara.id]);
r = await mom.post("/api/family/links", { nationalId: adult.national_id, dateOfBirth: adult.dob, relationship: "mother" });
check("adults can't be linked as children", r.status === 400, r.json);

console.log("\nSMS one-time code sign-in");
await db.query(`DELETE FROM otp_codes WHERE user_id = $1`, [sara.id]);
const sms = new Client();
r = await sms.post("/api/auth/otp/request", { identifier: sara.national_id });
check("code requested by national ID (dev code returned)", r.json.success && /^\d{6}$/.test(r.json.data.devCode || ""), r.json);
const first = r.json.data;
r = await sms.post("/api/auth/otp/request", { identifier: sara.national_id });
check("a second code within a minute is refused", r.status === 429, r.status);
r = await sms.post("/api/auth/otp/verify", { otpId: first.otpId, code: first.devCode === "000000" ? "111111" : "000000" });
check("wrong code is refused", r.status === 401, r.json);
r = await sms.post("/api/auth/otp/verify", { otpId: first.otpId, code: first.devCode });
check("right code signs in", r.json.success && r.json.data.id === sara.id, r.json);
r = await sms.post("/api/auth/otp/verify", { otpId: first.otpId, code: first.devCode });
check("a code works only once", r.status === 401, r.status);
r = await sms.get("/api/user/profile");
check("session works after SMS sign-in", r.json.data?.id === sara.id);

await db.query(`DELETE FROM otp_codes WHERE user_id = $1`, [sara.id]);
const local = "0" + sara.phone.replace("+964", "");
r = await new Client().post("/api/auth/otp/request", { identifier: local });
check("code requested by local mobile number (07…)", r.json.success, r.json);

console.log("\nTwo-step sign-in and national ID login");
await db.query(`DELETE FROM otp_codes WHERE user_id = $1`, [sara.id]);
r = await mom.patch("/api/user/two-factor", { enabled: true, password: "wrong" });
check("turning on two-step needs the right password", r.status === 401, r.status);
r = await mom.patch("/api/user/two-factor", { enabled: true, password: "password123" });
check("two-step turned on", r.json.success && r.json.data.enabled, r.json);
const c2 = new Client();
r = await c2.post("/api/auth/login", { email: sara.national_id, password: "password123" });
check("password login by national ID asks for the code", r.json.data?.twoFactorRequired === true && !c2.cookie.includes("ehealth_token"), r.json);
r = await c2.post("/api/auth/otp/verify", { otpId: r.json.data.otpId, code: r.json.data.devCode });
check("code completes two-step sign-in", r.json.success, r.json);
await db.query(`UPDATE users SET two_factor_enabled = FALSE WHERE id = $1`, [sara.id]);
await db.query(`DELETE FROM otp_codes WHERE user_id = $1`, [sara.id]);

await db.end();
done();
