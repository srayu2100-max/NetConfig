// Import devices from NetBox or Nautobot (roadmap #47, 21 Dec 2026): NetConfig sits beside the source of truth
// instead of competing with it. The app asks the REST API (/api/dcim/devices/, every page) with the person's API token
// and answers plain rows for the page to add to Devices: name, management IP, vendor, model, role, site, serial,
// status and the custom fields. The token is used for this request only and isn't saved.
// A page can't ask another server itself (its address isn't allowed by that server), so the desktop app does it.
const { ipcMain } = require("electron");

// The NetConfig command family for a device, from its platform, manufacturer and model.
function vendorOf(d) {
  const t = [d.platform, d.manufacturer, d.model].join(" ").toLowerCase();
  if (/junos|juniper/.test(t)) return "junos";
  if (/fortinet|fortios|fortigate/.test(t)) return "fortios";
  if (/mikrotik|routeros/.test(t)) return "mikrotik";
  if (/huawei|vrp/.test(t)) return "huawei";
  if (/comware|h3c|officeconnect|flexnetwork|1950/.test(t)) return "comware";
  if (/aos-?cx|aruba ?cx|\bcx ?\d{4}|\b[468]\d{3}[a-z]*\b/.test(t) && /aruba|hpe|cx/.test(t)) return "aruba";
  if (/aos-?s|procurve|2530|2930|3810|5400/.test(t)) return "aoss";
  if (/cbs|catalyst 1[23]00|business/.test(t)) return "cbs";
  if (/unifi|ubiquiti/.test(t)) return "unifi";
  if (/meraki/.test(t)) return "meraki";
  if (/omada|tp-?link/.test(t)) return "omada";
  if (/cisco|ios|nx-?os|catalyst|isr|asr/.test(t)) return "ios";
  return "other";
}
const ROLE = [[/core/i, "Core switch"], [/\bap\b|access.?point|wireless|wifi/i, "Access point"], [/access|edge|switch/i, "Access switch"], [/router|wan/i, "Router"], [/firewall|fw\b|security/i, "Firewall"], [/controller|wlc/i, "Wi-Fi controller"], [/server|host|vm/i, "Server"], [/ups|power|pdu/i, "UPS"]];
const roleOf = (r) => { for (const [re, n] of ROLE) if (re.test(r || "")) return n; return "Other"; };
const nameOf = (x) => (x && typeof x === "object" ? x.display || x.name || x.model || x.label || "" : x || "");
const ipOf = (x) => String((x && (x.address || x.display)) || "").replace(/\/\d+$/, "");

// One NetBox/Nautobot device as a NetConfig row.
function rowOf(d) {
  const r = { name: String(d.name || d.display || `device ${d.id}`).slice(0, 60), ip: ipOf(d.primary_ip4) || ipOf(d.primary_ip) || ipOf(d.oob_ip),
    manufacturer: nameOf(d.device_type && d.device_type.manufacturer), model: nameOf(d.device_type), platform: nameOf(d.platform),
    roleName: nameOf(d.role || d.device_role), site: nameOf(d.site) || nameOf(d.location), rack: nameOf(d.rack), serial: d.serial || "", status: nameOf(d.status && (d.status.label || d.status.value) ? d.status.label || d.status.value : d.status),
    tenant: nameOf(d.tenant), custom: d.custom_fields && typeof d.custom_fields === "object" ? Object.fromEntries(Object.entries(d.custom_fields).filter(([, v]) => v != null && v !== "" && typeof v !== "object").map(([k, v]) => [k, String(v).slice(0, 200)])) : {},
    source: { id: d.id, url: d.url || "" } };
  r.vendor = vendorOf(r); r.role = roleOf(r.roleName); return r;
}

// ---------- writing back (24 Dec 2026) ----------
// Only what NetConfig read from the device itself: the serial number, and custom fields the person names for the software version
// and the newest backup. compare() shows NetBox's value beside NetConfig's; push() writes only the rows the person ticked, and
// skips a device whose value in NetBox changed after it was shown. Devices are never made or deleted there.
const headersOf = (token) => ({ Accept: "application/json", "Content-Type": "application/json", Authorization: /^nbt_/.test(token) ? `Bearer ${token}` : `Token ${token}`, "User-Agent": "NetConfig" });
const baseOf = (u) => String(u || "").trim().replace(/\/+$/, "").replace(/\/api$/, "");
const FIELD = /^[A-Za-z0-9_]{1,64}$/;
async function api(o, method, p, body) {
  const base = baseOf(o.url), token = String(o.token || "").trim(); if (!/^https?:\/\/[^\s/]+/i.test(base) || !token) throw new Error("Type the address and an API token that may write.");
  const ac = new AbortController(), t = setTimeout(() => ac.abort(), 20000); let r;
  try { r = await fetch(base + p, { method, headers: headersOf(token), body: body ? JSON.stringify(body) : undefined, signal: ac.signal, redirect: "error" }); } catch (e) { throw new Error(e.name === "AbortError" ? "The server didn't answer in 20 seconds." : `It couldn't be reached: ${e.message}`); } finally { clearTimeout(t); }
  let j = null; try { j = await r.json(); } catch (e) {}
  if (r.status === 401 || r.status === 403) throw new Error("The token may not do this. Writing needs a token with write rights on devices.");
  if (!r.ok) { const e = new Error(`HTTP ${r.status}${j ? `: ${JSON.stringify(j).slice(0, 200)}` : ""}`); e.status = r.status; throw e; } return j;
}
const valueOf = (d, f) => { const v = f === "serial" ? d.serial : (d.custom_fields || {})[f]; return v == null ? "" : String(v); };
async function compare(o) {
  const cf = Object.fromEntries(["version", "backup"].map((k) => [k, String((o.fields || {})[k] || "").trim()]).filter(([, v]) => v)); for (const v of Object.values(cf)) if (!FIELD.test(v)) return { ok: false, message: `"${v}" isn't a custom field's name.` };
  const all = []; let next = "/api/dcim/devices/?limit=500";
  for (let i = 0; next && i < 100; i++) { const j = await api(o, "GET", next); if (!j || !Array.isArray(j.results)) throw new Error("That doesn't look like a NetBox or Nautobot answer."); all.push(...j.results); const n = j.next && new URL(j.next, baseOf(o.url)); next = n ? n.pathname.slice(new URL(baseOf(o.url)).pathname.replace(/\/$/, "").length) + n.search : null; }
  const rows = [], out = [], missing = [...new Set(Object.values(cf).filter((f) => all.length && !all.some((d) => d.custom_fields && f in d.custom_fields)))];
  for (const m of (o.devices || []).slice(0, 5000)) {
    // The device it was imported from, or else one device there with the same name (or the same management address).
    let hit = m.source && all.filter((d) => String(d.id) === String(m.source) && (String(d.name).toLowerCase() === String(m.name).toLowerCase() || ipOf(d.primary_ip4) === m.ip)); if (!hit || !hit.length) hit = all.filter((d) => String(d.name || "").toLowerCase() === String(m.name).toLowerCase()); if (!hit.length && m.ip) hit = all.filter((d) => ipOf(d.primary_ip4) === m.ip);
    if (hit.length !== 1) { out.push({ name: m.name, why: hit.length ? `${hit.length} devices there have this name` : "not in NetBox" }); continue; }
    for (const [k, f] of [["serial", "serial"], ...Object.entries(cf)]) { if (missing.includes(f)) continue; const to = String(m[k] || "").slice(0, f === "serial" ? 50 : 200), from = valueOf(hit[0], f); if (to && to !== from) rows.push({ id: hit[0].id, name: m.name, field: f, from, to }); }
  }
  return { ok: true, rows, out, missing, seen: all.length };
}
async function push(o) {
  const by = new Map(); for (const r of (o.rows || []).slice(0, 5000)) { if (!/^[\w-]{1,40}$/.test(String(r.id)) || !FIELD.test(r.field)) continue; const l = by.get(r.id) || []; l.push(r); by.set(r.id, l); }
  const done = [], bad = [];
  for (const [id, rows] of by) { const p = `/api/dcim/devices/${id}/`, name = rows[0].name;
    try { const d = await api(o, "GET", p), ok = rows.filter((r) => valueOf(d, r.field) === r.from); for (const r of rows) if (!ok.includes(r)) bad.push({ name, field: r.field, why: "it changed in NetBox after you compared: compare again" });
      if (!ok.length) continue; const cf = ok.filter((r) => r.field !== "serial"), s = ok.find((r) => r.field === "serial");
      await api(o, "PATCH", p, { ...(s ? { serial: String(s.to).slice(0, 50) } : {}), ...(cf.length ? { custom_fields: Object.fromEntries(cf.map((r) => [r.field, String(r.to).slice(0, 200)])) } : {}) }); done.push(...ok.map((r) => ({ name, field: r.field, from: r.from, to: r.to })));
    } catch (e) { bad.push({ name, field: rows.map((r) => r.field).join(", "), why: e.message }); if (!e.status && /reached|answer|token may/.test(e.message)) break; } }
  return { ok: true, done, bad };
}

async function fetchDevices(o) {
  o = o || {}; let base = String(o.url || "").trim().replace(/\/+$/, "").replace(/\/api$/, "");
  if (!/^https?:\/\/[^\s/]+/i.test(base)) return { ok: false, message: "Type the NetBox or Nautobot address, like https://netbox.example.com." };
  const token = String(o.token || "").trim(); if (!token) return { ok: false, message: "Paste an API token (NetBox: your profile › API Tokens; Nautobot: Profile › API Tokens)." };
  // NetBox 4.5 tokens (nbt_…) use Bearer; older NetBox and Nautobot tokens use "Token".
  const headers = { Accept: "application/json", Authorization: /^nbt_/.test(token) ? `Bearer ${token}` : `Token ${token}`, "User-Agent": "NetConfig" };
  const q = new URLSearchParams({ limit: "500", ...(o.site ? { site: String(o.site) } : {}), ...(o.status ? { status: String(o.status) } : {}) });
  let next = `${base}/api/dcim/devices/?${q}`, out = [], pages = 0, product = "";
  try {
    while (next && pages < 100) {
      const ac = new AbortController(), t = setTimeout(() => ac.abort(), 20000);
      let r; try { r = await fetch(next, { headers, signal: ac.signal }); } finally { clearTimeout(t); }
      if (r.status === 401 || r.status === 403) return { ok: false, message: "The token was not accepted (or it can't read devices)." };
      if (r.status === 404) return { ok: false, message: "There is no device list at that address: is it the NetBox or Nautobot address?" };
      if (!r.ok) return { ok: false, message: `The server answered HTTP ${r.status}.` };
      if (!product) product = r.headers.get("api-version") && /nautobot/i.test(r.headers.get("server") || "") ? "Nautobot" : "";
      const j = await r.json();
      if (!j || !Array.isArray(j.results)) return { ok: false, message: "That doesn't look like a NetBox or Nautobot answer." };
      for (const d of j.results) out.push(rowOf(d));
      // Keep to the same server: a "next" pointing elsewhere is not followed.
      next = j.next && String(j.next).startsWith(base) ? j.next : j.next ? `${base}${new URL(j.next).pathname}${new URL(j.next).search}` : null; pages++;
    }
  } catch (e) { return { ok: false, message: e.name === "AbortError" ? "The server didn't answer in 20 seconds." : `It couldn't be reached: ${e.message}` }; }
  return { ok: true, rows: out, product };
}

function register(isApp) {
  const fromApp = (e) => { try { return isApp(e.senderFrame ? e.senderFrame.url : e.sender.getURL()); } catch (x) { return false; } };
  for (const [ch, f] of [["nb:compare", compare], ["nb:push", push]]) ipcMain.handle(ch, async (e, o) => { if (!fromApp(e)) return { ok: false }; try { return await f(o || {}); } catch (x) { return { ok: false, message: x.message }; } });
  ipcMain.handle("nb:devices", (e, o) => (fromApp(e) ? fetchDevices(o) : { ok: false }));
}

module.exports = { register, compare, push, fetchDevices, rowOf, vendorOf };
