// NetConfig › IP Scanner (owner, 28 Nov 2026: "ok add IP Scanner", both ways). A web page cannot ping the network
// itself, so the scan comes from (A) the connected switch's own ARP and MAC tables over the console cable, or (B) the
// pasted result of one command run on the owner's computer (arp -a or nmap). The result is checked against the IP
// plan: NEW = answered but not in the plan; NO ANSWER = in the plan but not seen in this scan.
import { useEffect, useMemo, useState } from "react";
import { S } from "../../lib/live";
import * as C from "../nc";
import { parseScan, scanCmds, kindOf } from "./References";
import { Radar, Download, ClipboardPaste, Plus, Copy, Activity, Terminal, Globe, Monitor, Power, History } from "lucide-react";
import { desktopNet, LanScan } from "./DesktopNet";
import { P, inp, btn } from "../theme";
import { loadHistory, saveScan, slimScan, diffScans, duplicates, alertText, clearHistory, knownSet, markKnown, seenTimes, ago, normMac } from "../ipplan";
import { ScanSchedule } from "./ScanSchedule";

const IP = /\b((?:25[0-5]|2[0-4]\d|1?\d?\d)(?:\.(?:25[0-5]|2[0-4]\d|1?\d?\d)){3})\b/;
const ipNum = (ip) => String(ip || "").split(".").reduce((n, x) => n * 256 + (+x || 0), 0);

// Reads pasted or console text: every device with a MAC address (parseScan), plus what nmap prints on two lines
// ("Nmap scan report for <ip>" then "MAC Address: <mac>") and hosts that answered with no MAC shown.
export function readScan(text) {
  let last = ""; const up = [], lines = [];
  for (const raw of String(text || "").split(/\r?\n/)) {
    const rep = raw.match(/Nmap scan report for .*?((?:\d{1,3}\.){3}\d{1,3})\)?\s*$/i);
    if (rep) { last = rep[1]; up.push(last); continue; }
    if (/^\s*MAC Address:/i.test(raw) && last) { lines.push(`${last} ${raw.replace(/\(.*\)\s*$/, "")}`); continue; }
    const ping = raw.match(/^(?:Reply from|\d+ bytes from) ((?:\d{1,3}\.){3}\d{1,3})/i); if (ping) up.push(ping[1]);
    lines.push(raw);
  }
  const rows = parseScan(lines.join("\n")), have = new Set(rows.map(r => r.ip).filter(Boolean));
  for (const ip of new Set(up)) if (IP.test(ip) && !have.has(ip)) rows.push({ mac: "", ip, vlan: "", port: "", seen: 1 });
  return rows;
}

export function IpScanner({ live, setNote, addScan, prefixes, ips, connect = null, devices = [] }) {
  const hotel = String(S.adminScope ?? 0), [range, setRange] = useState("");
  const [paste, setPaste] = useState(false), [txt, setTxt] = useState(""), [found, setFound] = useState(null), [busy, setBusy] = useState(""), [from, setFrom] = useState("");
  const PF = useMemo(() => (prefixes || []).filter(p => String(p.hotel) === hotel && p.cidr).sort((a, b) => ipNum(a.cidr.split("/")[0]) - ipNum(b.cidr.split("/")[0])), [prefixes, hotel]);
  const plan = useMemo(() => (ips || []).filter(i => String(i.hotel) === hotel && i.ip), [ips, hotel]);
  const cidr = PF.some(p => p.cidr === range) ? range : "", inRange = (ip) => !cidr || (!!ip && C.contains(cidr, ip));
  // Scan history (roadmap Must 10): each finished scan is kept (the last 30 for this site, on this computer) and
  // compared with the one before it: who joined, who left, whose MAC changed, and an address answered by two MACs.
  const [hist, setHist] = useState(() => loadHistory(hotel)), [cmp, setCmp] = useState(null);
  useEffect(() => { setHist(loadHistory(hotel)); setCmp(null); }, [hotel]);
  const commit = (list, how) => { const prev = loadHistory(hotel)[0] || null; if (!list.length) return; const next = saveScan(hotel, list, how); setHist(next); setCmp(prev ? 0 : null);
    const d = prev ? diffScans(prev.rows, slimScan(list)) : null, a = d && alertText(d);
    if (a && document.hidden && typeof Notification !== "undefined" && Notification.permission === "granted") { try { new Notification(a.title, { body: a.lines.slice(0, 6).join("\n") }); } catch (e) {} } };
  const read = async (t, how) => { const list = readScan(t); setBusy(list.length ? "Looking up makers…" : ""); const out = [];
    for (const r of list) { let v = ""; if (r.mac) { try { v = (await C.macVendor(r.mac)).vendor || ""; } catch (e) { v = ""; } } out.push({ ...r, vendor: v, kind: kindOf(v) }); }
    setFound(out); setFrom(how); setBusy(""); commit(out, how); };
  const fromSwitch = async () => { const c = (live()[0] || [])[1]; if (!c) return setNote("Connect a console cable session first, or use Paste a scan.");
    const before = c.log ? c.log() : "", start = before.length; for (const cmd of scanCmds(before)) { c.write(cmd); await new Promise(r => setTimeout(r, 700)); }
    for (let s = 6; s > 0; s--) { setBusy(`Reading the switch's tables… ${s}`); await new Promise(r => setTimeout(r, 1000)); }
    const got = c.log ? c.log().slice(start) : ""; setBusy(""); if (!got.trim()) return setNote("Nothing came back from the switch. Check you are logged in (privileged mode), then scan again.");
    await read(got, `the switch (${c.name || "console"})`); };
  // One row per address: what answered (in the range), then what the plan expects there but did not answer.
  const rows = useMemo(() => { if (!found) return null; const out = [], seen = new Set();
    for (const r of found) { if (!inRange(r.ip)) continue; const ex = r.ip ? plan.find(x => x.ip === r.ip) : (r.mac ? plan.find(x => x.mac && x.mac.toLowerCase() === r.mac) : null);
      if (ex) seen.add(ex.id || ex.ip); out.push({ ...r, ip: r.ip || (ex ? ex.ip : ""), name: ex ? ex.name || "" : "", inPlan: !!ex, flag: ex || !r.ip ? "" : "NEW" }); }
    for (const x of plan) { if (seen.has(x.id || x.ip) || !inRange(x.ip)) continue; out.push({ ip: x.ip, mac: x.mac || "", vendor: "", kind: "", name: x.name || "", inPlan: true, flag: "NO ANSWER", vlan: "", port: "" }); }
    return out.sort((a, b) => ipNum(a.ip || "255.255.255.255") - ipNum(b.ip || "255.255.255.255") || String(a.mac).localeCompare(String(b.mac))); }, [found, plan, cidr]);
  // What changed against an earlier scan: cmp is its place in the history after this one (0: the scan just before).
  const base = found && cmp != null ? hist[cmp + 1] || null : null;
  const diff = useMemo(() => base ? diffScans(base.rows, slimScan(found)) : null, [base, found]);
  const dup = useMemo(() => duplicates(found || []), [found]), dupSet = new Set(dup.map(x => x.ip));
  const change = (r) => { if (!diff || !r.ip) return ""; if (diff.joined.some(x => x.ip === r.ip)) return "JOINED"; if (diff.macChanged.some(x => x.ip === r.ip)) return "MAC CHANGED"; if (diff.moved.some(x => x.ip === r.ip)) return "MOVED"; return ""; };
  // Known and unknown devices (report Should 33): a MAC in the IP plan, in Devices, or marked known here is known; any
  // other MAC is UNKNOWN once something is known. When each was first and last seen comes from the kept scans.
  const [kv, setKv] = useState(0), known = useMemo(() => knownSet(hotel, (ips || []).filter(i => String(i.hotel) === hotel), (devices || []).filter(d => String(d.hotel) === hotel)), [hotel, ips, devices, kv]);
  // An address the plan or Devices expects with no MAC written down counts as known too (its MAC just isn't recorded).
  const openSlot = useMemo(() => new Set([...(ips || []), ...(devices || [])].filter(x => String(x.hotel) === hotel && x.ip && !normMac(x.mac)).map(x => x.ip)), [ips, devices, hotel]);
  const unknown = (r) => known.size > 0 && !!r.mac && !known.has(normMac(r.mac)) && !openSlot.has(r.ip), seenT = useMemo(() => seenTimes(hist), [hist]);
  const lastSeen = (r) => { const t = (r.mac && seenT.mac.get(normMac(r.mac))) || (r.ip && seenT.ip.get(r.ip)); return t || null; };
  const real = (found || []).some(r => "ping" in r || "host" in r);
  const fresh = (rows || []).filter(r => r.flag === "NEW"), quiet = (rows || []).filter(r => r.flag === "NO ANSWER"), up = (rows || []).filter(r => r.flag !== "NO ANSWER");
  const add = async () => { if (!fresh.length) return setNote("Nothing new to add: every device that answered is already in the IP plan.");
    const r = await addScan(fresh, hotel, false); setNote(`${r.added} added to the IP plan.`); };
  // Devices (clean-up, 20 Dec 2026: this was only in Find a device's older "whole switch table", now gone): tick the
  // rows, then Add ticked to Devices; the switch port and VLAN become the device's location.
  const [pick, setPick] = useState<Record<string, boolean>>({}), keyOf = (r) => `${r.ip}|${r.mac}`, picked = up.filter(r => pick[keyOf(r)]);
  const toDevices = async () => { if (!picked.length) return setNote("Tick the devices to add first.");
    const r = await addScan(picked, hotel, true); setNote(`${r.added} added to Devices${r.skipped ? `, ${r.skipped} already there` : ""}.`); setPick({}); };
  const sw = up.some(r => r.port || r.vlan);
  const csv = () => [real ? "IP,MAC,Hostname,Ping ms,Maker,Open ports,Name,In IP plan,Note" : "IP,MAC,Maker,Name,In IP plan,Note", ...(rows || []).map(r => (real ? [r.ip, r.mac, r.host, r.ms, r.vendor, (r.ports || []).map(p => p.port).join(" "), r.name, r.inPlan ? "Yes" : "No", r.flag] : [r.ip, r.mac, r.vendor, r.name, r.inPlan ? "Yes" : "No", r.flag]).map(x => `"${String(x || "").replace(/"/g, '""')}"`).join(","))].join("\r\n");
  const save = async () => { const data = new Blob([csv()], { type: "text/csv" }), filename = `IP scan ${cidr ? cidr.replace("/", "-") + " " : ""}${new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-")}.csv`;
    try { if (S.downloads) await S.downloads.save({ filename, data }); else { const a = document.createElement("a"); a.href = URL.createObjectURL(data); a.download = filename; a.click(); } setNote(`${filename} is in your downloads.`); } catch (e) {} };
  // Row actions (roadmap Must 12, like Advanced IP Scanner): ping, SSH, open in a browser, Remote Desktop, Wake-on-LAN, copy.
  const N = desktopNet(), wol = N && N.wol;
  const doPing = async (ip) => { if (!N) return setNote(`Ping needs the desktop app. In a browser, run: ping ${ip}`); const lines = [];
    const r = await N.ping({ host: ip, count: 4 }, { line: (l) => lines.push(l), end: () => { const ms = lines.map(l => (String(l).match(/[=<]\s*([\d.]+)\s*ms/i) || [])[1]).filter(Boolean).map(Number), got = lines.filter(l => /ttl[=\s]/i.test(l)).length;
      setNote(got ? `${ip} answered ${got} of 4 pings${ms.length ? `, ${Math.min(...ms)} to ${Math.max(...ms)} ms` : ""}.` : `${ip} did not answer ping.`); } });
    if (!r.ok) setNote(r.message || "Ping couldn't start."); else setNote(`Pinging ${ip}…`); };
  const doWol = async (r) => { const x = await wol({ mac: r.mac, ip: r.ip }); setNote(x && x.ok ? `Wake-on-LAN sent to ${r.mac}${x.sent && x.sent.length ? ` (${x.sent.join(", ")})` : ""}.` : (x && x.message) || "Wake-on-LAN couldn't be sent."); };
  const openWeb = (r) => { const https = (r.ports || []).some(p => p.port === 443 || p.port === 8443) && !(r.ports || []).some(p => p.port === 80), url = `${https ? "https" : "http"}://${r.ip}/`; window.open(url, "_blank", "noopener"); };
  const has = (r, n) => !r.ports || r.ports.some(p => p.port === n);
  const acts = (r) => { if (!r.ip) return null; const B = (id, label, I, f, on = true) => on ? <button key={id} type="button" data-act={id} title={label} aria-label={`${label} ${r.ip}`} onClick={f} className="w-6 h-6 rounded hover:bg-slate-700 inline-flex items-center justify-center text-slate-300"><I className="w-3.5 h-3.5" /></button> : null;
    return <span className="inline-flex gap-0.5">{B("ping", "Ping", Activity, () => doPing(r.ip))}{B("ssh", "SSH", Terminal, () => connect ? connect(`ssh ${r.ip}`) : setNote(`ssh ${r.ip}`), has(r, 22) && !!connect)}{B("web", "Open in browser", Globe, () => openWeb(r), has(r, 80) || has(r, 443) || has(r, 8080) || has(r, 8443))}
      {B("rdp", "Remote Desktop", Monitor, () => connect && connect(`rdp ${r.ip}`), has(r, 3389) && !!connect)}{B("wol", "Wake-on-LAN", Power, () => doWol(r), !!wol && !!r.mac)}{B("copy", "Copy the address", Copy, () => { navigator.clipboard && navigator.clipboard.writeText(r.ip); setNote(`Copied ${r.ip}`); })}</span>; };
  const cmds = [["Windows, macOS or Linux", "arp -a"], ["nmap", `nmap -sn ${cidr || "192.168.1.0/24"}`]];
  return <div className="px-6 pb-6 space-y-3 text-[13px]" id="ncfIpScan">
    <div className="flex flex-wrap items-center gap-2">
      <button type="button" id="ncfIpScanGo" disabled={!!busy} onClick={fromSwitch} className="nct-go h-10 px-5 rounded-[10px] inline-flex items-center gap-2 text-[14px] disabled:opacity-60" style={{ "--c": "#60A5FA" } as any}><Radar className="w-4 h-4" />Scan from switch</button>
      <button type="button" id="ncfIpScanPaste" aria-expanded={paste} onClick={() => setPaste(x => !x)} className={`${btn} h-10 px-4 rounded-[10px] text-[13px]`}><ClipboardPaste className="w-4 h-4" />Paste a scan</button></div>
    <div className="flex flex-wrap items-end gap-2">
      <label className="block space-y-1"><span className="text-slate-400 block">Show (a subnet of the IP plan)</span><select id="ncfIpScanRange" className={`${inp} w-64`} value={cidr} onChange={(e) => setRange(e.target.value)}><option value="">Everything found</option>{PF.map(p => <option key={p.id || p.cidr} value={p.cidr}>{p.cidr}{p.name ? `  ${p.name}` : ""}</option>)}</select></label></div>
    {!PF.length && <p className="text-slate-500">The IP plan has no subnets yet, so the scan shows everything found.</p>}
    {desktopNet() && <LanScan setNote={setNote} onRows={(list, how) => { setFound(list); setFrom(how); }} onDone={(list, how) => commit(list, how)} />}
    {desktopNet() && <ScanSchedule setNote={setNote} hotel={hotel} range={cidr} known={[...known]} />}
    <p className="text-slate-500">{desktopNet() ? "" : "A web page cannot ping the network itself. "}Scan from switch reads the switch's own tables over the console cable, with read-only show commands for its make (found from its prompt, so there is nothing to choose). Paste a scan reads the result of a command you run on your computer.</p>
    {paste && <div className="rounded border border-slate-700 p-2 space-y-2" style={{ background: P.bg }} id="ncfIpScanBox">
      <div className="flex flex-wrap items-center gap-2"><span className="text-slate-400">1. Run one of these on your computer:</span>{cmds.map(([l, c]) => <button key={l} type="button" title={`${l}: copy`} className="px-2 h-6 rounded bg-slate-700 mono text-[11px] inline-flex items-center gap-1" onClick={() => { navigator.clipboard && navigator.clipboard.writeText(c); setNote(`Copied: ${c}`); }}><Copy className="w-3 h-3" />{c}</button>)}</div>
      <label className="block space-y-1"><span className="text-slate-400">2. Paste what it printed here:</span><textarea id="ncfIpScanText" className="nc2-in w-full h-28 rounded p-2 mono text-[11px]" value={txt} onChange={(e) => setTxt(e.target.value)} placeholder="Paste arp -a or nmap output here. Switch output (show ip arp, display arp) works too." /></label>
      <button type="button" id="ncfIpScanRead" className={btn} disabled={!txt.trim() || !!busy} onClick={() => read(txt, "a pasted scan")}>Read it</button></div>}
    {busy && <p className="text-amber-300" role="status">{busy}</p>}
    {rows && <div className="space-y-2">
      <div className="grid gap-3" style={{ gridTemplateColumns: "repeat(auto-fit,minmax(160px,1fr))" }} id="ncfIpScanStats">{[["Devices found", up.length, "#60A5FA", `from ${from}`], ["New", fresh.length, fresh.length ? "#34D399" : "#fff", "not in the IP plan yet"], ["Did not answer", quiet.length, quiet.length ? "#FBBF24" : "#fff", "in the plan, not seen"], ["Makers", new Set(up.map(r => r.vendor).filter(Boolean)).size, "#fff", "from the MAC addresses"], ...(known.size ? [["Unknown", up.filter(unknown).length, up.some(unknown) ? "#F87171" : "#fff", "MAC not in the plan or Devices"]] : [])].map(([l, v, c, sub]: any) =>
        <div key={l} className="nct-stat"><div className="text-[12px]" style={{ color: "#8a919b" }}>{l}</div><div className="text-[24px] font-bold" style={{ color: c }}>{v}</div><div className="text-[12px] truncate" style={{ color: "#8a919b" }}>{sub}</div></div>)}</div>
      <div className="flex flex-wrap items-center gap-2"><b className="text-slate-200" id="ncfIpScanSum">{up.length} found · {fresh.length} new · {quiet.length} in the plan did not answer</b><span className="text-slate-500">from {from}{cidr ? `, range ${cidr}` : ""}</span><span className="flex-1" />
        <button type="button" id="ncfIpScanAdd" className={btn} disabled={!fresh.length} onClick={add}><Plus className="w-3.5 h-3.5" />Add new ones to the IP plan</button>
        <button type="button" id="ncfIpScanDev" className={btn} disabled={!picked.length} onClick={toDevices}><Plus className="w-3.5 h-3.5" />Add ticked to Devices{picked.length ? ` (${picked.length})` : ""}</button>
        <button type="button" id="ncfIpScanKnown" className={btn} disabled={!picked.some(r => r.mac)} onClick={() => { const m = picked.map(r => r.mac).filter(Boolean); markKnown(hotel, m); setKv(x => x + 1); setPick({}); setNote(`${m.length} marked as known. They no longer show as UNKNOWN.`); }}>Mark ticked as known</button>
        <button type="button" id="ncfIpScanCsv" className={btn} disabled={!rows.length} onClick={save}><Download className="w-3.5 h-3.5" />Save as CSV</button></div>
      {(hist.length > 1 || dup.length > 0) && <div className="rounded border border-slate-700 p-2 space-y-1" id="ncfIpScanDiff" style={{ background: P.bg }}>
        <div className="flex flex-wrap items-center gap-2"><History className="w-4 h-4 text-slate-400" /><span className="text-slate-300">Compare with</span>
          <select id="ncfIpScanCmp" className={`${inp} w-72`} value={cmp == null ? "" : String(cmp)} onChange={(e) => setCmp(e.target.value === "" ? null : +e.target.value)}><option value="">No comparison</option>{hist.slice(1).map((h, i) => <option key={h.at} value={i}>{new Date(h.at).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })} · {h.rows.length} devices{h.from ? ` · ${h.from}` : ""}</option>)}</select>
          {diff && <b id="ncfIpScanDiffSum" className="text-slate-200">{diff.joined.length} joined · {diff.left.length} left · {diff.macChanged.length} MAC changed{diff.moved.length ? ` · ${diff.moved.length} moved` : ""}</b>}
          <span className="flex-1" /><button type="button" className="underline text-slate-400" onClick={() => { clearHistory(hotel); setHist([]); setCmp(null); setNote("Scan history cleared."); }}>Clear history</button></div>
        {diff && diff.left.length > 0 && <div id="ncfIpScanLeft" className="text-amber-200">Left since then: {diff.left.slice(0, 30).map(r => `${r.ip}${r.host ? ` (${r.host})` : ""}`).join(", ")}{diff.left.length > 30 ? "…" : ""}</div>}
        {diff && diff.macChanged.length > 0 && <div className="text-red-300">MAC changed: {diff.macChanged.map(r => `${r.ip} was ${r.was}`).join(", ")}</div>}
        {diff && diff.moved.length > 0 && <div className="text-sky-300">Moved: {diff.moved.map(r => `${r.mac} ${r.from} → ${r.ip}`).join(", ")}</div>}
        {dup.length > 0 && <div id="ncfIpScanDup" className="text-red-300 font-semibold" role="alert">Duplicate IP: {dup.map(x => `${x.ip} answered from ${x.macs.join(" and ")}`).join("; ")}</div>}</div>}
      {!rows.length ? <p className="text-slate-400" id="ncfIpScanNone">{found.length ? "Devices were found, but none in this range. Choose another range, or Everything found." : "No devices were found in that output. On a switch, run it in privileged mode (enable)."}</p>
        : <div className="overflow-auto rounded border border-slate-700" style={{ maxHeight: "60vh" }}><table className="w-full text-[11px]" id="ncfIpScanTable"><thead className="sticky top-0" style={{ background: P.panel }}><tr><th className="px-2 py-1 w-6"><input type="checkbox" aria-label="Tick every device shown" checked={!!up.length && picked.length === up.length} onChange={(e) => setPick(e.target.checked ? Object.fromEntries(up.map(r => [keyOf(r), true])) : {})} /></th>{(real ? ["IP", "MAC", "Hostname", "Ping", "Maker", "Open ports", "Name", "In IP plan", "", ""] : ["IP", "MAC", "Maker", ...(sw ? ["VLAN", "Port"] : []), "Name", "In IP plan", "", ""]).map((h, i) => <th key={i} className="text-left px-2 py-1 font-semibold text-slate-300">{h}</th>)}</tr></thead>
          <tbody>{rows.map((r, i) => <tr key={`${r.ip}|${r.mac}|${i}`} data-ip={r.ip} data-flag={r.flag} className="border-t border-slate-800"><td className="px-2 py-1">{r.flag !== "NO ANSWER" && <input type="checkbox" aria-label={`Tick ${r.ip || r.mac}`} checked={!!pick[keyOf(r)]} onChange={(e) => setPick(x => ({ ...x, [keyOf(r)]: e.target.checked }))} />}</td><td className="px-2 py-1 mono" title={lastSeen(r) ? `First seen ${new Date(lastSeen(r).first).toLocaleString()}, in ${lastSeen(r).count} of the last ${hist.length} scans` : undefined}>{r.ip || "–"}</td><td className="px-2 py-1 mono">{r.mac || "–"}</td>{real && <><td className="px-2 py-1" title={[r.mdns && `Bonjour ${r.mdns}`, r.netbios && `NetBIOS ${r.netbios}${r.group ? ` (${r.group})` : ""}`, r.dns && `DNS ${r.dns}`, r.upnp && `UPnP ${r.upnp}${r.upnpModel ? `, ${[r.upnpMaker, r.upnpModel].filter(Boolean).join(" ")}` : ""}`, r.upnpServer && `UPnP ${r.upnpServer}`, r.wsd && `WS-Discovery: ${r.wsd}`].filter(Boolean).join("\n")}>{r.host || r.upnp || "–"}{r.self ? " (this computer)" : ""}{(r.wsd || r.upnpType) && <span className="ml-1 text-[10px] text-slate-400">{r.wsd || r.upnpType}</span>}</td><td className="px-2 py-1 mono">{r.ms != null ? `${r.ms} ms` : r.flag === "NO ANSWER" ? "–" : r.ping === false ? "no ping" : "…"}</td></>}<td className="px-2 py-1">{r.vendor || "–"}</td>{real && <td className="px-2 py-1 mono">{r.ports ? (r.ports.length ? r.ports.map(p => `${p.port}${p.service ? ` ${p.service}` : ""}`).join(", ") : "none") : "–"}</td>}{!real && sw && <><td className="px-2 py-1">{r.vlan || "–"}</td><td className="px-2 py-1 mono">{r.port || "–"}</td></>}<td className="px-2 py-1">{r.name || "–"}</td><td className="px-2 py-1">{r.inPlan ? "Yes" : "No"}</td>
            <td className="px-2 py-1">{r.flag === "NEW" && <span className="px-1.5 py-0.5 rounded bg-emerald-900 text-emerald-200 font-semibold">NEW</span>}{r.flag === "NO ANSWER" && <span className="px-1.5 py-0.5 rounded bg-amber-900 text-amber-200 font-semibold">NO ANSWER</span>}{r.flag === "NO ANSWER" && lastSeen(r) && <span className="ml-1 text-slate-400" data-lastseen>last seen {ago(lastSeen(r).last)}</span>}{r.flag !== "NO ANSWER" && unknown(r) && <span data-unknown className="ml-1 px-1.5 py-0.5 rounded bg-red-900 text-red-200 font-semibold" title="This MAC is not in the IP plan or Devices, and was not marked known">UNKNOWN</span>}{change(r) && <span data-change={change(r)} className="ml-1 px-1.5 py-0.5 rounded bg-sky-900 text-sky-200 font-semibold">{change(r)}</span>}{dupSet.has(r.ip) && <span className="ml-1 px-1.5 py-0.5 rounded bg-red-900 text-red-200 font-semibold">DUPLICATE IP</span>}</td>
            <td className="px-1 py-0.5 whitespace-nowrap">{r.flag !== "NO ANSWER" && acts(r)}</td></tr>)}</tbody></table></div>}
      {quiet.length > 0 && <p className="text-slate-500">NO ANSWER means the address is in the IP plan but was not seen in this scan. The device may be off, unplugged, or quiet for a while.</p>}</div>}
  </div>;
}
