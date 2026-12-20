import { useState } from "react";
import { newId } from "../../suite/data";
import * as C from "../nc";
import { Plus, Lock, LockOpen } from "lucide-react";
import { P, btn, inp } from "../shared";

// ---------- vault ----------
export function Vault({ vault, setVault, vkey, setVkey, setNote }) {
  const [pass, setPass] = useState(""), [pass2, setPass2] = useState(""), [busy, setBusy] = useState(false), [err, setErr] = useState(""), [n, setN] = useState({ label: "", user: "", secret: "" });
  const run = async (f) => { setErr(""); setBusy(true); try { await f(); } catch (e) { setErr((e && e.message) || "That didn't work."); } setBusy(false); };
  if (vault === undefined) return <p className="p-4 text-xs">Loading…</p>;
  return <div className="p-4 max-w-xl space-y-3 text-xs" id="ncfVault"><h2 className="font-bold text-sm">Password vault</h2>
    <p style={{ color: P.muted }}>Device passwords are encrypted on this computer with your master password (PBKDF2 600,000 rounds, AES-256-GCM) and kept on this computer. NetConfig never stores the master password, so nobody else, not even an administrator, can read them. If you forget it, the passwords can't be recovered.</p>
    {!vault ? <div className="space-y-2"><input type="password" id="ncfPass" className={inp} value={pass} onChange={(e) => setPass(e.target.value)} placeholder="New master password (10+ characters)" autoComplete="new-password" />
        <input type="password" id="ncfPass2" className={inp} value={pass2} onChange={(e) => setPass2(e.target.value)} placeholder="Type it again" autoComplete="new-password" />
        <button type="button" id="ncfCreate" className={btn} disabled={busy} onClick={() => run(async () => { if (pass !== pass2) throw new Error("The two passwords aren't the same."); const r = await C.vaultCreate(pass); setVault(r.v); setVkey(r.key); setPass(""); setPass2(""); setNote("The vault is ready and unlocked."); })}><Lock className="w-4 h-4" />Create vault</button></div>
      : !vkey ? <div className="flex gap-2"><input type="password" id="ncfPass" className={inp} value={pass} onChange={(e) => setPass(e.target.value)} placeholder="Master password" autoComplete="current-password" onKeyDown={(e) => { if (e.key === "Enter") document.getElementById("ncfUnlock").click(); }} />
        <button type="button" id="ncfUnlock" className={btn} disabled={busy} onClick={() => run(async () => { setVkey(await C.vaultUnlock(vault, pass)); setPass(""); })}><LockOpen className="w-4 h-4" />{busy ? "Unlocking…" : "Unlock"}</button></div>
      : <div className="space-y-3"><div className="flex items-center gap-2"><span style={{ color: "#16A34A" }} className="font-semibold">Unlocked</span><button type="button" className={btn} onClick={() => setVkey(null)}><Lock className="w-4 h-4" />Lock</button></div>
        <table className="w-full" id="ncfCreds"><thead><tr><th>Name</th><th>User</th><th></th></tr></thead><tbody>{Object.entries(vault.items || {}).map(([id, c]: any) => <tr key={id}><td>{c.label}</td><td>{c.user}</td>
          <td className="whitespace-nowrap"><button type="button" className="underline" onClick={async () => { const p = await C.open(vkey, c); navigator.clipboard && navigator.clipboard.writeText(p); setNote(`${c.label}: the password is copied.`); }}>Copy password</button> · <button type="button" className="underline" onClick={() => run(async () => setVault(await C.vaultDel(vault, id)))}>Remove</button></td></tr>)}</tbody></table>
        <div className="grid grid-cols-3 gap-1.5"><input aria-label="Name" className={inp} value={n.label} onChange={(e) => setN({ ...n, label: e.target.value.slice(0, 60) })} placeholder="Name (e.g. Core switches)" /><input aria-label="User" className={inp} value={n.user} onChange={(e) => setN({ ...n, user: e.target.value.slice(0, 60) })} placeholder="User" autoComplete="off" />
          <input aria-label="Password" type="password" className={inp} value={n.secret} onChange={(e) => setN({ ...n, secret: e.target.value })} placeholder="Password" autoComplete="new-password" /></div>
        <button type="button" id="ncfAddCred" className={btn} disabled={busy || !n.label || !n.secret} onClick={() => run(async () => { setVault(await C.vaultPut(vkey, vault, newId(), n)); setN({ label: "", user: "", secret: "" }); })}><Plus className="w-4 h-4" />Add password</button></div>}
    {err && <p role="alert" style={{ color: "#DC2626" }} className="font-semibold">{err}</p>}
  </div>;
}
