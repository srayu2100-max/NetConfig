import { PageHead } from "../PageHead";
import { useState } from "react";
import { newId } from "../../suite/data";
import * as C from "../nc";
import { KeyRound, Plus, Lock, LockOpen, Trash2 } from "lucide-react";
import { P, btn, inp } from "../shared";
import { CompanyVaults } from "./ExtVault";

// ---------- vault ----------
export function Vault({ vault, setVault, vkey, setVkey, setNote }) {
  const [pass, setPass] = useState(""), [pass2, setPass2] = useState(""), [busy, setBusy] = useState(false), [err, setErr] = useState(""), [n, setN] = useState({ label: "", user: "", secret: "" }), [reset, setReset] = useState(false), [word, setWord] = useState("");
  const run = async (f) => { setErr(""); setBusy(true); try { await f(); } catch (e) { setErr((e && e.message) || "That didn't work."); } setBusy(false); };
  if (vault === undefined) return <p className="p-4 text-xs">Loading…</p>;
  return <div id="ncfVault"><PageHead I={KeyRound} title="Vault" desc="Your device passwords, encrypted behind one master password." /><div className="px-6 pb-6 max-w-xl space-y-3 text-xs">
    <p style={{ color: P.muted }}>Device passwords are encrypted on this computer with your master password (PBKDF2 600,000 rounds, AES-256-GCM) and kept on this computer. NetConfig never stores the master password, so nobody else, not even an administrator, can read them. If you forget it, the passwords can't be recovered.</p>
    {!vault ? <div className="space-y-2"><input type="password" id="ncfPass" className={inp} value={pass} onChange={(e) => setPass(e.target.value)} placeholder="New master password (10+ characters)" autoComplete="new-password" />
        <input type="password" id="ncfPass2" className={inp} value={pass2} onChange={(e) => setPass2(e.target.value)} placeholder="Type it again" autoComplete="new-password" />
        <button type="button" id="ncfCreate" className={btn} disabled={busy} onClick={() => run(async () => { if (pass !== pass2) throw new Error("The two passwords aren't the same."); const r = await C.vaultCreate(pass); setVault(r.v); setVkey(r.key); setPass(""); setPass2(""); setNote("The vault is ready and unlocked."); })}><Lock className="w-4 h-4" />Create vault</button></div>
      : !vkey ? <div className="flex gap-2"><input type="password" id="ncfPass" className={inp} value={pass} onChange={(e) => setPass(e.target.value)} placeholder="Master password" autoComplete="current-password" onKeyDown={(e) => { if (e.key === "Enter") document.getElementById("ncfUnlock").click(); }} />
        <button type="button" id="ncfUnlock" className={btn} disabled={busy} onClick={() => run(async () => { setVkey(await C.vaultUnlock(vault, pass)); setPass(""); })}><LockOpen className="w-4 h-4" />{busy ? "Unlocking…" : "Unlock"}</button></div>
      : null}
    {vault && !vkey && (!reset ? <button type="button" id="ncfResetOpen" className="underline" style={{ color: P.muted }} onClick={() => { setReset(true); setWord(""); setErr(""); }}>Forgot the master password? Reset the vault</button>
      : <div id="ncfReset" className="space-y-2 rounded-lg p-3" style={{ border: "1px solid #DC2626" }}><p className="font-semibold" style={{ color: "#DC2626" }}>Reset the vault</p>
        <p>This deletes the vault and its {Object.keys(vault.items || {}).length} saved password(s) from this computer, then you make a new vault with a new master password. The old passwords can't be recovered, and sessions that used them will need a password again. This can't be undone.</p>
        <input id="ncfResetWord" className={inp} value={word} onChange={(e) => setWord(e.target.value)} placeholder='Type DELETE to confirm' autoComplete="off" aria-label="Type DELETE to confirm" />
        <div className="flex gap-2"><button type="button" id="ncfResetGo" className={btn} style={{ background: "#DC2626", color: "#fff" }} disabled={busy || word.trim().toUpperCase() !== "DELETE"} onClick={() => run(async () => { await C.vaultReset(); setVkey(null); setVault(null); setReset(false); setWord(""); setPass(""); setNote("The vault is deleted. Make a new one with a new master password."); })}><Trash2 className="w-4 h-4" />Delete the vault</button>
          <button type="button" className={btn} onClick={() => { setReset(false); setWord(""); }}>Cancel</button></div></div>)}
    {vault && vkey ? <div className="space-y-3"><div className="flex items-center gap-2"><span style={{ color: "#16A34A" }} className="font-semibold">Unlocked</span><button type="button" className={btn} onClick={() => setVkey(null)}><Lock className="w-4 h-4" />Lock</button></div>
        <table className="w-full" id="ncfCreds"><thead><tr><th>Name</th><th>User</th><th></th></tr></thead><tbody>{Object.entries(vault.items || {}).map(([id, c]: any) => <tr key={id}><td>{c.label}{c.kind === "external" && <span style={{ color: P.muted }}> · company vault</span>}</td><td>{c.user}</td>
          <td className="whitespace-nowrap"><button type="button" className="underline" onClick={async () => { try { const p = await C.open(vkey, c); navigator.clipboard && navigator.clipboard.writeText(p); setNote(`${c.label}: the password is copied.`); } catch (e) { setNote(C.readNote(e)); } }}>Copy password</button> · <button type="button" className="underline" onClick={() => run(async () => setVault(await C.vaultDel(vault, id)))}>Remove</button></td></tr>)}</tbody></table>
        <div className="grid grid-cols-3 gap-1.5"><input aria-label="Name" className={inp} value={n.label} onChange={(e) => setN({ ...n, label: e.target.value.slice(0, 60) })} placeholder="Name (e.g. Core switches)" /><input aria-label="User" className={inp} value={n.user} onChange={(e) => setN({ ...n, user: e.target.value.slice(0, 60) })} placeholder="User" autoComplete="off" />
          <input aria-label="Password" type="password" className={inp} value={n.secret} onChange={(e) => setN({ ...n, secret: e.target.value })} placeholder="Password" autoComplete="new-password" /></div>
        <button type="button" id="ncfAddCred" className={btn} disabled={busy || !n.label || !n.secret} onClick={() => run(async () => { setVault(await C.vaultPut(vkey, vault, newId(), n)); setN({ label: "", user: "", secret: "" }); })}><Plus className="w-4 h-4" />Add password</button>
        <CompanyVaults vault={vault} setVault={setVault} vkey={vkey} setNote={setNote} /></div> : null}
    {err && <p role="alert" style={{ color: "#DC2626" }} className="font-semibold">{err}</p>}
  </div></div>;
}
