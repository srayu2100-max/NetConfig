import { PageHead } from "../PageHead";
import { S } from "../../lib/live";
import * as C from "../nc";
import { useState } from "react";
import { Plus, CloudDownload, HardDrive, X } from "lucide-react";
import { ago, P, btn, inp, COL } from "../shared";
import { put, newId } from "../../suite/data";
import { desktop } from "../../lib/desktop";

// ---------- devices ----------
export function Devices({ rows, configs, sessions, setEdit, openTab }) {
  const last = (id) => configs.filter(c => c.device === id).sort((a, b) => String(b.at).localeCompare(String(a.at)))[0];
  const h = "";
  const list = rows.filter(d => h === "" || String(d.hotel) === h).sort((a, b) => `${a.hotel}${a.name}`.localeCompare(`${b.hotel}${b.name}`));
  return <div id="ncfDevices"><PageHead I={HardDrive} title="Devices" desc="Your switches, routers, firewalls and access points. Backups and change jobs work from this list.">
    <button type="button" id="ncfAddDevice" className={btn} onClick={() => setEdit({ kind: "device", v: { hotel: h === "" ? (S.adminScope ?? 0) : +h, role: "Access switch", vendor: "ios" } })}><Plus className="w-4 h-4" />Add device</button>
    <NetboxImport rows={rows} hotel={h === "" ? (S.adminScope ?? 0) : +h} /></PageHead><div className="px-6 pb-6 space-y-3">
    {!list.length ? <p className="text-sm" style={{ color: P.muted }}>No devices yet. Add your switches, routers, firewalls and access points.</p> :
    <div className="overflow-x-auto"><table className="w-full text-xs"><thead><tr><th>Name</th><th>Role</th><th>Vendor / model</th><th>Management IP</th><th>Location</th><th>Firmware</th><th>Last backup</th><th></th></tr></thead>
      <tbody>{list.map(d => { const l = last(d.id), old = !l || Date.now() - new Date(l.at).getTime() > 7 * 864e5; return <tr key={d.id} data-device={d.name}><td className="font-semibold">{d.name}</td><td>{d.role}</td><td>{C.VENDORS[d.vendor] || d.vendor}{d.model ? ` · ${d.model}` : ""}</td><td className="font-mono">{d.ip}</td><td>{d.location}</td><td>{d.firmware}</td>
        <td style={{ color: old ? "#D97706" : "#16A34A" }}>{l ? ago(l.at) : "never"}</td><td className="whitespace-nowrap"><button type="button" className="underline" onClick={() => setEdit({ kind: "device", v: d })}>Edit</button> · <button type="button" className="underline" onClick={() => openTab("backups", "Config backups")}>Backups</button></td></tr>; })}</tbody></table></div>}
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
