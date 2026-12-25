import { useState } from "react";
import { newId, put, del } from "../../suite/data";
import * as C from "../nc";
import { TerminalSquare, Usb, Globe, Trash2, Plus } from "lucide-react";
import { COL, ROLES, P, PORT, btn, pri, inp } from "../shared";
import { WsPick, colorAt, type Workspace } from "./Workspaces";
import { parse6 } from "../ipplan";

// The saved session that reaches a device: the same address, by SSH or Telnet.
export const deviceSession = (sessions, d) => d && d.ip ? sessions.find(s => s.host === d.ip && (s.proto === "ssh" || s.proto === "telnet")) || null : null;

// ---------- add / edit dialog ----------
export function Editor({ edit, setEdit, vault, sessions, setNote, workspaces = [], setWorkspaces = null, onConnect = null }: any) {
  const [v, setV] = useState({ ...edit.v }), [err, setErr] = useState(""), k = edit.kind, isNew = !edit.v.id;
  // How NetConfig reaches a device, and its workspaces: both belong to a saved session, which is made with the device when
  // something is chosen here (owner, 24 Dec 2026: "add device, need to allow to choose workspace also").
  const mine = k === "device" && edit.v.id && edit.v.ip ? deviceSession(sessions, edit.v) : null;
  const [con, setCon] = useState({ proto: "ssh", user: "", cred: "" }), [ws, setWs] = useState<string[]>(() => mine ? workspaces.filter(w => w.ids.includes(mine.id)).map(w => w.id) : []), [fresh, setFresh] = useState<Workspace[]>([]), [wsName, setWsName] = useState<string | null>(null);
  const addWs = (): string[] => { const name = String(wsName || "").trim(); setWsName(null); if (!name) return ws; const have = [...workspaces, ...fresh].find(w => w.name.toLowerCase() === name.toLowerCase());
    const w = have || { id: newId(), name, color: colorAt(workspaces.length + fresh.length), ids: [], pages: [] }; if (!have) { fresh.push(w); setFresh([...fresh]); } const ids = [...new Set([...ws, w.id])]; setWs(ids); return ids; };
  const F = (key, label, ph = "", type = "text") => <label className="block space-y-1"><span>{label}</span><input aria-label={label} type={type} className={inp} value={v[key] ?? ""} placeholder={ph} onChange={(e) => { setErr(""); setV({ ...v, [key]: e.target.value }); }} /></label>;
  const col = { session: COL.sessions, device: COL.devices, vlan: COL.vlans, prefix: COL.prefixes, ip: COL.ips }[k];
  const save = async (connect = false) => { setErr("");
    if (k === "session") { if (!String(v.name || "").trim()) return setErr("Give the session a name."); if (v.proto !== "serial" && !String(v.host || "").trim()) return setErr("Type the host or IP address."); }
    if (k === "device" && !String(v.name || "").trim()) return setErr("Give the device a name.");
    if (k === "device" && v.ip && !C.subnet(`${v.ip}/32`)) return setErr("The management IP isn't a valid address.");
    const wsIds = k === "device" ? addWs() : [];
    if (k === "device" && !v.ip && (connect || wsIds.length)) return setErr(connect ? "Type the management IP first. NetConfig connects to it." : "Type the management IP first. A workspace opens the connection to each of its devices.");
    if (k === "vlan") { const n = Number(v.vid); if (!(n >= 1 && n <= 4094)) return setErr("A VLAN ID is 1 to 4094."); v.vid = n; }
    if (k === "prefix") { const s = C.subnet(v.cidr); if (!s) return setErr("Type the subnet as 10.10.0.0/24."); v.cidr = s.cidr; if (v.vlan) v.vlan = Number(v.vlan); if (!v.gateway) v.gateway = s.first;
      // The DHCP range (report Should 34): both ends inside the subnet, or neither.
      const ds = String(v.dhcpStart || "").trim(), de = String(v.dhcpEnd || "").trim(); v.dhcpStart = ds; v.dhcpEnd = de;
      if ((ds || de) && (!C.contains(s.cidr, ds) || !C.contains(s.cidr, de))) return setErr(`The DHCP range must be two addresses inside ${s.cidr}, like ${s.first} to ${s.last}.`);
      if (ds && de && (C.subnet(`${ds}/32`).netInt > C.subnet(`${de}/32`).netInt)) return setErr("The DHCP range starts after it ends.");
      if (v.ipv6 && !parse6(v.ipv6)) return setErr("The IPv6 prefix isn't valid. Type it like 2001:db8:1200:10::/64."); }
    if (k === "ip" && !C.subnet(`${v.ip}/32`)) return setErr("Type a valid IP address.");
    const { id, ...data } = v, key = id || newId(); await put(col, key, { ...data, name: String(data.name || "").trim(), updatedAt: new Date().toISOString() }, `NetConfig ${k} ${data.name || data.cidr || data.ip || data.vid}`); 
    if (k !== "device") { setNote("Saved."); return setEdit(null); }
    let s = mine || (v.ip ? deviceSession(sessions, v) : null); const name = String(v.name).trim();
    if (!s && v.ip && (connect || wsIds.length || con.user.trim() || con.cred || con.proto !== "ssh")) { const rec = { name: name.slice(0, 60), proto: con.proto, host: v.ip, port: PORT[con.proto], user: con.user.trim(), cred: con.cred, hotel: Number(v.hotel) || 0, updatedAt: new Date().toISOString() };
      s = { id: newId(), ...rec }; await put(COL.sessions, s.id, rec, `NetConfig session ${rec.name}`); }
    if (s && setWorkspaces) setWorkspaces(fresh.filter(w => wsIds.includes(w.id)), s.id, wsIds);
    setNote("Saved."); setEdit(null); if (connect && onConnect) onConnect({ ...data, id: key, name }, s); };
  const remove = async () => { await del(col, v.id, `NetConfig ${k} ${v.name || v.cidr || v.ip || v.vid}`); setEdit(null); };
  return <div className="absolute inset-0 z-20 grid place-items-center p-4 bg-slate-900/50" role="dialog" aria-modal="true" aria-label={`${isNew ? "Add" : "Edit"} ${k}`} id="ncfEdit">
    <form className="w-full max-w-md max-h-[90vh] overflow-y-auto rounded-2xl p-5 space-y-3 text-xs" style={{ background: P.panel, color: P.text }} onSubmit={(e) => { e.preventDefault(); save(); }}>
      <h2 className="font-bold text-base">{isNew ? "Add" : "Edit"} {k === "ip" ? "IP address" : k === "prefix" ? "subnet" : k === "vlan" ? "VLAN" : k}</h2>
      {k === "session" && <>
        <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Connection">{[["serial", "Console cable", Usb], ["ssh", "SSH", TerminalSquare], ["telnet", "Telnet", Globe]].map(([p, l, I]) => <label key={(p as any)} className={`${btn} cursor-pointer`} style={{ borderColor: v.proto === p ? "#4F6BF5" : P.line }}><input type="radio" className="sr-only" name="ncfProto" checked={v.proto === p} onChange={() => setV({ ...v, proto: p })} /><I className="w-4 h-4" />{(l as any)}</label>)}</div>
        {F("name", "Session name", "Core switch console")}{F("folder", "Folder", "Core, Floor 3, Firewalls…")}
        {v.proto === "serial" ? <label className="block space-y-1"><span>Baud rate</span><select className={inp} value={v.baud || 9600} onChange={(e) => setV({ ...v, baud: +e.target.value })}>{[9600, 19200, 38400, 57600, 115200].map(b => <option key={b} value={b}>{b}{b === 9600 ? " (Cisco, Aruba, Juniper consoles)" : b === 115200 ? " (MikroTik, Fortinet many models)" : ""}</option>)}</select></label>
          : <>{F("host", "Host or IP", "10.99.0.11")}{F("port", "Port", v.proto === "telnet" ? "23" : "22")}{F("user", "User", "netadmin")}</>}
        <label className="block space-y-1"><span>Password from the vault</span><select aria-label="Password from the vault" className={inp} value={v.cred || ""} onChange={(e) => setV({ ...v, cred: e.target.value })}><option value="">None</option>{Object.entries((vault && vault.items) || {}).map(([id, c]: any) => <option key={id} value={id}>{c.label}{c.user ? ` (${c.user})` : ""}</option>)}</select></label>
        {v.proto === "ssh" && <label className="block space-y-1"><span>One-time code key from the vault</span><select aria-label="One-time code key from the vault" className={inp} value={v.otpCred || ""} onChange={(e) => setV({ ...v, otpCred: e.target.value })}><option value="">None: ask me for the code</option>{Object.entries((vault && vault.items) || {}).map(([id, c]: any) => <option key={id} value={id}>{c.label}</option>)}</select></label>}
        {!vault && <p style={{ color: P.muted }}>Set up the Vault to keep device passwords encrypted.</p>}</>}
      {k === "device" && <><div className="grid grid-cols-2 gap-3">{F("name", "Name", "Core-SW-01")}{F("ip", "Management IP", "10.99.0.11")}</div>
        <label className="block space-y-1"><span>Vendor</span><select className={inp} value={v.vendor} onChange={(e) => setV({ ...v, vendor: e.target.value })}>{Object.entries(C.VENDORS).map(([a, b]) => <option key={a} value={a}>{b}</option>)}<option value="other">Other</option></select></label>
        {!mine && <fieldset className="border-0 p-0 m-0 space-y-3" id="ncfDevCon"><div className="grid grid-cols-2 gap-3">
          <label className="block space-y-1"><span>Connect with</span><select aria-label="Connect with" className={inp} value={con.proto} onChange={(e) => setCon({ ...con, proto: e.target.value })}><option value="ssh">SSH</option><option value="telnet">Telnet</option></select></label>
          <label className="block space-y-1"><span>Username</span><input aria-label="Username" className={inp} value={con.user} placeholder="admin" autoComplete="off" onChange={(e) => setCon({ ...con, user: e.target.value })} /></label></div>
          {vault && Object.keys(vault.items || {}).length > 0 && <label className="block space-y-1"><span>Password from the vault</span><select aria-label="Password from the vault" className={inp} value={con.cred} onChange={(e) => setCon({ ...con, cred: e.target.value })}><option value="">Ask when connecting</option>{Object.entries(vault.items).map(([id, c]: any) => <option key={id} value={id}>{c.label}{c.user ? ` (${c.user})` : ""}</option>)}</select></label>}</fieldset>}
        {setWorkspaces && <WsPick list={[...workspaces, ...fresh]} ws={ws} setWs={setWs}>{wsName === null ? <button type="button" id="ncfDevNewWs" className="h-8 px-3 rounded-lg inline-flex items-center gap-1.5" style={{ border: `1px dashed ${P.line}`, color: P.muted }} onClick={() => setWsName("")}><Plus className="w-3.5 h-3.5" />New workspace</button>
          : <input autoFocus aria-label="New workspace name" className={`${inp} !w-44`} value={wsName} placeholder="Site B" onChange={(e) => setWsName(e.target.value)} onBlur={() => addWs()} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addWs(); } }} />}</WsPick>}
        <details id="ncfDevMore" open={!isNew} className="rounded-lg px-3 py-2" style={{ border: `1px solid ${P.line}` }}><summary className="cursor-pointer font-medium" style={{ color: P.muted }}>More details (optional)</summary><div className="space-y-3 pt-3"><label className="block space-y-1"><span>Role</span><select className={inp} value={v.role} onChange={(e) => setV({ ...v, role: e.target.value })}>{ROLES.map(r => <option key={r}>{r}</option>)}</select></label>
        {F("model", "Model", "C9300-24P")}{F("location", "Location", "Server room, rack 1")}{F("serial", "Serial number")}{F("firmware", "Firmware version", "17.09.04a")}</div></details></>}
      {k === "vlan" && <>{F("vid", "VLAN ID", "10", "number")}{F("name", "Name", "Staff")}</>}
      {k === "prefix" && <>{F("cidr", "Subnet", "10.10.0.0/24")}{F("vlan", "VLAN", "10", "number")}{F("name", "Name", "Staff")}{F("gateway", "Gateway", "first address if empty")}
        <div className="grid grid-cols-2 gap-2">{F("dhcpStart", "DHCP range from", "10.10.0.100")}{F("dhcpEnd", "DHCP range to", "10.10.0.199")}</div>
        {F("vrf", "VRF", "empty: the global table")}{F("ipv6", "IPv6 prefix", "2001:db8:1200:10::/64")}{F("note", "Notes", "Who it's for, when it was asked for")}</>}
      {k === "ip" && <>{F("ip", "IP address", "10.10.0.20")}{F("name", "Name", "Front desk printer")}{F("mac", "MAC address", "00:1A:2B:3C:4D:5E")}{F("note", "Notes", "Requested by, ticket, until when")}</>}
      {err && <p role="alert" className="font-semibold" style={{ color: "#DC2626" }}>{err}</p>}
      <div className="flex justify-between gap-2">{!isNew ? <button type="button" className={btn} onClick={remove}><Trash2 className="w-4 h-4" />Remove</button> : <span />}
        <span className="flex gap-2"><button type="button" className={btn} onClick={() => setEdit(null)}>Cancel</button>{k === "device" && onConnect ? <><button type="submit" id="ncfSave" className={btn}>Save</button><button type="button" id="ncfSaveConnect" className={pri} onClick={() => save(true)}>Save and connect</button></> : <button type="submit" id="ncfSave" className={pri}>Save</button>}</span></div>
    </form></div>;
}
