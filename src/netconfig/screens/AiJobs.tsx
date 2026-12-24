// AI change jobs (the market report's Must 3, 21 Dec 2026): the AI is grounded in the device's facts, its newest saved
// config and what changed since the one before (grounding.ts), and whatever it writes becomes a job that a person
// must dry-run and approve before anything reaches the device. Every step (drafted, dry run, approved, sent, failed,
// rolled back, rejected) goes into the audit log. A job can also come from an outside AI agent through the local MCP
// server (electron/mcp.js): it arrives as a draft and is treated the same way. The facts of each device are kept here
// too: read from a connected session (show version and show inventory, or the vendor's own commands), from pasted
// output, or from the newest config backup.
import { useEffect, useMemo, useState } from "react";
import { Sparkles, Eye, ShieldCheck, Play, RotateCcw, Trash2, Cpu, ClipboardPaste, Download, CircleAlert, Check, X, Square } from "lucide-react";
import { newId, put, del, me } from "../../suite/data";
import { aiReady, aiWhyNot, aiName, askAi, stopAi } from "../../lib/ai";
import { desktop } from "../../lib/desktop";
import { parseFacts, mergeFacts, factsText, hasFacts, SHOWFACTS, type Facts } from "../facts";
import { groundingText, predict, parsePlan, riskOf, kindOf, type Predicted } from "../grounding";
import { runCmd, ERR } from "./Bulk";
import { COL, ago } from "../shared";
import { P, btn, btnSm, pri, inpWide as inp } from "../theme";

export type Job = { id: string; device: string; deviceName: string; title: string; request: string; summary: string; commands: string[]; verify: string[]; rollback: string[];
  risk: "low" | "medium" | "high"; status: "draft" | "dryrun" | "approved" | "running" | "done" | "failed" | "rejected"; source: "ai" | "mcp" | "person" | "rollback";
  basedOn?: { configId?: string; configHash?: string; factsAt?: string }; dry?: Predicted[]; dryAt?: string; approvedBy?: string; approvedAt?: string; firstBy?: string; firstAt?: string; secondBy?: string;
  output?: string; ranAt?: string; history: { at: string; by: string; what: string }[]; createdAt: string; of?: string };

const TWO_KEY = "netconfig.jobs.twoPerson";
const twoPerson = () => { try { return localStorage.getItem(TWO_KEY) === "1"; } catch (e) { return false; } };
const setTwoPerson = (on: boolean) => { try { localStorage.setItem(TWO_KEY, on ? "1" : "0"); } catch (e) {} };
const sameName = (a: string, b: string) => String(a || "").trim().toLowerCase() === String(b || "").trim().toLowerCase();
const STATUS: Record<string, [string, string]> = { draft: ["Draft", "#94A3B8"], dryrun: ["Dry run done", "#60A5FA"], approved: ["Approved", "#FBBF24"], running: ["Sending…", "#FBBF24"], done: ["Done", "#34D399"], failed: ["Failed", "#F87171"], rejected: ["Rejected", "#64748B"] };
const RISK: Record<string, string> = { low: "#34D399", medium: "#FBBF24", high: "#F87171" };
const EFFECT: Record<string, [string, string]> = { new: ["new", "#34D399"], present: ["already there", "#64748B"], removes: ["removes", "#F87171"], "nothing-to-remove": ["nothing to remove", "#94A3B8"], context: ["mode", "#94A3B8"], reads: ["reads", "#60A5FA"], unknown: ["can't check", "#FBBF24"] };
const lines = (t: string) => String(t || "").split(/\r?\n/).map(l => l.replace(/\s+$/, "")).filter(l => l.trim());
const audit = (j: Partial<Job>, what: string, host = "") => { const A = desktop() && desktop().audit; if (A) A.add({ kind: "change", session: `job: ${j.title || ""}`.slice(0, 80), host: host || j.deviceName || "", proto: "job", text: what, via: j.source === "mcp" ? "MCP job" : "AI job" }).catch(() => {}); };
const step = (j: Job, what: string): Job["history"] => [...(j.history || []), { at: new Date().toISOString(), by: me(), what }];

// The newest two saved configs of a device.
export const configsOf = (configs: any[], id: string) => configs.filter(c => c.device === id).sort((x, y) => String(y.at).localeCompare(String(x.at)));
// The connected session that is this device: same address, or same name.
export const sessionOf = (live: () => any[], d: any) => { const L = live(); return (d && (L.find(([, c]: any) => c.host && d.ip && c.host === d.ip) || L.find(([, c]: any) => c.name === d.name))) || null; };
// The facts kept for a device, else what its newest config says.
export const factsFor = (facts: any[], configs: any[], d: any): Facts | null => { if (!d) return null; const kept = facts.find(f => f.id === d.id || f.device === d.id);
  if (kept && hasFacts(kept)) return kept; const c = configsOf(configs, d.id)[0]; const f = c ? parseFacts(c.text, d.vendor) : null; return f && (hasFacts(f) || f.hostname) ? f : kept || null; };

export function AiJobs({ devices, configs, facts, jobs, live, setNote, openSettings = () => {} }: { devices: any[]; configs: any[]; facts: any[]; jobs: Job[]; live: () => any[]; setNote: (s: string) => void; openSettings?: () => void }) {
  const [dev, setDev] = useState(devices[0] ? devices[0].id : ""), [sel, setSel] = useState(""), [ask, setAsk] = useState(""), [busy, setBusy] = useState(""), [draftText, setDraftText] = useState("");
  const [paste, setPaste] = useState(""), [showPaste, setShowPaste] = useState(false), [ack, setAck] = useState(false), [typed, setTyped] = useState(""), [second, setSecond] = useState(""), [two, setTwo] = useState(twoPerson), stopR = useMemo(() => ({ stop: false }), []);
  const D = devices.find(d => d.id === dev), F = factsFor(facts, configs, D), vers = D ? configsOf(configs, D.id) : [];
  const mine = jobs.filter(j => !dev || j.device === dev).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  const J = jobs.find(j => j.id === sel) || null, JD = J ? devices.find(d => d.id === J.device) : null, Jcfg = JD ? configsOf(configs, JD.id)[0] : null;
  const stale = !!(J && J.basedOn && J.basedOn.configHash && Jcfg && Jcfg.hash !== J.basedOn.configHash);
  useEffect(() => { setAck(false); setTyped(""); setSecond(""); }, [sel, J && J.status, J && J.firstBy]);
  const save = (j: Job) => put(COL.jobs, j.id, j, `NetConfig job ${j.title}`);

  // ---- facts ----
  const keepFacts = async (f: Facts, d = D) => { if (!d) return; const was = facts.find(x => x.id === d.id), m = mergeFacts(was, { ...f, at: new Date().toISOString() });
    await put(COL.facts, d.id, { ...m, device: d.id, deviceName: d.name, hotel: d.hotel }, `NetConfig facts ${d.name}`);
    // The device record gets the model and software it didn't have.
    if ((m.model && !d.model) || (m.serial && !d.serial) || (m.version && d.firmware !== m.version)) await put(COL.devices, d.id, { ...d, model: d.model || m.model, serial: d.serial || m.serial, firmware: m.version || d.firmware }, "", true);
    setNote(hasFacts(m) ? `${d.name}: ${[m.model, m.os && `${m.os} ${m.version}`, m.serial && `SN ${m.serial}`].filter(Boolean).join(" · ")}` : `NetConfig couldn't find a model or software version in that text.`); };
  const readFacts = async () => { const hit = sessionOf(live, D); if (!hit) return setNote(`Connect a session to ${D.name} (${D.ip || "its address"}) first, or paste the output of show version.`);
    const c = hit[1], v = D.vendor && SHOWFACTS[D.vendor] ? D.vendor : "ios", [pg, ...cmds] = SHOWFACTS[v]; setBusy(`Reading ${D.name}'s facts…`);
    try { if (pg) await runCmd(c, pg, 600, 5000); let out = ""; for (const x of cmds) out += `\n${await runCmd(c, x, 1200, 30000)}`; await keepFacts(parseFacts(out, D.vendor === "other" ? "" : D.vendor)); }
    finally { setBusy(""); } };

  // ---- a new job ----
  const ground = (d = D) => { const vs = configsOf(configs, d.id); return groundingText({ name: d.name, vendor: d.vendor, facts: factsFor(facts, configs, d), config: vs[0] && vs[0].text, configAt: vs[0] && vs[0].at, previous: vs[1] && vs[1].text, previousAt: vs[1] && vs[1].at }); };
  const create = async (o: Partial<Job>, d = D) => { const vs = configsOf(configs, d.id), f = factsFor(facts, configs, d);
    const j: Job = { id: newId(), device: d.id, deviceName: d.name, title: (o.title || o.request || "Change").slice(0, 120), request: o.request || "", summary: o.summary || "", commands: o.commands || [], verify: o.verify || [], rollback: o.rollback || [],
      risk: riskOf({ commands: o.commands || [], risk: (o.risk as any) || "medium" }), status: "draft", source: (o.source as any) || "person", basedOn: { configId: vs[0] && vs[0].id, configHash: vs[0] && vs[0].hash, factsAt: f && f.at },
      history: [{ at: new Date().toISOString(), by: me(), what: o.source === "ai" ? `Drafted by ${aiName()}` : o.source === "rollback" ? "Rollback drafted" : "Written by hand" }], createdAt: new Date().toISOString(), ...(o.of ? { of: o.of } : {}) };
    await save(j); audit(j, `drafted (${j.commands.length} commands, risk ${j.risk})`, d.ip); setSel(j.id); return j; };
  const draft = async () => { if (!D) return; const q = ask.trim(); if (!q) return setNote("Say what should change, in plain words.");
    if (!aiReady()) return setNote(aiWhyNot());
    setBusy(`${aiName()} is writing the change…`); setDraftText("");
    try { const r = await askAi(`An IT person wants this change on one network device: ${q}

Everything NetConfig knows about the device (true, read from it; never contradict it):
${ground()}

Rules:
- Write commands for exactly this model and software version. If a command differs between versions, use the one for this version.
- Look at the saved config: don't repeat lines that are already there, keep names, VLANs and interfaces that exist, and never remove anything the change doesn't need.
- Never invent a command, option or interface. If the config doesn't show something you need (an interface name, a VLAN), say so in Notes and use a clear placeholder in <angle brackets>.
- Include entering and leaving configuration mode, and saving the config, as the device needs.
- The rollback must put the device back exactly as the saved config has it.
Answer in Markdown with exactly these sections:
## Summary
One or two sentences: what the change does and why.
## Commands
One code block, every line in order.
## Verify
One code block of show commands that prove it worked, then one sentence on what to look for.
## Rollback
One code block that undoes the change.
## Risk
low, medium or high, then one sentence: what could break (for example the management connection).
## Notes
Anything the person must check first. Say "None" if nothing.`, (t) => setDraftText(t));
      const p = parsePlan(r); if (!p.commands.length) { setNote(`${aiName()} gave no commands. Read its answer below, or say the change another way.`); setDraftText(r); return; }
      setDraftText(""); setAsk(""); await create({ title: q, request: q, summary: [p.summary, p.notes && !/^none\.?$/i.test(p.notes) ? `Notes: ${p.notes}` : ""].filter(Boolean).join("\n\n"), commands: p.commands, verify: p.verify, rollback: p.rollback, risk: p.risk, source: "ai" });
      setNote("The change is a draft job. Read it, run the dry run, then approve it."); }
    catch (e: any) { setNote((e && e.message) || `${aiName()} couldn't answer.`); }
    finally { setBusy(""); } };

  // ---- the job's steps ----
  const edit = (k: "commands" | "verify" | "rollback", t: string) => { if (!J) return; const n = { ...J, [k]: lines(t) } as Job; if (k === "commands") n.risk = riskOf({ commands: n.commands, risk: J.risk });
    if (J.status !== "draft") { n.status = "draft"; n.dry = undefined; n.firstBy = ""; n.firstAt = ""; n.history = step(J, "Edited: back to draft"); } save(n); };
  // What the boxes hold now (an edit not yet saved when Dry run is pressed counts).
  const cur = (k: "commands" | "verify" | "rollback") => { const el = document.querySelector(`#ncfJob [data-edit="${k}"]`) as HTMLTextAreaElement | null; return el ? lines(el.value) : J ? J[k] : []; };
  const dryRun = async () => { if (!J || !JD) return; const cmds = cur("commands"); if (!cmds.length) return setNote("Write the commands first."); const c = configsOf(configs, JD.id)[0], dry = predict(c ? c.text : "", cmds, JD.vendor);
    const n: Job = { ...J, commands: cmds, verify: cur("verify"), rollback: cur("rollback"), dry, dryAt: new Date().toISOString(), status: "dryrun", firstBy: "", firstAt: "", risk: riskOf({ commands: cmds, risk: J.risk }), basedOn: { ...(J.basedOn || {}), configId: c && c.id, configHash: c && c.hash }, history: step(J, `Dry run against the backup of ${c ? new Date(c.at).toLocaleString() : "(none)"}`) };
    await save(n); audit(n, `dry run: ${dry.filter(p => p.effect === "new").length} new, ${dry.filter(p => p.effect === "removes").length} removing, ${dry.filter(p => p.effect === "present").length} already there`, JD.ip); };
  // Two people approve (the market report's Nice #46): the first approval keeps the job waiting; a second person, with
  // another name, approves it after reading the same dry run. NetConfig can't tell who is at the keyboard, so both
  // names go into the job's history and the audit log.
  const approveFirst = async () => { if (!J || J.status !== "dryrun") return; const n: Job = { ...J, firstBy: me(), firstAt: new Date().toISOString(), history: step(J, "First approval (a second person must approve)") }; await save(n); audit(n, `first approval by ${me()}; waiting for a second person`, JD && JD.ip); setNote("First approval kept. A second person now reads the dry run and approves."); };
  const approveSecond = async () => { const who = second.trim(); if (!J || J.status !== "dryrun" || !J.firstBy || !okSecond) return;
    const n: Job = { ...J, status: "approved", approvedBy: J.firstBy, approvedAt: new Date().toISOString(), secondBy: who, history: [...step(J, `Second approval by ${who}`)].map((h, i, a) => (i === a.length - 1 ? { ...h, by: who } : h)) };
    await save(n); audit(n, `approved by ${J.firstBy} and ${who}`, JD && JD.ip); setNote("Approved by two people. Connect a session to the device and press Send to device."); };
  const approve = async () => { if (!J || J.status !== "dryrun") return; const n: Job = { ...J, status: "approved", approvedBy: me(), approvedAt: new Date().toISOString(), history: step(J, "Approved") }; await save(n); audit(n, `approved by ${me()}`, JD && JD.ip); setNote("Approved. Connect a session to the device and press Send to device."); };
  const reject = async () => { if (!J) return; const n: Job = { ...J, status: "rejected", history: step(J, "Rejected") }; await save(n); audit(n, "rejected", JD && JD.ip); };
  const run = async () => { if (!J || !JD || J.status !== "approved") return; const hit = sessionOf(live, JD); if (!hit) return setNote(`Connect a session to ${JD.name} (${JD.ip || "its address"}) first.`);
    const c = hit[1], log: string[] = []; stopR.stop = false; let n: Job = { ...J, status: "running", history: step(J, `Sending on ${c.name}`) }; await save(n); audit(n, `sending ${J.commands.length} commands on ${c.name}`, JD.ip); setBusy(`Sending to ${JD.name}…`);
    let failed = "";
    try { for (const l of J.commands) { if (stopR.stop) { failed = "stopped"; break; } const ans = await runCmd(c, l, 900); log.push(ans); if (ERR.test(ans.split("\n").slice(1).join("\n"))) { failed = `the device refused: ${l.trim()}`; break; } }
      if (!failed) for (const l of J.verify) log.push(`### ${l}\n${await runCmd(c, l)}`); }
    finally { setBusy(""); }
    n = { ...n, status: failed ? "failed" : "done", output: log.join("\n").slice(-200000), ranAt: new Date().toISOString(), history: step(n, failed ? `Failed: ${failed}` : "Sent and checked") }; await save(n);
    audit(n, failed ? `FAILED: ${failed}` : "sent; checks run", JD.ip); setNote(failed ? `${JD.name}: ${failed}. Nothing after it was sent. The rollback is ready if you need it.` : `${JD.name}: the change is sent. Read the checks below, then back up the config.`); };
  const rollback = async () => { if (!J || !JD || !J.rollback.length) return; await create({ title: `Roll back: ${J.title}`, request: `Undo the job "${J.title}"`, summary: `Undoes the job "${J.title}" (${J.ranAt ? new Date(J.ranAt).toLocaleString() : "not sent"}).`, commands: J.rollback, verify: J.verify, rollback: J.commands, risk: J.risk, source: "rollback", of: J.id }, JD); setNote("The rollback is a draft job: dry-run and approve it like any change."); };
  const remove = async () => { if (!J || J.status === "running") return; audit(J, "deleted", JD && JD.ip); await del(COL.jobs, J.id); setSel(""); };

  const card = { background: P.panel, border: `1px solid ${P.line}` };
  const chip = (t: string, c: string) => <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold" style={{ color: c, border: `1px solid ${c}55`, background: `${c}14` }}>{t}</span>;
  const risky = J ? J.commands.filter(c => kindOf(c) === "risky") : [];
  const needType = !!J && J.risk === "high", waiting2 = two && !!J && !!J.firstBy, okSecond = !!second.trim() && !!J && !sameName(second, J.firstBy || "") && !sameName(second, (J.history || [])[0] ? J.history[0].by : "");
  return <div className="p-4 grid gap-4 lg:grid-cols-[22rem_1fr] text-xs" id="ncfJobs">
    <div className="space-y-3 min-w-0">
      <div className="flex items-center gap-2"><h2 className="font-bold text-sm flex-1">Change with AI</h2>
        <label className="flex items-center gap-1.5" title="Each change needs a first approval and then a second one under another name"><input type="checkbox" id="ncfJobsTwo" checked={two} onChange={(e) => { setTwo(e.target.checked); setTwoPerson(e.target.checked); setNote(e.target.checked ? "From now on, two people approve each change." : "One approval is enough again."); }} />Two people approve</label></div>
      <p style={{ color: P.muted }}>The AI writes the change from what is true about the device: its facts, its saved config and what changed lately. Nothing is sent until you run the dry run and approve it, and every step goes into the audit log.</p>
      <select aria-label="Device" id="ncfJobsDev" className={inp} value={dev} onChange={(e) => { setDev(e.target.value); setSel(""); }}><option value="">Every device</option>{devices.map(d => <option key={d.id} value={d.id}>{d.name}{d.ip ? ` · ${d.ip}` : ""}</option>)}</select>
      {!devices.length && <p style={{ color: P.muted }}>Add devices first (Devices).</p>}
      {D && <section className="rounded-lg p-3 space-y-2" style={card} id="ncfFacts"><div className="flex items-center gap-2"><Cpu className="w-4 h-4" style={{ color: P.accent }} /><b className="flex-1">What NetConfig knows about {D.name}</b></div>
        {hasFacts(F) ? <pre className="mono text-[11px] whitespace-pre-wrap" data-facts style={{ color: P.text }}>{factsText(F)}</pre> : <p style={{ color: P.muted }} data-nofacts>No model or software version yet. Read them from a connected session, or paste the output of {(SHOWFACTS[D.vendor] || SHOWFACTS.ios).filter(Boolean).slice(0, 2).join(" and ")}.</p>}
        <p style={{ color: P.muted }}>{vers.length ? `Saved config: ${ago(vers[0].at)}${vers[1] ? `; the one before ${ago(vers[1].at)}` : ""}.` : "No saved config yet (Config backups): the dry run can't compare without one."}</p>
        <div className="flex flex-wrap gap-1.5"><button type="button" className={btnSm} id="ncfFactsRead" disabled={!!busy} onClick={readFacts}><Download className="w-3.5 h-3.5" />Read from the device</button>
          <button type="button" className={btnSm} onClick={() => setShowPaste(x => !x)}><ClipboardPaste className="w-3.5 h-3.5" />Paste output</button></div>
        {showPaste && <div className="space-y-1.5"><textarea id="ncfFactsPaste" aria-label="Device output" className="nc2-in w-full h-28 rounded p-2 mono text-[11px]" value={paste} onChange={(e) => setPaste(e.target.value)} placeholder="Paste show version, show inventory, display version, get system status or /system resource print" />
          <button type="button" className={btnSm} id="ncfFactsKeep" onClick={async () => { await keepFacts(parseFacts(paste, D.vendor === "other" ? "" : D.vendor)); setPaste(""); setShowPaste(false); }}>Keep these facts</button></div>}</section>}
      {D && <section className="rounded-lg p-3 space-y-2" style={card}><b>What should change?</b>
        <textarea id="ncfJobAsk" aria-label="The change" className="nc2-in w-full h-20 rounded p-2 text-xs" value={ask} onChange={(e) => setAsk(e.target.value.slice(0, 2000))} placeholder="For example: add VLAN 50 CCTV and put ports 1 to 8 on it" />
        <div className="flex flex-wrap gap-1.5">{busy && busy.includes("writing") ? <button type="button" className={btn} onClick={stopAi}><Square className="w-3.5 h-3.5" />Stop</button>
          : <button type="button" id="ncfJobDraft" className={pri} disabled={!!busy || !ask.trim()} title={ask.trim() ? undefined : "Say what should change first"} onClick={draft}><Sparkles className="w-3.5 h-3.5" />Draft with AI</button>}
          <button type="button" className={btn} id="ncfJobOwn" disabled={!!busy} onClick={() => create({ title: ask.trim() || "My change", request: ask.trim(), source: "person" })}>Write it myself</button></div>
        {!aiReady() && <p className="flex gap-1.5 items-start" style={{ color: P.muted }}><CircleAlert className="w-3.5 h-3.5 shrink-0 text-amber-300" />{aiWhyNot()} <button type="button" className="underline text-cyan-300" onClick={openSettings}>Settings</button></p>}
        {draftText && <pre className="mono text-[11px] whitespace-pre-wrap max-h-48 overflow-y-auto rounded p-2" id="ncfJobDraftText" style={{ background: P.inp, color: P.muted }}>{draftText}</pre>}</section>}
      {busy && <p className="text-amber-300">{busy}</p>}
      <div className="space-y-1" id="ncfJobList">{mine.map(j => <button key={j.id} type="button" data-job={j.title} onClick={() => setSel(j.id)} className="w-full text-left rounded-md px-2.5 py-2 flex flex-col gap-1"
        style={{ background: sel === j.id ? "rgba(47,179,109,.12)" : P.card, border: `1px solid ${sel === j.id ? P.accent : P.line}` }}>
        <span className="flex items-center gap-1.5"><b className="flex-1 truncate">{j.title}</b>{chip(STATUS[j.status][0], STATUS[j.status][1])}</span>
        <span className="flex items-center gap-1.5" style={{ color: P.muted }}>{j.deviceName} · {ago(j.createdAt)} · {j.source === "mcp" ? "from an outside AI (MCP)" : j.source === "ai" ? "AI" : j.source === "rollback" ? "rollback" : "by hand"}<span className="ml-auto">{chip(j.risk, RISK[j.risk])}</span></span></button>)}
        {!mine.length && <p style={{ color: P.muted }}>No jobs yet.</p>}</div></div>

    <div className="min-w-0 space-y-3" id="ncfJob">{!J ? <div className="rounded-lg p-5 space-y-2" style={card}><b className="text-sm">How a change job works</b>
        <ol className="space-y-1.5 list-decimal list-inside" style={{ color: P.muted }}><li>Read the device's facts and keep a config backup, so the AI knows the exact model, software and config.</li><li>Say the change in plain words. The AI writes the commands, the checks and the rollback.</li><li>Run the dry run: each line is checked against the saved config (new, already there, removes something) and risky lines are marked.</li><li>Approve it. A high-risk change asks you to type the device's name.</li><li>Send it on the device's connected session. It stops at the first error, runs the checks, and keeps the output. One press makes the rollback a job of its own.</li></ol></div>
      : <>
      <div className="rounded-lg p-3 space-y-2" style={card}><div className="flex items-center gap-2 flex-wrap"><b className="text-sm flex-1" data-jobtitle>{J.title}</b>{chip(STATUS[J.status][0], STATUS[J.status][1])}{chip(`risk ${J.risk}`, RISK[J.risk])}</div>
        <p style={{ color: P.muted }}>{J.deviceName}{JD && JD.ip ? ` · ${JD.ip}` : ""} · {J.source === "mcp" ? "proposed by an outside AI agent through the MCP server" : J.source === "ai" ? `drafted by the AI` : J.source === "rollback" ? "a rollback" : "written by hand"}</p>
        {J.summary && <p className="whitespace-pre-wrap">{J.summary}</p>}
        {stale && <p role="alert" className="text-amber-300 flex gap-1.5" data-stale><CircleAlert className="w-3.5 h-3.5 shrink-0" />The device's config was backed up again since this job was written. Run the dry run again, and ask the AI again if the change no longer fits.</p>}
        {!JD && <p className="text-red-300">This job's device isn't in Devices any more.</p>}</div>
      <div className="grid gap-3 xl:grid-cols-3">{(["commands", "verify", "rollback"] as const).map(k => <label key={k} className="block space-y-1"><span className="font-semibold">{k === "commands" ? "Commands" : k === "verify" ? "Checks after" : "Rollback"}</span>
        <textarea aria-label={k} data-edit={k} readOnly={J.status === "running" || J.status === "done"} className="nc2-in w-full h-40 rounded p-2 mono text-[11px]" key={`${J.id}:${k}:${(J.history || []).length}`} defaultValue={J[k].join("\n")} onBlur={(e) => { if (lines(e.target.value).join("\n") !== J[k].join("\n")) edit(k, e.target.value); }} /></label>)}</div>
      <div className="flex flex-wrap gap-2">
        <button type="button" id="ncfJobDry" className={btn} disabled={!JD || J.status === "running" || J.status === "done"} onClick={dryRun}><Eye className="w-3.5 h-3.5" />Dry run</button>
        {J.status !== "done" && J.status !== "rejected" && <button type="button" className={btn} onClick={reject}><X className="w-3.5 h-3.5" />Reject</button>}
        {(J.status === "done" || J.status === "failed") && J.rollback.length > 0 && <button type="button" id="ncfJobRollback" className={btn} onClick={rollback}><RotateCcw className="w-3.5 h-3.5" />Make the rollback a job</button>}
        {busy && busy.startsWith("Sending") && <button type="button" className={btn} onClick={() => { stopR.stop = true; }}><Square className="w-3.5 h-3.5" />Stop</button>}
        <button type="button" className={`${btn} ml-auto`} aria-label="Delete the job" disabled={J.status === "running"} onClick={remove}><Trash2 className="w-3.5 h-3.5" /></button></div>
      {risky.length > 0 && <p className="text-red-300 flex gap-1.5" data-risky><CircleAlert className="w-3.5 h-3.5 shrink-0" />Risky lines: {risky.map(r => <code key={r} className="mono px-1">{r}</code>)}. They can restart the device, erase something or cut the connection.</p>}
      {J.dry && <div className="rounded-lg overflow-hidden" style={{ border: `1px solid ${P.line}` }} id="ncfJobDryOut"><div className="px-3 py-1.5 font-semibold" style={{ background: P.panel }}>Dry run {J.dryAt ? `· ${new Date(J.dryAt).toLocaleString()}` : ""}: nothing was sent</div>
        <table className="w-full mono text-[11px]"><tbody>{J.dry.map((p, i) => <tr key={i} data-effect={p.effect} className="border-t" style={{ borderColor: P.line }}><td className="px-2 py-0.5 whitespace-pre" style={{ color: p.kind === "risky" ? "#F87171" : P.text }}>{p.cmd}</td>
          <td className="px-2 whitespace-nowrap">{chip(EFFECT[p.effect][0], EFFECT[p.effect][1])}{p.kind === "risky" && <span className="ml-1">{chip("risky", "#F87171")}</span>}</td><td className="px-2 font-sans" style={{ color: P.muted }}>{p.note}</td></tr>)}</tbody></table></div>}
      {J.status === "dryrun" && <div className="rounded-lg p-3 space-y-2" id="ncfJobApprove" style={{ background: "#3a2c12", border: "1px solid #6b4f1a", color: "#ffd48a" }}>
        <label className="flex items-center gap-2"><input type="checkbox" id="ncfJobAck" checked={ack} onChange={(e) => setAck(e.target.checked)} />I've read every command, the checks and the rollback, and the config is backed up.</label>
        {needType && <label className="block space-y-1"><span>High risk: type the device's name, <b>{J.deviceName}</b>, to approve.</span><input aria-label="Device name" id="ncfJobType" className={inp} value={typed} onChange={(e) => setTyped(e.target.value)} /></label>}
        {waiting2 && <div className="space-y-1" id="ncfJobSecondBox"><p><Check className="inline w-3.5 h-3.5" /> First approval by <b>{J.firstBy}</b> {J.firstAt ? ago(J.firstAt) : ""}. A second person reads the dry run above and approves under their own name.</p>
          <label className="block space-y-1"><span>Second approver's name</span><input aria-label="Second approver's name" id="ncfJobSecond" className={inp} value={second} onChange={(e) => setSecond(e.target.value.slice(0, 80))} /></label>
          {!!second.trim() && !okSecond && <p data-samename>That's the same person who drafted or first approved it. Another person must approve.</p>}
          <p className="opacity-80">NetConfig can't tell who is at the keyboard; both names go into the audit log.</p></div>}
        <button type="button" id="ncfJobApproveGo" className="px-3 h-8 rounded bg-amber-500 text-black font-semibold inline-flex items-center gap-1.5 disabled:opacity-50" disabled={!ack || (needType && typed.trim() !== J.deviceName) || (waiting2 && !okSecond)} onClick={!two ? approve : waiting2 ? approveSecond : approveFirst}><ShieldCheck className="w-3.5 h-3.5" />{!two ? "Approve" : waiting2 ? "Approve as the second person" : "Approve (first of two)"}</button></div>}
      {J.status === "approved" && <div className="rounded-lg p-3 space-y-2" style={card} id="ncfJobSend"><p><Check className="inline w-3.5 h-3.5 text-emerald-400" /> Approved by {J.approvedBy}{J.secondBy ? ` and ${J.secondBy}` : ""} {J.approvedAt ? ago(J.approvedAt) : ""}. {JD && sessionOf(live, JD) ? `It goes on the connected session ${sessionOf(live, JD)[1].name}.` : `Connect a session to ${J.deviceName} to send it.`}</p>
        <button type="button" id="ncfJobRun" className={pri} disabled={!!busy || !JD || !sessionOf(live, JD)} onClick={run}><Play className="w-3.5 h-3.5" />Send to device</button></div>}
      {J.output && <details open className="rounded-lg p-2" style={card}><summary className="cursor-pointer font-semibold">What the device answered {J.ranAt ? `· ${new Date(J.ranAt).toLocaleString()}` : ""}</summary><pre className="mono text-[11px] whitespace-pre-wrap max-h-72 overflow-y-auto" data-jobout>{J.output}</pre></details>}
      <div className="space-y-0.5" id="ncfJobHistory"><b>History</b>{(J.history || []).map((h, i) => <p key={i} style={{ color: P.muted }}>{new Date(h.at).toLocaleString()} · {h.by} · {h.what}</p>)}</div></>}</div>
  </div>;
}

// A change an outside AI agent proposed through the local MCP server (electron/mcp.js): kept as a draft job, written
// in the audit log, and shown in AI change jobs. It is never sent until a person dry-runs and approves it.
export async function keepProposal(p: any) {
  if (!p || !p.id || !p.device || !Array.isArray(p.commands)) return;
  const at = new Date().toISOString();
  const j: Job = { id: String(p.id), device: String(p.device), deviceName: String(p.deviceName || ""), title: String(p.title || "Proposed change").slice(0, 120), request: String(p.request || ""), summary: String(p.summary || ""),
    commands: p.commands.map(String), verify: (p.verify || []).map(String), rollback: (p.rollback || []).map(String), risk: riskOf({ commands: p.commands.map(String), risk: p.risk || "medium" }), status: "draft", source: "mcp",
    history: [{ at, by: p.client ? `MCP: ${String(p.client).slice(0, 60)}` : "MCP client", what: "Proposed through the MCP server" }], createdAt: at };
  await put(COL.jobs, j.id, j, `NetConfig job ${j.title}`); audit(j, `proposed through the MCP server (${j.commands.length} commands, risk ${j.risk})`);
}
