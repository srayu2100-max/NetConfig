import { PageHead } from "../PageHead";
import { S } from "../../lib/live";
import * as C from "../nc";
import { useState } from "react";
import { Radar, Plus, CloudDownload, CloudUpload, HardDrive, X } from "lucide-react";
import { ago, P, btn, pri, inp, COL } from "../shared";
import { btnSm } from "../theme";
import { put, newId } from "../../suite/data";
import { factsFor } from "./AiJobs";
import { desktop } from "../../lib/desktop";

export const newDevice = () => ({ kind: "device", v: { hotel: S.adminScope ?? 0, role: "Access switch", vendor: "ios" } });

// ---------- devices ----------
export function Devices({ rows, facts = [], configs, setEdit, onConnect, onBackup, isLive, openScanner }) {
  const last = (id) => configs.filter(c => c.device === id).sort((a, b) => String(b.at).localeCompare(String(a.at)))[0];
  const h = "";
  const list = rows.filter(d => h === "" || String(d.hotel) === h).sort((a, b) => `${a.hotel}${a.name}`.localeCompare(`${b.hotel}${b.name}`));
  return <div id="ncfDevices"><PageHead I={HardDrive} title="Devices" desc="Your switches, routers, firewalls and access points. Backups and change jobs work from this list." help="devices">
    <button type="button" id="ncfAddDevice" className={pri} onClick={() => setEdit(newDevice())}><Plus className="w-4 h-4" />Add device</button>
    <NetboxImport rows={rows} hotel={h === "" ? (S.adminScope ?? 0) : +h} /><NetboxSend rows={rows} facts={facts} configs={configs} /></PageHead><div className="px-6 pb-6 space-y-3">
    {!list.length ? <section id="ncfNoDevices" className="max-w-xl rounded-xl p-5" style={{ background: P.panel, border: `1px solid ${P.line}` }}><b className="text-base text-white">No devices yet</b>
      <p className="text-[13px] mt-1.5 mb-3" style={{ color: P.muted }}>Add the switches, routers, firewalls and access points you look after. Then you can connect to them and back up their settings.</p>
      <div className="flex flex-wrap gap-2"><button type="button" className={pri} onClick={() => setEdit(newDevice())}><Plus className="w-4 h-4" />Add device</button><button type="button" className={btn} onClick={openScanner}><Radar className="w-4 h-4" />Find devices on my network</button></div></section> :
    <div className="overflow-x-auto"><table className="w-full text-xs"><thead><tr><th>Name</th><th>Role</th><th>Vendor / model</th><th>Management IP</th><th>Location</th><th>Firmware</th><th>Last backup</th><th></th></tr></thead>
      <tbody>{list.map(d => { const l = last(d.id), old = !l || Date.now() - new Date(l.at).getTime() > 7 * 864e5; return <tr key={d.id} data-device={d.name}><td className="font-semibold">{d.name}</td><td>{d.role}</td><td>{C.VENDORS[d.vendor] || d.vendor}{d.model ? ` · ${d.model}` : ""}</td><td className="font-mono">{d.ip}</td><td>{d.location}</td><td>{d.firmware}</td>
        <td style={{ color: old ? "#D97706" : "#16A34A" }}>{l ? ago(l.at) : "never"}</td><td className="whitespace-nowrap"><span className="inline-flex gap-1.5"><button type="button" data-devconnect={d.name} className={btnSm} onClick={() => onConnect(d)}>{isLive(d) ? "Open" : "Connect"}</button><button type="button" data-devbackup={d.name} className={btnSm} onClick={() => onBackup(d)}>Back up</button><button type="button" className={btnSm} onClick={() => setEdit({ kind: "device", v: d })}>Edit</button></span></td></tr>; })}</tbody></table></div>}
  </div></div>;
}

// Import from NetBox or Nautobot (roadmap #47, 21 Dec 2026): the desktop app reads the devices (electron/netbox.js);
// here they are shown first, the ones already in Devices (same name or IP) are left out, and the chosen ones are added.
function NetboxImport({ rows, hotel }) {
  const D = desktop(), [open, setOpen] = useState(false), [url, setUrl] = useState(() => { try { return localStorage.getItem("netconfig.netboxUrl") || ""; } catch (e) { return ""; } }), [token, setToken] = useState(""), [site, setSite] = useState("");
  const [got, setGot] = useState<any[] | null>(null), [pick, setPick] = useState<Record<number, boolean>>({}), [msg, setMsg] = useState(""), [busy, setBusy] = useState(false);
  if (!D || !D.netbox) return null;
  const have = (r) => (rows || []).some((d) => (r.ip && d.ip === r.ip) || String(d.name).toLowerCase() === r.name.toLowerCase());
  const fetchNow = async () => { setBusy(true); setMsg(""); try { try { localStorage.setItem("netconfig.netboxUrl", url); } catch (e) {}
      const r = await D.netbox.devices({ url, token, site: site.trim() }); if (!r.ok) { setGot(null); return setMsg(r.message); }
      setGot(r.rows); setPick(Object.fromEntries(r.rows.map((x, i) => [i, !have(x)]))); setMsg(`${r.rows.length} device${r.rows.length === 1 ? "" : "s"} found; ${r.rows.filter(have).length} already in Devices.`); } finally { setBusy(false); } };
  const importNow = async () => { let n = 0; for (const [i, r] of (got || []).entries()) { if (!pick[i] || have(r)) continue;
      await put(COL.devices, newId(), { name: r.name, hotel, role: r.role, vendor: r.vendor, model: [r.manufacturer, r.model].filter(Boolean).join(" ").slice(0, 80), ip: r.ip, mac: "", location: [r.site, r.rack].filter(Boolean).join(", "), serial: r.serial,
        notes: [r.status && `Status: ${r.status}`, r.tenant && `Tenant: ${r.tenant}`, r.platform && `Platform: ${r.platform}`, ...Object.entries(r.custom || {}).map(([k, v]) => `${k}: ${v}`)].filter(Boolean).join("\n"), source: { from: "NetBox", ...r.source }, updatedAt: new Date().toISOString() }, `NetConfig device ${r.name} (from NetBox)`); n++; }
    setMsg(`${n} device${n === 1 ? "" : "s"} added.`); setGot(null); };
  if (!open) return <button type="button" id="ncfNetbox" className={btn} onClick={() => setOpen(true)} title="Add the devices kept in NetBox or Nautobot"><CloudDownload className="w-4 h-4" />Import from NetBox</button>;
  return <div className="w-full rounded-md p-3 space-y-2 text-xs" id="ncfNetboxBox" style={{ background: P.inp, border: `1px solid ${P.line}` }}>
    <div className="flex items-center gap-2"><b>Import devices from NetBox or Nautobot</b><button type="button" aria-label="Close" className="ml-auto" onClick={() => setOpen(false)}><X className="w-4 h-4" /></button></div>
    <div className="flex flex-wrap gap-2"><input aria-label="NetBox address" className={`${inp} !w-72`} placeholder="https://netbox.example.com" value={url} onChange={(e) => setUrl(e.target.value)} />
      <input aria-label="API token" type="password" className={`${inp} !w-64`} placeholder="API token (read only is enough)" value={token} onChange={(e) => setToken(e.target.value)} />
      <input aria-label="Only the site (slug)" className={`${inp} !w-40`} placeholder="site slug (optional)" value={site} onChange={(e) => setSite(e.target.value)} />
      <button type="button" id="ncfNetboxFetch" className={btn} disabled={busy || !url || !token} onClick={fetchNow}>{busy ? "Reading…" : "Read the devices"}</button></div>
    <p style={{ color: P.muted }}>The token is used for this one request and isn't saved. The vendor and role are guessed from the platform, maker and model: check them after.</p>
    {msg && <p id="ncfNetboxMsg">{msg}</p>}
    {got && got.length > 0 && <><div className="max-h-72 overflow-y-auto"><table className="w-full" id="ncfNetboxRows"><thead><tr className="text-left" style={{ color: P.muted }}><th></th><th>Name</th><th>IP</th><th>Vendor</th><th>Role</th><th>Site</th><th>Model</th></tr></thead>
      <tbody>{got.map((r, i) => <tr key={i} data-nb={r.name} style={{ opacity: have(r) ? 0.5 : 1 }}><td><input type="checkbox" aria-label={`Import ${r.name}`} disabled={have(r)} checked={!!pick[i]} onChange={(e) => setPick({ ...pick, [i]: e.target.checked })} /></td>
        <td className="font-semibold">{r.name}{have(r) && <span style={{ color: P.muted }}> (already in Devices)</span>}</td><td className="mono">{r.ip || "—"}</td><td>{C.VENDORS[r.vendor] ? r.vendor : "other"}</td><td>{r.role}</td><td>{r.site}</td><td>{[r.manufacturer, r.model].filter(Boolean).join(" ")}</td></tr>)}</tbody></table></div>
      <button type="button" id="ncfNetboxImport" className={btn} onClick={importNow}>Add {Object.entries(pick).filter(([i, v]) => v && !have(got[+i])).length} device(s)</button></>}
  </div>;
}

// Write back to NetBox or Nautobot (24 Dec 2026): what NetConfig read from the device (serial, software version, newest backup) beside
// what is kept there. Only the ticked rows are written, and only after the person has seen both values (electron/netbox.js).
const CF = "netconfig.netboxFields";
function NetboxSend({ rows, facts, configs }) {
  const D = desktop(), [open, setOpen] = useState(false), [url, setUrl] = useState(() => { try { return localStorage.getItem("netconfig.netboxUrl") || ""; } catch (e) { return ""; } }), [token, setToken] = useState(""), [cf, setCf] = useState(() => { try { return JSON.parse(localStorage.getItem(CF) || "null") || { version: "", backup: "" }; } catch (e) { return { version: "", backup: "" }; } });
  const [got, setGot] = useState<any>(null), [pick, setPick] = useState<Record<number, boolean>>({}), [msg, setMsg] = useState(""), [busy, setBusy] = useState(false);
  if (!D || !D.netbox || !D.netbox.compare) return null;
  const mine = () => (rows || []).map((d) => { const f = factsFor(facts, configs, d), last = configs.filter((c) => c.device === d.id).map((c) => String(c.at)).sort().pop(); return { name: d.name, ip: d.ip, source: d.source && d.source.id, serial: (f && f.serial) || "", version: (f && f.version) || d.firmware || "", backup: last ? last.slice(0, 10) : "" }; });
  const compare = async () => { setBusy(true); setMsg(""); setGot(null); try { try { localStorage.setItem("netconfig.netboxUrl", url); localStorage.setItem(CF, JSON.stringify(cf)); } catch (e) {}
      const r = await D.netbox.compare({ url, token, fields: cf, devices: mine() }); if (!r.ok) return setMsg(r.message); setGot(r); setPick(Object.fromEntries(r.rows.map((x, i) => [i, !x.from]))); setMsg(r.rows.length ? `${r.rows.length} difference${r.rows.length === 1 ? "" : "s"}. Empty fields are ticked; tick the others yourself.` : "Nothing to send: NetBox already has the same."); } finally { setBusy(false); } };
  const send = async () => { setBusy(true); try { const r = await D.netbox.push({ url, token, rows: got.rows.filter((_, i) => pick[i]) }); if (!r.ok) return setMsg(r.message);
      if (D.audit && r.done.length) D.audit.add({ kind: "change", session: "NetBox", host: url, proto: "", via: "netbox", text: r.done.map((x) => `${x.name} ${x.field}: "${x.from}" to "${x.to}"`).join("; ").slice(0, 3900) }).catch(() => {});
      setGot(null); setMsg(`${r.done.length} value${r.done.length === 1 ? "" : "s"} written.${r.bad.length ? ` Not written: ${r.bad.map((x) => `${x.name} ${x.field} (${x.why})`).join("; ")}` : ""}`); } finally { setBusy(false); } };
  const n = got ? got.rows.filter((_, i) => pick[i]).length : 0;
  if (!open) return <button type="button" id="ncfNbSend" className={btn} onClick={() => setOpen(true)} title="Write serial numbers, software versions and backup dates to NetBox or Nautobot"><CloudUpload className="w-4 h-4" />Send back to NetBox</button>;
  return <div className="w-full rounded-md p-3 space-y-2 text-xs" id="ncfNbSendBox" style={{ background: P.inp, border: `1px solid ${P.line}` }}>
    <div className="flex items-center gap-2"><b>Send back to NetBox or Nautobot</b><button type="button" aria-label="Close" className="ml-auto" onClick={() => setOpen(false)}><X className="w-4 h-4" /></button></div>
    <div className="flex flex-wrap gap-2"><input aria-label="NetBox address to send to" className={`${inp} !w-72`} placeholder="https://netbox.example.com" value={url} onChange={(e) => setUrl(e.target.value)} /><input aria-label="API token that may write" type="password" className={`${inp} !w-64`} placeholder="API token that may write" value={token} onChange={(e) => setToken(e.target.value)} />
      <input aria-label="Custom field for the version" className={`${inp} !w-56`} placeholder="custom field: software version" value={cf.version} onChange={(e) => setCf({ ...cf, version: e.target.value.trim() })} /><input aria-label="Custom field for the backup" className={`${inp} !w-56`} placeholder="custom field: last backup" value={cf.backup} onChange={(e) => setCf({ ...cf, backup: e.target.value.trim() })} />
      <button type="button" id="ncfNbCompare" className={btn} disabled={busy || !url || !token} title={!url || !token ? "Type the address and the API token first" : undefined} onClick={compare}>{busy && !got ? "Reading…" : "Compare"}</button></div>
    <p style={{ color: P.muted }}>The serial number always goes to NetBox's own field. The version and backup date go to custom fields, if you type their names (like sw_version). Comparing changes nothing, and the token isn't saved.</p>
    {msg && <p id="ncfNbMsg" role="status">{msg}</p>}
    {got && got.missing.length > 0 && <p className="text-amber-300">NetBox has no custom field called {got.missing.join(" or ")} on devices. Add it there first.</p>}
    {got && got.rows.length > 0 && <><div className="max-h-72 overflow-y-auto"><table className="w-full" id="ncfNbRows"><thead><tr className="text-left" style={{ color: P.muted }}><th></th><th>Device</th><th>Field</th><th>In NetBox now</th><th>From NetConfig</th></tr></thead><tbody>{got.rows.map((r, i) => <tr key={i} data-nbrow={`${r.name} ${r.field}`}><td><input type="checkbox" aria-label={`Write ${r.name} ${r.field}`} checked={!!pick[i]} onChange={(e) => setPick({ ...pick, [i]: e.target.checked })} /></td>
      <td className="font-semibold">{r.name}</td><td>{r.field}</td><td>{r.from || <span style={{ color: P.muted }}>empty</span>}</td><td className="text-emerald-400">{r.to}</td></tr>)}</tbody></table></div>
      <button type="button" id="ncfNbGo" className={btn} disabled={busy || !n} onClick={send}>Write {n} value{n === 1 ? "" : "s"} to NetBox</button></>}
    {got && got.out.length > 0 && <p style={{ color: P.muted }}>Left out: {got.out.slice(0, 12).map((x) => `${x.name} (${x.why})`).join(", ")}{got.out.length > 12 ? ` and ${got.out.length - 12} more` : ""}.</p>}
  </div>;
}
