// Vault › passwords that stay in the company's own vault (24 Dec 2026). Here the person sets up the connection and says where each
// password is; electron/extvault.js reads it at the moment it is needed. NetConfig keeps the place, not the password.
import { useEffect, useState } from "react";
import { Building2, Trash2 } from "lucide-react";
import { newId } from "../../suite/data";
import { desktop } from "../../lib/desktop";
import * as C from "../nc";
import { P, btn, inp } from "../shared";

const KIND = {
  hashicorp: { name: "HashiCorp Vault", url: "https://vault.example.com:8200", path: "secret/network/core", field: "password", secret: "Token" },
  cyberark: { name: "CyberArk", url: "https://ccp.example.com", path: "Safe/Object, or Safe=Net;UserName=admin", field: "password", secret: "Client key's passphrase (if any)" },
  azure: { name: "Azure Key Vault", url: "https://name.vault.azure.net", path: "secret-name", field: "value", secret: "Client secret" },
  onepassword: { name: "1Password Connect", url: "https://connect.example.com", path: "Vault name/Item name", field: "password", secret: "Access token" } };
export function CompanyVaults({ vault, setVault, vkey, setNote }) {
  const X = desktop() && desktop().extvault, [list, setList] = useState<any[]>([]), [f, setF] = useState<any>(null), [n, setN] = useState({ src: "", label: "", user: "", path: "", field: "" }), [msg, setMsg] = useState(""), [busy, setBusy] = useState(false);
  const load = () => X && X.list().then((r) => setList((r && r.list) || [])).catch(() => {}); useEffect(() => { load(); }, []);
  if (!X) return null;
  const c = list.find((x) => x.id === n.src) || list[0], K = c && KIND[c.type], ref = () => ({ src: c.id, path: n.path.trim(), field: n.field.trim() || K.field });
  const go = async (g) => { setBusy(true); setMsg(""); try { await g(); } catch (e: any) { setMsg(String((e && e.message) || e)); } setBusy(false); };
  const save = () => go(async () => { const r = await X.save(f); if (!r.ok) return setMsg(r.message); setF(null); setN({ ...n, src: r.connection.id }); load(); });
  const test = () => go(async () => { const r = await X.test(ref()); setMsg(r.ok ? `It works: a password of ${r.length} characters was read.` : r.message); });
  const add = () => go(async () => { const r = ref(); setVault(await C.vaultPut(vkey, vault, newId(), { label: n.label.trim(), user: n.user, kind: "external", secret: C.refOf(r.src, r.path, r.field) })); setN({ ...n, label: "", path: "" }); setMsg("Added. Sessions can use it like any other password in this vault."); });
  const F = (k: string, label: string, ph = "", type = "text") => <label className="block"><span style={{ color: P.muted }}>{label}</span><input aria-label={label} type={type} autoComplete={type === "password" ? "new-password" : "off"} className={inp} placeholder={ph} value={f[k] || ""} onChange={(e) => setF({ ...f, [k]: e.target.value })} /></label>;
  return <div className="space-y-2 pt-3" style={{ borderTop: `1px solid ${P.line}` }} id="ncfCompanyVaults"><h3 className="font-bold flex items-center gap-2"><Building2 className="w-4 h-4" />Your company's vault</h3>
    <p style={{ color: P.muted }}>Keep device passwords in HashiCorp Vault, CyberArk, Azure Key Vault or 1Password. NetConfig only keeps where each one is and reads it when it signs in, so a changed password works at once. If the vault can't be reached, the sign-in fails.</p>
    {list.map((x) => <div key={x.id} className="flex items-center gap-2" data-xv={x.name}><b>{x.name}</b><span style={{ color: P.muted }}>{x.label} · {x.url}</span><button type="button" className="underline ml-auto" onClick={() => { setF({ ...x, secret: "" }); setMsg(""); }}>Edit</button>
      <button type="button" aria-label={`Remove ${x.name}`} title="Passwords that point to it stop working" onClick={() => go(async () => { await X.remove(x.id); load(); })}><Trash2 className="w-3.5 h-3.5" /></button></div>)}
    {!f ? <button type="button" id="ncfXvNew" className={btn} onClick={() => setF({ type: "hashicorp", auth: "token" })}>Connect a company vault</button> :
    <div className="space-y-2 rounded-lg p-3" style={{ border: `1px solid ${P.line}` }} id="ncfXvForm"><div className="grid grid-cols-2 gap-2">
      <label className="block"><span style={{ color: P.muted }}>Kind</span><select aria-label="Kind of vault" className={inp} value={f.type} onChange={(e) => setF({ ...f, type: e.target.value })}>{Object.entries(KIND).map(([k, v]) => <option key={k} value={k}>{v.name}</option>)}</select></label>
      {F("name", "Name", KIND[f.type].name)}<div className="col-span-2">{F("url", "Vault address", KIND[f.type].url)}</div>
      {f.type === "hashicorp" && <><label className="block"><span style={{ color: P.muted }}>Sign in with</span><select aria-label="Vault sign-in" className={inp} value={f.auth || "token"} onChange={(e) => setF({ ...f, auth: e.target.value })}><option value="token">A token</option><option value="userpass">User name and password</option><option value="ldap">Company account (LDAP)</option><option value="approle">AppRole</option></select></label>
        {F("namespace", "Namespace (Enterprise)", "optional")}{f.auth && f.auth !== "token" && F("user", f.auth === "approle" ? "Role ID" : "Vault user")}</>}
      {f.type === "cyberark" && <>{F("appId", "Application ID", "NetConfig")}{F("cert", "Client certificate (PEM file path)", "/Users/you/netconfig.pem")}{F("keyFile", "Its key (PEM file path)")}</>}
      {f.type === "azure" && <>{F("tenant", "Tenant ID")}{F("clientId", "Application (client) ID")}</>}
      {F("secret", f.type === "hashicorp" ? { userpass: "Vault password", ldap: "Company password", approle: "Secret ID" }[f.auth] || "Token" : KIND[f.type].secret, f.hasSecret ? "kept (unchanged)" : "", "password")}{f.type !== "azure" && F("ca", "Company CA file (PEM, if needed)", "optional")}</div>
      <p style={{ color: P.muted }}>The token or secret is encrypted with this computer's keychain. Give it read rights on the device passwords only.</p>
      <div className="flex gap-2"><button type="button" id="ncfXvSave" className={btn} disabled={busy} onClick={save}>Save the connection</button><button type="button" className={btn} onClick={() => setF(null)}>Cancel</button></div></div>}
    {c && !f && <div className="space-y-1.5" id="ncfXvAdd"><b>Add a password that is kept there</b><div className="grid grid-cols-2 gap-1.5">
      <select aria-label="Company vault" className={inp} value={c.id} onChange={(e) => setN({ ...n, src: e.target.value })}>{list.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
      <input aria-label="Name for it here" className={inp} placeholder="Name here (e.g. Core switches)" value={n.label} onChange={(e) => setN({ ...n, label: e.target.value.slice(0, 60) })} /><input aria-label="Device user" className={inp} placeholder="User on the device" value={n.user} onChange={(e) => setN({ ...n, user: e.target.value })} />
      <input aria-label="Field" className={inp} placeholder={`Field (${K.field})`} value={n.field} onChange={(e) => setN({ ...n, field: e.target.value })} /><input aria-label="Path in the vault" className={`${inp} col-span-2`} placeholder={K.path} value={n.path} onChange={(e) => setN({ ...n, path: e.target.value })} /></div>
      <div className="flex gap-2"><button type="button" id="ncfXvTest" className={btn} disabled={busy || !n.path.trim()} title={!n.path.trim() ? "Type the path in the vault first" : undefined} onClick={test}>Test</button><button type="button" id="ncfXvAddGo" className={btn} disabled={busy || !n.path.trim() || !n.label.trim()} title={!n.path.trim() || !n.label.trim() ? "Type a name and the path in the vault first" : undefined} onClick={add}>Add</button></div></div>}
    {msg && <p role="status" id="ncfXvMsg">{msg}</p>}
  </div>;
}
