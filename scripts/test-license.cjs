// Checks the licence without Electron: electron/license.js (trial, keys, the guard, the trial dates kept in three
// places, online activation) against server/license-worker.mjs with a KV kept in memory. node scripts/test-license.cjs
const Module = require("module"), os = require("os"), fs = require("fs"), path = require("path"), crypto = require("crypto");
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), "lic-")), HOME = path.join(DATA, "home"), handlers = {};
fs.mkdirSync(HOME);
const { publicKey, privateKey } = crypto.generateKeyPairSync("ed25519");
process.env.NC_LICENSE_TEST_PUB = publicKey.export({ format: "jwk" }).x; process.env.NC_LICENSE_TEST_HOME = HOME;
const PEM = privateKey.export({ type: "pkcs8", format: "pem" });
// A Talio Enterprise licence file, made the way the Talio licence generator makes it (generator/licence.mjs there).
const talio = crypto.generateKeyPairSync("ec", { namedCurve: "P-256" });
process.env.NC_TALIO_TEST_JWK = JSON.stringify(talio.publicKey.export({ format: "jwk" }));
// The Talio Licensing Portal: its own key, and a stand-in for its licence service (action "check", as
// supabase/functions/talio-licence in the Talio repository: core.ts checkAnswer).
const portal = crypto.generateKeyPairSync("ec", { namedCurve: "P-256" });
process.env.NC_PORTAL_TEST_JWK = JSON.stringify(portal.publicKey.export({ format: "jwk" })); process.env.NC_PORTAL_TEST_URL = "https://portal.test/functions/v1/talio-licence";
process.env.NC_CHECKIN_TEST_URL = "https://portal.test/functions/v1/talio-app-checkin"; process.env.TALIO_LICENCE_TEST_DIR = path.join(DATA, "talio"); const checkins = [];
const rows = new Map(); let portalCalls = 0;
const portalFetch = async (o) => { portalCalls++; const b = JSON.parse(o.body); let f; try { f = JSON.parse(b.file); } catch (e) { f = null; }
  const okSig = f && crypto.verify("sha256", Buffer.from(f.payload), { key: portal.publicKey, dsaEncoding: "ieee-p1363" }, Buffer.from(f.sig, "base64url"));
  if (b.a !== "check" || !okSig) return { json: async () => ({ ok: false, status: "invalid", detail: "That is not a licence from the Talio Licensing Portal." }) };
  const id = JSON.parse(Buffer.from(f.payload, "base64url")).id, row = rows.get(id);
  const live = row && row.status === "replaced" ? [...rows.values()].find(r => r.place === row.place && ["active", "suspended"].includes(r.status)) : null;
  const ans = !row ? { status: "unknown" } : row.status === "active" ? { status: "active", id, file: row.file } : row.status === "suspended" ? { status: "suspended", id }
    : row.status === "replaced" && live ? (live.status === "active" ? { status: "replaced", id: live.id, file: live.file } : { status: "suspended", id: live.id }) : { status: "revoked", id };
  return { json: async () => ({ ok: true, ...ans, at: new Date().toISOString() }) }; };
const ymd = (t) => new Date(t).toISOString().slice(0, 10);
const lic = (o = {}, key = talio.privateKey) => { const payload = Buffer.from(JSON.stringify({ v: 1, id: "TAL-2026-000001", customer: "Lotus Hotel", kind: "hotel", plan: "enterprise", seats: 100,
  apps: ["ekyc", "erp", "hrm", "netconfig", "pms", "pos"], issued: ymd(Date.now() - DAY), expires: ymd(Date.now() + 364 * DAY), type: "subscription", ...o })).toString("base64url");
  return JSON.stringify({ talio_licence: 1, payload, sig: crypto.sign("sha256", Buffer.from(payload), { key, dsaEncoding: "ieee-p1363" }).toString("base64url") }, null, 2) + "\n"; };
let worker, online = true; const kv = new Map();
const env = { LICENSES: { get: async (k) => kv.get(k) ?? null, put: async (k, v) => { kv.set(k, v); } }, LICENSE_PRIVATE_KEY: PEM, LICENSE_PUBLIC_KEY: process.env.NC_LICENSE_TEST_PUB };
const fake = {
  ipcMain: { handle: (ch, f) => { handlers[ch] = f; } }, app: { getPath: () => DATA, isPackaged: false, getVersion: () => "9.9.9" }, BrowserWindow: { getAllWindows: () => [] },
  net: { fetch: async (url, o) => { if (!online) throw new Error("offline"); if (String(url).endsWith("/talio-app-checkin")) { checkins.push(JSON.parse(o.body)); return { ok: true, json: async () => ({ ok: true, state: "licensed" }) }; } if (String(url).startsWith("https://portal.test/")) return portalFetch(o); return worker.fetch(new Request(url, o), env); } },
};
const o = Module._load; Module._load = function (r, ...a) { return r === "electron" ? fake : o.call(this, r, ...a); };
const L = require("../electron/license.js");
let fail = 0; const ok = (c, m) => { console.log((c ? "  ✓ " : "  ✗ ") + m); if (!c) fail++; };
const ev = { sender: {}, senderFrame: { url: "https://netconfig.invalid/" } };
const DAY = 86400000;
const make = (o) => { const det = Buffer.from(JSON.stringify({ v: 1, product: "NetConfig", issuer: "Talio Enterprise", edition: "Enterprise", seats: 1, id: "TE-T1", ...o })).toString("base64url");
  return `NCL1.${det}.${crypto.sign(null, Buffer.from(det), privateKey).toString("base64url")}`; };
const licFile = () => path.join(DATA, "license.json");
const read = () => JSON.parse(Buffer.from(fs.readFileSync(licFile(), "utf8").split(".")[0], "base64url").toString());
const allFiles = () => [licFile(), ...fs.readdirSync(HOME, { recursive: true }).map(f => path.join(HOME, f)).filter(f => fs.statSync(f).isFile())];
const reset = () => { for (const f of allFiles()) fs.rmSync(f, { force: true }); };
const shift = (days) => { for (const f of allFiles()) { const [b] = fs.readFileSync(f, "utf8").split("."); const j = JSON.parse(Buffer.from(b, "base64url").toString()); if (j.first) j.first -= days * DAY; if (j.last) j.last -= days * DAY;
  const nb = Buffer.from(JSON.stringify(j)).toString("base64url"); fs.writeFileSync(f, nb + "." + crypto.createHmac("sha256", "netconfig/talio-enterprise/trial/v1").update(nb).digest("base64url")); } };

(async () => {
  worker = (await import("../server/license-worker.mjs")).default;
  L.guard(); L.register(() => true);
  fake.ipcMain.handle("term:open", async () => ({ ok: true })); fake.ipcMain.handle("store:load", async () => ({ data: 1 }));

  console.log("Trial");
  let st = await handlers["license:status"](ev);
  ok(st.kind === "new", "the first start: no trial yet, NetConfig asks for the licensee");
  st = await handlers["license:trial"](ev, "Acme Hotels");
  ok(st.kind === "trial" && st.daysLeft === 39 && st.licensee === "Acme Hotels", "Start trial: 39 days for the licensee");
  ok(allFiles().length === 3, "the trial dates are kept in three places");
  ok((await handlers["term:open"](ev)).ok, "during the trial sessions open");
  shift(38); st = L.state(); ok(st.kind === "trial" && st.daysLeft === 1, "day 39: 1 day left");
  shift(1.1); st = L.state(); ok(st.kind === "ended", "after 39 days the trial has ended");
  const r = await handlers["term:open"](ev); ok(!r.ok && r.code === "license", "once ended, the back end refuses sessions: " + r.message);
  ok((await handlers["store:load"](ev)).data === 1, "the records and backups are never locked away");
  fs.rmSync(licFile()); st = L.state(); ok(st.kind === "ended", "deleting the app's licence file doesn't start a new trial (the other two places remember)");
  reset(); await handlers["license:trial"](ev, "Acme Hotels");
  const f = allFiles()[1], [b] = fs.readFileSync(f, "utf8").split("."); fs.writeFileSync(f, Buffer.from(JSON.stringify({ first: Date.now(), last: Date.now() })).toString("base64url") + "." + "x".repeat(43));
  st = L.state(); ok(st.kind === "ended" && /changed/.test(st.reason), "a trial date edited by hand counts as an ended trial");
  reset(); await handlers["license:trial"](ev, "Acme Hotels"); shift(10); L.state();
  const j = JSON.parse(Buffer.from(fs.readFileSync(licFile(), "utf8").split(".")[0], "base64url").toString()); ok(j.last > Date.now() - 1000, "the latest date seen is kept");
  reset(); await handlers["license:trial"](ev, "Acme"); for (const f of allFiles()) { const [b] = fs.readFileSync(f, "utf8").split("."); const j = JSON.parse(Buffer.from(b, "base64url").toString()); j.last = Date.now() + 50 * DAY; const nb = Buffer.from(JSON.stringify(j)).toString("base64url"); fs.writeFileSync(f, nb + "." + crypto.createHmac("sha256", "netconfig/talio-enterprise/trial/v1").update(nb).digest("base64url")); }
  st = L.state(); ok(st.kind === "ended", "turning the clock back (seen later than today) doesn't give trial days back");

  console.log("\nOffline keys");
  reset(); await handlers["license:trial"](ev, "Acme Hotels"); shift(45);
  const key = make({ licensee: "Acme Hotels Co., Ltd.", expires: "2099-12-31" });
  let a = await handlers["license:activate"](ev, "Someone Else", key); ok(!a.ok && /someone else/.test(a.message), "a key for another licensee is refused");
  const parts = key.split("."), forged = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(parts[1], "base64url")), seats: 999 })).toString("base64url");
  a = await handlers["license:activate"](ev, "Acme Hotels Co., Ltd.", `NCL1.${forged}.${parts[2]}`); ok(!a.ok && /isn't valid/.test(a.message), "a key with its details changed (more seats) is refused");
  const other = crypto.generateKeyPairSync("ed25519").privateKey, det = parts[1];
  a = await handlers["license:activate"](ev, "Acme Hotels Co., Ltd.", `NCL1.${det}.${crypto.sign(null, Buffer.from(det), other).toString("base64url")}`); ok(!a.ok, "a key signed by anyone but Talio Enterprise is refused (no key generator)");
  a = await handlers["license:activate"](ev, "Acme Hotels Co., Ltd.", make({ licensee: "Acme Hotels Co., Ltd.", expires: "2020-01-01" })); ok(!a.ok && /ended on 2020-01-01/.test(a.message), "an expired key is refused");
  a = await handlers["license:activate"](ev, "  acme hotels co., ltd. ", key); ok(a.ok && a.state.kind === "licensed" && a.state.info.licensee === "Acme Hotels Co., Ltd.", "the right licensee (any case and spaces) and key: licensed");
  ok((await handlers["term:open"](ev)).ok, "licensed: sessions open again");
  st = await handlers["license:remove"](ev); ok(st.kind === "ended", "Remove takes the key off; the used trial stays used");

  console.log("\nOnline activation");
  reset();
  const okey = make({ licensee: "Beta Ltd", seats: 2, id: "TE-ON1", server: "https://lic.test" });
  online = false; a = await handlers["license:activate"](ev, "Beta Ltd", okey); ok(!a.ok && /internet/.test(a.message), "activating an online key needs the internet once");
  online = true; a = await handlers["license:activate"](ev, "Beta Ltd", okey); ok(a.ok && a.state.kind === "licensed" && a.state.until > Date.now() + 29 * DAY, "activated online: good for 30 days on this computer");
  ok(Object.keys(JSON.parse(kv.get("act:TE-ON1"))).length === 1, "the server counts 1 of 2 seats");
  const act = (m) => worker.fetch(new Request("https://lic.test/activate", { method: "POST", body: JSON.stringify({ key: okey, machine: m }) }), env).then(r => r.json());
  ok((await act("b".repeat(64))).ok, "a second computer takes the second seat");
  const third = await act("c".repeat(64)); ok(!third.ok && third.code === "seats", "a third computer is refused: " + third.message);
  online = false; st = L.state(); ok(st.kind === "licensed", "offline: still licensed until the activation runs out");
  const m = JSON.parse(Buffer.from(fs.readFileSync(licFile(), "utf8").split(".")[0], "base64url").toString());
  const copy = { ...m, act: m.act.replace(/^NCA1\.([^.]+)/, (_, p) => "NCA1." + Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(p, "base64url")), m: "d".repeat(64) })).toString("base64url")) };
  const nb = Buffer.from(JSON.stringify(copy)).toString("base64url"); fs.writeFileSync(licFile(), nb + "." + crypto.createHmac("sha256", "netconfig/talio-enterprise/trial/v1").update(nb).digest("base64url"));
  st = L.state(); ok(st.kind !== "licensed", "an activation copied from or changed for another computer doesn't count");
  online = true; await L.renew(); st = L.state(); ok(st.kind === "licensed", "online again: renewed by itself");
  kv.set("revoked:TE-ON1", "1"); const m2 = JSON.parse(Buffer.from(fs.readFileSync(licFile(), "utf8").split(".")[0], "base64url").toString());
  const old = { ...m2, act: undefined }; const nb2 = Buffer.from(JSON.stringify(old)).toString("base64url"); fs.writeFileSync(licFile(), nb2 + "." + crypto.createHmac("sha256", "netconfig/talio-enterprise/trial/v1").update(nb2).digest("base64url"));
  await L.renew(); st = L.state(); ok(st.kind !== "licensed" && !JSON.parse(Buffer.from(fs.readFileSync(licFile(), "utf8").split(".")[0], "base64url").toString()).act, "a key withdrawn by Talio Enterprise stops at the next check (back to whatever trial is left)");
  kv.delete("revoked:TE-ON1"); await handlers["license:activate"](ev, "Beta Ltd", okey);
  await handlers["license:remove"](ev); ok(!JSON.parse(kv.get("act:TE-ON1"))[L.machineId()], "Remove frees this computer's seat on the server");
  const bad = await worker.fetch(new Request("https://lic.test/activate", { method: "POST", body: JSON.stringify({ key: okey.replace(/\.([^.])([^.]*)$/, (_, c, r) => "." + (c === "A" ? "B" : "A") + r), machine: "e".repeat(64) }) }), env).then(r => r.json());
  ok(!bad.ok, "the server refuses a key that isn't Talio Enterprise's");

  console.log("\nTalio Enterprise licence files");
  reset(); await handlers["license:trial"](ev, "Lotus Hotel"); shift(45);
  a = await handlers["license:activate"](ev, "Lotus Hotel", lic());
  ok(a.ok && a.state.kind === "licensed" && a.state.info.source === "talio" && a.state.info.licensee === "Lotus Hotel" && a.state.info.edition === "Enterprise" && a.state.info.id === "TAL-2026-000001" && a.state.info.status === "active", "a Talio .lic file that lists netconfig: licensed to its customer, Enterprise plan");
  ok((await handlers["term:open"](ev)).ok && L.state().kind === "licensed", "it stays licensed, and sessions open");
  const refused = async (file, re, what, name = "Lotus Hotel") => { const r = await handlers["license:activate"](ev, name, file); ok(!r.ok && re.test(r.message), what + ": " + r.message); };
  await refused(lic({ apps: ["pms", "pos"] }), /doesn't include NetConfig/, "a Talio licence without NetConfig is refused");
  await refused(lic(), /is for Lotus Hotel/, "another licensee's file is refused", "Someone Else");
  const tf = JSON.parse(lic()), tp = JSON.parse(Buffer.from(tf.payload, "base64url")); tp.seats = 999; tf.payload = Buffer.from(JSON.stringify(tp)).toString("base64url");
  await refused(JSON.stringify(tf), /changed or was not issued/, "a changed file (more seats) is refused");
  await refused(lic({}, crypto.generateKeyPairSync("ec", { namedCurve: "P-256" }).privateKey), /changed or was not issued/, "a file signed with any other key is refused");
  await refused(lic({ issued: ymd(Date.now() + 10 * DAY) }), /not started yet/, "a licence that starts later is refused");
  await refused(lic({ expires: ymd(Date.now() - 8 * DAY) }), /ended on/, "past the 7 days of grace: refused");
  await refused("hello {", /isn't a NetConfig licence key|not a Talio/, "junk is refused");
  a = await handlers["license:activate"](ev, "Lotus Hotel", lic({ expires: ymd(Date.now() + 20 * DAY) })); ok(a.ok && a.state.info.status === "expiring" && a.state.info.daysLeft >= 20, "30 days or fewer left: licensed, with a reminder (expiring)");
  a = await handlers["license:activate"](ev, "Lotus Hotel", lic({ expires: ymd(Date.now() - 3 * DAY) })); ok(a.ok && a.state.info.status === "grace" && (await handlers["term:open"](ev)).ok, "ended 3 days ago: still works in the 7 days of grace");
  a = await handlers["license:activate"](ev, "Lotus Hotel", lic({ expires: null, type: "perpetual" })); ok(a.ok && a.state.info.status === "active" && !a.state.info.expires, "a perpetual Talio licence has no end date");
  { const m = JSON.parse(Buffer.from(fs.readFileSync(licFile(), "utf8").split(".")[0], "base64url").toString()); for (const file of allFiles()) { const [b] = fs.readFileSync(file, "utf8").split("."); const j = JSON.parse(Buffer.from(b, "base64url").toString()); j.last = Date.now() + 5 * DAY; const nb = Buffer.from(JSON.stringify(j)).toString("base64url"); fs.writeFileSync(file, nb + "." + crypto.createHmac("sha256", "netconfig/talio-enterprise/trial/v1").update(nb).digest("base64url")); }
    st = L.state(); ok(st.kind !== "licensed" && /clock has been set back/.test(st.reason || ""), "a clock set back is caught, as in Talio"); }
  reset(); await handlers["license:trial"](ev, "Acme"); shift(45);
  a = await handlers["license:activate"](ev, "Acme Hotels Co., Ltd.", key); ok(a.ok && a.state.info.source !== "talio", "NetConfig's own keys (NCL1.) still work");

  console.log("\nTalio Licensing Portal");
  const plic = (o = {}) => lic({ id: "TAL-2026-000007", customer: "Mekong Trading", kind: "business", plan: "enterprise", ...o }, portal.privateKey);
  const put = (id, status, file, place = 3) => rows.set(id, { id, status, file, place });
  reset(); await handlers["license:trial"](ev, "Mekong Trading"); shift(45);
  const f1 = plic(); put("TAL-2026-000007", "active", f1);
  const c0 = portalCalls; a = await handlers["license:activate"](ev, "Mekong Trading", f1);
  ok(a.ok && a.state.info.portal && a.state.portal && a.state.portal.status === "active" && portalCalls === c0 + 1, "a Portal licence is activated and checked with the Portal at once");
  const f2 = plic({ expires: ymd(Date.now() + 2 * 365 * DAY), seats: 150 }); put("TAL-2026-000007", "active", f2);
  let c = await handlers["license:check"](ev); st = L.state();
  ok(c.ok && st.info.seats === 150 && st.info.expires === ymd(Date.now() + 2 * 365 * DAY), "renewed or changed in the Portal: the new file is taken in by itself (150 seats, two years)");
  put("TAL-2026-000007", "suspended", f2); c = await handlers["license:check"](ev); st = L.state();
  ok(c.ok && c.status === "suspended" && st.kind !== "licensed" && /suspended licence TAL-2026-000007/.test(st.reason) && !(await handlers["term:open"](ev)).ok, "suspended in the Portal: NetConfig stops, and says why");
  put("TAL-2026-000007", "active", f2); c = await handlers["license:check"](ev); st = L.state();
  ok(c.ok && st.kind === "licensed", "resumed in the Portal: open again at the next check");
  const f3 = plic({ id: "TAL-2026-000008", plan: "professional", apps: ["hrm", "netconfig"] }); put("TAL-2026-000007", "replaced", f2); put("TAL-2026-000008", "active", f3);
  c = await handlers["license:check"](ev); st = L.state();
  ok(c.ok && st.kind === "licensed" && st.info.id === "TAL-2026-000008" && st.info.plan === "professional", "a new licence issued for the company: NetConfig moves to it (TAL-2026-000008)");
  online = false; c = await handlers["license:check"](ev); st = L.state();
  ok(!c.ok && /can't be reached/.test(c.message) && st.kind === "licensed", "offline: nothing changes, the file works by its own dates");
  online = true; put("TAL-2026-000008", "revoked", f3); c = await handlers["license:check"](ev); st = L.state();
  ok(c.ok && st.kind !== "licensed" && /revoked licence TAL-2026-000008/.test(st.reason) && !read().key, "revoked in the Portal: the licence is taken off this computer");
  put("TAL-2026-000009", "suspended", plic({ id: "TAL-2026-000009" }));
  a = await handlers["license:activate"](ev, "Mekong Trading", plic({ id: "TAL-2026-000009" })); ok(!a.ok && /suspended/.test(a.message), "a suspended Portal licence isn't activated: " + a.message);
  reset(); await handlers["license:trial"](ev, "Lotus Hotel"); shift(45); const c1 = portalCalls;
  a = await handlers["license:activate"](ev, "Lotus Hotel", lic()); c = await handlers["license:check"](ev);
  ok(a.ok && portalCalls === c1 && !c.ok && /licence generator/.test(c.message), "a licence file from the generator works offline and is not sent to the Portal");

  // An app licence for NetConfig on its own (TAP-…, owner 23 Dec 2026): from the Licensing Portal, per device.
  const tap = (o = {}) => { const payload = Buffer.from(JSON.stringify({ v: 1, app: 1, id: "TAP-2026-000001", product: "netconfig", customer: "Mekong Trading", place: null, count: "device", devices: 3,
    issued: ymd(Date.now() - DAY), expires: ymd(Date.now() + 30 * DAY + 5 * DAY), type: "subscription", ...o })).toString("base64url");
    return JSON.stringify({ talio_licence: 1, payload, sig: crypto.sign("sha256", Buffer.from(payload), { key: portal.privateKey, dsaEncoding: "ieee-p1363" }).toString("base64url") }); };
  reset(); await handlers["license:trial"](ev, "Mekong Trading"); shift(45);
  a = await handlers["license:activate"](ev, "Mekong Trading", tap({ product: "tplay" }));
  ok(!a.ok && /doesn't include NetConfig/.test(a.message), "an app licence for another app (T-Play) doesn't open NetConfig");
  put("TAP-2026-000001", "active", tap());
  a = await handlers["license:activate"](ev, "Mekong Trading", tap()); st = L.state();
  ok(a.ok && st.kind === "licensed" && st.info.edition === "App licence" && st.info.seats === 3, "an app licence for NetConfig (3 devices) from the Licensing Portal opens it");
  // The install reports to the Portal's check-in (Detect install without licence), with the licence file it holds.
  checkins.length = 0; const ri = await L.reportInstall();
  ok(ri.ok && checkins.length === 1 && checkins[0].product === "netconfig" && /^[0-9a-f-]{36}$/.test(checkins[0].install) && /TAP-2026-000001/.test(Buffer.from(JSON.parse(checkins[0].licence).payload, "base64url").toString()) && checkins[0].version === "9.9.9",
    "NetConfig tells the Licensing Portal it is installed here, with its install number and licence file");
  const again = (await L.reportInstall(), checkins[1]);
  ok(again && again.install === checkins[0].install, "the same install number every time");
  console.log(fail ? `FAIL ${fail}` : "OK"); process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
