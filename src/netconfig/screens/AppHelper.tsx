// Ask AI about NetConfig itself (owner, 24 Dec 2026: "AI can ask everything in my app, how to use", "make it scan, advise
// how to use app and feature"). Opens from the floating Ask AI button, over any page. Ask how to do something and the
// answer comes with buttons that open the place; Scan checks how NetConfig is set up and says what to do next and how.
// Scan and the search work without an AI. What is known about the app is in appGuide.ts.
import { useEffect, useRef, useState } from "react";
import { ArrowRight, CircleCheck, Lightbulb, ScanSearch, Send, Sparkles, Square, TriangleAlert, X } from "lucide-react";
import { aiName, aiReady, askAi, stopAi } from "../../lib/ai";
import { P } from "../theme";
import { GUIDE, guidePrompt, nameOf, scan, searchGuide, splitOpen, type Facts, type Topic } from "../appGuide";
import { AI_C, inline } from "./AskAi";
import { askPlace } from "./AskFloat";

export type HelpMsg = { who: "me" | "ai"; text: string; go?: string[]; topics?: Topic[]; scan?: ReturnType<typeof scan>; err?: boolean };
const WIDTH = 400, GRAD = "bg-gradient-to-r from-indigo-600 via-violet-600 to-pink-500";
const THIS_PAGE = "How do I use this page?", SCAN = "Scan my app", ADVICE = "Look at how my NetConfig is set up. What should I do first, and which features would help me most? Tell me how.";
const EXAMPLES = ["How do I connect to a switch?", "How do I back up a config?", "How do I find a device by its MAC?", "How do I send commands to many devices?"];

function Text({ t }: { t: string }) {
  return <div className="space-y-1.5">{t.split("\n").filter(l => l.trim() && !/^\s*```/.test(l)).map((l, i) => { const h = l.match(/^\s*#{1,4}\s+(.*)$/), li = l.match(/^\s*([-*•]|\d+[.)])\s+(.*)$/);
    return h ? <div key={i} className="font-semibold text-white pt-1">{inline(h[1])}</div> : li ? <div key={i} className="flex gap-2"><span className="shrink-0 min-w-4 text-right" style={{ color: AI_C }}>{/\d/.test(li[1]) ? li[1] : "•"}</span><span>{inline(li[2])}</span></div> : <p key={i} className="m-0">{inline(l)}</p>; })}</div>;
}

// chat: kept by the caller, so closing the window doesn't lose the conversation.
export function AppHelper({ goTo, facts, onClose, chat }: { goTo: (go: string) => void; facts: () => Promise<Facts>; onClose: () => void; chat: { current: HelpMsg[] } }) {
  const [msgs, setMsgs] = useState<HelpMsg[]>(chat.current), [busy, setBusy] = useState(false), [q, setQ] = useState(""), endR = useRef<HTMLDivElement>(null), box = useRef<HTMLInputElement>(null), run = useRef(0), [at] = useState(askPlace);
  const show = (m: HelpMsg[]) => { chat.current = m; setMsgs(m); };
  useEffect(() => { if (msgs.length && endR.current) endR.current.scrollIntoView({ block: "start" }); }, [msgs.length]);   // the newest question at the top, so its answer is read from its start
  useEffect(() => { if (box.current) box.current.focus(); return () => { if (run.current) { run.current = 0; stopAi(); } }; }, []);
  const ask = async (question: string) => { const text = question.trim(); if (!text || run.current) return; setQ("");
    const before = chat.current.filter(m => m.text && !m.err).slice(-6), now: HelpMsg[] = [...chat.current, { who: "me", text }];
    if (!aiReady()) { const topics = searchGuide(text); return show([...now, { who: "ai", topics, text: topics.length ? "" : "Nothing in the guide matches those words. Try a simpler word, such as backup, Wi-Fi or password." }]); }
    const id = run.current = Date.now(), mine = () => run.current === id; setBusy(true); show([...now, { who: "ai", text: "" }]);
    try { const f = await facts(), a = splitOpen(await askAi(guidePrompt(text, f, before), (t) => { if (mine()) show([...now, { who: "ai", text: splitOpen(t).text }]); })); if (mine()) show([...now, { who: "ai", ...a }]); }
    catch (e: any) { if (mine()) show([...now, { who: "ai", text: (e && e.message) || "The AI couldn't answer.", err: true }]); else chat.current = now; }
    finally { if (mine()) { run.current = 0; setBusy(false); } } };
  const doScan = async () => { if (run.current) return; const r = scan(await facts()); show([...chat.current, { who: "me", text: SCAN }, { who: "ai", text: "", scan: r }]); };
  const open = (go: string, main = false) => <button key={go} type="button" data-goto={go} onClick={() => goTo(go)} className={`inline-flex items-center gap-1 h-7 px-2.5 rounded-lg text-[12px] font-semibold ${main ? "text-white bg-violet-700 hover:bg-violet-600" : "text-violet-200 hover:text-white"}`} style={main ? undefined : { border: "1px solid rgba(167,139,250,.4)" }}>{`Open ${nameOf(go)}`}<ArrowRight className="w-3 h-3" /></button>;
  const howOf = (go: string) => (GUIDE.find(x => x.go === go) || { how: "" }).how;
  const card = "rounded-xl p-3 space-y-1.5", line = { background: "#0d1013", border: `1px solid ${P.line}` };
  return <aside id="ncfHelper" role="dialog" aria-label="Ask AI about NetConfig" onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); onClose(); } }}
    className="fixed z-[46] flex flex-col rounded-2xl overflow-hidden shadow-2xl text-[13px] leading-relaxed" style={{ width: WIDTH, height: "min(620px, calc(100vh - 80px))", right: `clamp(8px, ${at.right}px, calc(100vw - ${WIDTH + 8}px))`, bottom: `clamp(8px, ${at.bottom}px, calc(100vh - min(620px, 100vh - 80px) - 8px))`, background: "#121519", border: `1px solid ${P.line}`, color: "#cbd5e1" }}>
    <div className={`flex items-center gap-2 px-4 py-3 text-white ${GRAD}`}><Sparkles className="w-4 h-4" /><b className="text-[14px]">Ask AI</b><span className="text-[12px] text-white/90">{aiReady() ? aiName() : "Search the guide"}</span>
      {msgs.length > 0 && !busy && <button type="button" onClick={() => show([])} className="ml-auto text-[12px] text-white/90 hover:text-white underline">New chat</button>}
      <button type="button" aria-label="Close Ask AI" onClick={onClose} className={msgs.length && !busy ? "" : "ml-auto"}><X className="w-4 h-4" /></button></div>
    <div className="flex-1 min-h-0 overflow-y-auto px-4 py-3.5 space-y-3" aria-live="polite">
      {!msgs.length && <><p className="m-0 text-[14px] text-white font-semibold">What do you want to do in NetConfig?</p>
        <button type="button" id="ncfScan" onClick={doScan} className={`${card} w-full text-left hover:brightness-125`} style={{ background: "rgba(167,139,250,.12)", border: "1px solid rgba(167,139,250,.4)" }}><span className="flex items-center gap-2 font-semibold text-white"><ScanSearch className="w-4 h-4" style={{ color: AI_C }} />Scan my app</span><span className="block text-[12.5px]">Checks how NetConfig is set up, and shows which features to use next and how.</span></button>
        <div className="space-y-1.5">{[...(aiReady() ? [THIS_PAGE] : []), ...EXAMPLES].map(x => <button key={x} type="button" data-example onClick={() => ask(x)} className="block w-full text-left px-3 py-2 rounded-lg hover:text-white" style={line}>{x}</button>)}</div></>}
      {msgs.map((m, i) => m.who === "me" ? <div key={i} ref={i === msgs.length - 2 ? endR : undefined} data-notx={[THIS_PAGE, SCAN, ADVICE, ...EXAMPLES].includes(m.text) ? undefined : true} className="w-fit max-w-[85%] scroll-mt-3.5 px-3 py-2 rounded-xl text-slate-100" style={{ background: "#2a2440", marginLeft: "auto" }}>{m.text}</div>
        : <div key={i} data-helpanswer className="space-y-2.5">
          {m.scan ? scanned(m.scan) : m.topics && m.topics.length ? <>{m.topics.map(t => <div key={t.name} className={card} style={line}><div className="font-semibold text-white">{t.name}</div><p className="m-0">{t.how}</p>{open(t.go)}</div>)}</>
            : m.text ? <div className={m.err ? "text-red-300" : ""}><Text t={m.text} /></div> : <span style={{ color: P.muted }}>Thinking…</span>}
          {m.go && m.go.length > 0 && <div className="flex flex-wrap gap-1.5">{m.go.map((g, j) => open(g, !j))}</div>}
          {!m.scan && !aiReady() && i === msgs.length - 1 && <><p className="m-0 text-[12px]" style={{ color: P.muted }}>For answers in your own words, set up the AI.</p>{open("set:ai")}</>}</div>)}
    </div>
    <form className="px-3 py-3 flex items-center gap-2" style={{ borderTop: `1px solid ${P.line}` }} onSubmit={(e) => { e.preventDefault(); ask(q); }}>
      {msgs.length > 0 && <button type="button" title="Scan my app" aria-label="Scan my app" disabled={busy} onClick={doScan} className="w-10 h-10 shrink-0 rounded-lg grid place-items-center disabled:opacity-50" style={line}><ScanSearch className="w-4 h-4" style={{ color: AI_C }} /></button>}
      <div className="flex-1 min-w-0 flex items-center gap-2 h-10 px-3 rounded-lg focus-within:ring-2 focus-within:ring-violet-500" style={line}><input style={{ outline: "none" }} ref={box} id="ncfHelpAsk" aria-label="Ask how to use NetConfig" className="flex-1 min-w-0 bg-transparent border-0 outline-none text-[13px] text-slate-100" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Ask how to use NetConfig" />
        {busy ? <button type="button" aria-label="Stop" onClick={() => stopAi()} className="text-slate-300 hover:text-white"><Square className="w-4 h-4" /></button> : <button type="submit" aria-label="Ask" style={{ color: AI_C }}><Send className="w-4 h-4" /></button>}</div></form>
  </aside>;

  function scanned(r: ReturnType<typeof scan>) {
    return <div className="space-y-2.5" data-scan><p className="m-0 font-semibold text-white">{r.fix.length === 1 ? "1 thing to do" : r.fix.length ? `${r.fix.length} things to do` : "Everything looks good"}</p>
      {r.fix.map(f => <div key={f.title} data-fix={f.go} className={card} style={line}><div className="flex gap-2 font-semibold text-white"><TriangleAlert className="w-4 h-4 shrink-0 mt-0.5 text-amber-400" />{f.title}</div><p className="m-0">{f.why}</p>{f.go !== "sessions" && <p className="m-0" style={{ color: P.muted }}><b className="text-slate-300">How:</b> {howOf(f.go)}</p>}{open(f.go)}</div>)}
      {r.good.length > 0 && <div className="space-y-1">{r.good.map(g => <div key={g} className="flex gap-2"><CircleCheck className="w-4 h-4 shrink-0 mt-0.5 text-emerald-400" />{g}</div>)}</div>}
      {r.tryNext.length > 0 && <><p className="m-0 pt-1 font-semibold text-white">Features to try</p>{r.tryNext.map(t => <div key={t.go} data-try={t.go} className={card} style={line}><div className="flex gap-2 font-semibold text-white"><Lightbulb className="w-4 h-4 shrink-0 mt-0.5" style={{ color: AI_C }} />{t.name}</div><p className="m-0">{t.how}</p>{open(t.go)}</div>)}</>}
      {aiReady() && <button type="button" data-plan disabled={busy} onClick={() => ask(ADVICE)} className={`h-8 px-3 rounded-lg text-white text-[12.5px] font-semibold disabled:opacity-50 ${GRAD}`}>Ask AI for advice</button>}</div>; }
}
