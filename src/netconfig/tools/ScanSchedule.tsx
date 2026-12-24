// NetConfig › IP Scanner › Rescan on a schedule (roadmap Must 10, 21 Dec 2026). The page only makes the job; the
// desktop app's scheduler (electron/scheduler.js) runs it every so many minutes, even with the window closed when
// "Keep running in the background" is on, and ipwatch.js scans, compares with the last run and sends the alert
// (joined, left, MAC changed, duplicate IP) through the alert hub, to the channels set in Tools › Schedules and alerts.
import { useEffect, useState } from "react";
import { CalendarClock, Play, Trash2 } from "lucide-react";
import { desktop } from "../../lib/desktop";
import { P, inp, btn } from "../theme";

const EVERY = [[15, "15 minutes"], [30, "30 minutes"], [60, "hour"], [240, "4 hours"], [720, "12 hours"], [1440, "day"]];
const when = (iso) => { try { return new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }); } catch (e) { return ""; } };

export function ScanSchedule({ setNote, hotel, range = "", known = [] as string[] }) {
  const d = desktop(), sch = d && d.scheduler, watch = d && d.net && d.net.watch;
  const [jobs, setJobs] = useState([]), [ok, setOk] = useState(null), [open, setOpen] = useState(false);
  const [what, setWhat] = useState(range), [every, setEvery] = useState(60), [al, setAl] = useState({ joined: true, left: true, mac: true, unknown: true }), [runs, setRuns] = useState({});
  const load = async () => { if (!sch) return setOk(false); try { const r = await sch.list("ip-rescan"); setJobs((r && r.jobs) || []); setOk(!!(r && r.kinds || []).some(k => k.kind === "ip-rescan")); } catch (e) { setOk(false); } };
  useEffect(() => { load(); if (!sch || !sch.onEvent) return; return sch.onEvent(() => load()); }, []);
  useEffect(() => { setWhat(range); }, [range]);
  useEffect(() => { if (!watch) return; (async () => { const o = {}; for (const j of jobs) { try { o[j.id] = (await watch.history(j.id)) || []; } catch (e) {} } setRuns(o); })(); }, [jobs]);
  if (!sch) return null;
  const ranges = what.split(/[\s,;]+/).filter(Boolean), bad = ranges.filter(r => !/^\d{1,3}(\.\d{1,3}){3}\/\d{1,2}$/.test(r));
  const save = async () => { if (bad.length) return setNote(`Type each range as 10.10.0.0/24: ${bad.join(", ")} is not one.`);
    const name = `IP scan ${ranges.length ? ranges.join(", ") : "this computer's networks"}`;
    const r = await sch.save({ kind: "ip-rescan", name, everyMinutes: every, enabled: true, params: { hotel, ranges, alerts: al, known } });
    if (r && r.ok) { setNote(`${name} will run every ${EVERY.find(e => e[0] === every)[1]}. Alerts go to the channels in Tools › Schedules and alerts.`); setOpen(false); load(); } else setNote((r && r.message) || "The schedule couldn't be saved."); };
  const runNow = async (j) => { setNote(`${j.name}: scanning now…`); const r = await sch.runNow(j.id); setNote(`${j.name}: ${(r && r.summary) || (r && r.ok ? "done" : "it didn't run")}`); load(); };
  const toggle = async (j) => { await sch.save({ id: j.id, kind: j.kind, enabled: !j.enabled }); load(); };
  const del = async (j) => { await sch.remove(j.id); setNote(`${j.name} removed.`); load(); };
  return <div className="rounded border border-slate-700 p-3 space-y-2" style={{ background: P.bg }} id="ncfScanSched">
    <div className="flex flex-wrap items-center gap-2"><CalendarClock className="w-4 h-4 text-sky-300" /><b className="text-slate-200">Rescan on a schedule</b>
      <span className="text-slate-500">{jobs.length ? `${jobs.length} scheduled` : "and get an alert when a device joins, leaves or changes MAC address"}</span><span className="flex-1" />
      {ok !== false && <button type="button" id="ncfScanSchedNew" className={btn} onClick={() => setOpen(x => !x)}>{open ? "Cancel" : "New schedule"}</button>}</div>
    {ok === false && <p className="text-amber-300" id="ncfScanSchedNone">Scheduled rescans need the scheduler and alerts, which come with the next NetConfig update.</p>}
    {open && <div className="flex flex-wrap items-end gap-2">
      <label className="space-y-1"><span className="text-slate-400 block">Ranges (empty: this computer's networks)</span><input id="ncfScanSchedWhat" className={`${inp} w-72`} value={what} placeholder="10.10.0.0/24, 10.20.0.0/22" onChange={(e) => setWhat(e.target.value)} /></label>
      <label className="space-y-1"><span className="text-slate-400 block">Every</span><select id="ncfScanSchedEvery" className={`${inp} w-36`} value={every} onChange={(e) => setEvery(+e.target.value)}>{EVERY.map(([m, l]) => <option key={m} value={m}>{l}</option>)}</select></label>
      <span className="flex items-center gap-3 h-8 text-slate-300">Alert on {[["joined", "joined"], ["left", "left"], ["mac", "MAC changed"], ["unknown", "unknown device"]].map(([k, l]) => <label key={k} className="inline-flex items-center gap-1"><input type="checkbox" checked={al[k]} onChange={(e) => setAl({ ...al, [k]: e.target.checked })} />{l}</label>)}</span>
      <button type="button" id="ncfScanSchedSave" className={btn} onClick={save}>Save schedule</button></div>}
    {jobs.map(j => { const h = runs[j.id] || [], last = (j.runs || [])[0] || j.lastRun;
      return <div key={j.id} className="flex flex-wrap items-center gap-2 text-[12px] border-t border-slate-800 pt-1" data-job={j.id}>
        <span className={j.enabled ? "text-slate-200" : "text-slate-500"}>{j.name}</span><span className="text-slate-500">{j.when || ""}</span>
        <span className="text-slate-400 flex-1 truncate">{last && last.summary ? `Last: ${last.summary}` : h[0] ? `Last scan ${when(h[0].at)}: ${h[0].rows.length} devices` : "Not run yet"}</span>
        <button type="button" className={btn} title="Scan now" onClick={() => runNow(j)}><Play className="w-3.5 h-3.5" />Now</button>
        <button type="button" className={btn} onClick={() => toggle(j)}>{j.enabled ? "Pause" : "Resume"}</button>
        <button type="button" className={btn} aria-label={`Remove ${j.name}`} onClick={() => del(j)}><Trash2 className="w-3.5 h-3.5" /></button></div>; })}
  </div>;
}
