// Settings › Office server (24 Dec 2026): connect NetConfig to the company's always-on server (office/, electron/office.js), send it
// devices, and let its config versions come into Config backups by themselves.
import { useEffect, useState } from "react";
import { ExternalLink, RefreshCw, Server } from "lucide-react";
import { desktop } from "../../lib/desktop";
import { allRecords } from "../../lib/store";
import { put } from "../../suite/data";
import { COL, inp } from "../shared";
import { btnSm } from "../theme";

const when = (t?: string) => t ? new Date(t).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }) : "never";
export function OfficeSettings() {
  const D = desktop() as any, O = D && D.office, [c, setC] = useState<any>(null), [url, setUrl] = useState(""), [cert, setCert] = useState(""), [msg, setMsg] = useState(""), [busy, setBusy] = useState(false), [cust, setCust] = useState<any[]>([]), [devs, setDevs] = useState<any[]>([]), [jobs, setJobs] = useState<any[]>([]), [job, setJob] = useState(""), [sent, setSent] = useState<any[]>([]), [leave, setLeave] = useState(false);
  const run = async (f: () => Promise<any>) => { setBusy(true); setMsg(""); const r = await f().catch((e: any) => ({ ok: false, message: String(e) })); setBusy(false); if (r && !r.ok && r.message) setMsg(r.message); return r; };
  const more = async (v: any) => { setC(v); if (!v || !v.on) return; const l = await O.customers(); if (l.ok) setCust(l.list); else setMsg(l.message); if (v.customer) { const d = await O.devices(); if (d.ok) setDevs(d.list); } if (D.scheduler) { const j = await D.scheduler.list("config-backup"); setJobs(Array.isArray(j) ? j : (j && (j.jobs || j.list)) || []); } };
  useEffect(() => { if (O) O.get().then(more).catch(() => {}); }, []);
  // While the browser waits for a yes, look every two seconds.
  useEffect(() => { if (!c || c.on || !c.linking || c.linking.err) return; const t = setInterval(() => O.get().then((v: any) => { if (v.on || !v.linking || v.linking.err) more(v); }).catch(() => {}), 2000); return () => clearInterval(t); }, [c]);
  if (!O || !c) return null;
  const connect = async (trust = "") => { const r = await run(() => O.connect({ url, trust })); if (r.cert) return setCert(r.cert); setCert(""); if (r.ok) setC(r); };
  const missing = devs.filter((d) => !d.here), admin = c.role === "admin";
  const addMissing = () => run(async () => { for (const d of missing) if (!allRecords()[`${COL.devices}/${d.id}`]) await put(COL.devices, d.id, { name: d.name, hotel: 0, role: "Other", vendor: d.vendor, model: "", ip: d.host, mac: "", location: "", updatedAt: new Date().toISOString() }, `NetConfig device ${d.name} (from the office server)`); await new Promise((r) => setTimeout(r, 800)); const p = await O.pull(true); await more(await O.get()); return p; });
  return <div className="space-y-2" id="ncfSetOffice" data-office={c.on ? "on" : "off"}>
    <h4 className="font-bold text-slate-300 flex items-center gap-2"><Server className="w-4 h-4" />Office server</h4>
    {!c.on && !c.linking && !cert && <><p className="text-slate-500">A small server in your office that backs up configs day and night, also when this Mac is off. It keeps customers apart, gives each person their own rights, and reads other sites through a collector. Download NetConfig-Office from the NetConfig release page; its README tells how to install it.</p>
      <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); connect(); }}><input aria-label="Office server address" className={inp} value={url} placeholder="https://netconfig.company.local:8443" onChange={(e) => setUrl(e.target.value)} /><button type="submit" id="ncfOffGo" disabled={busy || !url.trim()} className={btnSm}>{busy ? "Asking…" : "Connect"}</button></form></>}
    {cert && !c.on && <div className="rounded p-2 border border-amber-500 space-y-2" data-officecert><p className="text-amber-300">This server made its own certificate. Compare this fingerprint with the one the server printed when it started:</p><p className="font-mono text-[11px] break-all text-slate-200">{cert}</p>
      <div className="flex gap-2"><button type="button" id="ncfOffTrust" disabled={busy} className={btnSm} onClick={() => connect(cert)}>It is the same, trust it</button><button type="button" className={btnSm} onClick={() => setCert("")}>Cancel</button></div></div>}
    {!c.on && c.linking && <div className="space-y-2" data-officelink>{c.linking.err ? <p role="alert" className="text-red-400">{c.linking.err}</p> : <p className="text-slate-300">Your browser opens the server's page. Sign in there, check that it shows this code, and say yes:</p>}
      {!c.linking.err && <p className="text-xl font-bold tracking-widest text-slate-50">{c.linking.code}</p>}<button type="button" className={btnSm} onClick={() => run(async () => { const v = await O.stop(); setC(v); return v; })}>{c.linking.err ? "Start again" : "Cancel"}</button></div>}
    {c.on && <><p className="text-slate-400 break-all">{c.url} · you are {c.name || c.email}{c.customer ? ` · ${c.role} for ${c.customerName}` : ""}</p>
      <label className="block text-slate-400">Customer<select aria-label="Customer" className={inp} disabled={busy} value={c.customer} onChange={(e) => { const id = e.target.value; if (id) { setSent([]); run(async () => { const v = await O.choose(id); if (v.ok) await more(v); return v; }); } }}><option value="">Choose…</option>{cust.map((x) => <option key={x.id} value={x.id}>{x.name} ({x.role}, {x.devices} device{x.devices === 1 ? "" : "s"})</option>)}</select></label>
      {!cust.length && <p className="text-slate-500">You have no rights for a customer there yet. Add one on the server's page, or ask its owner.</p>}
      {c.customer && <>{c.role === "viewer" ? <p className="text-slate-500">A viewer sees configs on the server's page only. As an operator, new versions also come into Config backups here.</p> : <p className="text-slate-400">New configs come into Config backups by themselves, every 5 minutes. Last: {when(c.last)}.</p>}
        {c.err && <p role="alert" className="text-red-400">{c.err}</p>}
        {devs.some((d) => d.lastError) && <p className="text-amber-300">Not read: {devs.filter((d) => d.lastError).map((d) => `${d.name} (${d.lastError})`).join(", ")}</p>}
        <div className="flex flex-wrap gap-2">{c.role !== "viewer" && <><button type="button" id="ncfOffPull" disabled={busy} className={btnSm} onClick={async () => { const r = await run(() => O.pull()); if (r.ok) setMsg(r.n ? `${r.n} new version${r.n === 1 ? "" : "s"} came in.` : "Nothing new."); more(await O.get()); }}><RefreshCw className="w-3 h-3 inline mr-1" />Get new configs</button>
          <button type="button" id="ncfOffRun" disabled={busy} className={btnSm} onClick={async () => { const r = await run(() => O.run()); if (r.ok) setMsg("The server is backing up now."); }}>Back up now</button></>}
          <button type="button" className={btnSm} onClick={() => O.open()}><ExternalLink className="w-3 h-3 inline mr-1" />Open its page</button></div>
        {missing.length > 0 && c.role !== "viewer" && <div className="flex items-center gap-2"><span>{missing.length} device{missing.length === 1 ? " on the server isn't" : "s on the server aren't"} in NetConfig yet.</span><button type="button" id="ncfOffAdd" disabled={busy} className={btnSm} onClick={addMissing}>Add {missing.length === 1 ? "it" : "them"}</button></div>}
        {admin && jobs.length > 0 && <div className="space-y-1.5 pt-2 border-t border-slate-700"><p className="font-semibold text-slate-300">Let the server do a scheduled backup of this Mac</p><div className="flex gap-2"><select aria-label="Scheduled backup" className={inp} value={job} onChange={(e) => { setJob(e.target.value); setSent([]); }}><option value="">Choose a schedule…</option>{jobs.map((j) => <option key={j.id} value={j.id}>{j.name}</option>)}</select>
          <button type="button" id="ncfOffSend" disabled={busy || !job} className={btnSm} onClick={async () => { const r = await run(() => O.send(job)); if (r.ok) { setSent(r.sent); more(await O.get()); } }}>Send its devices</button></div>
          <p className="text-slate-500">This sends each device's address, user and password to {c.customerName} on the server, where they are kept encrypted.</p>
          {sent.length > 0 && <div data-officesent><p className="text-slate-300">{sent.filter((x) => x.ok).length} of {sent.length} sent. Turn the schedule on this Mac off when the server's first backup went well.</p>{sent.filter((x) => !x.ok).map((x) => <p key={x.name} className="text-amber-300">{x.name}: {x.message}</p>)}</div>}</div>}</>}
      <div className="flex gap-2">{!leave ? <button type="button" className={btnSm} onClick={() => setLeave(true)}>Disconnect…</button> : <><button type="button" id="ncfOffLeave" className={btnSm} onClick={async () => { const r = await run(() => O.off()); setLeave(false); setC(r); setMsg(r.message || "Disconnected. Configs already here stay."); }}>Yes, disconnect</button><button type="button" className={btnSm} onClick={() => setLeave(false)}>Keep it</button></>}</div></>}
    {msg && <p role="status" id="ncfOffMsg" className="text-slate-300">{msg}</p>}</div>;
}
