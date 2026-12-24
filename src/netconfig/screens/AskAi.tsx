import { useEffect, useRef, useState } from "react";
import { aiReady, aiWhyNot, aiName, askAi, stopAi } from "../../lib/ai";
import { Sparkles, X, Send, Square, Copy, Play, Settings, Bot, SkipForward, ShieldAlert } from "lucide-react";
import { P, COL } from "../shared";
import { S } from "../../lib/live";
import { parseFacts, factsText, hasFacts } from "../facts";
import { kindOf, changes, inConfigMode, maskSecrets } from "../grounding";

// Ask AI beside a terminal (owner, 20 Dec 2026: "terminal with AI", "all AI need to suppoert all session"): the
// terminal on this computer (LocalTerm.tsx) and the SSH, Telnet and console cable sessions (Session.tsx). The AI
// is the one chosen in Settings › AI Config (lib/ai.ts). It reads what the terminal shows: explain the output, why
// a command failed, the next step, or any question in plain words. Each command comes with Put in terminal, which
// types it; it only runs when the person presses Enter.
export const AI_C = "#A78BFA";
// Terminal text without colours and cursor moves, for the AI.
export const plainText = (s: string) => String(s || "").replace(/\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)/g, "").replace(/\x1b\[[0-9;?]*[ -\/]*[@-~]/g, "").replace(/\x1b[()][0-9A-Za-z]/g, "").replace(/\x1b[=>78]/g, "")
  .replace(/\r+\n/g, "\n").replace(/[^\n]*\r(?!\n)/g, "").replace(/[\x00-\x08\x0b-\x1f]/g, "");
// Output that means a command didn't work, in the words shells, network commands and switches use.
export const FAILED = /not recognized as|command not found|is not recognized|no such file|permission denied|access is denied|request timed out|destination (host|net) unreachable|100% (packet )?loss|could not resolve|unknown host|name or service not known|non-existent domain|can't find|connection refused|timed out|\berror\b|failed|cannot |could not |unable to |% ?invalid input|% ?incomplete command|% ?ambiguous command|% ?unknown command|unrecognized command/i;

// Where the terminal is and what it shows, for the AI: where ("a terminal on Windows, shell PowerShell 7", "an SSH
// session to the network device 10.0.0.1"), forWhat (what the commands must be written for), screen, failed.
export type AiContext = { where: string; forWhat: string; screen: string; failed?: string };
export type AskApi = { ask: (q: string) => void; explainSel?: () => void };
type Msg = { who: "me" | "ai"; text: string; err?: boolean };

// **bold** and `code` inside a line of the AI's answer.
export const inline = (s: string) => s.split(/(\*\*[^*]+\*\*|`[^`]+`)/g).map((x, i) => x.startsWith("**") && x.endsWith("**") && x.length > 4 ? <b key={i} className="text-white">{x.slice(2, -2)}</b>
    : x.startsWith("`") && x.endsWith("`") && x.length > 1 ? <code key={i} className="mono px-1 rounded text-[11.5px]" style={{ background: "#0d1013", color: "#A5F3FC" }}>{x.slice(1, -1)}</code> : x);
// The AI's answer, laid out: headings and paragraphs as text, each code block as a command card.
function Answer({ text, put, copy, explain }: { text: string; put: (c: string) => void; copy: (c: string) => void; explain: (c: string) => void }) {
  const out: any[] = [], L = String(text || "").replace(/\r/g, "").split("\n"); let code: string[] | null = null, para: string[] = [];
  const flush = () => { if (para.length) { out.push({ k: "p", t: para.join(" ") }); para = []; } };
  for (const l of L) {
    if (/^\s*```/.test(l)) { flush(); if (code) { out.push({ k: "code", t: code.join("\n").trim() }); code = null; } else code = []; continue; }
    if (code) { code.push(l); continue; }
    const h = l.match(/^\s*#{1,4}\s+(.*)$/), li = l.match(/^\s*(?:[-*•]|\d+[.)])\s+(.*)$/);
    if (h) { flush(); out.push({ k: "h", t: h[1] }); } else if (li) { flush(); out.push({ k: "li", t: l.trim() }); } else if (l.trim()) para.push(l.trim()); else flush();
  }
  flush(); if (code && code.join("").trim()) out.push({ k: "code", t: code.join("\n").trim() });
  return <div className="space-y-1.5">{out.map((b, i) => b.k === "code" ? <div key={i} data-aicmd className="rounded-lg overflow-hidden my-2" style={{ border: `1px solid ${P.line}` }}>
      <pre className="m-0 px-2.5 py-2 mono text-[12px] whitespace-pre-wrap break-all" style={{ background: "#0d1013", color: "#A5F3FC" }}>{b.t}</pre>
      <div className="flex flex-wrap items-center gap-1.5 px-2 py-1.5" style={{ background: "#151a1f" }}>
        {!b.t.includes("\n") && <button type="button" data-put onClick={() => put(b.t)} title="Types the command in the terminal. It runs when you press Enter." className="inline-flex items-center gap-1 h-6 px-2 rounded text-[11px] font-semibold" style={{ background: "#2FB36D", color: "#06140c" }}><Play className="w-3 h-3" />Put in terminal</button>}
        <button type="button" onClick={() => copy(b.t)} className="inline-flex items-center gap-1 h-6 px-2 rounded text-[11px] bg-slate-700 text-slate-100"><Copy className="w-3 h-3" />Copy</button>
        <button type="button" onClick={() => explain(b.t)} className="h-6 px-2 rounded text-[11px] bg-slate-700 text-slate-100">Explain</button>
        {b.t.includes("\n") && <span className="text-[10.5px]" style={{ color: P.muted }}>Several lines: copy them, or use Snippets to send them.</span>}</div></div>
    : b.k === "h" ? <div key={i} className="font-semibold text-white pt-1.5">{inline(b.t)}</div>
    : b.k === "li" ? <div key={i} className="pl-1">{inline(b.t)}</div> : <p key={i} className="m-0">{inline(b.t)}</p>)}</div>;
}

// The panel. context() is read at each question; put(command) types a command in the terminal; api gets ask(), so the
// terminal can ask too (Ask AI why, Explain).
export function AskAiPanel({ context, put, setNote, onClose, openSettings, api, device, run, selection, host }: { context: () => AiContext; put: (c: string) => void; setNote: (s: string) => void; onClose: () => void; openSettings?: () => void; api?: { current: AskApi | null }; device?: boolean;
  run?: (cmd: string) => Promise<string>; selection?: () => string; host?: string }) {
  const [mode, setMode] = useState<"ask" | "agent">("ask");
  const [msgs, setMsgs] = useState<Msg[]>([]), [busy, setBusy] = useState(false), [q, setQ] = useState(""), endR = useRef<HTMLDivElement>(null), msgsR = useRef(msgs); msgsR.current = msgs;
  useEffect(() => { if (endR.current) endR.current.scrollIntoView({ block: "end" }); }, [msgs]);
  const busyR = useRef(false);
  const ask = async (question: string) => { const qq = String(question || "").trim(); if (!qq || busyR.current) return; setQ("");
    const before = msgsR.current.slice(-6), now: Msg[] = [...msgsR.current, { who: "me", text: qq }]; setMsgs([...now, { who: "ai", text: "" }]);
    if (!aiReady()) { setMsgs([...now, { who: "ai", text: aiWhyNot(), err: true }]); return; }
    const c = context(), known = device ? await deviceFacts(host || "", c.screen) : "";
    const prompt = `You are helping someone at ${c.where}, inside NetConfig (a network tools app). Many users are new to IT.${known ? `\nWhat NetConfig knows about this device (true; write commands for exactly this model and software):\n${known}` : ""}${c.failed ? `\nThe last command that seems to have failed: ${c.failed}` : ""}

What the terminal shows now (the last part, oldest first):
<terminal>
${c.screen.slice(-6000) || "(nothing yet)"}
</terminal>
${before.length ? `\nEarlier in this conversation:\n${before.map(m => `${m.who === "me" ? "User" : "You"}: ${m.text.slice(0, 1500)}`).join("\n")}\n` : ""}
The user asks: ${qq}

Answer in plain, short sentences, in Markdown. Lead with the answer. Give each command on its own in a fenced code block, written for ${c.forWhat}, one command per block, so the user can put it in the terminal. Use numbered steps only when there are several. Say what a good result looks like. Warn first before any command that changes or deletes something, restarts something, or needs administrator rights${device ? ", and say how to save the configuration when a change should last" : ""}. Never invent a command or an option.`;
    busyR.current = true; setBusy(true);
    try { const text = await askAi(prompt, (t) => setMsgs([...now, { who: "ai", text: t }])); setMsgs([...now, { who: "ai", text }]); }
    catch (e: any) { setMsgs([...now, { who: "ai", text: (e && e.message) || "The AI couldn't answer.", err: e && e.code !== "stopped" }]); }
    finally { busyR.current = false; setBusy(false); } };
  const failed = context().failed;
  const explainSel = () => { const t = selection ? String(selection() || "").trim() : ""; if (!t) return setNote("Select some text in the terminal first, then press Explain selection."); setMode("ask"); ask(`Explain this, from the terminal, in plain words: what it means, and anything that looks wrong:\n\n${maskSecrets(t).slice(0, 4000)}`); };
  if (api) api.current = { ask, explainSel };
  const chips: [string, string][] = [["Explain the last output", "Explain the last output."], ["Why did this fail?", failed ? `Why did "${failed}" fail, and how do I fix it?` : "Why did the last command fail, and how do I fix it?"],
    ["Suggest the next step", "What should I check or do next?"], device ? ["Check this device", "Give me the commands to check this device's health: interfaces, errors, VLANs, CPU and logs."] : ["Write a script", "Write a short script for this shell that does what I'm doing here. Ask me what it should do if it isn't clear."]];
  return <aside data-aipanel aria-label="Ask AI" className="w-[380px] shrink-0 flex flex-col text-[12.5px] leading-relaxed" style={{ background: "#121519", borderLeft: `1px solid ${P.line}`, color: "#cbd5e1" }}>
    <div className="flex items-center gap-2 px-3.5 py-2.5" style={{ borderBottom: `1px solid ${P.line}` }}><Sparkles className="w-4 h-4" style={{ color: AI_C }} /><b className="text-white text-[13.5px]">Ask AI</b>
      {run && <span className="inline-flex rounded-md overflow-hidden text-[11px]" role="tablist" style={{ border: `1px solid ${P.line}` }}>{(["ask", "agent"] as const).map(m =>
        <button key={m} type="button" role="tab" data-aimode={m} aria-selected={mode === m} onClick={() => setMode(m)} className="px-2 h-6" style={mode === m ? { background: "#5b21b6", color: "#fff" } : { color: "#cbd5e1" }}>{m === "ask" ? "Ask" : "Agent"}</button>)}</span>}
      <span className="text-[11px]" style={{ color: P.muted }}>{aiName()} · sees this terminal</span>
      {msgs.length > 0 && <button type="button" onClick={() => setMsgs([])} className="ml-auto text-[11px] text-slate-400 hover:text-white">New chat</button>}
      <button type="button" aria-label="Close Ask AI" onClick={onClose} className={`${msgs.length ? "" : "ml-auto "}text-slate-400 hover:text-white`}><X className="w-4 h-4" /></button></div>
    {mode === "agent" && run ? <Agent run={run} context={context} host={host || ""} setNote={setNote} /> : <>
    <div className="px-3.5 pt-3 flex flex-wrap gap-1.5">{chips.map(([l, p]) =>
      <button key={l} type="button" data-aichip={l} disabled={busy} onClick={() => ask(p)} className="px-2.5 py-1 rounded-full text-[11.5px] disabled:opacity-50" style={{ color: "#e9d5ff", background: "rgba(167,139,250,.12)", border: "1px solid rgba(167,139,250,.3)" }}>{l}</button>)}
      {selection && <button type="button" data-aichip="Explain selection" disabled={busy} onClick={explainSel} title="Select text in the terminal, then press this (Ctrl+Shift+E)" className="px-2.5 py-1 rounded-full text-[11.5px] disabled:opacity-50" style={{ color: "#e9d5ff", background: "rgba(167,139,250,.12)", border: "1px solid rgba(167,139,250,.3)" }}>Explain selection</button>}</div>
    <div className="flex-1 min-h-0 overflow-y-auto px-3.5 py-2 space-y-3" data-aimsgs>
      {!msgs.length && <p className="m-0 text-[12px]" style={{ color: P.muted }}>Ask about what is on the terminal, or what you want to do, in plain words. Commands come with <b className="text-slate-200">Put in terminal</b>: it types the command, and nothing runs until you press Enter.</p>}
      {msgs.map((m, i) => m.who === "me" ? <div key={i} className="ml-10 px-3 py-2 rounded-xl text-slate-100" style={{ background: "#1f2937" }}>{m.text}</div>
        : <div key={i} data-aianswer>{m.err ? <div className="text-red-300">{m.text}{!aiReady() && openSettings && <div><button type="button" onClick={openSettings} className="mt-2 inline-flex items-center gap-1 h-7 px-2.5 rounded bg-slate-700 text-slate-100 text-[12px]"><Settings className="w-3.5 h-3.5" />Open Settings</button></div>}</div>
          : m.text ? <Answer text={m.text} put={put} copy={(c) => { navigator.clipboard && navigator.clipboard.writeText(c); setNote("Copied."); }} explain={(c) => ask(`Explain this command: ${c}`)} /> : <span style={{ color: P.muted }}>Thinking…</span>}</div>)}
      <div ref={endR} /></div>
    <form className="px-3 py-2.5" style={{ borderTop: `1px solid ${P.line}` }} onSubmit={(e) => { e.preventDefault(); ask(q); }}>
      <div className="flex items-center gap-2 h-10 px-2.5 rounded-lg" style={{ background: "#0d1013", border: `1px solid ${P.line}` }}>
        <input aria-label="Ask the AI" data-aiask className="flex-1 min-w-0 bg-transparent border-0 outline-none text-[12.5px] text-slate-100" value={q} onChange={(e) => setQ(e.target.value)} placeholder={device ? 'Ask in plain words, e.g. "why is port 5 down?"' : 'Ask in plain words, e.g. "what is using port 443?"'} />
        {busy ? <button type="button" aria-label="Stop" onClick={() => stopAi()} className="text-slate-300 hover:text-white"><Square className="w-4 h-4" /></button> : <button type="submit" aria-label="Ask" style={{ color: AI_C }}><Send className="w-4 h-4" /></button>}</div>
      <p className="m-0 mt-1.5 text-[10.5px]" style={{ color: P.muted }}>Uses the AI chosen in Settings › AI Config. Only the terminal's text and your question are sent; passwords typed at a prompt aren't shown, so they never are.</p></form></>}
  </aside>;
}

// The Ask AI button for a terminal's header.
export const AskAiButton = ({ on, toggle, small }: { on: boolean; toggle: () => void; small?: boolean }) =>
  <button type="button" data-askai onClick={toggle} className={`inline-flex items-center gap-1.5 rounded-md ${small ? "h-6 px-2 text-[10.5px]" : "h-7 px-2.5 text-[12px]"}`} style={on ? { background: "#5b21b6", border: "1px solid #8b5cf6", color: "#fff" } : { background: "rgba(167,139,250,.14)", border: "1px solid rgba(167,139,250,.4)", color: "#e9d5ff" }}><Sparkles className={small ? "w-3 h-3" : "w-3.5 h-3.5"} />Ask AI</button>;

// What NetConfig knows about the device at this address (Devices and the facts kept in AI change jobs), and what the
// terminal itself shows (a show version on screen counts), for the AI.
export async function deviceFacts(host: string, screen = ""): Promise<string> {
  let kept: any = null;
  try { const devs = (await S.db.collection(COL.devices).get()).docs.map((d: any) => ({ id: d.id, ...d.data() })), d = devs.find((x: any) => host && x.ip === host);
    if (d) { const f = await S.db.doc(`${COL.facts}/${d.id}`).get(); kept = f.exists ? f.data() : null; if (!hasFacts(kept)) kept = { ...(kept || {}), model: d.model, version: d.firmware, os: kept && kept.os, sources: ["Devices"] }; } } catch (e) {}
  const seen = parseFacts(screen.slice(-20000));
  return [hasFacts(kept) ? factsText(kept) : "", hasFacts(seen) ? `From the terminal now:\n${factsText(seen)}` : ""].filter(Boolean).join("\n");
}

// ---- Agent mode (the market report's Must 4, 21 Dec 2026) ----
// The person says the goal; the AI asks for one command at a time, written for this device's own CLI. Each command
// waits for the person's Run: nothing runs by itself. A command that changes the config (or anything typed while the
// device is in configuration mode) needs "Allow config changes" ticked first, and a risky one (reload, erase,
// shutdown…) a second press. The output goes back to the AI, which asks for the next command or says it's done.
// Every command sent is in the audit log, marked "AI agent".
type Step = { cmd: string; why: string; out?: string; status: "proposed" | "ran" | "skipped" };
const MAX_STEPS = 12;
export function parseNext(t: string): { cmd?: string; why?: string; done?: string } {
  const s = String(t || "").replace(/\r/g, "");
  const done = s.match(/^\s*DONE:\s*([\s\S]*)$/m); 
  const next = s.match(/^\s*NEXT:\s*`{0,3}([^\n`]+?)`{0,3}\s*$/m), why = s.match(/^\s*WHY:\s*(.+)$/m);
  if (next && next[1].trim()) return { cmd: next[1].trim(), why: why ? why[1].trim() : "" };
  if (done) return { done: done[1].trim() };
  const code = s.match(/```[^\n]*\n([^\n]+)\n/); if (code) return { cmd: code[1].trim(), why: s.replace(/```[\s\S]*?```/g, "").trim().slice(0, 300) };
  return { done: s.trim() };
}
function Agent({ run, context, host, setNote }: { run: (cmd: string) => Promise<string>; context: () => AiContext; host: string; setNote: (s: string) => void }) {
  const [goal, setGoal] = useState(""), [g, setG] = useState(""), [steps, setSteps] = useState<Step[]>([]), [done, setDone] = useState(""), [busy, setBusy] = useState(""), [allow, setAllow] = useState(false), [sure, setSure] = useState(false), [edit, setEdit] = useState("");
  const stepsR = useRef(steps); stepsR.current = steps; const endR = useRef<HTMLDivElement>(null);
  useEffect(() => { if (endR.current) endR.current.scrollIntoView({ block: "end" }); }, [steps, done, busy]);
  const pending = steps.length && steps[steps.length - 1].status === "proposed" ? steps[steps.length - 1] : null;
  useEffect(() => { setEdit(pending ? pending.cmd : ""); setSure(false); }, [pending && pending.cmd, steps.length]);
  const next = async (goalNow = g, all = stepsR.current) => {
    if (!aiReady()) { setDone(aiWhyNot()); return; }
    if (all.filter(x => x.status === "ran").length >= MAX_STEPS) { setDone(`${MAX_STEPS} commands so far. Press Continue to let the agent go on, or Stop.`); return; }
    const c = context(), known = await deviceFacts(host, c.screen);
    setBusy(`${aiName()} is choosing the next command…`);
    try { const r = await askAi(`You are a careful network engineer driving ${c.where} for a person, one command at a time. The person approves each command before it runs.
${known ? `What NetConfig knows about the device (true):\n${known}\n` : ""}Write every command for ${c.forWhat}.
The person's goal: ${goalNow}

What the terminal shows now (the last part):
<terminal>
${maskSecrets(c.screen).slice(-5000) || "(nothing yet)"}
</terminal>
${all.length ? `Commands so far:\n${all.map((x, i) => `${i + 1}. ${x.cmd} (${x.status})${x.out ? `\n${maskSecrets(x.out).slice(-1500)}` : ""}`).join("\n")}\n` : ""}
Rules: prefer commands that only read (show, display, get, print) until you know enough. Never repeat a command whose output you already have. Only propose a change when the goal needs it, and then the smallest one. Never propose reload, erase, or anything that could cut the person's own connection unless the goal is exactly that. Never invent a command.
Answer with exactly one of these, and nothing else:
NEXT: <one command, on one line>
WHY: <one short sentence: what it shows or does>
or, when the goal is reached or can't be reached:
DONE: <the answer for the person, in plain words, in a few sentences>`);
      const p = parseNext(r);
      if (p.cmd) setSteps(s => [...s, { cmd: p.cmd!, why: p.why || "", status: "proposed" }]); else setDone(p.done || "Done.");
    } catch (e: any) { setDone((e && e.message) || "The AI couldn't answer."); }
    finally { setBusy(""); } };
  const start = () => { const q = goal.trim(); if (!q) return; setG(q); setGoal(""); setSteps([]); setDone(""); next(q, []); };
  const cmd = edit.trim(), k = kindOf(cmd), changing = changes(cmd) || (inConfigMode(context().screen.slice(-300)) && k !== "read");
  const blocked = changing && !allow;
  const go = async () => { if (!pending || !cmd || blocked) return; if (k === "risky" && !sure) { setSure(true); return; }
    setBusy(`Running ${cmd}…`); let out = "";
    try { out = await run(cmd); } catch (e: any) { setBusy(""); setNote((e && e.message) || "The command couldn't be sent."); return; }
    const all = [...stepsR.current.slice(0, -1), { ...pending, cmd, out, status: "ran" as const }]; setSteps(all); setBusy(""); next(g, all); };
  const skip = () => { if (!pending) return; const all = [...stepsR.current.slice(0, -1), { ...pending, status: "skipped" as const, out: "(the person skipped this; propose something else)" }]; setSteps(all); next(g, all); };
  const stop = () => { stopAi(); setBusy(""); setDone("Stopped."); setSteps(s => s.filter(x => x.status !== "proposed")); };
  const chip = (t: string, c: string) => <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold" style={{ color: c, border: `1px solid ${c}55` }}>{t}</span>;
  return <div className="flex-1 min-h-0 flex flex-col" data-agent>
    <div className="flex-1 min-h-0 overflow-y-auto px-3.5 py-2 space-y-2.5">
      {!g && <p className="m-0 text-[12px]" style={{ color: P.muted }}>Say what you want to find out or fix. The agent asks for one command at a time, written for this device, and <b className="text-slate-200">nothing runs until you press Run</b>. Commands that change the config need <b className="text-slate-200">Allow config changes</b>.</p>}
      {g && <div className="px-3 py-2 rounded-xl text-slate-100" style={{ background: "#1f2937" }} data-agentgoal><Bot className="inline w-3.5 h-3.5 mr-1" style={{ color: AI_C }} />{g}</div>}
      {steps.map((x, i) => <div key={i} data-agentstep={x.status} className="rounded-lg overflow-hidden" style={{ border: `1px solid ${P.line}`, opacity: x.status === "skipped" ? 0.55 : 1 }}>
        <div className="flex items-center gap-1.5 px-2 py-1 text-[11px]" style={{ background: "#151a1f" }}><span style={{ color: P.muted }}>{i + 1}.</span>
          {x.status === "proposed" ? <input aria-label="The next command" data-agentcmd className="flex-1 min-w-0 bg-transparent mono text-[12px] text-cyan-200 outline-none" value={edit} onChange={(e) => setEdit(e.target.value)} /> : <code className="flex-1 mono text-[12px] text-cyan-200 break-all">{x.cmd}</code>}
          {(() => { const kk = kindOf(x.status === "proposed" ? edit : x.cmd); return kk === "read" ? chip("reads", "#60A5FA") : kk === "risky" ? chip("risky", "#F87171") : kk === "mode" ? chip("mode", "#94A3B8") : chip("changes config", "#FBBF24"); })()}
          {x.status === "skipped" && chip("skipped", "#94A3B8")}</div>
        {x.why && <p className="m-0 px-2.5 py-1 text-[11.5px]" style={{ color: P.muted }}>{x.why}</p>}
        {x.out && x.status === "ran" && <pre className="m-0 px-2.5 py-1.5 mono text-[11px] whitespace-pre-wrap max-h-40 overflow-y-auto" style={{ background: "#0d1013", color: "#cbd5e1" }}>{x.out.slice(-3000)}</pre>}
        {x.status === "proposed" && <div className="px-2 py-1.5 space-y-1.5" style={{ background: "#151a1f" }}>
          {blocked && <p className="m-0 text-[11px] text-amber-300 flex gap-1" data-agentguard><ShieldAlert className="w-3.5 h-3.5 shrink-0" />This changes the device's config{inConfigMode(context().screen.slice(-300)) ? " (the device is in configuration mode)" : ""}. Tick Allow config changes below to run it, or Skip.</p>}
          {k === "risky" && sure && <p className="m-0 text-[11px] text-red-300">Risky: it can restart the device, erase something or cut your connection. Press Run again to send it.</p>}
          <div className="flex flex-wrap gap-1.5"><button type="button" data-agentrun disabled={!!busy || blocked || !cmd} onClick={go} className="inline-flex items-center gap-1 h-6 px-2 rounded text-[11px] font-semibold disabled:opacity-40" style={{ background: k === "risky" ? "#DC2626" : "#2FB36D", color: "#06140c" }}><Play className="w-3 h-3" />{k === "risky" && sure ? "Run it anyway" : "Run"}</button>
            <button type="button" data-agentskip disabled={!!busy} onClick={skip} className="inline-flex items-center gap-1 h-6 px-2 rounded text-[11px] bg-slate-700 text-slate-100"><SkipForward className="w-3 h-3" />Skip, suggest another</button></div></div>}</div>)}
      {busy && <p className="m-0 text-[12px]" style={{ color: P.muted }}>{busy}</p>}
      {done && <div data-agentdone className="rounded-lg px-3 py-2 text-slate-100 whitespace-pre-wrap" style={{ background: "rgba(167,139,250,.10)", border: "1px solid rgba(167,139,250,.3)" }}>{done}
        {/Continue/.test(done) && <button type="button" className="mt-2 block h-6 px-2 rounded text-[11px] bg-slate-700" onClick={() => { setDone(""); next(g, stepsR.current.map(x => ({ ...x }))); }}>Continue</button>}</div>}
      <div ref={endR} /></div>
    <div className="px-3 py-2.5 space-y-1.5" style={{ borderTop: `1px solid ${P.line}` }}>
      <label className="flex items-center gap-2 text-[11.5px]"><input type="checkbox" data-agentallow checked={allow} onChange={(e) => setAllow(e.target.checked)} className="accent-amber-500" />Allow config changes (each one still waits for Run)</label>
      <form onSubmit={(e) => { e.preventDefault(); start(); }} className="flex items-center gap-2 h-10 px-2.5 rounded-lg" style={{ background: "#0d1013", border: `1px solid ${P.line}` }}>
        <input aria-label="The agent's goal" data-agentgoalin className="flex-1 min-w-0 bg-transparent border-0 outline-none text-[12.5px] text-slate-100" value={goal} onChange={(e) => setGoal(e.target.value)} placeholder='A goal, e.g. "why is port Gi1/0/5 down?"' />
        {busy || pending ? <button type="button" aria-label="Stop the agent" onClick={stop} className="text-slate-300 hover:text-white"><Square className="w-4 h-4" /></button> : <button type="submit" aria-label="Start" style={{ color: AI_C }}><Send className="w-4 h-4" /></button>}</form>
      <p className="m-0 text-[10.5px]" style={{ color: P.muted }}>Each command you run is sent as typed and kept in the audit log as "AI agent". Passwords and keys on screen are hidden before the AI sees them.</p></div>
  </div>;
}
