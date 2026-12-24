// The NetConfig licence on screen (lib/license.ts): the window that asks for the licensee when NetConfig is first
// opened and starts the 39-day free trial, the same window when the trial has ended (then only a Talio Enterprise
// licence key opens NetConfig), the trial chip in the top bar, and Settings › General › Licence. A licence is a NetConfig key
// (NCL1.…) or a Talio Enterprise licence file (.lic) from the Talio Enterprise licence generator; the file can be
// chosen or pasted, and its customer fills in the licensee.
import { useEffect, useRef, useState } from "react";
import { BadgeCheck, KeyRound, Clock, FileKey } from "lucide-react";
import { licenseState, startTrial, activate, removeKey, checkNow, onLicense, isTalioFile, TRIAL_DAYS, ISSUER, type LicenseState, type LicenseInfo } from "../../lib/license";
import { desktop } from "../../lib/desktop";
import { P, btn, pri, inpText } from "../theme";

const fmt = (t: number) => new Date(t).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });

export function useLicense(): LicenseState | null {
  const [st, setSt] = useState<LicenseState | null>(null);
  useEffect(() => { let on = true; const f = () => licenseState().then(s => { if (on) setSt(s); }); f(); const off = onLicense(f);
    const t = setInterval(f, 3600000); return () => { on = false; off(); clearInterval(t); }; }, []);
  return st;
}

// Asks for the licensee and a key. "new": the trial can start. "ended": only a key goes on. "ask": opened from the chip.
function LicenseForm({ mode, st, onDone }: { mode: "new" | "ended" | "ask"; st: LicenseState | null; onDone?: () => void }) {
  const [name, setName] = useState((st && "licensee" in st && st.licensee) || ""), [key, setKey] = useState(""), [err, setErr] = useState(""), [busy, setBusy] = useState(false), [fname, setFname] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  // A Talio licence file: its customer is the licensee (checked again when it is activated).
  const takeText = (t: string, fileName = "") => { setKey(t); setFname(fileName); setErr("");
    if (isTalioFile(t)) { try { const f = JSON.parse(t), b = f.payload.replace(/-/g, "+").replace(/_/g, "/"); const lic = JSON.parse(decodeURIComponent(escape(atob(b + "===".slice((b.length + 3) % 4))))); if (lic.customer) setName(lic.customer); } catch (e) {} } };
  const pick = (e) => { const f = e.target.files && e.target.files[0]; if (!f) return; f.text().then(t => takeText(t, f.name)); e.target.value = ""; };
  const go = async () => { setErr(""); if (!name.trim()) return setErr("Type the licensee: your name or your company's."); if (!key.trim()) return setErr("Choose the Talio licence file, or paste the licence key from Talio Enterprise.");
    setBusy(true); try { await activate(name, key); onDone && onDone(); } catch (e: any) { setErr(e.message || String(e)); } setBusy(false); };
  const trial = async () => { setErr(""); if (!name.trim()) return setErr("Type the licensee: your name or your company's."); await startTrial(name); onDone && onDone(); };
  return <div className="space-y-3">
    <label className="block space-y-1"><span className="text-slate-400 text-xs">Licensee (person or company)</span>
      <input id="ncLicName" className={`${inpText} w-full`} value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Acme Hotels Co., Ltd." autoComplete="organization" /></label>
    <div className="space-y-1"><div className="flex items-end justify-between gap-2"><label htmlFor="ncLicKey" className="text-slate-400 text-xs">{ISSUER} licence file or key{mode === "new" ? " (if you have one)" : ""}</label>
      <input ref={fileRef} type="file" accept=".lic,.json,.txt" id="ncLicFileIn" className="hidden" onChange={pick} />
      <button type="button" id="ncLicFile" onClick={() => fileRef.current && fileRef.current.click()} className={`${btn} !h-7`}><FileKey className="w-3.5 h-3.5" />Choose licence file (.lic)</button></div>
      {fname && <p id="ncLicFileName" className="text-xs text-emerald-300">{fname}</p>}
      <textarea id="ncLicKey" className={`${inpText} w-full mono h-20 text-[11px]`} value={key} onChange={(e) => takeText(e.target.value)} placeholder="Choose the .lic file, or paste it or a key (NCL1.…)" spellCheck={false} /></div>
    {err && <p id="ncLicErr" role="alert" className="text-xs text-red-400">{err}</p>}
    <div className="flex flex-wrap gap-2 pt-1">
      <button type="button" id="ncLicActivate" disabled={busy} onClick={go} className={mode === "new" ? btn : pri}><KeyRound className="w-3.5 h-3.5" />Activate licence</button>
      {mode === "new" && <button type="button" id="ncLicTrial" onClick={trial} className={pri}><Clock className="w-3.5 h-3.5" />Start {TRIAL_DAYS}-day free trial</button>}
      {mode === "ended" && desktop() && desktop().close && <button type="button" id="ncLicExit" onClick={() => desktop().close()} className={btn}>Exit</button>}
    </div></div>;
}

const Shell = ({ id, children }) => <div className="shell fixed inset-0 z-[95] grid place-items-center bg-black/70 p-4" role="dialog" aria-modal="true" aria-labelledby={id + "T"} id={id}>
  {/* The licence window sits outside #netConfig on the first start, so it brings the boxes' and buttons' look. */}
  <style>{`#${id} input,#${id} textarea{background:${P.inp};border:1px solid ${P.line};color:${P.text};border-radius:6px;padding:8px 10px;outline:none}#${id} input:focus,#${id} textarea:focus{border-color:${P.accent}}
    #${id} .nc2-btn{border:1px solid #33383f;background:#22262b;color:#E6E8EB}#${id} .nc2-btn:hover{background:#2a2f35}#${id} .nc2-pri{background:${P.accent};border-color:${P.accent};color:#08140d}#${id} .nc2-pri:hover{background:#3cc47c}`}</style>
  <div className="w-full max-w-lg rounded-2xl p-7 text-slate-100 shadow-2xl" style={{ background: P.panel, border: `1px solid ${P.line}`, fontFamily: "Inter, system-ui, sans-serif" }}>{children}</div></div>;

// Over the whole app: on the first start (asks for the licensee, starts the trial) and once the trial has ended.
export function LicenseGate({ st }: { st: LicenseState | null }) {
  if (!st || (st.kind !== "new" && st.kind !== "ended")) return null;
  const ended = st.kind === "ended";
  return <Shell id="ncLicGate">
    <div className="flex items-center gap-3 mb-4"><span className="w-10 h-10 rounded-xl grid place-items-center text-xl font-bold" style={{ background: P.accent, color: "#08140d" }} aria-hidden="true">N</span>
      <div><h2 id="ncLicGateT" className="text-xl font-semibold m-0">{ended ? "Your free trial has ended" : "Welcome to NetConfig"}</h2><p className="text-xs text-slate-400 m-0">Part of {ISSUER} Suite</p></div></div>
    <p className="text-sm text-slate-300 mb-4">{ended
      ? <>The {TRIAL_DAYS}-day trial ended on {fmt((st as any).ended)}. To keep using NetConfig, choose your {ISSUER} licence file (or type the licensee and a NetConfig key). Your sessions, devices and backups are all still here.</>
      : <>NetConfig is free for {TRIAL_DAYS} days. Tell us who it is licensed to, then start the trial, or activate the {ISSUER} licence file or key you got.</>}</p>
    {ended && (st as any).reason && <p className="text-xs text-amber-300 mb-3">{(st as any).reason}</p>}
    <LicenseForm mode={ended ? "ended" : "new"} st={st} />
  </Shell>;
}

// A Talio licence near its end: "expiring" (30 days or fewer) or "grace" (ended, 7 days before NetConfig locks).
const talioNote = (i: LicenseInfo) => i.source !== "talio" || !i.expires || i.daysLeft == null ? "" : i.status === "grace"
  ? `Licence ended on ${i.expires}. NetConfig locks in ${7 + i.daysLeft} ${7 + i.daysLeft === 1 ? "day" : "days"}`
  : i.status === "expiring" ? `Licence ends in ${i.daysLeft} ${i.daysLeft === 1 ? "day" : "days"}` : "";

// The top bar: days left in the trial, or a Talio licence near its end; opens the licence window.
export function LicenseChip({ st }: { st: LicenseState | null }) {
  const [open, setOpen] = useState(false);
  if (st && st.kind === "licensed" && talioNote(st.info)) { const n = talioNote(st.info);
    return <><button type="button" id="ncLicRenew" onClick={() => setOpen(true)} title={`${n}. Ask ${ISSUER} for the renewed licence file.`} className="nc2-btn inline-flex items-center gap-1.5 h-9 px-3 rounded-lg text-[13px]" style={{ color: st.info.status === "grace" ? "#F87171" : "#FBBF24" }}>
      <Clock className="w-3.5 h-3.5" />{st.info.status === "grace" ? "Licence ended" : `Licence: ${st.info.daysLeft} ${st.info.daysLeft === 1 ? "day" : "days"} left`}</button>
      {open && <Shell id="ncLicAsk"><div className="flex items-start justify-between mb-3"><h2 id="ncLicAskT" className="text-xl font-semibold m-0">Renew the licence</h2>
        <button type="button" aria-label="Close" onClick={() => setOpen(false)} className="text-slate-400 hover:text-white text-lg leading-none">×</button></div>
        <p className="text-sm text-slate-300 mb-4">{n}. Choose the renewed licence file from {ISSUER}.</p>
        <LicenseForm mode="ask" st={{ kind: "trial", daysLeft: 0, ends: 0, licensee: st.info.licensee }} onDone={() => setOpen(false)} /></Shell>}</>; }
  if (!st || st.kind !== "trial") return null;
  return <><button type="button" id="ncLicChip" onClick={() => setOpen(true)} title={`Free trial ends ${fmt(st.ends)}`} className="nc2-btn inline-flex items-center gap-1.5 h-9 px-3 rounded-lg text-[13px]" style={{ color: st.daysLeft <= 7 ? "#FBBF24" : P.text }}>
    <Clock className="w-3.5 h-3.5" />Trial: {st.daysLeft} {st.daysLeft === 1 ? "day" : "days"} left</button>
    {open && <Shell id="ncLicAsk"><div className="flex items-start justify-between mb-3"><h2 id="ncLicAskT" className="text-xl font-semibold m-0">Activate NetConfig</h2>
      <button type="button" aria-label="Close" onClick={() => setOpen(false)} className="text-slate-400 hover:text-white text-lg leading-none">×</button></div>
      <p className="text-sm text-slate-300 mb-4">{st.daysLeft} {st.daysLeft === 1 ? "day" : "days"} of the free trial left (until {fmt(st.ends)}). Choose the licence file from {ISSUER}, or type the licensee and paste the key.</p>
      <LicenseForm mode="ask" st={st} onDone={() => setOpen(false)} /></Shell>}</>;
}

// Settings › General › Licence: who it is licensed to, the edition and seats, or the trial days left; take the key off.
export function LicenseSettings() {
  const st = useLicense(), [sure, setSure] = useState(false), [said, setSaid] = useState(""), [asking, setAsking] = useState(false);
  if (!st) return null;
  return <div className="rounded p-3 border border-slate-700 space-y-2" id="ncLicSettings"><h4 className="font-semibold text-slate-200">Licence</h4>
    {st.kind === "licensed" ? <>
      <p className="flex items-center gap-1.5 text-emerald-300"><BadgeCheck className="w-4 h-4" />Licensed to <b id="ncLicTo">{st.info.licensee}</b></p>
      <p className="text-slate-400" id="ncLicDetail">{st.info.source === "talio" ? `${ISSUER} Suite · ${st.info.edition} plan (${st.info.kind}) · licence ${st.info.id}` : `${st.info.edition || "Enterprise"} licence from ${st.info.issuer || ISSUER}`}{st.info.seats ? ` · ${st.info.seats} ${st.info.seats === 1 ? "seat" : "seats"}` : ""}{st.info.email ? ` · ${st.info.email}` : ""}{st.info.expires ? ` · until ${st.info.expires}` : " · no end date"}</p>
      {talioNote(st.info) && <p className="text-amber-300 text-xs" id="ncLicWarn">{talioNote(st.info)}. Choose the renewed licence file from {ISSUER} below.</p>}
      {talioNote(st.info) && <LicenseForm mode="ask" st={{ kind: "trial", daysLeft: 0, ends: 0, licensee: st.info.licensee }} />}
      {st.info.portal && <p className="text-slate-500 text-xs flex flex-wrap items-center gap-2" id="ncLicPortal"><span>From the Talio Licensing Portal. {st.portal ? `Checked ${fmt(st.portal.at)}, ${new Date(st.portal.at).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })}` : "Not checked online yet"}; checked by itself every 6 hours.</span>
        <button type="button" id="ncLicCheck" disabled={asking} className={`${btn} !h-7`} onClick={async () => { setAsking(true); setSaid(await checkNow()); setAsking(false); }}>{asking ? "Checking…" : "Check now"}</button>{said && <span id="ncLicSaid" className="text-slate-300">{said}</span>}</p>}
      {st.until && <p className="text-slate-500 text-xs" id="ncLicOnline">Activated online on this computer. Checked again by itself; works offline until {fmt(st.until)}.</p>}
      {!sure ? <button type="button" id="ncLicRemove" className={btn} onClick={() => setSure(true)}>{st.info.source === "talio" ? "Remove the licence from this computer" : "Remove the key from this computer (frees its seat)"}</button>
        : <p className="text-amber-300">NetConfig will ask for a key again. <button type="button" id="ncLicRemoveYes" className={btn} onClick={() => { removeKey(); setSure(false); }}>Remove</button> <button type="button" className={btn} onClick={() => setSure(false)}>Keep</button></p>}
    </> : st.kind === "trial" ? <><p className="text-slate-300">Free trial{st.licensee ? ` for ${st.licensee}` : ""}: {st.daysLeft} {st.daysLeft === 1 ? "day" : "days"} left, until {fmt(st.ends)}.</p><LicenseForm mode="ask" st={st} /></>
      : <p className="text-slate-400">No licence.</p>}
  </div>;
}

// About: one line, "Licensed to …" or the trial days left.
export function licenseLine(st: LicenseState | null) {
  if (!st) return "";
  if (st.kind === "licensed") return `Licensed to ${st.info.licensee} · ${st.info.source === "talio" ? `${ISSUER} Suite, ${st.info.edition} plan, licence ${st.info.id}` : `${st.info.edition || "Enterprise"} licence from ${st.info.issuer || ISSUER}`}`;
  if (st.kind === "trial") return `Free trial: ${st.daysLeft} ${st.daysLeft === 1 ? "day" : "days"} left`;
  return "Not licensed";
}
