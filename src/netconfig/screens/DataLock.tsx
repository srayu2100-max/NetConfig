// "Encrypt saved data" (electron/datalock.js): the switch in Settings › Your data, and the page shown instead of
// NetConfig when the Mac's keychain doesn't open the data and the recovery code is needed.
import { useEffect, useState } from "react";
import { Copy, LockKeyhole, LockOpen } from "lucide-react";
import { desktop } from "../../lib/desktop";
import { btn, pri, inpText } from "../theme";

const call = (what: string, v?: string) => desktop().store.lock(what, v).catch((e) => ({ ok: false, message: (e && e.message) || "That didn't work." }));

export function EncryptData() {
  const d = desktop(), has = !!(d && d.store && d.store.lock), [st, setSt] = useState<any>(null), [code, setCode] = useState(""), [last, setLast] = useState(""), [note, setNote] = useState(""), [busy, setBusy] = useState(false), [sure, setSure] = useState(false);
  const load = () => call("status").then(setSt); useEffect(() => { if (has) load(); }, []);
  if (!has || !st || !st.ok) return null;
  const left = (n) => (n ? ` ${n} older ${n === 1 ? "copy" : "copies"} couldn't be changed; see the copies folder.` : "");
  const begin = async () => { setNote(""); const r = await call("begin"); if (r.ok) { setCode(r.code); setLast(""); } else setNote(r.message); };
  const run = async (what, v?, done = "") => { setBusy(true); const r = await call(what, v); setBusy(false); setNote(r.ok ? done + left(r.left) : r.message || "That didn't work."); if (r.ok) { setCode(""); setLast(""); setSure(false); load(); } };
  return <div className="space-y-2 pt-3 border-t border-slate-700" id="ncfLock"><b className="text-slate-200">Encrypt saved data</b>
    {!code && <p className="text-slate-400" id="ncfLockState">{st.on ? "On. Configs, sessions, the daily copies and new backup files are encrypted. The key is in this Mac's keychain." : "Off. Saved configs can hold passwords, and other programs on this computer can read them. The Vault is always encrypted."}</p>}
    {!st.on && !code && <><p className="text-slate-500">After an update, macOS may ask for your Mac's password. Choose Always Allow.</p>
      <button type="button" className={btn} id="ncfLockOn" disabled={!st.can} title={st.can ? "" : "This computer has no keychain"} onClick={begin}><LockKeyhole className="w-4 h-4" />Encrypt saved data</button></>}
    {code && <><p className="text-slate-300">Write down this recovery code and keep it away from this Mac. Without the code and the keychain, nobody can open your data.</p>
      <div className="flex flex-wrap items-center gap-2"><code id="ncfLockCode" data-notx className="px-3 py-2 rounded bg-black/40 text-emerald-300 text-sm select-all">{code}</code><button type="button" className={btn} onClick={() => navigator.clipboard.writeText(code)}><Copy className="w-4 h-4" />Copy</button></div>
      <label className="block"><span className="text-slate-400">Type the last five characters of the code</span><br /><input id="ncfLockLast" className={inpText + " mt-1 w-32"} autoComplete="off" value={last} onChange={(e) => setLast(e.target.value)} /></label>
      <div className="flex gap-2"><button type="button" className={pri} id="ncfLockGo" disabled={busy || last.trim().length < 5} title={last.trim().length < 5 ? "Type the last five characters first" : ""} onClick={() => run("on", last, "Your saved data is encrypted.")}>Turn on</button><button type="button" className={btn} onClick={() => setCode("")}>Cancel</button></div></>}
    {st.on && (sure ? <div className="flex flex-wrap items-center gap-2"><span className="text-slate-300">Save everything unencrypted again?</span><button type="button" className={btn} id="ncfLockOffYes" disabled={busy} onClick={() => run("off", "", "Encryption is off.")}>Turn off</button><button type="button" className={btn} onClick={() => setSure(false)}>Cancel</button></div>
      : <button type="button" className={btn} id="ncfLockOff" onClick={() => setSure(true)}><LockOpen className="w-4 h-4" />Turn off</button>)}
    {note && <p className="text-emerald-300" id="ncfLockNote">{note}</p>}</div>;
}

// Shown instead of NetConfig: the data is there but locked, so it never opens as if it were empty.
export function Unlock() {
  const [code, setCode] = useState(""), [note, setNote] = useState(""), [busy, setBusy] = useState(false);
  const go = async (e) => { e.preventDefault(); setBusy(true); const r = await call("unlock", code); if (r.ok) return location.reload(); setBusy(false); setNote(r.message || "That didn't work."); };
  return <div className="min-h-screen grid place-items-center bg-slate-950 text-slate-200 p-6" id="ncfUnlock"><form onSubmit={go} className="max-w-md w-full rounded-2xl border border-slate-700 bg-slate-900 p-6 space-y-3 text-sm">
    <h1 className="text-xl font-semibold m-0 flex items-center gap-2"><LockKeyhole className="w-5 h-5 text-emerald-400" />Your data is locked</h1>
    <p className="text-slate-300 m-0">This Mac's keychain didn't give NetConfig the key. Nothing is lost.</p>
    <button type="button" id="ncfUnlockRetry" className="h-9 px-4 rounded border-0 bg-emerald-600 hover:bg-emerald-500 text-white font-medium" onClick={() => location.reload()}>Try the keychain again</button>
    <p className="text-slate-400 m-0">If macOS asks, type your Mac's password and choose Always Allow. Or type the recovery code:</p>
    <input id="ncfUnlockCode" aria-label="Recovery code" autoComplete="off" spellCheck={false} className="box-border w-full h-9 px-3 rounded bg-black/40 border border-solid border-slate-600 text-slate-100 font-mono" placeholder="XXXXX-XXXXX-XXXXX-XXXXX-XXXXX" value={code} onChange={(e) => setCode(e.target.value)} />
    <button type="submit" id="ncfUnlockGo" disabled={busy || !code.trim()} title={code.trim() ? "" : "Type the recovery code first"} className="h-9 px-4 rounded border border-solid border-slate-600 bg-slate-800 text-slate-200 disabled:opacity-60">Open with the code</button>
    {note && <p role="alert" className="text-amber-300 m-0" id="ncfUnlockNote">{note}</p>}</form></div>;
}
