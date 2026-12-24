import { useEffect, useMemo, useRef, useState } from "react";
import { Terminal } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import "@xterm/xterm/css/xterm.css";
import { desktopTerm } from "../../lib/desktop";
import { aiReady, aiWhyNot, askAi } from "../../lib/ai";
import { Sparkles, X, RotateCcw, Circle } from "lucide-react";
import { useRecorder } from "../recorder";
import { useSuggest } from "../suggest";
import { AskAiPanel, AskAiButton, AI_C, plainText as plain, FAILED, type AskApi } from "./AskAi";
import { P, PWPROMPT } from "../shared";
import { makeHighlighter, optionsFor } from "../highlight";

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
const SHELL_WORDS = { pwsh: "PowerShell 7", powershell: "Windows PowerShell 5", cmd: "Windows Command Prompt (cmd.exe)", gitbash: "Git Bash on Windows", wsl: "WSL Linux shell on Windows" };

export function LocalTerm({ s, tk, reg, setNote, cfg, onClose, openSettings }) {
  const DT = desktopTerm(), box = useRef<HTMLDivElement>(null), term = useRef<any>(null), fitR = useRef<any>(null), idR = useRef<string | null>(null);
  const [state, setState] = useState<"off" | "starting" | "on" | "ended">("off"), [info, setInfo] = useState<any>(null), [size, setSize] = useState("");
  const [shells, setShells] = useState<any[]>([]), [shell, setShell] = useState<string>(s.shell || ""), [home, setHome] = useState(""), [platform, setPlatform] = useState("");
  const gone = useRef(false), modeR = useRef("pty"), logR = useRef(""), lineR = useRef(""), escR = useRef(0), cmdR = useRef<{ cmd: string; out: string; t: any } | null>(null);
  const [fail, setFail] = useState<{ cmd: string; out: string } | null>(null), [hash, setHash] = useState<{ q: string; cmd?: string; what?: string; busy?: boolean; err?: string } | null>(null), hashR = useRef<any>(null); hashR.current = hash;
  const [aiOpen, setAiOpen] = useState(!!s.aiSide), aiApi = useRef<AskApi | null>(null);
  const shellName = () => (info && info.shell && info.shell.name) || (shells.find(x => x.id === shell) || {}).name || "Terminal";

  // Coloured words (../highlight.ts), like a device session: IP addresses in ping and ipconfig, errors, your rules.
  const hl = useMemo(() => makeHighlighter(optionsFor(cfg, s)), [cfg, s.hlSet]), hlR = useRef(hl); hlR.current = hl;
  // Session recording (../recorder.ts), as in a device session.
  const rec1 = useRecorder(() => ({ session: s.name, host: "this computer", proto: "local" }), () => term.current, setNote, setNote), recorder = useRef(rec1); recorder.current = rec1; const cfgR = useRef(cfg); cfgR.current = cfg;
  // What the shell sends: shown, kept (plain text, for the AI), and watched for a command that failed.
  const got = (d: string) => { const t = term.current; if (!t) return; recorder.current.data(d); t.write(hlR.current(d)); const p = plain(d); logR.current = (logR.current + p).slice(-60000);
    const c = cmdR.current; if (c) { c.out = (c.out + p).slice(-6000); clearTimeout(c.t); c.t = setTimeout(() => { if (cmdR.current !== c) return; cmdR.current = null; const body = c.out.split(c.cmd).join("");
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
  const entered = (line: string) => { setFail(null); setHash(null); const l = line.trim(); if (l && !PWPROMPT.test(logR.current.slice(-160))) recorder.current.mark(l); if (l && !l.startsWith("#")) cmdR.current = { cmd: l, out: "", t: null }; else cmdR.current = null; };
  // Erase what is on the prompt line, then (optionally) type a command there without running it.
  const erase = (n: number) => { if (!n) return; lineR.current = lineR.current.slice(0, Math.max(0, lineR.current.length - n)); if (modeR.current === "lines") term.current.write("\b \b".repeat(n)); else write("\x7f".repeat(n)); };
  const type = (c: string) => { if (modeR.current === "lines") { lineR.current += c; term.current.write(c); } else { write(c); lineR.current += c; } };

  const start = async () => { if (!DT || idR.current || state === "starting") return; const t = term.current; setState("starting"); setFail(null); setHash(null);
    const r = await DT.open({ proto: "local", shell, cwd: s.cwd || "", cols: t.cols, rows: t.rows }, (d) => got(typeof d === "string" ? d : new TextDecoder().decode(d)),
      (end) => { if (!idR.current || idR.current !== (end && end.id)) return; idR.current = null; recorder.current.ended(); setState("ended"); t.writeln(`\r\n\x1b[90m[${(end && end.message) || "the shell ended"}. Press Restart to open it again.]\x1b[0m`); });
    if (gone.current) { if (r && r.ok) DT.close(r.id); return; }   // the tab was closed while the shell was starting: end it, or it runs on unseen
    if (!r || !r.ok) { setState("ended"); t.writeln(`\x1b[31m[${(r && r.message) || "The terminal couldn't be started."}]\x1b[0m`); return; }
    idR.current = r.id; modeR.current = r.mode || "pty"; setInfo(r); setState("on"); lineR.current = ""; recorder.current.connected(!!(s.record || cfgR.current.recAuto));
    if (r.mode === "lines") t.writeln(`\x1b[90m[${r.shell.name}: type a command and press Enter. Full-screen programs need the terminal add-on, which this copy of NetConfig doesn't have.]\x1b[0m`);
    DT.resize(r.id, t.cols, t.rows); t.focus(); };
  const stop = () => { const id = idR.current; idR.current = null; recorder.current.ended(); if (id && DT) DT.close(id); };
  const restart = () => { stop(); setState("off"); setTimeout(() => startR.current(), 50); };
  const startR = useRef(start); startR.current = start;

  // The AI: the question, with what is on the terminal and the earlier answers.
  const context = () => { const os = platform === "win32" ? "Windows" : platform === "darwin" ? "macOS" : platform === "linux" ? "Linux" : "this computer";
    const sh = (info && info.shell) || {}; return { os, shell: SHELL_WORDS[shell] || sh.name || shellName(), cwd: sh.cwd || home || "" }; };
  const aiContext = () => { const c = context(); return { where: `a terminal on their own computer (${c.os}, shell ${c.shell}, started in ${c.cwd || "the home folder"})`, forWhat: `${c.shell} on ${c.os}`, screen: logR.current, failed: fail ? fail.cmd : "" }; };
  // Ask in the panel (opening it first, so it is there to answer).
  const ask = (question: string) => { setAiOpen(true); setTimeout(() => aiApi.current && aiApi.current.ask(question), 0); };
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
    const ro = new ResizeObserver(() => { try { fit.fit(); } catch (e) {} setSize(`${t.cols} × ${t.rows}`); if (idR.current && DT) DT.resize(idR.current, t.cols, t.rows); }); ro.observe(box.current!); t.onResize(({ cols, rows }) => recorder.current.size(cols, rows));
    t.onSelectionChange(() => { const x = t.getSelection(); if (x && navigator.clipboard) navigator.clipboard.writeText(x).catch(() => {}); });
    t.attachCustomKeyEventHandler((e) => { if (e.type !== "keydown") return true; if (sugR.current.key(e)) return false;
      if (e.ctrlKey && e.shiftKey && e.code === "KeyC") { const x = t.getSelection(); if (x && navigator.clipboard) navigator.clipboard.writeText(x); return false; }
      if (e.ctrlKey && e.shiftKey && e.code === "KeyV") { pasteR.current(); return false; }
      if (e.ctrlKey && !e.shiftKey && !e.altKey && e.code === "KeyI") { e.preventDefault(); whyR.current(); return false; }
      if (e.key === "Tab" && !e.shiftKey && /^\s*#\s*\S/.test(lineR.current)) { e.preventDefault(); hashR2.current(lineR.current); return false; }
      if (e.key === "Escape" && hashR.current && hashR.current.cmd) { e.preventDefault(); const n = hashR.current.cmd.length; if (lineR.current.endsWith(hashR.current.cmd)) erase(n); setHash(null); return false; }
      return true; });
    const typing = (d: string) => { if (!idR.current) { if (d === "\r" && stateR.current === "ended") restartR.current(); return; } sugR.current.before(d); if (modeR.current === "lines") return lineEdit(d); follow(d); write(d); }; typeR.current = typing; t.onData(typing);
    const cm = (e) => { e.preventDefault(); pasteR.current(); }; box.current!.addEventListener("contextmenu", cm);
    DT && DT.shells && DT.shells().then((r) => { if (!r) return; setShells(r.shells || []); setHome(r.home || ""); setPlatform(r.platform || ""); setShell((x) => x && (r.shells || []).some((y) => y.id === x) ? x : ((r.shells || [])[0] || {}).id || ""); }).catch(() => {});
    if (!DT) { t.writeln("\x1b[36mTerminal\x1b[0m: a terminal on this computer needs the NetConfig desktop app for macOS."); }
    reg({ host: "", name: s.name, log: () => logR.current, live: () => !!idR.current, connect: () => startR.current(),
      raw: (d) => write(d), write: (text, _via) => { if (idR.current) { if (modeR.current === "lines") { term.current.write(text + "\r\n"); write(text.replace(/\n/g, "\r\n") + "\r\n"); } else write(text.replace(/\n/g, "\r") + "\r"); } else t.writeln("\r\n[the terminal isn't running: commands weren't sent]"); } });
    const el = box.current!; return () => { ro.disconnect(); el.removeEventListener("contextmenu", cm); gone.current = true; stop(); t.dispose(); }; }, []);
  // Autocomplete (../suggest.ts): grey text after the cursor.
  const typeR = useRef<any>(() => {}), sugR = useRef<any>(null);
  sugR.current = useSuggest({ term: () => term.current, on: () => !!idR.current, type: (x) => typeR.current(x), cfg, where: `${shellName()} on this computer`, screen: () => logR.current });
  const stateR = useRef(state); stateR.current = state; const restartR = useRef(restart); restartR.current = restart;
  const whyR = useRef(whyFailed); whyR.current = whyFailed; const hashR2 = useRef(hashAsk); hashR2.current = hashAsk;
  // Start once the shells are known (the first one is this computer's usual shell).
  useEffect(() => { if (DT && shell && state === "off") start(); }, [shell, shells.length]);
  useEffect(() => { if (term.current) { try { fitR.current.fit(); } catch (e) {} } }, [aiOpen]);

  const paste = async () => { try { const x = await navigator.clipboard.readText(); if (!x || !idR.current) return; if (modeR.current === "lines") lineEdit(x.replace(/\r?\n/g, "\r")); else { follow(x); write(x); } } catch (e) { setNote("The clipboard couldn't be read."); } };
  const pasteR = useRef(paste); pasteR.current = paste;
  const copy = () => { const x = term.current && term.current.getSelection(); if (x) { navigator.clipboard && navigator.clipboard.writeText(x); setNote("Copied."); } else setNote("Select text in the terminal first, then Copy."); };
  const put = (c: string) => { if (!idR.current) return setNote("The terminal isn't running."); if (lineR.current) erase(lineR.current.length); type(c); term.current.focus(); setNote("The command is in the terminal: press Enter to run it."); };
  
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
        <AskAiButton on={aiOpen} toggle={() => setAiOpen(o => !o)} />
        {rec1.can && <>{sep}{rec1.on ? <button type="button" data-sessrecstop onClick={() => rec1.stop()} title="Press to stop; the recording is in Tools › Session recordings" className="text-[12px] text-red-300 inline-flex items-center gap-1"><Circle className="w-2.5 h-2.5 fill-current animate-pulse" />Recording</button>
          : <button type="button" data-sessrec disabled={state !== "on"} onClick={() => rec1.start()} title="Record what this terminal shows, to play it again" className={`${linkBtn} inline-flex items-center gap-1`}><Circle className="w-2.5 h-2.5 text-red-400 fill-current" />Record</button>}</>}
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
    {aiOpen && <AskAiPanel context={aiContext} selection={() => (term.current ? term.current.getSelection() : "")} put={put} setNote={setNote} onClose={() => setAiOpen(false)} openSettings={openSettings} api={aiApi} />}
  </div>;
}
