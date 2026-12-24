import { useEffect, useMemo, useRef, useState } from "react";
import { Terminal } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import "@xterm/xterm/css/xterm.css";
import { S } from "../../lib/live";
import { saveRdpFile } from "./Rdp";
import * as C from "../nc";
import { serialAllowed } from "../console";
import { desktop, desktopTerm } from "../../lib/desktop";
import { XSend, XRecv, hexLines, parseHex } from "../xmodem";
import { KSend, KRecv } from "../kermit"; import { Trzsz, trzszStart, TRZSZ_ASK, TRZSZ_PICK } from "../trzsz";
import { totp } from "../totp";
import * as Zmodem from "zmodem.js";
import { stamper, findInTerm, pasteRisk } from "./Workbench";
import { makeHighlighter, optionsFor } from "../highlight";
import { Usb, Folder, X, Copy, KeyRound, Plug, Unplug, Monitor, Download } from "lucide-react";
import { AUTO, P, PROTO, PORT, parseJump, loadMacros, saveMacros, PWPROMPT, parseLogon, cmdOf, BLOCKED, getConsole, urlOf } from "../shared";
import { Files } from "./Files";
import { AskAiPanel, AskAiButton, AI_C, plainText, FAILED, type AskApi } from "./AskAi";
import { Sparkles, Circle } from "lucide-react";
import { useSuggest } from "../suggest";
import { useRecorder } from "../recorder";

// ---------- a session tab ----------
// The serial terminal in NetConfig (owner, 17 Nov 2026): the same features as Talio Terminal — port settings, what Enter
// sends, local echo, break, clear, save log, text size, copy on select and paste, and a status line with the time
// connected, bytes in and out and the USB adapter.
// The sign-ins done by this computer's OpenSSH, for the terminal and the audit log.
const AUTHS = { fido: "the security key (FIDO2)", cert: "the SSH certificate", pkcs11: "the smart card (PKCS#11)", kerberos: "Kerberos (GSSAPI)" };
export const EOL = { cr: "\r", crlf: "\r\n", lf: "\n" };
export const fmtB = (n) => n < 1024 ? `${n} B` : n < 1048576 ? `${(n / 1024).toFixed(1)} KB` : `${(n / 1048576).toFixed(1)} MB`;
export const hms = (x) => [Math.floor(x / 3600), Math.floor(x / 60) % 60, x % 60].map(n => String(n).padStart(2, "0")).join(":");
export function Session({ s, tk, bc, reg, vault, vkey, setNote, cfg }) {
  const box = useRef(null), term = useRef(null), fitR = useRef(null), port = useRef(null), writer = useRef(null), [live, setLive] = useState(false), [err, setErr] = useState(""), [baud, setBaud] = useState(Number(s.baud) || cfg.baud || 9600);
  const [opt, setOpt] = useState({ dbits: 8, parity: "none", sbits: 1, flow: "none", eol: "cr", echo: false }), optR = useRef(opt); optR.current = opt;
  const stat = useRef({ inB: 0, outB: 0, since: 0, adapter: "", log: "", tlog: "" }), stampR = useRef(stamper()),
    [pend, setPend] = useState(null), [find, setFind] = useState(null), findRow = useRef(-1), cfgR = useRef(cfg); cfgR.current = cfg;
  // Coloured words (../highlight.ts): the built-in kinds, the session's rule set, and an ad hoc word typed in the
  // Highlight bar (this tab only). A new ad hoc word also recolours what is already on the screen.
  const [adhoc, setAdhoc] = useState<string | null>(null), hl = useMemo(() => makeHighlighter(optionsFor(cfg, s, adhoc || "")), [cfg, s.hlSet, adhoc]), hlR = useRef(hl); hlR.current = hl;
  const repaint = () => { const t = term.current; if (!t || t.buffer.active.type !== "normal") return; const log = stat.current.log.slice(-400000); t.reset(); t.write(hlR.current(log)); };
  useEffect(() => { if (adhoc != null) { const k = setTimeout(repaint, 250); return () => clearTimeout(k); } }, [adhoc]);
  // Session recording (../recorder.ts): what the device shows, with its time, for Tools › Session recordings.
  const rec1 = useRecorder(() => ({ session: s.name, host: s.proto === "serial" ? "console cable" : s.host, proto: s.proto }), () => term.current, (m) => setNote(m), (m) => setErr(m)), recorder = useRef(rec1); recorder.current = rec1;
  const autoRec = () => !!(s.record || cfgR.current.recAuto);
  // Everything the device sends: kept for the log (and the log with the time on each line), shown with coloured words.
  const got = (text) => { recorder.current.data(text); for (const f of [...taps.current]) f(text); tailR.current = (tailR.current + text).slice(-160); stat.current.log += text; stat.current.tlog += stampR.current(text); if (stat.current.log.length > 4e6) stat.current.log = stat.current.log.slice(-3e6); if (stat.current.tlog.length > 5e6) stat.current.tlog = stat.current.tlog.slice(-4e6);
    term.current.write(hlR.current(text)); if (logonR.current) stepLogon(text); watch(text); };
  // Ask AI (owner, 20 Dec 2026: "all AI need to suppoert all session"): the panel beside the terminal, and an "Ask AI
  // why" line when a command's answer looks like an error (% Invalid input, timed out…). Ctrl+I asks.
  const [aiOpen, setAiOpen] = useState(false), aiApi = useRef<AskApi | null>(null), [fail, setFail] = useState<{ cmd: string } | null>(null), failR = useRef(fail); failR.current = fail;
  const cmdR = useRef<any>(null), lineR = useRef(""), escR = useRef(0);
  const watch = (text) => { const c = cmdR.current; if (!c) return; c.out = (c.out + plainText(text)).slice(-4000); clearTimeout(c.t);
    c.t = setTimeout(() => { if (cmdR.current !== c) return; cmdR.current = null; if (FAILED.test(c.out.split(c.cmd).join(""))) setFail({ cmd: c.cmd }); }, 800); };
  const follow = (str) => { for (const ch of str) {
    if (escR.current) { if (escR.current === 1 && ch !== "[" && ch !== "O") escR.current = 0; else if (escR.current === 1) escR.current = 2; else if (/[@-~]/.test(ch)) escR.current = 0; continue; }
    if (ch === "\x1b") { escR.current = 1; continue; }
    if (ch === "\r" || ch === "\n") { const l = lineR.current.trim(); lineR.current = ""; setFail(null); cmdR.current = l && !PWPROMPT.test(tailR.current) ? { cmd: l, out: "", t: null } : null; continue; }
    if (ch === "\x7f" || ch === "\b") { lineR.current = lineR.current.slice(0, -1); continue; }
    if (ch === "\x15" || ch === "\x03") { lineR.current = ""; continue; }
    if (ch >= " ") lineR.current += ch; } };
  // Agent mode (AskAi.tsx): one approved command typed and sent, then what the device answers until it is quiet
  // (--More-- is answered with a space). It goes through out(), so the audit log has it, marked "AI agent".
  const agentRun = async (cmd) => { if (!writer.current) throw { message: "Connect first: the agent sends its commands on this session." };
    if (lineR.current) out("\x15"); const start = stat.current.log.length; out(cmd + EOL[optR.current.eol], { via: "AI agent" }); let len = -1, still = 0; const t0 = Date.now();
    while (Date.now() - t0 < 60000) { await new Promise(r => setTimeout(r, 250)); const L = stat.current.log;
      if (/(--\s?More\s?--|---- More ----)\s*$/.test(plainText(L.slice(-60)))) { out(" ", { via: "AI agent" }); still = 0; continue; }
      if (L.length === len) { still += 250; if (still >= 1200) break; } else { still = 0; len = L.length; } }
    return plainText(stat.current.log.slice(start)).slice(-8000); };
  const askAi = (q) => { setAiOpen(true); setTimeout(() => aiApi.current && aiApi.current.ask(q), 0); };
  const whyFailed = () => { const f = failR.current; askAi(f ? `Why did "${f.cmd}" fail, and how do I fix it?` : "Explain the last output."); };
  const whyR = useRef(whyFailed); whyR.current = whyFailed;
  const explainR = useRef(() => {}); explainR.current = () => { setAiOpen(true); setTimeout(() => aiApi.current && aiApi.current.explainSel && aiApi.current.explainSel(), 0); };
  const [font, setFont] = useState(cfg.fontSize || 13), [, tick] = useState(0);
  useEffect(() => { if (!live) return; const t = setInterval(() => tick(x => x + 1), 1000); return () => clearInterval(t); }, [live]);
  useEffect(() => { if (term.current) { term.current.options.fontSize = font; try { fitR.current.fit(); } catch (e) {} } }, [font]);
  useEffect(() => { if (term.current) { try { fitR.current.fit(); } catch (e) {} } }, [aiOpen]);
  const serial = s.proto === "serial", cmd = cmdOf(s);
  // The desktop app (lib/desktop.ts) opens SSH and Telnet itself: the session then works in this terminal like the console cable.
  const DT = desktopTerm(), remoteOk = !!DT && (s.proto === "ssh" || s.proto === "telnet"), remote = useRef(null), askR = useRef(null), [keyChanged, setKeyChanged] = useState<string | boolean>(false);
  // The audit log (desktop app): every line sent to the device, with where it came from (typed, broadcast, snippet or
  // Send to console, logon action). A line typed at a password prompt, and passwords from the vault, are logged hidden.
  const AU = desktop() && desktop().audit, auR = useRef({ buf: "", esc: 0, via: "" }), tailR = useRef("");
  const audit = (kind, text, via = "") => { const rid = recorder.current.id(); if (rid && (kind === "command" || kind === "send")) recorder.current.mark(text, via);
    if (AU) AU.add({ ...(rid ? { rec: rid } : {}), kind, session: s.name, host: serial ? `console cable ${baud} baud` : s.host, proto: s.proto, text, via }).catch(() => {}); };
  // Scripts (../script.ts): taps hear what the device sends, lineTaps each line sent and the prompt it was typed at.
  const taps = useRef(new Set<any>()), lineTaps = useRef(new Set<any>()), tapOn = (R, f) => { R.current.add(f); return () => R.current.delete(f); };
  const lineSent = (text, hidden) => { if (!lineTaps.current.size) return; const l = plainText(tailR.current).split("\n").pop(), i = text ? l.lastIndexOf(text) : -1; for (const f of [...lineTaps.current]) f({ text, hidden, prompt: i > 0 ? l.slice(0, i) : l }); };
  const flushLine = (via) => { const A = auR.current, line = A.buf; A.buf = ""; lineSent(PWPROMPT.test(tailR.current) ? "" : line, PWPROMPT.test(tailR.current)); if (!line.trim()) return;
    audit("command", PWPROMPT.test(tailR.current) ? "[hidden: typed at a password prompt]" : line, via || A.via); };
  const feed = (str, via) => { if (!AU && !recorder.current.id() && !lineTaps.current.size) return; const A = auR.current;
    for (const ch of str) {
      if (A.esc) { if (A.esc === 1 && ch !== "[" && ch !== "O") A.esc = 0; else if (A.esc === 1) A.esc = 2; else if (/[@-~]/.test(ch)) A.esc = 0; continue; }
      if (ch === "\x1b") { A.esc = 1; continue; }
      if (ch === "\r" || ch === "\n") { flushLine(via); continue; }
      if (ch === "\x7f" || ch === "\b") { A.buf = A.buf.slice(0, -1); continue; }
      if (ch === "\x15") { A.buf = ""; continue; }
      if (ch === "\x03") { A.buf += "^C"; flushLine(via); continue; }
      if (ch >= " " || ch === "\t") A.buf += ch; } };
  // o.hidden: what to log instead (a password from the vault); o.via: where it came from.
  const out = (str, o: any = {}) => { if (!writer.current) return; const b = new TextEncoder().encode(str); stat.current.outB += b.length;
    // Logged before it is sent: once the device answers, its password prompt is no longer the last thing it said.
    if (o.hidden) { lineSent("", true); audit("send", o.hidden, o.via || ""); } else { feed(str, o.via || ""); follow(str); }
    if (recR.current != null && o.via !== "macro") recR.current += o.hidden ? "{password}\r" : str;
    writer.current.write(b).catch(() => {}); };
  // Macros: Record keeps what is sent (a vault password as {password}); Play sends it again line by line.
  const connR = useRef<any>(null);
  // File transfers (Xmodem, Xmodem-1K, Ymodem, Zmodem, Kermit, trzsz) and the hex view. While a transfer runs, what the device sends
  // goes to it as bytes (the desktop app's binary mode for SSH and Telnet), and typing is held back; Ctrl+C stops it.
  const xferR = useRef<any>(null), [xfer, setXfer] = useState<any>(null), fileIn = useRef<HTMLInputElement>(null), fileFor = useRef(""), zPend = useRef<File[] | null>(null), zsR = useRef<any>(null);
  const [hex, setHex] = useState(false), hexR = useRef(false); hexR.current = hex; const [hexIn, setHexIn] = useState("");
  const rawWrite = (b: Uint8Array) => { stat.current.outB += b.length; if (remote.current) { if (DT.writeBin) DT.writeBin(remote.current, b); } else if (writer.current) writer.current.write(b).catch(() => {}); };
  const binOn = (on) => { if (remote.current && DT && DT.binary) DT.binary(remote.current, on); };
  const xferEnd = (msg, ok = true) => { xferR.current = null; zsR.current = null; zPend.current = null; binOn(false); setXfer(null); if (term.current) term.current.writeln(`\r\n\x1b[${ok ? 32 : 31}m[${msg}]\x1b[0m`); audit("transfer", msg, "file transfer"); setNote(msg); };
  const saveBytes = (name, parts) => { const data = new Blob(parts, { type: "application/octet-stream" }); if (S.downloads) return S.downloads.save({ filename: name, data }).catch(() => {});
    const a = document.createElement("a"); a.href = URL.createObjectURL(data); a.download = name; a.click(); };
  // Serial bytes: to a transfer, or as hex, or as text (and a Zmodem start is noticed in the text).
  const incoming = (value: Uint8Array, dec: TextDecoder) => { if (xferR.current) return xferR.current.feed(value);
    if (hexR.current) { const L = hexLines(value).join("\r\n"); stat.current.log += L + "\n"; term.current.write(`\x1b[36m${L}\x1b[0m\r\n`); return; }
    const text = dec.decode(value, { stream: true }); if (zseen(text)) return; got(text); };
  // A Zmodem start (ZRQINIT from sz, ZRINIT from rz) in the text: the hex header is plain ASCII, but the bytes after it
  // (CR, 0x8A, XON) don't survive as text, so they are put back before the header goes to zmodem.js.
  const zseen = (text: string) => { if (tseen(text)) return true; const m = /\*\*\x18B0[01][0-9a-f]{12}/.exec(text); if (!m) return false;
    zstart(text.slice(0, m.index), Uint8Array.from([...Array.from(m[0], ch => ch.charCodeAt(0)), 0x0d, 0x8a, 0x11])); return true; };
  // trz or tsz started on the device: a button opens the file or folder window, then the trzsz package does the rest.
  const tseen = (text: string) => { const m = trzszStart(text); if (!m) return false; if (m.at) got(text.slice(0, m.at)); binOn(true);
    const x = new Trzsz(rawWrite, m, { bar: (y) => term.current.write(y), text: (y) => { if (y) got(y); }, cols: term.current.cols, done: (no) => no ? xferEnd("The transfer was stopped", false) : xferEnd("The trzsz transfer ended") });
    xferR.current = x; setXfer({ label: TRZSZ_ASK[m.mode], pick: TRZSZ_PICK[m.mode], go: () => { x.start(); setXfer({ label: "trzsz: transferring; Ctrl+C or Stop ends it" }); } }); if (text.length > m.end) got(text.slice(m.end)); return true; };
  const zsend = async (zs, files: File[]) => { zsR.current = zs; try {
      for (const f of files) { setXfer({ label: `Sending ${f.name} (Zmodem)`, done: 0, total: f.size });
        const x = await zs.send_offer({ name: f.name, size: f.size, mtime: new Date(f.lastModified) }); if (!x) { term.current.writeln(`\r\n[the device skipped ${f.name}]`); continue; }
        const buf = new Uint8Array(await f.arrayBuffer()); for (let o = 0; o < buf.length; o += 8192) { const piece = Array.from(buf.subarray(o, o + 8192)); if (o + 8192 >= buf.length) await x.end(piece); else x.send(piece); setXfer({ label: `Sending ${f.name} (Zmodem)`, done: Math.min(buf.length, o + 8192), total: f.size }); await new Promise(r => setTimeout(r, 0)); }
        if (!buf.length) await x.end([]); }
      await zs.close(); xferEnd(`Sent ${files.map(f => f.name).join(", ")} with Zmodem`); } catch (e) { xferEnd(`The Zmodem transfer stopped: ${(e && e.message) || e}`, false); } };
  // Zmodem: the device ran sz (it sends) or rz (it receives); zmodem.js does the protocol.
  const zstart = (before: string, bytes: Uint8Array) => { if (before) got(before); binOn(true);
    const sentry = new (Zmodem as any).Sentry({ to_terminal: (o) => { const t = new TextDecoder().decode(new Uint8Array(o)); if (t) got(t); }, sender: (o) => rawWrite(Uint8Array.from(o)), on_retract: () => { if (!zsR.current) xferEnd("That was not a Zmodem transfer after all", false); },
      on_detect: (det) => { const zs = det.confirm(); zsR.current = zs;
        if (zs.type === "send") { if (zPend.current) zsend(zs, zPend.current); else setXfer({ label: "The device is ready to receive a file (rz)", ask: true }); return; }
        const names = []; zs.on("offer", (o) => { const d = o.get_details(), parts = []; let got = 0; names.push(d.name); setXfer({ label: `Receiving ${d.name} (Zmodem)`, done: 0, total: d.size || 0 });
          o.on("input", (p) => { parts.push(new Uint8Array(p)); got += p.length; setXfer({ label: `Receiving ${d.name} (Zmodem)`, done: got, total: d.size || 0 }); });
          o.accept().then(() => saveBytes(d.name, parts)); });
        zs.on("session_end", () => xferEnd(names.length ? `Received ${names.join(", ")} with Zmodem (in your downloads)` : "The Zmodem transfer ended")); zs.start(); } });
    xferR.current = { feed: (b) => { try { sentry.consume(Array.from(b)); } catch (e) { xferEnd(`The Zmodem transfer stopped: ${(e && e.message) || e}`, false); } },
      cancel: () => { try { zsR.current && zsR.current.abort(); } catch (e) {} xferEnd("The transfer was stopped", false); } };
    setXfer({ label: "Zmodem: starting", done: 0, total: 0 }); xferR.current.feed(bytes); };
  // Transfer menu: send needs a file first; receive starts now.
  const startXfer = (k) => { if (!k || !writer.current) return;
    if (k === "rx") { binOn(true); setXfer({ label: "Receiving with Xmodem: start the send on the device", done: 0, total: 0 });
      xferR.current = new XRecv(rawWrite, { progress: (n) => setXfer({ label: "Receiving with Xmodem", done: n, total: 0 }), done: (e, d) => { if (e) return xferEnd(`The Xmodem receive stopped: ${e}`, false); const n = `${s.name} xmodem ${new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-")}.bin`.replace(/[\\/:*?"<>|]/g, "_"); saveBytes(n, [d]); xferEnd(`Received ${d.length} bytes with Xmodem: ${n} is in your downloads`); } });
      return; }
    if (k === "rk") { binOn(true); setXfer({ label: "Receiving with Kermit: start the send on the device", done: 0, total: 0 }); term.current.writeln("\r\n[Kermit: waiting for the device to send, for example \"kermit -s file\" typed before choosing this]");
      xferR.current = new KRecv(rawWrite, { progress: (n, d, t) => setXfer({ label: `Receiving ${n} (Kermit)`, done: d, total: t }), file: (f) => saveBytes(f.name, [f.data]),
        done: (e, names) => xferEnd(e ? `The Kermit receive stopped: ${e}${names.length ? ` (${names.join(", ")} arrived before that)` : ""}` : names.length ? `Received ${names.join(", ")} with Kermit (in your downloads)` : "The Kermit transfer ended", !e) }); return; }
    if (k === "rz") { term.current.writeln("\r\n[Zmodem: on the device, type sz and the file name; NetConfig saves it in your downloads]"); return; }
    fileFor.current = k; if (fileIn.current) { fileIn.current.value = ""; fileIn.current.click(); } };
  const picked = async (files: File[]) => { const k = fileFor.current; if (!files.length || !writer.current) return;
    if (k === "zs") { zPend.current = files; out("rz\r", { via: "Zmodem send" }); setXfer({ label: `Zmodem: waiting for the device to start rz`, done: 0, total: files[0].size }); return; }
    if (k === "zask") { const zs = zsR.current; if (zs) zsend(zs, files); return; }
    if (k === "k") { const fs = await Promise.all(files.map(async (f) => ({ name: f.name, data: new Uint8Array(await f.arrayBuffer()) })));
      binOn(true); setXfer({ label: `Sending ${fs[0].name} with Kermit: start the receive on the device`, done: 0, total: fs[0].data.length }); term.current.writeln("\r\n[Kermit: waiting for the device to receive, for example \"kermit -r\" or U-Boot's \"loadb\" typed before choosing this]");
      xferR.current = new KSend(rawWrite, fs, { progress: (n, d, t) => setXfer({ label: `Sending ${n} with Kermit`, done: d, total: t }), done: (e) => xferEnd(e ? `The Kermit send stopped: ${e}` : `Sent ${fs.map(f => f.name).join(", ")} with Kermit`, !e) }); return; }
    const f = files[0], data = new Uint8Array(await f.arrayBuffer()), P = { x: "Xmodem", x1k: "Xmodem-1K", y: "Ymodem" }[k];
    binOn(true); setXfer({ label: `Sending ${f.name} with ${P}: start the receive on the device`, done: 0, total: data.length });
    term.current.writeln(`\r\n[${P}: waiting for the device to ask for the file, for example "xmodem -c flash:${f.name}" in ROMMON]`);
    xferR.current = new XSend(rawWrite, { name: f.name, data }, k as any, { progress: (n, t) => setXfer({ label: `Sending ${f.name} with ${P}`, done: n, total: t }),
      done: (e) => xferEnd(e ? `The ${P} send stopped: ${e}` : `Sent ${f.name} (${data.length} bytes) with ${P}`, !e) }); };
  const sendHex = () => { const b = parseHex(hexIn); if (!b) return setErr("Type bytes in hex, for example 1b 5b 41 or 0x0d0a."); setErr(""); rawWrite(b); setHexIn(""); };
  const xferBar = <>
    <input ref={fileIn} type="file" hidden multiple aria-label="File to send" onChange={(e) => picked(Array.from(e.target.files || []))} />
    <select aria-label="Transfer a file" className="nc2-in h-6 rounded px-1 text-[10px]" value="" disabled={!live || !!xfer} onChange={(e) => startXfer(e.target.value)}>
      <option value="">Transfer ▸</option><option value="x">Send with Xmodem</option><option value="x1k">Send with Xmodem-1K</option><option value="y">Send with Ymodem</option><option value="zs">Send with Zmodem (types rz)</option><option value="k">Send with Kermit</option>
      <option value="rx">Receive with Xmodem</option><option value="rz">Receive with Zmodem (sz on the device)</option><option value="rk">Receive with Kermit</option></select></>;
  const xferLine = xfer && <div data-xfer className="flex items-center gap-2 px-2 py-1 text-[11px] bg-slate-800 border-b" style={{ borderColor: "#334155" }}>
    <span className="text-sky-300">{xfer.label}</span>{xfer.total > 0 && <><progress max={xfer.total} value={xfer.done} className="w-40 h-2" /><span className="text-slate-400">{fmtB(xfer.done)} of {fmtB(xfer.total)}</span></>}
    {!xfer.total && xfer.done > 0 && <span className="text-slate-400">{fmtB(xfer.done)}</span>}
    {xfer.go && <button type="button" data-xfergo onClick={xfer.go} className="px-2 py-0.5 rounded bg-blue-600 text-white">{xfer.pick}</button>}
    {xfer.ask && <button type="button" data-xferpick onClick={() => { fileFor.current = "zask"; fileIn.current && fileIn.current.click(); }} className="px-2 py-0.5 rounded bg-blue-600 text-white">Choose the file…</button>}
    <button type="button" data-xferstop onClick={() => xferR.current ? xferR.current.cancel() : xferEnd("The transfer was stopped", false)} className="ml-auto px-2 py-0.5 rounded bg-slate-700">Stop</button></div>;
  const recR = useRef<string | null>(null), [rec, setRec] = useState<null | "on" | "name">(null), [macName, setMacName] = useState(""), [macros, setMacros] = useState(loadMacros);
  useEffect(() => { const f = () => setMacros(loadMacros()); window.addEventListener("nc-macros", f); return () => window.removeEventListener("nc-macros", f); }, []);
  const stopRec = () => { setRec(recR.current && recR.current.trim() ? "name" : null); if (!(recR.current && recR.current.trim())) { recR.current = null; setNote("Nothing was typed: no macro kept."); } };
  const keepMac = () => { const n = macName.trim() || `Macro ${macros.length + 1}`, text = recR.current || ""; recR.current = null; setRec(null); setMacName("");
    const m = [...macros.filter(x => x.name !== n), { name: n, text }]; setMacros(m); saveMacros(m); window.dispatchEvent(new Event("nc-macros")); setNote(`Macro "${n}" is kept. Play it from Macros in any session.`); };
  const playMac = async (name) => { const m = macros.find(x => x.name === name); if (!m || !writer.current) return; const pw = m.text.includes("{password}") ? await secret() : "";
    if (m.text.includes("{password}") && pw == null) return; const parts = m.text.split(/(?<=[\r\n])/);
    for (const part of parts) { if (!writer.current) break; const t = part.split("{password}").join(pw || ""); out(t, part.includes("{password}") ? { hidden: part.split("{password}").join("[hidden]"), via: "macro" } : { via: "macro" }); await new Promise(r => setTimeout(r, Math.max(50, +cfgR.current.pasteDelay || 200))); }
    audit("send", `played macro "${name}"`, "macro"); };
  const recBtn = rec1.can && (rec1.on ? <button type="button" data-sessrecstop onClick={() => rec1.stop()} title="This session is being recorded. Press to stop; the recording is in Tools › Session recordings." className="px-2 py-0.5 rounded text-[10px] bg-red-700 text-white flex items-center gap-1"><Circle className="w-2.5 h-2.5 fill-current animate-pulse" />Recording</button>
    : <button type="button" data-sessrec disabled={!live} onClick={() => rec1.start()} title="Record what this session shows, to play it again as it happened (Tools › Session recordings)" className="px-2 py-0.5 rounded text-[10px] bg-slate-700 disabled:opacity-50 flex items-center gap-1"><Circle className="w-2.5 h-2.5 text-red-400 fill-current" />Record</button>);
  const macroBar = <>{recBtn}{rec == null ? <button type="button" data-rec disabled={!live} onClick={() => { recR.current = ""; setRec("on"); }} title="Record what you type, to play it again later" className="px-2 py-0.5 rounded text-[10px] bg-slate-700 disabled:opacity-50">Record macro</button>
      : rec === "on" ? <button type="button" data-recstop onClick={stopRec} className="px-2 py-0.5 rounded text-[10px] bg-red-700 text-white animate-pulse">■ Stop macro</button>
      : <span className="flex items-center gap-1"><input aria-label="Macro name" autoFocus className="nc2-in h-6 rounded px-1 text-[10px] w-28" value={macName} placeholder="Macro name" onChange={(e) => setMacName(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") keepMac(); }} /><button type="button" data-reckeep onClick={keepMac} className="px-2 py-0.5 rounded text-[10px] bg-blue-600 text-white">Keep</button><button type="button" onClick={() => { recR.current = null; setRec(null); }} className="px-1 text-[10px] text-slate-400">✕</button></span>}
    {macros.length > 0 && <select aria-label="Play a macro" className="nc2-in h-6 rounded px-1 text-[10px]" value="" disabled={!live} onChange={(e) => { if (e.target.value === "__del") return; playMac(e.target.value); }}><option value="">Macros ▸</option>{macros.map(m => <option key={m.name} value={m.name}>▶ {m.name}</option>)}</select>}</>;
  // Several lines, hidden characters or a download run by a shell are shown first; slow consoles get one line at a time.
  const paste = async () => { try { const x = await navigator.clipboard.readText(); if (!x) return; const r = pasteRisk(x); if (r.ask) setPend({ text: x, ...r }); else out(x.replace(/\r?\n/g, EOL[optR.current.eol])); } catch (e) { setNote("The browser didn't allow reading the clipboard."); } };
  const pasteNow = async (slow) => { const p = pend; setPend(null); if (!p || !writer.current) return; const eol = EOL[optR.current.eol];
    if (!slow) { out(p.text.replace(/\r?\n/g, eol)); return; } for (const l of p.lines) { if (!writer.current) break; out(l + eol); await new Promise(r => setTimeout(r, Math.max(20, +cfgR.current.pasteDelay || 200))); } if (term.current) term.current.focus(); };
  useEffect(() => { const t = new Terminal({ fontSize: cfg.fontSize || 13, fontFamily: "JetBrains Mono, Menlo, Consolas, monospace", cursorBlink: true, scrollback: 20000, theme: { background: P.term } }), fit = new FitAddon(); t.loadAddon(fit); t.open(box.current); term.current = t; fitR.current = fit;
    const ro = new ResizeObserver(() => { try { fit.fit(); } catch (e) {} if (remote.current) DT.resize(remote.current, t.cols, t.rows); }); ro.observe(box.current); t.onResize(({ cols, rows }) => recorder.current.size(cols, rows));
    t.onSelectionChange(() => { const x = t.getSelection(); if (x && navigator.clipboard) navigator.clipboard.writeText(x).catch(() => {}); });
    t.attachCustomKeyEventHandler(e => { if (e.type !== "keydown") return true; if (sugR.current.key(e)) return false; if (e.ctrlKey && e.shiftKey && e.code === "KeyC") { const x = t.getSelection(); if (x && navigator.clipboard) navigator.clipboard.writeText(x); return false; } if (e.ctrlKey && e.shiftKey && e.code === "KeyV") { paste(); return false; } if (e.ctrlKey && !e.shiftKey && !e.altKey && e.code === "KeyI") { e.preventDefault(); whyR.current(); return false; } if (e.ctrlKey && e.shiftKey && e.code === "KeyE") { e.preventDefault(); explainR.current(); return false; } return true; });
    const cm = (e) => { if (!writer.current) return; e.preventDefault(); paste(); }; box.current.addEventListener("contextmenu", cm);
    if (serial) t.writeln(`\x1b[33m${s.name}\x1b[0m — console cable. Press Connect USB Hardware and choose the USB serial port.`);
    else if (remoteOk) { t.writeln(`\x1b[36m${s.name}\x1b[0m — ${(PROTO[s.proto] || PROTO.ssh)[0]} to ${s.host}${s.port ? `:${s.port}` : ""}`); t.writeln("Press Connect."); }
    else { t.writeln(`\x1b[36m${s.name}\x1b[0m — ${(PROTO[s.proto] || PROTO.ssh)[0]} to ${s.host}${s.port ? `:${s.port}` : ""}`); t.writeln(""); t.writeln(DT && (s.proto === "ftp" || s.proto === "sftp") ? "Press Open the files to browse, download and upload." : DT ? "The desktop app connects SSH and Telnet itself; it can't open this kind of connection." : "A page inside claude.ai can't open this connection itself."); t.writeln(s.proto === "rdp" ? "Download the .rdp file above, or run this on Windows:" : "Run this in your own terminal:"); t.writeln(""); t.writeln(`  \x1b[32m${cmd}\x1b[0m`); t.writeln(""); t.writeln("Copy command and Copy password are above."); }
    const typing = d => { if (askR.current) { askR.current(d); return; } if (xferR.current) { if (d === "\x03") xferR.current.cancel(); return; } if (!writer.current) return; sugR.current.before(d); if (d === "\r") d = EOL[optR.current.eol]; out(d); if (optR.current.echo) t.write(d.replace(/\r(?!\n)/g, "\r\n"));
      const b = bc && bc.current; if (b && b.on && b.keys.has(tk)) b.send(tk, d); }; typeR.current = typing; t.onData(typing);
    reg({ host: s.host || "", log: () => stat.current.log, raw: (d) => { if (writer.current) out(d, { via: "broadcast" }); }, write: (text, via = "sent from NetConfig") => { if (writer.current) out(text.replace(/\n/g, "\r") + "\r", { via }); else t.writeln("\r\n[not connected: commands weren't sent]"); }, live: () => !!writer.current, name: s.name, tap: (f) => tapOn(taps, f), lines: (f) => tapOn(lineTaps, f), type: (t, via) => { if (writer.current) out(t, { via }); }, password: async (via) => { const p = await secretR.current(); if (!p || !writer.current) return false; out(p + "\r", { hidden: "[hidden: the vault password]", via }); return true; }, connect: () => connR.current && connR.current(), again: () => connR.current && connR.current("once"), drop: () => disconnect() });
    const el = box.current; return () => { ro.disconnect(); el.removeEventListener("contextmenu", cm); disconnect(); t.dispose(); }; }, []);
  // Autocomplete (../suggest.ts): grey text after the cursor.
  const typeR = useRef<any>(() => {}), sugR = useRef<any>(null);
  sugR.current = useSuggest({ term: () => term.current, on: () => !!writer.current && !xferR.current && !askR.current, type: (x) => typeR.current(x), cfg, where: `${serial ? "a console cable session" : `a session (${s.proto})`} to a network device or server`, screen: () => stat.current.log });
  const connect = async () => { setErr("");
    if (!("serial" in navigator)) return setErr("This window can't use a console cable.");
    if (!serialAllowed()) return setErr(BLOCKED);
    try { const p = await (navigator.serial as any).requestPort(); await p.open({ baudRate: baud, dataBits: +opt.dbits, stopBits: +opt.sbits, parity: opt.parity, flowControl: opt.flow }); port.current = p; writer.current = p.writable.getWriter();
      const info = p.getInfo ? p.getInfo() : {}; stat.current = { ...stat.current, since: Date.now(), adapter: info.usbVendorId ? `USB ${info.usbVendorId.toString(16).padStart(4, "0")}:${(info.usbProductId || 0).toString(16).padStart(4, "0")}` : "Serial port" };
      setLive(true); term.current.writeln(`\r\n[connected at ${baud} baud]`); term.current.focus(); startLogon(); recorder.current.connected(autoRec()); audit("connect", `console cable connected at ${baud} baud`);
      (async () => { const dec = new TextDecoder(); while (port.current === p && p.readable) { const r = p.readable.getReader(); port.current.reader = r; try { for (;;) { const { value, done } = await r.read(); if (done) break; stat.current.inB += value.length; incoming(value, dec); } }
        catch (e) { if (port.current === p) term.current.write(`\r\n\x1b[31m[${e && e.name === "BreakError" ? "break received" : e && e.name === "FramingError" ? "framing error: check the speed" : e && e.name === "ParityError" ? "parity error: check the parity" : `read error: ${(e && e.message) || ""}`}]\x1b[0m\r\n`); }
        finally { try { r.releaseLock(); } catch (e) {} } if (!writer.current) break; } })(); }
    catch (e) { setErr(e && e.name === "NotFoundError" ? "No port was chosen." : e && (e.name === "SecurityError" || /permissions policy/i.test(e.message || "")) ? BLOCKED : e && e.name === "InvalidStateError" ? "That port is already open in another program or tab. Close it there first." : (e && e.message) || "The port couldn't be opened."); } };
  const brk = async () => { if (!port.current || !port.current.setSignals) return; try { await port.current.setSignals({ break: true }); await new Promise(r => setTimeout(r, 400)); await port.current.setSignals({ break: false }); term.current.writeln("\r\n[break sent]"); } catch (e) { setErr(`This cable can't send a break: ${(e && e.message) || ""}`); } term.current.focus(); };
  // The log has the time on each line unless Settings says otherwise; passwords typed at a prompt are never shown, so never logged.
  const saveLog = () => { const text = cfgR.current.logTimes !== false ? stat.current.tlog : stat.current.log; if (!text) return setNote("Nothing to save yet: the log keeps what the device sends after you connect.");
    const name = `${s.name} ${new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-")}.log`.replace(/[\\/:*?"<>|]/g, "_"), data = new Blob([text], { type: "text/plain" });
    if (S.downloads) S.downloads.save({ filename: name, data }).then(() => setNote(`${name} is in your downloads.`)).catch(() => {}); else { const a = document.createElement("a"); a.href = URL.createObjectURL(data); a.download = name; a.click(); } };
  const disconnect = async () => { userEnd.current = true; stopRetry(); logonR.current = null; if (remote.current || port.current) audit("disconnect", "Disconnect pressed"); recorder.current.ended(); if (cfgR.current.autoLog && (remote.current || port.current)) saveLog(); if (remote.current) { const id = remote.current; remote.current = null; writer.current = null; try { await DT.close(id); } catch (e) {} if (term.current) term.current.writeln("\r\n[disconnected]"); setLive(false); return; }
    const p = port.current; writer.current && (() => { try { writer.current.releaseLock(); } catch (e) {} })(); writer.current = null; port.current = null;
    try { if (p && p.reader) await p.reader.cancel(); } catch (e) {} try { p && await p.close(); } catch (e) {} if (p && term.current) term.current.writeln("\r\n[disconnected]"); setLive(false); };
  const cred = s.cred && vault && (vault.items || {})[s.cred];
  // A sign-in question after the password (a one-time code, a token): filled from the vault's one-time code key when the
  // session has one, otherwise asked in the terminal.
  const otpCred = s.otpCred && vault && (vault.items || {})[s.otpCred];
  const onPrompt = async (q) => { const t = term.current, out2 = []; if (q && q.instructions) t.writeln(`\r\n${q.instructions}`);
    for (const p of (q && q.prompts) || []) {
      if (otpCred && vkey && /code|otp|token|verification|one.?time/i.test(p.prompt)) { try { const code = await totp(await C.open(vkey, otpCred)); t.writeln(`${p.prompt.trim()} [one-time code filled in from the vault]`); audit("connect", "one-time code from the vault", "sign-in"); out2.push(code); continue; } catch (e) { t.writeln(`\x1b[31m[the one-time code key couldn't be used: ${(e && e.message) || e}]\x1b[0m`); } }
      const a = await ask(p.prompt.replace(/\s*$/, " "), !p.echo); if (a == null) return null; out2.push(a); }
    return out2; };
  const secret = async () => { if (!cred) return null; if (!vkey) { setNote("Unlock the vault first (Vault)."); return null; } try { const pw = await C.open(vkey, cred); recorder.current.hide(pw); return pw; } catch (e) { setNote(C.readNote(e)); return null; } };
  const secretR = useRef(secret); secretR.current = secret;
  // A line typed in the terminal before connecting (user name, password): the password is not shown. Ctrl+C stops.
  const ask = (label, hide) => new Promise<string | null>((res) => { const t = term.current; let buf = ""; t.write(label); t.focus();
    askR.current = (d) => { for (const ch of d) {
      if (ch === "\r" || ch === "\n") { askR.current = null; t.write("\r\n"); res(buf); return; }
      if (ch === "\x03") { askR.current = null; t.write("^C\r\n"); res(null); return; }
      if (ch === "\x7f" || ch === "\b") { if (buf) { buf = buf.slice(0, -1); if (!hide) t.write("\b \b"); } continue; }
      if (ch >= " ") { buf += ch; if (!hide) t.write(ch); } } }; });
  // Logon actions (session setting, one per line "wait for => send"): after connecting, wait for each text from the
  // device, then type the answer. {password} types the session's vault password. A step not seen in 30 s stops them.
  const logonR = useRef(null), [files, setFiles] = useState(false);
  // FTP and SFTP sessions: the desktop app opens the file browser in the tab itself (no terminal needed).
  const fileOnly = !!DT && !!(desktop() && desktop().sftp) && (s.proto === "ftp" || s.proto === "sftp");
  const openFiles = async () => { if (files) return setFiles(false); const t = term.current; let user = s.user || "";
    if (!user) { user = await ask(s.proto === "ftp" ? "login as (anonymous for a public server): " : "login as: ", false); if (!user) return; }
    let password = cred ? await secret() : null; if (password == null && !(s.proto === "ftp" && user === "anonymous")) { password = await ask(`${user}@${s.host}'s password: `, true); if (password == null) return; }
    credsR.current = { user, password: password || "", jump: null, passphrase: "" }; t.writeln(`[opening ${s.proto === "ftp" ? "FTP (FTPS when the server has TLS)" : "SFTP"} on ${s.host}…]`); setFiles(true); };
  const startLogon = () => { const steps = parseLogon(s.logon); if (!steps.length) return; logonR.current = { steps, i: 0, buf: "", at: Date.now() }; term.current.writeln(`[logon actions: ${steps.length} step${steps.length > 1 ? "s" : ""}]`); stepLogon(""); };
  const stepLogon = async (text) => { const L = logonR.current; if (!L) return; L.buf = (L.buf + text).slice(-2000);
    while (L.i < L.steps.length) { const st = L.steps[L.i];
      if (Date.now() - L.at > 30000) { logonR.current = null; term.current.writeln(`\r\n\x1b[33m[logon actions stopped: "${st.wait}" was not seen in 30 seconds]\x1b[0m`); return; }
      if (st.wait && !L.buf.toLowerCase().includes(st.wait.toLowerCase())) return;
      L.i++; L.buf = ""; L.at = Date.now(); let say = st.send;
      if (say.includes("{password}")) { const p = await secret(); if (p == null) { logonR.current = null; term.current.writeln("\r\n\x1b[33m[logon actions stopped: no vault password for {password}]\x1b[0m"); return; } say = say.split("{password}").join(p); }
      out(say + EOL[optR.current.eol], st.send.includes("{password}") ? { hidden: st.send.split("{password}").join("[hidden]"), via: "logon action" } : { via: "logon action" }); }
    logonR.current = null; };
  // Auto-reconnect (session setting): when the link drops (not when you press Disconnect or type exit), connect again
  // with the same sign-in after 3, 6, 12, 24 and 48 seconds.
  const credsR = useRef(null), retryR = useRef({ n: 0, timer: null }), userEnd = useRef(false);
  const stopRetry = () => { if (retryR.current.timer) clearTimeout(retryR.current.timer); retryR.current = { n: 0, timer: null }; };
  // "once": with the user and password typed before, without the tries of Reconnect (the firmware upgrade tries by itself).
  connR.current = remoteOk ? (again: any = false) => connectRemote(again) : null;
  useEffect(() => { if (AUTO.has(tk) && remoteOk) { const t = setTimeout(() => { if (!AUTO.delete(tk)) return; connR.current && connR.current(); }, 300); return () => clearTimeout(t); } }, []);
  // One connection attempt at a time (Save and connect connects by itself; a click on Connect meanwhile is ignored).
  const busyR = useRef(false), [dialing, setDialing] = useState(false);
  const connectRemote = async (again: any = false) => { if (busyR.current) return; busyR.current = true; setDialing(true); try { return await connectRemote0(again); } finally { busyR.current = false; setDialing(false); } };
  const connectRemote0 = async (again: any = false) => { if (!DT || live || askR.current || remote.current) return; setErr(""); setKeyChanged(false); const t = term.current, port = +(s.port || PORT[s.proto]);
    userEnd.current = false; if (!again) stopRetry();
    const auth = s.proto === "ssh" ? (["key", "agent", "fido", "cert", "pkcs11", "kerberos"].includes(s.auth) ? s.auth : "password") : "password", sys = ["fido", "cert", "pkcs11", "kerberos"].includes(auth);
    let user = s.user || "", password = null, jump = null, passphrase = "";
    if (again && credsR.current) ({ user, password, jump, passphrase } = credsR.current);
    else if (s.proto === "ssh") {
      // Jump host (like ssh -J user@bastion:port): its password comes from the vault, or is asked here.
      const jh = parseJump(s.jump); if (s.jump && !jh) { t.writeln("\x1b[31m[The jump host should look like user@bastion or user@bastion:2222.]\x1b[0m"); return; }
      if (jh && auth !== "agent" && !sys) { let jpw = null; const jc = s.jumpCred && vault && (vault.items || {})[s.jumpCred];
        if (jc) { if (!vkey) { setNote("Unlock the vault first (Vault)."); return; } try { jpw = await C.open(vkey, jc); } catch (e) { setNote(C.readNote(e)); } }
        if (jpw == null) { jpw = await ask(`${jh.user}@${jh.host}'s password (jump host): `, true); if (jpw == null) return; }
        jump = { ...jh, password: jpw }; } else if (jh) jump = { ...jh, password: "" };
      if (!user) { user = await ask("login as: ", false); if (!user) return; }
      if (auth === "key") { if (!s.keyPath) { t.writeln("\x1b[31m[Choose the key file in the session settings.]\x1b[0m"); return; } if (cred) passphrase = (await secret()) || ""; }
      else if (auth === "password") { if (cred) password = await secret();
        if (password == null) { password = await ask(`${user}@${s.host}'s password: `, true); if (password == null) return; } } }
    t.writeln(`[connecting to ${s.host}:${port}${jump ? ` through ${jump.host}:${jump.port}` : ""}${auth === "key" ? " with the key file" : auth === "agent" ? " with the SSH agent" : sys ? ` with ${AUTHS[auth]}` : ""}…]`);
    const onEnd = (end) => { if (!remote.current || remote.current !== (end && end.id)) return; audit("disconnect", (end && end.message) || "disconnected"); recorder.current.ended(); remote.current = null; writer.current = null; logonR.current = null; setLive(false); setQuiet("");
      t.writeln(`\r\n[${(end && end.message) || "disconnected"}]`); if (end && end.code === "hostkey_changed") setKeyChanged(end.host || true); if (cfgR.current.autoLog) saveLog();
      if (end && end.lost && s.reconnect && !userEnd.current) retry(); };
    let r = null;
    for (let tries = 0; ; tries++) {
      r = await DT.open({ proto: s.proto, host: s.host, port, user, password, cols: t.cols, rows: t.rows, oldSsh: s.oldSsh !== false, pqOnly: !!s.pqOnly, x11: !!s.x11, display: s.display || "", auth, keyPath: s.keyPath || "", passphrase, certPath: s.certPath || "", pkcs11: s.pkcs11 || "", delegate: !!s.delegate, mosh: !!s.mosh, ...(jump ? { jump } : {}) },
        (data) => { stat.current.inB += data.length; if (typeof data !== "string") { if (xferR.current) xferR.current.feed(data); else got(new TextDecoder().decode(data)); return; }
          if (!xferR.current && zseen(data)) return; got(data); }, onEnd, onPrompt, setQuiet);
      if (r && !r.ok && (r.code === "need_passphrase" || r.code === "bad_passphrase") && tries < 3 && !again) {
        if (r.code === "bad_passphrase") t.writeln("\x1b[31m[That passphrase is not right.]\x1b[0m");
        const pp = await ask(`Passphrase for the key ${String(s.keyPath).split(/[\\/]/).pop()}: `, true); if (pp == null) return; passphrase = pp; continue; }
      break; }
    if (!r || !r.ok) { const m = (r && r.message) || "The connection couldn't be opened."; t.writeln(`\x1b[31m[${m}]\x1b[0m`); setErr(m); if (r && r.code === "hostkey_changed") setKeyChanged(r.host || true);
      if (again === true && r && r.code !== "hostkey_changed") retry(); return; }
    credsR.current = { user, password, jump, passphrase }; recorder.current.hide(password, passphrase, jump && jump.password); retryR.current.n = 0;
    remote.current = r.id; writer.current = { write: async (b) => DT.write(r.id, new TextDecoder().decode(b)), releaseLock() {} };
    stat.current = { ...stat.current, since: Date.now(), adapter: (PROTO[s.proto] || PROTO.ssh)[0] }; setLive(true); DT.resize(r.id, t.cols, t.rows); t.focus(); recorder.current.connected(autoRec()); startLogon();
    audit("connect", `${again ? "reconnected" : "connected"} as ${user || "(no user)"}${auth !== "password" ? ` with ${auth === "key" ? "the key file" : auth === "agent" ? "the SSH agent" : AUTHS[auth]}` : ""}${jump ? ` through ${jump.host}` : ""}`); };
  const [quiet, setQuiet] = useState("");   // Mosh: no answer for some seconds
  const retry = () => { const R = retryR.current; if (R.n >= 5) { term.current.writeln("\x1b[33m[gave up reconnecting after 5 tries; press Connect]\x1b[0m"); stopRetry(); return; }
    const wait = 3000 * 2 ** R.n; R.n++; term.current.writeln(`\x1b[33m[reconnecting in ${wait / 1000} s (try ${R.n} of 5)…]\x1b[0m`);
    R.timer = setTimeout(() => { R.timer = null; if (!userEnd.current) connectRemote(true); }, wait); };
  const trustNewKey = async () => { const k = typeof keyChanged === "string" ? keyChanged : "", i = k.lastIndexOf(":");
    try { if (i > 0) await DT.forgetHost(k.slice(0, i), +k.slice(i + 1)); else await DT.forgetHost(s.host, +(s.port || PORT[s.proto])); } catch (e) {} setKeyChanged(false); term.current.writeln("[the saved key is removed; Connect again to trust the new one]"); };
  const [, I, col] = PROTO[s.proto] || PROTO.ssh;
  return <div className="h-full flex flex-col mono text-xs" data-term={s.name}>
    <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 text-[11px]" style={{ background: P.panel, borderBottom: `1px solid ${P.line}` }}>
      <span style={{ color: col }} className="flex items-center gap-1.5"><I className="w-3.5 h-3.5" />{serial ? `Serial Console Cable (${baud} baud)` : `${s.user ? `${s.user}@` : ""}${s.host}:${s.port || PORT[s.proto]} (${(PROTO[s.proto] || PROTO.ssh)[0]})`}{serial && <span className={live ? "text-emerald-400" : "text-slate-500"}>· {live ? "connected" : "not connected"}</span>}</span>
      <span className="flex flex-wrap items-center justify-end gap-1.5" data-sessbar>
        {(serial || remoteOk) && <AskAiButton small on={aiOpen} toggle={() => setAiOpen(o => !o)} />}
        {serial ? <><select aria-label="Baud rate" className="nc2-in h-6 rounded px-1 text-[10px]" value={baud} onChange={(e) => setBaud(+e.target.value)} disabled={live}>{[1200, 2400, 4800, 9600, 19200, 38400, 57600, 115200, 230400, 460800, 921600].map(b => <option key={b} value={b}>{b}</option>)}</select>
          <select aria-label="Data bits" title="Data bits" className="nc2-in h-6 rounded px-1 text-[10px]" value={opt.dbits} disabled={live} onChange={(e) => setOpt({ ...opt, dbits: +e.target.value })}><option value={8}>8 bits</option><option value={7}>7 bits</option></select>
          <select aria-label="Parity" title="Parity" className="nc2-in h-6 rounded px-1 text-[10px]" value={opt.parity} disabled={live} onChange={(e) => setOpt({ ...opt, parity: e.target.value })}><option value="none">No parity</option><option value="even">Even</option><option value="odd">Odd</option></select>
          <select aria-label="Stop bits" title="Stop bits" className="nc2-in h-6 rounded px-1 text-[10px]" value={opt.sbits} disabled={live} onChange={(e) => setOpt({ ...opt, sbits: +e.target.value })}><option value={1}>1 stop</option><option value={2}>2 stop</option></select>
          <select aria-label="Flow control" title="Flow control" className="nc2-in h-6 rounded px-1 text-[10px]" value={opt.flow} disabled={live} onChange={(e) => setOpt({ ...opt, flow: e.target.value })}><option value="none">No flow</option><option value="hardware">RTS/CTS</option></select>
          <select aria-label="Enter sends" title="What the Enter key sends" className="nc2-in h-6 rounded px-1 text-[10px]" value={opt.eol} onChange={(e) => setOpt({ ...opt, eol: e.target.value })}><option value="cr">Enter: CR</option><option value="crlf">Enter: CR+LF</option><option value="lf">Enter: LF</option></select>
          <label className="flex items-center gap-1 text-[10px] text-slate-400" title="Show what you type, for devices that don't echo"><input type="checkbox" aria-label="Local echo" checked={opt.echo} onChange={(e) => setOpt({ ...opt, echo: e.target.checked })} />Echo</label>
          <label className="flex items-center gap-1 text-[10px] text-slate-400" title="Show what the cable sends as hex bytes, and send bytes in hex"><input type="checkbox" aria-label="Hex view" checked={hex} onChange={(e) => setHex(e.target.checked)} />Hex</label>
          {!live ? <button type="button" data-connect onClick={connect} className="px-2 py-0.5 rounded text-[10px] text-white bg-amber-600 hover:bg-amber-500 flex items-center gap-1"><Usb className="w-3 h-3" />Connect USB Hardware</button> : <button type="button" onClick={disconnect} className="px-2 py-0.5 rounded text-[10px] bg-slate-700 flex items-center gap-1"><Unplug className="w-3 h-3" />Disconnect</button>}
          {!live && !DT && <button type="button" data-console onClick={() => getConsole(s.name, baud, setNote)} title="Connect the console cable" className="px-2 py-0.5 rounded text-[10px] text-white bg-emerald-700 hover:bg-emerald-600 flex items-center gap-1"><Download className="w-3 h-3" />Terminal app</button>}
          {cred && <button type="button" disabled={!live} onClick={async () => { const p = await secret(); if (p && writer.current) out(p + "\r", { hidden: "[hidden: the vault password]", via: "Type password" }); }} className="px-2 py-0.5 rounded text-[10px] bg-slate-700 flex items-center gap-1 disabled:opacity-50"><KeyRound className="w-3 h-3" />Type password</button>}
          <button type="button" data-brk disabled={!live} onClick={brk} title="Send a break (ROMMON, password recovery)" className="px-2 py-0.5 rounded text-[10px] bg-slate-700 disabled:opacity-50">Break</button>
          <button type="button" data-clear onClick={() => { term.current && term.current.clear(); }} className="px-2 py-0.5 rounded text-[10px] bg-slate-700">Clear</button>
          {xferBar}{macroBar}<button type="button" data-find onClick={() => setFind(f => f == null ? "" : null)} className="px-2 py-0.5 rounded text-[10px] bg-slate-700">Find</button>
          <button type="button" data-hlbtn onClick={() => setAdhoc(a => a == null ? "" : null)} title="Mark a word in this session's output (ad hoc highlight)" className={`px-2 py-0.5 rounded text-[10px] ${adhoc != null ? "bg-yellow-500 text-black" : "bg-slate-700"}`}>Highlight</button>
          <button type="button" data-log onClick={saveLog} title="Download everything the device sent" className="px-2 py-0.5 rounded text-[10px] bg-slate-700">Save log</button>
          <button type="button" aria-label="Smaller text" onClick={() => setFont(f => Math.max(9, f - 1))} className="px-1.5 py-0.5 rounded text-[10px] bg-slate-700">A−</button><button type="button" aria-label="Larger text" onClick={() => setFont(f => Math.min(28, f + 1))} className="px-1.5 py-0.5 rounded text-[10px] bg-slate-700">A+</button></>
        : <>{fileOnly && <button type="button" data-connect data-openfiles onClick={openFiles} className="px-2 py-0.5 rounded text-[10px] text-white bg-emerald-600 hover:bg-emerald-500 flex items-center gap-1"><Folder className="w-3 h-3" />{files ? "Close the files" : "Open the files"}</button>}
          {remoteOk && <>{dialing && !live ? <span className="px-2 py-0.5 text-[10px] text-emerald-300" data-dialing>Connecting…</span> : !live ? <button type="button" data-connect onClick={() => connectRemote()} className="px-2 py-0.5 rounded text-[10px] text-white bg-emerald-600 hover:bg-emerald-500 flex items-center gap-1"><Plug className="w-3 h-3" />Connect</button> : <button type="button" onClick={disconnect} className="px-2 py-0.5 rounded text-[10px] bg-slate-700 flex items-center gap-1"><Unplug className="w-3 h-3" />Disconnect</button>}
          {s.proto === "ssh" && desktop() && desktop().sftp && !["fido", "cert", "pkcs11", "kerberos"].includes(s.auth) && <button type="button" data-files disabled={!live && !files} onClick={() => setFiles(f => !f)} title="Browse, download and upload files on the device (SFTP)" className={`px-2 py-0.5 rounded text-[10px] flex items-center gap-1 disabled:opacity-50 ${files ? "bg-blue-600 text-white" : "bg-slate-700"}`}><Folder className="w-3 h-3" />Files</button>}
          {keyChanged && <button type="button" onClick={trustNewKey} title="The device's SSH key is not the one saved before. Only trust it if you know the device was replaced or reset." className="px-2 py-0.5 rounded text-[10px] text-white bg-red-700 hover:bg-red-600">Trust the new key</button>}
          {cred && <button type="button" disabled={!live} onClick={async () => { const p = await secret(); if (p && writer.current) out(p + "\r", { hidden: "[hidden: the vault password]", via: "Type password" }); }} className="px-2 py-0.5 rounded text-[10px] bg-slate-700 flex items-center gap-1 disabled:opacity-50"><KeyRound className="w-3 h-3" />Type password</button>}
          <button type="button" onClick={() => { term.current && term.current.clear(); }} className="px-2 py-0.5 rounded text-[10px] bg-slate-700">Clear</button>
          {!s.mosh && xferBar}{macroBar}<button type="button" data-find onClick={() => setFind(f => f == null ? "" : null)} className="px-2 py-0.5 rounded text-[10px] bg-slate-700">Find</button>
          <button type="button" data-hlbtn onClick={() => setAdhoc(a => a == null ? "" : null)} title="Mark a word in this session's output (ad hoc highlight)" className={`px-2 py-0.5 rounded text-[10px] ${adhoc != null ? "bg-yellow-500 text-black" : "bg-slate-700"}`}>Highlight</button>
          <button type="button" data-log onClick={saveLog} title="Download everything the device sent" className="px-2 py-0.5 rounded text-[10px] bg-slate-700">Save log</button>
          <button type="button" aria-label="Smaller text" onClick={() => setFont(f => Math.max(9, f - 1))} className="px-1.5 py-0.5 rounded text-[10px] bg-slate-700">A−</button><button type="button" aria-label="Larger text" onClick={() => setFont(f => Math.min(28, f + 1))} className="px-1.5 py-0.5 rounded text-[10px] bg-slate-700">A+</button></>}
          {s.proto === "rdp" && desktop() && desktop().rdp && <button type="button" data-connect data-rdpopen onClick={async () => { const r = await desktop().rdp.open({ host: s.host, port: +(s.port || 3389), user: s.user || "", session: s.name }); if (r && r.ok) { setNote(`Remote Desktop to ${s.host} is open in ${r.client}.`); term.current && term.current.writeln(`[Remote Desktop opened in ${r.client}]`); } else setErr((r && r.message) || "Remote Desktop couldn't be opened."); }} className="px-2 py-0.5 rounded text-[10px] text-white bg-emerald-600 hover:bg-emerald-500 flex items-center gap-1"><Monitor className="w-3 h-3" />Open Remote Desktop</button>}
          {s.proto === "rdp" && <button type="button" onClick={() => saveRdpFile(s, setNote)} className="px-2 py-0.5 rounded text-[10px] text-white bg-blue-600 flex items-center gap-1"><Download className="w-3 h-3" />.rdp file</button>}
          {urlOf(s) && <a data-openapp href={urlOf(s)} target="_blank" rel="noopener noreferrer" title={`Opens ${urlOf(s)} in the program this computer uses for ${(PROTO[s.proto] || PROTO.ssh)[0]} (Terminal, PuTTY, FileZilla, WinSCP…)`} className="px-2 py-0.5 rounded text-[10px] text-white bg-emerald-700 hover:bg-emerald-600 flex items-center gap-1"><Plug className="w-3 h-3" />Open in my terminal app</a>}
          <button type="button" onClick={() => { navigator.clipboard && navigator.clipboard.writeText(cmd); setNote("The command is copied."); }} className="px-2 py-0.5 rounded text-[10px] bg-slate-700 flex items-center gap-1"><Copy className="w-3 h-3" />Copy command</button>
          {cred && <button type="button" onClick={async () => { const p = await secret(); if (p) { navigator.clipboard && navigator.clipboard.writeText(p); setNote("The password is copied. Paste it when asked."); } }} className="px-2 py-0.5 rounded text-[10px] bg-slate-700 flex items-center gap-1"><KeyRound className="w-3 h-3" />Copy password</button>}
          <span className="text-slate-500">xterm-256color</span></>}</span>
      {err && <span role="alert" className="w-full text-[11px] font-semibold text-red-400">{err}</span>}
    </div>
    {find != null && <div className="shrink-0 flex items-center gap-2 px-3 py-1 text-[11px]" style={{ background: P.panel, borderBottom: `1px solid ${P.line}` }} data-findbar>
      <input autoFocus aria-label="Find in the scrollback" className="nc2-in rounded px-2 py-0.5 w-56" value={find} placeholder="Find in everything above" onChange={(e) => setFind(e.target.value)}
        onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); setFind(null); return; } if (e.key === "Enter") { const t = term.current, r = findInTerm(t, find, findRow.current < 0 ? t.buffer.active.length : findRow.current, !e.shiftKey); findRow.current = r; if (r < 0) setNote(`"${find}" isn't in this session.`); } }} />
      <span className="text-slate-500">Enter: earlier · Shift+Enter: later</span><button type="button" aria-label="Close find" onClick={() => setFind(null)} className="ml-auto text-slate-400 hover:text-white"><X className="w-3 h-3" /></button></div>}
    {adhoc != null && <div className="shrink-0 flex items-center gap-2 px-3 py-1 text-[11px]" style={{ background: P.panel, borderBottom: `1px solid ${P.line}` }} data-hlbar>
      <span className="text-yellow-300 font-semibold">Highlight</span>
      <input autoFocus aria-label="Highlight in this session" className="nc2-in rounded px-2 py-0.5 w-56" value={adhoc} placeholder="A word, e.g. Gi1/0/24 or 10.20.30.1" onChange={(e) => setAdhoc(e.target.value)} onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); setAdhoc(null); } }} />
      <span className="text-slate-500">Marked in yellow in this tab, on the screen and in what comes next. Your saved rules are in Settings › Terminal › Highlight rules.</span>
      <button type="button" aria-label="Close highlight" onClick={() => setAdhoc(null)} className="ml-auto text-slate-400 hover:text-white"><X className="w-3 h-3" /></button></div>}
    {pend && <div role="alertdialog" aria-label="Paste" data-pastebar className="shrink-0 flex flex-wrap items-center gap-2 px-3 py-1.5 text-[11px]" style={{ background: "#3a2c12", borderBottom: "1px solid #6b4f1a", color: "#ffd48a" }}>
      <b>Paste {pend.lines.length} line{pend.lines.length === 1 ? "" : "s"} into {s.name}?</b>{pend.why && <span className="text-red-300 font-semibold">{pend.why}</span>}
      <span className="truncate max-w-[40%] opacity-80">{pend.lines[0]}{pend.lines.length > 1 ? " …" : ""}</span>
      <span className="ml-auto flex gap-1.5"><button type="button" data-pasteslow onClick={() => pasteNow(true)} className="px-2 py-0.5 rounded bg-amber-500 text-black font-semibold">Paste line by line</button>
        <button type="button" data-pasteall onClick={() => pasteNow(false)} className="px-2 py-0.5 rounded bg-slate-700 text-slate-100">Paste all at once</button><button type="button" onClick={() => setPend(null)} className="px-2 py-0.5 rounded bg-slate-700 text-slate-100">Cancel</button></span></div>}
    {xferLine}
    {serial && hex && <div className="flex items-center gap-2 px-2 py-1 text-[11px] bg-slate-800"><span className="text-cyan-300">Hex view: what the cable sends is shown as bytes.</span>
      <input aria-label="Send hex bytes" className="nc2-in h-6 rounded px-1 mono w-56" value={hexIn} placeholder="Send bytes: 1b 5b 41" onChange={(e) => setHexIn(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") sendHex(); }} />
      <button type="button" data-sendhex disabled={!live} onClick={sendHex} className="px-2 py-0.5 rounded bg-slate-700 disabled:opacity-50">Send</button></div>}
    {quiet && live && <div data-quiet role="status" className="shrink-0 px-3 py-1 text-[11px] text-amber-200" style={{ background: "#3a2c12" }}>{quiet}</div>}
    <div className="flex-1 min-h-[300px] flex min-w-0"><div className="flex-1 min-w-0 flex flex-col" style={{ background: P.term }}><div ref={box} className="flex-1 min-h-0 p-1" />
      {fail && <div className="shrink-0 px-2 pb-1.5"><div data-failbar className="inline-flex items-center gap-2 px-2.5 py-1 rounded-md text-[12px] font-sans" style={{ background: "rgba(167,139,250,.12)", border: "1px solid rgba(167,139,250,.35)", color: AI_C }}>
        <Sparkles className="w-3.5 h-3.5" />The device didn't like that. <button type="button" data-askwhy onClick={whyFailed} className="font-semibold text-[#e9d5ff]">Ask AI why</button><span className="text-slate-400">Ctrl+I</span>
        <button type="button" aria-label="Hide" onClick={() => setFail(null)} className="text-slate-400 hover:text-white"><X className="w-3 h-3" /></button></div></div>}</div>
      {files && <Files key={s.id} name={s.name} setNote={setNote} onClose={() => setFiles(false)} open={() => { const c = credsR.current || {}; return desktop().sftp.open({ session: s.name, host: s.host, port: +(s.port || PORT[s.proto] || 22), user: c.user || s.user, ...(s.proto === "ftp" ? { proto: "ftp" } : {}),
        password: c.password, passphrase: c.passphrase, auth: s.auth || "password", keyPath: s.keyPath || "", oldSsh: s.oldSsh !== false, pqOnly: !!s.pqOnly, ...(c.jump ? { jump: c.jump } : {}) }); }} />}
      {aiOpen && <div className="font-sans flex"><AskAiPanel device setNote={setNote} onClose={() => setAiOpen(false)} api={aiApi} host={serial ? "" : s.host}
        selection={() => (term.current ? term.current.getSelection() : "")} run={agentRun}
        put={(c) => { if (!writer.current) return setNote("Connect first, then put the command in."); if (lineR.current) out("\x15"); out(c, { via: "Ask AI" }); term.current && term.current.focus(); setNote("The command is in the terminal: press Enter to send it to the device."); }}
        context={() => ({ where: serial ? `a console cable session to a network device (${baud} baud)` : `a ${(PROTO[s.proto] || PROTO.ssh)[0]} session to the network device ${s.host}${s.name && s.name !== s.host ? ` ("${s.name}")` : ""}`,
          forWhat: "this device's own command line (work out the brand and its software from the prompt and the output: Cisco IOS or NX-OS, Aruba, HPE, Juniper, Fortinet, MikroTik, Huawei, Ruijie, Linux and so on; if it isn't clear, say which brand you assumed)",
          screen: plainText(stat.current.log), failed: fail ? fail.cmd : "" })} /></div>}</div>
    {(serial || remoteOk) && <div data-tstatus className="shrink-0 flex flex-wrap gap-4 px-3 py-1 text-[11px] text-slate-400" style={{ background: P.panel, borderTop: `1px solid ${P.line}` }}>
      <span className={live ? "text-emerald-400" : ""}>{live ? (serial ? `Connected · ${baud} ${opt.dbits}${opt.parity[0].toUpperCase()}${opt.sbits}${opt.flow === "hardware" ? " RTS/CTS" : ""}` : `Connected · ${(PROTO[s.proto] || PROTO.ssh)[0]} ${s.host}`) : "Not connected"}</span>
      <span>{live ? hms(Math.floor((Date.now() - stat.current.since) / 1000)) : "00:00:00"}</span><span>{fmtB(stat.current.inB)} in · {fmtB(stat.current.outB)} out</span>{live && <span>{stat.current.adapter}</span>}
      <span className="ml-auto">Select to copy · right-click or Ctrl+Shift+V to paste</span></div>}
  </div>;
}
