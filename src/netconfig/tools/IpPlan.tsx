import { useEffect, useMemo, useRef, useState } from "react";
import { S } from "../../lib/live";
import { newId, put } from "../../suite/data";
import * as C from "../nc";
import { Plus, Download, Upload, Search, AlertTriangle } from "lucide-react";
import { COL, P, btn } from "../shared";
import { inp } from "../theme";
import { utilization, overlaps, nextFreeBlock, planToCsv, planToJson, importPlan, importPreview, reconcile, loadHistory, SCAN_EVENT } from "../ipplan";

const ipNum = (ip) => String(ip || "").split(".").reduce((n, x) => n * 256 + (+x || 0), 0);
const when = (iso) => { try { return new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }); } catch (e) { return iso; } };
async function saveFile(filename, text, type) {
  const data = new Blob([text], { type });
  if (S.downloads) await S.downloads.save({ filename, data }); else { const a = document.createElement("a"); a.href = URL.createObjectURL(data); a.download = filename; a.click(); }
}
// How full a subnet is, as a bar: green, amber from 75%, red from 90% (the way phpIPAM and NetBox colour it).
function UseBar({ u }) {
  if (!u) return <span>?</span>;
  const c = u.level === "full" ? "#F87171" : u.level === "high" ? "#FBBF24" : "#34D399";
  return <div className="min-w-[150px]" title={`${u.used} of ${u.total} addresses in the plan${u.seen != null ? `, ${u.seen} answered in the last scan` : ""}`}>
    <div className="flex justify-between text-[11px]"><span>{u.used} of {u.total}</span><span style={{ color: c }}>{u.pct}%</span></div>
    <div className="h-1.5 rounded bg-slate-800 overflow-hidden" role="meter" aria-valuenow={u.pct} aria-valuemin={0} aria-valuemax={100} aria-label="Used"><div className="h-full" style={{ width: `${Math.max(u.pct, u.used ? 2 : 0)}%`, background: c }} /></div>
    {u.seen != null && <div className="text-[10px]" style={{ color: P.muted }}>{u.seen} answered in the last scan</div>}</div>;
}

// ---------- IP plan ----------
export function Ipam({ vlans, prefixes, ips, setEdit, setNote = (m: string) => {} }) {
  const h = String(S.adminScope ?? 0), V = vlans.filter(v => String(v.hotel) === h).sort((a, b) => a.vid - b.vid), PF = prefixes.filter(p => String(p.hotel) === h), IP = ips.filter(i => String(i.hotel) === h);
  const used = (p) => IP.filter(i => C.contains(p.cidr, i.ip)), [free, setFree] = useState({});
  const [ver, setVer] = useState(0);
  useEffect(() => { const f = () => setVer(v => v + 1); window.addEventListener(SCAN_EVENT, f); window.addEventListener("storage", f); window.addEventListener("focus", f);
    return () => { window.removeEventListener(SCAN_EVENT, f); window.removeEventListener("storage", f); window.removeEventListener("focus", f); }; }, []);
  const last = useMemo(() => loadHistory(h)[0] || null, [h, ips, prefixes, ver]);
  const seen = last ? last.rows.map(r => r.ip).filter(Boolean) : null;
  const ov = useMemo(() => overlaps(PF), [PF]), ovSet = new Set(ov.flatMap(o => [o.a.cidr, o.b.cidr]));
  const starter = async () => { const plan = [[10, "Staff", "10.10.0.0/24"], [20, "Guest Wi-Fi", "10.20.0.0/22"], [30, "POS", "10.30.0.0/24"], [40, "PMS", "10.40.0.0/24"], [50, "Voice", "10.50.0.0/24"], [60, "IPTV", "10.60.0.0/23"], [70, "CCTV", "10.70.0.0/24"], [80, "Building / IoT", "10.80.0.0/24"], [99, "Management", "10.99.0.0/24"]];
    for (const [vid, name, cidr] of plan) { if (V.some(v => v.vid === vid)) continue; const id = newId(); await put(COL.vlans, id, { hotel: +h, vid, name }, `NetConfig VLAN ${vid}`); const s = C.subnet(cidr); await put(COL.prefixes, newId(), { hotel: +h, cidr: s.cidr, vlan: vid, name, gateway: s.first }, `NetConfig ${s.cidr}`); } };
  // Next free subnet of a size inside a range (phpIPAM's "first free subnet").
  const [within, setWithin] = useState(""), [bits, setBits] = useState("24"), [blk, setBlk] = useState(null);
  const guessWithin = () => { const s = PF.map(p => C.subnet(p.cidr)).filter(Boolean); if (!s.length) return "10.0.0.0/8"; const o = s[0].netInt >>> 24; return o === 10 ? "10.0.0.0/8" : o === 172 ? "172.16.0.0/12" : o === 192 ? "192.168.0.0/16" : `${s[0].network}/8`; };
  const findBlock = () => setBlk(nextFreeBlock(within.trim() || guessWithin(), bits, PF));
  // Import and export.
  const fileR = useRef(null), [imp, setImp] = useState(null);
  const pickFile = () => fileR.current && fileR.current.click();
  const readFile = async (f) => { if (!f) return; if (/\.xlsx?$/i.test(f.name)) return setNote("Save the spreadsheet as CSV first (File › Save As › CSV), then import the CSV.");
    const text = await f.text(), parsed = importPlan(text); setImp({ name: f.name, ...importPreview(parsed, V, PF, IP) }); };
  const doImport = async () => { if (!imp) return; const now = new Date().toISOString();
    for (const v of imp.vlans) await put(COL.vlans, newId(), { hotel: +h, vid: v.vid, name: v.name }, `NetConfig VLAN ${v.vid} (import)`);
    for (const p of imp.prefixes) await put(COL.prefixes, newId(), { hotel: +h, cidr: p.cidr, vlan: p.vlan, name: p.name, gateway: p.gateway }, `NetConfig ${p.cidr} (import)`);
    for (const i of imp.ips) await put(COL.ips, newId(), { hotel: +h, ip: i.ip, name: i.name, mac: i.mac, updatedAt: now }, `NetConfig ip ${i.ip} (import)`);
    setNote(`Imported ${imp.vlans.length} VLAN${imp.vlans.length === 1 ? "" : "s"}, ${imp.prefixes.length} subnet${imp.prefixes.length === 1 ? "" : "s"} and ${imp.ips.length} address${imp.ips.length === 1 ? "" : "es"}.`); setImp(null); };
  const stamp = () => new Date().toISOString().slice(0, 10);
  const exportCsv = async () => { const n = `IP plan ${stamp()}.csv`; await saveFile(n, planToCsv(V, PF, IP), "text/csv"); setNote(`${n} is in your downloads.`); };
  const exportJson = async () => { const n = `IP plan ${stamp()}.json`; await saveFile(n, planToJson(V, PF, IP), "application/json"); setNote(`${n} is in your downloads.`); };
  // The plan against the last scan.
  const rec = useMemo(() => last ? reconcile(PF, IP, last.rows) : null, [last, PF, IP]);
  const [showRec, setShowRec] = useState(true);
  return <div className="px-6 pb-6 space-y-4" id="ncfIpam"><div className="flex flex-wrap items-center gap-2">
    <button type="button" className={btn} onClick={() => setEdit({ kind: "vlan", v: { hotel: +h } })}><Plus className="w-4 h-4" />VLAN</button><button type="button" className={btn} onClick={() => setEdit({ kind: "prefix", v: { hotel: +h } })}><Plus className="w-4 h-4" />Subnet</button>
    <button type="button" className={btn} onClick={() => setEdit({ kind: "ip", v: { hotel: +h } })}><Plus className="w-4 h-4" />IP address</button>
    {!V.length && <button type="button" id="ncfStarter" className={btn} onClick={starter}>Start from a standard plan</button>}
    <span className="flex-1" />
    <button type="button" id="ncfIpamImport" className={btn} onClick={pickFile} title="CSV from NetConfig, phpIPAM, NetBox or a spreadsheet, or NetConfig's JSON"><Upload className="w-4 h-4" />Import CSV or JSON</button>
    <input ref={fileR} type="file" accept=".csv,.txt,.tsv,.json,.xls,.xlsx" className="hidden" id="ncfIpamFile" onChange={(e) => { readFile(e.target.files && e.target.files[0]); e.target.value = ""; }} />
    <button type="button" id="ncfIpamCsv" className={btn} disabled={!V.length && !PF.length && !IP.length} onClick={exportCsv}><Download className="w-4 h-4" />Export CSV</button>
    <button type="button" id="ncfIpamJson" className={btn} disabled={!V.length && !PF.length && !IP.length} onClick={exportJson}><Download className="w-4 h-4" />Export JSON</button></div>
    {!V.length && <p className="text-xs" style={{ color: P.muted }}>The standard plan adds Staff 10, Guest Wi-Fi 20, POS 30, PMS 40, Voice 50, IPTV 60, CCTV 70, Building 80 and Management 99, each with a subnet. Change any of them afterwards.</p>}
    {imp && <div className="rounded border border-sky-800 p-3 space-y-2 text-xs" id="ncfIpamPreview" style={{ background: P.bg }}>
      <div><b className="text-slate-200">{imp.name}</b>: <span id="ncfIpamPreviewSum">{imp.vlans.length} VLANs, {imp.prefixes.length} subnets and {imp.ips.length} addresses to add</span>{imp.skipped > 0 && <span style={{ color: P.muted }}>; {imp.skipped} already in the plan, left as they are</span>}.</div>
      {imp.errors.length > 0 && <ul className="list-disc pl-5 text-amber-300" id="ncfIpamErrors">{imp.errors.slice(0, 8).map((e, i) => <li key={i}>{e}</li>)}{imp.errors.length > 8 && <li>…and {imp.errors.length - 8} more lines that could not be read</li>}</ul>}
      <div className="flex gap-2"><button type="button" id="ncfIpamDoImport" className={btn} disabled={!imp.vlans.length && !imp.prefixes.length && !imp.ips.length} onClick={doImport}>Import</button><button type="button" className={btn} onClick={() => setImp(null)}>Cancel</button></div></div>}
    {ov.length > 0 && <div className="rounded border border-amber-700 p-2 text-xs text-amber-200 space-y-1" id="ncfIpamOverlap" role="alert"><div className="font-semibold inline-flex items-center gap-1.5"><AlertTriangle className="w-4 h-4" />{ov.length} overlapping subnet{ov.length === 1 ? "" : "s"}</div>
      {ov.map((o, i) => <div key={i} className="mono">{o.a.cidr}{o.a.name ? ` (${o.a.name})` : ""} {o.same ? "is the same range as" : o.inside ? "contains" : "overlaps"} {o.b.cidr}{o.b.name ? ` (${o.b.name})` : ""}</div>)}</div>}
    {PF.length > 0 && <div className="overflow-x-auto"><table className="w-full text-xs" id="ncfPrefixes"><thead><tr><th>VLAN</th><th>Name</th><th>Subnet</th><th>Gateway</th><th>Used</th><th>Next free</th><th></th></tr></thead><tbody>
      {[...PF].sort((a, b) => (a.vlan || 0) - (b.vlan || 0)).map(p => { const s = C.subnet(p.cidr), u = utilization(p.cidr, used(p).map(i => i.ip), seen), nf = free[p.id];
        return <tr key={p.id} data-prefix={p.cidr} data-overlap={ovSet.has(p.cidr) ? "1" : undefined}><td>{p.vlan}</td><td>{p.name}</td><td className="font-mono">{p.cidr}{ovSet.has(p.cidr) && <span className="ml-1 text-amber-300" title="Overlaps another subnet">⚠</span>}</td><td className="font-mono">{p.gateway}</td><td><UseBar u={u} /></td>
          <td className="font-mono">{nf || <button type="button" className="underline" onClick={() => setFree({ ...free, [p.id]: C.nextFree(p.cidr, [p.gateway, ...used(p).map(i => i.ip), ...(seen || []).filter(ip => s && C.contains(p.cidr, ip))]) || "full" })}>Find</button>}
            {nf && nf !== "full" && <button type="button" className="underline ml-2 font-sans" onClick={() => setEdit({ kind: "ip", v: { hotel: +h, ip: nf } })}>Use</button>}</td>
          <td><button type="button" className="underline" onClick={() => setEdit({ kind: "prefix", v: p })}>Edit</button></td></tr>; })}</tbody></table>
      <p className="text-[11px] mt-1" style={{ color: P.muted }}>Next free skips the gateway, the addresses in the plan{seen ? " and those that answered in the last scan" : ""}.</p></div>}
    <div className="rounded border border-slate-700 p-3 space-y-2 text-xs" id="ncfIpamBlock" style={{ background: P.bg }}>
      <div className="font-semibold text-slate-200 text-sm">Next free subnet</div>
      <div className="flex flex-wrap items-end gap-2">
        <label className="space-y-1"><span className="block" style={{ color: P.muted }}>Inside</span><input id="ncfIpamWithin" className={`${inp} w-44`} value={within} placeholder={guessWithin()} onChange={(e) => setWithin(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") findBlock(); }} /></label>
        <label className="space-y-1"><span className="block" style={{ color: P.muted }}>Size</span><select id="ncfIpamBits" className={`${inp} w-36`} value={bits} onChange={(e) => setBits(e.target.value)}>{[16, 18, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30].map(b => <option key={b} value={b}>/{b} ({(2 ** (32 - b) - 2).toLocaleString()} hosts)</option>)}</select></label>
        <button type="button" id="ncfIpamFind" className={btn} onClick={findBlock}><Search className="w-4 h-4" />Find</button>
        {blk && (blk.err ? <span className="text-amber-300" id="ncfIpamBlockOut">{blk.err}</span> : <span id="ncfIpamBlockOut" className="inline-flex items-center gap-2"><b className="mono text-emerald-300">{blk.cidr}</b><span style={{ color: P.muted }}>{blk.first} to {blk.last}</span>
          <button type="button" className={btn} id="ncfIpamAddBlock" onClick={() => setEdit({ kind: "prefix", v: { hotel: +h, cidr: blk.cidr, gateway: blk.first } })}><Plus className="w-4 h-4" />Add as subnet</button></span>)}</div>
      <p style={{ color: P.muted }}>Finds the first {`/${bits}`} that overlaps no subnet of the plan.</p></div>
    {rec && <div className="rounded border border-slate-700 p-3 space-y-2 text-xs" id="ncfIpamRec" style={{ background: P.bg }}>
      <div className="flex flex-wrap items-center gap-2"><span className="font-semibold text-slate-200 text-sm">The plan against the last scan</span><span style={{ color: P.muted }}>{when(last.at)}{last.from ? `, from ${last.from}` : ""}</span><span className="flex-1" /><button type="button" className="underline" onClick={() => setShowRec(x => !x)}>{showRec ? "Hide" : "Show"}</button></div>
      <div className="flex flex-wrap gap-3" id="ncfIpamRecSum">{[["In the plan and seen", rec.matched.length, "#34D399"], ["Seen, not in the plan", rec.notInPlan.length, rec.notInPlan.length ? "#60A5FA" : "#8a919b"], ["In the plan, not seen", rec.notSeen.length, rec.notSeen.length ? "#FBBF24" : "#8a919b"], ["Different MAC", rec.macDiffers.length, rec.macDiffers.length ? "#F87171" : "#8a919b"], ["Outside every subnet", rec.outside.length, rec.outside.length ? "#F87171" : "#8a919b"]].map(([l, n, c]: any) =>
        <span key={l} className="inline-flex items-baseline gap-1"><b className="text-[16px]" style={{ color: c }}>{n}</b><span style={{ color: P.muted }}>{l}</span></span>)}</div>
      {showRec && <div className="grid gap-3" style={{ gridTemplateColumns: "repeat(auto-fit,minmax(240px,1fr))" }}>
        {rec.notInPlan.length > 0 && <div data-rec="notInPlan"><div className="font-semibold text-sky-300">Seen, not in the plan</div>{rec.notInPlan.slice(0, 50).map(r => <div key={r.ip} className="flex gap-2"><span className="mono w-28">{r.ip}</span><span className="flex-1 truncate">{r.host || r.vendor || r.mac || ""}</span><button type="button" className="underline" onClick={() => setEdit({ kind: "ip", v: { hotel: +h, ip: r.ip, mac: r.mac, name: r.host || "" } })}>Add</button></div>)}</div>}
        {rec.notSeen.length > 0 && <div data-rec="notSeen"><div className="font-semibold text-amber-300">In the plan, not seen</div>{rec.notSeen.slice(0, 50).map(r => <div key={r.ip} className="flex gap-2"><span className="mono w-28">{r.ip}</span><span className="flex-1 truncate">{r.name}</span></div>)}</div>}
        {rec.macDiffers.length > 0 && <div data-rec="macDiffers"><div className="font-semibold text-red-300">Different MAC address</div>{rec.macDiffers.map(r => <div key={r.ip}><span className="mono">{r.ip}</span> {r.name}: plan <span className="mono">{r.plan}</span>, scan <span className="mono">{r.scan}</span></div>)}</div>}
        {rec.outside.length > 0 && <div data-rec="outside"><div className="font-semibold text-red-300">Outside every subnet</div>{rec.outside.slice(0, 50).map(r => <div key={r.ip} className="mono">{r.ip}</div>)}</div>}</div>}
      <p style={{ color: P.muted }}>Run the IP Scanner again to refresh this. Not seen can mean the device is off or quiet, not that the address is free.</p></div>}
    {IP.length > 0 && <div className="overflow-x-auto"><h3 className="font-semibold text-sm mb-1">Addresses</h3><div className="overflow-x-auto"><table className="w-full text-xs"><thead><tr><th>IP</th><th>Name</th><th>MAC</th><th>Subnet</th><th></th></tr></thead><tbody>
      {[...IP].sort((a, b) => ipNum(a.ip) - ipNum(b.ip)).map(i => <tr key={i.id}><td className="font-mono">{i.ip}</td><td>{i.name}</td><td className="font-mono">{i.mac}</td><td>{(PF.find(p => C.contains(p.cidr, i.ip)) || {}).cidr || <span style={{ color: "#D97706" }}>outside every subnet</span>}</td>
        <td><button type="button" className="underline" onClick={() => setEdit({ kind: "ip", v: i })}>Edit</button></td></tr>)}</tbody></table></div></div>}
  </div>;
}
