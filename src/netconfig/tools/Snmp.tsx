// SNMP tools (market report, Dec 2026, Must #8: "SNMP suite: MIB browser, walker, trap receiver, live interface and CPU
// graphs", on the SNMP engine E2). One tab with four parts that share the device at the top:
//   MIB browser   the MIB tree (built in, plus the MIB files you load), each object explained, with Get, Get next, Walk
//                 and Set on the device
//   SNMP walk     a whole branch or table of the device, named by MIB, as a list or as a table, with CSV export
//   Trap receiver traps and informs (v1, v2c, v3) as they arrive, named, coloured by kind and searchable
//   Live graphs   traffic, errors and status of every port, plus CPU and memory, polled on a timer
// The engine is electron/snmp.js (desktop app). As a web page the MIB tree still works; asking a device needs the app.
import { useEffect, useMemo, useRef, useState } from "react";
import { Search, Play, Square, Copy, Check, RefreshCw, ChevronRight, ChevronDown, FolderTree, ListTree, BellRing, ChartLine, Cable, FileUp, Trash2, Download, Eye, EyeOff,
  Table as TableIcon, List, Send, Cpu, MemoryStick, CircleCheck, CircleX, TriangleAlert, Info, Folder, Leaf, Bell, X, Pause } from "lucide-react";
import { desktop } from "../../lib/desktop";
import { downloads } from "../../lib/files";
import * as MIB from "./mib";
import { toolColor } from "./Hub";
import { PortMap, PM } from "./PortMap";

const api = (): any => { const d = desktop(); return d && d.snmp ? d.snmp : null; };
const a = (c, x) => c + Math.round(x * 255).toString(16).padStart(2, "0");
const vars = (c) => ({ "--c": c, "--c10": a(c, .10), "--c15": a(c, .15), "--c25": a(c, .25), "--c40": a(c, .4) }) as any;
const G = { ok: "#34D399", warn: "#FBBF24", bad: "#F87171", off: "#8a919b", blue: "#60A5FA" };
// The two series colours of the graphs, checked for colour-blind readers on this dark surface (In blue, Out orange),
// and a third for a third CPU.
const SERIES = ["#338ced", "#e76624", "#00a888"];
const C = () => toolColor("snmpmib");
const panel = "nct-panel rounded-[14px] border border-[#2a2e34] bg-[#1a1d21] p-4", muted = { color: "#8a919b" }, fld = "nc2-in h-10 rounded-[10px] px-3 text-[13px]";
const copy = (t) => { try { navigator.clipboard.writeText(t); } catch (e) {} };
export const csvCell = (v) => { const s = String(v == null ? "" : v); return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
export const saveFile = async (name, text, type = "text/csv") => downloads.save({ filename: name, data: new Blob([text], { type }) });
export const stamp = () => new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-");

// ======================================================================================================================
// The device: kept for every part of the tab. Communities and v3 passwords stay in memory only, until NetConfig closes.
// ======================================================================================================================
export type Target = { host: string; port: number; version: "1" | "2c" | "3"; community: string; timeout: number; retries: number;
  v3: { user: string; level: "noAuthNoPriv" | "authNoPriv" | "authPriv"; authProto: string; authPass: string; privProto: string; privPass: string; context: string } };
const TKEY = "netconfig.snmp";
const blankT: Target = { host: "", port: 161, version: "2c", community: "public", timeout: 3000, retries: 1, v3: { user: "", level: "authPriv", authProto: "SHA", authPass: "", privProto: "AES", privPass: "", context: "" } };
export const ST = { t: { ...blankT, v3: { ...blankT.v3 } } as Target, recent: [] as string[], subs: new Set<() => void>(), info: null as any };
(() => { try { const j = JSON.parse(localStorage.getItem(TKEY) || "{}"); if (j.t) ST.t = { ...ST.t, ...j.t, community: ST.t.community, v3: { ...ST.t.v3, ...(j.t.v3 || {}), authPass: "", privPass: "" } }; ST.recent = j.recent || []; } catch (e) {} })();
const saveT = () => { try { const { community, v3, ...rest } = ST.t; const { authPass, privPass, ...v } = v3; localStorage.setItem(TKEY, JSON.stringify({ t: { ...rest, v3: v }, recent: ST.recent.slice(0, 12) })); } catch (e) {} };
const setT = (p: Partial<Target>) => { ST.t = { ...ST.t, ...p, v3: { ...ST.t.v3, ...(p.v3 || {}) } }; saveT(); for (const f of ST.subs) f(); };
const useT = () => { const [, re] = useState(0); useEffect(() => { const f = () => re(n => n + 1); ST.subs.add(f); return () => { ST.subs.delete(f); }; }, []); return ST.t; };
export const ready = (t: Target) => !t.host.trim() ? "Type the device's address at the top." : t.version === "3" && !t.v3.user.trim() ? "Type the v3 user name." :
  t.version === "3" && t.v3.level !== "noAuthNoPriv" && !t.v3.authPass ? "Type the v3 authentication password." : t.version === "3" && t.v3.level === "authPriv" && !t.v3.privPass ? "Type the v3 privacy password." : "";
const remember = (h) => { ST.recent = [h, ...ST.recent.filter(x => x !== h)].slice(0, 12); saveT(); };
export const label = (t: Target) => `${t.host}${t.port !== 161 ? `:${t.port}` : ""} · ${t.version === "3" ? `v3 ${t.v3.user}` : `v${t.version}`}`;

function Secret({ value, set, l, id = "", width = "w-44" }: { value: string; set: (v: string) => void; l: string; id?: string; width?: string }) { const [show, setShow] = useState(false);
  return <label className={`flex flex-col gap-1.5 text-[12px] ${width}`} style={{ color: "#9aa3ad" }}>{l}<span className="relative"><input id={id} aria-label={l} type={show ? "text" : "password"} className={`${fld} w-full pr-9 mono`} value={value} autoComplete="off" spellCheck={false} onChange={(e) => set(e.target.value)} />
    <button type="button" aria-label={show ? `Hide ${l}` : `Show ${l}`} onClick={() => setShow(s => !s)} className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-200">{show ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}</button></span></label>; }
const Lbl = ({ l, children, w = "" }) => <label className={`flex flex-col gap-1.5 text-[12px] ${w}`} style={{ color: "#9aa3ad" }}>{l}{children}</label>;

// The device bar at the top of the tab.
function TargetBar({ devices = [] as any[] }) {
  const t = useT(), [more, setMore] = useState(false), [busy, setBusy] = useState(false), [info, setInfo] = useState<any>(ST.info), app = !!api();
  const test = async () => { const why = ready(t); if (why) return setInfo({ err: why }); setBusy(true);
    const r = await api().get(t, ["1.3.6.1.2.1.1.5.0", "1.3.6.1.2.1.1.1.0", "1.3.6.1.2.1.1.3.0", "1.3.6.1.2.1.1.2.0", "1.3.6.1.2.1.1.6.0"]).catch(e => ({ ok: false, message: e.message })); setBusy(false);
    if (!r.ok) { ST.info = { err: r.message }; return setInfo(ST.info); } remember(t.host.trim());
    const v = Object.fromEntries(r.rows.map(x => [x.oid, x])), ent = String((v["1.3.6.1.2.1.1.2.0"] || {}).value || "").match(/^1\.3\.6\.1\.4\.1\.(\d+)/);
    ST.info = { at: label(t), name: (v["1.3.6.1.2.1.1.5.0"] || {}).value, descr: (v["1.3.6.1.2.1.1.1.0"] || {}).value, up: (v["1.3.6.1.2.1.1.3.0"] || {}).value, loc: (v["1.3.6.1.2.1.1.6.0"] || {}).value,
      maker: ent ? MIB.ENTERPRISES[ent[1]] || `enterprise ${ent[1]}` : "" }; setInfo(ST.info); };
  const opts = [...new Set([...ST.recent, ...(devices || []).map(d => d.ip || d.host).filter(Boolean)])];
  return <div className={`${panel} space-y-3`} id="ncfSnmpTarget">
    <div className="flex flex-wrap items-end gap-2.5">
      <Lbl l="Device" w="flex-1 min-w-[200px]"><input id="ncfSnmpHost" list="ncfSnmpHosts" className={`${fld} mono`} placeholder="10.0.0.1 or core-sw.hotel.local" value={t.host} spellCheck={false}
        onChange={(e) => { const v = e.target.value, d = (devices || []).find(x => x.name === v); setT({ host: d ? d.ip || d.host : v }); }} onKeyDown={(e) => { if (e.key === "Enter") test(); }} />
        <datalist id="ncfSnmpHosts">{opts.map(h => <option key={h} value={h}>{((devices || []).find(d => (d.ip || d.host) === h) || {}).name || ""}</option>)}</datalist></Lbl>
      <Lbl l="Version"><span className="inline-flex rounded-[10px] p-0.5 border border-[#343a41]" role="radiogroup" aria-label="SNMP version" style={{ background: "#0f1113" }}>
        {(["1", "2c", "3"] as const).map(v => <button key={v} type="button" role="radio" aria-checked={t.version === v} data-ver={v} onClick={() => setT({ version: v })} className="h-9 px-3.5 rounded-[8px] font-semibold"
          style={t.version === v ? { background: a(C(), .2), color: "#fff", boxShadow: `inset 0 0 0 1px ${a(C(), .5)}` } : { color: "#b9bec6" }}>v{v}</button>)}</span></Lbl>
      {t.version !== "3" ? <Secret id="ncfSnmpCommunity" l="Community" value={t.community} set={(v) => setT({ community: v })} />
        : <><Lbl l="User" w="w-36"><input id="ncfSnmpUser" className={`${fld} mono`} value={t.v3.user} spellCheck={false} onChange={(e) => setT({ v3: { user: e.target.value } as any })} /></Lbl>
          <Lbl l="Security"><select aria-label="Security level" className={fld} value={t.v3.level} onChange={(e) => setT({ v3: { level: e.target.value } as any })}>
            <option value="authPriv">Sign and encrypt (authPriv)</option><option value="authNoPriv">Sign only (authNoPriv)</option><option value="noAuthNoPriv">None (noAuthNoPriv)</option></select></Lbl></>}
      <button type="button" id="ncfSnmpTest" disabled={busy || !app} onClick={test} className="nct-go h-10 px-4 rounded-[10px] inline-flex items-center gap-2 disabled:opacity-50" style={vars(C())}>{busy ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4" />}Test</button>
      <button type="button" id="ncfSnmpMoreBtn" onClick={() => setMore(m => !m)} aria-expanded={more} className="nc2-btn h-10 px-3 rounded-[10px] inline-flex items-center gap-1">{more ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}More</button></div>
    {t.version === "3" && t.v3.level !== "noAuthNoPriv" && <div className="flex flex-wrap items-end gap-2.5" id="ncfSnmpV3">
      <Lbl l="Authentication"><select aria-label="Authentication protocol" className={fld} value={t.v3.authProto} onChange={(e) => setT({ v3: { authProto: e.target.value } as any })}>{["MD5", "SHA", "SHA-224", "SHA-256", "SHA-384", "SHA-512"].map(x => <option key={x} value={x}>{x === "SHA" ? "SHA-1" : x}</option>)}</select></Lbl>
      <Secret id="ncfSnmpAuthPass" l="Authentication password" value={t.v3.authPass} set={(v) => setT({ v3: { authPass: v } as any })} width="w-52" />
      {t.v3.level === "authPriv" && <><Lbl l="Privacy"><select aria-label="Privacy protocol" className={fld} value={t.v3.privProto} onChange={(e) => setT({ v3: { privProto: e.target.value } as any })}>
        {[["AES", "AES-128"], ["AES-192", "AES-192"], ["AES-256", "AES-256"], ["AES-192-C", "AES-192 (Cisco)"], ["AES-256-C", "AES-256 (Cisco)"], ["DES", "DES"]].map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Lbl>
        <Secret id="ncfSnmpPrivPass" l="Privacy password" value={t.v3.privPass} set={(v) => setT({ v3: { privPass: v } as any })} width="w-52" /></>}</div>}
    {more && <div className="flex flex-wrap items-end gap-2.5" id="ncfSnmpMore">
      <Lbl l="Port" w="w-24"><input aria-label="Port" className={`${fld} mono`} value={t.port} onChange={(e) => setT({ port: +e.target.value.replace(/\D/g, "") || 161 })} /></Lbl>
      <Lbl l="Wait for an answer"><select aria-label="Timeout" className={fld} value={t.timeout} onChange={(e) => setT({ timeout: +e.target.value })}>{[[1000, "1 second"], [3000, "3 seconds"], [5000, "5 seconds"], [10000, "10 seconds"]].map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Lbl>
      <Lbl l="Tries again"><select aria-label="Retries" className={fld} value={t.retries} onChange={(e) => setT({ retries: +e.target.value })}>{[0, 1, 2, 3].map(v => <option key={v} value={v}>{v}</option>)}</select></Lbl>
      {t.version === "3" && <Lbl l="Context name (optional)" w="w-44"><input aria-label="Context name" className={`${fld} mono`} value={t.v3.context} onChange={(e) => setT({ v3: { context: e.target.value } as any })} /></Lbl>}
      <span className="text-[12px] pb-2.5" style={muted}>Communities and v3 passwords are kept only until NetConfig closes.</span></div>}
    {info && (info.err ? <div className="flex gap-2 items-start" id="ncfSnmpInfo" style={{ color: "#fecaca" }}><CircleX className="w-4 h-4 mt-0.5 flex-none" style={{ color: G.bad }} />{info.err}</div>
      : <div className="flex flex-wrap gap-x-5 gap-y-1 items-center" id="ncfSnmpInfo"><span className="inline-flex items-center gap-1.5 font-semibold text-slate-100"><CircleCheck className="w-4 h-4" style={{ color: G.ok }} />{info.name || "(no name)"}</span>
        {info.maker && <span><span style={muted}>Maker </span>{info.maker}</span>}{typeof info.up === "number" && <span><span style={muted}>Up </span>{MIB.fmtTicks(info.up).replace(/ \d+s$/, "")}</span>}
        {info.loc && <span><span style={muted}>Location </span>{info.loc}</span>}<span className="basis-full text-[12px] truncate" style={muted} title={info.descr}>{info.descr}</span></div>)}
  </div>;
}

// ======================================================================================================================
// Results, as a list
// ======================================================================================================================
const typeShort = { OctetString: "STRING", Integer: "INTEGER", OID: "OID", TimeTicks: "Timeticks", Counter32: "Counter32", Counter64: "Counter64", Gauge32: "Gauge32", IpAddress: "IpAddress", Opaque: "Opaque" };
const asText = (rows) => rows.map(r => `${MIB.nameOf(r.oid, true)} = ${typeShort[r.type] ? `${typeShort[r.type]}: ` : ""}${MIB.fmtValue(r)}`).join("\n");
const asCsv = (rows) => ["OID,Name,Type,Value", ...rows.map(r => [r.oid, MIB.nameOf(r.oid), r.type, MIB.fmtValue(r)].map(csvCell).join(","))].join("\r\n");
function VbList({ rows, max = 2000, id = "" }) {
  const shown = rows.slice(0, max);
  return <div className="nct-panel rounded-[14px] border border-[#2a2e34] bg-[#1a1d21] overflow-auto max-h-[560px]" id={id}>
    <table className="w-full text-[12.5px]"><thead className="sticky top-0" style={{ background: "#1a1d21" }}><tr style={muted}><th className="text-left">Name</th><th className="text-left">Value</th><th className="text-left">Type</th><th className="text-left">OID</th></tr></thead>
      <tbody>{shown.map((r, i) => { const v = MIB.fmtValue(r), miss = r.value == null;
        return <tr key={r.oid + i} data-oid={r.oid}><td className="mono whitespace-nowrap text-slate-100">{MIB.nameOf(r.oid)}</td><td className="mono break-all" style={{ color: miss ? G.warn : undefined }}>{v}</td>
          <td className="whitespace-nowrap" style={muted}>{r.type}</td><td className="mono whitespace-nowrap" style={muted}>{r.oid}</td></tr>; })}</tbody></table>
    {rows.length > max && <p className="m-0 p-3" style={muted}>Showing {max.toLocaleString()} of {rows.length.toLocaleString()}. Filter to narrow it, or export them all as CSV.</p>}</div>;
}
// Rows of a table (columns of one entry, by index) laid out as a grid, like the table on the device.
function pivot(rows) {
  const cols: string[] = [], byIdx = new Map<string, Record<string, any>>();
  for (const r of rows) { const { node: n, suffix } = MIB.lookup(r.oid); if (!n || !suffix) return null;
    // a column no loaded MIB names still has its place: the entry's column number
    let col = n.name, idx = suffix; if (n.kind === "entry") { const p = suffix.split("."); if (p.length < 2) return null; col = `${n.name}.${p[0]}`; idx = p.slice(1).join("."); } else if (n.kind !== "column") return null;
    if (!cols.includes(col)) cols.push(col); const row = byIdx.get(idx) || {}; row[col] = r; byIdx.set(idx, row); }
  if (cols.length < 2 || !byIdx.size) return null;
  return { cols, rows: [...byIdx.entries()].sort((x, y) => MIB.cmpOid(x[0], y[0])) };
}
function VbGrid({ grid, id = "" }) {
  return <div className="nct-panel rounded-[14px] border border-[#2a2e34] bg-[#1a1d21] overflow-auto max-h-[560px]" id={id}>
    <table className="w-full text-[12.5px]"><thead className="sticky top-0" style={{ background: "#1a1d21" }}><tr style={muted}><th className="text-left">Index</th>{grid.cols.map(c => <th key={c} className="text-left whitespace-nowrap">{c}</th>)}</tr></thead>
      <tbody>{grid.rows.slice(0, 2000).map(([idx, r]) => <tr key={idx}><td className="mono" style={muted}>{idx}</td>{grid.cols.map(c => <td key={c} className="mono whitespace-nowrap">{r[c] ? MIB.fmtValue(r[c]) : ""}</td>)}</tr>)}</tbody></table></div>;
}
function CopyBtn({ text, label: l = "Copy", id = "" }) { const [d, setD] = useState(false);
  return <button type="button" id={id} className="nc2-btn inline-flex items-center gap-1.5 h-8 px-3 rounded-lg text-[12px]" onClick={() => { copy(typeof text === "function" ? text() : text); setD(true); setTimeout(() => setD(false), 1200); }}>{d ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}{d ? "Copied" : l}</button>; }
const Err = ({ m, id = "" }) => m ? <div className="flex gap-2 items-start" id={id} style={{ color: "#fecaca" }}><CircleX className="w-4 h-4 mt-0.5 flex-none" style={{ color: G.bad }} />{m}</div> : null;
const NeedApp = () => <div className={`${panel} flex gap-3 items-start`} id="ncfSnmpNoApp"><Info className="w-5 h-5 flex-none" style={{ color: G.warn }} /><div><div className="font-semibold text-slate-100">Asking a device over SNMP runs in the NetConfig desktop app</div>
  <div style={muted} className="mt-1">A web page can't send SNMP (UDP). The MIB browser still works here: browse the tree, search it and load MIB files.</div></div></div>;

// ======================================================================================================================
// MIB browser
// ======================================================================================================================
const KIND_ICON = { table: TableIcon, entry: List, column: Leaf, scalar: Leaf, notification: Bell, group: Folder, node: Folder };
const KIND_WORD = { table: "Table", entry: "Table row (entry)", column: "Column of a table", scalar: "Object (one value)", notification: "Notification (trap)", group: "Group", node: "Branch" };
const writable = (n) => n && /read-write|read-create/.test(String(n.access || ""));
function Tree({ sel, onSel, open, setOpen }) {
  const row = (n: MIB.MibNode, depth: number) => { const kids = MIB.children(n.oid), isOpen = open.has(n.oid), I = KIND_ICON[n.kind || "node"] || Folder;
    return <div key={n.oid}><div role="treeitem" aria-selected={sel === n.oid} aria-expanded={kids.length ? isOpen : undefined} data-node={n.name} tabIndex={-1}
      onClick={() => { onSel(n.oid); if (kids.length && !isOpen) setOpen(new Set([...open, n.oid])); }} className="flex items-center gap-1 h-7 pr-2 rounded-md cursor-pointer hover:bg-[#22262b]"
      style={{ paddingLeft: 4 + depth * 14, background: sel === n.oid ? a(C(), .16) : undefined, color: sel === n.oid ? "#fff" : "#cfd4da" }}>
      <span className="w-4 flex-none" onClick={(e) => { if (!kids.length) return; e.stopPropagation(); const s = new Set(open); isOpen ? s.delete(n.oid) : s.add(n.oid); setOpen(s); }}>{kids.length ? isOpen ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" /> : null}</span>
      <I className="w-3.5 h-3.5 flex-none" style={{ color: n.kind === "notification" ? G.warn : n.kind === "column" || n.kind === "scalar" ? G.ok : n.kind === "table" || n.kind === "entry" ? G.blue : "#8a919b" }} />
      <span className="truncate">{n.module === "(implied)" ? <span style={muted}>{n.name}</span> : n.name}</span><span className="text-[11px] ml-auto pl-2" style={muted}>{n.oid.split(".").pop()}</span></div>
      {isOpen && kids.map(k => row(k, depth + 1))}</div>; };
  return <div role="tree" aria-label="MIB tree" className="text-[12.5px]">{MIB.roots().map(n => row(n, 0))}</div>;
}
function Browser({ start = "" }) {
  const t = useT(), app = !!api(), [, re] = useState(0);
  const [sel, setSel] = useState(start || "1.3.6.1.2.1.1.5"), [open, setOpen] = useState(() => new Set(MIB.pathTo(start || "1.3.6.1.2.1.1.5"))), [q, setQ] = useState("");
  const [rows, setRows] = useState<any[]>([]), [err, setErr] = useState(""), [busy, setBusy] = useState(""), [sv, setSv] = useState(""), [stype, setStype] = useState(""), [inst, setInst] = useState(""), [msg, setMsg] = useState("");
  const fileRef = useRef<HTMLInputElement>(null), walkId = useRef("");
  const n = MIB.node(sel), hits = useMemo(() => MIB.search(q), [q, MIB.mibVersion()]);
  useEffect(() => { setInst(n && n.kind === "scalar" ? "0" : ""); setStype(MIB.setTypeOf(n)); setSv(""); }, [sel]);
  const go = (o) => { setSel(o); setOpen(new Set([...open, ...MIB.pathTo(o)])); setQ(""); setTimeout(() => { const el = document.querySelector(`#ncfMibTree [aria-selected="true"]`); el && (el as any).scrollIntoView({ block: "nearest" }); }, 50); };
  const oidOf = () => n ? `${n.oid}${inst.trim() ? `.${inst.trim().replace(/^\./, "")}` : ""}` : "";
  const act = async (kind) => { setErr(""); const why = ready(t); if (why) return setErr(why); if (!n) return; const s = api();
    if (kind === "walk") { setRows([]); setBusy("walk"); const got: any[] = [];
      const r = await s.walk(t, n.oid, { rows: (x) => { got.push(...x); setRows([...got]); }, end: (x) => { setBusy(""); walkId.current = ""; if (!x.ok && !x.stopped) setErr(x.message); else if (!got.length) setErr("Nothing under that object on this device."); } });
      if (!r.ok) { setBusy(""); setErr(r.message); } else walkId.current = r.id; return; }
    setBusy(kind);
    const r = kind === "set" ? await s.set(t, [{ oid: oidOf(), type: stype, value: sv }]) : kind === "next" ? await s.next(t, [oidOf()]) : await s.get(t, [oidOf()]);
    setBusy(""); if (!r.ok) return setErr(r.message); setRows(r.rows); if (kind === "set") setErr(""); };
  const load = async (files: FileList | null) => { if (!files || !files.length) return; const list = await Promise.all([...files].map(async f => ({ name: f.name, text: await f.text() })));
    const r = MIB.loadMibs(list); re(x => x + 1);
    setMsg([r.modules.length ? `Loaded ${r.modules.map(m => `${m.module} (${m.count})`).join(", ")}.` : "", r.missing.length ? `Some objects wait for another MIB that defines ${r.missing.slice(0, 5).join(", ")}: load it too.` : "", ...r.errors].filter(Boolean).join(" ") || "Nothing was found in that file.");
    if (fileRef.current) fileRef.current.value = ""; };
  const mods = MIB.loadedMibs(), grid = useMemo(() => pivot(rows), [rows]);
  return <div className="space-y-3" id="ncfMib">
    <div className="grid gap-3" style={{ gridTemplateColumns: "minmax(280px,360px) minmax(0,1fr)" }}>
      <div className={`${panel} flex flex-col gap-2 min-h-[520px] max-h-[640px]`}>
        <label className="flex items-center gap-2 h-10 px-3 rounded-[10px] border border-[#343a41]" style={{ background: "#0f1113" }}><Search className="w-4 h-4 text-slate-500" />
          <input id="ncfMibSearch" aria-label="Search the MIB" className="flex-1 min-w-0 bg-transparent border-0 p-0 text-slate-100" style={{ outline: "none" }} placeholder="Search: ifInErrors, cpu, 1.3.6.1.2.1.2…" value={q} onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") { const r = MIB.resolve(q); if (r && MIB.lookup(r).node) go(MIB.lookup(r).node!.oid); else if (hits[0]) go(hits[0].oid); } }} /></label>
        <div className="flex-1 overflow-auto" id="ncfMibTree">{q.trim() ? <div id="ncfMibHits">{hits.map(h => <button key={h.oid} type="button" data-hit={h.name} onClick={() => go(h.oid)} className="w-full text-left px-2 py-1.5 rounded-md hover:bg-[#22262b] block">
          <div className="text-slate-100">{h.name} <span className="text-[11px]" style={muted}>{h.module}</span></div><div className="mono text-[11px]" style={muted}>{h.oid}</div></button>)}{!hits.length && <p style={muted}>Nothing matches.</p>}</div>
          : <Tree sel={sel} onSel={setSel} open={open} setOpen={setOpen} />}</div>
        <div className="pt-2 border-t border-[#2a2e34] space-y-1.5">
          <input ref={fileRef} type="file" multiple accept=".mib,.my,.txt,.mi2,text/plain" className="hidden" id="ncfMibFile" onChange={(e) => load(e.target.files)} />
          <button type="button" id="ncfMibLoad" onClick={() => fileRef.current && fileRef.current.click()} className="nc2-btn h-9 px-3 rounded-[10px] inline-flex items-center gap-2 w-full justify-center"><FileUp className="w-4 h-4" />Load MIB files</button>
          {msg && <p className="m-0 text-[12px]" id="ncfMibMsg" style={{ color: /wait|not a MIB|Nothing/.test(msg) ? G.warn : G.ok }}>{msg}</p>}
          {mods.length > 0 && <div className="text-[12px] space-y-0.5 max-h-24 overflow-auto" id="ncfMibMods">{mods.map(m => <div key={m.module} className="flex items-center gap-1.5"><span className="truncate text-slate-200">{m.module}</span><span style={muted}>{m.count}</span>
            <button type="button" aria-label={`Remove ${m.module}`} className="ml-auto text-slate-500 hover:text-red-300" onClick={() => { MIB.unloadMib(m.module); re(x => x + 1); }}><X className="w-3.5 h-3.5" /></button></div>)}</div>}
          <p className="m-0 text-[11.5px]" style={muted}>{MIB.nodeCount().toLocaleString()} objects. Load the MIBs from your switch or firewall maker to name their own objects.</p></div></div>
      <div className="space-y-3 min-w-0">
        {n ? <div className={`${panel} space-y-2.5`} id="ncfMibNode">
          <div className="flex flex-wrap items-center gap-2 text-[12px]" style={muted}>{MIB.pathTo(n.oid).slice(-6).map((o, i, l) => { const x = MIB.node(o); return <span key={o} className="inline-flex items-center gap-1">{i > 0 && <ChevronRight className="w-3 h-3" />}<button type="button" className="hover:text-white" onClick={() => go(o)}>{x ? x.name : o}</button></span>; })}</div>
          <div className="flex flex-wrap items-center gap-3"><h3 className="m-0 text-[20px] font-bold text-white mono" id="ncfMibName">{n.name}</h3><span className="px-2 py-0.5 rounded-full text-[11px] font-semibold" style={{ background: a(C(), .15), color: C() }}>{KIND_WORD[n.kind || "node"]}</span>
            <span style={muted}>{n.module === "(implied)" ? "not named by any loaded MIB" : n.module}</span></div>
          <div className="grid gap-x-6 gap-y-1 text-[12.5px]" style={{ gridTemplateColumns: "max-content 1fr" }}>
            <span style={muted}>OID</span><span className="mono flex items-center gap-2" id="ncfMibOid">{n.oid}<CopyBtn text={n.oid} /></span>
            {n.syntax && <><span style={muted}>Syntax</span><span className="mono">{n.syntax}</span></>}{n.access && <><span style={muted}>Access</span><span>{n.access}</span></>}
            {n.status && n.status !== "current" && <><span style={muted}>Status</span><span style={{ color: G.warn }}>{n.status}</span></>}{n.units && <><span style={muted}>Units</span><span>{n.units}</span></>}
            {n.index && n.index.length > 0 && <><span style={muted}>Index</span><span className="mono">{n.index.join(", ")}</span></>}
            {n.objects && n.objects.length > 0 && <><span style={muted}>{n.kind === "notification" ? "Carries" : "Objects"}</span><span className="mono">{n.objects.join(", ")}</span></>}
            {n.enums && <><span style={muted}>Values</span><span className="mono">{Object.entries(n.enums).map(([k, v]) => `${v}(${k})`).join("  ")}</span></>}</div>
          {n.desc && <p className="m-0 text-[13px] leading-relaxed whitespace-pre-line text-slate-300 max-h-40 overflow-auto" id="ncfMibDesc">{n.desc}</p>}
          {n.kind !== "notification" && <div className="flex flex-wrap items-end gap-2 pt-1">
            {(n.kind === "scalar" || n.kind === "column") && <Lbl l={n.kind === "column" ? "Row (index)" : "Instance"} w="w-28"><input id="ncfMibInst" aria-label="Instance" className={`${fld} mono`} value={inst} placeholder={n.kind === "column" ? "1" : "0"} onChange={(e) => setInst(e.target.value)} /></Lbl>}
            <button type="button" id="ncfMibGet" disabled={!app || !!busy} onClick={() => act("get")} className="nct-go h-10 px-4 rounded-[10px] inline-flex items-center gap-2 disabled:opacity-50" style={vars(C())}>{busy === "get" ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4" />}Get</button>
            <button type="button" id="ncfMibNext" disabled={!app || !!busy} onClick={() => act("next")} className="nc2-btn h-10 px-3.5 rounded-[10px] disabled:opacity-50">Get next</button>
            {busy === "walk" ? <button type="button" onClick={() => walkId.current && api().stop(walkId.current)} className="nc2-btn h-10 px-3.5 rounded-[10px] inline-flex items-center gap-1.5"><Square className="w-4 h-4" />Stop</button>
              : <button type="button" id="ncfMibWalk" disabled={!app || !!busy} onClick={() => act("walk")} className="nc2-btn h-10 px-3.5 rounded-[10px] inline-flex items-center gap-1.5 disabled:opacity-50"><ListTree className="w-4 h-4" />Walk from here</button>}
            {writable(n) && <><span className="w-px h-8 bg-[#2a2e34] mx-1" />
              <Lbl l="New value" w="w-48"><input id="ncfMibSetValue" aria-label="New value" className={`${fld} mono`} value={sv} onChange={(e) => setSv(e.target.value)} placeholder={n.enums ? Object.keys(n.enums)[0] : ""} /></Lbl>
              <Lbl l="Type"><select aria-label="Set type" className={fld} value={stype} onChange={(e) => setStype(e.target.value)}>{["Integer", "OctetString", "Hex", "Gauge32", "TimeTicks", "IpAddress", "OID", "Counter32"].map(x => <option key={x}>{x}</option>)}</select></Lbl>
              <button type="button" id="ncfMibSet" disabled={!app || !!busy || sv === ""} onClick={() => act("set")} className="nc2-btn h-10 px-3.5 rounded-[10px] disabled:opacity-50" style={{ borderColor: a(G.warn, .5) }}>Set</button></>}</div>}
          {!app && <p className="m-0 text-[12px]" style={muted}>Get, Walk and Set run in the NetConfig desktop app.</p>}
          <Err m={err} id="ncfMibErr" /></div> : <div className={panel} style={muted}>Pick an object in the tree.</div>}
        {rows.length > 0 && <><div className="flex flex-wrap items-center gap-2"><span className="font-semibold text-slate-100">{rows.length.toLocaleString()} value{rows.length === 1 ? "" : "s"}</span><span style={muted}>from {label(t)}</span><span className="flex-1" />
          <CopyBtn text={() => asText(rows)} label="Copy as text" /><button type="button" className="nc2-btn h-8 px-3 rounded-lg inline-flex items-center gap-1.5 text-[12px]" onClick={() => saveFile(`snmp ${t.host} ${stamp()}.csv`, asCsv(rows))}><Download className="w-3.5 h-3.5" />CSV</button></div>
          {grid ? <VbGrid grid={grid} id="ncfMibOut" /> : <VbList rows={rows} id="ncfMibOut" />}</>}
      </div></div></div>;
}

// ======================================================================================================================
// SNMP walk
// ======================================================================================================================
const PRESETS = [["system", "System"], ["ifTable", "Interfaces"], ["ifXTable", "Interface names and 64-bit counters"], ["ipNetToMediaTable", "ARP table"], ["dot1qTpFdbTable", "MAC table (VLANs)"],
  ["dot1dTpFdbTable", "MAC table"], ["lldpRemTable", "LLDP neighbours"], ["entPhysicalTable", "Hardware and serials"], ["hrStorageTable", "Memory and disks"], ["ipAddrTable", "IP addresses"], ["1.3.6.1", "Everything"]];
const WK = { rows: [] as any[], root: "", busy: false, id: "", stats: null as any, err: "", subs: new Set<() => void>() };
const wEmit = () => { for (const f of WK.subs) f(); };
function Walker({ start = "" }) {
  const t = useT(), app = !!api(), [, re] = useState(0), [q, setQ] = useState(start || WK.root || "system"), [f, setF] = useState(""), [view, setView] = useState("auto"), [maxRep, setMaxRep] = useState(25);
  useEffect(() => { const fn = () => re(x => x + 1); WK.subs.add(fn); return () => { WK.subs.delete(fn); }; }, []);
  useEffect(() => { if (start) setQ(start); }, [start]);
  const run = async (what = q) => { WK.err = ""; const why = ready(t); if (why) { WK.err = why; return wEmit(); } const root = MIB.resolve(what); if (!root) { WK.err = `"${what}" isn't an OID or a name in the MIB tree.`; return wEmit(); }
    setQ(what); WK.rows = []; WK.root = what; WK.busy = true; WK.stats = { t0: Date.now(), count: 0 }; wEmit(); let pend: any[] = [], tm: any = null;
    const flush = () => { tm = null; WK.rows.push(...pend); pend = []; WK.stats.count = WK.rows.length; wEmit(); };
    const r = await api().walk({ ...t, maxRep }, root, { rows: (x) => { pend.push(...x); if (!tm) tm = setTimeout(flush, 150); },
      end: (x) => { clearTimeout(tm); flush(); WK.busy = false; WK.id = ""; WK.stats = { ...WK.stats, ms: x.ms, done: true, limited: x.limited, stopped: x.stopped }; if (!x.ok && !x.stopped) WK.err = x.message; else if (!WK.rows.length) WK.err = "The device has nothing under that object (or this community / user can't see it)."; else remember(t.host.trim()); wEmit(); } });
    if (!r.ok) { WK.busy = false; WK.err = r.message; } else WK.id = r.id; wEmit(); };
  const words = f.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const shown = useMemo(() => !words.length ? WK.rows : WK.rows.filter(r => { const h = `${r.oid} ${MIB.nameOf(r.oid)} ${MIB.fmtValue(r)}`.toLowerCase(); return words.every(w => h.includes(w)); }), [WK.rows.length, f, WK.stats && WK.stats.done]);
  const grid = useMemo(() => view === "list" ? null : pivot(shown), [shown, view]);
  const st = WK.stats, secs = st ? ((st.ms || Date.now() - st.t0) / 1000).toFixed(1) : "";
  return <div className="space-y-3" id="ncfWalk">
    <div className={`${panel} flex flex-wrap items-end gap-3`}>
      <Lbl l="Start at: a name from the MIB tree or an OID" w="flex-1 min-w-[260px]"><span className="flex items-center gap-2.5 h-11 px-3 rounded-[10px] border border-[#343a41] focus-within:border-[#2fb36d]" style={{ background: "#0f1113" }}><ListTree className="w-4 h-4 text-slate-500" />
        <input id="ncfWalkQ" aria-label="Start at" list="ncfWalkNames" className="flex-1 min-w-0 bg-transparent border-0 p-0 mono text-[14px] text-slate-100" style={{ outline: "none" }} value={q} spellCheck={false} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !WK.busy) run(); }} />
        <datalist id="ncfWalkNames">{MIB.search(q, 12).map(n => <option key={n.oid} value={n.name}>{n.module}</option>)}</datalist></span>
        <span className="text-[11.5px] mono" style={muted}>{MIB.resolve(q) || "—"}</span></Lbl>
      <Lbl l="Per request"><select aria-label="Objects per request" className={fld} value={maxRep} onChange={(e) => setMaxRep(+e.target.value)}>{[[10, "10 (slow devices)"], [25, "25"], [50, "50 (fast)"]].map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Lbl>
      {WK.busy ? <button type="button" id="ncfWalkStop" onClick={() => WK.id && api().stop(WK.id)} className="nc2-btn h-11 px-5 rounded-[10px] inline-flex items-center gap-2"><Square className="w-4 h-4" />Stop</button>
        : <button type="button" id="ncfWalkGo" disabled={!app} onClick={() => run()} className="nct-go h-11 px-5 rounded-[10px] inline-flex items-center gap-2 text-[14px] disabled:opacity-50" style={vars(C())}><Play className="w-4 h-4" />Walk</button>}</div>
    <div className="flex flex-wrap gap-1.5" id="ncfWalkPresets">{PRESETS.map(([k, l]) => <button key={k} type="button" data-preset={k} disabled={WK.busy || !app} onClick={() => run(k)} className="nc2-btn h-8 px-3 rounded-full text-[12px] disabled:opacity-50">{l}</button>)}</div>
    <Err m={WK.err} id="ncfWalkErr" />
    {(WK.rows.length > 0 || WK.busy) && <div className="flex flex-wrap items-center gap-2" id="ncfWalkBar">
      <span className="font-semibold text-slate-100" id="ncfWalkCount">{WK.busy && <RefreshCw className="w-3.5 h-3.5 animate-spin inline mr-1.5" />}{WK.rows.length.toLocaleString()} object{WK.rows.length === 1 ? "" : "s"}</span>
      <span style={muted}>{secs} s · {label(t)}{st && st.stopped ? " · stopped" : st && st.limited ? " · stopped at the most rows" : ""}</span>
      <label className="ml-2 flex items-center gap-2 h-8 px-2.5 rounded-lg border border-[#343a41]" style={{ background: "#0f1113" }}><Search className="w-3.5 h-3.5 text-slate-500" /><input id="ncfWalkFilter" aria-label="Filter the results" className="w-48 bg-transparent border-0 p-0 text-[12.5px] text-slate-100" style={{ outline: "none" }} placeholder="Filter" value={f} onChange={(e) => setF(e.target.value)} /></label>
      {words.length > 0 && <span style={muted}>{shown.length.toLocaleString()} match</span>}<span className="flex-1" />
      <span className="inline-flex rounded-lg p-0.5 border border-[#343a41]" role="radiogroup" aria-label="View">{[["auto", "Table", TableIcon], ["list", "List", List]].map(([k, l, I]: any) => <button key={k} type="button" role="radio" aria-checked={view === k} data-view={k} onClick={() => setView(k)} className="h-7 px-2.5 rounded-md inline-flex items-center gap-1 text-[12px]" style={view === k ? { background: "#2a2f35", color: "#fff" } : { color: "#b9bec6" }}><I className="w-3.5 h-3.5" />{l}</button>)}</span>
      <CopyBtn text={() => asText(shown)} label="Copy as text" id="ncfWalkCopy" />
      <button type="button" id="ncfWalkCsv" className="nc2-btn h-8 px-3 rounded-lg inline-flex items-center gap-1.5 text-[12px]" onClick={() => saveFile(`snmpwalk ${t.host} ${String(WK.root).replace(/[^\w.-]+/g, "_")} ${stamp()}.csv`, asCsv(shown))}><Download className="w-3.5 h-3.5" />CSV</button></div>}
    {view === "auto" && grid ? <VbGrid grid={grid} id="ncfWalkOut" /> : shown.length > 0 && <VbList rows={shown} id="ncfWalkOut" />}
    {view === "auto" && !grid && WK.rows.length > 0 && WK.stats && WK.stats.done && <p className="m-0 text-[12px]" style={muted}>Walk a table (Interfaces, ARP, MAC table…) to see it as a table.</p>}
  </div>;
}

// ======================================================================================================================
// Trap receiver: keeps listening while NetConfig is open, even with the tab closed.
// ======================================================================================================================
const RKEY = "netconfig.snmpTraps";
type V3User = { user: string; authProto: string; authPass: string; privProto: string; privPass: string };
const TR = { list: [] as any[], running: false, port: 162, communities: "", users: [] as V3User[], alerts: false, err: "", count: 0, subs: new Set<() => void>(), off: null as any };
(() => { try { const j = JSON.parse(localStorage.getItem(RKEY) || "{}"); TR.port = j.port || 162; TR.communities = j.communities || ""; TR.alerts = !!j.alerts; TR.users = (j.users || []).map(u => ({ ...u, authPass: "", privPass: "" })); } catch (e) {} })();
const trEmit = () => { for (const f of TR.subs) f(); };
const trSave = () => { try { localStorage.setItem(RKEY, JSON.stringify({ port: TR.port, communities: TR.communities, alerts: TR.alerts, users: TR.users.map(({ authPass, privPass, ...u }) => u) })); } catch (e) {} };
// What kind of trap it is, for its colour and icon.
const trapKind = (ev) => { if (ev.error) return "bad"; const nm = MIB.nameOf(ev.trapOid || ""); return /linkDown|Down$|Fail|failure|Alarm|fault/i.test(nm) ? "bad" : /linkUp|Up$|clear|ok/i.test(nm) ? "ok" : /authentication|config|warm|cold|Start/i.test(nm) ? "warn" : "info"; };
const KC = { bad: G.bad, ok: G.ok, warn: G.warn, info: G.blue };
const trapLine = (ev) => ev.error ? ev.error : (ev.binds || []).slice(0, 4).map(b => `${MIB.nameOf(b.oid)} = ${MIB.fmtValue(b)}`).join("  ·  ");
async function trapStart() {
  const s = api(); if (!s) return; TR.err = "";
  if (!TR.off) TR.off = s.traps.onTrap((ev) => { TR.list.unshift(ev); if (TR.list.length > 5000) TR.list.length = 5000; TR.count++;
    if (TR.alerts && !ev.error) { try { if ("Notification" in window && Notification.permission === "granted") new Notification(`SNMP trap from ${ev.from}`, { body: `${MIB.nameOf(ev.trapOid || "")}\n${trapLine(ev)}`.slice(0, 240) }); } catch (e) {} }
    trEmit(); });
  const r = await s.traps.start({ port: TR.port, communities: TR.communities.split(/[\s,]+/).filter(Boolean), users: TR.users.filter(u => u.user) });
  if (!r.ok) TR.err = r.message; TR.running = !!r.ok; trSave(); trEmit();
}
async function trapStop() { const s = api(); if (s) await s.traps.stop(); TR.running = false; trEmit(); }
function Traps() {
  const [, re] = useState(0), app = !!api(), [f, setF] = useState(""), [openRow, setOpenRow] = useState(-1), [addU, setAddU] = useState(false), [sent, setSent] = useState("");
  useEffect(() => { const fn = () => re(x => x + 1); TR.subs.add(fn); if (app) api().traps.status().then(r => { if (r && r.ok) { TR.running = r.running; if (r.running) TR.port = r.port; trEmit(); } }).catch(() => {}); return () => { TR.subs.delete(fn); }; }, []);
  const words = f.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const shown = TR.list.filter(ev => !words.length || words.every(w => `${ev.from} ${MIB.nameOf(ev.trapOid || "")} ${ev.trapOid} ${trapLine(ev)} ${ev.community || ev.user || ""}`.toLowerCase().includes(w)));
  const test = async () => { const r = await api().traps.send({ host: "127.0.0.1", port: TR.port, version: "2c", community: TR.communities.split(/[\s,]+/).filter(Boolean)[0] || "public", trapOid: "1.3.6.1.6.3.1.1.5.3",
    binds: [{ oid: "1.3.6.1.2.1.2.2.1.1.1", type: "Integer", value: 1 }, { oid: "1.3.6.1.2.1.2.2.1.7.1", type: "Integer", value: 1 }, { oid: "1.3.6.1.2.1.2.2.1.8.1", type: "Integer", value: 2 }] }).catch(e => ({ ok: false, message: e.message }));
    setSent(r.ok ? "A test linkDown trap was sent to this receiver." : r.message); setTimeout(() => setSent(""), 4000); };
  const csv = () => ["Time,From,Version,Community or user,Trap,Trap OID,Uptime,Values", ...shown.map(ev => [new Date(ev.at).toISOString(), ev.from, ev.version || "", ev.community || ev.user || "", ev.error ? "(error)" : MIB.nameOf(ev.trapOid || ""), ev.trapOid || "",
    typeof ev.uptime === "number" ? MIB.fmtTicks(ev.uptime) : "", ev.error || (ev.binds || []).map(b => `${MIB.nameOf(b.oid)}=${MIB.fmtValue(b)}`).join("; ")].map(csvCell).join(","))].join("\r\n");
  const setUser = (i, p) => { TR.users = TR.users.map((u, k) => k === i ? { ...u, ...p } : u); trSave(); trEmit(); };
  if (!app) return <NeedApp />;
  const n = { bad: 0, ok: 0, warn: 0, info: 0 }; for (const ev of TR.list) n[trapKind(ev)]++;
  return <div className="space-y-3" id="ncfTraps">
    <div className={`${panel} space-y-3`}>
      <div className="flex flex-wrap items-end gap-2.5">
        <Lbl l="Listen on UDP port" w="w-32"><input id="ncfTrapPort" aria-label="Trap port" disabled={TR.running} className={`${fld} mono`} value={TR.port} onChange={(e) => { TR.port = +e.target.value.replace(/\D/g, "") || 162; trEmit(); }} /></Lbl>
        <Lbl l="Accept only these communities (blank: any)" w="flex-1 min-w-[220px]"><input id="ncfTrapComm" aria-label="Communities" disabled={TR.running} className={`${fld} mono`} placeholder="public, hotel-traps" value={TR.communities} onChange={(e) => { TR.communities = e.target.value; trEmit(); }} /></Lbl>
        {TR.running ? <button type="button" id="ncfTrapStop" onClick={trapStop} className="nc2-btn h-10 px-4 rounded-[10px] inline-flex items-center gap-2"><Square className="w-4 h-4" />Stop</button>
          : <button type="button" id="ncfTrapStart" onClick={trapStart} className="nct-go h-10 px-4 rounded-[10px] inline-flex items-center gap-2" style={vars(C())}><Play className="w-4 h-4" />Start receiving</button>}
        <button type="button" onClick={() => setAddU(x => !x)} aria-expanded={addU} className="nc2-btn h-10 px-3 rounded-[10px] inline-flex items-center gap-1">{addU ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}v3 users ({TR.users.length})</button></div>
      <div className="flex flex-wrap items-center gap-3" id="ncfTrapState">{TR.running ? <span className="inline-flex items-center gap-2 font-semibold" style={{ color: G.ok }}><span className="w-2.5 h-2.5 rounded-full animate-pulse" style={{ background: G.ok }} />Receiving on UDP {TR.port}</span>
        : <span style={muted}>Stopped. Point the devices' trap host at this computer's address{TR.port !== 162 ? ` and port ${TR.port}` : ""}.</span>}
        {TR.running && <button type="button" id="ncfTrapTest" onClick={test} className="nc2-btn h-8 px-3 rounded-lg inline-flex items-center gap-1.5 text-[12px]"><Send className="w-3.5 h-3.5" />Send a test trap</button>}
        {sent && <span style={muted}>{sent}</span>}<span className="flex-1" />
        <label className="flex items-center gap-1.5" style={muted}><input type="checkbox" checked={TR.alerts} onChange={(e) => { TR.alerts = e.target.checked; trSave(); if (TR.alerts && "Notification" in window) Notification.requestPermission().catch(() => {}); trEmit(); }} /><BellRing className="w-3.5 h-3.5" />Alert on each trap</label></div>
      <Err m={TR.err} id="ncfTrapErr" />
      {addU && <div className="space-y-2 pt-2 border-t border-[#2a2e34]" id="ncfTrapUsers"><p className="m-0 text-[12px]" style={muted}>v3 traps are read with these users (the same names and passwords as on the devices). Passwords are kept only until NetConfig closes.{TR.running ? " Stop and start the receiver after a change." : ""}</p>
        {TR.users.map((u, i) => <div key={i} className="flex flex-wrap items-end gap-2" data-v3user={u.user}>
          <Lbl l="User" w="w-32"><input aria-label="Trap user" className={`${fld} mono`} value={u.user} onChange={(e) => setUser(i, { user: e.target.value })} /></Lbl>
          <Lbl l="Authentication"><select aria-label="Trap authentication" className={fld} value={u.authProto} onChange={(e) => setUser(i, { authProto: e.target.value })}>{["MD5", "SHA", "SHA-224", "SHA-256", "SHA-384", "SHA-512"].map(x => <option key={x} value={x}>{x === "SHA" ? "SHA-1" : x}</option>)}</select></Lbl>
          <Secret l="Authentication password" value={u.authPass} set={(v) => setUser(i, { authPass: v })} />
          <Lbl l="Privacy"><select aria-label="Trap privacy" className={fld} value={u.privProto} onChange={(e) => setUser(i, { privProto: e.target.value })}>{[["", "None"], ["AES", "AES-128"], ["AES-192", "AES-192"], ["AES-256", "AES-256"], ["AES-192-C", "AES-192 (Cisco)"], ["AES-256-C", "AES-256 (Cisco)"], ["DES", "DES"]].map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Lbl>
          {u.privProto && <Secret l="Privacy password" value={u.privPass} set={(v) => setUser(i, { privPass: v })} />}
          <button type="button" aria-label={`Remove ${u.user || "user"}`} className="h-10 text-slate-500 hover:text-red-300" onClick={() => { TR.users = TR.users.filter((_, k) => k !== i); trSave(); trEmit(); }}><Trash2 className="w-4 h-4" /></button></div>)}
        <button type="button" id="ncfTrapAddUser" className="nc2-btn h-8 px-3 rounded-lg text-[12px]" onClick={() => { TR.users = [...TR.users, { user: "", authProto: "SHA", authPass: "", privProto: "AES", privPass: "" }]; trEmit(); }}>Add a v3 user</button></div>}</div>
    <div className="grid gap-3" style={{ gridTemplateColumns: "repeat(auto-fit,minmax(140px,1fr))" }}>
      {[["all", "Traps", G.blue, TR.list.length], ["bad", "Down or failed", G.bad, n.bad], ["ok", "Up or cleared", G.ok, n.ok], ["warn", "Restarts, logins, config", G.warn, n.warn]].map(([k, l, c, v]: any) => <div key={k} className="nct-stat" data-traps={k}><div className="text-[11px] uppercase tracking-wide" style={muted}>{l}</div><div className="text-[24px] font-bold" style={{ color: c }}>{v}</div></div>)}</div>
    <div className="flex flex-wrap items-center gap-2"><label className="flex items-center gap-2 h-9 px-3 rounded-lg border border-[#343a41] flex-1 max-w-[420px]" style={{ background: "#0f1113" }}><Search className="w-4 h-4 text-slate-500" /><input id="ncfTrapFilter" aria-label="Filter traps" className="flex-1 bg-transparent border-0 p-0 text-slate-100" style={{ outline: "none" }} placeholder="Filter: linkDown, 10.0.0.2, Gi1/0/12…" value={f} onChange={(e) => setF(e.target.value)} /></label>
      {words.length > 0 && <span style={muted}>{shown.length} match</span>}<span className="flex-1" />
      <button type="button" id="ncfTrapCsv" disabled={!shown.length} className="nc2-btn h-8 px-3 rounded-lg inline-flex items-center gap-1.5 text-[12px] disabled:opacity-50" onClick={() => saveFile(`snmp traps ${stamp()}.csv`, csv())}><Download className="w-3.5 h-3.5" />CSV</button>
      <button type="button" id="ncfTrapClear" disabled={!TR.list.length} className="nc2-btn h-8 px-3 rounded-lg inline-flex items-center gap-1.5 text-[12px] disabled:opacity-50" onClick={() => { TR.list = []; trEmit(); }}><Trash2 className="w-3.5 h-3.5" />Clear</button></div>
    <div className="nct-panel rounded-[14px] border border-[#2a2e34] bg-[#1a1d21] overflow-auto max-h-[620px]" id="ncfTrapList">
      {shown.slice(0, 1000).map((ev, i) => { const k = trapKind(ev), c = KC[k], Ic = k === "bad" ? CircleX : k === "ok" ? CircleCheck : k === "warn" ? TriangleAlert : Info, o = openRow === i;
        return <div key={ev.at + "-" + i} data-trap={ev.error ? "error" : MIB.nameOf(ev.trapOid || "")} className="border-b border-[#24282d] last:border-0">
          <button type="button" onClick={() => setOpenRow(o ? -1 : i)} aria-expanded={o} className="w-full text-left flex items-start gap-3 px-3.5 py-2.5 hover:bg-[#1f2328]">
            <Ic className="w-4 h-4 mt-0.5 flex-none" style={{ color: c }} /><span className="mono text-[12px] w-[70px] flex-none" style={muted}>{new Date(ev.at).toLocaleTimeString()}</span>
            <span className="mono text-[12.5px] w-[120px] flex-none text-slate-200 truncate">{ev.from}</span>
            <span className="flex-1 min-w-0"><span className="font-semibold" style={{ color: ev.error ? "#fecaca" : "#f1f5f9" }}>{ev.error ? "Couldn't read this message" : MIB.nameOf(ev.trapOid || "") || "(no trap OID)"}</span>
              {ev.kind === "inform" && <span className="ml-2 px-1.5 rounded text-[10.5px] font-semibold" style={{ background: a(G.blue, .15), color: G.blue }}>inform{ev.version !== "3" ? ", answered" : ""}</span>}
              <span className="block mono text-[12px] truncate" style={muted}>{trapLine(ev)}</span></span>
            <span className="text-[11.5px] flex-none" style={muted}>v{ev.version || "?"} {ev.community ? `· ${ev.community}` : ev.user ? `· ${ev.user}` : ""}</span></button>
          {o && !ev.error && <div className="px-3.5 pb-3 pl-[46px] space-y-1 text-[12.5px]"><div style={muted}>Trap OID <span className="mono text-slate-200">{ev.trapOid}</span>{typeof ev.uptime === "number" && <> · device up {MIB.fmtTicks(ev.uptime)}</>}{ev.agent && <> · agent {ev.agent}</>}{ev.enterprise && <> · enterprise {MIB.nameOf(ev.enterprise)}</>}</div>
            {(MIB.lookup(ev.trapOid || "").node || {} as any).desc && <p className="m-0 text-slate-400">{MIB.lookup(ev.trapOid).node!.desc}</p>}
            <VbList rows={ev.binds || []} max={200} /></div>}</div>; })}
      {!shown.length && <div className="p-6 text-center" style={muted}>{TR.list.length ? "No trap matches the filter." : TR.running ? "Waiting for traps. Send a test trap, or make a port go down on a switch that sends traps here." : "Start receiving, then set this computer as the trap host on the switches and firewalls (snmp-server host <this IP> traps version 2c <community>)."}</div>}</div>
  </div>;
}

// ======================================================================================================================
// Live graphs: every port's traffic, errors and status, plus CPU and memory
// ======================================================================================================================
const IF = { descr: "1.3.6.1.2.1.2.2.1.2", type: "1.3.6.1.2.1.2.2.1.3", speed: "1.3.6.1.2.1.2.2.1.5", mac: "1.3.6.1.2.1.2.2.1.6", admin: "1.3.6.1.2.1.2.2.1.7", oper: "1.3.6.1.2.1.2.2.1.8",
  inOct: "1.3.6.1.2.1.2.2.1.10", inErr: "1.3.6.1.2.1.2.2.1.14", outOct: "1.3.6.1.2.1.2.2.1.16", outErr: "1.3.6.1.2.1.2.2.1.20", inDisc: "1.3.6.1.2.1.2.2.1.13", outDisc: "1.3.6.1.2.1.2.2.1.19",
  name: "1.3.6.1.2.1.31.1.1.1.1", hcIn: "1.3.6.1.2.1.31.1.1.1.6", hcOut: "1.3.6.1.2.1.31.1.1.1.10", high: "1.3.6.1.2.1.31.1.1.1.15", alias: "1.3.6.1.2.1.31.1.1.1.18" };
// Where each maker keeps the CPU load, tried in this order: [name, how to read it, OIDs]
const CPU_SRC: [string, string, string[]][] = [["Cisco (CISCO-PROCESS-MIB, 5 s)", "walk", ["1.3.6.1.4.1.9.9.109.1.1.1.1.6"]], ["Fortinet", "get", ["1.3.6.1.4.1.12356.101.4.1.3.0"]],
  ["Juniper", "walk", ["1.3.6.1.4.1.2636.3.1.13.1.8"]], ["Huawei", "walk", ["1.3.6.1.4.1.2011.5.25.31.1.1.1.1.5"]], ["HP / Aruba switch", "get", ["1.3.6.1.4.1.11.2.14.11.5.1.9.6.1.0"]],
  ["HOST-RESOURCES (hrProcessorLoad)", "walk", ["1.3.6.1.2.1.25.3.3.1.2"]], ["Net-SNMP (100 − ssCpuIdle)", "idle", ["1.3.6.1.4.1.2021.11.11.0"]]];
const MEM_SRC: [string, string, string[]][] = [["Cisco memory pools", "cisco", ["1.3.6.1.4.1.9.9.48.1.1.1.2", "1.3.6.1.4.1.9.9.48.1.1.1.5", "1.3.6.1.4.1.9.9.48.1.1.1.6"]], ["Fortinet", "pct", ["1.3.6.1.4.1.12356.101.4.1.4.0"]],
  ["Huawei", "pctwalk", ["1.3.6.1.4.1.2011.5.25.31.1.1.1.1.7"]], ["Juniper", "pctwalk", ["1.3.6.1.4.1.2636.3.1.13.1.11"]],
  ["Net-SNMP (memTotalReal, memAvailReal)", "ucd", ["1.3.6.1.4.1.2021.4.5.0", "1.3.6.1.4.1.2021.4.6.0", "1.3.6.1.4.1.2021.4.14.0", "1.3.6.1.4.1.2021.4.15.0"]],
  ["HOST-RESOURCES (RAM)", "hr", ["1.3.6.1.2.1.25.2.3.1.2", "1.3.6.1.2.1.25.2.3.1.4", "1.3.6.1.2.1.25.2.3.1.5", "1.3.6.1.2.1.25.2.3.1.6"]]];
type Pt = { t: number; v: number };
type IfRow = { idx: string; name: string; descr: string; alias: string; type: number; mbps: number; oper: number; admin: number; mac: string; inBps: number | null; outBps: number | null; inErr: number; outErr: number; errRate: number | null; inP: Pt[]; outP: Pt[] };
const GR = { on: false, target: null as Target | null, every: 10, ifs: [] as IfRow[], hc: true, last: {} as Record<string, any>, lastAt: 0, lastUp: 0, timer: null as any, err: "", busy: false,
  cpu: null as null | { src: string; how: string; oids: string[]; labels: Record<string, string>; series: Record<string, Pt[]> }, mem: null as null | { src: string; how: string; oids: string[]; idx?: string[]; pts: Pt[]; label: string },
  graphed: new Set<string>(), polls: 0, subs: new Set<() => void>() };
const gEmit = () => { for (const f of GR.subs) f(); };
const KEEP = 360;
const push = (l: Pt[], p: Pt) => { l.push(p); if (l.length > KEEP) l.shift(); };
const colOf = (tables, root) => { const m: Record<string, any> = {}; for (const r of tables[root] || []) m[r.oid.slice(root.length + 1)] = r; return m; };
const num = (r) => r && r.value != null && !/^No|EndOf/.test(r.type) ? +r.value : NaN;
async function detectCpu(s, t) {
  for (const [src, how, oids] of CPU_SRC) {
    try { if (how === "walk") { const r = await s.table(t, oids); const rows = r.ok ? r.tables[oids[0]] || [] : []; if (rows.length && rows.some(x => Number.isFinite(num(x)))) return { src, how, oids, labels: {}, series: {} }; }
      else { const r = await s.get(t, oids); if (r.ok && Number.isFinite(num(r.rows[0]))) return { src, how, oids, labels: {}, series: {} }; } } catch (e) {}
  }
  return null;
}
async function detectMem(s, t) {
  for (const [src, how, oids] of MEM_SRC) {
    try { if (how === "pct" || how === "ucd") { const r = await s.get(t, oids); if (r.ok && Number.isFinite(num(r.rows[0])) && (how === "pct" || Number.isFinite(num(r.rows[1])))) return { src, how, oids, pts: [], label: "Memory used" }; }
      else { const r = await s.table(t, how === "hr" ? [oids[0]] : how === "cisco" ? [oids[0]] : oids); if (!r.ok) continue; const rows = r.tables[r.tables[oids[0]] ? oids[0] : Object.keys(r.tables)[0]] || [];
        if (how === "hr") { const ram = rows.filter(x => x.value === "1.3.6.1.2.1.25.2.1.2").map(x => x.oid.slice(oids[0].length + 1)); if (ram.length) return { src, how, oids, idx: ram, pts: [], label: "Memory (RAM) used" }; }
        else if (how === "cisco") { const p = rows.find(x => /processor/i.test(String(x.value))) || rows[0]; if (p) return { src, how, oids, idx: [p.oid.slice(oids[0].length + 1)], pts: [], label: `Memory used (${p.value} pool)` }; }
        else if (rows.some(x => num(x) > 0)) return { src, how, oids, pts: [], label: "Memory used" }; } } catch (e) {}
  }
  return null;
}
async function gStart(t: Target) {
  const s = api(); if (!s) return; gStop(); GR.err = ""; const why = ready(t); if (why) { GR.err = why; return gEmit(); }
  GR.target = { ...t, v3: { ...t.v3 } }; GR.busy = true; GR.ifs = []; GR.last = {}; GR.polls = 0; GR.cpu = null; GR.mem = null; gEmit();
  const r = await s.table(GR.target, [IF.descr, IF.type, IF.speed, IF.mac, IF.admin, IF.oper, IF.name, IF.alias, IF.high, IF.hcIn]).catch(e => ({ ok: false, message: e.message }));
  if (!r.ok) { GR.busy = false; GR.err = r.message; return gEmit(); }
  const d = colOf(r.tables, IF.descr), ty = colOf(r.tables, IF.type), sp = colOf(r.tables, IF.speed), mc = colOf(r.tables, IF.mac), ad = colOf(r.tables, IF.admin), op = colOf(r.tables, IF.oper), nm = colOf(r.tables, IF.name), al = colOf(r.tables, IF.alias), hi = colOf(r.tables, IF.high), hc = colOf(r.tables, IF.hcIn);
  GR.hc = t.version !== "1" && Object.keys(hc).length > 0;
  GR.ifs = Object.keys(d).sort((x, y) => +x - +y).map(idx => ({ idx, name: (nm[idx] || {}).value || (d[idx] || {}).value || `#${idx}`, descr: String((d[idx] || {}).value || ""), alias: String((al[idx] || {}).value || ""), type: num(ty[idx]),
    mbps: Number.isFinite(num(hi[idx])) && num(hi[idx]) > 0 ? num(hi[idx]) : Number.isFinite(num(sp[idx])) ? num(sp[idx]) / 1e6 : 0, oper: num(op[idx]), admin: num(ad[idx]), mac: (mc[idx] || {}).hex || "", inBps: null, outBps: null, inErr: 0, outErr: 0, errRate: null, inP: [], outP: [] }));
  if (!GR.ifs.length) { GR.busy = false; GR.err = "The device answered but lists no interfaces (IF-MIB)."; return gEmit(); }
  remember(t.host.trim()); GR.on = true; GR.busy = false; gEmit();
  // CPU and memory are looked for while the first counters come in.
  detectCpu(s, GR.target).then(c => { GR.cpu = c; gEmit(); }); detectMem(s, GR.target).then(m => { GR.mem = m; gEmit(); });
  await gPoll(); GR.timer = setInterval(gPoll, GR.every * 1000);
}
function gStop() { clearInterval(GR.timer); GR.timer = null; GR.on = false; gEmit(); }
const big = (v) => { try { return BigInt(String(v)); } catch (e) { return null; } };
async function gPoll() {
  const s = api(), t = GR.target; if (!s || !t || !GR.on) return;
  const inR = GR.hc ? IF.hcIn : IF.inOct, outR = GR.hc ? IF.hcOut : IF.outOct, wrap = GR.hc ? 1n << 64n : 1n << 32n;
  const r = await s.table(t, [inR, outR, IF.inErr, IF.outErr, IF.oper, IF.admin]).catch(e => ({ ok: false, message: e.message }));
  const now = Date.now(); if (!GR.on) return;
  if (!r.ok) { GR.err = `${r.message} (tries again in ${GR.every} s)`; return gEmit(); } GR.err = "";
  const ci = colOf(r.tables, inR), co = colOf(r.tables, outR), ei = colOf(r.tables, IF.inErr), eo = colOf(r.tables, IF.outErr), op = colOf(r.tables, IF.oper), ad = colOf(r.tables, IF.admin);
  const dt = GR.lastAt ? (now - GR.lastAt) / 1000 : 0;
  for (const f of GR.ifs) {
    const i = ci[f.idx] && big(ci[f.idx].value), o = co[f.idx] && big(co[f.idx].value), prev = GR.last[f.idx];
    if (Number.isFinite(num(op[f.idx]))) f.oper = num(op[f.idx]); if (Number.isFinite(num(ad[f.idx]))) f.admin = num(ad[f.idx]);
    const errs = (num(ei[f.idx]) || 0) + (num(eo[f.idx]) || 0);
    if (prev && dt > 0 && i != null && o != null) {
      let di = i - prev.i, dout = o - prev.o; if (di < 0n) di += wrap; if (dout < 0n) dout += wrap;
      f.inBps = Number(di) * 8 / dt; f.outBps = Number(dout) * 8 / dt; f.errRate = Math.max(0, errs - prev.e) / dt;
      push(f.inP, { t: now, v: f.inBps }); push(f.outP, { t: now, v: f.outBps });
    }
    f.inErr = num(ei[f.idx]) || 0; f.outErr = num(eo[f.idx]) || 0;
    if (i != null && o != null) GR.last[f.idx] = { i, o, e: errs };
  }
  GR.lastAt = now; GR.polls++;
  // After the second reading, graph the three busiest ports that are up, unless some were picked already.
  if (GR.polls === 2 && !GR.graphed.size) for (const f of [...GR.ifs].filter(x => x.oper === 1).sort((x, y) => (y.inBps || 0) + (y.outBps || 0) - (x.inBps || 0) - (x.outBps || 0)).slice(0, 3)) GR.graphed.add(f.idx);
  if (GR.cpu) { try { const c = GR.cpu;
    if (c.how === "walk") { const rr = await s.table(t, c.oids); if (rr.ok) for (const x of rr.tables[c.oids[0]] || []) { const k = x.oid.slice(c.oids[0].length + 1), v = num(x); if (!Number.isFinite(v)) continue; (c.series[k] = c.series[k] || []); push(c.series[k], { t: now, v }); } }
    else { const rr = await s.get(t, c.oids); const v = rr.ok ? num(rr.rows[0]) : NaN; if (Number.isFinite(v)) { c.series["0"] = c.series["0"] || []; push(c.series["0"], { t: now, v: c.how === "idle" ? 100 - v : v }); } } } catch (e) {} }
  if (GR.mem) { try { const m = GR.mem; let pct = NaN;
    if (m.how === "pct") { const rr = await s.get(t, m.oids); pct = rr.ok ? num(rr.rows[0]) : NaN; }
    else if (m.how === "ucd") { const rr = await s.get(t, m.oids); if (rr.ok) { const [tot, av, buf, cac] = rr.rows.map(num); pct = tot > 0 ? (tot - av - (buf || 0) - (cac || 0)) / tot * 100 : NaN; } }
    else if (m.how === "hr") { const ix = m.idx![0]; const rr = await s.get(t, [`${m.oids[2]}.${ix}`, `${m.oids[3]}.${ix}`]); if (rr.ok) { const [size, used] = rr.rows.map(num); pct = size > 0 ? used / size * 100 : NaN; } }
    else if (m.how === "cisco") { const ix = m.idx![0]; const rr = await s.get(t, [`${m.oids[1]}.${ix}`, `${m.oids[2]}.${ix}`]); if (rr.ok) { const [used, free] = rr.rows.map(num); pct = used + free > 0 ? used / (used + free) * 100 : NaN; } }
    else { const rr = await s.table(t, m.oids); if (rr.ok) { const vs = (rr.tables[m.oids[0]] || []).map(num).filter(v => v > 0); pct = vs.length ? Math.max(...vs) : NaN; } }
    if (Number.isFinite(pct)) push(m.pts, { t: now, v: Math.max(0, Math.min(100, pct)) }); } catch (e) {} }
  gEmit();
}
export const fmtBps = (b: number | null) => b == null ? "—" : b >= 1e9 ? `${(b / 1e9).toFixed(2)} Gb/s` : b >= 1e6 ? `${(b / 1e6).toFixed(b >= 1e8 ? 0 : 1)} Mb/s` : b >= 1e3 ? `${(b / 1e3).toFixed(b >= 1e5 ? 0 : 1)} kb/s` : `${Math.round(b)} b/s`;
const fmtSpeed = (m: number) => !m ? "" : m >= 1000 ? `${m % 1000 ? (m / 1000).toFixed(1) : m / 1000}G` : `${m}M`;
const nice = (v: number) => { if (v <= 0) return 1; const e = Math.pow(10, Math.floor(Math.log10(v))), f = v / e; return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * e; };

// A line chart: thin 2 px lines, a recessive grid, one y axis, and a crosshair with the values under the pointer.
function LineChart({ series, fmt, max = 0, height = 150, id = "" }: { series: { name: string; color: string; pts: Pt[] }[]; fmt: (v: number) => string; max?: number; height?: number; id?: string }) {
  const ref = useRef<SVGSVGElement>(null), [w, setW] = useState(560), [hx, setHx] = useState<number | null>(null);
  useEffect(() => { const el = ref.current; if (!el) return; const ro = new ResizeObserver(() => setW(Math.max(240, el.clientWidth))); ro.observe(el); return () => ro.disconnect(); }, []);
  const all = series.flatMap(s => s.pts); const t1 = all.length ? Math.max(...all.map(p => p.t)) : Date.now(), t0 = Math.min(t1 - 60000, all.length ? Math.min(...all.map(p => p.t)) : t1 - 60000);
  const top = max || nice(Math.max(1, ...all.map(p => p.v)) * 1.1);
  const L = 62, R = 10, T = 8, B = 20, pw = w - L - R, ph = height - T - B;
  const X = (t) => L + (t - t0) / Math.max(1, t1 - t0) * pw, Y = (v) => T + ph - Math.min(1, v / top) * ph;
  const path = (pts: Pt[]) => pts.map((p, i) => `${i ? "L" : "M"}${X(p.t).toFixed(1)},${Y(p.v).toFixed(1)}`).join("");
  // the reading nearest the pointer, for the tooltip
  const near = hx == null ? null : (() => { const tt = t0 + (hx - L) / pw * (t1 - t0); let best: number | null = null; for (const p of all) if (best == null || Math.abs(p.t - tt) < Math.abs(best - tt)) best = p.t; return best; })();
  const vals = near == null ? [] : series.map(s => ({ s, p: s.pts.find(p => p.t === near) })).filter(x => x.p);
  return <div className="relative" id={id}>
    <svg ref={ref} width="100%" height={height} role="img" aria-label={series.map(s => `${s.name} ${s.pts.length ? fmt(s.pts[s.pts.length - 1].v) : "no data yet"}`).join(", ")}
      onMouseMove={(e) => { const r = (e.currentTarget as any).getBoundingClientRect(); const x = e.clientX - r.left; setHx(x >= L && x <= w - R ? x : null); }} onMouseLeave={() => setHx(null)}>
      {[0, .5, 1].map(f => <g key={f}><line x1={L} x2={w - R} y1={T + ph - f * ph} y2={T + ph - f * ph} stroke="#2a2e34" strokeWidth="1" /><text x={L - 8} y={T + ph - f * ph + 4} textAnchor="end" fontSize="11" fill="#8a919b">{fmt(top * f)}</text></g>)}
      <text x={L} y={height - 4} fontSize="11" fill="#8a919b">{new Date(t0).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</text><text x={w - R} y={height - 4} fontSize="11" fill="#8a919b" textAnchor="end">{new Date(t1).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })}</text>
      {series.map(s => s.pts.length > 1 ? <path key={s.name} d={path(s.pts)} fill="none" stroke={s.color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" /> : s.pts.length === 1 ? <circle key={s.name} cx={X(s.pts[0].t)} cy={Y(s.pts[0].v)} r="4" fill={s.color} /> : null)}
      {near != null && <><line x1={X(near)} x2={X(near)} y1={T} y2={T + ph} stroke="#6b7280" strokeWidth="1" strokeDasharray="3 3" />{vals.map(({ s, p }) => <circle key={s.name} cx={X(p!.t)} cy={Y(p!.v)} r="4" fill={s.color} stroke="#1a1d21" strokeWidth="2" />)}</>}
    </svg>
    {near != null && vals.length > 0 && <div className="absolute pointer-events-none rounded-lg border border-[#343a41] px-2.5 py-1.5 text-[12px] shadow-lg" style={{ background: "#0f1113", top: 4, left: Math.min(Math.max(X(near) + 10, L), w - 170) }}>
      <div style={muted}>{new Date(near).toLocaleTimeString()}</div>{vals.map(({ s, p }) => <div key={s.name} className="flex items-center gap-2 text-slate-100"><span className="w-2.5 h-[3px] rounded" style={{ background: s.color }} />{s.name}<span className="ml-auto pl-3 mono">{fmt(p!.v)}</span></div>)}</div>}
    {!all.length && <div className="absolute inset-0 grid place-items-center text-[12px]" style={muted}>The first point comes after two readings.</div>}
  </div>;
}
const Legend = ({ items }) => <div className="flex flex-wrap gap-x-4 gap-y-1 text-[12.5px]">{items.map(([n, c, v]) => <span key={n} className="inline-flex items-center gap-1.5"><span className="w-3 h-[3px] rounded" style={{ background: c }} /><span style={muted}>{n}</span><span className="mono text-slate-100">{v}</span></span>)}</div>;
const pct = (v: number) => `${Math.round(v)}%`;
function Graphs() {
  const t = useT(), app = !!api(), [, re] = useState(0), [f, setF] = useState(""), [onlyUp, setOnlyUp] = useState(false);
  useEffect(() => { const fn = () => re(x => x + 1); GR.subs.add(fn); return () => { GR.subs.delete(fn); }; }, []);
  if (!app) return <NeedApp />;
  const words = f.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const list = GR.ifs.filter(x => (!onlyUp || x.oper === 1) && (!words.length || words.every(w => `${x.name} ${x.descr} ${x.alias} ${x.idx}`.toLowerCase().includes(w))));
  const util = (x: IfRow) => x.mbps && x.type !== 24 && x.inBps != null ? Math.max(x.inBps, x.outBps || 0) / (x.mbps * 1e6) * 100 : null;
  const graphed = GR.ifs.filter(x => GR.graphed.has(x.idx));
  const cpuKeys = GR.cpu ? Object.keys(GR.cpu.series).sort((x, y) => MIB.cmpOid(x, y)) : [];
  const cpuSeries = !GR.cpu ? [] : cpuKeys.length <= 3 ? cpuKeys.map((k, i) => ({ name: cpuKeys.length === 1 ? "CPU" : `CPU ${k}`, color: SERIES[i], pts: GR.cpu!.series[k] }))
    : [{ name: `Average of ${cpuKeys.length} CPUs`, color: SERIES[0], pts: GR.cpu.series[cpuKeys[0]].map((p, i) => ({ t: p.t, v: cpuKeys.reduce((s, k) => s + ((GR.cpu!.series[k][i] || p).v), 0) / cpuKeys.length })) }];
  const last = (pts: Pt[]) => pts.length ? pts[pts.length - 1].v : null;
  const same = GR.target && GR.target.host === t.host && GR.target.version === t.version;
  return <div className="space-y-3" id="ncfGraphs">
    <div className="flex flex-wrap items-center gap-2.5">
      {GR.on ? <button type="button" id="ncfGraphStop" onClick={gStop} className="nc2-btn h-10 px-4 rounded-[10px] inline-flex items-center gap-2"><Pause className="w-4 h-4" />Stop</button>
        : <button type="button" id="ncfGraphStart" disabled={GR.busy} onClick={() => gStart(t)} className="nct-go h-10 px-4 rounded-[10px] inline-flex items-center gap-2 disabled:opacity-50" style={vars(C())}>{GR.busy ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4" />}{GR.ifs.length && same ? "Start again" : "Start graphs"}</button>}
      <Lbl l=""><select aria-label="Read every" className={fld} value={GR.every} onChange={(e) => { GR.every = +e.target.value; if (GR.on) { clearInterval(GR.timer); GR.timer = setInterval(gPoll, GR.every * 1000); } gEmit(); }}>{[[5, "Every 5 seconds"], [10, "Every 10 seconds"], [30, "Every 30 seconds"], [60, "Every minute"]].map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Lbl>
      {GR.target && <span style={muted} id="ncfGraphState">{GR.on ? <><span className="inline-block w-2 h-2 rounded-full mr-1.5 animate-pulse" style={{ background: G.ok }} />Reading {label(GR.target)}</> : `Stopped · ${label(GR.target)}`}{GR.ifs.length ? ` · ${GR.ifs.length} interfaces · ${GR.hc ? "64-bit counters" : "32-bit counters"}` : ""}</span>}</div>
    <Err m={GR.err} id="ncfGraphErr" />
    {(GR.cpu || GR.mem) && <div className="grid gap-3 md:grid-cols-2" id="ncfGraphSys">
      {GR.cpu && <div className={`${panel} space-y-2`} id="ncfCpu"><div className="flex items-center gap-2"><Cpu className="w-4 h-4" style={{ color: SERIES[0] }} /><span className="font-semibold text-slate-100">CPU</span><span className="text-[12px]" style={muted}>{GR.cpu.src}</span>
        <span className="ml-auto text-[22px] font-bold mono text-slate-100" id="ncfCpuNow">{cpuSeries[0] && last(cpuSeries[0].pts) != null ? pct(last(cpuSeries[0].pts)!) : "—"}</span></div>
        {cpuSeries.length > 1 && <Legend items={cpuSeries.map(s => [s.name, s.color, last(s.pts) != null ? pct(last(s.pts)!) : "—"])} />}<LineChart series={cpuSeries} fmt={pct} max={100} height={130} /></div>}
      {GR.mem && <div className={`${panel} space-y-2`} id="ncfMem"><div className="flex items-center gap-2"><MemoryStick className="w-4 h-4" style={{ color: SERIES[0] }} /><span className="font-semibold text-slate-100">{GR.mem.label}</span><span className="text-[12px]" style={muted}>{GR.mem.src}</span>
        <span className="ml-auto text-[22px] font-bold mono text-slate-100" id="ncfMemNow">{last(GR.mem.pts) != null ? pct(last(GR.mem.pts)!) : "—"}</span></div>
        <LineChart series={[{ name: "Memory used", color: SERIES[0], pts: GR.mem.pts }]} fmt={pct} max={100} height={130} /></div>}</div>}
    {graphed.length > 0 && <div className="grid gap-3 xl:grid-cols-2" id="ncfIfGraphs">{graphed.map(x => <div key={x.idx} className={`${panel} space-y-2`} data-graph={x.name}>
      <div className="flex flex-wrap items-center gap-2"><span className="w-2.5 h-2.5 rounded-full" style={{ background: x.oper === 1 ? G.ok : G.bad }} /><span className="font-semibold text-slate-100 mono">{x.name}</span>{x.alias && <span className="text-[12px] truncate max-w-[220px]" style={muted}>{x.alias}</span>}
        {x.mbps > 0 && <span className="text-[11.5px] px-1.5 rounded" style={{ background: "#24282e", color: "#b9bec6" }}>{fmtSpeed(x.mbps)}</span>}
        <button type="button" aria-label={`Stop graphing ${x.name}`} className="ml-auto text-slate-500 hover:text-slate-200" onClick={() => { GR.graphed.delete(x.idx); gEmit(); }}><X className="w-4 h-4" /></button></div>
      <Legend items={[["In", SERIES[0], fmtBps(x.inBps)], ["Out", SERIES[1], fmtBps(x.outBps)], ...(util(x) != null ? [["Busiest way", "transparent", `${util(x)!.toFixed(util(x)! < 10 ? 1 : 0)}%`]] : []), ...(x.errRate ? [["Errors", "transparent", `${x.errRate.toFixed(1)}/s`]] : [])]} />
      <LineChart series={[{ name: "In", color: SERIES[0], pts: x.inP }, { name: "Out", color: SERIES[1], pts: x.outP }]} fmt={fmtBps} /></div>)}</div>}
    {GR.ifs.length > 0 && <>
      <div className="flex flex-wrap items-center gap-2"><span className="font-semibold text-slate-100">Interfaces</span>
        <label className="flex items-center gap-2 h-8 px-2.5 rounded-lg border border-[#343a41]" style={{ background: "#0f1113" }}><Search className="w-3.5 h-3.5 text-slate-500" /><input id="ncfIfFilter" aria-label="Filter interfaces" className="w-44 bg-transparent border-0 p-0 text-[12.5px] text-slate-100" style={{ outline: "none" }} placeholder="Filter: Gi1/0, uplink…" value={f} onChange={(e) => setF(e.target.value)} /></label>
        <label className="flex items-center gap-1.5" style={muted}><input type="checkbox" checked={onlyUp} onChange={(e) => setOnlyUp(e.target.checked)} />Only ports that are up</label><span className="flex-1" />
        <span className="text-[12px]" style={muted}>Tick a port to graph it.</span>
        <button type="button" id="ncfIfCsv" className="nc2-btn h-8 px-3 rounded-lg inline-flex items-center gap-1.5 text-[12px]" onClick={() => saveFile(`interfaces ${GR.target ? GR.target.host : ""} ${stamp()}.csv`, ["ifIndex,Name,Description,Alias,Status,Admin,Speed (Mb/s),In (b/s),Out (b/s),In errors,Out errors,MAC",
          ...GR.ifs.map(x => [x.idx, x.name, x.descr, x.alias, MIB.fmtValue({ oid: `${IF.oper}.${x.idx}`, type: "Integer", value: x.oper }), MIB.fmtValue({ oid: `${IF.admin}.${x.idx}`, type: "Integer", value: x.admin }), x.mbps, x.inBps == null ? "" : Math.round(x.inBps), x.outBps == null ? "" : Math.round(x.outBps), x.inErr, x.outErr, x.mac].map(csvCell).join(","))].join("\r\n"))}><Download className="w-3.5 h-3.5" />CSV</button></div>
      <div className="nct-panel rounded-[14px] border border-[#2a2e34] bg-[#1a1d21] overflow-auto max-h-[560px]"><table className="w-full text-[12.5px]" id="ncfIfTable"><thead className="sticky top-0" style={{ background: "#1a1d21" }}><tr style={muted}><th></th><th className="text-left">Interface</th><th className="text-left">Status</th><th className="text-right">Speed</th><th className="text-right">In</th><th className="text-right">Out</th><th className="text-left w-40">Busy</th><th className="text-right">Errors</th><th className="text-left">MAC</th></tr></thead>
        <tbody>{list.map(x => { const u = util(x), up = x.oper === 1, admDown = x.admin === 2, sc = up ? G.ok : admDown ? G.off : G.bad;
          return <tr key={x.idx} data-if={x.name}><td className="w-8"><input type="checkbox" aria-label={`Graph ${x.name}`} checked={GR.graphed.has(x.idx)} onChange={(e) => { e.target.checked ? GR.graphed.add(x.idx) : GR.graphed.delete(x.idx); gEmit(); }} /></td>
            <td><div className="mono text-slate-100">{x.name}</div><div className="text-[11.5px] truncate max-w-[280px]" style={muted}>{x.alias || (x.descr !== x.name ? x.descr : "")}</div></td>
            <td><span className="inline-flex items-center gap-1.5 whitespace-nowrap" style={{ color: sc }}><span className="w-2 h-2 rounded-full" style={{ background: sc }} />{up ? "Up" : admDown ? "Shut down" : (MIB.node(IF.oper)!.enums || {})[String(x.oper)] || "Down"}</span></td>
            <td className="text-right mono" style={muted}>{fmtSpeed(x.mbps)}</td><td className="text-right mono">{fmtBps(x.inBps)}</td><td className="text-right mono">{fmtBps(x.outBps)}</td>
            <td>{u != null && <span className="flex items-center gap-2"><span className="flex-1 h-1.5 rounded-full bg-[#24282e] overflow-hidden"><span className="block h-full rounded-full" style={{ width: `${Math.min(100, Math.max(u > 0 ? 2 : 0, u))}%`, background: u >= 80 ? G.bad : u >= 50 ? G.warn : SERIES[0] }} /></span><span className="mono text-[11.5px] w-10 text-right">{u.toFixed(u < 10 ? 1 : 0)}%</span></span>}</td>
            <td className="text-right mono" style={{ color: x.errRate ? G.bad : x.inErr + x.outErr ? "#cfd4da" : "#8a919b" }} title={`In ${x.inErr}, out ${x.outErr} since the counters started`}>{x.errRate ? `${x.errRate.toFixed(1)}/s` : (x.inErr + x.outErr).toLocaleString()}</td>
            <td className="mono text-[11.5px]" style={muted}>{x.mac}</td></tr>; })}</tbody></table></div></>}
    {!GR.ifs.length && !GR.busy && !GR.err && <div className={`${panel} text-center`} style={muted}>Type the device at the top and press Start graphs. NetConfig reads every port's counters{GR.every ? ` every ${GR.every} seconds` : ""}, and the CPU and memory where the device gives them (Cisco, Juniper, Huawei, Fortinet, HP / Aruba, Net-SNMP and HOST-RESOURCES).</div>}
    <p className="m-0 text-[12px]" style={muted}>The graphs keep the last {KEEP} readings and keep running while NetConfig is open, even with this tab closed.</p>
  </div>;
}

// ======================================================================================================================
// The tab
// ======================================================================================================================
export function SnmpTool({ go = { v: "snmpmib", n: 0 }, devices = [] as any[] }) {
  const [tab, setTab] = useState(go.v || "snmpmib"), [walkFrom] = useState("");
  useEffect(() => { if (go.v) setTab(go.v); }, [go.n]);
  const app = !!api(), c = C();
  const TABS = [["snmpmib", "MIB browser", FolderTree], ["snmpwalk", "SNMP walk", ListTree], ["snmptrap", "Trap receiver", BellRing], ["snmpgraph", "Live graphs", ChartLine], ["snmpports", "Switch ports", Cable]];
  const [, re] = useState(0); useEffect(() => { const f = () => re(x => x + 1); TR.subs.add(f); GR.subs.add(f); PM.subs.add(f); return () => { TR.subs.delete(f); GR.subs.delete(f); PM.subs.delete(f); }; }, []);
  return <div className="px-6 pb-6 space-y-3 text-[13px]" id="ncfSnmp">
    <div className="inline-flex flex-wrap gap-1 rounded-xl p-1 border border-[#2a2e34]" role="tablist" style={{ background: "#181b1f" }}>{TABS.map(([k, l, I]: any) => <button key={k} type="button" role="tab" data-sub={k} aria-selected={tab === k} onClick={() => setTab(k)}
      className="h-9 px-3.5 rounded-lg inline-flex items-center gap-2 font-medium" style={tab === k ? { background: a(c, .15), color: "#fff", boxShadow: `inset 0 0 0 1px ${a(c, .45)}` } : { color: "#b9bec6" }}><I className="w-4 h-4" style={{ color: tab === k ? c : undefined }} />{l}
      {k === "snmptrap" && TR.running && <span className="w-2 h-2 rounded-full" style={{ background: G.ok }} title="Receiving" />}{k === "snmpgraph" && GR.on && <span className="w-2 h-2 rounded-full" style={{ background: G.ok }} title="Reading" />}{k === "snmpports" && PM.on && <span className="w-2 h-2 rounded-full" style={{ background: G.ok }} title="Watching" />}</button>)}</div>
    {tab !== "snmptrap" && (app ? <TargetBar devices={devices} /> : tab !== "snmpmib" ? null : <NeedApp />)}
    {tab === "snmpmib" && <Browser />}{tab === "snmpwalk" && (app ? <Walker start={walkFrom} /> : <NeedApp />)}{tab === "snmptrap" && <Traps />}{tab === "snmpgraph" && <Graphs />}{tab === "snmpports" && (app ? <PortMap /> : <NeedApp />)}
  </div>;
}
export const _snmpTest = { ST, TR, GR, WK, pivot, fmtBps, setT };
