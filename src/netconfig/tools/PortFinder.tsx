// Switch port finder, Network jack test and Wake-on-LAN (market report, 20 Dec 2026, Must 9 and 21; owner: "Ok").
//   Switch port finder  which switch, port and VLAN this computer is plugged into, from the switch's own LLDP or CDP
//                       announcements (what NetAlly's LinkRunner shows first when it is plugged into a jack)
//   Network jack test   one press at a wall jack: link speed, DHCP (and any rogue DHCP server), gateway, DNS,
//                       the internet, and the switch port, each with a pass, a warning or a fail
//   Wake-on-LAN         a magic packet to a sleeping computer's MAC, from a saved list or the IP plan
// The engine is electron/listener.js (desktop app only: a web page can't hear switch frames or send UDP).
import { useEffect, useMemo, useRef, useState } from "react";
import { Play, Square, RefreshCw, CircleCheck, CircleX, TriangleAlert, CircleHelp, Loader2, Network, Cable, Server, Globe, Router, Target, Power, Plus, Trash2, Copy, Zap, Info, Sparkles, FolderOpen } from "lucide-react";
import { desktop } from "../../lib/desktop";
import { askAi, aiReady, aiWhyNot, aiName, stopAi } from "../../lib/ai";
import { toolColor } from "./Hub";

const a = (c, x) => c + Math.round(x * 255).toString(16).padStart(2, "0");
const vars = (c) => ({ "--c": c, "--c10": a(c, .10), "--c15": a(c, .15), "--c25": a(c, .25), "--c40": a(c, .4) }) as any;
const G = { ok: "#34D399", warn: "#FBBF24", fail: "#F87171", off: "#8a919b" };
const panel = "nct-panel rounded-[14px] border border-[#2a2e34] bg-[#1a1d21] p-4", muted = { color: "#8a919b" };
const lis = () => { const d = desktop(); return d && d.listen ? d.listen : null; };
const copy = (t) => { try { navigator.clipboard.writeText(t); } catch (e) {} };

const DesktopOnly = ({ what }) => <div className={panel} id="ncfPfDesktop"><p className="m-0 text-slate-200"><b>{what}</b> runs in the NetConfig desktop app (Windows, Mac or Linux).</p>
  <p className="m-0 mt-1" style={muted}>A web page can't hear the switch or send packets on the network by itself.</p></div>;
const StateIcon = ({ s }) => s === "ok" ? <CircleCheck className="w-5 h-5" style={{ color: G.ok }} /> : s === "warn" ? <TriangleAlert className="w-5 h-5" style={{ color: G.warn }} />
  : s === "fail" ? <CircleX className="w-5 h-5" style={{ color: G.fail }} /> : s === "run" ? <Loader2 className="w-5 h-5 animate-spin" style={{ color: "#60A5FA" }} /> : <CircleHelp className="w-5 h-5" style={{ color: G.off }} />;

// The adapter to listen on: wired first, the choice kept for next time.
const IFACE_KEY = "netconfig.listen.iface";
function useIfaces() {
  const [list, setList] = useState([]), [iface, setIface] = useState(() => { try { return localStorage.getItem(IFACE_KEY) || ""; } catch (e) { return ""; } }), [plat, setPlat] = useState("");
  const load = async () => { const L = lis(); if (!L) return; const r = await L.ifaces(); setPlat(r.platform || ""); setList(r.ifaces || []);
    setIface(cur => (r.ifaces || []).some(i => i.name === cur) ? cur : ((r.ifaces || [])[0] || {}).name || ""); };
  useEffect(() => { load(); }, []);
  const pick = (v) => { setIface(v); try { localStorage.setItem(IFACE_KEY, v); } catch (e) {} };
  return { list, iface, pick, plat, reload: load };
}
const IfacePick = ({ u, disabled = false }) => <label className="flex flex-col gap-1.5 text-[12px] min-w-[220px]" style={{ color: "#9aa3ad" }}>Network adapter (the cable to the jack)
  <span className="flex gap-1.5"><select aria-label="Network adapter" id="ncfPfIface" disabled={disabled} className="nc2-in h-11 rounded-[10px] px-2.5 text-[13px] flex-1" value={u.iface} onChange={(e) => u.pick(e.target.value)}>
    {!u.list.length && <option value="">No adapter found</option>}
    {u.list.map(i => <option key={i.name} value={i.name}>{i.name}{i.wifi ? " (Wi-Fi)" : ""}{i.ip ? ` · ${i.ip}` : " · no address"}</option>)}</select>
    <button type="button" aria-label="Look for adapters again" className="nc2-btn h-11 w-11 rounded-[10px] grid place-items-center" onClick={u.reload} disabled={disabled}><RefreshCw className="w-4 h-4" /></button></span></label>;

// ---------- one neighbour: what the switch said ----------
export function NeighbourCard({ n }) {
  const Row = ({ l, v, mono = true, hi = false }) => v === undefined || v === null || v === "" ? null : <div className="flex justify-between gap-3 py-1 border-b border-[#23272c] last:border-0">
    <span style={muted}>{l}</span><span className={`${mono ? "mono" : ""} text-right break-all ${hi ? "text-white font-semibold" : "text-slate-200"}`}>{v}</span></div>;
  const vlans = [n.vlan ? `${n.vlan}${(n.vlans || []).find(v => v.id === n.vlan) ? ` (${n.vlans.find(v => v.id === n.vlan).name})` : ""}` : "", ...(n.vlans || []).filter(v => v.id !== n.vlan).map(v => `${v.id} (${v.name})`)].filter(Boolean).join(", ");
  const sw = n.name || n.chassisId || n.from, port = n.portId || "";
  return <div className={`${panel} space-y-2`} data-neighbour={n.proto}>
    <div className="flex items-start gap-3"><span className="w-11 h-11 rounded-xl grid place-items-center flex-none" style={{ background: a(toolColor("switchport"), .15), color: toolColor("switchport") }}><Network className="w-5 h-5" /></span>
      <div className="flex-1 min-w-0"><div className="text-[12px]" style={muted}>This computer is plugged into</div>
        <div className="text-[19px] font-bold text-white break-all" data-pf="switch">{sw}</div>
        <div className="text-[15px] text-slate-100">port <b className="mono" data-pf="port">{port || "?"}</b>{n.vlan ? <> · VLAN <b className="mono" data-pf="vlan">{n.vlan}</b></> : null}{n.voiceVlan ? <> · voice VLAN <b className="mono">{n.voiceVlan}</b></> : null}</div></div>
      <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold" style={{ background: "#24282e", color: "#cfd4da" }}>{n.proto}</span>
      <button type="button" aria-label="Copy" className="nc2-btn h-7 px-2 rounded inline-flex items-center gap-1 text-[11px]" onClick={() => copy(`${sw} ${port}${n.vlan ? ` VLAN ${n.vlan}` : ""}`)}><Copy className="w-3 h-3" />Copy</button></div>
    <div className="text-[12.5px]">
      <Row l="Port description" v={n.portDesc} mono={false} hi />
      <Row l="Access VLAN" v={vlans} />
      <Row l="Voice VLAN" v={n.voiceVlan ? `${n.voiceVlan}${n.voiceTagged === false ? " (untagged)" : ""}` : ""} />
      <Row l="Management address" v={(n.mgmt || []).join(", ")} />
      <Row l="Model" v={n.platform} mono={false} />
      <Row l="Software" v={n.desc ? String(n.desc).split(/\r?\n/)[0].slice(0, 160) : ""} mono={false} />
      <Row l="Duplex" v={n.duplex} />
      <Row l="Power (PoE)" v={n.poe ? (n.poe.watts ? `${n.poe.watts} W` : n.poe.enabled ? "on" : n.poe.supported ? "supported, off" : "") : ""} />
      <Row l="Largest frame (MTU)" v={n.mtu} />
      <Row l="Is a" v={(n.enabled && n.enabled.length ? n.enabled : n.caps || []).join(", ")} mono={false} />
      <Row l="Switch MAC" v={n.chassisKind === "MAC" ? n.chassisId : n.from} />
      <Row l="Heard" v={n.at ? new Date(n.at).toLocaleTimeString() : ""} />
    </div></div>;
}

// The listen job, shared by Switch port finder and Network jack test.
function useListen() {
  const [st, setSt] = useState({ on: false, id: "", left: 0, live: true, list: [], msg: "", why: "" }), tick = useRef(null);
  const start = async (iface, seconds = 65) => { const L = lis(); if (!L) return; setSt(s => ({ ...s, on: true, list: [], msg: "", why: "" }));
    const byKey = new Map();
    const r = await L.neighbours({ iface, seconds }, {
      found: (n) => { try { localStorage.setItem("netconfig.listen.last", JSON.stringify({ ...n, iface })); } catch (e) {} byKey.set(`${n.proto}|${n.chassisId || n.name}|${n.portId}`, n); setSt(s => ({ ...s, list: [...byKey.values()] })); },
      line: (m) => setSt(s => ({ ...s, msg: m })),
      end: (x) => { clearInterval(tick.current); setSt(s => ({ ...s, on: false, left: 0, why: x && x.why })); } });
    if (!r.ok) { setSt(s => ({ ...s, on: false, msg: r.message })); return r; }
    const t0 = Date.now(), total = r.seconds || seconds; clearInterval(tick.current);
    setSt(s => ({ ...s, id: r.id, live: r.live, left: total }));
    tick.current = setInterval(() => setSt(s => ({ ...s, left: Math.max(0, total - Math.round((Date.now() - t0) / 1000)) })), 1000);
    return r; };
  const stop = () => { const L = lis(); if (L && st.id) L.stop(st.id); };
  useEffect(() => () => { clearInterval(tick.current); }, []);
  return { st, start, stop };
}

// ======================================================================================================================
// Switch port finder
// ======================================================================================================================
export function SwitchPort() {
  const u = useIfaces(), { st, start, stop } = useListen(), C = toolColor("switchport");
  if (!lis()) return <div className="px-6 pb-6 text-[13px]"><DesktopOnly what="Which port am I on?" /></div>;
  const cur = u.list.find(i => i.name === u.iface);
  return <div className="px-6 pb-6 space-y-3 text-[13px]" id="ncfSwitchPort">
    <div className={`${panel} flex flex-wrap items-end gap-3`}><IfacePick u={u} disabled={st.on} />
      <div className="flex-1 min-w-[220px] text-[12.5px]" style={muted}>Switches announce themselves on every port about every 30 seconds (LLDP) or 60 seconds (Cisco CDP). Listening for a minute hears both.</div>
      {st.on ? <button type="button" id="ncfPfStop" onClick={stop} className="nc2-btn h-11 px-5 rounded-[10px] inline-flex items-center gap-2 text-[14px]"><Square className="w-4 h-4" />{st.live ? "Stop" : "Stop and read"}</button>
        : <button type="button" id="ncfPfGo" onClick={() => start(u.iface)} disabled={!u.iface} title={u.iface ? undefined : "No wired network adapter found: plug the cable in, then press the refresh button"} className="nct-go h-11 px-5 rounded-[10px] inline-flex items-center gap-2 text-[14px] disabled:opacity-60" style={vars(C)}><Play className="w-4 h-4" />Listen to the switch</button>}</div>
    {cur && cur.wifi && <p className="m-0 text-amber-300 text-[12.5px]">This is a Wi-Fi adapter. Access points rarely announce themselves to Wi-Fi clients: plug a cable into the jack and choose the wired adapter.</p>}
    {st.msg && <div className={panel} style={{ color: G.fail }} id="ncfPfMsg">{st.msg}</div>}
    {st.on && <div className={`${panel} flex items-center gap-3`} role="status" id="ncfPfWait"><Loader2 className="w-5 h-5 animate-spin" style={{ color: C }} />
      <div className="flex-1"><div className="text-slate-100 font-medium">{st.list.length ? `Heard ${st.list.length} switch announcement${st.list.length === 1 ? "" : "s"}. Still listening…` : "Listening for the switch…"}</div>
        <div style={muted}>{st.live ? `${st.left} s left.` : `Windows reads what it heard when listening ends, in ${st.left} s. Stop and read to see it sooner.`}</div></div>
      <div className="w-40 h-1.5 rounded-full bg-[#24282e] overflow-hidden"><div className="h-full" style={{ background: C, width: `${100 - (st.left / 65) * 100}%` }} /></div></div>}
    {st.list.map(n => <NeighbourCard key={`${n.proto}${n.chassisId}${n.portId}`} n={n} />)}
    {!st.on && !st.list.length && st.why && <div className={panel} id="ncfPfNone"><p className="m-0 text-amber-300 font-medium">The switch said nothing in that time.</p>
      <ul className="m-0 mt-1 pl-5 space-y-0.5" style={muted}><li>LLDP or CDP may be off on that switch or port (Cisco: <span className="mono">lldp run</span>, <span className="mono">cdp enable</span>; Aruba / HPE: <span className="mono">lldp run</span>).</li>
        <li>An unmanaged switch, a phone or a wall media converter between the computer and the switch can swallow the announcements.</li>
        <li>Check the cable is in this adapter, then listen again.</li></ul></div>}
    {!st.on && !st.list.length && !st.why && !st.msg && <div className={panel} style={muted}><Info className="inline w-4 h-4 mr-1.5" />Plug this computer into the jack, choose its wired adapter and press Listen. You get the switch's name, the port number, the VLAN, the voice VLAN and the switch's address, without logging in to it.
      {u.plat === "win32" ? " Windows needs NetConfig run as administrator for this." : u.plat === "darwin" ? " The Mac asks for permission the first time (Wireshark's ChmodBPF also gives it)." : u.plat === "linux" ? " Linux needs tcpdump allowed to capture (sudo setcap cap_net_raw,cap_net_admin=eip $(which tcpdump))." : ""}</div>}
  </div>;
}

// ======================================================================================================================
// Network jack test
// ======================================================================================================================
const JT_KEY = "netconfig.jacktest";
const STEPS: [string, string, any][] = [["link", "Link", Cable], ["dhcp", "DHCP", Server], ["gateway", "Gateway", Router], ["dns", "DNS", Globe], ["targets", "Internet and targets", Target], ["switch", "Switch port", Network]];
export function JackTest() {
  const u = useIfaces(), L = useListen(), C = toolColor("jacktest");
  const saved = useMemo(() => { try { return JSON.parse(localStorage.getItem(JT_KEY) || "{}"); } catch (e) { return {}; } }, []);
  const [targets, setTargets] = useState(saved.targets || "1.1.1.1:443 www.google.com:443"), [expect, setExpect] = useState(saved.expect || ""), [steps, setSteps] = useState<any>({}), [busy, setBusy] = useState(""), [msg, setMsg] = useState(""), [at, setAt] = useState(0);
  if (!lis()) return <div className="px-6 pb-6 text-[13px]"><DesktopOnly what="Network jack test" /></div>;
  const run = async () => { setMsg(""); setSteps({ switch: { state: "run" } }); setAt(Date.now());
    try { localStorage.setItem(JT_KEY, JSON.stringify({ targets, expect })); } catch (e) {}
    L.start(u.iface, 65).then(r => { if (!r || !r.ok) setSteps(s => ({ ...s, switch: { state: "skip", message: r ? r.message : "" } })); });
    const r = await lis().jack({ iface: u.iface, targets, expectDhcp: expect.trim() }, { step: (x) => setSteps(s => ({ ...s, [x.k]: x })), end: () => setBusy("") });
    if (!r.ok) { setMsg(r.message); return; } setBusy(r.id); };
  const stopAll = () => { if (busy) lis().stop(busy); L.stop(); };
  const sw = L.st.list[0], swState = sw ? "ok" : L.st.on ? "run" : steps["switch"] && steps["switch"].state === "skip" ? "skip" : at ? "warn" : "";
  const all: any = { ...steps, switch: { ...(steps["switch"] || {}), state: swState } };
  const done = !busy && !L.st.on && at > 0, states = STEPS.map(([k]) => (all[k] || {}).state).filter(Boolean);
  const verdict = !done ? "" : states.includes("fail") ? "fail" : states.includes("warn") ? "warn" : "ok";
  const detail = (k) => { const x = all[k] || {};
    if (x.state === "run") return k === "switch" ? `Listening for LLDP / CDP… ${L.st.left ? `${L.st.left} s` : ""}` : "Testing…";
    if (x.state === "skip") return x.message || "Skipped.";
    if (k === "link") return !x.iface ? "No wired adapter found." : x.up === false ? `${x.iface}: no link. Check the cable and the jack.` : `${x.iface}${x.speed ? ` · ${x.speed}` : ""}${x.duplex ? ` · ${x.duplex} duplex` : ""}${x.ip ? ` · ${x.ip}` : ""}${x.duplex === "half" ? " · half duplex is usually a speed / duplex mismatch" : ""}${x.wifi ? " · this is Wi-Fi, not the jack" : ""}`;
    if (k === "dhcp") return !x.servers ? "" : !x.servers.length ? "No DHCP server answered." : <span>{x.servers.map((s, i) => <span key={i} className="block"><b className={x.rogue.includes(s.server || s.from) ? "text-red-300" : "text-slate-100"}>{s.server || s.from}</b> offered <span className="mono">{s.ip}</span> in {s.ms} ms{s.router ? ` · gateway ${s.router}` : ""}{s.dns && s.dns.length ? ` · DNS ${s.dns.join(", ")}` : ""}{s.relay && s.relay !== "0.0.0.0" ? ` · through relay ${s.relay}` : ""}{x.rogue.includes(s.server || s.from) ? " · ROGUE?" : ""}</span>)}
      {x.rogue.length ? <span className="block text-red-300 font-medium mt-1">{x.servers.length > 1 ? `${x.servers.length} DHCP servers answered. Devices on this jack can get a wrong address.` : `The answer came from ${x.rogue[0]}, not the expected ${expect}.`}{" "}Find the extra one with Find a device (its IP), then switch it off or block it with DHCP snooping.</span> : null}</span>;
    if (k === "gateway") return x.message || `${x.gw} answered ${x.got} of ${x.sent} pings${x.avg != null ? ` · ${x.avg} ms average, ${x.max} ms worst` : ""}`;
    if (k === "dns") return !x.servers ? "" : !x.servers.length ? "This computer has no DNS server." : `${x.name}: ${x.servers.map(s => `${s.server} ${s.ok ? `${s.ms} ms` : `failed (${s.message})`}`).join(" · ")}`;
    if (k === "targets") return !x.targets ? "" : x.targets.map(t => `${t.host}:${t.port} ${t.ok ? `${t.ms} ms` : t.message}`).join(" · ");
    if (k === "switch") return sw ? `${sw.name || sw.chassisId} port ${sw.portId || "?"}${sw.vlan ? ` · VLAN ${sw.vlan}` : ""}${sw.voiceVlan ? ` · voice VLAN ${sw.voiceVlan}` : ""} (${sw.proto})` : at ? "The switch said nothing (LLDP / CDP off, or an unmanaged switch in between)." : "";
    return ""; };
  const report = () => [`Network jack test, ${new Date(at).toLocaleString()}`, ...STEPS.map(([k, l]) => { const d = detail(k); return `${l}: ${(all[k] || {}).state || "-"}${typeof d === "string" && d ? ` · ${d}` : ""}`; }),
    ...(all.dhcp && all.dhcp.servers ? all.dhcp.servers.map(s => `  DHCP ${s.server || s.from} offered ${s.ip} in ${s.ms} ms`) : [])].join("\n");
  return <div className="px-6 pb-6 space-y-3 text-[13px]" id="ncfJackTest">
    <div className={`${panel} grid gap-3`} style={{ gridTemplateColumns: "repeat(auto-fit,minmax(240px,1fr))" }}>
      <IfacePick u={u} disabled={!!busy} />
      <label className="flex flex-col gap-1.5 text-[12px]" style={{ color: "#9aa3ad" }}>Targets (host:port)<input aria-label="Targets" id="ncfJtTargets" className="nc2-in mono h-11 rounded-[10px] px-3 text-[13px]" value={targets} onChange={(e) => setTargets(e.target.value)} spellCheck={false} /></label>
      <label className="flex flex-col gap-1.5 text-[12px]" style={{ color: "#9aa3ad" }}>The right DHCP server (optional)<input aria-label="Expected DHCP server" id="ncfJtExpect" className="nc2-in mono h-11 rounded-[10px] px-3 text-[13px]" placeholder="10.0.0.1: any other is rogue" value={expect} onChange={(e) => setExpect(e.target.value)} spellCheck={false} /></label>
      <div className="flex items-end">{busy || L.st.on ? <button type="button" id="ncfJtStop" onClick={stopAll} className="nc2-btn h-11 px-5 rounded-[10px] inline-flex items-center gap-2 text-[14px] w-full justify-center"><Square className="w-4 h-4" />Stop</button>
        : <button type="button" id="ncfJtGo" onClick={run} disabled={!u.iface} title={u.iface ? undefined : "No wired network adapter found: plug the cable in, then press the refresh button"} className="nct-go h-11 px-5 rounded-[10px] inline-flex items-center gap-2 text-[14px] w-full justify-center disabled:opacity-60" style={vars(C)}><Play className="w-4 h-4" />Test this jack</button>}</div></div>
    {msg && <div className={panel} style={{ color: G.fail }}>{msg}</div>}
    {verdict && <div className={`${panel} flex items-center gap-3`} id="ncfJtVerdict" data-verdict={verdict} style={{ borderColor: a(G[verdict], .5), background: a(G[verdict], .08) }}><StateIcon s={verdict} />
      <div className="flex-1"><div className="text-[16px] font-bold text-white">{verdict === "ok" ? "This jack is good." : verdict === "warn" ? "This jack works, with warnings." : "This jack has a problem."}</div><div style={muted}>Tested {new Date(at).toLocaleTimeString()}.</div></div>
      <button type="button" className="nc2-btn h-8 px-3 rounded inline-flex items-center gap-1.5 text-[12px]" onClick={() => copy(report())}><Copy className="w-3.5 h-3.5" />Copy report</button></div>}
    <div className="space-y-2" id="ncfJtSteps">{STEPS.map(([k, l, I]) => { const x = all[k] || {}; return <div key={k} className={`${panel} flex items-start gap-3 !py-3`} data-step={k} data-state={x.state || ""}>
      <StateIcon s={x.state} /><I className="w-4 h-4 mt-0.5 flex-none" style={{ color: C }} /><div className="w-40 flex-none font-semibold text-slate-100">{l}</div>
      <div className="flex-1 min-w-0 text-[12.5px] text-slate-300 break-words">{detail(k) || <span style={muted}>Not run yet.</span>}</div></div>; })}</div>
    {sw && done && <NeighbourCard n={sw} />}
    {!at && <p className="m-0" style={muted}>Like a cable tester's AutoTest, from this computer: plug the cable into the jack and press Test. The DHCP step asks every DHCP server to answer: a second answer means a rogue DHCP server (a home router plugged in backwards, say). {u.plat === "win32" ? "Windows needs NetConfig run as administrator for the DHCP and switch steps." : "The DHCP and switch steps need permission to use port 68 and to capture."}</p>}
  </div>;
}

// ======================================================================================================================
// Wake-on-LAN
// ======================================================================================================================
const WOL_KEY = "netconfig.wol";
type Waker = { id: string; name: string; mac: string; ip?: string; broadcast?: string; port?: number; password?: string };
const macOk = (m) => String(m || "").replace(/[^0-9a-f]/gi, "").length === 12;
const macFmt = (m) => String(m || "").toLowerCase().replace(/[^0-9a-f]/g, "").match(/../g)?.join(":") || m;
export function WakeOnLan({ ips = [] }) {
  const N = desktop() && desktop().net, C = toolColor("wol");
  const [list, setList] = useState<Waker[]>(() => { try { return JSON.parse(localStorage.getItem(WOL_KEY) || "[]"); } catch (e) { return []; } });
  const [f, setF] = useState<Waker>({ id: "", name: "", mac: "", ip: "", broadcast: "", port: 9, password: "" }), [more, setMore] = useState(false), [log, setLog] = useState([]), [busy, setBusy] = useState("");
  const keep = (l) => { setList(l); try { localStorage.setItem(WOL_KEY, JSON.stringify(l)); } catch (e) {} };
  const fromPlan = useMemo(() => (ips || []).filter(x => macOk(x.mac)).slice(0, 300), [ips]);
  if (!N || !N.wol) return <div className="px-6 pb-6 text-[13px]"><DesktopOnly what="Wake-on-LAN" /></div>;
  const wake = async (w: Waker) => { if (!macOk(w.mac)) return setLog(l => [{ at: Date.now(), ok: false, text: "Type the computer's MAC address, like 00:1A:2B:3C:4D:5E." }, ...l]);
    setBusy(w.id || "form"); const r = await N.wol({ mac: w.mac, ip: w.ip || "", broadcast: w.broadcast || "", port: +w.port || 9, password: w.password || "" }); setBusy("");
    setLog(l => [{ at: Date.now(), ok: r.ok, text: r.ok ? `Magic packet for ${w.name || macFmt(w.mac)} sent to ${r.sent.join(", ")}.` : r.message }, ...l].slice(0, 30)); };
  const save = () => { if (!macOk(f.mac)) return setLog(l => [{ at: Date.now(), ok: false, text: "A saved computer needs its MAC address." }, ...l]);
    const w = { ...f, id: f.id || `w${Date.now().toString(36)}`, mac: macFmt(f.mac), name: f.name || macFmt(f.mac) };
    keep(f.id ? list.map(x => x.id === f.id ? w : x) : [...list, w]); setF({ id: "", name: "", mac: "", ip: "", broadcast: "", port: 9, password: "" }); };
  const inp = "nc2-in mono h-10 rounded-[10px] px-3 text-[13px]", lab = "flex flex-col gap-1.5 text-[12px]";
  return <div className="px-6 pb-6 space-y-3 text-[13px]" id="ncfWol">
    <div className={`${panel} space-y-3`}>
      <div className="grid gap-3" style={{ gridTemplateColumns: "repeat(auto-fit,minmax(200px,1fr))" }}>
        <label className={lab} style={{ color: "#9aa3ad" }}>MAC address<input aria-label="MAC address" id="ncfWolMac" className={inp} placeholder="00:1A:2B:3C:4D:5E" value={f.mac} onChange={(e) => setF({ ...f, mac: e.target.value })} onKeyDown={(e) => { if (e.key === "Enter") wake(f); }} spellCheck={false} /></label>
        <label className={lab} style={{ color: "#9aa3ad" }}>Its last IP address (optional)<input aria-label="Last IP address" id="ncfWolIp" className={inp} placeholder="192.168.1.50" value={f.ip} onChange={(e) => setF({ ...f, ip: e.target.value })} spellCheck={false} /></label>
        <label className={lab} style={{ color: "#9aa3ad" }}>Name (to save it)<input aria-label="Name" id="ncfWolName" className="nc2-in h-10 rounded-[10px] px-3 text-[13px]" placeholder="Front desk PC" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></label></div>
      {more && <div className="grid gap-3" style={{ gridTemplateColumns: "repeat(auto-fit,minmax(200px,1fr))" }}>
        <label className={lab} style={{ color: "#9aa3ad" }}>Broadcast address (another subnet)<input aria-label="Broadcast address" className={inp} placeholder="automatic" value={f.broadcast} onChange={(e) => setF({ ...f, broadcast: e.target.value })} /></label>
        <label className={lab} style={{ color: "#9aa3ad" }}>UDP port<select aria-label="UDP port" className="nc2-in h-10 rounded-[10px] px-3 text-[13px]" value={f.port} onChange={(e) => setF({ ...f, port: +e.target.value })}><option value={9}>9 (discard, usual)</option><option value={7}>7 (echo)</option><option value={0}>0</option></select></label>
        <label className={lab} style={{ color: "#9aa3ad" }}>SecureOn password (rare)<input aria-label="SecureOn password" className={inp} placeholder="00-00-00-00-00-00" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} /></label></div>}
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" id="ncfWolGo" onClick={() => wake(f)} disabled={busy === "form"} className="nct-go h-10 px-5 rounded-[10px] inline-flex items-center gap-2 text-[14px] disabled:opacity-60" style={vars(C)}><Power className="w-4 h-4" />Wake it</button>
        <button type="button" id="ncfWolSave" onClick={save} className="nc2-btn h-10 px-4 rounded-[10px] inline-flex items-center gap-2"><Plus className="w-4 h-4" />{f.id ? "Save changes" : "Save to the list"}</button>
        <button type="button" onClick={() => setMore(m => !m)} className="h-10 px-2 text-[12.5px] hover:text-white" style={muted}>{more ? "Fewer options" : "More options"}</button>
        {fromPlan.length > 0 && <select aria-label="From the IP plan" id="ncfWolPlan" className="nc2-in h-10 rounded-[10px] px-2.5 text-[12.5px] ml-auto max-w-[280px]" value="" onChange={(e) => { const x = fromPlan[+e.target.value]; if (x) setF({ ...f, name: x.name || "", mac: macFmt(x.mac), ip: x.ip || "" }); }}>
          <option value="">From the IP plan…</option>{fromPlan.map((x, i) => <option key={i} value={i}>{x.name || x.ip} · {macFmt(x.mac)}</option>)}</select>}</div></div>
    {list.length > 0 && <div className={`${panel} !p-0 overflow-x-auto`}><table className="w-full text-[12.5px]" id="ncfWolList"><thead><tr style={muted}><th className="text-left px-4 py-2">Name</th><th className="text-left">MAC</th><th className="text-left">Last IP</th><th></th></tr></thead>
      <tbody>{list.map(w => <tr key={w.id} className="border-t border-[#23272c]" data-waker={w.id}><td className="px-4 py-2 text-slate-100 font-medium">{w.name}</td><td className="mono">{w.mac}</td><td className="mono" style={muted}>{w.ip || "-"}</td>
        <td className="text-right pr-3 whitespace-nowrap"><button type="button" onClick={() => wake(w)} disabled={busy === w.id} className="nct-go h-7 px-3 rounded-md inline-flex items-center gap-1 text-[12px] mr-1.5" style={vars(C)}><Zap className="w-3.5 h-3.5" />Wake</button>
          <button type="button" onClick={() => setF({ port: 9, broadcast: "", password: "", ip: "", ...w })} className="nc2-btn h-7 px-2.5 rounded-md text-[12px] mr-1.5">Edit</button>
          <button type="button" aria-label={`Remove ${w.name}`} onClick={() => keep(list.filter(x => x.id !== w.id))} className="nc2-btn h-7 w-7 rounded-md inline-grid place-items-center"><Trash2 className="w-3.5 h-3.5" /></button></td></tr>)}</tbody></table></div>}
    {log.length > 0 && <div className={`${panel} space-y-1`} id="ncfWolLog" role="status">{log.map((l, i) => <div key={i} className="flex gap-2 text-[12.5px]"><span className="mono" style={muted}>{new Date(l.at).toLocaleTimeString()}</span><span style={{ color: l.ok ? G.ok : G.fail }}>{l.text}</span></div>)}</div>}
    <p className="m-0 text-[12.5px]" style={muted}>The computer must have Wake-on-LAN turned on in its BIOS / UEFI and its network adapter settings, and stay plugged in by cable. A packet sent to another subnet needs the router to pass directed broadcasts (Cisco: <span className="mono">ip directed-broadcast</span> on that VLAN).</p>
  </div>;
}

// ======================================================================================================================
// Rogue DHCP and IP conflict watch (market report, Should 34)
// ======================================================================================================================
const NW_KEY = "netconfig.netwatch";
export function NetWatch() {
  const u = useIfaces(), C = toolColor("netwatch");
  const saved = useMemo(() => { try { return JSON.parse(localStorage.getItem(NW_KEY) || "{}"); } catch (e) { return {}; } }, []);
  const [allowed, setAllowed] = useState(saved.allowed || ""), [mins, setMins] = useState(saved.mins || 5), [id, setId] = useState(""), [evs, setEvs] = useState([]), [msg, setMsg] = useState(""), [since, setSince] = useState(0);
  useEffect(() => () => { if (id && lis()) lis().stop(id); }, [id]);
  if (!lis() || !lis().watch) return <div className="px-6 pb-6 text-[13px]"><DesktopOnly what="Rogue DHCP and IP conflict watch" /></div>;
  const start = async () => { setMsg(""); setEvs([]); try { localStorage.setItem(NW_KEY, JSON.stringify({ allowed, mins })); } catch (e) {}
    try { if ((window as any).Notification && Notification.permission === "default") Notification.requestPermission(); } catch (e) {}
    const r = await lis().watch({ iface: u.iface, allowed, dhcpMinutes: +mins }, {
      found: (e) => { setEvs(l => [e, ...l].slice(0, 300)); if (e.level === "alarm") { try { if ((window as any).Notification && Notification.permission === "granted") new Notification("NetConfig network watch", { body: e.text }); } catch (x) {} } },
      end: () => setId("") });
    if (!r.ok) return setMsg(r.message); setId(r.id); setSince(Date.now()); };
  const stop = () => { if (id) lis().stop(id); setId(""); };
  const alarms = evs.filter(e => e.level === "alarm"), servers = [...new Set([...evs].reverse().filter(e => e.kind === "dhcp" && e.server).map(e => e.server))];
  const col = (l) => l === "alarm" ? G.fail : l === "warn" ? G.warn : "#cbd5e1";
  return <div className="px-6 pb-6 space-y-3 text-[13px]" id="ncfNetWatch">
    <div className={`${panel} grid gap-3`} style={{ gridTemplateColumns: "repeat(auto-fit,minmax(220px,1fr))" }}>
      <IfacePick u={u} disabled={!!id} />
      <label className="flex flex-col gap-1.5 text-[12px]" style={{ color: "#9aa3ad" }}>Allowed DHCP servers (any other is rogue)<input aria-label="Allowed DHCP servers" id="ncfNwAllowed" disabled={!!id} className="nc2-in mono h-11 rounded-[10px] px-3 text-[13px]" placeholder="10.0.0.1, 10.0.0.2" value={allowed} onChange={(e) => setAllowed(e.target.value)} spellCheck={false} /></label>
      <label className="flex flex-col gap-1.5 text-[12px]" style={{ color: "#9aa3ad" }}>Ask for a DHCP answer every<select aria-label="DHCP check interval" disabled={!!id} className="nc2-in h-11 rounded-[10px] px-3 text-[13px]" value={mins} onChange={(e) => setMins(+e.target.value)}>{[1, 5, 15, 60].map(m => <option key={m} value={m}>{m} min</option>)}</select></label>
      <div className="flex items-end">{id ? <button type="button" id="ncfNwStop" onClick={stop} className="nc2-btn h-11 px-5 rounded-[10px] inline-flex items-center gap-2 text-[14px] w-full justify-center"><Square className="w-4 h-4" />Stop watching</button>
        : <button type="button" id="ncfNwGo" onClick={start} disabled={!u.iface} title={u.iface ? undefined : "No wired network adapter found: plug the cable in, then press the refresh button"} className="nct-go h-11 px-5 rounded-[10px] inline-flex items-center gap-2 text-[14px] w-full justify-center disabled:opacity-60" style={vars(C)}><Play className="w-4 h-4" />Start watching</button>}</div></div>
    {msg && <div className={panel} style={{ color: G.fail }}>{msg}</div>}
    {(id || evs.length > 0) && <div className="grid gap-3" style={{ gridTemplateColumns: "repeat(auto-fit,minmax(200px,1fr))" }}>
      <div className="nct-stat" data-nw="state"><div className="text-[11px] uppercase tracking-wide" style={muted}>Status</div><div className="text-[15px] font-semibold mt-0.5" style={{ color: id ? G.ok : G.off }}>{id ? `Watching since ${new Date(since).toLocaleTimeString()}` : "Stopped"}</div></div>
      <div className="nct-stat" data-nw="alarms"><div className="text-[11px] uppercase tracking-wide" style={muted}>Alarms</div><div className="text-[15px] font-semibold mt-0.5" style={{ color: alarms.length ? G.fail : G.ok }}>{alarms.length ? `${alarms.length} alarm${alarms.length === 1 ? "" : "s"}` : "None"}</div></div>
      <div className="nct-stat" data-nw="servers"><div className="text-[11px] uppercase tracking-wide" style={muted}>DHCP servers heard</div><div className="mono text-[13.5px] text-slate-100 mt-0.5">{servers.join(", ") || "-"}</div></div></div>}
    {evs.length > 0 && <div className={`${panel} !p-0 max-h-[460px] overflow-y-auto`} id="ncfNwLog">{evs.map((e, i) => <div key={i} className="flex items-start gap-3 px-4 py-2 border-b border-[#23272c] last:border-0" data-level={e.level}>
      <span className="mono text-[11.5px] pt-0.5 flex-none" style={muted}>{new Date(e.at).toLocaleTimeString()}</span>
      <span className="text-[10.5px] font-semibold uppercase px-1.5 py-0.5 rounded flex-none" style={{ background: a(col(e.level), .15), color: col(e.level) }}>{e.kind}</span>
      <span className="text-[12.5px]" style={{ color: col(e.level) }}>{e.text}</span></div>)}</div>}
    {!id && !evs.length && <p className="m-0" style={muted}>Keep this tab open on a laptop plugged into the network. It asks for a DHCP answer every few minutes and reads the ARP table every 30 seconds. On Mac and Linux it also hears every DHCP answer and ARP packet on the wire as it happens. An alarm pops up as a notification. {u.plat === "win32" ? "Windows needs NetConfig run as administrator for the DHCP check." : ""}</p>}
  </div>;
}

// ======================================================================================================================
// Quick capture with a summary and an AI explanation (market report, Nice 49)
// ======================================================================================================================
const QC_KEY = "netconfig.qcapture";
const fmtBytes = (n) => n >= 1e9 ? `${(n / 1e9).toFixed(1)} GB` : n >= 1e6 ? `${(n / 1e6).toFixed(1)} MB` : n >= 1e3 ? `${(n / 1e3).toFixed(0)} kB` : `${n} B`;
export function summaryText(r) { const s = r.summary; if (!s) return "";
  const L = (t, rows, f = (v) => v) => rows.length ? [`${t}:`, ...rows.map(([k, v]) => `  ${k}: ${f(v)}`)] : [];
  return [`Packet capture, ${r.seconds || "?"} s, ${s.frames} frames, ${fmtBytes(s.bytes)}.`, ...L("Protocols (frames)", s.proto), ...L("Top talkers (IP bytes sent)", s.talkers, fmtBytes), ...L("Top conversations (bytes)", s.convs, fmtBytes),
    ...L("DNS names asked", s.dns), ...L("TLS sites opened (SNI)", s.sni), `TCP: ${s.syns} connection attempts, ${s.synacks} answered, ${s.unanswered} unanswered, ${s.resets} resets.`,
    `Broadcast/multicast frames: ${s.bcast}. ARP: ${s.arp} (${s.arpReq} requests). DHCP: ${s.dhcp}. ICMP: ${s.icmp}. LLDP: ${s.lldp}. Spanning tree: ${s.stp}. IPv6: ${s.ipv6}.`].join("\n"); }
export function QuickCapture() {
  const u = useIfaces(), C = toolColor("qcapture");
  const saved = useMemo(() => { try { return JSON.parse(localStorage.getItem(QC_KEY) || "{}"); } catch (e) { return {}; } }, []);
  const [filter, setFilter] = useState(saved.filter || ""), [secs, setSecs] = useState(saved.secs || 30), [run, setRun] = useState(null), [res, setRes] = useState(null), [msg, setMsg] = useState(""), [left, setLeft] = useState(0);
  const [q, setQ] = useState("Explain this capture for a network admin: what is going on, anything unusual or wrong, and what to check next."), [ans, setAns] = useState(""), [asking, setAsking] = useState(false), tick = useRef(null);
  useEffect(() => () => clearInterval(tick.current), []);
  if (!lis() || !lis().capture) return <div className="px-6 pb-6 text-[13px]"><DesktopOnly what="Quick capture" /></div>;
  const start = async () => { setMsg(""); setRes(null); setAns(""); try { localStorage.setItem(QC_KEY, JSON.stringify({ filter, secs })); } catch (e) {}
    const r = await lis().capture({ iface: u.iface, filter, seconds: +secs }, { end: (x) => { clearInterval(tick.current); setRun(null); setLeft(0); setRes(x); } });
    if (!r.ok) return setMsg(r.message); setRun(r); const t0 = Date.now(); setLeft(r.seconds);
    clearInterval(tick.current); tick.current = setInterval(() => setLeft(Math.max(0, r.seconds - Math.round((Date.now() - t0) / 1000))), 1000); };
  const ask = async () => { if (!aiReady()) return setAns(aiWhyNot()); setAsking(true); setAns("");
    try { await askAi(`${q}\n\nSummary of a packet capture taken by NetConfig on adapter ${u.iface}${filter ? ` with the capture filter "${filter}"` : ""}:\n\n${summaryText(res)}`, (t) => setAns(t)); }
    catch (e) { setAns(e && e.message ? e.message : `${aiName()} couldn't answer.`); } setAsking(false); };
  const s = res && res.summary, Tbl = ({ t, rows, f = (v) => v, id }) => rows && rows.length ? <div className={panel} data-qc={id}><h3 className="m-0 mb-2 text-[13.5px] font-semibold text-slate-100">{t}</h3>
    <table className="w-full text-[12.5px]"><tbody>{rows.map(([k, v]) => <tr key={k} className="border-t border-[#23272c] first:border-0"><td className="mono py-1 break-all text-slate-200">{k}</td><td className="mono text-right whitespace-nowrap pl-3" style={muted}>{f(v)}</td></tr>)}</tbody></table></div> : null;
  return <div className="px-6 pb-6 space-y-3 text-[13px]" id="ncfQuickCap">
    <div className={`${panel} grid gap-3`} style={{ gridTemplateColumns: "repeat(auto-fit,minmax(220px,1fr))" }}>
      <IfacePick u={u} disabled={!!run} />
      <label className="flex flex-col gap-1.5 text-[12px]" style={{ color: "#9aa3ad" }}>Filter (optional, tcpdump style){u.plat === "win32" ? " · not on Windows" : ""}<input aria-label="Capture filter" id="ncfQcFilter" disabled={!!run || u.plat === "win32"} className="nc2-in mono h-11 rounded-[10px] px-3 text-[13px]" placeholder="host 10.0.0.5 and port 443" value={filter} onChange={(e) => setFilter(e.target.value)} spellCheck={false} /></label>
      <label className="flex flex-col gap-1.5 text-[12px]" style={{ color: "#9aa3ad" }}>For<select aria-label="Capture length" disabled={!!run} className="nc2-in h-11 rounded-[10px] px-3 text-[13px]" value={secs} onChange={(e) => setSecs(+e.target.value)}>{[10, 30, 60, 120, 300].map(x => <option key={x} value={x}>{x < 60 ? `${x} seconds` : `${x / 60} minute${x === 60 ? "" : "s"}`}</option>)}</select></label>
      <div className="flex items-end">{run ? <button type="button" id="ncfQcStop" onClick={() => lis().stop(run.id)} className="nc2-btn h-11 px-5 rounded-[10px] inline-flex items-center gap-2 text-[14px] w-full justify-center"><Square className="w-4 h-4" />Stop ({left} s)</button>
        : <button type="button" id="ncfQcGo" onClick={start} disabled={!u.iface} title={u.iface ? undefined : "No wired network adapter found: plug the cable in, then press the refresh button"} className="nct-go h-11 px-5 rounded-[10px] inline-flex items-center gap-2 text-[14px] w-full justify-center disabled:opacity-60" style={vars(C)}><Play className="w-4 h-4" />Capture</button>}</div></div>
    {msg && <div className={panel} style={{ color: G.fail }} id="ncfQcMsg">{msg}</div>}
    {run && <div className={`${panel} flex items-center gap-3`} role="status"><Loader2 className="w-5 h-5 animate-spin" style={{ color: C }} /><span className="text-slate-100">Capturing on {u.iface}… {left} s left.</span></div>}
    {res && <div className={`${panel} flex flex-wrap items-center gap-3`} id="ncfQcFile"><span className="text-slate-100">{res.ok ? <>Saved <span className="mono">{String(res.file || "").split(/[\\/]/).pop()}</span>{res.size ? ` · ${fmtBytes(res.size)}` : ""}{res.seconds ? ` · ${res.seconds} s` : ""}</> : res.message}</span>
      <span className="flex-1" />{res.ok && <button type="button" className="nc2-btn h-8 px-3 rounded inline-flex items-center gap-1.5 text-[12px]" onClick={() => lis().show(res.file)}><FolderOpen className="w-3.5 h-3.5" />Show the file (opens in Wireshark)</button>}
      {s && <button type="button" className="nc2-btn h-8 px-3 rounded inline-flex items-center gap-1.5 text-[12px]" onClick={() => copy(summaryText(res))}><Copy className="w-3.5 h-3.5" />Copy summary</button>}
      {res.message && res.ok && <span className="w-full text-amber-300">{res.message}</span>}</div>}
    {s && <>
      <div className="grid gap-3" style={{ gridTemplateColumns: "repeat(auto-fit,minmax(150px,1fr))" }} id="ncfQcStats">{[["Frames", s.frames], ["Data", fmtBytes(s.bytes)], ["TCP resets", s.resets, s.resets > 20], ["Unanswered connections", s.unanswered, s.unanswered > 10], ["Broadcast / multicast", s.bcast], ["ARP", s.arp]].map(([l, v, hot]: any) =>
        <div key={l} className="nct-stat"><div className="text-[11px] uppercase tracking-wide" style={muted}>{l}</div><div className="text-[17px] font-semibold mt-0.5" style={{ color: hot ? G.warn : "#e6e8eb" }}>{v}</div></div>)}</div>
      <div className="grid gap-3" style={{ gridTemplateColumns: "repeat(auto-fill,minmax(340px,1fr))" }}>
        <Tbl id="proto" t="Protocols (frames)" rows={s.proto} /><Tbl id="talkers" t="Top talkers (bytes sent)" rows={s.talkers} f={fmtBytes} /><Tbl id="convs" t="Top conversations" rows={s.convs} f={fmtBytes} />
        <Tbl id="dns" t="Names looked up (DNS)" rows={s.dns} /><Tbl id="sni" t="Sites opened (HTTPS)" rows={s.sni} /></div>
      <div className={`${panel} space-y-2`} id="ncfQcAi"><div className="flex items-center gap-2"><Sparkles className="w-4 h-4 text-cyan-300" /><h3 className="m-0 text-[13.5px] font-semibold text-slate-100">Ask {aiName()} about this capture</h3></div>
        <p className="m-0 text-[12px]" style={muted}>Only the summary above is sent (names, addresses and counts), not the packets themselves.</p>
        <div className="flex gap-2"><input aria-label="Question about the capture" id="ncfQcQ" className="nc2-in h-10 rounded-[10px] px-3 text-[13px] flex-1" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !asking) ask(); }} />
          {asking ? <button type="button" className="nc2-btn h-10 px-4 rounded-[10px] inline-flex items-center gap-2" onClick={stopAi}><Square className="w-4 h-4" />Stop</button>
            : <button type="button" id="ncfQcAsk" onClick={ask} className="nct-go h-10 px-4 rounded-[10px] inline-flex items-center gap-2" style={vars("#22D3EE")}><Sparkles className="w-4 h-4" />Explain</button>}</div>
        {ans && <div id="ncfQcAns" className="whitespace-pre-wrap text-[13px] text-slate-200 leading-relaxed">{ans}</div>}</div></>}
    {!run && !res && !msg && <p className="m-0" style={muted}>Captures what this adapter sees for a short time, saves it as a .pcapng in Downloads for Wireshark, and sums it up here: protocols, who talks most, names looked up, sites opened and TCP trouble. {aiName()} can then explain it. {u.plat === "win32" ? "Windows needs NetConfig run as administrator." : u.plat === "linux" ? "Linux needs tcpdump allowed to capture." : ""}</p>}
  </div>;
}
