// NetConfig and the office server (office/, 24 Dec 2026): the server reads the devices day and night; this connects NetConfig to it as
// a person with their own rights, sends it the devices of a scheduled backup, and brings its new config versions into Config backups.
// Connecting is confirmed in the browser with a short code, so no password of the server is ever typed here. The server's own
// certificate is trusted by its fingerprint, once, by the person; a different one later is refused before anything is sent.
const { app, ipcMain, safeStorage, shell } = require("electron");
const fs = require("fs"), os = require("os"), path = require("path");
const { ask, base, why } = require("./ask");
const FILE = () => path.join(app.getPath("userData"), "office.json"), EVERY = 5 * 60000, KEEP = 1000;
let st, linking = null, busy = null, timer = null, dep = {};
const load = () => { if (st === undefined) { try { st = JSON.parse(fs.readFileSync(FILE(), "utf8")); } catch (e) { st = null; } } return st; };
const store = (v) => { st = v; if (v) { const t = `${FILE()}.tmp`; fs.writeFileSync(t, JSON.stringify(v, null, 1), { mode: 0o600 }); fs.renameSync(t, FILE()); } else fs.rmSync(FILE(), { force: true }); };
const view = () => { const c = load(); if (!c) return { ok: true, on: false, linking: linking ? { url: linking.url, code: linking.code, err: linking.err || "" } : null }; const { sealed, pin, after, ...r } = c; return { ok: true, on: true, pinned: !!pin, ...r }; };

// One question to the server. pin: the fingerprint trusted for it, or "" when its certificate must be good by itself.
async function http(url, pin, method, p, body, token) {
  let seen = "", r; try { r = await ask({ method, url: url + p, body, headers: token ? { Authorization: `Bearer ${token}` } : {}, ms: 30000, pin: (fp, good) => { seen = fp || ""; return pin ? (fp === pin ? "" : "cert") : good ? "" : "cert"; } }); }
  catch (e) { if (e.message === "cert") throw Object.assign(new Error(pin ? "The office server's certificate isn't the one you trusted. If it was made new, disconnect and connect again; if not, someone may be in between." : "The office server uses its own certificate."), { cert: seen, known: !!pin }); throw new Error(why(e, "The office server")); }
  if (r.status < 200 || r.status > 299) throw Object.assign(new Error((r.json && String(r.json.message || "").slice(0, 300)) || `The office server answered ${r.status}.`), { status: r.status }); return r.json;
}
async function api(method, p, body) { const c = load(); if (!c) throw new Error("Connect to the office server first."); let t; try { t = safeStorage.decryptString(Buffer.from(c.sealed, "base64")); } catch (e) { throw new Error("The office server's token can't be read on this computer. Connect again."); }
  try { return await http(c.url, c.pin, method, `/api/v1${p}`, body, t); } catch (e) { if (e.status === 401) throw new Error("The office server no longer knows this NetConfig. Disconnect and connect again."); throw e; } }

async function connect({ url, trust }) {
  if (!safeStorage.isEncryptionAvailable()) return { ok: false, message: "This computer has no keychain, so the connection can't be kept safely." };
  try { url = base(url); } catch (e) { return { ok: false, message: e.message }; }
  const pin = trust ? String(trust) : ""; let r;
  try { r = await http(url, pin, "POST", "/link/start", { name: os.hostname().replace(/\.local$/, "") }); } catch (e) { return e.cert && !e.known ? { ok: false, cert: e.cert } : { ok: false, message: e.message }; }
  if (!r || !/^[A-Z]{4}-[A-Z]{4}$/.test(r.code || "") || !r.secret) return { ok: false, message: "That isn't a NetConfig office server." };
  const L = linking = { url, code: r.code, err: "" }; shell.openExternal(`${url}/#link=${r.code}`).catch(() => {}); wait(L, pin, r.secret); return view();
}
async function wait(L, pin, secret) {
  const end = Date.now() + 600000; while (linking === L && Date.now() < end) { await new Promise((r) => setTimeout(r, dep.step || 2000)); if (linking !== L) return;
    try { const r = await http(L.url, pin, "POST", "/link/poll", { secret }); if (linking !== L) return; if (!r.token) continue; const me = await http(L.url, pin, "GET", "/api/v1/me", undefined, r.token); store({ url: L.url, pin, tokenId: r.id, sealed: safeStorage.encryptString(r.token).toString("base64"), name: me.name, email: me.email, customer: "", customerName: "", role: "", after: 0, last: "", err: "" }); linking = null; return; }
    catch (e) { if (e.status || e.known) { L.err = e.message; return; } } }
  if (linking === L) L.err = "Nobody said yes in time. Start again.";
}
async function choose(id) { const c = (await api("GET", "/customers")).find((x) => x.id === id); if (!c) throw new Error("No such customer."); if (busy) await busy.catch(() => {}); store({ ...load(), customer: c.id, customerName: c.name, role: c.role, after: 0, last: "", err: "" }); if (c.role !== "viewer") pull().catch(() => {}); return view(); }
const at = (p = "") => { const c = load(); if (!c || !c.customer) throw new Error("Choose a customer first."); return `/customers/${c.customer}${p}`; };

// The devices of a scheduled backup go to the server with the sign-in kept for that job. Answers how each one went.
async function send(jobId) {
  const j = dep.scheduler.get(jobId); if (!j || j.kind !== "config-backup") throw new Error("No such scheduled backup."); const out = []; at();
  for (const t of (j.params && j.params.targets) || []) { try {
    if (t.auth === "agent") throw new Error("signs in with this Mac's SSH agent, which the server can't use. Give it a password on the server.");
    const sec = {}; for (const k of ["pw", "enable", "pass"]) { const v = dep.scheduler.secret(jobId, `${k}:${t.device}`); if (v && require("./extvault").isRef(v)) throw new Error("has its password in your company vault, which the server can't reach. Give it a password on the server."); sec[k] = v || ""; }
    const b = { name: t.name || t.host, host: t.host, port: +t.port || undefined, proto: t.proto === "telnet" ? "telnet" : "ssh", vendor: t.vendor, user: t.user || "", password: "", enable: sec.enable, privateKey: "", passphrase: "" };
    if (t.auth === "key") { let k; try { if (fs.statSync(t.keyPath).size > 20000) throw 0; k = fs.readFileSync(t.keyPath, "utf8"); } catch (e) { throw new Error("its key file couldn't be opened."); } b.privateKey = k; b.passphrase = sec.pass; } else b.password = sec.pw;
    await api("PUT", at(`/devices/${encodeURIComponent(t.device)}`), b); out.push({ name: t.name, ok: true }); } catch (e) { out.push({ name: t.name || t.host, ok: false, message: e.message }); } }
  return { ok: true, sent: out };
}
// New versions go to the inbox the page empties (cfgbackup.js). Only for devices NetConfig has; the page can add the others.
const known = () => { const d = dep.loadData() || {}; return { dev: (id) => d[`netconfig/d/devices/${id}`], cfg: (id) => d[`netconfig/d/configs/${id}`] }; };
function pull(all) { if (busy) return busy; busy = (async () => { const c0 = load(); try {
  if (c0.role === "viewer") return { ok: true, n: 0 }; const K = known(), waiting = new Set(dep.inbox.list().map((r) => r.id)); let after = all ? 0 : c0.after || 0, n = 0;
  for (;;) { const l = await api("GET", at(`/configs?after=${after}&limit=200`)); for (const v of l) { const d = K.dev(v.device), id = `o${v.id}`; if (d && !K.cfg(id) && !waiting.has(id)) { if (waiting.size + n >= 300) { store({ ...load(), after }); return { ok: true, n, more: true }; }
        const r = await api("GET", at(`/configs/${v.id}?secrets=1`)); if (load() === null || load().customer !== c0.customer) return { ok: true, n }; dep.inbox.add({ id, device: v.device, hotel: d.hotel || 0, at: v.at, by: `Office server: ${v.by}`, text: String(r.text).slice(0, 200000), hash: v.hash, lines: v.lines, keep: KEEP }); n++; } after = v.seq; } if (l.length < 200) break; }
  store({ ...load(), after, last: new Date().toISOString(), err: "" }); return { ok: true, n }; }
  catch (e) { const c = load(); if (c) store({ ...c, err: e.message }); throw e; } })().finally(() => { busy = null; }); return busy; }
const devices = async () => { const K = known(); return { ok: true, list: (await api("GET", at("/devices"))).map((d) => ({ id: d.id, name: d.name, host: d.host, vendor: d.vendor, lastOk: d.lastOk, lastError: d.lastError, here: !!K.dev(d.id) })) }; };
async function off() { linking = null; const c = load(); let left = ""; if (c && c.tokenId) { try { await api("DELETE", `/tokens/${c.tokenId}`); } catch (e) { left = "The server couldn't be told. Delete this NetConfig there under API tokens."; } } if (busy) await busy.catch(() => {}); store(null); return { ...view(), message: left }; }

// opt: { scheduler, loadData, inbox: { list, add } }
function setup(isApp, opt) {
  dep = opt; const H = { get: () => view(), connect: (o) => connect(o || {}), stop: () => { linking = null; return view(); }, customers: async () => ({ ok: true, list: (await api("GET", "/customers")).map((c) => ({ id: c.id, name: c.name, role: c.role, devices: c.devices })) }), choose: (id) => choose(String(id)), devices, send: (id) => send(String(id)), run: async () => { await api("POST", at("/run"), {}); return { ok: true }; }, pull: (all) => pull(!!all), off, open: async () => { const c = load(); if (c) await shell.openExternal(c.url); return { ok: true }; } };
  for (const [k, f] of Object.entries(H)) ipcMain.handle(`office:${k}`, async (e, a) => { let ok = false; try { ok = isApp(e.senderFrame ? e.senderFrame.url : e.sender.getURL()); } catch (x) {} if (!ok) return { ok: false, message: "Not allowed." }; try { return await f(a); } catch (x) { return { ok: false, message: x.message }; } });
  const tick = () => { const c = load(); if (c && c.customer && dep.may()) pull().catch(() => {}); }; clearInterval(timer); timer = setInterval(tick, EVERY); if (timer.unref) timer.unref(); setTimeout(tick, dep.first ?? 15000).unref();
}
module.exports = { setup };
