import { useState } from "react";
import { newId, put, del, me } from "../../suite/data";
import * as C from "../nc";
import { desktopNet, Tftpd } from "./DesktopNet";
import { TerminalSquare, Copy, Upload } from "lucide-react";
import { COL, P, btn, pri, inp } from "../shared";

// ---------- TFTP/FTP: the firmware library and upgrade commands ----------
export function Tftp({ firmware, cfg, saveCfg, setNote, sendTo, svc = "tftp" }) {
  const [vendor, setVendor] = useState("ios"), [file, setFile] = useState(""), [out, setOut] = useState("// Choose a vendor and a firmware file, then Generate Upgrade Script for the copy-paste commands.");
  const add = async (f) => { if (!f) return; const model = (/^c9[0-9]{3}|cat9k/i.test(f.name) ? "Cisco Catalyst 9000" : /^c2960|c3850/i.test(f.name) ? "Cisco Catalyst" : /junos|jinstall/i.test(f.name) ? "Juniper EX/SRX" : /\.swi$/i.test(f.name) ? "Aruba CX" : /\.npk$/i.test(f.name) ? "MikroTik" : /^fgt|\.out$/i.test(f.name) ? "FortiGate" : "");
    await put(COL.firmware, newId(), { name: f.name, size: f.size, model, by: me(), at: new Date().toISOString() }, `NetConfig firmware ${f.name}`); setFile(f.name); setNote(`${f.name} is listed. Copy the file into your TFTP server's folder (${cfg.root}).`); };
  const fmt = (n) => n > 1e9 ? `${(n / 1e9).toFixed(1)} GB` : n > 1e6 ? `${Math.round(n / 1e6)} MB` : `${Math.round(n / 1e3)} KB`;
  const gen = () => setOut(C.generate(vendor, "upgrade", { tftp: cfg.tftp || "10.99.0.5", file: file || (firmware[0] || {}).name || "image.bin" }));
  // In the desktop app the TFTP server above has the real address, port and folder, so the old "Your TFTP server" card
  // and firmware list are not shown (test, 6 Dec 2026: they said "Port 69, no files" beside a server on 6969 with files),
  // and the upgrade script shows only on the TFTP tab.
  const D = desktopNet(), [tab, setTab] = useState(svc);
  return <>
    {D && <div className="mb-4"><Tftpd cfg={cfg} saveCfg={saveCfg} setNote={setNote} start={svc} sendTo={sendTo} onTab={setTab} /></div>}
    {D && tab !== "tftp" ? null : <>
    {!D && <div className="grid gap-4 md:grid-cols-3">
      <div className="rounded p-4 space-y-3 border border-slate-700" style={{ background: P.bg }} id="ncfTftpServer">
        <div className="flex items-center justify-between"><span className="font-bold text-slate-200">Your TFTP server</span><span className={`px-2 py-0.5 rounded text-[10px] ${cfg.tftp ? "bg-emerald-900 text-emerald-300" : "bg-amber-900 text-amber-300"}`}>{cfg.tftp ? "SET" : "NOT SET"}</span></div>
        <p className="text-[11px] text-slate-400">{desktopNet() ? "The address the commands below use. Starting the TFTP server on this computer (above) fills it in, or type another server's address." : "A web page can't run a TFTP server. Run one on a computer in the management VLAN (Windows: Tftpd64; Linux: tftpd-hpa) and put its address here; the commands below use it."}</p>
        <label className="block space-y-1 text-[11px]"><span className="text-slate-400">Server IP</span><input id="ncfTftpIp" className={inp} value={cfg.tftp} placeholder="10.99.0.5" onChange={(e) => saveCfg({ ...cfg, tftp: e.target.value.trim() })} /></label>
        <label className="block space-y-1 text-[11px]"><span className="text-slate-400">Root folder</span><input className={inp} value={cfg.root} onChange={(e) => saveCfg({ ...cfg, root: e.target.value })} /></label>
        <p className="text-[11px] text-slate-400">Port: <span className="mono text-slate-200">69 (UDP)</span></p></div>
      <div className="md:col-span-2 rounded p-4 space-y-3 flex flex-col border border-slate-700" style={{ background: P.bg }}>
        <div className="flex justify-between items-center"><h4 className="font-bold text-slate-200">Firmware & Config Images</h4><label className="px-3 py-1 rounded cursor-pointer text-[11px] text-white bg-blue-600 hover:bg-blue-500 flex items-center gap-1"><Upload className="w-3 h-3" />Add Firmware File<input type="file" hidden onChange={(e) => add(e.target.files[0])} /></label></div>
        <div className="flex-1 overflow-y-auto border border-slate-700 rounded p-2 mono text-[11px]"><table className="w-full" id="ncfFirmware"><thead><tr className="text-slate-400"><th>Filename</th><th>Size</th><th>Switch Model</th><th>Action</th></tr></thead>
          <tbody>{!firmware.length && <tr><td colSpan={4} className="text-slate-500">No files listed yet. Add Firmware File records a file you keep on the TFTP server (only its name and size are kept here).</td></tr>}
            {firmware.map(f => <tr key={f.id}><td className="text-blue-400">{f.name}</td><td>{fmt(f.size)}</td><td>{f.model}</td><td className="whitespace-nowrap"><button type="button" className="text-cyan-400 hover:underline" onClick={() => { setFile(f.name); setOut(C.generate(vendor, "upgrade", { tftp: cfg.tftp || "10.99.0.5", file: f.name })); }}>Use</button> · <button type="button" className="text-slate-400 hover:text-red-400" onClick={() => del(COL.firmware, f.id, `NetConfig firmware ${f.name}`)}>Remove</button></td></tr>)}</tbody></table></div></div>
    </div>}
    <div className="rounded p-4 space-y-2 border border-slate-700" style={{ background: P.bg }}><h4 className="font-bold text-slate-200">Switch Upgrade Command Generator</h4>
      <div className="flex gap-2">{D && <input aria-label="Firmware file" className="nc2-in rounded px-3 py-1 mono w-64" value={file} placeholder="Firmware file, e.g. cat9k_iosxe.17.12.04.SPA.bin" onChange={(e) => setFile(e.target.value.trim())} />}<select id="ncfUpVendor" className="nc2-in rounded px-3 py-1 mono flex-1" value={vendor} onChange={(e) => setVendor(e.target.value)}>{Object.entries(C.VENDORS).filter(([k]) => !C.APP_VENDORS.includes(k)).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        <button type="button" id="ncfUpGo" onClick={gen} className="px-4 py-1 rounded text-white font-medium bg-emerald-600 hover:bg-emerald-500">Generate Upgrade Script</button></div>
      <pre id="ncfUpOut" className="rounded p-3 mono text-[11px] text-emerald-400 h-28 overflow-y-auto border border-slate-700" style={{ background: P.bg }}>{out}</pre>
      <div className="flex justify-end gap-2"><button type="button" className={btn} onClick={() => { navigator.clipboard && navigator.clipboard.writeText(out); setNote("The upgrade script is copied."); }}><Copy className="w-3.5 h-3.5" />Copy CLI</button><button type="button" className={pri} onClick={() => sendTo(out.split("\n").filter(l => !/^[!#]/.test(l.trim())).join("\n"))}><TerminalSquare className="w-3.5 h-3.5" />Send to Console</button></div></div>
    </>}
  </>;
}
