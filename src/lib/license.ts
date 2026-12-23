// NetConfig licence (owner, 20 Dec 2026: "Link Licensee with Talio Enterprise, user 39 free day and asking for the
// licensee"). NetConfig is free to use for 39 days from the day it is first opened. After that it asks for the
// licensee (the person or company it is licensed to) and a licence key issued by Talio Enterprise.
//
// A licence key is "NCL1.<details>.<signature>": the details are JSON (licensee, email, edition, seats, issued,
// expires, id) and the signature is Ed25519 over the details, made with Talio Enterprise's private key
// (scripts/license-make.cjs). The app holds only the public key below, so it can check a key with no internet and no
// server, and a key can't be made or changed without the private key. The licensee typed must be the one in the key.
//
// In the desktop app the check, the trial dates and online activation are all in the app's back end
// (electron/license.js); this file only asks it. The web version, which has no back end, checks the key here and
// keeps the dates in this browser (localStorage): fine for a trial, but not protected like the desktop app. The date
// of the first start and the latest date NetConfig was seen open are kept, so turning the clock back gives nothing.
import { desktop } from "./desktop";

export const TRIAL_DAYS = 39;
export const ISSUER = "Talio Enterprise";
// Talio Enterprise's licence public key (Ed25519, raw, base64url). The private key is never in this repository.
const PUBLIC_KEY = "ioZ2QBHA7aJz4I3AX9XEir2a6ZM706T0mPp_m6a9oUA";
// Talio Enterprise's licence public key for .lic files (ECDSA P-256; keys/talio-public.jwk.json in the Talio
// Enterprise licence generator). Same as electron/license.js.
const TALIO_PUBLIC_JWK = { kty: "EC", crv: "P-256", x: "S9jonpg2HzCUUQ3AfIXYI1n3GZL-q1oD-twkfV11gjU", y: "gPQf4Of8d2hGmc4I6Rf-Kfnalv1ZkYmxKxgYWh_JkHE" };
// The Talio Licensing Portal's public key (talio.licence_key): licences issued in Talio › Licensing Portal.
const PORTAL_PUBLIC_JWK = { kty: "EC", crv: "P-256", x: "AQ_xvbSy20gK6bzC0_Tgnn9fMgvwA_-Imw7Fb9qjUm4", y: "YBYHjsg_kJj7_q83LvEL0SdL4qttWI5WROpKlSI8Wzw" };
const TALIO_GRACE = 7, TALIO_WARN = 30;
const LS = "nclicense.v1";   // not "netconfig.": page settings with that start go into backups (lib/store.ts)
const DAY = 86400000;

// source "talio": a Talio Enterprise .lic file (plan, kind, status "active" | "expiring" | "grace", daysLeft).
export type LicenseInfo = { v: number; product: string; issuer?: string; server?: string; source?: string; portal?: boolean; plan?: string; kind?: string; type?: string; status?: string; daysLeft?: number | null; licensee: string; email?: string; edition?: string; seats?: number; issued?: string; expires?: string; id?: string };
type Saved = { first?: number; last?: number; licensee?: string; key?: string };
export type LicenseState =
  | { kind: "new" }                                                       // never opened: ask, and start the trial
  | { kind: "trial"; daysLeft: number; ends: number; licensee?: string }
  | { kind: "ended"; ended: number; licensee?: string; reason?: string }     // trial over (or licence expired): ask for a key
  | { kind: "licensed"; info: LicenseInfo; until?: number; portal?: { id: string; status: string; at: number } };   // portal: the last check with the Talio Licensing Portal   // until: the online activation, renewed by itself

const w: any = typeof window !== "undefined" ? window : {};
const testMode = () => !!w.__SEED;
const bridge = () => { const d = desktop(); return d && d.license && !testMode() ? d.license : null; };

const b64u = (s: string) => { s = s.replace(/-/g, "+").replace(/_/g, "/"); while (s.length % 4) s += "="; const bin = atob(s); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u; };
const norm = (s: string) => String(s || "").normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();
const endOfDay = (ymd: string) => Date.parse(ymd + "T23:59:59Z");

async function readSaved(): Promise<Saved> {
  if (testMode()) return w.__LIC ? { ...w.__LIC } : { first: Date.now() - DAY, key: "test" };
  try { return JSON.parse(localStorage.getItem(LS) || "{}") || {}; } catch (e) { return {}; }
}
async function writeSaved(s: Saved) {
  if (testMode()) { if (w.__LIC) w.__LIC = { ...s }; return; }
  try { localStorage.setItem(LS, JSON.stringify(s)); } catch (e) {}
}

export const isTalioFile = (t: string) => /^\s*\{/.test(String(t || "")) && /talio_licence/.test(String(t || ""));
const cap = (w: string) => String(w || "").charAt(0).toUpperCase() + String(w || "").slice(1);
// A Talio Enterprise .lic file whose apps list "netconfig" (the same rules as electron/license.js checkTalio).
async function checkTalio(text: string, licensee?: string, lastSeen?: number): Promise<LicenseInfo> {
  let file: any; try { file = JSON.parse(String(text)); } catch (e) { file = null; }
  if (!file || file.talio_licence !== 1 || typeof file.payload !== "string" || typeof file.sig !== "string") throw new Error("This is not a Talio licence file.");
  const signedBy = async (jwk: any) => { try {
    const key = await crypto.subtle.importKey("jwk", jwk, { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]);
    return await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, key, b64u(file.sig), new TextEncoder().encode(file.payload));
  } catch (e) { return false; } };
  const portal = await signedBy(testMode() && w.__PORTAL_JWK ? w.__PORTAL_JWK : PORTAL_PUBLIC_JWK), good = portal || await signedBy(testMode() && w.__TALIO_JWK ? w.__TALIO_JWK : TALIO_PUBLIC_JWK);
  if (!good) throw new Error("The licence file has been changed or was not issued by Talio Enterprise.");
  let lic: any; try { lic = JSON.parse(new TextDecoder().decode(b64u(file.payload))); } catch (e) { throw new Error("The licence file is damaged."); }
  if (!lic || !Array.isArray(lic.apps) || !lic.apps.includes("netconfig")) throw new Error(`This Talio licence (${(lic && lic.id) || "no id"}) doesn't include NetConfig. Ask Talio Enterprise to add NetConfig to it.`);
  if (licensee !== undefined && norm(licensee) !== norm(lic.customer)) throw new Error(`This licence is for ${lic.customer}. Type the licensee exactly as on the licence.`);
  const now = Date.now();
  if (lastSeen && now < lastSeen - DAY) throw new Error("The computer clock has been set back. Correct the date and try again.");
  if (now < Date.parse(`${lic.issued}T00:00:00Z`) - DAY) throw new Error("The licence has not started yet. Check the computer date.");
  const info: LicenseInfo = { v: 1, product: "NetConfig", issuer: ISSUER, source: "talio", portal, licensee: lic.customer, edition: cap(lic.plan), plan: lic.plan, kind: lic.kind,
    seats: lic.seats, issued: lic.issued, ...(lic.expires ? { expires: lic.expires } : {}), id: lic.id, type: lic.type, status: "active", daysLeft: null };
  if (!lic.expires) return info;
  const daysLeft = Math.ceil((endOfDay(lic.expires) - now) / DAY);
  if (daysLeft <= -TALIO_GRACE) throw new Error(`The licence ended on ${lic.expires}. Contact Talio Enterprise to renew.`);
  return { ...info, daysLeft, status: daysLeft > TALIO_WARN ? "active" : daysLeft > 0 ? "expiring" : "grace" };
}

// Checks a licence key or a Talio Enterprise licence file: answers its details, or throws an Error with a line to show.
export async function checkKey(key: string, licensee?: string, lastSeen?: number): Promise<LicenseInfo> {
  if (isTalioFile(key)) return checkTalio(key, licensee, lastSeen);
  const k = String(key || "").replace(/\s+/g, "");
  const parts = k.split(".");
  if (parts.length !== 3 || parts[0] !== "NCL1") throw new Error("That isn't a NetConfig licence key. It starts with NCL1.");
  let info: LicenseInfo;
  try { info = JSON.parse(new TextDecoder().decode(b64u(parts[1]))); } catch (e) { throw new Error("That licence key is damaged. Copy it again from the email from Talio Enterprise."); }
  let good = false;
  try {
    const pub = await crypto.subtle.importKey("raw", b64u(testMode() && w.__LIC_PUB ? w.__LIC_PUB : PUBLIC_KEY), { name: "Ed25519" }, false, ["verify"]);
    good = await crypto.subtle.verify({ name: "Ed25519" }, pub, b64u(parts[2]), new TextEncoder().encode(parts[1]));
  } catch (e) { good = false; }
  if (!good || !info || info.product !== "NetConfig" || !info.licensee) throw new Error("That licence key isn't valid. It wasn't issued by Talio Enterprise for NetConfig.");
  if (licensee !== undefined && norm(licensee) !== norm(info.licensee)) throw new Error(`That key is licensed to someone else. Type the licensee exactly as in your licence email.`);
  if (info.expires && Date.now() > endOfDay(info.expires)) throw new Error(`That licence ended on ${info.expires}. Ask Talio Enterprise to renew it.`);
  return info;
}

// Where NetConfig stands now. Also notes today as seen, so a clock turned back doesn't add days.
export async function licenseState(): Promise<LicenseState> {
  const b = bridge();
  if (b) { try { return (await b.status()) || { kind: "new" }; } catch (e) { return { kind: "new" }; } }
  if (testMode() && !w.__LIC) return { kind: "licensed", info: { v: 1, product: "NetConfig", licensee: "Test", edition: "Enterprise" } };
  const s = await readSaved();
  if (s.key) {
    try { const info = await checkKey(s.key, s.licensee, s.last); if (!s.last || Date.now() > s.last) await writeSaved({ ...s, last: Date.now() }); return { kind: "licensed", info }; }
    catch (e: any) { if (!s.first) return { kind: "ended", ended: Date.now(), licensee: s.licensee, reason: e.message }; return trialOrEnded(s, e.message); }
  }
  if (!s.first) return { kind: "new" };
  return trialOrEnded(s);
}
async function trialOrEnded(s: Saved, reason?: string): Promise<LicenseState> {
  const now = Math.max(Date.now(), s.last || 0);
  if (!s.last || Date.now() > s.last) await writeSaved({ ...s, last: Date.now() });
  const ends = (s.first as number) + TRIAL_DAYS * DAY;
  if (now >= ends) return { kind: "ended", ended: ends, licensee: s.licensee, reason };
  return { kind: "trial", daysLeft: Math.max(1, Math.ceil((ends - now) / DAY)), ends, licensee: s.licensee };
}

// Starts the 39-day trial for this licensee (the first time NetConfig is opened).
export async function startTrial(licensee: string) {
  const b = bridge(); if (b) { await b.trial(licensee); return notify(); }
  const s = await readSaved();
  await writeSaved({ ...s, first: s.first || Date.now(), last: Date.now(), licensee: String(licensee || "").trim() || s.licensee });
  notify();
}
// Activates a key for the licensee: answers the licence details, or throws with a line to show.
export async function activate(licensee: string, key: string): Promise<LicenseInfo> {
  const b = bridge();
  if (b) { const r = await b.activate(licensee, key); if (!r || !r.ok) throw new Error((r && r.message) || "That key wasn't accepted."); notify(); return r.state.info; }
  const s = await readSaved(), info = await checkKey(key, licensee, s.last);
  await writeSaved({ ...s, first: s.first || Date.now(), last: Date.now(), licensee: info.licensee, key: isTalioFile(key) ? String(key).trim() : String(key).replace(/\s+/g, "") });
  notify();
  return info;
}
// Takes the key off this computer (to move it to another one). The trial days already used stay used.
// Asks the Talio Licensing Portal now (desktop app): answers a line to show.
export async function checkNow(): Promise<string> {
  const b = bridge(); if (!b || !b.check) return "Checking with the Talio Licensing Portal needs the NetConfig desktop app.";
  const r = await b.check(); notify();
  return r && r.ok ? (r.status === "active" ? "Checked with the Talio Licensing Portal: the licence is in force." : `The Talio Licensing Portal says the licence is ${r.status}.`) : (r && r.message) || "The check didn't work.";
}
export async function removeKey() { const b = bridge(); if (b) { await b.remove(); return notify(); } const s = await readSaved(); delete s.key; await writeSaved({ ...s, first: s.first || Date.now() - TRIAL_DAYS * DAY }); notify(); }

const subs = new Set<() => void>();
export const onLicense = (f: () => void) => { subs.add(f); const b = bridge(), off = b && b.onChange ? b.onChange(f) : null; return () => { subs.delete(f); if (off) off(); }; };
const notify = () => { for (const f of [...subs]) { try { f(); } catch (e) {} } };
