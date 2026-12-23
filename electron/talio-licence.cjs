// Talio licence for desktop apps on Node or Electron (CommonJS): NetConfig and Talio Secure Office, and the reference for
// T-Assistance's agent (owner, 23 Dec 2026: "make all the apps communicate with the licence control"). The master copy
// is in Talio-Enterprise-Suite/apps-licence/; copy it into the app as it is.
//
//   const lic = require("./talio-licence.cjs");
//   const s = lic.start({ product: "netconfig", version: app.getVersion() });   // check now, check in now and every day
//   s.status()  → { state, ok, message, licence, file, install, checkin }       // for the app's Licence screen
//   await lic.saveLicence("netconfig", text)                                    // "Load licence file…"
//
// It reads the .lic file from the machine folder or the user's folder, checks the owner's signature with the PUBLIC key
// (no internet needed), and when online tells the Licensing Portal this install exists (talio-app-checkin). It does not
// lock the app (owner: "Issue and track only").
const fs = require("fs"), path = require("path"), os = require("os");
const subtle = (globalThis.crypto && globalThis.crypto.subtle) || require("crypto").webcrypto.subtle;
const randomUUID = () => (globalThis.crypto && globalThis.crypto.randomUUID ? globalThis.crypto.randomUUID() : require("crypto").randomUUID());

const TALIO_PUBLIC_KEY = { kty: "EC", crv: "P-256", x: "AQ_xvbSy20gK6bzC0_Tgnn9fMgvwA_-Imw7Fb9qjUm4", y: "YBYHjsg_kJj7_q83LvEL0SdL4qttWI5WROpKlSI8Wzw" };
// The older licence generator's public key: its files are accepted too (owner, 23 Dec 2026: "Both keys").
const GENERATOR_PUBLIC_KEY = { kty: "EC", crv: "P-256", x: "S9jonpg2HzCUUQ3AfIXYI1n3GZL-q1oD-twkfV11gjU", y: "gPQf4Of8d2hGmc4I6Rf-Kfnalv1ZkYmxKxgYWh_JkHE" };
const TALIO_PUBLIC_KEYS = [TALIO_PUBLIC_KEY, GENERATOR_PUBLIC_KEY];
const CHECKIN_URL = "https://fanxtlynaooxywfgtird.supabase.co/functions/v1/talio-app-checkin";
const PRODUCTS = { time: "Talio Time", secureoffice: "Talio Secure Office", tplay: "T-Play", tassist: "T-Assistance", netconfig: "NetConfig" };
const GRACE_DAYS = 7, WARN_DAYS = 30, DAY = 86400000;

// Where the licence lives: first the machine's folder (put there by an installer or IT), then the user's own folder
// (where "Load licence file…" saves it, as an ordinary user may not write the machine's folder).
function folders() {
  if (process.env.TALIO_LICENCE_TEST_DIR) return [path.join(process.env.TALIO_LICENCE_TEST_DIR, "machine"), path.join(process.env.TALIO_LICENCE_TEST_DIR, "user")];   // tests only
  const home = os.homedir();
  if (process.platform === "win32") return [path.join(process.env.ProgramData || "C:\\ProgramData", "Talio", "licence"), path.join(process.env.APPDATA || path.join(home, "AppData", "Roaming"), "Talio", "licence")];
  if (process.platform === "darwin") return ["/Library/Application Support/Talio/licence", path.join(home, "Library", "Application Support", "Talio", "licence")];
  return ["/etc/talio/licence", path.join(process.env.XDG_CONFIG_HOME || path.join(home, ".config"), "talio", "licence")];
}
const readFirst = (name) => { for (const d of folders()) { try { const f = path.join(d, name); if (fs.existsSync(f)) return { text: fs.readFileSync(f, "utf8"), file: f }; } catch { /* next */ } } return { text: "", file: "" }; };
const userFolder = () => { const d = folders()[1]; fs.mkdirSync(d, { recursive: true }); return d; };

const unb64url = (t) => { const s = String(t).replace(/-/g, "+").replace(/_/g, "/"); return new Uint8Array(Buffer.from(s, "base64")); };
async function readLicence(text, product, { now = new Date(), publicKeys = TALIO_PUBLIC_KEYS } = {}) {
  const say = (state, message, licence = null, daysLeft = null) => ({ ok: ["licensed", "expiring", "grace"].includes(state), state, licence, daysLeft, message });
  const name = PRODUCTS[product] || product;
  if (!text || !String(text).trim()) return say("none", `No licence file. Ask your supplier for the ${name} licence file (.lic) and load it.`);
  let f, l; try { f = JSON.parse(String(text)); l = JSON.parse(Buffer.from(String(f.payload).replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8")); } catch { return say("invalid", "This is not a Talio licence file."); }
  if (!f || f.talio_licence !== 1 || typeof f.sig !== "string") return say("invalid", "This is not a Talio licence file.");
  let good = false;
  for (const k of publicKeys) { try { const key = await subtle.importKey("jwk", { ...k, ext: true }, { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]);
    if (await subtle.verify({ name: "ECDSA", hash: "SHA-256" }, key, unb64url(f.sig), new TextEncoder().encode(f.payload))) { good = true; break; } } catch { /* next key */ } }
  if (!good) return say("invalid", "This licence file was changed, or was not issued by Talio.");
  if (l.starts && new Date(`${l.starts}T00:00:00Z`).getTime() > now.getTime() + DAY) return say("invalid", `This licence starts on ${l.starts}.`, l);
  // An app licence names its app; a suite or generator licence lists the apps it opens by their keys.
  const forThis = l.app === 1 ? l.product === product : Array.isArray(l.apps) && l.apps.includes(product);
  if (!forThis) return say("other_app", `This licence (${l.id}) is not for ${name}.`, l);
  if (!l.expires) return say("licensed", `Licensed to ${l.customer} (${l.id}), no end date.`, l, null);
  const days = Math.ceil((new Date(`${l.expires}T23:59:59Z`).getTime() - now.getTime()) / DAY);
  if (days > WARN_DAYS) return say("licensed", `Licensed to ${l.customer} (${l.id}) until ${l.expires}.`, l, days);
  if (days > 0) return say("expiring", `The licence ends in ${days} day${days === 1 ? "" : "s"} (${l.expires}). Ask your supplier to renew it.`, l, days);
  if (days > -GRACE_DAYS) return say("grace", `The licence ended on ${l.expires}. Renew it within ${GRACE_DAYS + days} day${GRACE_DAYS + days === 1 ? "" : "s"}.`, l, days);
  return say("ended", `The licence ended on ${l.expires}. Ask your supplier for a new licence file.`, l, days);
}

// This install's own number: made once, kept next to the licence (machine folder if it is there, else the user's).
function installId(product) {
  const name = `${product}.install`, have = readFirst(name).text.trim();
  if (/^[A-Za-z0-9-]{8,64}$/.test(have)) return have;
  const id = randomUUID(); try { fs.writeFileSync(path.join(userFolder(), name), id + "\n"); } catch { /* still report with it */ } return id;
}

// "Load licence file…": keeps a copy in the user's folder after checking it is the owner's file for this app.
async function saveLicence(product, text) {
  const r = await readLicence(text, product);
  if (r.state === "invalid" || r.state === "other_app") return { ...r, saved: false };
  const file = path.join(userFolder(), `${product}.lic`); fs.writeFileSync(file, String(text).trim() + "\n"); return { ...r, saved: true, file };
}

async function checkIn(body, { url = CHECKIN_URL, timeoutMs = 8000 } = {}) {
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), timeoutMs);
  try { const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal: ctl.signal });
    const j = await r.json().catch(() => ({})); return r.ok ? { ok: true, ...j } : { ok: false, detail: j.detail || `HTTP ${r.status}` };
  } catch { return { ok: false, detail: "offline" }; } finally { clearTimeout(t); }
}

// Check now, check in now and once a day (and again a minute after a failed try, up to an hour apart).
function start({ product, version = "", site = "", device = os.hostname(), onChange = null, url = CHECKIN_URL }) {
  let cur = { state: "none", ok: false, message: "Checking the licence…", licence: null, file: "", install: "", checkin: null }, timer = null, wait = 60000;
  const tell = () => { try { if (onChange) onChange(cur); } catch { /* the app's own problem */ } };
  const check = async () => { const { text, file } = readFirst(`${product}.lic`); const r = await readLicence(text, product); cur = { ...cur, ...r, file, install: cur.install || installId(product) }; tell(); return text; };
  const loop = async () => {
    const text = await check();
    const res = await checkIn({ product, install: cur.install, device: String(device).slice(0, 80), os: `${os.type()} ${os.release()}`.slice(0, 40), version: String(version).slice(0, 30), site: String(site || "").slice(0, 40), licence: text }, { url });
    cur = { ...cur, checkin: { at: new Date().toISOString(), ...res } };
    // The portal also knows what a file cannot say offline: that the owner suspended or revoked the licence.
    if (res.ok && ["suspended", "revoked"].includes(res.state)) cur = { ...cur, ok: false, state: res.state, message: `The licence ${res.licence} was ${res.state} by your supplier.` };
    tell(); wait = res.ok ? DAY : Math.min(wait * 2, 3600000); timer = setTimeout(loop, wait); if (timer.unref) timer.unref();
  };
  loop().catch(() => {});
  return { status: () => cur, recheck: check, stop: () => { if (timer) clearTimeout(timer); } };
}

module.exports = { TALIO_PUBLIC_KEY, GENERATOR_PUBLIC_KEY, TALIO_PUBLIC_KEYS, CHECKIN_URL, PRODUCTS, folders, readLicence, saveLicence, installId, checkIn, start };
