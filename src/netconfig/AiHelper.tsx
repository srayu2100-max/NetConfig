// NetConfig › Setup helper: the switch setup helper (owner, 4 Dec 2026: "not look good … not useful … help the IT with
// no work experience configure network switches of all brands"). Three numbered steps on the left (your device, the job
// in plain words, the details you know) and, on the right, the steps: each step's commands in their own box with Copy
// and Send to console, and a tick to mark it done. The commands come from NetConfig's own config builder (nc.ts); the
// desktop app has no AI (no sign-in, no paid service), so devices the builder doesn't know point to the Setup guide.
import { useState } from "react";
import { S } from "../lib/live";
import * as C from "./nc";
import { DevicePick, ALL_DEVICES } from "./DevicePick";
import { ListChecks, Copy, Send, Check, Rocket, Layers, Plug, Network, ShieldCheck, Save, Zap, Stethoscope, RotateCcw, ChevronDown, ChevronRight, CircleAlert } from "lucide-react";

const P = { panel: "#252526", line: "#334155", text: "#E2E8F0", muted: "#94A3B8", inp: "#1e1e1e", card: "#1f2937", accent: "#22D3EE" };
const btn = "nc2-btn inline-flex items-center gap-1.5 h-8 px-3 rounded text-xs font-medium", inp = "nc2-in h-8 rounded px-2.5 text-xs w-full mono";

// Every task the assistant offers, by group (owner, 28 Nov 2026: "task it have only 1 item": a full list now).
const AI_TASKS: [string, string[]][] = [
  ["First setup", ["Initial setup and VLAN trunking", "Hostname, admin user, SSH only and banner", "Management VLAN and address", "Save, back up and restore the configuration", "Factory reset and password recovery"]],
  ["VLANs and ports", ["Create VLANs for staff, guest, POS, PMS, voice, IPTV and CCTV", "Access ports with spanning tree protection", "Trunk between two switches", "Link aggregation (LACP) between switches", "Voice VLAN for IP phones", "PoE settings for access points, phones and cameras", "Port security (limit MAC addresses per port)", "Stacking two or more switches"]],
  ["Routing", ["Inter-VLAN routing and default gateway", "Static routes and a default route to the firewall", "OSPF between core and firewall", "Two internet lines with failover", "VRRP / HSRP gateway redundancy"]],
  ["Network services", ["DHCP pools for staff and guest", "DHCP relay to a central server", "DNS, NTP and time zone", "IPTV multicast (IGMP snooping and querier)", "QoS for voice and IPTV", "NAT and port forwarding"]],
  ["Guests and Wi-Fi", ["Guest Wi-Fi isolated from POS and PMS (PCI)", "Guest network with a bandwidth limit per user", "Access point ports and Wi-Fi controller uplink", "Client isolation on guest ports"]],
  ["Security", ["Access lists for the management VLAN", "Firewall rules between VLANs", "Site-to-site VPN between two sites", "Remote access VPN for IT staff", "DHCP snooping and ARP inspection", "802.1X on staff ports", "Storm control and loop protection"]],
  ["Monitoring", ["Syslog and NTP to the management server", "SNMP v3 for monitoring", "Port mirroring to capture traffic", "LLDP / CDP to see the neighbours"]],
  ["Maintenance and fault finding", ["Firmware upgrade from a TFTP server", "Find why a port is down or err-disabled", "Find a device by its MAC address", "Find a network loop", "Check why a VLAN does not reach a port"]],
];
const ALL_TASKS = AI_TASKS.flatMap(([, l]) => l);
// The jobs a new IT person does most, in plain words, as big buttons. Each one is a task of the list above.
const QUICK: [string, string, any, string][] = [
  ["Set up a new switch", "Name, login, management address, VLANs, uplink", Rocket, "Initial setup and VLAN trunking"],
  ["Make VLANs", "Separate staff, guest, POS, phones, cameras", Layers, "Create VLANs for staff, guest, POS, PMS, voice, IPTV and CCTV"],
  ["Set a port for a device", "PC, printer, camera or phone on one VLAN", Plug, "Access ports with spanning tree protection"],
  ["Connect two switches", "Uplink that carries every VLAN", Network, "Trunk between two switches"],
  ["Make the login safe", "Admin user, SSH only, banner", ShieldCheck, "Hostname, admin user, SSH only and banner"],
  ["Power for APs, phones, cameras", "PoE on the ports that need it", Zap, "PoE settings for access points, phones and cameras"],
  ["Save and back up", "So nothing is lost after a restart", Save, "Save, back up and restore the configuration"],
  ["A port doesn't work", "Find why it is down and fix it", Stethoscope, "Find why a port is down or err-disabled"],
  ["Reset or lost password", "Start again from factory settings", RotateCcw, "Factory reset and password recovery"],
];
// The builder's own tasks that do the same job, in order (only for devices it writes commands for).
const OFFLINE: Record<string, string[]> = {
  "Initial setup and VLAN trunking": ["harden", "mgmt", "vlans", "trunk", "save"], "Hostname, admin user, SSH only and banner": ["harden", "save"], "Management VLAN and address": ["mgmt", "save"],
  "Save, back up and restore the configuration": ["save", "backup"], "Create VLANs for staff, guest, POS, PMS, voice, IPTV and CCTV": ["vlans", "save"], "Access ports with spanning tree protection": ["access", "save"],
  "Trunk between two switches": ["trunk", "save"], "Link aggregation (LACP) between switches": ["lag", "save"], "Voice VLAN for IP phones": ["voice", "save"], "Port security (limit MAC addresses per port)": ["portsec", "save"],
  "Inter-VLAN routing and default gateway": ["svi", "save"], "Static routes and a default route to the firewall": ["route", "save"], "DHCP pools for staff and guest": ["dhcp", "save"], "DNS, NTP and time zone": ["ntp", "save"],
  "Syslog and NTP to the management server": ["log", "ntp", "save"], "DHCP snooping and ARP inspection": ["snoop", "save"], "Firmware upgrade from a TFTP server": ["backup", "upgrade"],
};
const FIELDS: [string, string, string][] = [["hostname", "Switch name", "SW-LOBBY-1"], ["mgmtVlan", "Management VLAN", "99"], ["mgmtIp", "Management address", "10.99.0.11/24"], ["mgmtGw", "Gateway", "10.99.0.1"], ["vlans", "VLANs", "10 Staff, 20 Guest, 30 POS"], ["ports", "Ports", "1-24 PCs, 48 uplink"]];
const parseVlans = (s) => String(s || "").split(/[,;\n]+/).map(x => x.trim().match(/^(\d{1,4})\s*(?:-|:|=)?\s*(.*)$/)).filter(Boolean).map(m => ({ id: +m[1], name: m[2].trim() || `VLAN${m[1]}` })).filter(v => v.id > 0 && v.id < 4095);

// ---- the answer, laid out: headings become step cards, code fences become command boxes ----
type Block = { k: "h" | "code" | "li" | "ol" | "p"; t: string; n?: number };
function parse(md: string): Block[] {
  const out: Block[] = [], L = String(md || "").replace(/\r/g, "").split("\n"); let code: string[] | null = null;
  for (const l of L) {
    if (/^\s*```/.test(l)) { if (code) { out.push({ k: "code", t: code.join("\n") }); code = null; } else code = []; continue; }
    if (code) { code.push(l); continue; }
    let m;
    if ((m = l.match(/^\s*#{1,4}\s+(.*)$/))) out.push({ k: "h", t: m[1].replace(/\*\*/g, "") });
    else if ((m = l.match(/^\s*[-*•]\s+(.*)$/))) out.push({ k: "li", t: m[1] });
    else if ((m = l.match(/^\s*(\d+)[.)]\s+(.*)$/))) out.push({ k: "ol", t: m[2], n: +m[1] });
    else if (l.trim()) { const last = out[out.length - 1]; if (last && last.k === "p") last.t += " " + l.trim(); else out.push({ k: "p", t: l.trim() }); }
  }
  if (code) out.push({ k: "code", t: code.join("\n") });   // still arriving
  return out;
}
const inline = (s: string) => s.split(/(\*\*[^*]+\*\*|`[^`]+`)/g).map((x, i) => x.startsWith("**") && x.endsWith("**") ? <b key={i} className="text-slate-100">{x.slice(2, -2)}</b>
  : x.startsWith("`") && x.endsWith("`") && x.length > 1 ? <code key={i} className="mono px-1 rounded text-[11px]" style={{ background: "#0f172a", color: "#A5F3FC" }}>{x.slice(1, -1)}</code> : x);
const tone = (h: string) => /before|prepare|start/i.test(h) ? "#FBBF24" : /check|verify|test/i.test(h) ? "#34D399" : /wrong|undo|error|trouble|roll/i.test(h) ? "#F87171" : P.accent;

function Answer({ text, sendTo, setNote, idp }: { text: string; sendTo: (s: string) => void; setNote: (s: string) => void; idp: string }) {
  const [done, setDone] = useState<Record<number, boolean>>({});
  const blocks = parse(text), sections: { h: string; b: Block[] }[] = [];
  for (const b of blocks) { if (b.k === "h") sections.push({ h: b.t, b: [] }); else { if (!sections.length) sections.push({ h: "", b: [] }); sections[sections.length - 1].b.push(b); } }
  let step = 0;
  return <div className="space-y-2.5">{sections.map((s, i) => { const isStep = /^step\s*\d+/i.test(s.h), c = isStep ? P.accent : tone(s.h), n = isStep ? ++step : 0;
    return <section key={i} className="rounded-lg overflow-hidden" data-sec={s.h} style={{ background: P.card, border: `1px solid ${P.line}`, borderLeft: `3px solid ${c}`, opacity: done[i] ? 0.6 : 1 }}>
      {s.h && <header className="flex items-center gap-2 px-3 py-2" style={{ borderBottom: s.b.length ? `1px solid ${P.line}` : "none" }}>
        {isStep && <span className="w-6 h-6 rounded-full grid place-items-center text-[11px] font-bold shrink-0" style={{ background: done[i] ? "#16A34A" : c, color: "#0b1220" }}>{done[i] ? <Check className="w-3.5 h-3.5" /> : n}</span>}
        <h3 className="text-[13px] font-semibold flex-1" style={{ color: isStep ? P.text : c }}>{s.h.replace(/^step\s*\d+\s*[:.\-–]\s*/i, "")}</h3>
        {isStep && <label className="text-[11px] flex items-center gap-1 cursor-pointer" style={{ color: P.muted }}><input type="checkbox" className="accent-emerald-500" checked={!!done[i]} onChange={(e) => setDone(d => ({ ...d, [i]: e.target.checked }))} />Done</label>}</header>}
      <div className="px-3 py-2 space-y-2 text-[12.5px] leading-relaxed">
        {s.b.map((b, j) => b.k === "code" ? <div key={j} className="rounded-md overflow-hidden" style={{ border: `1px solid ${P.line}` }}>
            <div className="flex items-center gap-1 px-2 py-1 text-[10px]" style={{ background: "#111827", color: P.muted }}><span className="flex-1">Type these on the device</span>
              <button type="button" className="inline-flex items-center gap-1 px-2 py-0.5 rounded hover:bg-slate-700" data-copy={idp} onClick={() => { navigator.clipboard && navigator.clipboard.writeText(b.t); setNote("The commands are copied."); }}><Copy className="w-3 h-3" />Copy</button>
              <button type="button" className="inline-flex items-center gap-1 px-2 py-0.5 rounded hover:bg-slate-700" data-send={idp} onClick={() => sendTo(b.t)}><Send className="w-3 h-3" />Send to console</button></div>
            <pre className="mono text-[12px] p-2.5 overflow-x-auto" style={{ background: "#0b1220", color: "#A7F3D0" }}>{b.t}</pre></div>
          : b.k === "li" ? <p key={j} className="flex gap-2"><span style={{ color: c }}>•</span><span>{inline(b.t)}</span></p>
          : b.k === "ol" ? <p key={j} className="flex gap-2"><span className="font-semibold" style={{ color: c }}>{b.n}.</span><span>{inline(b.t)}</span></p>
          : <p key={j}>{inline(b.t)}</p>)}</div></section>; })}</div>;
}

export function AiHelper({ sendTo, setNote, preset = "", devices = [] }) {
  const [dev, setDev] = useState<any>(null), [own, setOwn] = useState(false), [ask, setAsk] = useState(0), [more, setMore] = useState(false);
  const [o, setO] = useState({ vendor: preset || "Cisco Catalyst 9300", task: "Initial setup and VLAN trunking", hostname: "", mgmtVlan: "", mgmtIp: "", mgmtGw: "", vlans: "", ports: "" });
  const [out, setOut] = useState(""), [none, setNone] = useState(false);
  // The device: the one picked from the list, or a catalogue model or family whose name was typed in full.
  const typed = String(o.vendor || "").trim().toLowerCase();
  const known: any = dev && dev.name === o.vendor ? dev : typed ? ALL_DEVICES.find(d => d.name.toLowerCase() === typed) || ALL_DEVICES.find((d: any) => d.family && [d.family, String(d.family).split(" / ")[0]].some(f => `${d.vendor} ${f}`.toLowerCase() === typed)) || null : null;
  // NetConfig's own commands for this job, laid out as steps.
  const builder = () => { const cli = known ? known.cli : null, tasks = OFFLINE[o.task];
    if (!cli || !C.VENDORS[cli] || C.APP_VENDORS.includes(cli) || !tasks) return null;
    const vl = parseVlans(o.vlans), opt = { hostname: o.hostname, mgmtVlan: o.mgmtVlan, mgmtIp: o.mgmtIp, mgmtGw: o.mgmtGw, vlans: vl.length ? vl : [{ id: 10, name: "Staff" }, { id: 20, name: "Guest" }], port: "", allowed: vl.map(v => v.id), user: "netadmin", dns: "8.8.8.8" };
    const steps = tasks.map(t => [C.TASKS[t], C.generate(cli, t, opt)]).filter(([, c]) => String(c || "").trim());
    return steps.length ? { cli, steps } : null; };
  const go = () => { const b = builder();
    if (!b) { setOut(""); setNone(true); return; }
    const { cli, steps } = b; setNone(false);
    setOut([`## Before you start`, `- Connect the console cable and log in. ${known.login || ""}`.trim(), `- These are ${C.VENDORS[cli]} commands from NetConfig's own builder. Change the example values (names, addresses, ports) to yours before you send them.`, `- Back up the configuration first (Backups, or the device's own copy command).`,
      ...steps.flatMap(([t, c], i) => [`## Step ${i + 1}: ${t}`, "```", String(c).trim(), "```"]), `## If something goes wrong`, `- If the device refuses a command, check the model and software version on its label and in the Setup guide.`].join("\n")); };
  const allCode = (out.match(/```[^\n]*\n[\s\S]*?```/g) || []);
  const head = (n, t, sub = "") => <div className="flex items-center gap-2"><span className="w-5 h-5 rounded-full grid place-items-center text-[11px] font-bold" style={{ background: P.accent, color: "#0b1220" }}>{n}</span><b className="text-[13px]">{t}</b>{sub && <span className="text-[11px]" style={{ color: P.muted }}>{sub}</span>}</div>;
  const card = { background: P.panel, border: `1px solid ${P.line}` };
  return <div className="p-4 grid gap-4 lg:grid-cols-[24rem_1fr]" id="ncfAi">
    <div className="space-y-3 text-xs min-w-0">
      <section className="rounded-lg p-3 space-y-2" style={card}>{head(1, "Your device", "switch, router or firewall")}
        <input id="ncfAiDev" aria-label="Switch, router or firewall" className={inp} value={o.vendor} onFocus={() => setAsk(n => n + 1)} onChange={(e) => setO({ ...o, vendor: e.target.value })} placeholder="Type the brand and model on its label" />
        <DevicePick value={o.vendor} openNow={ask} own={devices.filter(d => Number(d.hotel) === Number(S.adminScope ?? 0))} onPick={(d) => { setDev(d); setO(x => ({ ...x, vendor: d.name })); }} /></section>
      <section className="rounded-lg p-3 space-y-2" style={card}>{head(2, "What do you want to do?")}
        <div className="grid grid-cols-3 gap-1.5" id="ncfAiQuick">{QUICK.map(([t, d, I, task]) => { const on = o.task === task && !own;
          return <button key={t} type="button" data-task={task} aria-pressed={on} title={d} onClick={() => { setOwn(false); setO({ ...o, task }); }} className="rounded-md px-1.5 py-2 flex flex-col items-center gap-1 text-center transition-colors hover:bg-slate-700/60"
            style={{ border: `1px solid ${on ? P.accent : P.line}`, background: on ? "rgba(34,211,238,.12)" : "transparent" }}><I className="w-4 h-4" style={{ color: on ? P.accent : P.muted }} />
            <span className="font-semibold text-[11px] leading-tight">{t}</span></button>; })}</div>
        {(() => { const q = QUICK.find(x => x[3] === o.task); return q && !own ? <p className="text-[11px]" id="ncfAiJobSays" style={{ color: P.muted }}><b className="text-slate-200">{q[0]}:</b> {q[1]}.</p> : null; })()}
        <label className="block space-y-1"><span style={{ color: P.muted }}>Or choose any job</span><select id="ncfAiTask" className={inp} value={ALL_TASKS.includes(o.task) ? o.task : ""} onChange={(e) => { setOwn(false); setO({ ...o, task: e.target.value }); }}>
          {AI_TASKS.map(([g, l]) => <optgroup key={g} label={g}>{l.map(m => <option key={m} value={m}>{m}{OFFLINE[m] ? "" : " (Setup guide)"}</option>)}</optgroup>)}</select></label></section>
      <section className="rounded-lg p-3 space-y-2" style={card}>
        <button type="button" id="ncfAiDetails" aria-expanded={more} onClick={() => setMore(x => !x)} className="w-full flex items-center gap-2 text-left">{head(3, "Details you know", "optional")}<span className="ml-auto" style={{ color: P.muted }}>{more ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}</span></button>
        {!more && <p className="text-[11px]" style={{ color: P.muted }}>Leave it empty and the steps use example values for you to change.</p>}
        {more && <div className="grid grid-cols-2 gap-2">{FIELDS.map(([k, l, ph]) => <label key={k} className="block space-y-1"><span>{l}</span><input aria-label={l} data-field={k} className={inp} value={o[k]} placeholder={ph} onChange={(e) => setO({ ...o, [k]: e.target.value.slice(0, 200) })} /></label>)}</div>}</section>
      <button type="button" id="ncfAiGo" onClick={go} className="w-full h-10 rounded-md inline-flex items-center justify-center gap-2 text-sm font-semibold" style={{ background: "#4F6BF5", color: "#fff" }}><ListChecks className="w-4 h-4" />Show me the steps</button></div>
    <div className="space-y-3 min-w-0 text-slate-200 lg:sticky lg:top-0 self-start">
      <div className="flex items-center gap-2 flex-wrap"><b className="text-sm flex-1">{o.task ? `${o.task} on ${o.vendor || "your device"}` : "Your steps"}</b>
        {allCode.length > 1 && <button type="button" className={btn} id="ncfAiCopyAll" onClick={() => { navigator.clipboard && navigator.clipboard.writeText(allCode.map(c => c.replace(/^```[^\n]*\n|```$/g, "").trim()).join("\n\n")); setNote("Every command is copied."); }}><Copy className="w-4 h-4" />Copy all commands</button>}</div>
      <div id="ncfAiOut" className="rounded-lg min-h-[16rem]" style={{ background: P.inp, border: `1px solid ${P.line}`, padding: out ? 10 : 0 }}>
        {out ? <Answer text={out} sendTo={sendTo} setNote={setNote} idp="main" />
          : none ? <div className="p-4 text-xs space-y-2" id="ncfAiNone"><p className="flex gap-2 text-amber-300"><CircleAlert className="w-4 h-4 shrink-0" />NetConfig has no commands for this job on this device yet.</p><p style={{ color: P.muted }}>Choose your device from the list (Cisco, Aruba, MikroTik, FortiGate, Juniper and others have commands), or open More › Setup guide for the steps by model.</p></div>
          : <ol className="p-5 space-y-3 text-[12.5px]" style={{ color: P.muted }}>
              {[["Choose your device", "Pick it from the list so the commands fit it. It also shows which cable to use and how to log in."], ["Choose the job", "Press one of the buttons, or choose from the full list."], ["Press Show me the steps", "You get each step with its commands. Copy them, or send them to the switch over the console cable, and tick each step when it's done."]].map(([t, d], i) =>
                <li key={t} className="flex gap-3"><span className="w-6 h-6 rounded-full grid place-items-center text-[11px] font-bold shrink-0" style={{ border: `1px solid ${P.line}`, color: P.accent }}>{i + 1}</span><span><b className="block text-slate-200">{t}</b>{d}</span></li>)}</ol>}</div>
      <p className="text-[11px]" style={{ color: P.muted }}>Read each command before you send it, and back up the configuration first.</p></div>
  </div>;
}
