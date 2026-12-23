// Settings › Team folder: share sessions, snippets, scripts, devices and the IP plan through a folder the team reaches.
import { useState } from "react";
import { Users, RefreshCw, LogOut, FolderOpen } from "lucide-react";
import { desktop } from "../../lib/desktop";
import { me } from "../../suite/data";
import { inp } from "../shared";
import { btnSm } from "../theme";
import { KINDS } from "../teammerge";

const ago = (t: number) => { const m = Math.round((Date.now() - t) / 60000); return m < 1 ? "just now" : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : new Date(t).toLocaleDateString(); };
export function TeamSettings({ team }: { team: any }) {
  const T = desktop() && desktop().team, { st, sync, reload } = team, [f, setF] = useState<any>(null), [err, setErr] = useState(""), [busy, setBusy] = useState(false), [leave, setLeave] = useState(false);
  if (!T) return null;
  const pick = async () => { const r = await T.pick(); if (r && r.ok) { setErr(""); setF({ folder: r.folder, exists: r.exists, name: me(), pass: "", pass2: "", kinds: KINDS.map(([k]) => k) }); } else if (r && r.message) setErr(r.message); };
  const go = async () => { if (!f.exists && f.pass !== f.pass2) return setErr("The two passphrases aren't the same."); setBusy(true); setErr(""); const r = await T.start({ folder: f.folder, pass: f.pass, name: f.name, kinds: f.kinds }); setBusy(false); if (!r || !r.ok) return setErr((r && r.message) || "The team folder couldn't be used."); setF(null); await reload(); };
  const flip = (l: string[], k: string) => l.includes(k) ? l.filter((x) => x !== k) : [...l, k];
  const Kinds = ({ on, set }: any) => <div className="flex flex-wrap gap-x-4 gap-y-1">{KINDS.map(([k, n]) => <label key={k} className="flex items-center gap-1.5"><input type="checkbox" aria-label={`Share: ${n}`} checked={on.includes(k)} onChange={() => set(flip(on, k))} /><span>{n}</span></label>)}</div>;
  return <div className="space-y-2 pt-2 border-t border-slate-700" id="ncfTeam" data-team={st.on ? "on" : "off"}>
    <h4 className="font-bold text-slate-300 flex items-center gap-2"><Users className="w-4 h-4" />Team folder</h4>
    {!st.on && !f && <><p className="text-slate-500">Share sessions, snippets, scripts, devices and the IP plan with your team through a folder everyone can reach, such as a file share or a cloud drive. It is encrypted with a passphrase only your team knows. Passwords in your vault, key files and logon actions are never shared.</p>
      <button type="button" className={btnSm} data-teampick onClick={pick}><FolderOpen className="w-3 h-3 inline mr-1" />Choose the team folder…</button></>}
    {!st.on && f && <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); go(); }}>
      <p className="text-slate-400 break-all">{f.exists ? "Join the team in" : "Make a new team in"} <b className="text-slate-200">{f.folder}</b></p>
      <input aria-label="Your name in the team" className={inp} value={f.name} maxLength={60} placeholder="Your name in the team" onChange={(e) => setF({ ...f, name: e.target.value })} />
      <input aria-label="Team passphrase" type="password" autoFocus className={inp} value={f.pass} placeholder={f.exists ? "The team's passphrase" : "A passphrase of at least 12 characters"} onChange={(e) => setF({ ...f, pass: e.target.value })} />
      {!f.exists && <><input aria-label="Team passphrase again" type="password" className={inp} value={f.pass2} placeholder="The same passphrase again" onChange={(e) => setF({ ...f, pass2: e.target.value })} />
        <p className="text-slate-500">Give it to your team yourself, not through the folder. It can't be recovered, and everyone who has it can change what is shared.</p></>}
      <Kinds on={f.kinds} set={(kinds) => setF({ ...f, kinds })} />
      <p className="text-slate-500">What you already have of these is shared too. A session can be kept out in its own settings.</p>
      <div className="flex gap-2"><button type="submit" data-teamgo disabled={busy || !f.pass || !f.kinds.length} className={btnSm}>{busy ? "Opening…" : f.exists ? "Join the team" : "Make the team"}</button><button type="button" className={btnSm} onClick={() => { setF(null); setErr(""); }}>Cancel</button></div></form>}
    {st.on && <><p className="text-slate-400 break-all">{st.folder} · you are {st.name}{st.last ? ` · in step ${ago(st.last)}` : ""}</p>
      {st.members.length > 0 ? <p className="text-slate-400" data-teammembers>Also in the team: {st.members.map((m) => `${m.name || "Someone"} (${ago(m.at)})`).join(", ")}</p> : <p className="text-slate-500">Nobody else has joined yet.</p>}
      <Kinds on={st.kinds} set={async (kinds) => { await T.set({ kinds }); reload(); }} />
      {st.held > 0 && <div role="alert" className="rounded p-2 border border-amber-500 space-y-2" data-teamheld><p className="text-amber-300">{st.held} shared records are no longer on this computer. Sharing is paused until you choose what to do.</p>
        <div className="flex gap-2"><button type="button" data-teamback className={btnSm} onClick={() => sync({ back: true })}>Bring them back here</button><button type="button" data-teamgone className={btnSm} onClick={() => sync({ allowGone: true })}>Delete them for the whole team</button></div></div>}
      {st.skipped > 0 && <p className="text-amber-300">{st.skipped} team file{st.skipped === 1 ? "" : "s"} couldn't be opened. The drive may still be downloading {st.skipped === 1 ? "it" : "them"}.</p>}
      {st.err && <p role="alert" className="text-red-400">{st.err}</p>}
      {st.sealed === false && <p className="text-amber-300">This computer has no keychain, so the team's key is kept in a file only you can read.</p>}
      <div className="flex gap-2"><button type="button" data-teamsync className={btnSm} onClick={() => sync()}><RefreshCw className="w-3 h-3 inline mr-1" />Sync now</button>
        {!leave ? <button type="button" data-teamleave className={btnSm} onClick={() => setLeave(true)}><LogOut className="w-3 h-3 inline mr-1" />Leave the team</button>
          : <><button type="button" data-teamleave2 className={btnSm} onClick={async () => { await T.leave(); setLeave(false); reload(); }}>Leave: what you have stays here</button><button type="button" className={btnSm} onClick={() => setLeave(false)}>Stay</button></>}</div>
      <p className="text-slate-500">Leaving doesn't take back what others already have. To shut someone out, make a new team in another folder with a new passphrase.</p></>}
    {err && <p role="alert" className="text-red-400">{err}</p>}
  </div>;
}
