import { S } from "../../lib/live";
import * as C from "../nc";
import { Plus } from "lucide-react";
import { ago, P, btn } from "../shared";

// ---------- devices ----------
export function Devices({ rows, configs, sessions, setEdit, openTab }) {
  const last = (id) => configs.filter(c => c.device === id).sort((a, b) => String(b.at).localeCompare(String(a.at)))[0];
  const h = "";
  const list = rows.filter(d => h === "" || String(d.hotel) === h).sort((a, b) => `${a.hotel}${a.name}`.localeCompare(`${b.hotel}${b.name}`));
  return <div className="p-4 space-y-3" id="ncfDevices"><div className="flex flex-wrap items-center gap-2"><h2 className="font-bold">Devices</h2>
    <button type="button" id="ncfAddDevice" className={btn} onClick={() => setEdit({ kind: "device", v: { hotel: h === "" ? (S.adminScope ?? 0) : +h, role: "Access switch", vendor: "ios" } })}><Plus className="w-4 h-4" />Add device</button></div>
    {!list.length ? <p className="text-sm" style={{ color: P.muted }}>No devices yet. Add your switches, routers, firewalls and access points.</p> :
    <div className="overflow-x-auto"><table className="w-full text-xs"><thead><tr><th>Name</th><th>Role</th><th>Vendor / model</th><th>Management IP</th><th>Location</th><th>Firmware</th><th>Last backup</th><th></th></tr></thead>
      <tbody>{list.map(d => { const l = last(d.id), old = !l || Date.now() - new Date(l.at).getTime() > 7 * 864e5; return <tr key={d.id} data-device={d.name}><td className="font-semibold">{d.name}</td><td>{d.role}</td><td>{C.VENDORS[d.vendor] || d.vendor}{d.model ? ` · ${d.model}` : ""}</td><td className="font-mono">{d.ip}</td><td>{d.location}</td><td>{d.firmware}</td>
        <td style={{ color: old ? "#D97706" : "#16A34A" }}>{l ? ago(l.at) : "never"}</td><td className="whitespace-nowrap"><button type="button" className="underline" onClick={() => setEdit({ kind: "device", v: d })}>Edit</button> · <button type="button" className="underline" onClick={() => openTab("backups", "Config backups")}>Backups</button></td></tr>; })}</tbody></table></div>}
  </div>;
}
