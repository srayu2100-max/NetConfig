// Device APIs (24 Dec 2026): NETCONF (netconf.js), RESTCONF and gNMI (gnmi.js) for the page (src/netconfig/tools/DeviceApis.tsx).
// Devices mostly have a self-signed certificate. Like an SSH key, its fingerprint is shown the first time, kept when the
// person trusts it, and a different one later is refused.
const { ipcMain, app } = require("electron"); const fs = require("fs"), path = require("path"), net = require("net");
const N = require("./netconf.js"), G = require("./gnmi.js"), { ask, why } = require("./ask.js");
const FILE = () => path.join(app.getPath("userData"), "known-certs.json");
const known = () => { try { return JSON.parse(fs.readFileSync(FILE(), "utf8")) || {}; } catch (e) { return {}; } };
class Cert extends Error { constructor(m, code, fp) { super(m); this.code2 = code; this.fp = fp; } }
const pinFor = (key, trust) => { const st = { err: null }; st.pin = (fp, ok) => { if (ok) return ""; const k = known(); if (!fp) st.err = new Cert("The device sent no certificate.", "nocert"); else if (k[key] === fp) return ""; else if (trust === fp) { k[key] = fp; fs.writeFileSync(FILE(), JSON.stringify(k, null, 2)); return ""; } else st.err = k[key] ? new Cert(`The certificate of ${key} is not the one you trusted before. Trust the new one only if you know that it was changed.`, "certchanged", fp) : new Cert(`${key} uses a certificate that nobody here knows yet. Compare its fingerprint with the device before you trust it.`, "newcert", fp); return st.err.message; }; return st; };
const place = (o, dflt) => { const host = String(o.host || "").trim().replace(/^\[|\]$/g, ""), port = +o.port || dflt; if (!host || !/^[\w.:-]{1,255}$/.test(host)) throw new Error("Type the device's address."); if (!(port > 0 && port < 65536)) throw new Error("The port isn't right."); return { host, port, key: `${host}:${port}`, url: `https://${net.isIPv6(host) ? `[${host}]` : host}:${port}` }; };

// RESTCONF (RFC 8040): GET, and PATCH, PUT, POST or DELETE. A change has no way back by itself, so the value before is read first.
async function restconf(o) { const p = place(o, 443), m = ["GET", "PATCH", "PUT", "POST", "DELETE"].includes(o.method) ? o.method : "GET"; let at = String(o.path || "").trim(); if (!at.startsWith("/")) at = `/${at}`; if (/[\s#\\]|(^|\/)\.\.(\/|$)/.test(at)) throw new Error("The path has a character that isn't allowed. Write a / inside a name as %2F.");
  let body = null; if (m !== "GET" && m !== "DELETE") { try { body = JSON.stringify(JSON.parse(o.body)); } catch (e) { throw new Error(`The body isn't JSON: ${e.message}`); } }
  const st = pinFor(p.key, o.trust), headers = { Accept: "application/yang-data+json, application/yang.patch-status+json, application/json", Authorization: `Basic ${Buffer.from(`${o.user || ""}:${o.password || ""}`).toString("base64")}` };
  const go = async (method, b, url = p.url + at) => { try { return await ask({ method, url, headers: b ? { ...headers, "Content-Type": "application/yang-data+json" } : headers, body: b, pin: st.pin, ms: 60000 }); } catch (e) { throw st.err || new Error(why(e, p.key)); } };
  const said = (r) => { const e = r.json && (r.json["ietf-restconf:errors"] || r.json.errors), x = e && [].concat(e.error || [])[0]; return (x && (x["error-message"] || x["error-tag"])) || ""; };
  const bad = (r) => r.status === 401 ? "The user name or password was not accepted." : r.status === 403 ? "This user may not do that." : r.status === 404 ? `Nothing is there${m === "GET" && at === "/restconf/data" ? ". Turn RESTCONF on (IOS XE: restconf, and ip http secure-server)" : ""}. ${said(r)}`.trim() : `The device said ${r.status}. ${said(r)}`.trim();
  if (m === "GET") { const r = await go("GET", null); if (r.status === 204) return { status: 204, text: "" }; if (r.status !== 200) throw new Error(bad(r)); return { status: r.status, text: r.json ? JSON.stringify(r.json, null, 2) : r.text }; }
  const b4 = await go("GET", null), before = b4.status === 200 ? (b4.json ? JSON.stringify(b4.json, null, 2) : b4.text) : ""; if (![200, 204, 404].includes(b4.status)) throw new Error(bad(b4)); if (o.expect != null && o.expect !== before) throw new Error("The value changed since you looked at it. Read it again.");
  if (o.dry) return { status: b4.status, before }; const r = await go(m, body); if (r.status < 200 || r.status > 299) throw new Error(`${bad(r)} Nothing was changed by this request.`); const a = await go("GET", null); return { status: r.status, before, after: a.status === 200 ? (a.json ? JSON.stringify(a.json, null, 2) : a.text) : "" }; }

const live = new Map(); let n = 0; const stop = (id) => { const f = live.get(id); if (f) { live.delete(id); f.end(); } };
function register(isApp) {
  const h = (ch, fn) => ipcMain.handle(ch, async (e, o) => { let ok = false; try { ok = isApp(e.senderFrame.url); } catch (x) {} if (!ok) return { ok: false, message: "not allowed" }; try { return { ok: true, ...(await fn(o || {}, e.sender)) }; } catch (x) { return { ok: false, message: x.message, ...(x.code2 ? { code: x.code2, fp: x.fp } : {}) }; } });
  const gn = (o) => { const p = place(o, 9339); return [{ ...o, host: p.host, port: p.port, plain: o.plain === true }, pinFor(p.key, o.trust)]; }, tried = async (st, f) => { try { return await f(); } catch (e) { throw st.err || e; } };
  h("dapi:ncCaps", (o) => N.caps(o)); h("dapi:ncRead", (o) => N.read(o)); h("dapi:ncChange", (o, wc) => N.change(o, (t) => { if (!wc.isDestroyed()) wc.send("dapi:step", t); })); h("dapi:restconf", restconf);
  h("dapi:gnCaps", async (o) => { const [c, st] = gn(o); return tried(st, () => G.caps(c, st.pin)); }); h("dapi:gnGet", async (o) => { const [c, st] = gn(o); return { rows: await tried(st, () => G.get(c, st.pin)) }; });
  h("dapi:gnWatch", async (o, wc) => { const [c, st] = gn(o), id = `g${++n}`, say = (x) => { if (wc.isDestroyed()) stop(id); else wc.send("dapi:gn", id, x); }; if (live.size >= 8) throw new Error("Stop another live view first.");
    const end = await tried(st, () => G.watch(c, st.pin, (m) => say({ note: m }), (e) => { live.delete(id); say({ end: e ? e.message : "The device ended it." }); })); live.set(id, { end }); wc.once("destroyed", () => stop(id)); return { id }; });
  h("dapi:gnStop", async (o) => { stop(o.id); return {}; });
}
module.exports = { register, _test: { restconf, pinFor } };
