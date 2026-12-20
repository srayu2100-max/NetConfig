import { useEffect, useRef, useState } from "react";
import { Terminal } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import "@xterm/xterm/css/xterm.css";
import { desktopTerm } from "../../lib/desktop";
import { aiReady, aiWhyNot, aiName, askAi, stopAi } from "../../lib/ai";
import { Sparkles, X, Send, Square, Copy, Play, RotateCcw, Settings } from "lucide-react";
import { P } from "../shared";

// A terminal on this computer (owner, 20 Dec 2026: "can add terminal in ?", "and lest AI Assistance helping",
// "terminal with AI"; design approved the same day): PowerShell, Command Prompt, Git Bash or WSL on Windows, zsh or
// bash on a Mac or Linux, in a NetConfig tab. The desktop app runs the shell (electron/localterm.js).
//
// The AI Assistant helps in it three ways, with the AI chosen in Settings › AI Config:
//   - Ask AI opens a panel beside the terminal that reads what is on screen: explain the output, why a command failed,
//     the next step, or any question in plain words. Each command it gives has Put in terminal, which types it; it
//     only runs when the person presses Enter.
//   - When a command fails (an error, a timeout, 100% loss), an "Ask AI why" line appears under the terminal (Ctrl+I).
//   - "# a question" then Tab at the prompt: the AI writes the command on the prompt line and says what it does.
//     Enter runs it, Esc takes it away.
// What goes to the AI is the terminal's text (passwords typed at a prompt are not shown, so never sent) and the question.
const AI_C = "#A78BFA";
const plain = (s: string) => String(s || "").replace(/\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)/g, "").replace(/\x1b\[[0-9;?]*[ -\/]*[@-~]/g, "").replace(/\x1b[()][0-9A-Za-z]/g, "").replace(/\x1b[=>78]/g, "")
  .replace(/\r+\n/g, "\n").replace(/[^\n]*\r(?!\n)/g, "").replace(/[\x00-\x08\x0b-\x1f]/g, "");
// Output that means the command didn't work, in the words shells and network commands use.
const FAILED = /not recognized as|command not found|is not recognized|no such file|permission denied|access is denied|request timed out|destination (host|net) unreachable|100% (packet )?loss|could not resolve|unknown host|name or service not known|non-existent domain|can't find|connection refused|timed out|\berror\b|failed|cannot |could not |unable to /i;
const SHELL_WORDS = { pwsh: "PowerShell 7", powershell: "Windows PowerShell 5", cmd: "Windows Command Prompt (cmd.exe)", gitbash: "Git Bash on Windows", wsl: "WSL Linux shell on Windows" };

type Msg = { who: "me" | "ai"; text: string; err?: boolean };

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
  const inline = (s: string) => s.split(/(\*\*[^*]+\*\*|`[^`]+`)/g).map((x, i) => x.startsWith("**") && x.endsWith("**") && x.length > 4 ? <b key={i} className="text-white">{x.slice(2, -2)}</b>
    : x.startsWith("`") && x.endsWith("`") && x.length > 1 ? <code key={i} className="mono px-1 rounded text-[11.5px]" style={{ background: "#0d1013", color: "#A5F3FC" }}>{x.slice(1, -1)}</code> : x);
  return <div className="space-y-1.5">{out.map((b, i) => b.k === "code" ? <div key={i} data-aicmd className="rounded-lg overflow-hidden my-2" style={{ border: `1px solid ${P.line}` }}>
      <pre className="m-0 px-2.5 py-2 mono text-[12px] whitespace-pre-wrap break-all" style={{ background: "#0d1013", color: "#A5F3FC" }}>{b.t}</pre>
      <div className="flex flex-wrap items-center gap-1.5 px-2 py-1.5" style={{ background: "#151a1f" }}>
        {!b.t.includes("\n") && <button type="button" data-put onClick={() => put(b.t)} title="Types the command in the terminal. It runs when you press Enter." className="inline-flex items-center gap-1 h-6 px-2 rounded text-[11px] font-semibold" style={{ background: "#2FB36D", color: "#06140c" }}><Play className="w-3 h-3" />Put in terminal</button>}
        <button type="button" onClick={() => copy(b.t)} className="inline-flex items-center gap-1 h-6 px-2 rounded text-[11px] bg-slate-700 text-slate-100"><Copy className="w-3 h-3" />Copy</button>
        <button type="button" onClick={() => explain(b.t)} className="h-6 px-2 rounded text-[11px] bg-slate-700 text-slate-100">Explain</button>
        {b.t.includes("\n") && <span className="text-[10.5px]" style={{ color: P.muted }}>Several lines: copy them, or save them as a script.</span>}</div></div>
    : b.k === "h" ? <div key={i} className="font-semibold text-white pt-1.5">{inline(b.t)}</div>
    : b.k === "li" ? <div key={i} className="pl-1">{inline(b.t)}</div> : <p key={i} className="m-0">{inline(b.t)}</p>)}</div>;
}

export function LocalTerm({ s, tk, reg, setNote, cfg, onClose, openSettings }) {
  const DT = desktopTerm(), box = useRef<HTMLDivElement>(null), term = useRef<any>(null), fitR = useRef<any>(null), idR = useRef<string | null>(null);
  const [state, setState] = useState<"off" | "starting" | "on" | "ended">("off"), [info, setInfo] = useState<any>(null), [size, setSize] = useState("");
  const [shells, setShells] = useState<any[]>([]), [shell, setShell] = useState<string>(s.shell || ""), [home, setHome] = useState(""), [platform, setPlatform] = useState("");
  const modeR = useRef("pty"), logR = useRef(""), lineR = useRef(""), escR = useRef(0), cmdR = useRef<{ cmd: string; out: string; t: any } | null>(null);
  const [fail, setFail] = useState<{ cmd: string; out: string } | null>(null), [hash, setHash] = useState<{ q: string; cmd?: string; what?: string; busy?: boolean; err?: string } | null>(null), hashR = useRef<any>(null); hashR.current = hash;
  const [aiOpen, setAiOpen] = useState(!!s.aiSide), [msgs, setMsgs] = useState<Msg[]>([]), [busy, setBusy] = useState(false), [q, setQ] = useState(""), endR = useRef<HTMLDivElement>(null);
  const shellName = () => (info && info.shell && info.shell.name) || (shells.find(x => x.id === shell) || {}).name || "Terminal";
  useEffect(() => { if (endR.current) endR.current.scrollIntoView({ block: "end" }); }, [msgs]);

  // What the shell sends: shown, kept (plain text, for the AI), and watched for a command that failed.
  const got = (d: string) => { const t = term.current; if (!t) return; t.write(d); const p = plain(d); logR.current = (logR.current + p).slice(-60000);
    const c = cmdR.current; if (c) { c.out = (c.out + p).slice(-6000); clearTimeout(c.t); c.t = setTimeout(() => { if (cmdR.current !== c) return; cmdR.current = null; const body = c.out.split("\n").slice(1).join("\n");
      if (FAILED.test(body)) setFail({ cmd: c.cmd, out: body.slice(-3000) }); }, 700); } };
  const write = (d: string) => { if (idR.current && DT) DT.write(idR.current, d); };
  // Lines mode (Windows without a pseudo-terminal): the line is edited here and sent with Enter.
  const lineEdit = (d: string) => { const t = term.current;
    for (const ch of d) {
      if (ch === "\r") { const l = lineR.current; lineR.current = ""; t.write("\r\n"); entered(l); write(l + "\r\n"); continue; }
      if (ch === "\x7f" || ch === "\b") { if (lineR.current) { lineR.current = lineR.current.slice(0, -1); t.write("\b \b"); } continue; }
      if (ch === "\x03") { lineR.current = ""; t.write("^C\r\n"); continue; }
      if (ch >= " ") { lineR.current += ch; t.write(ch); } } };
  // The line typed so far, followed from the keys (pseudo-terminal mode), for "# a question" and for what failed.
  const follow = (d: string) => { for (const ch of d) {
    if (escR.current) { if (escR.current === 1 && ch !== "[" && ch !== "O") escR.current = 0; else if (escR.current === 1) escR.current = 2; else if (/[@-~]/.test(ch)) escR.current = 0; continue; }
    if (ch === "\x1b") { escR.current = 1; continue; }
    if (ch === "\r" || ch === "\n") { entered(lineR.current); lineR.current = ""; continue; }
    if (ch === "\x7f" || ch === "\b") { lineR.current = lineR.current.slice(0, -1); continue; }
    if (ch === "\x15" || ch === "\x03") { lineR.current = ""; continue; }
    if (ch >= " ") lineR.current += ch; } };
  const entered = (line: string) => { setFail(null); setHash(null); const l = line.trim(); if (l && !l.startsWith("#")) cmdR.current = { cmd: l, out: "", t: null }; else cmdR.current = null; };
  // Erase what is on the prompt line, then (optionally) type a command there without running it.
  const erase = (n: number) => { if (!n) return; lineR.current = lineR.current.slice(0, Math.max(0, lineR.current.length - n)); if (modeR.current === "lines") term.current.write("\b \b".repeat(n)); else write("\x7f".repeat(n)); };
  const type = (c: string) => { if (modeR.current === "lines") { lineR.current += c; term.current.write(c); } else { write(c); lineR.current += c; } };

  const start = async () => { if (!DT || idR.current || state === "starting") return; const t = term.current; setState("starting"); setFail(null); setHash(null);
    const r = await DT.open({ proto: "local", shell, cwd: s.cwd || "", cols: t.cols, rows: t.rows }, (d) => got(typeof d === "string" ? d : new TextDecoder().decode(d)),
      (end) => { if (!idR.current || idR.current !== (end && end.id)) return; idR.current = null; setState("ended"); t.writeln(`\r\n\x1b[90m[${(end && end.message) || "the shell ended"}. Press Restart to open it again.]\x1b[0m`); });
    if (!r || !r.ok) { setState("ended"); t.writeln(`\x1b[31m[${(r && r.message) || "The terminal couldn't be started."}]\x1b[0m`); return; }
    idR.current = r.id; modeR.current = r.mode || "pty"; setInfo(r); setState("on"); lineR.current = "";
    if (r.mode === "lines") t.writeln(`\x1b[90m[${r.shell.name}: type a command and press Enter. Full-screen programs need the terminal add-on, which this copy of NetConfig doesn't have.]\x1b[0m`);
    DT.resize(r.id, t.cols, t.rows); t.focus(); };
  const stop = () => { const id = idR.current; idR.current = null; if (id && DT) DT.close(id); };
  const restart = () => { stop(); setState("off"); setTimeout(() => startR.current(), 50); };
  const startR = useRef(start); startR.current = start;

  // The AI: the question, with what is on the terminal and the earlier answers.
  const context = () => { const os = platform === "win32" ? "Windows" : platform === "darwin" ? "macOS" : platform === "linux" ? "Linux" : "this computer";
    const sh = (info && info.shell) || {}; return { os, shell: SHELL_WORDS[shell] || sh.name || shellName(), cwd: sh.cwd || home || "" }; };
  const ask = async (question: string) => { const qq = question.trim(); if (!qq || busy) return; setAiOpen(true); setQ("");
    const before = msgs.slice(-6), now: Msg[] = [...msgs, { who: "me", text: qq }]; setMsgs([...now, { who: "ai", text: "" }]);
    if (!aiReady()) { setMsgs([...now, { who: "ai", text: aiWhyNot(), err: true }]); return; }
    const c = context(), screen = logR.current.slice(-6000);
    const prompt = `You are helping someone in a terminal on their own computer, inside NetConfig (a network tools app). Many users are new to IT.
Computer: ${c.os}. Shell: ${c.shell}. The shell started in: ${c.cwd || "the home folder"}.${fail ? `\nThe last command that seems to have failed: ${fail.cmd}` : ""}

What the terminal shows now (the last part, oldest first):
<terminal>
${screen || "(nothing yet)"}
</terminal>
${before.length ? `\nEarlier in this conversation:\n${before.map(m => `${m.who === "me" ? "User" : "You"}: ${m.text.slice(0, 1500)}`).join("\n")}\n` : ""}
The user asks: ${qq}

Answer in plain, short sentences, in Markdown. Lead with the answer. Give each command on its own in a fenced code block, written for ${c.shell} on ${c.os}, one command per block, so the user can put it in the terminal. Use numbered steps only when there are several. Say what a good result looks like. Warn first before any command that changes or deletes something, or needs administrator rights. Never invent a command or an option.`;
    setBusy(true);
    try { const text = await askAi(prompt, (t) => setMsgs([...now, { who: "ai", text: t }])); setMsgs([...now, { who: "ai", text }]); }
    catch (e: any) { setMsgs([...now, { who: "ai", text: (e && e.message) || "The AI couldn't answer.", err: e && e.code !== "stopped" }]); }
    finally { setBusy(false); } };
  const askR = useRef(ask); askR.current = ask;
  const whyFailed = () => { const f = fail; askR.current(f ? `Why did "${f.cmd}" fail, and how do I fix it?` : "Explain the last output."); };
  // "# a question" then Tab: one command for this shell, written on the prompt line.
  const hashAsk = async (line: string) => { const question = line.replace(/^\s*#\s*/, "").trim(); if (!question) return;
    erase(line.length); setHash({ q: question, busy: true });
    if (!aiReady()) { setHash({ q: question, err: aiWhyNot() }); return; }
    const c = context();
    try { const r = await askAi(`Write ONE command for ${c.shell} on ${c.os} that does this: ${question}
The terminal's last lines, for context:
${logR.current.slice(-1500)}
Reply with exactly two lines and nothing else:
COMMAND: the command, on one line
WHAT: what it does, in one short plain sentence`);
      const cmd = (r.match(/COMMAND:\s*`*([^\n`]+)`*/i) || [])[1], what = (r.match(/WHAT:\s*(.+)/i) || [])[1];
      if (!cmd || !idR.current) { setHash({ q: question, err: "The AI didn't give a command. Try saying it another way, or press Ctrl+I to ask in the panel." }); return; }
      type(cmd.trim()); setHash({ q: question, cmd: cmd.trim(), what: (what || "").trim() }); term.current && term.current.focus(); }
    catch (e: any) { setHash({ q: question, err: (e && e.message) || "The AI couldn't answer." }); } };

  useEffect(() => { const t = new Terminal({ fontSize: cfg.fontSize || 13, fontFamily: "JetBrains Mono, Menlo, Consolas, monospace", cursorBlink: true, scrollback: 20000, theme: { background: P.term } }), fit = new FitAddon();
    t.loadAddon(fit); t.open(box.current!); term.current = t; fitR.current = fit;
    const ro = new ResizeObserver(() => { try { fit.fit(); } catch (e) {} setSize(`${t.cols} × ${t.rows}`); if (idR.current && DT) DT.resize(idR.current, t.cols, t.rows); }); ro.observe(box.current!);
    t.onSelectionChange(() => { const x = t.getSelection(); if (x && navigator.clipboard) navigator.clipboard.writeText(x).catch(() => {}); });
    t.attachCustomKeyEventHandler((e) => { if (e.type !== "keydown") return true;
      if (e.ctrlKey && e.shiftKey && e.code === "KeyC") { const x = t.getSelection(); if (x && navigator.clipboard) navigator.clipboard.writeText(x); return false; }
      if (e.ctrlKey && e.shiftKey && e.code === "KeyV") { pasteR.current(); return false; }
      if (e.ctrlKey && !e.shiftKey && !e.altKey && e.code === "KeyI") { e.preventDefault(); whyR.current(); return false; }
      if (e.key === "Tab" && !e.shiftKey && /^\s*#\s*\S/.test(lineR.current)) { e.preventDefault(); hashR2.current(lineR.current); return false; }
      if (e.key === "Escape" && hashR.current && hashR.current.cmd) { e.preventDefault(); const n = hashR.current.cmd.length; if (lineR.current.endsWith(hashR.current.cmd)) erase(n); setHash(null); return false; }
      return true; });
    t.onData((d) => { if (!idR.current) { if (d === "\r" && stateR.current === "ended") restartR.current(); return; } if (modeR.current === "lines") return lineEdit(d); follow(d); write(d); });
    const cm = (e) => { e.preventDefault(); pasteR.current(); }; box.current!.addEventListener("contextmenu", cm);
    DT && DT.shells && DT.shells().then((r) => { if (!r) return; setShells(r.shells || []); setHome(r.home || ""); setPlatform(r.platform || ""); setShell((x) => x && (r.shells || []).some((y) => y.id === x) ? x : ((r.shells || [])[0] || {}).id || ""); }).catch(() => {});
    if (!DT) { t.writeln("\x1b[36mTerminal\x1b[0m: a terminal on this computer needs the NetConfig desktop app (Windows, Mac or Linux)."); }
    reg({ host: "", name: s.name, log: () => logR.current, live: () => !!idR.current, connect: () => startR.current(),
      raw: (d) => write(d), write: (text, _via) => { if (idR.current) { if (modeR.current === "lines") { term.current.write(text + "\r\n"); write(text.replace(/\n/g, "\r\n") + "\r\n"); } else write(text.replace(/\n/g, "\r") + "\r"); } else t.writeln("\r\n[the terminal isn't running: commands weren't sent]"); } });
    const el = box.current!; return () => { ro.disconnect(); el.removeEventListener("contextmenu", cm); stop(); t.dispose(); }; }, []);
  const stateR = useRef(state); stateR.current = state; const restartR = useRef(restart); restartR.current = restart;
  const whyR = useRef(whyFailed); whyR.current = whyFailed; const hashR2 = useRef(hashAsk); hashR2.current = hashAsk;
  // Start once the shells are known (the first one is this computer's usual shell).
  useEffect(() => { if (DT && shell && state === "off") start(); }, [shell, shells.length]);
  useEffect(() => { if (term.current) { try { fitR.current.fit(); } catch (e) {} } }, [aiOpen]);

  const paste = async () => { try { const x = await navigator.clipboard.readText(); if (!x || !idR.current) return; if (modeR.current === "lines") lineEdit(x.replace(/\r?\n/g, "\r")); else { follow(x); write(x); } } catch (e) { setNote("The clipboard couldn't be read."); } };
  const pasteR = useRef(paste); pasteR.current = paste;
  const copy = () => { const x = term.current && term.current.getSelection(); if (x) { navigator.clipboard && navigator.clipboard.writeText(x); setNote("Copied."); } else setNote("Select text in the terminal first, then Copy."); };
  const put = (c: string) => { if (!idR.current) return setNote("The terminal isn't running."); if (lineR.current) erase(lineR.current.length); type(c); term.current.focus(); setNote("The command is in the terminal: press Enter to run it."); };
  const copyText = (c: string) => { navigator.clipboard && navigator.clipboard.writeText(c); setNote("Copied."); };

  const sep = <span className="text-slate-600">·</span>, linkBtn = "text-[12px] text-slate-300 hover:text-white";
  const sh = info && info.shell;
  return <div className="h-full flex min-w-0" data-localterm={s.name}>
    <div className="flex-1 min-w-0 flex flex-col">
      <div className="shrink-0 flex items-center gap-2.5 px-4 py-2 whitespace-nowrap overflow-x-auto mono" style={{ background: "#10151c", borderBottom: `1px solid ${P.line}` }} data-ltbar>
        <span className="w-2 h-2 rounded-full shrink-0" style={{ background: state === "on" ? "#34D399" : state === "starting" ? "#FBBF24" : "#6B7280" }} />
        <b className="text-white text-[13px]">{s.name || shellName()}</b>
        <span data-ltstate className="px-2 py-0.5 rounded text-[11px]" style={state === "on" ? { background: "rgba(52,211,153,.12)", color: "#34D399" } : { background: "#1f2937", color: P.muted }}>{state === "on" ? "Running" : state === "starting" ? "Starting…" : state === "ended" ? "Ended" : "Not started"}</span>
        {sh && <span className="text-[11.5px] truncate max-w-[260px]" style={{ color: P.muted }} title={sh.cwd}>this computer · {sh.cwd}</span>}
        <span className="flex-1" />
        {shells.length > 0 && <label className="text-[11.5px] flex items-center gap-1" style={{ color: P.muted }}>Shell:
          <select aria-label="Shell" data-ltshell className="bg-transparent text-slate-100 text-[11.5px] border-0 outline-none" value={shell} onChange={(e) => { setShell(e.target.value); if (idR.current || state === "ended") { stop(); setState("off"); term.current && term.current.writeln(`\r\n\x1b[90m[switching to ${(shells.find(x => x.id === e.target.value) || {}).name}]\x1b[0m`); } }}>
            {shells.map((x) => <option key={x.id} value={x.id} style={{ background: P.panel }}>{x.name}</option>)}</select></label>}{sep}
        <button type="button" data-askai onClick={() => setAiOpen(o => !o)} className="inline-flex items-center gap-1.5 h-7 px-2.5 rounded-md text-[12px]" style={aiOpen ? { background: "#5b21b6", border: "1px solid #8b5cf6", color: "#fff" } : { background: "rgba(167,139,250,.14)", border: "1px solid rgba(167,139,250,.4)", color: "#e9d5ff" }}><Sparkles className="w-3.5 h-3.5" />Ask AI</button>
        {sep}<button type="button" data-ltcopy onClick={copy} className={linkBtn}>Copy</button>{sep}<button type="button" onClick={paste} className={linkBtn}>Paste</button>{sep}
        <button type="button" data-ltclear onClick={() => { term.current && term.current.clear(); }} className={linkBtn}>Clear</button>{sep}
        {state === "ended" ? <><button type="button" data-ltrestart onClick={restart} className={`${linkBtn} inline-flex items-center gap-1`}><RotateCcw className="w-3 h-3" />Restart</button>{sep}</> : null}
        <button type="button" data-ltclose onClick={() => { stop(); onClose(); }} className={linkBtn}>Close</button>
      </div>
      <div className="flex-1 min-h-[240px] flex flex-col min-w-0" style={{ background: P.term }}>
        <div ref={box} className="flex-1 min-h-0 p-2" />
        {(fail || hash) && <div className="shrink-0 px-3 pb-2">
          {hash ? <div data-hashbar className="inline-flex flex-wrap items-center gap-2 px-2.5 py-1 rounded-md text-[12px]" style={{ background: "rgba(167,139,250,.12)", border: "1px solid rgba(167,139,250,.35)", color: AI_C }}>
              <Sparkles className="w-3.5 h-3.5" />{hash.busy ? <>Writing a command for “{hash.q}”…</> : hash.err ? <span className="text-red-300">{hash.err}</span>
                : <>{hash.what || "The command is on the prompt line."} <b className="text-[#e9d5ff]">Enter</b> runs it · <b className="text-[#e9d5ff]">Esc</b> takes it away · <button type="button" className="underline" onClick={() => ask(`Explain this command: ${hash.cmd}`)}>Explain</button></>}
              {!hash.busy && <button type="button" aria-label="Hide" onClick={() => setHash(null)} className="text-slate-400 hover:text-white"><X className="w-3 h-3" /></button>}</div>
            : fail && <div data-failbar className="inline-flex items-center gap-2 px-2.5 py-1 rounded-md text-[12px]" style={{ background: "rgba(167,139,250,.12)", border: "1px solid rgba(167,139,250,.35)", color: AI_C }}>
              <Sparkles className="w-3.5 h-3.5" />That didn't work. <button type="button" data-askwhy onClick={whyFailed} className="font-semibold text-[#e9d5ff]">Ask AI why</button><span style={{ color: P.muted }}>Ctrl+I</span>
              <button type="button" aria-label="Hide" onClick={() => setFail(null)} className="text-slate-400 hover:text-white"><X className="w-3 h-3" /></button></div>}</div>}
      </div>
      <div className="shrink-0 flex flex-wrap gap-4 px-3 py-1 text-[11px]" style={{ background: P.panel, borderTop: `1px solid ${P.line}`, color: P.muted }} data-ltstatus>
        <span>{sh ? sh.path : shellName()}</span><span>{size}</span>{info && info.mode === "lines" && <span className="text-amber-300">line by line</span>}
        <span>Type <b style={{ color: AI_C }}># a question</b> then Tab to get a command · Ctrl+I asks the AI</span>
        <span className="ml-auto">Select to copy · right-click or Ctrl+Shift+V to paste</span></div>
    </div>
    {aiOpen && <aside data-aipanel aria-label="Ask AI" className="w-[380px] shrink-0 flex flex-col text-[12.5px] leading-relaxed" style={{ background: "#121519", borderLeft: `1px solid ${P.line}`, color: "#cbd5e1" }}>
      <div className="flex items-center gap-2 px-3.5 py-2.5" style={{ borderBottom: `1px solid ${P.line}` }}><Sparkles className="w-4 h-4" style={{ color: AI_C }} /><b className="text-white text-[13.5px]">Ask AI</b>
        <span className="text-[11px]" style={{ color: P.muted }}>{aiName()} · sees this terminal</span>
        {msgs.length > 0 && <button type="button" onClick={() => setMsgs([])} className="ml-auto text-[11px] text-slate-400 hover:text-white">New chat</button>}
        <button type="button" aria-label="Close Ask AI" onClick={() => setAiOpen(false)} className={`${msgs.length ? "" : "ml-auto "}text-slate-400 hover:text-white`}><X className="w-4 h-4" /></button></div>
      <div className="px-3.5 pt-3 flex flex-wrap gap-1.5">{[["Explain the last output", "Explain the last output."], ["Why did this fail?", fail ? `Why did "${fail.cmd}" fail, and how do I fix it?` : "Why did the last command fail, and how do I fix it?"], ["Suggest the next step", "What should I check or do next?"], ["Write a script", "Write a short script for this shell that does what I'm doing here. Ask me what it should do if it isn't clear."]].map(([l, p]) =>
        <button key={l} type="button" data-aichip={l} disabled={busy} onClick={() => ask(p)} className="px-2.5 py-1 rounded-full text-[11.5px] disabled:opacity-50" style={{ color: "#e9d5ff", background: "rgba(167,139,250,.12)", border: "1px solid rgba(167,139,250,.3)" }}>{l}</button>)}</div>
      <div className="flex-1 min-h-0 overflow-y-auto px-3.5 py-2 space-y-3" data-aimsgs>
        {!msgs.length && <p className="m-0 text-[12px]" style={{ color: P.muted }}>Ask about what is on the terminal, or what you want to do, in plain words. Commands come with <b className="text-slate-200">Put in terminal</b>: it types the command, and nothing runs until you press Enter.</p>}
        {msgs.map((m, i) => m.who === "me" ? <div key={i} className="ml-10 px-3 py-2 rounded-xl text-slate-100" style={{ background: "#1f2937" }}>{m.text}</div>
          : <div key={i} data-aianswer>{m.err ? <div className="text-red-300">{m.text}{!aiReady() && openSettings && <div><button type="button" onClick={openSettings} className="mt-2 inline-flex items-center gap-1 h-7 px-2.5 rounded bg-slate-700 text-slate-100 text-[12px]"><Settings className="w-3.5 h-3.5" />Open Settings › AI Config</button></div>}</div>
            : m.text ? <Answer text={m.text} put={put} copy={copyText} explain={(c) => ask(`Explain this command: ${c}`)} /> : <span style={{ color: P.muted }}>Thinking…</span>}</div>)}
        <div ref={endR} /></div>
      <form className="px-3 py-2.5" style={{ borderTop: `1px solid ${P.line}` }} onSubmit={(e) => { e.preventDefault(); ask(q); }}>
        <div className="flex items-center gap-2 h-10 px-2.5 rounded-lg" style={{ background: "#0d1013", border: `1px solid ${P.line}` }}>
          <input aria-label="Ask the AI" data-aiask className="flex-1 min-w-0 bg-transparent border-0 outline-none text-[12.5px] text-slate-100" value={q} onChange={(e) => setQ(e.target.value)} placeholder='Ask in plain words, e.g. "what is using port 443?"' />
          {busy ? <button type="button" aria-label="Stop" onClick={() => stopAi()} className="text-slate-300 hover:text-white"><Square className="w-4 h-4" /></button> : <button type="submit" aria-label="Ask" style={{ color: AI_C }}><Send className="w-4 h-4" /></button>}</div>
        <p className="m-0 mt-1.5 text-[10.5px]" style={{ color: P.muted }}>Uses your Claude key or a local Ollama model (Settings › AI Config). Only the terminal's text and your question are sent; passwords typed at a prompt aren't shown, so they never are.</p></form>
    </aside>}
  </div>;
}
