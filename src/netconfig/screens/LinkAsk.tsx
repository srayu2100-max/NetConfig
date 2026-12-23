// A ssh://, telnet:// or sftp:// link from another app (electron/links.js): the address is shown, and nothing connects
// until Connect is pressed. A saved session for the same address is used when there is one, with its own sign-in.
import { useEffect, useState } from "react"; import { Link2, X } from "lucide-react";
import { P, PORT, inp } from "../shared"; import { newId } from "../../suite/data"; import { desktop } from "../../lib/desktop";

export function LinkAsk({ sessions, open }: { sessions: any[]; open: (s: any, saved: boolean) => void }) {
  const [l, setL] = useState<any>(null), [use, setUse] = useState("");
  useEffect(() => { const K = desktop() && desktop().links; if (!K) return; const take = () => K.take().then((v) => { if (v && (v.proto || v.error)) { setL(v); setUse(""); } }); take(); return K.on(take); }, []);
  if (!l) return null;
  const same = l.error ? [] : sessions.filter((s) => (s.proto || "ssh") === l.proto && String(s.host || "").toLowerCase() === l.host.toLowerCase() && String(s.port || PORT[l.proto]) === l.port && (!l.user || !s.user || s.user === l.user));
  const pick = use || (same[0] ? same[0].id : "new"), close = () => setL(null);
  const go = () => { const s = same.find((x) => x.id === pick); close(); if (s) open(s, true); else open({ id: `q-${newId()}`, name: l.host, proto: l.proto, user: l.user, host: l.host, port: l.port }, false); };
  return <div className="absolute inset-0 z-[80] grid place-items-center p-4" style={{ background: "rgba(0,0,0,.7)" }} role="dialog" aria-modal="true" aria-label="Open a link" id="ncfLink" onKeyDown={(e) => { if (e.key === "Escape") close(); }}>
    <div className="w-full max-w-md rounded-xl border border-slate-700 shadow-2xl p-5 space-y-3 text-xs text-slate-300" style={{ background: P.panel }}>
      <div className="flex items-center gap-2"><Link2 className="w-4 h-4 text-sky-400" /><h3 className="font-semibold text-sm text-white flex-1">{l.error ? "This link can't be opened" : "Connect to this address?"}</h3><button type="button" aria-label="Close" onClick={close} className="text-slate-400 hover:text-white"><X className="w-4 h-4" /></button></div>
      {l.error ? <p>{`${l.error[0].toUpperCase()}${l.error.slice(1)}.`} <span className="mono break-all text-slate-400" data-notx>{l.link}</span></p> : <>
        <p>A link in another app asks NetConfig to connect here. Connect only if you know the address.</p>
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 mono" data-linkto data-notx><dt className="text-slate-500">Type</dt><dd>{l.proto.toUpperCase()}</dd><dt className="text-slate-500">Host</dt><dd className="break-all text-white">{l.host}</dd><dt className="text-slate-500">Port</dt><dd>{l.port}</dd>{l.user && <><dt className="text-slate-500">User</dt><dd className="break-all">{l.user}</dd></>}</dl>
        {same.length > 0 && <label className="block space-y-1"><span className="text-slate-400">Open with</span><select aria-label="Open with" className={inp} value={pick} onChange={(e) => setUse(e.target.value)}>{same.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}<option value="new">A new session, not saved</option></select></label>}</>}
      <div className="flex justify-end gap-2"><button type="button" autoFocus onClick={close} className="px-3 py-1.5 rounded bg-slate-700 text-white">{l.error ? "Close" : "Cancel"}</button>{!l.error && <button type="button" data-linkgo onClick={go} className="px-3 py-1.5 rounded bg-blue-600 text-white">Connect</button>}</div>
    </div></div>;
}
