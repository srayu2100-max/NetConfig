// Config backups › Firmware (24 Dec 2026): the guided upgrade of Catalyst 9000 switches (../nccm/firmware.ts). "Check and copy" can
// run in working hours; "Switch over" restarts the switches one at a time and stops at the first problem. A run goes on when the
// person looks at another tab, so what it says is kept here, outside the page.
import { useState, useSyncExternalStore } from "react";
import { Play, Square, RefreshCw, DownloadCloud } from "lucide-react";
import { newId, put, me } from "../../suite/data";
import { desktop } from "../../lib/desktop";
import * as C from "../nc";
import { COL, P, btn } from "../shared";
import { pri, inpText } from "../theme";
import { approvalPrefs, pinHash } from "./Bulk";
import { factsFor } from "./AiJobs";
import { sessionFor } from "./Nccm";
import { TicketButton, ticketNote, type Made } from "./Tickets";
import { Card, Pill } from "../nccm/ui";
import * as F from "../nccm/firmware";

type Line = { dev: string; name: string; step: string; state: F.State; text: string };
type Seen = { version: string; members: number; staged: string; waiting: boolean; timer: string; why: string };
type Run = { busy: string; lines: Line[]; decide: { dev: string; name: string; why: string } | null; seen: Record<string, Seen>; note: string };
let run: Run = { busy: "", lines: [], decide: null, seen: {}, note: "" }, stop = false; const ears = new Set<() => void>();
const set = (x: Partial<Run>) => { run = { ...run, ...x }; ears.forEach(f => f()); };
const useRun = () => useSyncExternalStore(f => { ears.add(f); return () => { ears.delete(f); }; }, () => run);
const FORM = "netconfig.firmwareForm", blank: F.Job = { file: "", from: "", hash: "", clean: false, downgrade: false, minutes: 60 };
const awake = (on: boolean) => { const D = desktop(); if (D && D.awake) D.awake(on).catch(() => {}); };

export function Firmware({ devices, configs, facts, live, conn }) {
  const r = useRun(), LV = live(), appr = approvalPrefs();
  const [job, setJob] = useState<F.Job>(() => { try { return { ...blank, ...JSON.parse(sessionStorage.getItem(FORM) || "{}") }; } catch (e) { return blank; } }), edit = (x: Partial<F.Job>) => { const n = { ...job, ...x }; setJob(n); try { sessionStorage.setItem(FORM, JSON.stringify(n)); } catch (e) {} };
  const [pick, setPick] = useState<string[]>([]), [reason, setReason] = useState(""), [ask, setAsk] = useState(false), [word, setWord] = useState(""), [who, setWho] = useState(""), [pin, setPin] = useState(""), [err, setErr] = useState(""), [ticket, setTicket] = useState<Made | null>(null);
  const rows = devices.filter(d => d.vendor === "ios").map(d => ({ d, f: factsFor(facts, configs, d) })), can = rows.filter(({ f }) => !f || !f.model || F.familyOf(f.model)), cannot = devices.length - can.length;
  const chosen = can.map(x => x.d).filter(d => pick.includes(d.id)), file = F.parseFile(job.file);
  const io = (d) => { const s = sessionFor(live(), d); if (!s || !s[1].host) return null; const k = s[0]; return F.sessionIo(() => conn(k)); };
  const audit = (d, text) => { const D = desktop(); if (D && D.audit) D.audit.add({ kind: "change", session: "Firmware upgrade", host: d.ip || d.name, proto: "", via: "firmware", text }).catch(() => {}); };
  const hooks = (d, i: F.Io): F.Hooks => ({ stopped: () => stop,
    step: (step, state, text) => { const x = { dev: d.id, name: d.name, step, state, text }, n = run.lines.slice(), at = n.findIndex(y => y.dev === d.id && y.step === step); if (at < 0) n.push(x); else n[at] = x; set({ lines: n }); },
    backup: async () => { const out = await i.run(SHOW, { max: 180000 }), ls = out.split("\n"), a = ls.findIndex(l => /^(version \d|Current configuration)/.test(l)); const text = C.clean((a < 0 ? "" : ls.slice(a).join("\n")).trim());
      if (!/^end\s*$/m.test(text)) return "The switch didn't send its whole config, so there is no backup."; const h = await C.hash(text), last = configs.filter(c => c.device === d.id).sort((x, y) => String(y.at).localeCompare(String(x.at)))[0];
      if (!last || last.hash !== h) await put(COL.configs, newId(), { device: d.id, hotel: d.hotel, at: new Date().toISOString(), by: me(), text: text.slice(0, 200000), hash: h, lines: text.split("\n").length, why: "before firmware upgrade" }, `NetConfig backup ${d.name}`); return ""; } });
  const read = async (ds) => { set({ busy: "read", note: "" }); try { const seen = { ...run.seen }; for (const d of ds) { const i = io(d); const l = i ? await F.look(i) : { why: "Not connected. Open its session first." };
      seen[d.id] = "why" in l ? { version: "", members: 0, staged: "", waiting: false, timer: "", why: l.why } : { version: l.version, members: l.members.length, staged: l.sum.images.filter(x => x.st === "I" && F.newer(x.version, l.version) !== 0).map(x => F.norm(x.version)).join(", "), waiting: F.waiting(l.sum), timer: l.sum.timer, why: "" }; set({ seen: { ...seen } }); } } finally { set({ busy: "" }); } };
  const go = async (kind: "prepare" | "over") => { setErr(""); const bad = F.checkJob(job, kind === "prepare"); if (bad) return setErr(bad); if (!chosen.length) return setErr("Choose the switches first."); if (!reason.trim()) return setErr("Write the reason or ticket number: it goes to the audit log.");
    const off = chosen.filter(d => !io(d)); if (off.length) return setErr(`Connect to ${off.map(d => d.name).join(", ")} with SSH or Telnet first. A console cable session is not enough.`); let by = me();
    if (kind === "over") { if (word.trim() !== "RESTART") return setErr("Type RESTART to go on.");
      if (appr.mode === "second") { if (!who.trim() || who.trim().toLowerCase() === String(me()).toLowerCase()) return setErr("A second person types their name and the approval PIN."); if (!appr.hash || (await pinHash(pin, appr.salt)) !== appr.hash) return setErr("That approval PIN isn't right."); by = who.trim(); } }
    if (run.busy) return; setAsk(false); setWord(""); setPin(""); stop = false; set({ busy: kind, lines: [], decide: null, note: "" }); awake(true); const what = kind === "prepare" ? `copy and unpack ${job.file.trim()}` : `switch over to ${file!.version}`; let n = 0;
    try { for (const d of chosen) { const i = io(d), h = i && hooks(d, i); if (!i || !h) { set({ note: `${d.name} isn't connected. The run stopped there.` }); break; }
        let x: F.Result; try { x = kind === "prepare" ? await F.prepare(i, job, h) : await F.switchOver(i, job, h); } catch (e: any) { x = { ok: false, why: (e && e.message) || "It stopped." }; h.step("Stopped", "fail", x.why); }
        audit(d, `${what}: ${x.ok ? "done" : `stopped (${x.why})`} · reason: ${reason.trim()} · approved by ${by}`);
        if (!x.ok) { set({ decide: x.decide ? { dev: d.id, name: d.name, why: x.why } : null, note: chosen.length - n > 1 ? `Stopped at ${d.name}. The ${chosen.length - n - 1} after it weren't touched.` : `Stopped at ${d.name}.` }); break; } n++; }
      if (n === chosen.length) set({ note: kind === "prepare" ? `${n} ready. Switch over when the users can miss the network for about 10 minutes.` : `${n} upgraded.` });
      if (ticket && reason.includes(ticket.key)) ticketNote(ticket, `NetConfig: ${what}, ${new Date().toLocaleString("en-GB")}, by ${me()}, approved by ${by}\n${run.lines.map(l => `${l.name} · ${l.step}: ${l.state === "ok" ? "done" : l.state === "fail" ? "FAILED" : "not finished"}. ${l.text}`).join("\n")}`).catch(() => {});
    } finally { awake(false); set({ busy: "" }); } };
  const decide = async (d, keep: boolean) => { const i = io(d); if (!i) return setErr(`Connect to ${d.name} first.`); set({ busy: "decide" }); try { const e = keep ? await F.commit(i) : await F.goBack(i); audit(d, `${keep ? "keep the new version (install commit)" : "go back to the old version (install abort)"}: ${e || "done"}`);
      set({ note: e || (keep ? `${d.name}: the new version is kept.` : `${d.name} restarts with the old software. Read the switches when it is back.`), decide: e ? run.decide : null, seen: Object.fromEntries(Object.entries(run.seen).filter(([k]) => k !== d.id)) }); } finally { set({ busy: "" }); } };
  const L = (label: string, el) => <label className="text-xs block mt-2"><span style={{ color: P.muted }}>{label}</span>{el}</label>, mark = { ok: "✓", fail: "✕", run: "…" };
  const Decide = ({ d }) => <span className="inline-flex gap-2"><button type="button" className={btn} data-fwkeep={d.name} disabled={!!r.busy} onClick={() => decide(d, true)}>Keep the new version</button><button type="button" className={btn} data-fwback={d.name} disabled={!!r.busy} onClick={() => decide(d, false)}>Go back (restarts)</button></span>;
  return <div className="p-4 grid gap-3 xl:grid-cols-[1fr_480px]" id="ncfFirmware">
    <Card><b className="text-sm">Firmware upgrade</b><p className="text-xs mt-1" style={{ color: P.muted }}>For Cisco Catalyst 9200, 9300 and 9500 with IOS XE 16.12 or later, in install mode. Other devices: Set up with AI writes the commands, and you run them yourself.</p>
      <div className="text-xs mt-3 flex items-center gap-2" style={{ color: P.muted }}>Switches<button type="button" className={btn} id="ncfFwRead" disabled={!!r.busy || !chosen.length} onClick={() => read(chosen)}><RefreshCw className="w-3.5 h-3.5" />Read the switches</button></div>
      <div className="mt-1 space-y-1 text-xs">{can.map(({ d, f }) => { const s = r.seen[d.id]; return <div key={d.id} className="flex flex-wrap items-center gap-2" data-fwdev={d.name}><label className="flex items-center gap-1"><input type="checkbox" disabled={!!r.busy} checked={pick.includes(d.id)} onChange={(e) => setPick(e.target.checked ? [...pick, d.id] : pick.filter(x => x !== d.id))} /><b>{d.name}</b></label>
        <span style={{ color: P.muted }}>{[f && f.model, s && s.version ? `${s.version}${s.members > 1 ? `, ${s.members} members` : ""}` : f && f.version, !sessionFor(LV, d) && "not connected"].filter(Boolean).join(" · ")}</span>
        {s && s.why && <span className="text-amber-300">{s.why}</span>}{s && s.staged && !s.waiting && <Pill s="ok">{s.staged} is ready</Pill>}
        {s && s.waiting && <><Pill s="medium">New version not kept yet{s.timer ? `, goes back in ${s.timer}` : ""}</Pill><Decide d={d} /></>}</div>; })}
        {!can.length && <p>No Cisco IOS XE switch in Devices.</p>}{cannot > 0 && <p style={{ color: P.muted }}>{cannot} other device{cannot === 1 ? " isn't" : "s aren't"} covered.</p>}</div>
      {L("File name, as on Cisco's download page", <input aria-label="Firmware file" className={inpText + " w-full"} placeholder="cat9k_iosxe.17.12.04.SPA.bin" value={job.file} onChange={(e) => edit({ file: e.target.value })} />)}
      {L("SHA512 or MD5 from Cisco's download page", <input aria-label="Hash from Cisco" className={inpText + " w-full"} value={job.hash} onChange={(e) => edit({ hash: e.target.value.trim() })} />)}
      {L("Copy it from (empty if it is on the switch already)", <input aria-label="Copy from" className={inpText + " w-full"} placeholder="http://10.99.0.5:8080/ or usbflash0:" value={job.from} onChange={(e) => edit({ from: e.target.value })} />)}
      <p className="text-[11px] mt-1" style={{ color: P.muted }}>NetConfig can share a folder itself: Servers › SFTP / SCP / HTTP. HTTP is much faster than TFTP for a file this big.</p>
      {L("Goes back by itself if nobody keeps it, after (minutes)", <input aria-label="Timer minutes" type="number" min={30} max={1200} className={inpText + " !w-28 block"} value={job.minutes} onChange={(e) => edit({ minutes: +e.target.value })} />)}
      <label className="text-xs flex items-center gap-2 mt-2"><input type="checkbox" checked={job.clean} onChange={(e) => edit({ clean: e.target.checked })} />Remove software files that aren't in use, if space is short (install remove inactive)</label>
      <label className="text-xs flex items-center gap-2 mt-1"><input type="checkbox" checked={job.downgrade} onChange={(e) => edit({ downgrade: e.target.checked })} />Allow an older version</label>
      {L("Reason or ticket (written to the audit log)", <input aria-label="Firmware reason" className={inpText + " w-full"} value={reason} onChange={(e) => setReason(e.target.value)} />)}
      <div className="flex flex-wrap items-center gap-1 mt-1"><TicketButton id="ncfFwTicket" disabled={!chosen.length || !file} title={`Firmware upgrade to ${file ? file.version : ""} on ${chosen.length} switch${chosen.length === 1 ? "" : "es"}`} text={() => `Switches, one at a time: ${chosen.map(d => `${d.name}${d.ip ? ` (${d.ip})` : ""}`).join(", ")}\nFile: ${job.file.trim()}\nEach switch restarts once. Ports, neighbours and routes are compared before and after.\nWithout a commit the switch goes back by itself after ${job.minutes} minutes.`} after={(t) => { setTicket(t); setReason(x => x.trim() ? `${t.key} · ${x}` : t.key); }} /></div></Card>
    <Card><b className="text-sm">Progress</b>
      <div className="rounded-md p-2 text-xs mt-2" style={{ borderLeft: "3px solid #f59e0b", background: "#241c0d", color: "#f3e3c3" }}>Have the console cable ready. The switch's timer helps only if the switch starts and nobody keeps the new version. A switch that doesn't start needs the cable. Keep NetConfig open and connected until the run ends.</div>
      {!r.lines.length && <ol className="text-xs mt-2 space-y-1 list-decimal pl-4" style={{ color: P.muted }}><li><b>Check and copy</b>: backs up the config, checks space and stack, copies the file, compares the hash and unpacks. The network keeps working.</li><li><b>Switch over</b>: restarts one switch at a time, waits for it, compares ports, neighbours and routes, then keeps the new version. If something is missing, it stops and you decide.</li></ol>}
      <div className="mt-2 space-y-1" id="ncfFwSteps">{r.lines.map((s, i) => <div key={i} className="flex gap-2 text-xs" data-step={s.step} data-state={s.state}><span className="w-5 h-5 rounded-full grid place-items-center flex-none text-[11px] font-bold" style={{ background: s.state === "ok" ? "#14532d" : s.state === "fail" ? "#7f1d1d" : "#1e3a5f", color: "#e6e8ea" }}>{mark[s.state]}</span><div><b>{s.name} · {s.step}</b><div style={{ color: P.muted }}>{s.text}</div></div></div>)}</div>
      {r.note && <p className="text-xs mt-2" id="ncfFwNote" role="status">{r.note}</p>}
      {r.decide && <div className="text-xs mt-2 space-y-2" id="ncfFwDecide"><p className="text-amber-300">{r.decide.name} runs the new version, but something is missing. Look at it, then decide. If you do nothing, its timer takes it back.</p><Decide d={devices.find(d => d.id === r.decide!.dev) || r.decide} /></div>}
      {err && <p className="text-xs text-red-400 mt-2" id="ncfFwErr">{err}</p>}
      <div className="flex flex-wrap gap-2 mt-3">{["prepare", "over"].includes(r.busy) ? <button type="button" className={btn} id="ncfFwStop" onClick={() => { stop = true; set({ note: "Stopping at the next safe point. A restart that has begun can't be stopped." }); }}><Square className="w-4 h-4" />Stop</button>
        : !ask ? <><button type="button" className={pri} id="ncfFwPrep" disabled={!!r.busy || !chosen.length} onClick={() => go("prepare")}><DownloadCloud className="w-4 h-4" />1. Check and copy</button><button type="button" className={btn} id="ncfFwOver" disabled={!!r.busy || !chosen.length} onClick={() => { setErr(""); setAsk(true); }}><Play className="w-4 h-4" />2. Switch over</button></>
        : <div className="space-y-2 w-full text-xs"><p>Restart <b>{chosen.map(d => d.name).join(", ")}</b>, one at a time? Everything behind a switch is off while it restarts, often 5 to 10 minutes.</p>
          <input aria-label="Type RESTART" className={inpText} placeholder="Type RESTART" value={word} onChange={(e) => setWord(e.target.value)} />
          {appr.mode === "second" && <div className="flex gap-2"><input aria-label="Second person" className={inpText} placeholder="Second person's name" value={who} onChange={(e) => setWho(e.target.value)} /><input aria-label="Approval PIN" type="password" className={inpText} placeholder="Approval PIN" value={pin} onChange={(e) => setPin(e.target.value)} /></div>}
          <div className="flex gap-2"><button type="button" className={pri} id="ncfFwGo" onClick={() => go("over")}>Restart and upgrade</button><button type="button" className={btn} onClick={() => setAsk(false)}>Cancel</button></div></div>}</div></Card>
  </div>;
}
const SHOW = "show running-config";
