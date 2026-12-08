// Patient control (from e-Nabız): sharing by link, protected sections with an SMS code,
// hiding the name on waiting-room screens, log out everywhere, deactivate / close / reopen.
import { Client, check, done, db, one } from "./lib.mjs";

console.log("Patient control");
const sara = await one(`SELECT id, national_id FROM users WHERE email = 'sara@example.com'`);
const other = await one(`SELECT id, email, national_id FROM users WHERE email = 'mohammed.hilli.89@town.ehealth.iq'`);
const ageOtps = (uid) => db.query(`UPDATE otp_codes SET created_at = NOW() - INTERVAL '2 minutes' WHERE user_id = $1`, [uid]);

const patient = new Client(); await patient.login("sara@example.com");
const anon = new Client();

// ── Sharing by link ──
let r = await patient.post("/api/shares", { categories: [], mode: "temporary", days: 3 });
check("a share needs at least one category", r.status === 400, r.json);
r = await patient.post("/api/shares", { categories: ["tests", "allergies"], mode: "temporary", days: 5 });
check("temporary share needs 1, 3, 7 or 30 days", r.status === 400, r.json);
r = await patient.post("/api/shares", { categories: ["tests", "allergies"], mode: "temporary", days: 3, recipientLabel: "Dr. Karim" });
check("patient creates a temporary share link", r.status === 201 && /\/share\/[A-Za-z0-9_-]+$/.test(r.json.data.link), r.json);
const token = r.json.data.link.split("/share/")[1];
const linkShareId = r.json.data.id;
const tok = await one(`SELECT token_hash FROM record_shares WHERE id = $1`, [linkShareId]);
check("only a hash of the link is stored", tok.token_hash.length === 64 && !tok.token_hash.includes(token));

r = await anon.get(`/api/share/view/${token}`);
check("anyone with the link sees the shared parts", r.status === 200 && Array.isArray(r.json.data.record.tests) && Array.isArray(r.json.data.record.allergies), r.json);
check("and only those parts", r.json.data && r.json.data.record.visits === undefined && r.json.data.record.prescriptions === undefined);
r = await anon.get(`/api/share/view/${token}xx`);
check("a wrong link opens nothing", r.status === 404, r.status);
r = await patient.get("/api/privacy/access-log");
check("the opening shows in the patient's access log", (r.json.data || []).some((x) => x.action === "SHARE_VIEWED"), (r.json.data || []).slice(0, 2));
r = await patient.get("/api/shares");
check("share lists its view count", r.json.data.mine.find((s) => s.id === linkShareId)?.view_count === 1, r.json.data.mine[0]);

r = await patient.del(`/api/shares/${linkShareId}`);
check("patient stops the share", r.json.success, r.json);
r = await anon.get(`/api/share/view/${token}`);
check("a stopped link no longer opens", r.status === 410, r.status);

r = await patient.post("/api/shares", { categories: ["vaccinations"], mode: "ongoing", recipientNationalId: other.national_id });
check("patient shares with one account holder by national ID", r.status === 201 && r.json.data.link === null, r.json);
const accShareId = r.json.data.id;
const recipient = new Client(); await recipient.login(other.email);
r = await recipient.get("/api/shares");
check("it shows under the recipient's Shared with me", r.json.data.withMe.some((s) => s.id === accShareId), r.json.data.withMe);
r = await recipient.get(`/api/shares/received/${accShareId}`);
check("recipient opens it while signed in", r.status === 200 && Array.isArray(r.json.data.record.vaccinations), r.json);
const doc = new Client(); await doc.login("dr.hassan@example.com");
r = await doc.get(`/api/shares/received/${accShareId}`);
check("nobody else can open it", r.status === 403, r.status);
await patient.del(`/api/shares/${accShareId}`);

// ── Protected sections ──
r = await patient.patch("/api/privacy/protection", { lockedSections: ["visits", "tests"], hideNameOnScreens: true });
check("patient protects visits and tests", r.json.success && r.json.data.lockedSections.length === 2, r.json);
r = await patient.get("/api/health-records/visits");
check("visits API is locked without the code", r.status === 423, r.status);
r = await patient.get("/api/health-records/labs");
check("tests API is locked without the code", r.status === 423, r.status);
r = await patient.get("/api/health-records/pathology");
check("an unprotected section still opens", r.status === 200, r.status);
const html = await (await fetch(`${process.env.E2E_BASE_URL || "http://localhost:3000"}/dashboard/visits`, { headers: { Cookie: patient.cookie } })).text();
check("visits page asks for the code", html.includes("is protected") && !html.includes("All visits"));

await ageOtps(sara.id);
r = await patient.post("/api/privacy/unlock", { step: "request" });
check("unlock code is sent (dev code shown)", r.json.success && /^\d{6}$/.test(r.json.data.devCode), r.json);
const unlock = r.json.data;
r = await anon.post("/api/auth/otp/verify", { otpId: unlock.otpId, code: unlock.devCode });
check("an unlock code cannot be used to sign in", r.status === 401, r.status);
r = await patient.post("/api/privacy/unlock", { step: "verify", otpId: unlock.otpId, code: unlock.devCode });
check("the code unlocks", r.json.success, r.json);
r = await patient.get("/api/health-records/visits");
check("visits open after the code", r.status === 200, r.status);

// ── Waiting-room screen hides the name ──
const gth = await one(`SELECT f.id FROM facility_staff s JOIN users u ON u.id = s.user_id JOIN facilities f ON f.id = s.facility_id WHERE u.email = 'admin.gth@town.ehealth.iq'`);
const gthDoc = await one(`SELECT id FROM doctors WHERE facility_id = $1 LIMIT 1`, [gth.id]);
const appt = await one(
  `INSERT INTO appointments (patient_id, doctor_id, facility_id, scheduled_at, status, type, reason, checked_in_at, queue_number)
   VALUES ($1, $2, $3, NOW(), 'confirmed', 'in-person', 'e2e screen check', NOW(), 99) RETURNING id`, [sara.id, gthDoc.id, gth.id]);
const desk = new Client(); await desk.login("admin.gth@town.ehealth.iq");
r = await desk.get("/api/hospital/screen");
const row = (r.json.data?.items || []).find((x) => x.id === appt.id);
check("waiting-room screen shows initials with stars", row?.name === "S*** A***", row);
await patient.patch("/api/privacy/protection", { lockedSections: [], hideNameOnScreens: false });
r = await desk.get("/api/hospital/screen");
check("otherwise first name and initial", (r.json.data?.items || []).find((x) => x.id === appt.id)?.name === "Sara A.", r.json.data?.items?.slice(0, 2));
await db.query(`DELETE FROM appointments WHERE id = $1`, [appt.id]);

// ── Log out from all devices ──
const phone = new Client(); await phone.login("sara@example.com");
await new Promise((res) => setTimeout(res, 1100)); // sessions are compared by the second
r = await patient.del("/api/user/sessions");
check("log out from all devices", r.json.success, r.json);
r = await phone.get("/api/privacy/settings");
check("the other session has ended", r.status === 401, r.status);
r = await patient.get("/api/privacy/settings");
check("this browser stays signed in", r.status === 200, r.status);

// ── Deactivate, then come back with an SMS code ──
await ageOtps(other.id);
r = await recipient.post("/api/user/account", { step: "request" });
check("account change needs an SMS code", r.json.success, r.json);
r = await recipient.post("/api/user/account", { step: "confirm", action: "deactivate", otpId: r.json.data.otpId, code: r.json.data.devCode });
check("patient deactivates the account", r.json.success && r.json.data.status === "deactivated", r.json);
r = await recipient.get("/api/shares");
check("deactivating signs them out", r.status === 401, r.status);
await ageOtps(other.id);
const back = new Client();
r = await back.post("/api/auth/login", { email: other.email, password: "password123" });
check("signing in to a deactivated account asks for a code", r.json.data?.twoFactorRequired && r.json.data?.reactivating, r.json);
r = await back.post("/api/auth/otp/verify", { otpId: r.json.data.otpId, code: r.json.data.devCode });
check("the code turns the account back on", r.json.success, r.json);
const st = await one(`SELECT account_status FROM users WHERE id = $1`, [other.id]);
check("status is active again", st.account_status === "active", st);

// ── Close, then reopen at a registration desk ──
await ageOtps(other.id);
r = await back.post("/api/user/account", { step: "request" });
r = await back.post("/api/user/account", { step: "confirm", action: "close", otpId: r.json.data.otpId, code: r.json.data.devCode });
check("patient closes the account", r.json.success && r.json.data.status === "closed", r.json);
r = await new Client().post("/api/auth/login", { email: other.email, password: "password123" });
check("a closed account cannot sign in", r.status === 403, r.json);
r = await desk.post("/api/hospital/reopen-account", { patientId: other.id, nationalId: "000000000000" });
check("desk needs the right card number", r.status === 400, r.json);
r = await desk.post("/api/hospital/reopen-account", { patientId: other.id, nationalId: other.national_id });
check("desk reopens the account after the card check", r.json.success, r.json);
r = await new Client().post("/api/auth/login", { email: other.email, password: "password123" });
check("patient can sign in again", r.status === 200, r.json);

await db.query(`DELETE FROM record_shares WHERE patient_id = $1`, [sara.id]);
await db.query(`UPDATE users SET sessions_valid_after = NULL WHERE id IN ($1, $2)`, [sara.id, other.id]);
await db.end();
done();
