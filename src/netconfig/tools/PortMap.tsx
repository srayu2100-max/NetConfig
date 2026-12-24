// Switch port map (market report, Dec 2026, Should #33: "continuous switch-port mapping with MAC history ('last seen')
// and rogue / known-device lists", on the SNMP engine). NetConfig reads each switch's MAC address table (BRIDGE-MIB and
// Q-BRIDGE-MIB; per VLAN on Cisco, with community@VLAN or the v3 context vlan-N) and its ARP table on a timer, and keeps
// for every MAC address where it is plugged in, its IP and VLAN, when it was first and last seen, and every move.
// A MAC address that isn't in your known devices is flagged, and a new or moved device can raise an alert.
import { useEffect, useMemo, useState } from "react";
import { Play, RefreshCw, Plus, Trash2, Search, Download, ShieldCheck, ShieldAlert, ArrowRightLeft, BellRing, Square, CircleX, Check } from "lucide-react";
import * as C from "../nc";
import { ST, ready, label, saveFile, csvCell, stamp, type Target } from "./Snmp";

const api = (): any => { const d = (window as any).netconfigDesktop; return d && d.snmp ? d.snmp : null; };
const G = { ok: "#34D399", warn: "#FBBF24", bad: "#F87171", blue: "#60A5FA" };
const a = (c, x) => c + Math.round(x * 255).toString(16).padStart(2, "0");
const panel = "nct-panel rounded-[14px] border border-[#2a2e34] bg-[#1a1d21] p-4", muted = { color: "#8a919b" }, fld = "nc2-in h-10 rounded-[10px] px-3 text-[13px]";
const O = { basePortIf: "1.3.6.1.2.1.17.1.4.1.2", ifName: "1.3.6.1.2.1.31.1.1.1.1", ifDescr: "1.3.6.1.2.1.2.2.1.2", qPort: "1.3.6.1.2.1.17.7.1.2.2.1.2", qStatus: "1.3.6.1.2.1.17.7.1.2.2.1.3",
  dPort: "1.3.6.1.2.1.17.4.3.1.2", dStatus: "1.3.6.1.2.1.17.4.3.1.3", arp: "1.3.6.1.2.1.4.22.1.2", sysName: "1.3.6.1.2.1.1.5.0", sysObj: "1.3.6.1.2.1.1.2.0", vtpVlanState: "1.3.6.1.4.1.9.9.46.1.3.1.1.2" };

export type Sw = { id: string; host: string; port: number; version: "1" | "2c" | "3"; user: string; level: string; authProto: string; privProto: string; name: string };
export type Seen = { mac: string; first: number; last: number; sw: string; swName: string; port: string; vlan: string; ip: string; uplink: boolean; moves: { at: number; from: string; to: string }[] };
const KEY = "netconfig.portmap";
export const PM = { switches: [] as Sw[], every: 15, on: false, uplinkAt: 8, alerts: true, hist: {} as Record<string, Seen>, known: {} as Record<string, string>,
  events: [] as { at: number; kind: "new" | "moved"; mac: string; text: string }[], scans: {} as Record<string, { at: number; count: number; err: string; ms: number }>, busy: "", timer: null as any,
  secrets: {} as Record<string, { community: string; authPass: string; privPass: string }>, subs: new Set<() => void>() };
const emit = () => { for (const f of PM.subs) f(); };
const save = () => { try { localStorage.setItem(KEY, JSON.stringify({ switches: PM.switches, every: PM.every, on: PM.on, uplinkAt: PM.uplinkAt, alerts: PM.alerts, hist: PM.hist, known: PM.known, events: PM.events.slice(0, 500) })); } catch (e) { /* too big: kept until NetConfig closes */ } };
let loaded = false;
const load = () => { if (loaded) return; loaded = true; try { const j = JSON.parse(localStorage.getItem(KEY) || "{}"); Object.assign(PM, { switches: j.switches || [], every: j.every || 15, on: !!j.on, uplinkAt: j.uplinkAt || 8, alerts: j.alerts !== false, hist: j.hist || {}, known: j.known || {}, events: j.events || [] }); } catch (e) {}
  if (PM.on) arm(); };
const macOf = (parts: string[]) => parts.map((x) => (+x).toString(16).padStart(2, "0")).join(":");
const colRows = (tables, root) => (tables[root] || []).map((r) => ({ idx: r.oid.slice(root.length + 1), r }));
const targetOf = (s: Sw): Target | null => {
  const sec = PM.secrets[s.id] || (ST.t.host.trim() === s.host ? { community: ST.t.community, authPass: ST.t.v3.authPass, privPass: ST.t.v3.privPass } : null);
  if (!sec) return null;
  return { host: s.host, port: s.port, version: s.version, community: sec.community, timeout: 3000, retries: 1, v3: { user: s.user, level: s.level as any, authProto: s.authProto, authPass: sec.authPass, privProto: s.privProto, privPass: sec.privPass, context: "" } };
};

// One switch's MAC table: [{ mac, vlan, port (name), ifIndex }], plus its ARP entries { mac: ip }.
export async function readSwitch(t: Target) {
  const s = api(); const base = await s.table(t, [O.basePortIf, O.ifName, O.ifDescr, O.qPort, O.qStatus, O.dPort, O.dStatus, O.arp]);
  if (!base.ok) throw new Error(base.message);
  const T = base.tables, bp: Record<string, string> = {}, ifn: Record<string, string> = {};
  for (const { idx, r } of colRows(T, O.ifDescr)) ifn[idx] = String(r.value); for (const { idx, r } of colRows(T, O.ifName)) if (r.value) ifn[idx] = String(r.value);
  const portName = (bport: string, map = bp) => { const ix = map[bport]; return ix ? ifn[ix] || `ifIndex ${ix}` : `bridge port ${bport}`; };
  for (const { idx, r } of colRows(T, O.basePortIf)) bp[idx] = String(r.value);
  const out: { mac: string; vlan: string; port: string }[] = [], skip = new Set<string>();
  const qs: Record<string, number> = {}; for (const { idx, r } of colRows(T, O.qStatus)) qs[idx] = +r.value;
  for (const { idx, r } of colRows(T, O.qPort)) { const p = idx.split("."); if (p.length !== 7 || qs[idx] === 4 || +r.value === 0) continue; out.push({ mac: macOf(p.slice(1)), vlan: p[0], port: portName(String(r.value)) }); }
  if (!out.length) { const ds: Record<string, number> = {}; for (const { idx, r } of colRows(T, O.dStatus)) ds[idx] = +r.value;
    for (const { idx, r } of colRows(T, O.dPort)) { const p = idx.split("."); if (p.length !== 6 || ds[idx] === 4 || +r.value === 0) continue; out.push({ mac: macOf(p), vlan: "", port: portName(String(r.value)) }); } }
  // Cisco gives the MAC table one VLAN at a time: community@VLAN (v1, v2c) or the context vlan-N (v3).
  let cisco = false;
  if (!out.length) { const sys = await s.get(t, [O.sysObj]); cisco = sys.ok && /^1\.3\.6\.1\.4\.1\.9\./.test(String(sys.rows[0].value || ""));
    if (cisco) { const vt = await s.table(t, [O.vtpVlanState]); const vlans = vt.ok ? colRows(vt.tables, O.vtpVlanState).filter(({ r }) => +r.value === 1).map(({ idx }) => idx.split(".").pop()!).filter((v) => !["1002", "1003", "1004", "1005"].includes(v)) : [];
      for (const v of vlans.slice(0, 256)) { const tv: Target = t.version === "3" ? { ...t, v3: { ...t.v3, context: `vlan-${v}` } } : { ...t, community: `${t.community}@${v}` };
        const r = await s.table(tv, [O.basePortIf, O.dPort, O.dStatus]).catch(() => null); if (!r || !r.ok) { skip.add(v); continue; }
        const bpv: Record<string, string> = {}; for (const { idx, r: x } of colRows(r.tables, O.basePortIf)) bpv[idx] = String(x.value);
        const ds: Record<string, number> = {}; for (const { idx, r: x } of colRows(r.tables, O.dStatus)) ds[idx] = +x.value;
        for (const { idx, r: x } of colRows(r.tables, O.dPort)) { const p = idx.split("."); if (p.length !== 6 || ds[idx] === 4 || +x.value === 0) continue; out.push({ mac: macOf(p), vlan: v, port: portName(String(x.value), bpv) }); } } } }
  const arp: Record<string, string> = {}; for (const { idx, r } of colRows(T, O.arp)) { const p = idx.split("."); if (p.length >= 5 && r.hex && r.hex.length === 17) arp[r.hex] = p.slice(-4).join("."); }
  return { macs: out, arp, cisco, skipped: [...skip] };
}

// Scans every switch, then decides where each MAC is: on an access port (one with few MACs), not an uplink.
export async function scanAll(only = "") {
  const s = api(); if (!s || PM.busy) return; const list = PM.switches.filter((x) => !only || x.id === only); if (!list.length) return;
  const now = Date.now(), found: { mac: string; vlan: string; port: string; sw: Sw }[] = [], arp: Record<string, string> = {};
  for (const sw of list) {
    PM.busy = sw.name || sw.host; emit(); const t = targetOf(sw), t0 = Date.now();
    if (!t) { PM.scans[sw.id] = { at: now, count: 0, err: `Type ${sw.host}'s ${sw.version === "3" ? "v3 passwords" : "community"} at the top (with its address), then scan again. Passwords and communities are kept only until NetConfig closes.`, ms: 0 }; continue; }
    try { const r = await readSwitch(t); for (const m of r.macs) found.push({ ...m, sw }); Object.assign(arp, r.arp);
      PM.scans[sw.id] = { at: now, count: r.macs.length, err: r.macs.length ? "" : "The switch answered, but its MAC address table is empty (BRIDGE-MIB). On Cisco, the community needs access to each VLAN (community@VLAN).", ms: Date.now() - t0 }; }
    catch (e) { PM.scans[sw.id] = { at: now, count: 0, err: (e as Error).message, ms: Date.now() - t0 }; }
  }
  PM.busy = "";
  // how many MACs each port has: a port with many is an uplink to another switch
  const perPort: Record<string, number> = {}; for (const f of found) { const k = `${f.sw.id}|${f.port}`; perPort[k] = (perPort[k] || 0) + 1; }
  const best: Record<string, (typeof found)[0] & { uplink: boolean }> = {};
  for (const f of found) { const up = perPort[`${f.sw.id}|${f.port}`] > PM.uplinkAt, cur = best[f.mac];
    if (!cur || (cur.uplink && !up) || (cur.uplink === up && perPort[`${f.sw.id}|${f.port}`] < perPort[`${cur.sw.id}|${cur.port}`])) best[f.mac] = { ...f, uplink: up }; }
  const firstEver = Object.keys(PM.hist).length === 0;
  for (const [mac, f] of Object.entries(best)) {
    const where = `${f.sw.name || f.sw.host} ${f.port}`, h = PM.hist[mac];
    if (!h) { PM.hist[mac] = { mac, first: now, last: now, sw: f.sw.id, swName: f.sw.name || f.sw.host, port: f.port, vlan: f.vlan, ip: arp[mac] || "", uplink: f.uplink, moves: [] };
      if (!firstEver && !PM.known[mac]) note("new", mac, `New device ${mac}${arp[mac] ? ` (${arp[mac]})` : ""} on ${where}${f.vlan ? `, VLAN ${f.vlan}` : ""}`); continue; }
    const before = `${h.swName} ${h.port}`;
    // a move counts only between access ports: seen behind an uplink says less than where it was plugged in
    if (!f.uplink && (h.sw !== f.sw.id || h.port !== f.port) && !(h.uplink && h.sw === f.sw.id)) { h.moves.unshift({ at: now, from: before, to: where }); h.moves = h.moves.slice(0, 20); note("moved", mac, `${PM.known[mac] || mac} moved from ${before} to ${where}`); }
    if (!f.uplink || h.uplink) Object.assign(h, { sw: f.sw.id, swName: f.sw.name || f.sw.host, port: f.port, uplink: f.uplink });
    Object.assign(h, { last: now, vlan: f.vlan || h.vlan, ip: arp[mac] || h.ip });
  }
  for (const [mac, ip] of Object.entries(arp)) if (PM.hist[mac] && !PM.hist[mac].ip) PM.hist[mac].ip = ip;
  const keys = Object.keys(PM.hist); if (keys.length > 20000) for (const k of keys.sort((x, y) => PM.hist[x].last - PM.hist[y].last).slice(0, keys.length - 20000)) delete PM.hist[k];
  save(); emit();
}
function note(kind: "new" | "moved", mac: string, text: string) {
  PM.events.unshift({ at: Date.now(), kind, mac, text }); PM.events = PM.events.slice(0, 500);
  if (PM.alerts) { try { if ("Notification" in window && Notification.permission === "granted") new Notification(kind === "new" ? "New device on the network" : "A device moved", { body: text }); } catch (e) {} }
}
function arm() { clearInterval(PM.timer); PM.timer = null; if (!PM.on || !api()) return; PM.timer = setInterval(() => scanAll(), Math.max(1, PM.every) * 60000); }
const ago = (t: number) => { const s = Math.round((Date.now() - t) / 1000); return s < 90 ? "just now" : s < 3600 ? `${Math.round(s / 60)} min ago` : s < 172800 ? `${Math.round(s / 3600)} h ago` : `${Math.round(s / 86400)} days ago`; };

export function PortMap() {
  const [, re] = useState(0), [q, setQ] = useState(""), [show, setShow] = useState("all"), [vend, setVend] = useState<Record<string, string>>({}), [name, setName] = useState(""), [err, setErr] = useState("");
  useEffect(() => { load(); const f = () => re((x) => x + 1); PM.subs.add(f); return () => { PM.subs.delete(f); }; }, []);
  const rows = Object.values(PM.hist), now = Date.now(), day = 86400000;
  const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const shown = useMemo(() => rows.filter((h) => (show === "all" || (show === "unknown" && !PM.known[h.mac]) || (show === "moved" && h.moves.length) || (show === "gone" && now - h.last > day) || (show === "known" && PM.known[h.mac])) &&
    (!words.length || words.every((w) => `${h.mac} ${h.mac.replace(/:/g, "")} ${h.ip} ${h.swName} ${h.port} ${h.vlan} ${PM.known[h.mac] || ""} ${vend[h.mac] || ""}`.toLowerCase().includes(w)))).sort((x, y) => y.last - x.last), [rows.length, show, q, PM.events.length, vend, re]);
  // the makers of the rows shown, from the IEEE list NetConfig carries
  useEffect(() => { let live = true; (async () => { const need = shown.slice(0, 300).map((h) => h.mac).filter((m) => !vend[m]); if (!need.length) return; const add: Record<string, string> = {};
    for (const m of need) { try { const v: any = await C.macVendor(m); add[m] = v.vendor || ""; } catch (e) { add[m] = ""; } } if (live) setVend((x) => ({ ...x, ...add })); })(); return () => { live = false; }; }, [shown.length, show, q]);
  const addSwitch = () => { setErr(""); const t = ST.t, why = ready(t); if (why) return setErr(why); const id = `${t.host.trim()}:${t.port}`;
    const sw: Sw = { id, host: t.host.trim(), port: t.port, version: t.version, user: t.v3.user, level: t.v3.level, authProto: t.v3.authProto, privProto: t.v3.privProto, name: name.trim() || t.host.trim() };
    PM.switches = [...PM.switches.filter((x) => x.id !== id), sw]; PM.secrets[id] = { community: t.community, authPass: t.v3.authPass, privPass: t.v3.privPass }; setName(""); save(); emit(); scanAll(id); };
  const unknown = rows.filter((h) => !PM.known[h.mac]).length, moved = rows.filter((h) => h.moves.length).length, gone = rows.filter((h) => now - h.last > day).length;
  const csv = () => ["MAC,Maker,Known as,IP,Switch,Port,VLAN,First seen,Last seen,Moves,Behind an uplink", ...shown.map((h) => [h.mac, vend[h.mac] || "", PM.known[h.mac] || "", h.ip, h.swName, h.port, h.vlan,
    new Date(h.first).toISOString(), new Date(h.last).toISOString(), h.moves.map((m) => `${new Date(m.at).toISOString()} ${m.from} -> ${m.to}`).join(" | "), h.uplink ? "yes" : ""].map(csvCell).join(","))].join("\r\n");
  return <div className="space-y-3" id="ncfPortMap">
    <div className={`${panel} space-y-3`}>
      <div className="flex flex-wrap items-end gap-2.5">
        <label className="flex flex-col gap-1.5 text-[12px] w-56" style={{ color: "#9aa3ad" }}>Name for the switch (optional)<input id="ncfPmName" className={fld} value={name} placeholder="Lobby access switch" onChange={(e) => setName(e.target.value)} /></label>
        <button type="button" id="ncfPmAdd" onClick={addSwitch} className="nct-go h-10 px-4 rounded-[10px] inline-flex items-center gap-2" style={{ "--c": "#A3E635" } as any}><Plus className="w-4 h-4" />Add the device at the top</button>
        <button type="button" id="ncfPmScan" disabled={!!PM.busy || !PM.switches.length} title={PM.switches.length ? undefined : "Add a switch first"} onClick={() => scanAll()} className="nc2-btn h-10 px-3.5 rounded-[10px] inline-flex items-center gap-1.5 disabled:opacity-50">{PM.busy ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4" />}{PM.busy ? `Reading ${PM.busy}…` : "Scan now"}</button>
        <span className="flex-1" />
        <label className="flex items-center gap-1.5" style={muted}><input type="checkbox" id="ncfPmOn" checked={PM.on} onChange={(e) => { PM.on = e.target.checked; save(); arm(); emit(); if (PM.on && PM.alerts && "Notification" in window) Notification.requestPermission().catch(() => {}); }} />Scan every</label>
        <select aria-label="Scan every" className={fld} value={PM.every} onChange={(e) => { PM.every = +e.target.value; save(); arm(); emit(); }}>{[[5, "5 minutes"], [15, "15 minutes"], [30, "30 minutes"], [60, "hour"]].map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
        <label className="flex items-center gap-1.5" style={muted}><input type="checkbox" checked={PM.alerts} onChange={(e) => { PM.alerts = e.target.checked; save(); emit(); }} /><BellRing className="w-3.5 h-3.5" />Alert on new or moved devices</label></div>
      {err && <div className="flex gap-2" style={{ color: "#fecaca" }}><CircleX className="w-4 h-4 mt-0.5" style={{ color: G.bad }} />{err}</div>}
      {PM.switches.length > 0 ? <div className="space-y-1" id="ncfPmSwitches">{PM.switches.map((s) => { const sc = PM.scans[s.id];
        return <div key={s.id} className="flex flex-wrap items-center gap-2" data-switch={s.name}><span className="w-2 h-2 rounded-full" style={{ background: !sc ? "#8a919b" : sc.err ? G.bad : G.ok }} /><span className="font-semibold text-slate-100">{s.name}</span>
          <span className="mono text-[12px]" style={muted}>{s.host}{s.port !== 161 ? `:${s.port}` : ""} · v{s.version}{s.version === "3" ? ` ${s.user}` : ""}</span>
          <span className="text-[12px]" style={{ color: sc && sc.err ? "#fecaca" : "#8a919b" }}>{!sc ? "not scanned yet" : sc.err || `${sc.count} MAC addresses · ${ago(sc.at)}`}</span>
          <button type="button" aria-label={`Scan ${s.name}`} disabled={!!PM.busy} className="text-slate-500 hover:text-slate-200 disabled:opacity-40" onClick={() => scanAll(s.id)}><RefreshCw className="w-3.5 h-3.5" /></button>
          <button type="button" aria-label={`Remove ${s.name}`} className="text-slate-500 hover:text-red-300" onClick={() => { PM.switches = PM.switches.filter((x) => x.id !== s.id); save(); emit(); }}><Trash2 className="w-3.5 h-3.5" /></button></div>; })}</div>
        : <p className="m-0" style={muted}>Type a switch at the top (its address and community or v3 user), then Add. NetConfig reads its MAC address and ARP tables, and keeps where every device is plugged in.</p>}
      <p className="m-0 text-[12px]" style={muted}>A port with more than <input aria-label="Uplink threshold" className="nc2-in w-12 h-6 rounded px-1 text-center mono" value={PM.uplinkAt} onChange={(e) => { PM.uplinkAt = Math.max(1, +e.target.value.replace(/\D/g, "") || 8); save(); emit(); }} /> MAC addresses is taken as an uplink to another switch, so a device is placed on the port it is alone on.</p></div>
    <div className="grid gap-3" style={{ gridTemplateColumns: "repeat(auto-fit,minmax(140px,1fr))" }}>
      {[["all", "Devices seen", G.blue, rows.length], ["unknown", "Not in known devices", G.warn, unknown], ["moved", "Moved", G.blue, moved], ["gone", "Not seen for a day", "#8a919b", gone], ["known", "Known", G.ok, rows.length - unknown]].map(([k, l, c, v]: any) =>
        <button key={k} type="button" data-pm={k} aria-pressed={show === k} onClick={() => setShow(k)} className="nct-stat text-left" style={show === k ? { borderColor: a(c, .6), background: a(c, .08) } : undefined}><div className="text-[11px] uppercase tracking-wide" style={muted}>{l}</div><div className="text-[24px] font-bold" style={{ color: c }}>{v}</div></button>)}</div>
    {PM.events.length > 0 && <div className={`${panel} space-y-1 max-h-40 overflow-auto`} id="ncfPmEvents"><div className="flex items-center"><h3 className="m-0 text-[14px] font-semibold text-slate-100">What changed</h3><button type="button" className="ml-auto text-[12px] text-slate-500 hover:text-slate-200" onClick={() => { PM.events = []; save(); emit(); }}>Clear</button></div>
      {PM.events.slice(0, 50).map((e, i) => <div key={i} className="flex items-center gap-2 text-[12.5px]">{e.kind === "new" ? <ShieldAlert className="w-4 h-4 flex-none" style={{ color: G.warn }} /> : <ArrowRightLeft className="w-4 h-4 flex-none" style={{ color: G.blue }} />}<span className="mono" style={muted}>{new Date(e.at).toLocaleString()}</span><span>{e.text}</span></div>)}</div>}
    {rows.length > 0 && <div className="flex flex-wrap items-center gap-2">
      <label className="flex items-center gap-2 h-9 px-3 rounded-lg border border-[#343a41] flex-1 max-w-[420px]" style={{ background: "#0f1113" }}><Search className="w-4 h-4 text-slate-500" /><input id="ncfPmSearch" aria-label="Search devices" className="flex-1 bg-transparent border-0 p-0 text-slate-100" style={{ outline: "none" }} placeholder="MAC (any format), IP, port, maker, name…" value={q} onChange={(e) => setQ(e.target.value)} /></label>
      <span style={muted}>{shown.length} shown</span><span className="flex-1" />
      {unknown > 0 && <button type="button" id="ncfPmKnowAll" className="nc2-btn h-8 px-3 rounded-lg inline-flex items-center gap-1.5 text-[12px]" onClick={() => { for (const h of rows) if (!PM.known[h.mac]) PM.known[h.mac] = vend[h.mac] ? vend[h.mac].split(/[ ,]/)[0] + " " + h.mac.slice(-5) : h.mac; save(); emit(); }}><ShieldCheck className="w-3.5 h-3.5" />Mark all {unknown} as known</button>}
      <button type="button" id="ncfPmCsv" className="nc2-btn h-8 px-3 rounded-lg inline-flex items-center gap-1.5 text-[12px]" onClick={() => saveFile(`switch port map ${stamp()}.csv`, csv())}><Download className="w-3.5 h-3.5" />CSV</button></div>}
    {rows.length > 0 && <div className="nct-panel rounded-[14px] border border-[#2a2e34] bg-[#1a1d21] overflow-auto max-h-[620px]"><table className="w-full text-[12.5px]" id="ncfPmTable"><thead className="sticky top-0" style={{ background: "#1a1d21" }}><tr style={muted}>
      <th className="text-left">Device</th><th className="text-left">IP</th><th className="text-left">Plugged into</th><th className="text-left">VLAN</th><th className="text-left">Last seen</th><th className="text-left">First seen</th><th className="text-left">Moves</th><th></th></tr></thead>
      <tbody>{shown.slice(0, 2000).map((h) => { const k = PM.known[h.mac], old = now - h.last > day;
        return <tr key={h.mac} data-mac={h.mac} style={{ opacity: old ? .6 : 1 }}><td><div className="flex items-center gap-1.5">{k ? <ShieldCheck className="w-3.5 h-3.5 flex-none" style={{ color: G.ok }} /> : <ShieldAlert className="w-3.5 h-3.5 flex-none" style={{ color: G.warn }} />}
          <span className="mono text-slate-100">{h.mac}</span></div><div className="text-[11.5px] truncate max-w-[260px]" style={muted}>{k ? <span className="text-slate-300">{k}</span> : "not known"}{vend[h.mac] ? ` · ${vend[h.mac]}` : ""}</div></td>
          <td className="mono">{h.ip || <span style={muted}>—</span>}</td><td><span className="text-slate-100">{h.swName}</span> <span className="mono">{h.port}</span>{h.uplink && <span className="ml-1.5 text-[11px] px-1 rounded" style={{ background: "#24282e", color: "#b9bec6" }} title="Only seen behind an uplink: it is on another switch">behind an uplink</span>}</td>
          <td className="mono">{h.vlan || "—"}</td><td style={{ color: old ? G.bad : undefined }}>{ago(h.last)}</td><td style={muted}>{new Date(h.first).toLocaleDateString()}</td>
          <td title={h.moves.map((m) => `${new Date(m.at).toLocaleString()}: ${m.from} → ${m.to}`).join("\n")}>{h.moves.length ? <span style={{ color: G.blue }}>{h.moves.length} · last from {h.moves[0].from}</span> : <span style={muted}>—</span>}</td>
          <td className="whitespace-nowrap">{k ? <button type="button" aria-label={`Forget ${h.mac}`} className="text-[12px] text-slate-500 hover:text-slate-200" onClick={() => { delete PM.known[h.mac]; save(); emit(); }}>Not known</button>
            : <button type="button" aria-label={`Mark ${h.mac} as known`} className="text-[12px] inline-flex items-center gap-1" style={{ color: G.ok }} onClick={() => { const n = window.prompt(`A name for ${h.mac}`, vend[h.mac] ? vend[h.mac].split(/[ ,]/)[0] : ""); if (n === null) return; PM.known[h.mac] = n.trim() || h.mac; save(); emit(); }}><Check className="w-3.5 h-3.5" />Known</button>}</td></tr>; })}</tbody></table></div>}
    {!rows.length && PM.switches.length > 0 && !PM.busy && <div className={`${panel} text-center`} style={muted}>No MAC addresses yet. Scan now, or check the switch's errors above.</div>}
    <p className="m-0 text-[12px]" style={muted}>The scans run while NetConfig is open, even with this tab closed. The first scan learns what is there; after it, a device that isn't known raises "New device".</p>
  </div>;
}
export const _portMapTest = { PM, readSwitch, scanAll, macOf };
