// NetConfig licence, in the desktop app's back end (owner, 20 Dec 2026: "Link Licensee with Talio Enterprise, user 39
// free day and asking for the licensee"; then "make the way to prevent" cracking).
//
// NetConfig is free for 39 days from the first start. After that it needs the licensee and a licence key from Talio
// Enterprise. A key is "NCL1.<details>.<signature>": the details are JSON (licensee, email, edition, seats, issued,
// expires, id), signed with Ed25519 by Talio Enterprise's private key (scripts/license-make.cjs). Only the public key
// is in the app, so a key can't be made or changed here.
//
// The check is made here, not in the page: the page only shows what this file answers, and every channel that does
// real work (sessions, file transfer, tunnels, tools, AI) is refused here once the trial has ended without a key
// (guard()), so switching the page's licence window off in the developer tools gives nothing.
//
// Online activation: a key made with a server (--server, the key's "server") is used on as many computers as its
// seats. Activating asks that server (server/license-worker.mjs) once; it counts this computer (by a hash of the
// operating system's own computer id) and answers an activation signed with the same Talio Enterprise key, good for
// 30 days on this computer only. NetConfig renews it by itself when online; without internet it keeps working until
// the activation runs out. A key taken back by Talio Enterprise stops at the next renewal.
//
// Talio Enterprise licence files (owner, 23 Dec 2026: "NetConfig licence make it like with Talio Enterprise
// licences 100%", "make both side working"). The Talio Enterprise licence generator
// (github.com/srayu2100-max/Talio-Enterprise-Suite-License-Key-Generate-) makes one .lic file per customer for every
// Talio app; a file whose apps list "netconfig" opens NetConfig, with its customer as the licensee. It is checked
// here with Talio's public key (ECDSA P-256, SHA-256) by the same rules as Talio's own check
// (client/verify-licence.mjs there): a reminder 30 days before the end, 7 days of grace after it, then locked; a file
// changed, signed by anyone else, not started yet, or a clock set back is refused. NetConfig's own keys (NCL1.) still
// work as before.
//
// The trial dates are kept in three places, each sealed with an HMAC: license.json in the app's folder, and two
// small files elsewhere in the user's profile. The earliest first start and the latest date seen win, so deleting the
// app's folder or turning the clock back doesn't give a new trial. A file changed by hand doesn't pass its seal and
// counts as a trial that ended.
const { app, ipcMain, net, BrowserWindow } = require("electron");
const { execFileSync } = require("child_process");
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const os = require("os");

const TRIAL_DAYS = 39, DAY = 86400000, ISSUER = "Talio Enterprise";
// Talio Enterprise's licence public key (Ed25519, raw x, base64url). Same as src/lib/license.ts.
const PUBLIC_KEY = "ioZ2QBHA7aJz4I3AX9XEir2a6ZM706T0mPp_m6a9oUA";
const SEAL = "netconfig/talio-enterprise/trial/v1";   // seals the dates so a hand edit shows; not a secret that protects keys
// The tests (scripts/test-license.cjs) sign with a key of their own; never in the installed app.
const PUB_X = !app.isPackaged && process.env.NC_LICENSE_TEST_PUB ? process.env.NC_LICENSE_TEST_PUB : PUBLIC_KEY;
const pub = crypto.createPublicKey({ key: { kty: "OKP", crv: "Ed25519", x: PUB_X }, format: "jwk" });
// Talio Enterprise's licence public key (keys/talio-public.jwk.json in the licence generator). Same as src/lib/license.ts.
const TALIO_PUBLIC_JWK = { kty: "EC", crv: "P-256", x: "S9jonpg2HzCUUQ3AfIXYI1n3GZL-q1oD-twkfV11gjU", y: "gPQf4Of8d2hGmc4I6Rf-Kfnalv1ZkYmxKxgYWh_JkHE" };
const talioPub = crypto.createPublicKey({ key: !app.isPackaged && process.env.NC_TALIO_TEST_JWK ? JSON.parse(process.env.NC_TALIO_TEST_JWK) : TALIO_PUBLIC_JWK, format: "jwk" });
const TALIO_GRACE = 7, TALIO_WARN = 30;
// The Talio Licensing Portal (owner, 23 Dec 2026: "make the app communication to Talio Licences Licensing Portal"): the
// licence service behind Talio › Licensing Portal (supabase/functions/talio-licence in the Talio repository). It signs
// each licence with its own key, kept in the Supabase vault; this is that key's public half (talio.licence_key).
// A licence from the Portal is checked with it, and NetConfig checks in with the Portal (portalCheck below).
const PORTAL_PUBLIC_JWK = { kty: "EC", crv: "P-256", x: "AQ_xvbSy20gK6bzC0_Tgnn9fMgvwA_-Imw7Fb9qjUm4", y: "YBYHjsg_kJj7_q83LvEL0SdL4qttWI5WROpKlSI8Wzw" };
const portalPub = crypto.createPublicKey({ key: !app.isPackaged && process.env.NC_PORTAL_TEST_JWK ? JSON.parse(process.env.NC_PORTAL_TEST_JWK) : PORTAL_PUBLIC_JWK, format: "jwk" });
const PORTAL_URL = !app.isPackaged && process.env.NC_PORTAL_TEST_URL ? process.env.NC_PORTAL_TEST_URL : "https://fanxtlynaooxywfgtird.supabase.co/functions/v1/talio-licence";
const PORTAL_APIKEY = "sb_publishable_xcqIDh-H0Kv-nXOPa9JE0w_eOZhCWIs";   // Talio's publishable key: public, as in every Talio page

const MAIN = () => path.join(app.getPath("userData"), "license.json");
function markers() {
  const h = !app.isPackaged && process.env.NC_LICENSE_TEST_HOME ? process.env.NC_LICENSE_TEST_HOME : os.homedir();
  if (process.platform === "win32") return [path.join(process.env.LOCALAPPDATA || path.join(h, "AppData", "Local"), "TalioEnterprise", "suite.dat"), path.join(h, ".talio-suite")];
  if (process.platform === "darwin") return [path.join(h, "Library", "Application Support", ".TalioEnterprise", "suite.dat"), path.join(h, "Library", "Preferences", ".app.netconfig.suite")];
  return [path.join(process.env.XDG_DATA_HOME || path.join(h, ".local", "share"), ".talio", "suite.dat"), path.join(h, ".talio-suite")];
}

const mac = (s) => crypto.createHmac("sha256", SEAL).update(s).digest("base64url");
const seal = (o) => { const b = Buffer.from(JSON.stringify(o)).toString("base64url"); return b + "." + mac(b); };
// Answers the object, null when the file isn't there, or { bad: true } when it was changed.
function unseal(file) {
  let t; try { t = fs.readFileSync(file, "utf8").trim(); } catch (e) { return null; }
  const [b, m] = t.split(".");
  if (!b || !m || m.length !== mac(b).length || !crypto.timingSafeEqual(Buffer.from(m), Buffer.from(mac(b)))) return { bad: true };
  try { return JSON.parse(Buffer.from(b, "base64url").toString("utf8")); } catch (e) { return { bad: true }; }
}
function put(file, o) { try { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, seal(o), { mode: 0o600 }); } catch (e) {} }

// This computer, as a hash of the operating system's own id (never sent as it is).
let mid = "";
function machineId() {
  if (mid) return mid;
  let raw = "";
  try {
    if (process.platform === "win32") raw = (String(execFileSync("reg", ["query", "HKLM\\SOFTWARE\\Microsoft\\Cryptography", "/v", "MachineGuid"], { windowsHide: true, timeout: 5000 })).match(/MachineGuid\s+REG_\w+\s+(\S+)/) || [])[1] || "";
    else if (process.platform === "darwin") raw = (String(execFileSync("ioreg", ["-rd1", "-c", "IOPlatformExpertDevice"], { timeout: 5000 })).match(/"IOPlatformUUID"\s*=\s*"([^"]+)"/) || [])[1] || "";
    else raw = fs.readFileSync("/etc/machine-id", "utf8").trim() || fs.readFileSync("/var/lib/dbus/machine-id", "utf8").trim();
  } catch (e) {}
  if (!raw) raw = [os.hostname(), os.platform(), os.arch(), (os.cpus()[0] || {}).model, os.totalmem()].join("|");
  return (mid = crypto.createHash("sha256").update("netconfig|" + raw).digest("hex"));
}

// An activation from the server: answers its details when it is Talio Enterprise's, for this key and this computer.
function readActivation(act, info) {
  const parts = String(act || "").split(".");
  if (parts.length !== 3 || parts[0] !== "NCA1") return null;
  let good = false; try { good = crypto.verify(null, Buffer.from(parts[1]), pub, Buffer.from(parts[2], "base64url")); } catch (e) {}
  if (!good) return null;
  try { const a = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8")); return a.t === "act" && a.id === info.id && a.m === machineId() ? a : null; } catch (e) { return null; }
}
async function ask(server, what, body) {
  const r = await net.fetch(String(server).replace(/\/+$/, "") + "/" + what, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  let j = {}; try { j = await r.json(); } catch (e) {}
  return j;
}

const norm = (s) => String(s || "").normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();
const endOfDay = (ymd) => Date.parse(ymd + "T23:59:59Z");

const isTalio = (t) => /^\s*\{/.test(String(t || "")) && /talio_licence/.test(String(t || ""));
const cap = (w) => String(w || "").charAt(0).toUpperCase() + String(w || "").slice(1);
// Checks a Talio Enterprise .lic file: answers NetConfig's licence details with status ("active", "expiring" or
// "grace") and daysLeft, or throws an Error with a line to show. lastSeen: the latest time NetConfig was open.
function checkTalio(text, licensee, lastSeen) {
  let file; try { file = JSON.parse(String(text)); } catch (e) { file = null; }
  if (!file || file.talio_licence !== 1 || typeof file.payload !== "string" || typeof file.sig !== "string") throw new Error("This is not a Talio licence file.");
  // Signed by the Licensing Portal (online: it is checked with the Portal too) or by the licence generator (offline).
  const signedBy = (k) => { try { return crypto.verify("sha256", Buffer.from(file.payload), { key: k, dsaEncoding: "ieee-p1363" }, Buffer.from(file.sig, "base64url")); } catch (e) { return false; } };
  const portal = signedBy(portalPub), good = portal || signedBy(talioPub);
  if (!good) throw new Error("The licence file has been changed or was not issued by Talio Enterprise.");
  let lic; try { lic = JSON.parse(Buffer.from(file.payload, "base64url").toString("utf8")); } catch (e) { throw new Error("The licence file is damaged."); }
  // A licence for NetConfig on its own (an app licence, TAP-…, owner 23 Dec 2026: "make individual sale app licence also")
  // names its app; a suite or generator licence lists the apps it opens.
  const appLic = !!lic && lic.app === 1;
  if (!lic || !(appLic ? lic.product === "netconfig" : Array.isArray(lic.apps) && lic.apps.includes("netconfig"))) throw new Error(`This Talio licence (${(lic && lic.id) || "no id"}) doesn't include NetConfig. Ask Talio Enterprise to add NetConfig to it.`);
  if (licensee !== undefined && norm(licensee) !== norm(lic.customer)) throw new Error(`This licence is for ${lic.customer}. Type the licensee exactly as on the licence.`);
  const now = Date.now();
  if (lastSeen && now < lastSeen - DAY) throw new Error("The computer clock has been set back. Correct the date and try again.");
  if (now < Date.parse(`${lic.issued}T00:00:00Z`) - DAY) throw new Error("The licence has not started yet. Check the computer date.");
  const info = { v: 1, product: "NetConfig", issuer: "Talio Enterprise", source: "talio", portal, licensee: lic.customer, edition: appLic ? "App licence" : cap(lic.plan), plan: appLic ? "app" : lic.plan, kind: appLic ? "" : lic.kind,
    seats: appLic ? (lic.count === "device" ? lic.devices : null) : lic.seats, ...(appLic ? { count: lic.count } : {}), issued: lic.issued, ...(lic.expires ? { expires: lic.expires } : {}), id: lic.id, type: lic.type, status: "active", daysLeft: null };
  if (!lic.expires) return info;
  const daysLeft = Math.ceil((endOfDay(lic.expires) - now) / DAY);
  if (daysLeft <= -TALIO_GRACE) throw new Error(`The licence ended on ${lic.expires}. Contact Talio Enterprise to renew.`);
  return { ...info, daysLeft, status: daysLeft > TALIO_WARN ? "active" : daysLeft > 0 ? "expiring" : "grace" };
}

// Checks a key: answers its details, or throws an Error with a line to show.
function checkKey(key, licensee, lastSeen) {
  if (isTalio(key)) return checkTalio(key, licensee, lastSeen);
  const k = String(key || "").replace(/\s+/g, ""), parts = k.split(".");
  if (parts.length !== 3 || parts[0] !== "NCL1") throw new Error("That isn't a NetConfig licence key. It starts with NCL1.");
  let info; try { info = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8")); } catch (e) { throw new Error("That licence key is damaged. Copy it again from the email from Talio Enterprise."); }
  let good = false; try { good = crypto.verify(null, Buffer.from(parts[1]), pub, Buffer.from(parts[2], "base64url")); } catch (e) {}
  if (!good || !info || info.product !== "NetConfig" || !info.licensee) throw new Error("That licence key isn't valid. It wasn't issued by Talio Enterprise for NetConfig.");
  if (licensee !== undefined && norm(licensee) !== norm(info.licensee)) throw new Error("That key is licensed to someone else. Type the licensee exactly as in your licence email.");
  if (info.expires && Date.now() > endOfDay(info.expires)) throw new Error(`That licence ended on ${info.expires}. Ask Talio Enterprise to renew it.`);
  return info;
}

// Reads all three places. first: the earliest start (0 when a file was changed), last: the latest date seen.
function read() {
  const m = unseal(MAIN()) || {}, others = markers().map(unseal);
  const all = [m, ...others].filter(Boolean);
  const bad = all.some(x => x.bad);
  const firsts = all.filter(x => !x.bad && x.first).map(x => x.first), lasts = all.filter(x => !x.bad && x.last).map(x => x.last);
  return { licensee: m.bad ? undefined : m.licensee, key: m.bad ? undefined : m.key, act: m.bad ? undefined : m.act, portal: m.bad ? undefined : m.portal, first: bad ? 1 : (firsts.length ? Math.min(...firsts) : 0), last: lasts.length ? Math.max(...lasts) : 0 };
}
function write(s) {
  put(MAIN(), { licensee: s.licensee, key: s.key, act: s.act, portal: s.portal, first: s.first, last: s.last });
  for (const f of markers()) put(f, { first: s.first, last: s.last });
}

// Where NetConfig stands: { kind: "new" | "trial" | "ended" | "licensed", ... } (the same shapes as src/lib/license.ts).
let cache = null, cacheAt = 0;
function state() {
  const s = read(), seen = s.last;
  if (s.first && (!s.last || Date.now() > s.last)) { s.last = Date.now(); write(s); }
  let reason;
  if (s.key) { try {
    const info = checkKey(s.key, s.licensee, seen);
    if (info.portal && s.portal && s.portal.id === info.id && s.portal.status === "suspended") throw new Error(`Talio Enterprise has suspended licence ${info.id} in the Licensing Portal. NetConfig opens again when it is resumed.`);
    if (info.portal) return { kind: "licensed", info, portal: s.portal && s.portal.id === info.id ? s.portal : undefined };
    if (!info.server) return { kind: "licensed", info };
    const a = readActivation(s.act, info);
    if (a && Date.now() < a.until && (s.last || 0) < a.until) return { kind: "licensed", info, until: a.until };
    reason = "Connect this computer to the internet so NetConfig can check its licence with Talio Enterprise.";
  } catch (e) { reason = e.message; } }
  if (!s.key && s.portal && (s.portal.status === "revoked" || s.portal.status === "unknown")) reason = `Talio Enterprise revoked licence ${s.portal.id} in the Licensing Portal.`;
  if (!s.first) return reason ? { kind: "ended", ended: Date.now(), licensee: s.licensee, reason } : { kind: "new" };
  const now = Math.max(Date.now(), s.last || 0), ends = s.first + TRIAL_DAYS * DAY;
  if (now >= ends) return { kind: "ended", ended: s.first === 1 ? Date.now() : ends, licensee: s.licensee, reason: reason || (s.first === 1 ? "NetConfig's licence files were changed, so the free trial can't go on." : undefined) };
  return { kind: "trial", daysLeft: Math.max(1, Math.ceil((ends - now) / DAY)), ends, licensee: s.licensee };
}
const fresh = () => { cache = state(); cacheAt = Date.now(); return cache; };
const usable = () => { const st = Date.now() - cacheAt > 60000 || !cache ? fresh() : cache; return st.kind === "trial" || st.kind === "licensed"; };

function startTrial(licensee) { const s = read(); if (!s.first) s.first = Date.now(); s.last = Date.now(); s.licensee = String(licensee || "").trim().slice(0, 200) || s.licensee; write(s); return fresh(); }
async function activate(licensee, key) {
  try {
    const s0 = read(), info = checkKey(key, licensee, s0.last), k = isTalio(key) ? String(key).trim() : String(key).replace(/\s+/g, "");
    let act;
    if (info.server) {
      let j; try { j = await ask(info.server, "activate", { key: k, machine: machineId(), name: os.hostname() }); }
      catch (e) { return { ok: false, message: "Activating needs the internet once. Connect this computer and try again." }; }
      if (!j.ok || !readActivation(j.activation, info)) return { ok: false, message: j.message || "Talio Enterprise's licence server didn't accept the key. Try again later." };
      act = j.activation;
    }
    const s = read(); s.first = s.first || Date.now(); s.last = Date.now(); s.licensee = info.licensee; s.key = k; s.act = act; delete s.portal; write(s);
    // A licence from the Licensing Portal is asked about at once (offline: it is taken as it is, and asked later).
    if (info.portal) { const c = await portalCheck(); if (c.ok && c.status !== "active") return { ok: false, message: fresh().reason || `Talio Enterprise has ${c.status} licence ${info.id}.` }; }
    return { ok: true, state: fresh() };
  } catch (e) { return { ok: false, message: e.message }; }
}
async function removeKey() {
  const s = read(), key = s.key;
  delete s.key; delete s.act; if (!s.first) s.first = Date.now() - TRIAL_DAYS * DAY; write(s);
  try { const info = checkKey(key); if (info.server) await ask(info.server, "deactivate", { key, machine: machineId() }); } catch (e) {}   // frees the seat
  return fresh();
}

// Renews the online activation when it is more than a week old (at start, then every 6 hours). Offline: nothing
// changes until it runs out. A key taken back, or with all its seats used elsewhere, is taken off this computer.
async function renew() {
  const s = read(); if (!s.key) return;
  let info; try { info = checkKey(s.key, s.licensee); } catch (e) { return; }
  if (!info.server) return;
  const a = readActivation(s.act, info);
  if (a && Date.now() - a.at < 7 * DAY) return;
  let j; try { j = await ask(info.server, "activate", { key: s.key, machine: machineId(), name: os.hostname() }); } catch (e) { return; }
  const now = read();
  if (j.ok && readActivation(j.activation, info)) now.act = j.activation;
  else if (j.code === "revoked" || j.code === "seats") delete now.act;
  else return;
  write(now); fresh();
  for (const w of BrowserWindow.getAllWindows()) { try { w.webContents.send("license:changed"); } catch (e) {} }
}

// Checks in with the Talio Licensing Portal (at start, every 6 hours, after activating, and Check now): sends the
// licence file NetConfig holds (the file is the proof; nothing about this computer is sent) and takes the answer:
//   active     the file as signed now: a renewal or a change of plan, seats or apps is taken in by itself
//   replaced   a newer licence for the same company: its file is taken in
//   suspended  NetConfig stops until the owner resumes it (checked again every 6 hours, or Check now)
//   revoked    the licence is taken off this computer
// Offline, or if the Portal can't be reached, nothing changes: the file works by its own dates, as in Talio.
// Answers { ok, status, at } or { ok: false, message }.
async function portalCheck() {
  const s = read(); if (!s.key || !isTalio(s.key)) return { ok: false, message: "No Talio licence on this computer." };
  let info; try { info = checkTalio(s.key); } catch (e) { info = null; }
  if (!info || !info.portal) {
    // An ended or suspended Portal licence is still asked about: a renewal or a resume comes back this way.
    let f; try { f = JSON.parse(s.key); } catch (e) { f = null; }
    let signed = false; try { signed = !!f && crypto.verify("sha256", Buffer.from(f.payload), { key: portalPub, dsaEncoding: "ieee-p1363" }, Buffer.from(f.sig, "base64url")); } catch (e) {}
    if (!signed) return { ok: false, message: "This licence file is from the licence generator, not the Licensing Portal: it works offline and is not checked online." };
  }
  let j; try {
    const r = await net.fetch(PORTAL_URL, { method: "POST", headers: { "content-type": "application/json", apikey: PORTAL_APIKEY }, body: JSON.stringify({ a: "check", file: s.key }) });
    j = await r.json();
  } catch (e) { return { ok: false, message: "The Talio Licensing Portal can't be reached. NetConfig goes on with the licence file it has." }; }
  if (!j || !j.ok || !j.status) return { ok: false, message: (j && j.detail) || "The Talio Licensing Portal didn't answer." };
  const now = read(), at = Date.now();
  let id = (info && info.id) || j.id;
  if ((j.status === "active" || j.status === "replaced") && j.file) {
    let nl; try { nl = checkTalio(j.file); } catch (e) { nl = null; }
    if (nl && nl.portal) { now.key = String(j.file).trim(); now.licensee = nl.licensee; id = nl.id; }
    else if (j.status === "replaced") return { ok: false, message: "The Talio Licensing Portal sent a licence that doesn't include NetConfig." };
  }
  if (j.status === "revoked" || j.status === "unknown") { delete now.key; delete now.act; }
  now.portal = { id, status: j.status === "replaced" ? "active" : j.status, at };
  write(now); fresh();
  for (const w of BrowserWindow.getAllWindows()) { try { w.webContents.send("license:changed"); } catch (e) {} }
  return { ok: true, status: now.portal.status, at };
}

// Every channel the page can call, except these, needs a licence or the trial: the records and backups (so nothing
// is ever locked away), the window, About and updates, saving a file, the audit log and the problem log, and the licence itself.
const FREE = /^(store:|app:|license:|file:save$|audit:|trouble:|ai:status$|fips:get$|links:|team:status$)/;
function guard() {
  if (ipcMain.__ncGuard) return; ipcMain.__ncGuard = true;
  const handle = ipcMain.handle.bind(ipcMain);
  ipcMain.handle = (ch, fn) => handle(ch, FREE.test(ch) ? fn : (e, ...a) => usable() ? fn(e, ...a)
    : { ok: false, code: "license", message: `NetConfig's ${TRIAL_DAYS}-day free trial has ended. Enter the licensee and a licence key from ${ISSUER}.` });
}

function register(fromApp) {
  ipcMain.handle("license:status", (e) => (fromApp(e) ? fresh() : null));
  ipcMain.handle("license:trial", (e, name) => (fromApp(e) ? startTrial(name) : null));
  ipcMain.handle("license:activate", (e, name, key) => (fromApp(e) ? activate(String(name || ""), String(key || "")) : { ok: false, message: "not allowed" }));
  ipcMain.handle("license:remove", (e) => (fromApp(e) ? removeKey() : null));
  ipcMain.handle("license:check", (e) => (fromApp(e) ? portalCheck() : null));
  const both = () => { renew().catch(() => {}); portalCheck().catch(() => {}); reportInstall().catch(() => {}); };
  setTimeout(both, 5000);
  setInterval(both, 6 * 3600000).unref();
}

// Tell the Talio Licensing Portal that NetConfig is installed on this computer (owner, 23 Dec 2026: "Detect install
// without licence"): this install's own random number (talio-licence.cjs installId), the computer's name, the system,
// NetConfig's version and the Talio licence file it holds, if any. The Portal lists every install, and shows those with
// no licence, an invalid or ended one, or more computers than a per-device licence allows. Nothing here changes what
// NetConfig may do. Offline, nothing happens.
const CHECKIN_URL = !app.isPackaged && process.env.NC_CHECKIN_TEST_URL ? process.env.NC_CHECKIN_TEST_URL : "https://fanxtlynaooxywfgtird.supabase.co/functions/v1/talio-app-checkin";
async function reportInstall() {
  const tl = require("./talio-licence.cjs"), s = read();
  const body = { product: "netconfig", install: tl.installId("netconfig"), device: os.hostname().slice(0, 80), os: `${os.type()} ${os.release()}`.slice(0, 40), version: String(app.getVersion()).slice(0, 30), site: "", licence: s.key && isTalio(s.key) ? String(s.key) : "" };
  try { const r = await net.fetch(CHECKIN_URL, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }); const j = await r.json().catch(() => ({})); return { ok: r.ok, ...j }; }
  catch (e) { return { ok: false }; }
}

module.exports = { reportInstall, guard, register, usable, checkKey, readActivation, machineId, state: fresh, startTrial, activate, removeKey, renew, portalCheck, TRIAL_DAYS };
