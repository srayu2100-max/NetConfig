// Tickets in ServiceNow and Jira (24 Dec 2026): NetConfig makes a ticket for a change, a security finding or a known hole, keeps its
// number, and writes the result on it after a safe change. The page shows the text first and only a press on Create sends it.
// One way: a ticket's state is read only when asked, and closing a ticket changes nothing here.
const { app, ipcMain, safeStorage } = require("electron");
const fs = require("fs"), path = require("path");
const { ask, base, why, readPem } = require("./ask");
const FILE = () => path.join(app.getPath("userData"), "tickets.json");
let cfg;
const load = () => { if (cfg === undefined) { try { cfg = JSON.parse(fs.readFileSync(FILE(), "utf8")); } catch (e) { cfg = null; } } return cfg; };
const canSeal = () => !!(safeStorage && safeStorage.isEncryptionAvailable());
const view = () => { const c = load(); if (!c) return { ok: true, on: false }; const { sealed, ...r } = c; return { ok: true, on: true, ...r }; };
const clip = (v, n) => String(v == null ? "" : v).replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "").trim().slice(0, n);

function save(o) {
  if (!o) { cfg = null; fs.rmSync(FILE(), { force: true }); return view(); }
  const old = load(); let url; try { url = base(o.url); } catch (e) { return { ok: false, message: e.message }; }
  const c = { kind: o.kind === "jira" ? "jira" : "servicenow", url, user: clip(o.user, 200), ca: clip(o.ca, 500) };
  if (c.kind === "jira") { c.project = clip(o.project, 40).toUpperCase(); c.type = clip(o.type, 60) || "Task"; if (!/^[A-Z][A-Z0-9_]+$/.test(c.project)) return { ok: false, message: "Type the Jira project's key, like NET." }; }
  else c.table = o.table === "incident" ? "incident" : "change_request";
  if (o.secret) { if (!canSeal()) return { ok: false, message: "This computer has no keychain, so the sign-in can't be kept safely." }; c.sealed = safeStorage.encryptString(String(o.secret)).toString("base64"); }
  else if (old && old.sealed && old.url === url) c.sealed = old.sealed; else return { ok: false, message: "Type the password or API token." };
  try { fs.writeFileSync(FILE(), JSON.stringify(c, null, 1), { mode: 0o600 }); } catch (e) { return { ok: false, message: `It couldn't be saved: ${e.message}` }; }
  cfg = c; return view();
}
// With a user name: basic sign-in (ServiceNow, Jira Cloud's email and API token). Without one: a token (Jira Data Center, ServiceNow OAuth).
function auth(c) { let s = ""; try { s = safeStorage.decryptString(Buffer.from(c.sealed, "base64")); } catch (e) { throw new Error("The ticket system's sign-in can't be read on this computer. Type it again."); }
  return { Authorization: c.user ? `Basic ${Buffer.from(`${c.user}:${s}`).toString("base64")}` : `Bearer ${s}` }; }
async function go(method, p, body) {
  const c = load(); if (!c) throw new Error("Set up the ticket system first."); const who = c.kind === "jira" ? "Jira" : "ServiceNow"; let r;
  try { r = await ask({ method, url: c.url + p, headers: auth(c), body, ca: readPem(c.ca) }); } catch (e) { throw e.code ? new Error(why(e, who)) : e; }
  if (r.status === 401) throw new Error(`${who} didn't accept the sign-in.`);
  if (r.status < 200 || r.status > 299) { const j = r.json || {}, m = (j.error && (j.error.detail || j.error.message)) || [...(j.errorMessages || []), ...Object.values(j.errors || {})].join(" "); throw new Error(`${who} said no (HTTP ${r.status})${m ? `: ${clip(m, 300)}` : ""}.`); }
  return r.json || {};
}
const KEY = /^[A-Z][A-Z0-9_]+-\d+$/, SYS = /^[0-9a-f]{32}$/;
async function create({ title, text }) {
  const c = load(); title = clip(title, 160).replace(/\s+/g, " "); text = clip(text, 30000); if (!title) return { ok: false, message: "Write a title first." };
  if (c && c.kind === "jira") { const r = await go("POST", "/rest/api/2/issue", { fields: { project: { key: c.project }, issuetype: { name: c.type }, summary: title, description: text } });
    if (!KEY.test(r.key || "")) throw new Error("Jira didn't give a ticket number back."); return { ok: true, kind: "jira", id: r.key, key: r.key, url: `${c.url}/browse/${r.key}` }; }
  const r = (await go("POST", `/api/now/table/${c ? c.table : ""}?sysparm_fields=number,sys_id`, { short_description: title, description: text })).result || {};
  if (!SYS.test(r.sys_id || "") || !r.number) throw new Error("ServiceNow didn't give a ticket number back.");
  return { ok: true, kind: "servicenow", table: c.table, id: r.sys_id, key: clip(r.number, 40), url: `${c.url}/nav_to.do?uri=${encodeURIComponent(`${c.table}.do?sys_id=${r.sys_id}`)}` };
}
const table = (t) => (t.table === "incident" ? "incident" : "change_request");
const okId = (t) => { const c = load(); if (!t || !c || t.kind !== c.kind || !(t.kind === "jira" ? KEY : SYS).test(t.id || "")) throw new Error("That ticket isn't in the ticket system set up here."); };
async function comment(t, text) { okId(t); text = clip(text, 30000); if (t.kind === "jira") await go("POST", `/rest/api/2/issue/${t.id}/comment`, { body: text }); else await go("PATCH", `/api/now/table/${table(t)}/${t.id}?sysparm_fields=sys_id`, { work_notes: text }); return { ok: true }; }
async function state(t) { okId(t); if (t.kind === "jira") { const r = await go("GET", `/rest/api/2/issue/${t.id}?fields=status`); return { ok: true, state: clip(((r.fields || {}).status || {}).name, 60) }; }
  const r = await go("GET", `/api/now/table/${table(t)}/${t.id}?sysparm_fields=state&sysparm_display_value=true`); return { ok: true, state: clip((r.result || {}).state, 60) }; }
async function test() { const c = load(); if (c && c.kind === "jira") { const r = await go("GET", `/rest/api/2/project/${c.project}`); return { ok: true, message: `Signed in. Project: ${clip(r.name, 80)}.` }; } await go("GET", `/api/now/table/${c ? c.table : ""}?sysparm_limit=1&sysparm_fields=number`); return { ok: true, message: "Signed in." }; }

function register(isApp) {
  const from = (e) => { try { return isApp(e.senderFrame.url); } catch (x) { return false; } };
  const on = (ch, f) => ipcMain.handle(ch, async (e, ...a) => { if (!from(e)) return { ok: false }; try { return await f(...a); } catch (x) { return { ok: false, message: x.message }; } });
  on("tick:cfg", view); on("tick:cfgSave", save); on("tick:make", (o) => create(o || {})); on("tick:comment", comment); on("tick:state", state); on("tick:test", test);
}
module.exports = { register, save, view, create, comment, state, test, _forget: () => { cfg = undefined; } };
