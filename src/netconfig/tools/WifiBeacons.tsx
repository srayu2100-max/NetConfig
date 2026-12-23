// NetConfig › Wi-Fi and LAN › Beacon details (roadmap Must 19, 21 Dec 2026: "IE/beacon decode with 802.11k/v/r,
// WPA3/PMF, BSS colour, channel load, plus Wi-Fi 7 MLO per-link view"). One row per access point with what its beacon
// says; a row opens the whole decode: security, roaming, Wi-Fi 6/7 details, the MLO links, and every element in hex.
// The elements come from the desktop app (netconfigDesktop.net.wifi.beacons), a capture file, or pasted hex.
import { useMemo, useRef, useState } from "react";
import { Radar, FolderOpen, ClipboardPaste, Download, X } from "lucide-react";
import * as B from "./beacon";
import { desktopNet } from "./DesktopNet";
import { sigCol } from "./WifiNear";
import { P, inp, btn, go } from "../theme";

const api = () => { const N = desktopNet(); return N && N.wifi && N.wifi.beacons ? N.wifi : null; };
const chip = (on: boolean, label: string, title: string) => <span title={title} className={`px-1.5 rounded text-[10px] font-bold ${on ? "bg-emerald-900 text-emerald-200" : "bg-slate-800 text-slate-500"}`}>{label}</span>;
const genCol = (g: string) => g === "Wi-Fi 7" ? "#A855F7" : g.startsWith("Wi-Fi 6") ? "#0EA5E9" : g === "Wi-Fi 5" ? "#10B981" : "#94A3B8";
const secCol = (s: string) => /WPA3|OWE/.test(s) ? "#10B981" : /WPA2/.test(s) ? "#84CC16" : "#F87171";

export function Beacons({ setNote, save }: { setNote: (s: string) => void; save: (name: string, blob: Blob) => void }) {
  const desk = !!api();
  const [list, setList] = useState<B.Beacon[]>([]), [busy, setBusy] = useState(false), [err, setErr] = useState(""), [from, setFrom] = useState(""), [open, setOpen] = useState<string | null>(null);
  const [band, setBand] = useState("All"), [q, setQ] = useState(""), [paste, setPaste] = useState(false), [hex, setHex] = useState(""), [only7, setOnly7] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const got = (l: B.Beacon[], src: string) => { setList(l.sort((a, b) => (b.dbm ?? -200) - (a.dbm ?? -200))); setFrom(src); setErr(l.length ? "" : "No access points with beacon details were found."); };
  const read = async () => { const A = api(); if (!A) return; setBusy(true); try { const r = await A.beacons(); if (!r || !r.ok) { setErr((r && r.message) || "The beacons couldn't be read."); return; }
      got(B.fromDesktop(r.text ? { list: B.parseWpaCli(r.text) } : r), `this computer (${r.os})`); } finally { setBusy(false); } };
  const openFile = async (f?: File | null) => { if (!f) return; const r = B.fromCapture(await f.arrayBuffer()); if (r.err && !r.beacons.length) { setErr(r.err); return; } got(r.beacons, `${f.name}, ${r.frames} frames`); };
  const readHex = () => { const b = B.fromHex(hex); if (b.length < 2) return setErr("Paste the tagged parameters as hex (Wireshark: right-click Tagged parameters › Copy › …as a Hex Stream).");
    const one = B.decode(b.length > 36 && b[0] === 0x80 ? b.subarray(36) : b); got([one, ...list.filter(x => x.bssid !== one.bssid || one.bssid === "")], "pasted hex"); setOpen(`${one.bssid}|${one.ssid}`); setPaste(false); setHex(""); };
  const key = (b: B.Beacon) => `${b.bssid}|${b.ssid}`;
  const rows = useMemo(() => list.filter(b => (band === "All" || b.band === band) && (!only7 || b.gen === "Wi-Fi 7") && (!q.trim() || `${b.ssid} ${b.bssid} ${b.security} ${b.gen}`.toLowerCase().includes(q.trim().toLowerCase()))), [list, band, q, only7]);
  const sel = list.find(b => key(b) === open) || null;
  const sum = { k: list.filter(b => b.k).length, v: list.filter(b => b.v).length, r: list.filter(b => b.r).length, w3: list.filter(b => /WPA3|OWE/.test(b.security)).length, mlo: list.filter(b => b.mlo).length };
  return <div className="space-y-3" id="ncfBeacons">
    <div className="flex flex-wrap items-end gap-3"><div><h3 className="font-bold text-lg leading-tight">Beacon details</h3>
      <p className="text-slate-400" id="ncfBeaconSum">{list.length ? `${list.length} access points from ${from} · WPA3 ${sum.w3} · 802.11k ${sum.k} · v ${sum.v} · r ${sum.r} · Wi-Fi 7 multi-link ${sum.mlo}` : "What each access point says in its beacon: security, fast roaming, Wi-Fi 6/7 and channel load."}</p></div>
      <span className="flex-1" />
      {desk && <button type="button" id="ncfBeaconRead" className={go} disabled={busy} onClick={read}><Radar className="w-4 h-4" />{busy ? "Reading…" : "Read beacons"}</button>}
      <input ref={file} type="file" accept=".pcap,.pcapng,.cap" className="hidden" id="ncfBeaconFile" onChange={(e) => { openFile(e.target.files && e.target.files[0]); e.target.value = ""; }} />
      <button type="button" className={btn} id="ncfBeaconOpen" onClick={() => file.current!.click()}><FolderOpen className="w-3.5 h-3.5" />Open capture</button>
      <button type="button" className={btn} id="ncfBeaconPaste" aria-expanded={paste} onClick={() => setPaste(x => !x)}><ClipboardPaste className="w-3.5 h-3.5" />Paste hex</button>
      <button type="button" className={btn} id="ncfBeaconCsv" disabled={!rows.length} onClick={() => save(`Wi-Fi beacons ${new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-")}.csv`, new Blob([B.beaconCsv(rows)], { type: "text/csv" }))}><Download className="w-3.5 h-3.5" />CSV</button></div>
    {!desk && !list.length && <p className="text-slate-400">In a browser, open a capture file with Wi-Fi frames (.pcap or .pcapng from monitor mode, e.g. a Mac capture from Roaming and capture), or paste one beacon's tagged parameters as hex from Wireshark. The desktop app reads the beacons by itself.</p>}
    {paste && <div className="rounded border border-slate-700 p-2 space-y-2" style={{ background: P.bg }}><textarea id="ncfBeaconHex" aria-label="Beacon hex" className="nc2-in w-full h-20 rounded p-2 mono text-[11px]" value={hex} onChange={(e) => setHex(e.target.value)} placeholder="Tagged parameters as a hex stream, e.g. 000a4f66666963652d…" />
      <button type="button" className={btn} id="ncfBeaconHexRead" disabled={!hex.trim()} onClick={readHex}>Decode</button></div>}
    {err && <p className="text-amber-300" role="alert" id="ncfBeaconErr">{err}</p>}
    {list.length > 0 && <div className="flex flex-wrap items-center gap-2">{["All", "2.4 GHz", "5 GHz", "6 GHz"].map(b => <button key={b} type="button" data-bband={b} aria-pressed={band === b} onClick={() => setBand(b)} className="h-7 px-3 rounded-full border border-slate-700" style={{ background: band === b ? "#37373d" : "transparent" }}>{b}</button>)}
      <label className="flex items-center gap-1.5 text-slate-300"><input type="checkbox" id="ncfBeacon7" checked={only7} onChange={(e) => setOnly7(e.target.checked)} />Wi-Fi 7 only</label>
      <span className="flex-1" /><input aria-label="Filter beacons" className={`${inp} w-56`} placeholder="Filter by name, BSSID, security" value={q} onChange={(e) => setQ(e.target.value)} /></div>}
    {list.length > 0 && <div className="overflow-x-auto rounded border border-slate-700"><table className="w-full text-[11px]" id="ncfBeaconTable"><thead><tr className="text-left text-slate-400" style={{ background: P.panel }}>
      {["Network", "BSSID", "Signal", "Band / ch", "Width", "Wi-Fi", "Security", "PMF", "Roaming", "BSS colour", "Channel use", "Clients", "Multi-link"].map(h => <th key={h} className="px-2 py-1.5 font-semibold">{h}</th>)}</tr></thead>
      <tbody>{rows.map(b => <tr key={key(b)} data-beacon={b.bssid} onClick={() => setOpen(open === key(b) ? null : key(b))} className="border-t border-slate-800 cursor-pointer hover:bg-slate-800/50" style={{ background: open === key(b) ? "#1e293b" : undefined }}>
        <td className="px-2 py-1 font-semibold">{b.ssid || "[Hidden]"}</td><td className="px-2 mono text-slate-400">{b.bssid}</td><td className="px-2 mono" style={{ color: b.dbm == null ? "#94A3B8" : sigCol(b.dbm) }}>{b.dbm == null ? "–" : `${b.dbm} dBm`}</td>
        <td className="px-2">{b.band} {b.channel != null ? `ch ${b.channel}` : ""}</td><td className="px-2">{b.width ? `${b.width} MHz` : "–"}</td><td className="px-2 font-semibold" style={{ color: genCol(b.gen) }}>{b.gen}</td>
        <td className="px-2" style={{ color: secCol(b.security) }}>{b.security}</td><td className="px-2">{b.pmf || "–"}</td>
        <td className="px-2"><span className="inline-flex gap-0.5" data-roam={B.roamText(b)}>{chip(b.k, "k", "802.11k: neighbour reports")}{chip(b.v, "v", "802.11v: BSS transition")}{chip(b.r, "r", "802.11r: fast transition")}</span></td>
        <td className="px-2">{b.bssColor == null ? "–" : b.bssColorOff ? `${b.bssColor} (off)` : b.bssColor}</td>
        <td className="px-2">{b.utilization == null ? "–" : <span className="inline-flex items-center gap-1"><span className="inline-block w-10 h-1.5 rounded bg-slate-700"><span className="block h-full rounded" style={{ width: `${b.utilization}%`, background: b.utilization >= 60 ? "#EF4444" : b.utilization >= 35 ? "#F59E0B" : "#10B981" }} /></span>{b.utilization}%</span>}</td>
        <td className="px-2">{b.stations ?? "–"}</td><td className="px-2">{b.mlo ? <b style={{ color: "#C084FC" }}>{b.mlo.links.length} link{b.mlo.links.length === 1 ? "" : "s"}</b> : "–"}</td></tr>)}</tbody></table></div>}
    {sel && <Detail b={sel} close={() => setOpen(null)} />}
  </div>;
}

function Row({ k, v }: { k: string; v: any }) { return <div className="flex gap-2"><span className="w-40 shrink-0 text-slate-400">{k}</span><span className="text-slate-100">{v === "" || v == null ? "–" : v}</span></div>; }
function Detail({ b, close }: { b: B.Beacon; close: () => void }) {
  const tips = B.findings(b);
  return <section className="rounded-xl p-3 border border-slate-700 space-y-3" style={{ background: P.panel }} id="ncfBeaconDetail">
    <div className="flex items-center gap-2"><h3 className="font-bold text-sm">{b.ssid || "[Hidden]"} <span className="mono text-slate-400 font-normal">{b.bssid}</span></h3><span className="flex-1" /><button type="button" aria-label="Close details" className={btn} onClick={close}><X className="w-3.5 h-3.5" /></button></div>
    <div className="grid gap-3" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))" }}>
      <div className="space-y-1"><h4 className="font-semibold text-sky-300">Radio</h4><Row k="Wi-Fi" v={`${b.gen} (${b.standard})`} /><Row k="Band and channel" v={`${b.band} ch ${b.channel ?? "?"}${b.freqMHz ? ` · ${b.freqMHz} MHz` : ""}`} /><Row k="Width" v={b.width ? `${b.width} MHz` : ""} />
        <Row k="Spatial streams" v={b.streams} /><Row k="Country" v={b.country} /><Row k="Beacon interval" v={b.beaconMs ? `${b.beaconMs} ms` : ""} /><Row k="DTIM" v={b.dtim} /><Row k="BSS colour" v={b.bssColor == null ? "" : `${b.bssColor}${b.bssColorOff ? " (disabled)" : ""}`} /><Row k="Target wake time" v={b.twt ? "Yes" : "No"} /></div>
      <div className="space-y-1"><h4 className="font-semibold text-sky-300">Security</h4><Row k="Security" v={b.security} /><Row k="Key management" v={b.akms.join(", ")} /><Row k="Ciphers" v={b.pairwise.join(", ")} /><Row k="Group cipher" v={b.group} /><Row k="PMF (802.11w)" v={b.pmf} /></div>
      <div className="space-y-1" id="ncfBeaconRoam"><h4 className="font-semibold text-sky-300">Roaming and load</h4><Row k="802.11k" v={b.k ? `Yes${b.kNeighbor ? " · neighbour report" : ""}${b.kBeacon ? " · beacon report" : ""}` : "No"} /><Row k="802.11v BSS transition" v={b.v ? "Yes" : "No"} />
        <Row k="802.11r fast transition" v={b.r ? `Yes${b.mdid ? ` · mobility domain ${b.mdid}` : ""}${b.ftOverDs ? " · over the DS" : ""}` : "No"} /><Row k="Channel use" v={b.utilization == null ? "Not advertised (no BSS Load element)" : `${b.utilization}% of airtime`} /><Row k="Clients" v={b.stations} />
        <Row k="WMM" v={b.wmm ? "Yes" : "No"} /><Row k="Hotspot 2.0" v={b.hotspot20 ? "Yes" : "No"} /><Row k="Vendor elements" v={b.vendors.join(", ")} /></div></div>
    {b.mlo && <div className="space-y-1" id="ncfBeaconMlo"><h4 className="font-semibold" style={{ color: "#C084FC" }}>Wi-Fi 7 multi-link (MLO)</h4>
      <p className="text-slate-400">MLD address <span className="mono text-slate-200">{b.mlo.mldMac}</span>{b.mlo.maxLinks ? ` · up to ${b.mlo.maxLinks} links at once` : ""}. Each link is one radio of the same access point; a Wi-Fi 7 client can use several together.</p>
      <table className="w-full text-[11px]"><thead><tr className="text-left text-slate-400"><th>Link</th><th>Band</th><th>Channel</th><th>BSSID</th><th>From</th></tr></thead>
        <tbody>{b.mlo.links.map(l => <tr key={`${l.linkId}${l.bssid}`} data-mlolink={l.linkId} className="border-t border-slate-800"><td className="py-0.5">{l.linkId < 0 ? "?" : l.linkId}{l.self ? " (this one)" : ""}</td><td>{l.band || "–"}</td><td>{l.channel ?? "–"}</td><td className="mono">{l.bssid || "–"}</td><td className="text-slate-400">{l.from}</td></tr>)}</tbody></table></div>}
    {b.rnr.length > 0 && !b.mlo && <div className="space-y-1"><h4 className="font-semibold text-sky-300">Neighbour access points it advertises</h4>{b.rnr.map((n, i) => <p key={i} className="mono text-[11px] text-slate-300">{n.band} ch {n.channel} {n.bssid}{n.colocated ? " · co-located" : ""}{n.sameSsid ? " · same SSID" : ""}</p>)}</div>}
    <div className="rounded p-2 space-y-1 border" style={{ background: "#2a2113", borderColor: "#92400E" }} id="ncfBeaconFix"><h4 className="font-semibold text-amber-300">What to look at</h4>{tips.length ? tips.map((t, i) => <p key={i} className="text-slate-200">{t}</p>) : <p className="text-emerald-300">Nothing to fix in this beacon.</p>}</div>
    <details><summary className="cursor-pointer text-slate-400">All {b.elements.length} information elements</summary>
      <table className="w-full text-[11px] mt-1"><tbody>{b.elements.map((e, i) => <tr key={i} className="border-t border-slate-800 align-top"><td className="pr-2 mono text-slate-400 whitespace-nowrap">{e.ext != null ? `255/${e.ext}` : e.id}</td><td className="pr-2 whitespace-nowrap">{e.name}</td><td className="pr-2 text-slate-400">{e.len} B</td><td className="mono break-all text-slate-300">{e.hex}</td></tr>)}</tbody></table></details>
  </section>;
}
