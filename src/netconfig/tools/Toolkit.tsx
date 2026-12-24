// Toolkit screens (owner, 23 Dec 2026: the market report's Should and Nice items for diagnostics and servers):
//   PacketTool   send text or hex over TCP, UDP or TLS and see the answer; or listen on a port (Packet Sender)
//   HttpTool     an HTTP / REST request with headers, body, sign-in and times (Postman for a device's API)
//   FlowTool     NetFlow v5 / v9, IPFIX and sFlow: top talkers, conversations and applications
//   IperfServer  iperf3 -s on this computer, in the Servers tab
// The desktop app does the work (electron/toolkit.js); a web page can't open sockets, so each says so.
import { useEffect, useRef, useState } from "react";
import { Send, Ear, Square, Play, Plus, Trash2, Copy, Globe, Activity, Gauge } from "lucide-react";
import { desktop } from "../../lib/desktop";
import { P, inp, btn } from "../theme";

const TK = () => { const d = desktop(); return d && d.tk ? d.tk : null; };
const muted = { color: "#8a919b" }, panel = "nct-panel rounded-[14px] border border-[#2a2e34] bg-[#1a1d21] p-4", fld = "nc2-in h-10 rounded-[10px] px-3 text-[13px]";
const lab = "flex flex-col gap-1.5 text-[12px]", labC = { color: "#9aa3ad" };
const a = (c, x) => c + Math.round(x * 255).toString(16).padStart(2, "0");
const goStyle = (c) => ({ "--c": c, "--c10": a(c, .1), "--c15": a(c, .15), "--c25": a(c, .25), "--c40": a(c, .4) }) as any;
const copy = (t) => { try { navigator.clipboard.writeText(t); } catch (e) {} };
const fmtB = (n) => n >= 1e12 ? `${(n / 1e12).toFixed(2)} TB` : n >= 1e9 ? `${(n / 1e9).toFixed(2)} GB` : n >= 1e6 ? `${(n / 1e6).toFixed(1)} MB` : n >= 1e3 ? `${(n / 1e3).toFixed(1)} KB` : `${n} B`;
const fmtBps = (n) => n >= 1e9 ? `${(n / 1e9).toFixed(2)} Gbps` : n >= 1e6 ? `${(n / 1e6).toFixed(1)} Mbps` : n >= 1e3 ? `${(n / 1e3).toFixed(0)} kbps` : `${Math.round(n)} bps`;
const NoApp = ({ what }) => <div className={panel} style={muted}>{what} runs in the NetConfig desktop app: a web page can't open network connections of its own.</div>;
function Seg({ value, set, items, c, id = "" }) {
  return <div className="inline-flex gap-1 rounded-xl p-1 border border-[#2a2e34]" role="tablist" id={id} style={{ background: "#181b1f" }}>{items.map(([k, l]) => <button key={k} type="button" role="tab" data-seg={k} aria-selected={value === k} onClick={() => set(k)} className="h-8 px-3 rounded-lg text-[12.5px] font-medium" style={value === k ? { background: a(c, .15), color: "#fff", boxShadow: `inset 0 0 0 1px ${a(c, .45)}` } : { color: "#b9bec6" }}>{l}</button>)}</div>;
}
function Bytes({ x, show }) { return <pre className="mono text-[12px] m-0 whitespace-pre-wrap break-all" style={{ color: "#cbd5e1" }}>{show === "hex" ? x.hex : x.text}</pre>; }

// ======================================================================================================================
// Packet sender and listener
// ======================================================================================================================
const PK_C = "#F472B6", PK_KEY = "netconfig.packet";
const SAMPLES = [["Telnet banner", "tcp", "23", "", "text"], ["HTTP GET", "tcp", "80", "GET / HTTP/1.0\\r\\n\\r\\n", "text"], ["SMTP hello", "tcp", "25", "EHLO netconfig\\r\\n", "text"], ["Syslog test", "udp", "514", "<14>NetConfig test message", "text"], ["DNS query (example.com A)", "udp", "53", "12 34 01 00 00 01 00 00 00 00 00 00 07 65 78 61 6d 70 6c 65 03 63 6f 6d 00 00 01 00 01", "hex"], ["SNMP get sysName (public)", "udp", "161", "30 29 02 01 01 04 06 70 75 62 6c 69 63 a0 1c 02 04 00 00 00 01 02 01 00 02 01 00 30 0e 30 0c 06 08 2b 06 01 02 01 01 05 00 05 00", "hex"]];
export function PacketTool() {
  const T = TK(), saved = (() => { try { return JSON.parse(localStorage.getItem(PK_KEY) || "{}"); } catch (e) { return {}; } })();
  const [mode, setMode] = useState("send"), [f, setF] = useState({ proto: "tcp", host: "", port: "23", data: "", kind: "text", eol: "", wait: "2000", ...saved.f }), [res, setRes] = useState<any[]>([]), [busy, setBusy] = useState(false), [show, setShow] = useState("text");
  const [l, setL] = useState({ proto: "tcp", port: "9000", reply: "", replyKind: "text", replyOn: "data", ...saved.l }), [lid, setLid] = useState(""), [evs, setEvs] = useState<any[]>([]), [err, setErr] = useState("");
  useEffect(() => () => { if (lid && T) T.unlisten(lid); }, [lid]);
  if (!T) return <div className="px-6 pb-6 text-[13px]"><NoApp what="The packet sender" /></div>;
  const keep = (x) => { try { localStorage.setItem(PK_KEY, JSON.stringify({ f, l, ...x })); } catch (e) {} };
  const go = async () => { if (busy) return; setBusy(true); setErr(""); keep({ f }); const r = await T.send({ ...f, port: +f.port, wait: +f.wait }); setBusy(false); if (!r.ok) return setErr(r.message); setRes((x) => [{ at: Date.now(), q: { ...f }, r }, ...x].slice(0, 30)); };
  const start = async () => { setErr(""); keep({ l }); const r = await T.listen({ ...l, port: +l.port }, (e) => setEvs((x) => [e, ...x].slice(0, 500))); if (!r.ok) return setErr(r.message); setLid(r.id); };
  const stop = async () => { if (lid) await T.unlisten(lid); setLid(""); };
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value }), setl = (k) => (e) => setL({ ...l, [k]: e.target.value });
  return <div className="px-6 pb-6 space-y-3 text-[13px]" id="ncfPacket">
    <div className="flex flex-wrap items-center gap-3"><Seg id="ncfPacketMode" value={mode} set={setMode} c={PK_C} items={[["send", "Send"], ["listen", "Listen"]]} /><span style={muted}>{mode === "send" ? "Send text or bytes to a device and see exactly what comes back." : "Open a port on this computer and see what devices send to it."}</span></div>
    {mode === "send" && <>
      <div className={`${panel} flex flex-wrap items-end gap-2.5`}>
        <label className={lab} style={labC}>Protocol<select aria-label="Protocol" className={fld} value={f.proto} onChange={set("proto")}><option value="tcp">TCP</option><option value="udp">UDP</option><option value="tls">TLS</option></select></label>
        <label className={`${lab} flex-1 min-w-[200px]`} style={labC}>Address<input id="ncfPkHost" className={`${fld} mono`} value={f.host} onChange={set("host")} placeholder="10.0.0.1" onKeyDown={(e) => { if (e.key === "Enter") go(); }} /></label>
        <label className={`${lab} w-24`} style={labC}>Port<input id="ncfPkPort" className={`${fld} mono`} value={f.port} onChange={(e) => setF({ ...f, port: e.target.value.replace(/\D/g, "") })} /></label>
        <label className={lab} style={labC}>Wait for answer<select aria-label="Wait" className={fld} value={f.wait} onChange={set("wait")}>{[["500", "0.5 s"], ["2000", "2 s"], ["5000", "5 s"], ["15000", "15 s"]].map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select></label>
        <label className={lab} style={labC}>Examples<select aria-label="Examples" className={fld} value="" onChange={(e) => { const s = SAMPLES[+e.target.value]; if (s) setF({ ...f, proto: s[1], port: s[2], data: s[3], kind: s[4], eol: "" }); }}><option value="">Choose…</option>{SAMPLES.map((s, i) => <option key={i} value={i}>{s[0]}</option>)}</select></label></div>
      <div className={`${panel} space-y-2`}>
        <div className="flex flex-wrap items-center gap-2"><Seg value={f.kind} set={(k) => setF({ ...f, kind: k })} c={PK_C} items={[["text", "Text"], ["hex", "Hex"]]} />
          {f.kind === "text" && <select aria-label="Line ending" className="nc2-in h-8 rounded-md px-2 text-[12px]" value={f.eol} onChange={set("eol")}><option value="">no line ending</option><option value="crlf">add \r\n</option><option value="lf">add \n</option></select>}
          <span style={muted} className="text-[12px]">{f.kind === "text" ? "\\r \\n \\t and \\xNN work in text." : "Pairs of hex digits; spaces and colons are fine."}</span><span className="flex-1" />
          <button type="button" id="ncfPkSend" onClick={go} disabled={busy || !f.host.trim()} title={f.host.trim() ? undefined : "Type the address first"} className="nct-go h-10 px-5 rounded-[10px] inline-flex items-center gap-2" style={goStyle(PK_C)}><Send className="w-4 h-4" />{busy ? "Sending…" : "Send"}</button></div>
        <textarea id="ncfPkData" aria-label="Data to send" className="nc2-in w-full h-24 rounded-[10px] p-3 mono text-[12.5px]" value={f.data} onChange={set("data")} placeholder={f.kind === "hex" ? "48 45 4c 4c 4f" : "show version\\r\\n"} /></div>
      {err && <div className={panel} style={{ color: "#F87171" }}>{err}</div>}
      {res.length > 0 && <div className="flex items-center gap-2"><span className="font-semibold text-slate-100">Answers</span><Seg value={show} set={setShow} c={PK_C} items={[["text", "Text"], ["hex", "Hex"]]} /><span className="flex-1" /><button type="button" className="nc2-btn h-8 px-3 rounded-md text-[12px]" onClick={() => setRes([])}>Clear</button></div>}
      <div className="space-y-2" id="ncfPkResults">{res.map((x, i) => <div key={x.at + "" + i} className={`${panel} space-y-1.5`} data-result={i}>
        <div className="flex flex-wrap gap-3 text-[12px]" style={muted}><span className="mono text-slate-200">{x.q.proto.toUpperCase()} {x.q.host}:{x.q.port}</span><span>{new Date(x.at).toLocaleTimeString()}</span><span>sent {x.r.sent} bytes</span>
          {x.r.connectMs != null && <span>connected in {x.r.connectMs} ms</span>}{x.r.ms != null && <span>answered in {x.r.ms} ms</span>}{x.r.tls && <span>{x.r.tls}{x.r.cert ? ` · ${x.r.cert}` : ""}</span>}{x.r.closedByPeer && <span>the device closed the connection</span>}</div>
        {x.r.replies.length ? x.r.replies.map((y, k) => <div key={k}>{x.r.replies.length > 1 && <div className="text-[11px]" style={muted}>from {y.from}</div>}<Bytes x={y} show={show} /><div className="text-[11px]" style={muted}>{y.size} bytes</div></div>) : <div style={muted}>No answer{x.q.proto === "udp" ? " (UDP has no connection: a device that doesn't answer looks the same as one that isn't there)" : ""}.</div>}</div>)}</div>
    </>}
    {mode === "listen" && <>
      <div className={`${panel} flex flex-wrap items-end gap-2.5`}>
        <label className={lab} style={labC}>Protocol<select aria-label="Listen protocol" className={fld} value={l.proto} disabled={!!lid} onChange={setl("proto")}><option value="tcp">TCP</option><option value="udp">UDP</option><option value="tls">TLS</option></select></label>
        <label className={`${lab} w-28`} style={labC}>Port<input id="ncfPkLPort" className={`${fld} mono`} value={l.port} disabled={!!lid} onChange={(e) => setL({ ...l, port: e.target.value.replace(/\D/g, "") })} /></label>
        <label className={`${lab} flex-1 min-w-[220px]`} style={labC}>Answer with (optional)<input aria-label="Answer with" className={`${fld} mono`} value={l.reply} disabled={!!lid} onChange={setl("reply")} placeholder={l.replyKind === "hex" ? "06" : "OK\\r\\n"} /></label>
        <label className={lab} style={labC}>As<select aria-label="Answer as" className={fld} value={l.replyKind} disabled={!!lid} onChange={setl("replyKind")}><option value="text">Text</option><option value="hex">Hex</option></select></label>
        {l.proto !== "udp" && <label className={lab} style={labC}>When<select aria-label="Answer when" className={fld} value={l.replyOn} disabled={!!lid} onChange={setl("replyOn")}><option value="data">to each message</option><option value="connect">on connect (a banner)</option></select></label>}
        {!lid ? <button type="button" id="ncfPkListen" onClick={start} className="nct-go h-10 px-5 rounded-[10px] inline-flex items-center gap-2" style={goStyle(PK_C)}><Ear className="w-4 h-4" />Listen</button>
          : <button type="button" id="ncfPkStop" onClick={stop} className="h-10 px-5 rounded-[10px] inline-flex items-center gap-2 text-white bg-red-600 hover:bg-red-500"><Square className="w-4 h-4" />Stop</button>}</div>
      {err && <div className={panel} style={{ color: "#F87171" }}>{err}</div>}
      <div className={`${panel} space-y-1`} id="ncfPkEvents"><div className="flex items-center gap-2 mb-1"><span className="font-semibold text-slate-100">{lid ? `Listening on ${l.proto.toUpperCase()} ${l.port}` : "Not listening"}</span><Seg value={show} set={setShow} c={PK_C} items={[["text", "Text"], ["hex", "Hex"]]} /><span className="flex-1" />{evs.length > 0 && <button type="button" className="nc2-btn h-8 px-3 rounded-md text-[12px]" onClick={() => setEvs([])}>Clear</button>}</div>
        {evs.length ? evs.map((e, i) => <div key={i} className="flex gap-2 items-start text-[12px]"><span className="mono w-20 flex-none" style={muted}>{new Date(e.at).toLocaleTimeString()}</span><span className="mono w-40 flex-none text-slate-300">{e.from}</span>
          {e.kind === "data" ? <div className="flex-1 min-w-0"><Bytes x={e} show={show} /></div> : <span style={muted}>{e.kind === "connect" ? "connected" : "closed"}</span>}</div>) : <div style={muted}>{lid ? "Waiting… Point a device here, or use Send from another computer." : "Useful to check a firewall rule, or what a device really sends."}</div>}</div>
    </>}
  </div>;
}

// ======================================================================================================================
// HTTP / REST tester
// ======================================================================================================================
const HT_C = "#38BDF8", HT_KEY = "netconfig.httpTester";
export function HttpTool() {
  const T = TK(), saved = (() => { try { return JSON.parse(localStorage.getItem(HT_KEY) || "{}"); } catch (e) { return {}; } })();
  const [q, setQ] = useState({ method: "GET", url: "", headers: [["Accept", "application/json"]], body: "", auth: "none", user: "", password: "", bearer: "", insecure: true, ...saved }), [r, setR] = useState<any>(null), [busy, setBusy] = useState(false), [tab, setTab] = useState("body"), [hist, setHist] = useState<any[]>(saved.hist || []);
  if (!T) return <div className="px-6 pb-6 text-[13px]"><NoApp what="The HTTP tester" /></div>;
  const go = async () => { if (busy || !q.url.trim()) return; setBusy(true); setR(null);
    const x = await T.http({ ...q, user: q.auth === "basic" ? q.user : "", password: q.auth === "basic" ? q.password : "", bearer: q.auth === "bearer" ? q.bearer : "" }); setR(x); setBusy(false);
    const h = [{ method: q.method, url: q.url, status: x.status }, ...hist.filter((y) => !(y.method === q.method && y.url === q.url))].slice(0, 15); setHist(h);
    try { localStorage.setItem(HT_KEY, JSON.stringify({ ...q, password: "", bearer: "", hist: h })); } catch (e) {} };
  const curl = () => `curl ${q.insecure ? "-k " : ""}-X ${q.method} ${q.headers.filter(([k]) => k.trim()).map(([k, v]) => `-H '${k}: ${v}'`).join(" ")}${q.auth === "basic" ? ` -u '${q.user}:****'` : q.auth === "bearer" ? " -H 'Authorization: Bearer ****'" : ""}${q.body && !["GET", "HEAD"].includes(q.method) ? ` --data '${q.body.replace(/'/g, "'\\''")}'` : ""} '${q.url}'`;
  const sc = r && r.ok ? (r.status < 300 ? "#34D399" : r.status < 400 ? "#60A5FA" : r.status < 500 ? "#FBBF24" : "#F87171") : "#F87171";
  const tm = r && r.timings ? [["DNS", r.timings.dns], ["Connect", r.timings.connect], ["TLS", r.timings.tls], ["First byte", r.timings.firstByte], ["Done", r.timings.total]].filter(([, v]) => v != null) : [];
  return <div className="px-6 pb-6 space-y-3 text-[13px]" id="ncfHttp">
    <div className={`${panel} flex flex-wrap items-end gap-2.5`}>
      <label className={lab} style={labC}>Method<select aria-label="Method" id="ncfHttpMethod" className={`${fld} mono`} value={q.method} onChange={(e) => setQ({ ...q, method: e.target.value })}>{["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"].map((m) => <option key={m}>{m}</option>)}</select></label>
      <label className={`${lab} flex-1 min-w-[300px]`} style={labC}>URL<span className="flex items-center gap-2.5 h-10 px-3 rounded-[10px] border border-[#343a41]" style={{ background: "#0f1113" }}><Globe className="w-4 h-4 text-slate-500" />
        <input id="ncfHttpUrl" list="ncfHttpHist" className="flex-1 min-w-0 bg-transparent border-0 p-0 mono text-[13.5px] text-slate-100" style={{ outline: "none" }} value={q.url} onChange={(e) => setQ({ ...q, url: e.target.value })} placeholder="https://10.0.0.1/restconf/data/ietf-interfaces:interfaces" onKeyDown={(e) => { if (e.key === "Enter") go(); }} /></span>
        <datalist id="ncfHttpHist">{hist.map((h, i) => <option key={i} value={h.url}>{h.method} {h.status || ""}</option>)}</datalist></label>
      <button type="button" id="ncfHttpSend" onClick={go} disabled={busy || !q.url.trim()} title={q.url.trim() ? undefined : "Type the URL first"} className="nct-go h-10 px-5 rounded-[10px] inline-flex items-center gap-2" style={goStyle(HT_C)}><Send className="w-4 h-4" />{busy ? "Sending…" : "Send"}</button></div>
    <div className="grid gap-3 lg:grid-cols-2">
      <div className={`${panel} space-y-2`}><div className="flex items-center gap-2"><span className="font-semibold text-slate-100">Headers</span><span className="flex-1" /><button type="button" className="nc2-btn h-7 px-2.5 rounded-md text-[12px] inline-flex items-center gap-1" onClick={() => setQ({ ...q, headers: [...q.headers, ["", ""]] })}><Plus className="w-3.5 h-3.5" />Header</button></div>
        {q.headers.map(([k, v], i) => <div key={i} className="flex gap-1.5"><input aria-label="Header name" className="nc2-in h-8 rounded-md px-2 mono text-[12px] w-44" value={k} onChange={(e) => setQ({ ...q, headers: q.headers.map((h, j) => j === i ? [e.target.value, h[1]] : h) })} placeholder="Content-Type" />
          <input aria-label="Header value" className="nc2-in h-8 rounded-md px-2 mono text-[12px] flex-1" value={v} onChange={(e) => setQ({ ...q, headers: q.headers.map((h, j) => j === i ? [h[0], e.target.value] : h) })} />
          <button type="button" aria-label="Remove header" className="text-slate-500 hover:text-red-300" onClick={() => setQ({ ...q, headers: q.headers.filter((_, j) => j !== i) })}><Trash2 className="w-3.5 h-3.5" /></button></div>)}
        <div className="flex flex-wrap items-center gap-2 pt-1"><span style={muted}>Sign-in</span><Seg value={q.auth} set={(k) => setQ({ ...q, auth: k })} c={HT_C} items={[["none", "None"], ["basic", "Basic"], ["bearer", "Token"]]} />
          {q.auth === "basic" && <><input aria-label="User" className="nc2-in h-8 rounded-md px-2 text-[12px] w-28" value={q.user} onChange={(e) => setQ({ ...q, user: e.target.value })} placeholder="admin" /><input aria-label="Password" type="password" className="nc2-in h-8 rounded-md px-2 text-[12px] w-28" value={q.password} onChange={(e) => setQ({ ...q, password: e.target.value })} /></>}
          {q.auth === "bearer" && <input aria-label="Token" type="password" className="nc2-in h-8 rounded-md px-2 text-[12px] flex-1" value={q.bearer} onChange={(e) => setQ({ ...q, bearer: e.target.value })} placeholder="API token" />}</div>
        <label className="flex items-center gap-1.5" style={muted}><input type="checkbox" checked={q.insecure} onChange={(e) => setQ({ ...q, insecure: e.target.checked })} />Ignore certificate errors (a device's own self-signed certificate)</label></div>
      <div className={`${panel} space-y-2`}><div className="flex items-center gap-2"><span className="font-semibold text-slate-100">Body</span><span style={muted} className="text-[12px]">{["GET", "HEAD"].includes(q.method) ? `not sent with ${q.method}` : "JSON is sent as application/json"}</span><span className="flex-1" />
        <button type="button" className="nc2-btn h-7 px-2.5 rounded-md text-[12px] inline-flex items-center gap-1" onClick={() => copy(curl())}><Copy className="w-3.5 h-3.5" />Copy as curl</button></div>
        <textarea aria-label="Body" id="ncfHttpBody" className="nc2-in w-full h-36 rounded-[10px] p-3 mono text-[12.5px]" value={q.body} onChange={(e) => setQ({ ...q, body: e.target.value })} placeholder={'{\n  "description": "Lobby AP"\n}'} /></div></div>
    {r && !r.ok && <div className={panel} style={{ color: "#F87171" }}>{r.message}</div>}
    {r && r.ok && <div className={`${panel} space-y-3`} id="ncfHttpRes">
      <div className="flex flex-wrap items-center gap-4"><span id="ncfHttpStatus" className="text-[22px] font-bold mono" style={{ color: sc }}>{r.status}</span><span className="text-slate-200">{r.statusText}</span><span style={muted}>HTTP/{r.httpVersion} · {fmtB(r.size)}{r.truncated ? " (first 2 MB shown)" : ""} · {r.remote}{r.tls ? ` · ${r.tls}` : ""}</span>{r.redirect && <span style={muted}>→ {r.redirect}</span>}</div>
      <div className="flex items-end gap-1 h-6" aria-label="Times">{tm.map(([l, v], i) => { const prev = i ? tm[i - 1][1] : 0, w = Math.max(2, ((v - prev) / Math.max(1, r.timings.total)) * 100); return <div key={l} className="h-full flex flex-col justify-end" style={{ width: `${w}%` }} title={`${l}: ${v} ms`}><div className="h-2 rounded" style={{ background: ["#A78BFA", "#60A5FA", "#22D3EE", "#34D399", "#FBBF24"][i] }} /></div>; })}</div>
      <div className="flex flex-wrap gap-4 text-[12px]" style={muted}>{tm.map(([l, v]) => <span key={l}>{l} <span className="mono text-slate-200">{v} ms</span></span>)}{r.cert && <span>certificate {r.cert.subject} by {r.cert.issuer}</span>}</div>
      <Seg value={tab} set={setTab} c={HT_C} items={[["body", "Body"], ["headers", `Headers (${r.headers.length})`]]} />
      {tab === "body" ? <pre className="mono text-[12px] m-0 max-h-[420px] overflow-auto whitespace-pre-wrap break-all" style={{ color: "#cbd5e1" }} id="ncfHttpBodyOut">{r.pretty || r.body || "(empty)"}</pre>
        : <div className="mono text-[12px] space-y-0.5">{r.headers.map(([k, v], i) => <div key={i}><span className="text-sky-300">{k}</span>: <span className="text-slate-300 break-all">{v}</span></div>)}</div>}</div>}
  </div>;
}

// ======================================================================================================================
// Flow collector
// ======================================================================================================================
const FL_C = "#A3E635";
export function FlowTool() {
  const T = TK(), [port, setPort] = useState("2055"), [s, setS] = useState<any>(null), [err, setErr] = useState(""), [tab, setTab] = useState("conv"), [ips, setIps] = useState<string[]>([]);
  useEffect(() => { if (!T) return; T.flow.summary().then((x) => x && x.running && setS(x)).catch(() => {}); const off = T.flow.onEvent(setS);
    desktop().net && desktop().net.interfaces().then((l) => setIps((l || []).map((i) => i.ip))).catch(() => {}); return off; }, []);
  if (!T) return <div className="px-6 pb-6 text-[13px]"><NoApp what="The flow collector" /></div>;
  const on = s && s.running, start = async () => { setErr(""); const r = await T.flow.start({ port: +port || 2055 }); if (!r.ok) return setErr(r.message); setS(await T.flow.summary()); }, stop = async () => { await T.flow.stop(); setS((x) => x && { ...x, running: false }); };
  const max = s && s.rate && s.rate.length ? Math.max(1, ...s.rate.map((x) => x.bps)) : 1, me = ips[0] || "this-computer";
  return <div className="px-6 pb-6 space-y-3 text-[13px]" id="ncfFlow">
    <div className={`${panel} flex flex-wrap items-end gap-3`}>
      <label className={`${lab} w-28`} style={labC}>UDP port<input aria-label="Flow port" className={`${fld} mono`} value={port} disabled={on} onChange={(e) => setPort(e.target.value.replace(/\D/g, ""))} /></label>
      {!on ? <button type="button" id="ncfFlowStart" onClick={start} className="nct-go h-10 px-5 rounded-[10px] inline-flex items-center gap-2" style={goStyle(FL_C)}><Play className="w-4 h-4" />Start collecting</button>
        : <button type="button" id="ncfFlowStop" onClick={stop} className="h-10 px-5 rounded-[10px] inline-flex items-center gap-2 text-white bg-red-600 hover:bg-red-500"><Square className="w-4 h-4" />Stop</button>}
      <div className="flex-1 min-w-[280px] text-[12px]" style={muted}>NetFlow v5 and v9, IPFIX and sFlow v5. On the router or switch:
        <div className="mono text-slate-300 mt-1">Cisco: <span className="text-lime-300">ip flow-export destination {me} {port}</span> · Juniper/IPFIX, FortiGate, MikroTik: the same address and port · sFlow: <span className="text-lime-300">sflow collector {me} {port}</span></div></div></div>
    {err && <div className={panel} style={{ color: "#F87171" }}>{err}</div>}
    {s && <>
      <div className="grid gap-3" style={{ gridTemplateColumns: "repeat(auto-fit,minmax(160px,1fr))" }}>
        {[["Now", fmtBps(s.bps), "last 10 seconds"], ["Total", fmtB(s.bytes), `${s.flows} flows`], ["Exporters", s.exporters.length, s.exporters.map((e) => `${e.ip} v${e.version}`).join(", ") || "none yet"], ["Since", s.since ? new Date(s.since).toLocaleTimeString() : "-", on ? "collecting" : "stopped"]].map(([l, v, sub]) =>
          <div key={l} className="nct-stat"><div className="text-[11px] uppercase tracking-wide" style={muted}>{l}</div><div className="text-[22px] font-bold" style={{ color: FL_C }}>{v}</div><div className="text-[11px] truncate" style={muted}>{sub}</div></div>)}</div>
      <div className={panel}><div className="flex items-end gap-[2px] h-20" id="ncfFlowRate" aria-label="Traffic, last 2 minutes">{s.rate.map((x, i) => <div key={i} className="flex-1 rounded-sm" style={{ height: `${Math.max(2, (x.bps / max) * 100)}%`, background: FL_C, opacity: .45 + .55 * (i / s.rate.length) }} title={`${new Date(x.s * 1000).toLocaleTimeString()}: ${fmtBps(x.bps)}`} />)}</div></div>
      {s.exporters.some((e) => e.waiting) && <div className={panel} style={{ color: "#FDE68A" }}>Waiting for the template from {s.exporters.filter((e) => e.waiting).map((e) => e.ip).join(", ")}: NetFlow v9 and IPFIX send it every few minutes; data before it can't be read.</div>}
      <Seg value={tab} set={setTab} c={FL_C} items={[["conv", "Conversations"], ["talk", "Top talkers"], ["apps", "Applications"]]} />
      <div className="nct-panel rounded-[14px] border border-[#2a2e34] bg-[#1a1d21] overflow-x-auto">
        {tab === "conv" && <table className="w-full text-[12.5px]" id="ncfFlowConv"><thead><tr style={muted}><th className="text-left">From</th><th className="text-left">To</th><th className="text-left">Application</th><th>Bytes</th><th>Packets</th><th className="text-left w-1/4">Share</th></tr></thead>
          <tbody>{s.conversations.map((c, i) => <tr key={i}><td className="mono">{c.src}{c.sport ? `:${c.sport}` : ""}</td><td className="mono">{c.dst}{c.dport ? `:${c.dport}` : ""}</td><td>{c.app}</td><td className="mono text-right">{fmtB(c.bytes)}</td><td className="mono text-right">{c.pkts}</td>
            <td><div className="h-2 rounded" style={{ width: `${Math.max(1, (c.bytes / Math.max(1, s.bytes)) * 100)}%`, background: FL_C }} /></td></tr>)}</tbody></table>}
        {tab === "talk" && <table className="w-full text-[12.5px]" id="ncfFlowTalk"><thead><tr style={muted}><th className="text-left">Address</th><th>Sent</th><th>Received</th><th>Total</th></tr></thead>
          <tbody>{s.talkers.map((h, i) => <tr key={i}><td className="mono">{h.host}</td><td className="mono text-right">{fmtB(h.out)}</td><td className="mono text-right">{fmtB(h.in)}</td><td className="mono text-right text-slate-100">{fmtB(h.total)}</td></tr>)}</tbody></table>}
        {tab === "apps" && <table className="w-full text-[12.5px]" id="ncfFlowApps"><thead><tr style={muted}><th className="text-left">Application</th><th>Bytes</th><th className="text-left w-1/2">Share</th></tr></thead>
          <tbody>{s.apps.map((x, i) => <tr key={i}><td>{x.app}</td><td className="mono text-right">{fmtB(x.bytes)}</td><td><div className="h-2 rounded" style={{ width: `${Math.max(1, (x.bytes / Math.max(1, s.bytes)) * 100)}%`, background: FL_C }} /></td></tr>)}</tbody></table>}
        {!s.flows && <div className="p-6 text-center" style={muted}>{on ? "Waiting for flows… Point a router's NetFlow, IPFIX or sFlow export at this computer." : "Start collecting, then point a router at this computer."}</div>}</div>
    </>}
    {!s && !err && <div className={panel} style={muted}>See who uses the bandwidth: routers, firewalls and switches send a summary of every conversation (NetFlow, IPFIX or sFlow), and NetConfig adds them up by address, conversation and application.</div>}
  </div>;
}

// ======================================================================================================================
// iperf3 server (in Servers)
// ======================================================================================================================
export function IperfServer({ setNote }) {
  const T = TK(), [port, setPort] = useState("5201"), [on, setOn] = useState(false), [log, setLog] = useState<any[]>([]), [ips, setIps] = useState<string[]>([]), box = useRef(null);
  useEffect(() => { if (!T) return; T.iperf.status().then((s) => setOn(!!(s && s.running))).catch(() => {}); const off = T.iperf.onEvent((e) => { setLog((x) => [...x.slice(-800), e]); if (e.end) setOn(false); });
    desktop().net && desktop().net.interfaces().then((l) => setIps((l || []).map((i) => i.ip))).catch(() => {}); return off; }, []);
  useEffect(() => { if (box.current) box.current.scrollTop = box.current.scrollHeight; }, [log]);
  if (!T) return <p className="text-[11px] text-slate-400">The iperf3 server runs in the NetConfig desktop app.</p>;
  const start = async () => { const r = await T.iperf.start({ port: +port || 5201 }); if (!r.ok) return setNote(r.message); setOn(true); setNote(`iperf3 server is listening on port ${r.port}.`); };
  return <div className="rounded p-4 space-y-3 border border-slate-700 text-[11px]" style={{ background: P.bg }} id="ncfIperfSrv">
    <div className="flex flex-wrap items-center gap-2"><span className="font-bold text-slate-200 mr-auto text-xs inline-flex items-center gap-1.5"><Gauge className="w-4 h-4" />iperf3 server on this computer</span>
      <span className={`px-2 py-0.5 rounded text-[10px] ${on ? "bg-emerald-900 text-emerald-300" : "bg-slate-700 text-slate-300"}`} id="ncfIperfState">{on ? `RUNNING · port ${port}` : "STOPPED"}</span>
      <input aria-label="iperf3 port" className={`${inp} w-20`} value={port} disabled={on} onChange={(e) => setPort(e.target.value.replace(/\D/g, ""))} />
      {!on ? <button type="button" id="ncfIperfStart" onClick={start} className="h-8 px-4 rounded text-white font-medium bg-emerald-600 hover:bg-emerald-500 inline-flex items-center gap-1.5"><Play className="w-3.5 h-3.5" />Start</button>
        : <button type="button" id="ncfIperfStop" onClick={async () => { await T.iperf.stop(); setOn(false); }} className="h-8 px-4 rounded text-white font-medium bg-red-600 hover:bg-red-500 inline-flex items-center gap-1.5"><Square className="w-3.5 h-3.5" />Stop</button>}
      <button type="button" className={btn} disabled={!log.length} onClick={() => setLog([])}>Clear</button></div>
    <p className="m-0 text-slate-300">The other end for a speed test: run the Wi-Fi test on another laptop against this one, or from any computer: <span className="mono text-emerald-300">iperf3 -c {ips[0] || "this-computer"}{port !== "5201" ? ` -p ${port}` : ""} -R</span></p>
    <pre ref={box} className="rounded border border-slate-700 h-48 overflow-y-auto mono p-2 m-0 whitespace-pre-wrap" id="ncfIperfLog">{log.length ? log.map((e) => e.text).join("\n") : <span className="text-slate-500">{on ? "Waiting for a client…" : "Start it, then run a test against this computer."}</span>}</pre></div>;
}
