import { useEffect, useState } from "react";
import * as C from "../nc";
import { desktop } from "../../lib/desktop";
import { Copy, Plug } from "lucide-react";
import { P, parseJump, btn, pri, inp } from "../shared";

// ---------- Tunneling (SSH port forwarding), a tab of its own since the tools redesign ----------
// The SFTP file browser beside an SSH terminal (desktop app): it signs in like the terminal did, on its own connection.
export function Tunnel({ setNote, vault, vkey }) {
  const [tn, setTn] = useState({ type: "L", lport: "8080", rhost: "10.99.0.11", target: "", rport: "443", user: "admin", jump: "", auth: "password", keyPath: "", cred: "", pw: "", jpw: "" });
  const sv = parseJump(`${tn.user || "x"}@${tn.rhost}`) || { host: tn.rhost, port: 22 }, at = `${tn.user}@${sv.host}${sv.port !== 22 ? ` -p ${sv.port}` : ""}`;
  const tunnel = tn.type === "D" ? `ssh -N -D ${tn.lport}${tn.jump ? ` -J ${tn.jump}` : ""} ${at}` : `ssh -N -${tn.type} ${tn.lport}:${tn.type === "L" ? `${tn.target || sv.host}:${tn.rport}` : `localhost:${tn.rport}`}${tn.jump ? ` -J ${tn.jump}` : ""} ${at}`;
  // Run inside the app (desktop only): the tunnels keep running whichever screen is open, until Stop or NetConfig closes.
  const D = desktop(), TU = D && D.tunnels, [runs, setRuns] = useState([]), [busy, setBusy] = useState(false), [err, setErr] = useState("");
  const refresh = async () => { if (TU) setRuns(await TU.list()); };
  useEffect(() => { if (!TU) return; refresh(); const off = TU.onEvent((ev) => { if (ev.kind === "end" && ev.message && ev.message !== "stopped") setNote(`A tunnel stopped: ${ev.message}`); if (ev.kind === "error") setNote(ev.message); refresh(); });
    const t = setInterval(refresh, 3000); return () => { off(); clearInterval(t); }; }, []);
  const vaultPw = async (id) => { const c = id && vault && (vault.items || {})[id]; if (!c) return null; if (!vkey) { setErr("Unlock the vault first (Vault)."); return undefined; } try { return await C.open(vkey, c); } catch (e) { setErr("That password couldn't be read."); return undefined; } };
  const start = async () => { setErr(""); setBusy(true);
    try { let password = "", passphrase = ""; const v = await vaultPw(tn.cred); if (v === undefined) return;
      if (tn.auth === "password") password = v ?? tn.pw; else if (tn.auth === "key") passphrase = v ?? tn.pw;
      const jh = tn.jump ? parseJump(tn.jump) : null; if (tn.jump && !jh) return setErr("The jump host should look like user@bastion or user@bastion:2222.");
      const r = await TU.start({ type: tn.type, lport: +tn.lport, target: tn.target || sv.host, tport: +tn.rport, host: sv.host, port: sv.port, user: tn.user, password, passphrase, auth: tn.auth, keyPath: tn.keyPath, ...(jh ? { jump: { ...jh, password: tn.jpw } } : {}) });
      if (!r.ok) return setErr(r.code === "need_passphrase" ? "This key file has a passphrase: type it in Password / passphrase." : r.message || "The tunnel couldn't start.");
      setTn({ ...tn, pw: "", jpw: "" }); setNote(tn.type === "L" ? `Tunnel on: localhost:${tn.lport} reaches ${tn.target || sv.host}:${tn.rport}.` : tn.type === "D" ? `SOCKS proxy on localhost:${tn.lport}.` : `Tunnel on: the server's port ${tn.lport} reaches this computer's port ${tn.rport}.`); refresh(); }
    finally { setBusy(false); } };
  const kb = (n) => n > 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.round(n / 1024)} KB`;
  const T = (k, l, ph = "") => <label className="space-y-1"><span className="text-slate-400">{l}</span><input aria-label={l} className={inp} value={tn[k]} placeholder={ph} onChange={(e) => setTn({ ...tn, [k]: e.target.value })} /></label>;
  return <div id="ncfTunnelTool" className="text-xs space-y-3">
    <div className="rounded p-3 space-y-3 border border-slate-700" style={{ background: P.bg }}><h4 className="font-bold text-slate-200">Port Forwarding Tunnels (-L / -R / -D)</h4>
      <div className="grid grid-cols-2 md:grid-cols-3 gap-2 text-[11px]">
        <label className="space-y-1"><span className="text-slate-400">Type</span><select aria-label="Tunnel type" className={inp} value={tn.type} onChange={(e) => setTn({ ...tn, type: e.target.value })}><option value="L">Local (-L): reach a device's port from your computer</option><option value="R">Remote (-R): the server reaches your computer</option><option value="D">Dynamic (-D): SOCKS proxy</option></select></label>
        {T("lport", tn.type === "R" ? "Port on the SSH server" : "Local port")}
        {T("rhost", "Through SSH server", "10.99.0.11 or host:2222")}
        {T("user", "SSH user")}
        {tn.type === "L" && T("target", "Target host (as seen from the server)", "the SSH server itself")}
        {tn.type !== "D" && T("rport", tn.type === "R" ? "Port on this computer" : "Target port")}
        {T("jump", "Jump host (optional)", "user@bastion")}</div>
      <pre id="ncfTunnel" className="rounded p-3 mono text-[11px] text-emerald-400 border border-slate-700" style={{ background: P.panel }}>{tunnel}</pre>
      <p className="text-[11px] text-slate-400">While it runs, {tn.type === "L" ? `localhost:${tn.lport} reaches ${tn.target || sv.host}:${tn.rport}` : tn.type === "D" ? `set your browser's SOCKS proxy to localhost:${tn.lport}` : `${sv.host} reaches your computer's port ${tn.rport} on its port ${tn.lport}`}.</p>
      <button type="button" className={btn} onClick={() => { navigator.clipboard && navigator.clipboard.writeText(tunnel); setNote("The tunnel command is copied."); }}><Copy className="w-3.5 h-3.5" />Copy command</button></div>
    {TU && <div className="rounded p-3 space-y-3 border border-slate-700" id="ncfTunnelRun" style={{ background: P.bg }}><h4 className="font-bold text-slate-200">Run it in NetConfig</h4>
      <div className="grid grid-cols-2 md:grid-cols-3 gap-2 text-[11px]">
        <label className="space-y-1"><span className="text-slate-400">Sign in with</span><select aria-label="Tunnel sign in" className={inp} value={tn.auth} onChange={(e) => setTn({ ...tn, auth: e.target.value })}><option value="password">Password</option><option value="key">Key file</option><option value="agent">SSH agent</option><option value="fido">Security key (FIDO2)</option></select></label>
        {tn.auth === "key" && <label className="space-y-1"><span className="text-slate-400">Private key file</span><span className="flex gap-1"><input aria-label="Tunnel key file" className={inp} value={tn.keyPath} onChange={(e) => setTn({ ...tn, keyPath: e.target.value })} /><button type="button" className={btn} onClick={async () => { const r = await D.term.pickKey(); if (r && r.ok) setTn({ ...tn, keyPath: r.path }); else if (r) setErr(r.message); }}>…</button></span></label>}
        {tn.auth !== "agent" && <label className="space-y-1"><span className="text-slate-400">{tn.auth === "key" ? "Passphrase from the vault" : "Password from the vault"}</span><select aria-label="Tunnel vault password" className={inp} value={tn.cred} onChange={(e) => setTn({ ...tn, cred: e.target.value })}><option value="">Type it here</option>{Object.entries((vault && vault.items) || {}).map(([id, c]: any) => <option key={id} value={id}>{c.label}{c.user ? ` (${c.user})` : ""}</option>)}</select></label>}
        {tn.auth !== "agent" && !tn.cred && <label className="space-y-1"><span className="text-slate-400">{tn.auth === "key" ? "Passphrase (if the key has one)" : "Password"}</span><input aria-label="Tunnel password" type="password" className={inp} value={tn.pw} autoComplete="off" onChange={(e) => setTn({ ...tn, pw: e.target.value })} /></label>}
        {tn.jump && tn.auth !== "agent" && <label className="space-y-1"><span className="text-slate-400">Jump host password</span><input aria-label="Tunnel jump password" type="password" className={inp} value={tn.jpw} autoComplete="off" onChange={(e) => setTn({ ...tn, jpw: e.target.value })} /></label>}</div>
      {err && <p role="alert" className="font-semibold text-red-400">{err}</p>}
      <button type="button" id="ncfTunnelStart" className={pri} disabled={busy} onClick={start}><Plug className="w-3.5 h-3.5" />{busy ? "Starting…" : "Start tunnel"}</button>
      {runs.length > 0 && <table className="w-full mono text-[11px]" id="ncfTunnels"><thead><tr className="text-slate-400 text-left"><th>Type</th><th>Port</th><th>Reaches</th><th>Through</th><th>Connections</th><th>Data</th><th></th></tr></thead>
        <tbody>{runs.map(r => <tr key={r.id}><td>-{r.type}</td><td>{r.lport}</td><td>{r.type === "D" ? "any (SOCKS)" : r.type === "L" ? `${r.target}:${r.tport}` : `this computer :${r.tport}`}</td><td>{r.via}</td><td>{r.conns}</td><td>{kb(r.bytes)}</td>
          <td><button type="button" data-tunstop={r.id} className="underline" onClick={async () => { await TU.stop(r.id); refresh(); }}>Stop</button></td></tr>)}</tbody></table>}
      <p className="text-[11px] text-slate-500">Tunnels keep running whichever screen is open, until you press Stop or close NetConfig. Local ports listen on this computer only (127.0.0.1).</p></div>}
  </div>;
}
