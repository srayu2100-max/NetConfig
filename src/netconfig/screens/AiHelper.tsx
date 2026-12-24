// NetConfig › AI Config: the switch setup assistant (owner, 4 Dec 2026: "not look good … not useful … help the IT with
// no work experience configure network switches of all brands"; 20 Dec 2026: "my AI NetConfig configuration assistant
// is missing", so the AI is back). Three numbered steps on the left (your device, the job in plain words, the details
// you know) and, on the right, the answer laid out as steps: each step's commands in their own box with Copy and Send
// to console, a tick to mark it done, how to check it worked and how to undo it. Under the answer, paste an error or
// ask a question and the AI answers with the earlier answer in mind. The AI is Claude, Google Gemini or ChatGPT with
// the person's own API key, or a free local model in Ollama (Settings › AI, lib/ai.ts); with none, the commands
// NetConfig's own builder knows are shown instead.
import { useEffect, useState } from "react";
import { S } from "../../lib/live";
import { AI, aiReady, aiWhyNot, aiAvailable, aiName, aiLocal, askAi, stopAi, setAiKey, setAiProvider, listOllamaModels, providerName, type AiProvider } from "../../lib/ai";
import * as C from "../nc";
import { DevicePick, factsOf, ALL_DEVICES } from "./DevicePick";
import { BookOpen, Sparkles, Copy, Send, Check, Rocket, Layers, Plug, Network, ShieldCheck, Save, Zap, Stethoscope, RotateCcw, ChevronDown, ChevronRight, MessageSquare, CircleAlert, Square, Settings, KeyRound } from "lucide-react";
import { P as T, btn, inpWide as inp } from "../theme";

const P = { ...T, accent: "#22D3EE" };

// Every task the assistant offers, by group (owner, 28 Nov 2026: "task it have only 1 item": a full list now).
const AI_TASKS: [string, string[]][] = [
  ["First setup", ["Initial setup and VLAN trunking", "Hostname, admin user, SSH only and banner", "Management VLAN and address", "Save, back up and restore the configuration", "Factory reset and password recovery"]],
  ["VLANs and ports", ["Create VLANs for staff, guest, POS, PMS, voice, IPTV and CCTV", "Access ports with spanning tree protection", "Trunk between two switches", "Spanning tree: make this switch the root", "Link aggregation (LACP) between switches", "Voice VLAN for IP phones", "PoE settings for access points, phones and cameras", "Port security (limit MAC addresses per port)", "Stacking two or more switches"]],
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
  "Trunk between two switches": ["trunk", "save"], "Spanning tree: make this switch the root": ["stp", "save"], "Link aggregation (LACP) between switches": ["lag", "save"], "Voice VLAN for IP phones": ["voice", "save"], "Port security (limit MAC addresses per port)": ["portsec", "save"],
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

export function AiHelper({ sendTo, setNote, devices = [], openSettings = () => {}, pick = null, onDevice = () => {}, onGuide = () => {} }: { sendTo: (s: string) => void; setNote: (s: string) => void; devices?: any[]; openSettings?: () => void; pick?: { name: string; n: number } | null; onDevice?: (d: any) => void; onGuide?: () => void }) {
  const [dev, setDev] = useState<any>(null), [own, setOwn] = useState(false), [ask, setAsk] = useState(0), [more, setMore] = useState(false);
  const [o, setO] = useState({ vendor: "Cisco Catalyst 9300", task: "Initial setup and VLAN trunking", extra: "", new: true, hostname: "", mgmtVlan: "", mgmtIp: "", mgmtGw: "", vlans: "", ports: "" });
  const [out, setOut] = useState(""), [none, setNone] = useState(false), [busy, setBusy] = useState(false), [offline, setOffline] = useState(false), [follow, setFollow] = useState(""), [chat, setChat] = useState<{ q: string; a: string }[]>([]);
  const ai = aiReady(), who = aiName(), Who = who.charAt(0).toUpperCase() + who.slice(1);
  // The device Claude is told about: the one picked from the list, or a catalogue model or family whose name was typed
  // in full (5 Dec 2026, "not accurate": a typed name such as "Cisco Catalyst 9300" sent Claude no facts at all).
  const find = (name: string): any => { const typed = String(name || "").trim().toLowerCase(); return typed ? ALL_DEVICES.find(d => d.name.toLowerCase() === typed) || ALL_DEVICES.find((d: any) => d.family && [d.family, String(d.family).split(" / ")[0]].some(f => `${d.vendor} ${f}`.toLowerCase() === typed)) || null : null; };
  const known: any = dev && dev.name === o.vendor ? dev : find(o.vendor);
  // The same device in the Setup guide: told there when it is chosen or typed here, and taken from there (pick).
  const tell = (d: any) => { if (d && d.family) onDevice(d); };
  useEffect(() => { if (pick && pick.n) { setDev(null); setO(x => ({ ...x, vendor: pick.name })); } }, [pick && pick.n]);
  const facts = known ? factsOf(known) : "";
  const given = FIELDS.filter(([k]) => String(o[k] || "").trim()).map(([k, l]) => `${l}: ${String(o[k]).trim()}`).join("; ");
  const fail = (e) => (e && e.message) || `${Who} couldn't answer.`;
  // NetConfig's own commands for this job: shown without AI, and given to Claude as a reference with it.
  const builder = () => { const cli = known ? known.cli : null, tasks = OFFLINE[o.task];
    if (!cli || !C.VENDORS[cli] || C.APP_VENDORS.includes(cli) || !tasks) return null;
    const vl = parseVlans(o.vlans), opt = { hostname: o.hostname, mgmtVlan: o.mgmtVlan, mgmtIp: o.mgmtIp, mgmtGw: o.mgmtGw, vlans: vl.length ? vl : [{ id: 10, name: "Staff" }, { id: 20, name: "Guest" }], port: "", allowed: vl.map(v => v.id), user: "netadmin", dns: "8.8.8.8" };
    const steps = tasks.map(t => [C.TASKS[t], C.generate(cli, t, opt)]).filter(([, c]) => String(c || "").trim());
    return steps.length ? { cli, steps } : null; };
  const local = () => { const b = builder();
    if (!b) return "";
    const { cli, steps } = b;
    return [`## Before you start`, `- Connect the console cable and log in. ${known.login || ""}`.trim(), `- These are ${C.VENDORS[cli]} commands from NetConfig's own builder. Change the example values (names, addresses, ports) to yours before you send them.`, `- Back up the configuration first (Backups, or the device's own copy command).`,
      ...steps.flatMap(([t, c], i) => [`## Step ${i + 1}: ${t}`, "```", String(c).trim(), "```"]), `## If something goes wrong`, `- If the device refuses a command, check the model and software version on its label and in the Setup guide.`].join("\n"); };
  const go = async () => {
    setChat([]);
    if (!aiReady()) { const l = local(); setOffline(true); setOut(l); setNone(!l); return; }
    setOffline(false); setNone(false); setBusy(true); setOut("");
    const b = builder(), ref = b ? `\nNetConfig's own command builder gives these ${C.VENDORS[b.cli]} commands for this job (example values where no detail was given). Use the same command syntax, keep every part of them the job needs, and correct anything that is wrong for this exact model:\n${b.steps.map(([t, c]) => `[${t}]\n${String(c).trim()}`).join("\n\n")}\n` : "";
    try { const r = await askAi(`Help an IT person ${o.new ? "with no experience of network switches" : "who knows the basics"}. Device: ${o.vendor}. ${facts ? `${facts}. ` : ""}Task: ${o.task}. ${given ? `Details: ${given}. ` : ""}${o.extra ? `Requirements: ${o.extra}.` : ""}
${ref}
Accuracy rules:
- Use every detail given exactly as written (every VLAN number and name, every port, name and address). Never leave one out.
- The steps must do the whole task from start to end. For example a trunk job must set the trunk ports and the VLANs they carry, not only create VLANs.
- Only give commands that exist on this device's software. If the commands differ between this model's software versions or between CLI families, say which one your commands are for and how to check it (for example the "show version" command).
- Never invent a command, option or menu. If you are not sure of one, say so plainly instead of guessing.
- Where a detail is missing, use a clear example value and say it must be changed. ${o.new ? "Explain each step in one or two plain sentences (what it does and why), say which mode the commands are typed in, and avoid jargon or explain it." : "Keep explanations short."}
Answer in Markdown with these sections, in this order:
## Before you start — the cable or address to connect to, how to log in, and the command to back up the current configuration.
## Step 1: <short title> — the explanation, then only that step's commands in their own code block. Add as many steps as the job needs.
## Check it worked — the commands to verify, in a code block, and what the output should show.
## If something goes wrong — the usual errors and how to undo the change.
Use the vendor's current CLI syntax. If this device is set up in a web page or an app instead of commands, give click-by-click steps instead of code. Keep management on its own VLAN, and say what to check before applying it in production.`, (t) => setOut(t));
      setOut(r); }
    catch (e) { setOut(""); setNote(fail(e)); if (!aiReady()) { const l = local(); setOffline(true); setOut(l); setNone(!l); } }
    setBusy(false); };
  const followUp = async () => { const q = follow.trim(); if (!q) return; if (!aiReady()) return setNote(aiWhyNot());
    const at = chat.length; setChat(c => [...c, { q, a: "" }]); setFollow(""); setBusy(true);
    const before = [out, ...chat.map(x => `Question: ${x.q}\n${x.a}`)].join("\n\n").slice(-8000);
    try { const r = await askAi(`You are helping an IT person ${o.new ? "with no experience of network switches " : ""}on ${o.vendor}${facts ? ` (${facts})` : ""} (task: ${o.task}${given ? `; details: ${given}` : ""}). Your earlier answer:\n${before}\n\nThey now say:\n${q}\n\nIf it is an error from the device, say in plain words what it means and give the corrected commands in a code block. Only give commands that exist on this device's software; never invent one, and say plainly if you are not sure. Use the same Markdown layout (## headings, steps with their own code blocks). Keep it short.`,
      (t) => setChat(c => c.map((x, i) => i === at ? { ...x, a: t } : x)));
      setChat(c => c.map((x, i) => i === at ? { ...x, a: r } : x)); }
    catch (e) { setChat(c => c.map((x, i) => i === at ? { ...x, a: fail(e) } : x)); }
    setBusy(false); };
  const allCode = [out, ...chat.map(x => x.a)].join("\n").match(/```[^\n]*\n[\s\S]*?```/g) || [];
  const head = (n, t, sub = "") => <div className="flex items-center gap-2"><span className="w-5 h-5 rounded-full grid place-items-center text-[11px] font-bold" style={{ background: P.accent, color: "#0b1220" }}>{n}</span><b className="text-[13px]">{t}</b>{sub && <span className="text-[11px]" style={{ color: P.muted }}>{sub}</span>}</div>;
  const card = { background: P.panel, border: `1px solid ${P.line}` };
  const keyHint = <p className="text-[11px] flex gap-2 items-start" id="ncfAiKeyHint" style={{ color: P.muted }}><CircleAlert className="w-4 h-4 shrink-0 text-amber-300" /><span>{aiWhyNot()} Without it you get NetConfig's own commands, without the explanations. {aiAvailable() && <button type="button" id="ncfAiOpenSettings" className="underline text-cyan-300 inline-flex items-center gap-1" onClick={openSettings}><Settings className="w-3 h-3" />Open Settings</button>}</span></p>;
  return <div className="p-4 grid gap-4 lg:grid-cols-[24rem_1fr]" id="ncfAi">
    <div className="space-y-3 text-xs min-w-0">
      <section className="rounded-lg p-3 space-y-2" style={card}>{head(1, "Your device", "switch, router or firewall")}
        <input id="ncfAiDev" aria-label="Switch, router or firewall" className={inp} value={o.vendor} onFocus={() => setAsk(n => n + 1)} onChange={(e) => { setO({ ...o, vendor: e.target.value }); tell(find(e.target.value)); }} placeholder="Type the brand and model on its label" />
        <DevicePick value={o.vendor} openNow={ask} own={devices.filter(d => Number(d.hotel) === Number(S.adminScope ?? 0))} onPick={(d) => { setDev(d); setO(x => ({ ...x, vendor: d.name })); tell(d); }} /></section>
      <section className="rounded-lg p-3 space-y-2" style={card}>{head(2, "What do you want to do?")}
        <div className="grid grid-cols-3 gap-1.5" id="ncfAiQuick">{QUICK.map(([t, d, I, task]) => { const on = o.task === task && !own;
          return <button key={t} type="button" data-task={task} aria-pressed={on} title={d} onClick={() => { setOwn(false); setO({ ...o, task }); }} className="rounded-md px-1.5 py-2 flex flex-col items-center gap-1 text-center transition-colors hover:bg-slate-700/60"
            style={{ border: `1px solid ${on ? P.accent : P.line}`, background: on ? "rgba(34,211,238,.12)" : "transparent" }}><I className="w-4 h-4" style={{ color: on ? P.accent : P.muted }} />
            <span className="font-semibold text-[11px] leading-tight">{t}</span></button>; })}</div>
        {(() => { const q = QUICK.find(x => x[3] === o.task); return q && !own ? <p className="text-[11px]" id="ncfAiJobSays" style={{ color: P.muted }}><b className="text-slate-200">{q[0]}:</b> {q[1]}.</p> : null; })()}
        <label className="block space-y-1"><span style={{ color: P.muted }}>Or choose any job</span><select id="ncfAiTask" className={inp} value={ALL_TASKS.includes(o.task) && !own ? o.task : "__own"} onChange={(e) => { if (e.target.value === "__own") { setOwn(true); setO({ ...o, task: "" }); } else { setOwn(false); setO({ ...o, task: e.target.value }); } }}>
          {AI_TASKS.map(([g, l]) => <optgroup key={g} label={g}>{l.map(m => <option key={m} value={m}>{m}{ai || OFFLINE[m] ? "" : " (Setup guide)"}</option>)}</optgroup>)}{ai && <option value="__own">Something else (type it)…</option>}</select></label>
        {ai && (own || !ALL_TASKS.includes(o.task)) && <input id="ncfAiTaskOwn" aria-label="Your task" autoFocus className={inp} value={o.task} onChange={(e) => setO({ ...o, task: e.target.value.slice(0, 200) })} placeholder="Say what you need in your own words" />}</section>
      <section className="rounded-lg p-3 space-y-2" style={card}>
        <button type="button" id="ncfAiDetails" aria-expanded={more} onClick={() => setMore(x => !x)} className="w-full flex items-center gap-2 text-left">{head(3, "Details you know", "optional")}<span className="ml-auto" style={{ color: P.muted }}>{more ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}</span></button>
        {!more && <p className="text-[11px]" style={{ color: P.muted }}>{ai ? `Leave it empty and ${who} uses example values that it tells you to change.` : "Leave it empty and the steps use example values for you to change."}</p>}
        {more && <><div className="grid grid-cols-2 gap-2">{FIELDS.map(([k, l, ph]) => <label key={k} className="block space-y-1"><span>{l}</span><input aria-label={l} data-field={k} className={inp} value={o[k]} placeholder={ph} onChange={(e) => setO({ ...o, [k]: e.target.value.slice(0, 200) })} /></label>)}</div>
          {ai && <label className="block space-y-1"><span>Anything else</span><textarea id="ncfAiExtra" className="nc2-in w-full h-16 rounded-md p-2 text-xs" value={o.extra} onChange={(e) => setO({ ...o, extra: e.target.value.slice(0, 1500) })} placeholder="For example: ports 1 to 8 are for cameras on VLAN 50" /></label>}</>}</section>
      {ai && <label className="flex items-center gap-2 px-1 cursor-pointer"><input type="checkbox" id="ncfAiNew" className="accent-cyan-400" checked={o.new} onChange={(e) => setO({ ...o, new: e.target.checked })} /><span>I'm new to this: explain every step</span></label>}
      {busy ? <button type="button" id="ncfAiStop" onClick={stopAi} className="w-full h-10 rounded-md inline-flex items-center justify-center gap-2 text-sm font-semibold" style={{ background: "#334155", color: "#fff" }}><Square className="w-4 h-4" />Stop</button>
        : <button type="button" id="ncfAiGo" onClick={go} className="w-full h-10 rounded-md inline-flex items-center justify-center gap-2 text-sm font-semibold" style={{ background: "#4F6BF5", color: "#fff" }}><Sparkles className="w-4 h-4" />Show me the steps</button>}
      {!ai && keyHint}</div>
    <div className="space-y-3 min-w-0 text-slate-200 lg:sticky lg:top-0 self-start">
      <div className="flex items-center gap-2 flex-wrap"><b className="text-sm flex-1">{o.task ? `${o.task} on ${o.vendor || "your device"}` : "Your steps"}</b>
        {allCode.length > 1 && <button type="button" className={btn} id="ncfAiCopyAll" onClick={() => { navigator.clipboard && navigator.clipboard.writeText(allCode.map(c => c.replace(/^```[^\n]*\n|```$/g, "").trim()).join("\n\n")); setNote("Every command is copied."); }}><Copy className="w-4 h-4" />Copy all commands</button>}</div>
      <div id="ncfAiOut" className="rounded-lg min-h-[16rem]" style={{ background: P.inp, border: `1px solid ${P.line}`, padding: out ? 10 : 0 }}>
        {out ? <Answer text={out} sendTo={sendTo} setNote={setNote} idp="main" />
          : busy ? <p className="p-4 text-xs" style={{ color: P.muted }}>{Who} is writing your steps…</p>
          : none ? <div className="p-4 text-xs space-y-2" id="ncfAiNone"><p className="flex gap-2 text-amber-300"><CircleAlert className="w-4 h-4 shrink-0" />NetConfig has no commands for this job on this device yet.</p><p style={{ color: P.muted }}>Choose your device from the list (Cisco, Aruba, MikroTik, FortiGate, Juniper and others have commands), open the Setup guide for the steps by model, or set up AI in Settings › AI (your Claude, Gemini or ChatGPT API key, or a free local model) so the AI writes the steps for any device.</p><button type="button" id="ncfAiToGuide" className={btn} onClick={onGuide}><BookOpen className="w-4 h-4" />Setup guide</button></div>
          : <ol className="p-5 space-y-3 text-[12.5px]" style={{ color: P.muted }}>
              {[["Choose your device", "Pick it from the list so the commands fit it. It also shows which cable to use and how to log in."], ["Choose the job", "Press one of the buttons, or choose from the full list."], ["Press Show me the steps", "You get each step with its commands. Copy them, or send them to the switch over the console cable, and tick each step when it's done."]].map(([t, d], i) =>
                <li key={t} className="flex gap-3"><span className="w-6 h-6 rounded-full grid place-items-center text-[11px] font-bold shrink-0" style={{ border: `1px solid ${P.line}`, color: P.accent }}>{i + 1}</span><span><b className="block text-slate-200">{t}</b>{d}</span></li>)}</ol>}</div>
      {offline && out && <p className="text-[11px] text-amber-300" id="ncfAiOffline">These are NetConfig's own commands, without the explanations. Set up AI in Settings › AI for explained steps and answers to errors.</p>}
      {chat.map((x, i) => <div key={i} className="space-y-2" data-follow={i}><p className="flex gap-2 text-xs rounded-md p-2" style={{ background: "#1e293b" }}><MessageSquare className="w-4 h-4 shrink-0 text-cyan-300" /><span className="whitespace-pre-wrap">{x.q}</span></p>
        {x.a ? <Answer text={x.a} sendTo={sendTo} setNote={setNote} idp={`f${i}`} /> : <p className="text-xs" style={{ color: P.muted }}>{Who} is reading it…</p>}</div>)}
      {out && !offline && <div className="rounded-lg p-3 space-y-2" style={card} id="ncfAiMore"><b className="text-xs">A command gave an error, or you have a question?</b>
        <textarea id="ncfAiFollow" aria-label="Error or question" className="nc2-in w-full h-16 rounded-md p-2 text-xs mono" value={follow} onChange={(e) => setFollow(e.target.value.slice(0, 3000))} placeholder="Paste what the switch printed, or ask: what does trunk mean?" />
        <button type="button" id="ncfAiAsk" className={btn} disabled={busy || !follow.trim()} onClick={followUp}><Sparkles className="w-4 h-4" />{busy && chat.length ? "Reading…" : aiLocal() ? "Ask the AI" : `Ask ${who}`}</button></div>}
      <p className="text-[11px]" style={{ color: P.muted }}>{ai ? (aiLocal() ? "The AI's answer can be wrong, and small local models often are. " : `${who}'s answer can be wrong. `) : ""}Read each command before you send it, and back up the configuration first.</p></div>
  </div>;
}

// Settings › AI: which AI answers (owner, 20 Dec 2026: "Both, chosen in Settings"; then "seting can have option
// connet AI with goodle gimini, chat GPT, cloud"). Claude, Google Gemini or ChatGPT, each with the person's own API key,
// kept by the desktop app (encrypted on this computer, never shown to the page again: only its last four characters),
// or a free model in Ollama on this computer or the network. Gemini and ChatGPT also take a model. Opened as a plain
// page there is no AI.
type Keyed = "claude" | "gemini" | "openai";
const KEY_INFO: Record<Keyed, { label: string; says: string; where: string; ph: string }> = {
  claude: { label: "Claude, with your own API key", says: "Very accurate with network commands. Anthropic bills your key for what you ask. Needs the internet.", where: "Create a key in the Claude Console (console.anthropic.com › API keys) and paste it here.", ph: "sk-ant-…" },
  gemini: { label: "Google Gemini, with your own API key", says: "Google bills your key for what you ask, and AI Studio keys have a free tier with limits. Needs the internet.", where: "Create a key in Google AI Studio (aistudio.google.com › Get API key) and paste it here.", ph: "AIza…" },
  openai: { label: "ChatGPT (OpenAI), with your own API key", says: "OpenAI bills your key for what you ask. A ChatGPT Plus or Pro plan doesn't include API use. Needs the internet.", where: "Create a key on the OpenAI platform (platform.openai.com › API keys) and paste it here.", ph: "sk-…" },
};
function KeyBox({ prov, say }: { prov: Keyed; say: (r: { ok: boolean; message?: string }, good: string) => void }) {
  const [k, setK] = useState(""), info = KEY_INFO[prov], st = AI.keys[prov] || { hasKey: false, hint: "" }, name = providerName(prov);
  const save = async (v: string) => { const r = await setAiKey(v, prov); setK(""); say(r, v ? `The key is saved. Set up with AI now asks ${name}.` : "The key is removed."); };
  const id = prov === "claude" ? "" : prov === "gemini" ? "Gemini" : "Openai";   // Claude's ids are the ones it always had
  return <div className="space-y-2" id={`ncfAi${prov === "claude" ? "Claude" : id}Box`}>
    <p className="text-slate-400">{info.where}</p>
    <p className="text-slate-400" id={`ncfAi${id}KeyState`}>{st.hasKey ? `A key is saved (${st.hint}). It is kept encrypted on this computer only.` : "No key is saved: Set up with AI shows NetConfig's own commands, without AI."}</p>
    <div className="flex gap-2"><input type="password" id={`ncfAi${id}KeyIn`} aria-label={`${name} API key`} autoComplete="off" spellCheck={false} className="nc2-in h-8 rounded px-2.5 text-xs flex-1 mono" value={k} onChange={(e) => setK(e.target.value)} placeholder={info.ph} />
      <button type="button" className={btn} id={`ncfAi${id}KeySave`} disabled={!k.trim()} onClick={() => save(k)}><KeyRound className="w-4 h-4" />Save key</button>
      {st.hasKey && <button type="button" className={btn} id={`ncfAi${id}KeyDel`} onClick={() => save("")}>Remove</button>}</div>
    {prov !== "claude" && <ModelPick prov={prov} say={say} />}</div>;
}
// The model Gemini or ChatGPT is asked with: one of the suggested ones, or any other model id the key can use.
function ModelPick({ prov, say }: { prov: "gemini" | "openai"; say: (r: { ok: boolean; message?: string }, good: string) => void }) {
  const cur = prov === "gemini" ? AI.geminiModel : AI.openaiModel, list = (prov === "gemini" ? AI.geminiModels : AI.openaiModels) || [];
  const [other, setOther] = useState(!!cur && !list.includes(cur)), [typed, setTyped] = useState(cur && !list.includes(cur) ? cur : "");
  const id = prov === "gemini" ? "Gemini" : "Openai", field = prov === "gemini" ? "geminiModel" : "openaiModel";
  const pick = async (m: string) => say(await setAiProvider({ provider: prov, [field]: m }), `Set up with AI now asks ${providerName(prov)} with ${m}.`);
  return <div className="space-y-1.5"><label className="block space-y-1"><span className="text-slate-400">Model</span>
    <select id={`ncfAi${id}Model`} className="nc2-in h-8 rounded px-2.5 text-xs w-full mono" value={other ? "__other" : cur} onChange={(e) => { if (e.target.value === "__other") setOther(true); else { setOther(false); pick(e.target.value); } }}>
      {list.map((m, i) => <option key={m} value={m}>{m}{i === 0 ? " (best)" : i === list.length - 1 ? " (fastest, lowest cost)" : ""}</option>)}
      <option value="__other">Another model (type its name)…</option></select></label>
    {other && <div className="flex gap-2"><input id={`ncfAi${id}ModelOwn`} aria-label="Model name" className="nc2-in h-8 rounded px-2.5 text-xs flex-1 mono" value={typed} onChange={(e) => setTyped(e.target.value.slice(0, 120))} placeholder={list[0] || "model name"} />
      <button type="button" className={btn} id={`ncfAi${id}ModelUse`} disabled={!typed.trim()} onClick={() => pick(typed.trim())}>Use</button></div>}
    <p className="text-slate-400" id={`ncfAi${id}ModelState`}>Set up with AI asks {cur || list[0]}.</p></div>;
}
export function AiKeySettings() {
  const [msg, setMsg] = useState(""), [, redraw] = useState(0);
  const [url, setUrl] = useState(AI.ollamaUrl), [models, setModels] = useState<string[]>([]), [busy, setBusy] = useState(false);
  const say = (r: { ok: boolean; message?: string }, good: string) => { setMsg(r.ok ? good : (r.message || "That didn't work.")); redraw(n => n + 1); };
  const find = async () => { setBusy(true); const r = await listOllamaModels(url); setBusy(false); setModels(r.ok ? r.models || [] : []); if (!r.ok) say(r, ""); else setMsg(`Ollama has ${r.models.length} model${r.models.length === 1 ? "" : "s"}. Choose one.`); };
  const prov = AI.provider;
  const opts = Array.from(new Set([...(AI.ollamaModel ? [AI.ollamaModel] : []), ...models]));
  const choices: [AiProvider, string, string, string][] = [
    ["claude", "ncfAiProvClaude", KEY_INFO.claude.label, KEY_INFO.claude.says],
    ["gemini", "ncfAiProvGemini", KEY_INFO.gemini.label, KEY_INFO.gemini.says],
    ["openai", "ncfAiProvOpenai", KEY_INFO.openai.label, KEY_INFO.openai.says],
    ["ollama", "ncfAiProvOllama", "A free local model, with Ollama", "No cost and nothing leaves your network, but small models get commands wrong more often."]];
  return <div className="space-y-2 pt-3 border-t border-slate-700" id="ncfAiKey"><b className="text-slate-200">Set up with AI</b>
    {!aiAvailable() ? <p className="text-slate-400">AI needs the NetConfig desktop app.</p> : <>
      <p className="text-slate-400">Set up with AI asks an AI to write the steps for any switch, router or firewall, explain them, and read the errors you paste. Choose which AI:</p>
      <div className="space-y-1.5" role="radiogroup" aria-label="Which AI">{choices.map(([p, id, label, says]) =>
        <label key={p} className="flex items-start gap-2 cursor-pointer"><input type="radio" name="ncfAiProv" id={id} checked={prov === p} onChange={async () => say(await setAiProvider({ provider: p }), `Set up with AI now uses ${p === "ollama" ? "Ollama" : providerName(p)}.`)} />
          <span><b className="text-slate-200">{label}</b> <span className="text-slate-400">{says}</span>{p !== "ollama" && AI.keys[p] && AI.keys[p].hasKey && <span className="text-emerald-300"> Key saved.</span>}</span></label>)}</div>
      {prov !== "ollama" ? <KeyBox key={prov} prov={prov} say={say} />
      : <div className="space-y-2" id="ncfAiOllamaBox">
        <p className="text-slate-400">Install Ollama from ollama.com, then a model, for example <code className="mono">ollama pull qwen3</code>. Larger models give better commands.</p>
        <div className="flex gap-2"><input id="ncfAiOllamaUrl" aria-label="Ollama address" className="nc2-in h-8 rounded px-2.5 text-xs flex-1 mono" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="http://127.0.0.1:11434" />
          <button type="button" className={btn} id="ncfAiOllamaFind" disabled={busy} onClick={find}>{busy ? "Looking…" : "Find models"}</button></div>
        {opts.length > 0 && <label className="block space-y-1"><span className="text-slate-400">Model</span><select id="ncfAiOllamaModel" className="nc2-in h-8 rounded px-2.5 text-xs w-full mono" value={AI.ollamaModel} onChange={async (e) => say(await setAiProvider({ provider: "ollama", ollamaUrl: url, ollamaModel: e.target.value }), `Set up with AI now asks ${e.target.value}.`)}>
          {!AI.ollamaModel && <option value="">Choose a model…</option>}{opts.map(m => <option key={m} value={m}>{m}</option>)}</select></label>}
        <p className="text-slate-400" id="ncfAiOllamaState">{AI.ollamaModel ? `Set up with AI asks ${AI.ollamaModel} at ${AI.ollamaUrl}.` : "No model is chosen yet: press Find models."}</p></div>}
      {msg && <p className="text-emerald-300" id="ncfAiKeyNote">{msg}</p>}</>}
  </div>;
}
