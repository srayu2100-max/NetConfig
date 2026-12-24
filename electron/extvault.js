// Passwords that stay in the company's own vault (24 Dec 2026): HashiCorp Vault, CyberArk (Central Credential Provider), Azure Key
// Vault and 1Password Connect. NetConfig keeps where a password is, never the password: it is read when a session, a tunnel or a
// scheduled backup needs it, used once and forgotten. If the vault can't be reached, the sign-in fails and says so.
// A connection's own token or secret is sealed with the computer's keychain and never goes back to the page.
//   connection  { id, type, name, url, ca, auth, user, namespace, appId, cert, keyFile, tenant, clientId, sealed }
//   reference   { src: connection id, path, field }, written as "ncref:{…}" where a password would be
const { app, ipcMain, safeStorage } = require("electron");
const fs = require("fs"), path = require("path");
const { ask, base, why, readPem } = require("./ask");
const FILE = () => path.join(app.getPath("userData"), "vault-connections.json");
const NAMES = { hashicorp: "HashiCorp Vault", cyberark: "CyberArk", azure: "Azure Key Vault", onepassword: "1Password Connect" };
const LOGIN = { azure: "https://login.microsoftonline.com" };   // the tests point it at a local server
const PRE = "ncref:";

let list = null;
const load = () => { if (list) return list; try { const v = JSON.parse(fs.readFileSync(FILE(), "utf8")); list = Array.isArray(v) ? v : []; } catch (e) { list = []; } return list; };
const store = () => { fs.writeFileSync(FILE() + ".tmp", JSON.stringify(list, null, 1), { mode: 0o600 }); fs.renameSync(FILE() + ".tmp", FILE()); };
const canSeal = () => !!(safeStorage && safeStorage.isEncryptionAvailable());
const seal = (s) => (canSeal() ? "e:" + safeStorage.encryptString(s).toString("base64") : "");
const unseal = (s) => { try { return String(s || "").startsWith("e:") ? safeStorage.decryptString(Buffer.from(s.slice(2), "base64")) : ""; } catch (e) { return ""; } };
const view = ({ sealed, ...c }) => ({ ...c, label: NAMES[c.type], hasSecret: !!sealed });
const clip = (v, n = 300) => String(v == null ? "" : v).replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, n);

function save(o) {
  o = o || {}; if (!NAMES[o.type]) return { ok: false, message: "Choose the kind of vault." };
  const old = load().find((c) => c.id === o.id); let url; try { url = base(o.url); } catch (e) { return { ok: false, message: e.message }; }
  const c = { id: old ? old.id : "v" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), type: o.type, url, name: clip(o.name, 60) || NAMES[o.type] };
  for (const k of ["auth", "user", "namespace", "appId", "ca", "cert", "keyFile", "tenant", "clientId"]) if (clip(o[k])) c[k] = clip(o[k]);
  if (o.type === "azure" && (!c.tenant || !c.clientId)) return { ok: false, message: "Type the tenant and the application (client) ID." };
  if (o.type === "azure" && !/^https:\/\/[a-z0-9-]+\.vault\.azure\.net$|^http:\/\/127\.0\.0\.1:\d+$/i.test(url)) return { ok: false, message: "The address looks like https://name.vault.azure.net." };
  if (o.type === "azure" && !/^[\w.-]+$/.test(c.tenant)) return { ok: false, message: "The tenant is an ID or a domain name." };
  if (o.type === "cyberark" && !c.appId) return { ok: false, message: "Type the application ID that CyberArk knows NetConfig by." };
  if (o.type === "hashicorp" && ["userpass", "ldap", "approle"].includes(c.auth) && !c.user) return { ok: false, message: c.auth === "approle" ? "Type the role ID." : "Type the user name." };
  if (o.secret) { if (!canSeal()) return { ok: false, message: "This computer has no keychain, so the vault's sign-in can't be kept safely." }; c.sealed = seal(String(o.secret)); }
  // A changed address needs the secret again, so a kept secret can't be sent somewhere else.
  else if (old && old.sealed && old.url === url && old.type === c.type) c.sealed = old.sealed;
  else if (o.type !== "cyberark") return { ok: false, message: old ? "The address changed: type the token or secret again." : "Type the token or secret." };
  list = [...load().filter((x) => x.id !== c.id), c]; tokens.delete(c.id);
  try { store(); } catch (e) { return { ok: false, message: `It couldn't be saved: ${e.message}` }; } return { ok: true, connection: view(c) };
}
const remove = (id) => { list = load().filter((c) => c.id !== id); tokens.delete(id); store(); return { ok: true }; };

// Sign-ins that give a token for a while are kept in memory until a minute before they end.
const tokens = new Map();
async function token(c, tlsOpt) {
  const t = tokens.get(c.id); if (t && t.until > Date.now()) return t.value;
  const secret = unseal(c.sealed); if (!secret) throw new Error(`${c.name}: its token or secret can't be read on this computer. Type it again.`);
  const keep = (value, sec) => { tokens.set(c.id, { value, until: Date.now() + Math.max(0, (Number(sec) || 0) - 60) * 1000 }); return value; };
  if (c.type === "azure") { const r = await ask({ method: "POST", url: `${LOGIN.azure}/${c.tenant}/oauth2/v2.0/token`, headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: String(new URLSearchParams({ grant_type: "client_credentials", client_id: c.clientId, client_secret: secret, scope: "https://vault.azure.net/.default" })) });
    if (r.status !== 200 || !r.json || !r.json.access_token) throw new Error(`Microsoft didn't accept the sign-in (HTTP ${r.status}${r.json && r.json.error ? `, ${clip(r.json.error, 60)}` : ""}).`); return keep(r.json.access_token, r.json.expires_in); }
  if (c.type === "hashicorp" && ["userpass", "ldap", "approle"].includes(c.auth)) {
    const r = await ask({ method: "POST", url: c.auth === "approle" ? `${c.url}/v1/auth/approle/login` : `${c.url}/v1/auth/${c.auth}/login/${encodeURIComponent(c.user)}`, headers: c.namespace ? { "X-Vault-Namespace": c.namespace } : {}, body: c.auth === "approle" ? { role_id: c.user, secret_id: secret } : { password: secret }, ...tlsOpt });
    if (r.status !== 200 || !r.json || !r.json.auth) throw new Error(`${c.name} didn't accept the sign-in (HTTP ${r.status}).`); return keep(r.json.auth.client_token, r.json.auth.lease_duration); }
  return secret;
}
const http = (c, r) => { if (r.status === 401 || r.status === 403) { tokens.delete(c.id); throw new Error(`${c.name}: no right to read that password (HTTP ${r.status}).`); } if (r.status === 404) throw new Error(`${c.name}: there is nothing at that path.`); if (r.status !== 200 || !r.json) throw new Error(`${c.name} answered HTTP ${r.status}.`); return r.json; };
const pick = (c, o, field) => { const v = o && o[field]; if (v == null || typeof v === "object" || v === "") throw new Error(`${c.name}: the secret has no field "${field}". It has: ${Object.keys(o || {}).slice(0, 12).join(", ") || "nothing"}.`); return String(v); };
const seg = (p) => String(p).split("/").filter(Boolean).map((x) => { if (x === "." || x === "..") throw new Error("That path isn't right."); return encodeURIComponent(x); });

// Reads one password. ref = { src, path, field }.
async function read(ref) {
  const c = load().find((x) => x.id === (ref && ref.src)); if (!c) throw new Error("That vault connection was removed. Choose the vault again for this password.");
  const field = clip(ref.field, 100) || "password", p = clip(ref.path, 500);
  try {
    const t = { ca: readPem(c.ca) };
    if (c.type === "cyberark") {
      // "Safe/Object" or CyberArk's own query, like "Safe=Network;UserName=admin;Address=10.0.0.1".
      const q = new URLSearchParams({ AppID: c.appId }); if (/=/.test(p)) for (const kv of p.split(";")) { const i = kv.indexOf("="); if (i > 0) q.append(kv.slice(0, i).trim(), kv.slice(i + 1).trim()); } else { const [safe, ...o] = p.split("/"); q.append("Safe", safe); if (o.length) q.append("Object", o.join("/")); }
      return pick(c, http(c, await ask({ url: `${c.url}/AIMWebService/api/Accounts?${q}`, cert: readPem(c.cert), key: readPem(c.keyFile), passphrase: unseal(c.sealed) || undefined, ...t })), field === "password" ? "Content" : field);
    }
    const tok = await token(c, t);
    if (c.type === "azure") { const [name, ver] = seg(p); if (!name) throw new Error("Type the secret's name."); return pick(c, http(c, await ask({ url: `${c.url}/secrets/${name}${ver ? `/${ver}` : ""}?api-version=7.4`, headers: { Authorization: `Bearer ${tok}` }, ...t })), "value"); }
    if (c.type === "onepassword") { const h = { Authorization: `Bearer ${tok}` }, [v, i] = p.split("/").map((x) => x.trim()); if (!v || !i) throw new Error("Write the 1Password path as vault/item.");
      const one = async (url, name, what, key) => { if (/^[a-z0-9]{26}$/.test(name)) return name; const l = http(c, await ask({ url: `${url}?filter=${encodeURIComponent(`${key} eq "${name.replace(/["\\]/g, "")}"`)}`, headers: h, ...t })); if (!Array.isArray(l) || !l.length) throw new Error(`${c.name}: there is no ${what} called ${name}.`); if (l.length > 1) throw new Error(`${c.name}: there are ${l.length} ${what}s called ${name}. Use its ID.`); return l[0].id; };
      const vid = await one(`${c.url}/v1/vaults`, v, "vault", "name"), iid = await one(`${c.url}/v1/vaults/${vid}/items`, i, "item", "title"), it = http(c, await ask({ url: `${c.url}/v1/vaults/${vid}/items/${iid}`, headers: h, ...t }));
      return pick(c, Object.fromEntries((it.fields || []).flatMap((f) => [[f.label, f.value], [f.id, f.value]]).filter(([k, x]) => k && x != null)), field); }
    // HashiCorp: "secret/network/core" is read as KV version 2, then as version 1 when the mount is an old one.
    const [mount, ...rest] = seg(p); if (!mount || !rest.length) throw new Error("Write the path as mount/path, like secret/network/core.");
    const h = { "X-Vault-Token": tok, ...(c.namespace ? { "X-Vault-Namespace": c.namespace } : {}) }, get = (u) => ask({ url: `${c.url}/v1/${u}`, headers: h, ...t });
    let r = await get(`${mount}/data/${rest.join("/")}`); if (r.status === 200 && r.json && r.json.data && r.json.data.data) return pick(c, r.json.data.data, field);
    if (r.status === 404 || r.status === 403 || r.status === 200) { const r1 = await get([mount, ...rest].join("/")); if (r1.status === 200 && r1.json && r1.json.data) return pick(c, r1.json.data, field); }
    http(c, r); throw new Error(`${c.name}: that version of the secret was deleted.`);
  } catch (e) { throw e.code ? new Error(why(e, c.name)) : e; }
}
// A password as it is kept: itself, or read from the vault it points to.
const isRef = (s) => String(s || "").startsWith(PRE);
async function resolve(s) { if (!isRef(s)) return s; let r; try { r = JSON.parse(s.slice(PRE.length)); } catch (e) { throw new Error("That vault reference can't be read."); } return read(r); }

function register(isApp) {
  const from = (e) => { try { return isApp(e.senderFrame.url); } catch (x) { return false; } };
  const on = (ch, f) => ipcMain.handle(ch, async (e, ...a) => { if (!from(e)) return { ok: false }; try { return await f(...a); } catch (x) { return { ok: false, message: x.message }; } });
  on("xv:list", () => ({ ok: true, list: load().map(view), names: NAMES })); on("xv:save", save); on("xv:remove", (id) => remove(String(id)));
  on("xv:read", async (ref) => ({ ok: true, value: await read(ref) }));
  on("xv:test", async (ref) => { const v = await read(ref); return { ok: true, length: v.length }; });   // says that it works without showing it
}
module.exports = { register, save, remove, read, resolve, isRef, NAMES, LOGIN, _forget: () => { list = null; tokens.clear(); } };
