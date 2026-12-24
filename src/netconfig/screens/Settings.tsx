import { useEffect, useState } from "react";
import { desktop } from "../../lib/desktop";
import { LANGS, getLang, setLang } from "../../lib/i18n";
import { AiKeySettings } from "./AiHelper";
import { DataAndUpdates } from "./DataBox";
import { LicenseSettings } from "./License";
import { McpSettings } from "./McpSettings";
import { HighlightSettings } from "./Highlight";
import { TicketSettings } from "./Tickets";
import { TeamSettings } from "./Team";
import { P, btn, inp } from "../shared";
import { btnSm } from "../theme";
import { commandCount, forgetCommands } from "../suggest";
import { Bug } from "lucide-react";

// Autocomplete in the terminal (../suggest.ts).
function SuggestSettings({ cfg, saveCfg }: any) { const [n, setN] = useState(commandCount()), on = cfg.suggest !== false;
  return <div className="space-y-1.5" id="ncfSetSuggest">
    <label className="flex items-center gap-2"><input type="checkbox" aria-label="Suggest commands" checked={on} onChange={(e) => saveCfg({ ...cfg, suggest: e.target.checked })} /><span>Suggest commands in grey while you type (Right arrow takes one)</span></label>
    <label className={`flex items-center gap-2 pl-5 ${on ? "" : "opacity-50"}`}><input type="checkbox" aria-label="Suggest with AI" disabled={!on} checked={on && !!cfg.suggestAi} onChange={(e) => saveCfg({ ...cfg, suggestAi: e.target.checked })} /><span>Also ask the AI when you haven't used a command before</span></label>
    <p className="text-slate-500 pl-5">With AI on, the last lines on the screen go to the AI chosen in AI Config each time you pause, with the passwords and keys NetConfig recognises taken out. This uses your API key's credit.</p>
    <div className="pl-5 flex items-center gap-2 text-slate-400"><span data-cmdcount>{n} command{n === 1 ? "" : "s"} kept on this computer.</span>{n > 0 && <button type="button" data-cmdforget className={btnSm} onClick={() => { forgetCommands(); setN(0); }}>Forget them</button>}</div></div>; }
// Only approved algorithms (electron/fips.js).
function FipsSettings() { const F = desktop() && desktop().fips, [on, setOn] = useState<boolean | null>(null); useEffect(() => { if (F) F.get().then((v) => setOn(v === true)); }, []);
  if (!F) return null;
  return <div className="space-y-1.5 pt-2 border-t border-slate-700" id="ncfSetFips"><h4 className="font-bold text-slate-300">FIPS mode</h4>
    <label className="flex items-center gap-2"><input type="checkbox" aria-label="FIPS mode" disabled={on === null} checked={!!on} onChange={async (e) => { const v = await F.set(e.target.checked); setOn(!!v); window.dispatchEvent(new CustomEvent("nc-fips", { detail: !!v })); }} /><span>Use only algorithms approved by NIST</span></label>
    <p className="text-slate-500">New connections use approved SSH methods and keys only. Telnet, FTP without TLS, VNC, Mosh, Remote Desktop inside the app, SNMP v1 and v2c, and post-quantum SSH are refused. Older devices may stop connecting.</p>
    <p className="text-amber-300">This doesn't make NetConfig FIPS 140 validated: its encryption library has no certificate. If your rules ask for a validated module, this setting isn't enough.</p></div>; }
// Links in other apps that open here (electron/links.js).
function LinkSettings() { const K = desktop() && desktop().links, [on, setOn] = useState<string[] | null>(null); useEffect(() => { if (K) K.get().then((v) => setOn(Array.isArray(v) ? v : []));  }, []);
  if (!K) return null;
  return <div className="space-y-1.5 pt-2 border-t border-slate-700" id="ncfSetLinks"><h4 className="font-bold text-slate-300">Links from other apps</h4>
    <div className="flex flex-wrap gap-x-5 gap-y-1">{["ssh", "telnet", "sftp"].map((k) => <label key={k} className="flex items-center gap-2"><input type="checkbox" aria-label={`Open ${k} links in NetConfig`} disabled={!on} checked={!!on && on.includes(k)} onChange={async (e) => setOn(await K.set(k, e.target.checked))} /><span className="mono">{k}://</span></label>)}</div>
    <p className="text-slate-500">Links of these kinds on web pages, in a wiki or in a ticket open in NetConfig. It always shows the address and asks before it connects.</p></div>; }
export function SettingsBox({ cfg, saveCfg, onImport, onExport, team }: { cfg: any; saveCfg: (c: any) => void; onImport: () => void; onExport: () => Promise<string>; team?: any }) {
  const [lang, setL] = useState(getLang());
  return <div className="space-y-3" id="ncfSettings">
    {/* The screen language (owner, 6 Dec 2026). Its heading stays in English, so it can be found in any language. */}
    <label className="block space-y-1" data-notx><span className="text-slate-400">Select System Language</span><select id="ncfLang" className={inp} value={lang} onChange={(e) => { setL(e.target.value); setLang(e.target.value); }}>{LANGS.map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></label>
    <label className="block space-y-1"><span className="text-slate-400">Terminal font size</span><input type="number" min={9} max={24} className={inp} value={cfg.fontSize} onChange={(e) => saveCfg({ ...cfg, fontSize: Math.max(9, Math.min(24, +e.target.value || 13)) })} /></label>
    <label className="block space-y-1"><span className="text-slate-400">Default console baud rate</span><select className={inp} value={cfg.baud} onChange={(e) => saveCfg({ ...cfg, baud: +e.target.value })}>{[9600, 19200, 38400, 57600, 115200].map(b => <option key={b} value={b}>{b}{b === 9600 ? " (Cisco, Aruba, Juniper)" : b === 115200 ? " (MikroTik, many FortiGates)" : ""}</option>)}</select></label>
    <label className="flex items-center gap-2"><input type="checkbox" id="ncfSetTimes" checked={cfg.logTimes !== false} onChange={(e) => saveCfg({ ...cfg, logTimes: e.target.checked })} /><span>Put the time on each line of a saved log</span></label>
    <label className="flex items-center gap-2"><input type="checkbox" id="ncfSetAuto" checked={!!cfg.autoLog} onChange={(e) => saveCfg({ ...cfg, autoLog: e.target.checked })} /><span>Save the log by itself when a session disconnects or its tab closes</span></label>
    <label className="block space-y-1"><span className="text-slate-400">Line by line paste: wait between lines (ms)</span><input type="number" min={20} max={5000} className={inp} value={cfg.pasteDelay || 200} onChange={(e) => saveCfg({ ...cfg, pasteDelay: Math.max(20, Math.min(5000, +e.target.value || 200)) })} /></label>
    <SuggestSettings cfg={cfg} saveCfg={saveCfg} />
    <p className="text-slate-500">Kept on this computer. New terminal tabs use them.</p>
    <HighlightSettings cfg={cfg} saveCfg={saveCfg} />
    <LicenseSettings />
    <AiKeySettings />
    <McpSettings />
    <TicketSettings />
    <FipsSettings />
    <LinkSettings />
    {team && <TeamSettings team={team} />}
    <DataAndUpdates onImport={onImport} onExport={onExport} /></div>;
}
export function Help({ onProblems }: { onProblems: () => void }) {
  return <div className="space-y-3 leading-relaxed" id="ncfHelp">
    <div className="rounded p-4 border border-slate-700" style={{ background: P.bg }}><h4 className="font-bold text-blue-400 mb-1">What NetConfig does</h4>
      <ul className="list-disc list-inside space-y-1 text-slate-400"><li><b className="text-slate-200">Sessions</b>: console cable (USB serial), SSH (also through a jump host) and Telnet connect inside the app. SFTP and FTP open a file browser, VNC and Remote Desktop show the screen in their tab. Passwords come from the vault.</li>
        <li><b className="text-slate-200">Coloured output</b>: errors, warnings, IP and MAC addresses, interfaces and VLANs are coloured in every terminal. Add your own words or regular expressions in Settings › Highlight rules, or press Highlight in a session to mark a word.</li>
        <li><b className="text-slate-200">Enterprise sign-in</b>: SSH certificates, FIDO2 security keys, PIV/CAC smart cards (PKCS#11) and Kerberos, through this computer's OpenSSH.</li>
        <li><b className="text-slate-200">The box at the top</b> (Ctrl K): admin@10.0.0.1, telnet 10.0.0.1 23, com3:9600, ping 10.0.0.1, trace 10.0.0.1, ports 10.0.0.1, subnet 10.0.0.0/22, or the name of a tool or session.</li>
        <li><b className="text-slate-200">Broadcast and Snippets</b> (beside the tabs): the same commands to several devices, and saved commands with {"{values}"} to fill in.</li>
        <li><b className="text-slate-200">Workspaces</b> (the sessions list): a named, coloured group of devices. Open all connects the whole group, + adds a device to it, and Save tabs as workspace, beside the tabs, keeps what is open now.</li>
        <li><b className="text-slate-200">Run on many</b> (Tools): one set of commands sent to each device in turn, with a dry run and checks before and after. The Audit log beside it shows what was sent.</li>
        <li><b className="text-slate-200">Devices, IP plan and Backups</b>: VLANs and subnets with the next free address, and config versions with what changed and the security rules.</li>
        <li><b className="text-slate-200">AI change jobs</b> (Tools, under Manage devices): the AI writes a change from the device's facts and saved config; you run the dry run, approve it, and it is sent with checks after and a rollback ready. <b className="text-slate-200">Agent</b> in a session's Ask AI runs one approved command at a time. Settings › Local MCP server lets AI agents on this computer read your devices and propose changes.</li>
        <li><b className="text-slate-200">AI Config</b>: commands for Cisco, Aruba, Juniper, Huawei, MikroTik, FortiGate and more, step by step. Choose a job, or follow the Setup guide for your model from the first cable to the last check.</li>
        <li><b className="text-slate-200">Tools</b>: ping, traceroute, port check, IP scanner, subnet and VLSM, MAC lookup, tunnels, the Wi-Fi analyzer and speed tests. They run from this computer.</li>
        <li><b className="text-slate-200">Servers</b>: TFTP, Syslog, DHCP, DNS and SNTP on this computer, for firmware upgrades and config backups.</li>
        <li><b className="text-slate-200">Import sessions</b> (Settings › Your data): from PuTTY, MobaXterm, SecureCRT or a CSV file, without passwords.</li></ul></div>
    <div className="rounded p-4 border border-slate-700" style={{ background: P.bg }}><h4 className="font-bold text-amber-400 mb-1">Your data</h4>
      <p className="text-slate-400">Everything is kept in one file on this computer. There is no account and no cloud. A team can share its sessions, snippets, scripts, devices and IP plan through a folder of its own, encrypted (Settings › Team folder). Settings › Your data backs it all up into one file and restores it; NetConfig also keeps a copy by itself each day.</p></div>
    <div className="rounded p-4 border border-slate-700" style={{ background: P.bg }}><h4 className="font-bold text-amber-400 mb-1">Something doesn't work?</h4>
      <p className="text-slate-400 mb-2">The Problem log says what went wrong, what to try, and saves a report to send to whoever fixes NetConfig.</p>
      <button type="button" className={btn} id="ncfHelpProblems" onClick={onProblems}><Bug className="w-4 h-4" />Open the Problem log</button></div>
    <p className="text-slate-500">Layout after the classic remote-session managers; NetConfig isn't related to any of them.</p></div>;
}
