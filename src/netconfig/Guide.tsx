// NetConfig › Setup guide (owner, 17 Nov 2026): for someone who has never configured a switch. Pick the model (Cisco,
// HPE Aruba / Instant On / ProCurve / Comware / Juniper, Fortinet, MikroTik, UniFi, Omada, Huawei and others), type a
// few answers, and follow the steps in order: plug in the console cable, log in, name and secure it, give it a
// management address, make the hotel's VLANs, set the device ports and the uplink, save, and check. Each step says
// in plain words what it does and why, with the commands for that model to copy or send to the console.
import { useEffect, useMemo, useState } from "react";
import { S } from "../lib/live";
import * as C from "./nc";
import { MODELS, VENDOR_NAMES, GLOSSARY } from "./models";
import { serialAllowed } from "./console";
import { Copy, Send, Search, Cpu, Bot, Usb, BookOpen, Check, Download } from "lucide-react";
import { hotelsOn } from "../lib/live";

const P = { bg: "#1e1e1e", panel: "#252526", line: "#334155", text: "#E2E8F0", muted: "#94A3B8", inp: "#1e1e1e", term: "#090d16" };
const btn = "nc2-btn inline-flex items-center gap-1.5 h-8 px-3 rounded text-xs font-medium", inp = "nc2-in h-8 rounded px-2.5 text-xs w-full mono";
const CHECK = {
  ios: (g) => `show vlan brief\nshow interfaces trunk\nshow ip interface brief\nping ${g}`,
  cbs: (g) => `show vlan\nshow interfaces status\nshow ip interface\nping ${g}`,
  aruba: (g) => `show vlan\nshow interface brief\nshow ip interface brief\nping ${g}`,
  aoss: (g) => `show vlans\nshow interfaces brief\nshow ip\nping ${g}`,
  comware: (g) => `display vlan brief\ndisplay interface brief\ndisplay ip interface brief\nping ${g}`,
  huawei: (g) => `display vlan\ndisplay port vlan\ndisplay ip interface brief\nping ${g}`,
  junos: (g) => `show vlans\nshow ethernet-switching interface\nshow interfaces terse irb\nping ${g} count 4`,
  mikrotik: (g) => `/interface bridge vlan print\n/ip address print\n/ping ${g} count=4`,
  fortios: (g) => `get system interface\nget router info routing-table all\nexecute ping ${g}`,
};

export function Guide({ start = null, vendor: _v, vlans, prefixes, sendTo, setNote, onConsole, onAsk, onDownloadConsole }: any) {
  // start: { family: "Vendor Family", name } when NetCraft opened the guide for a device; used once.
  const [st] = useState(start), first = useMemo(() => st ? MODELS.find(x => x.name === st.family) : null, []);
  useEffect(() => { if (st) S.ncGuide = null; }, []);
  const [q, setQ] = useState(""), [ven, setVen] = useState(""), [pick, setPick] = useState(first || MODELS.find(m => /9300 \//.test((m.family as any))) || MODELS[0]);
  const [o, setO] = useState({ hotel: String(S.adminScope ?? 0), hostname: first && st && st.name ? String(st.name).replace(/[^A-Za-z0-9_-]+/g, "-").slice(0, 30) : "IDF1-SW1", user: "netadmin", mgmtVlan: "99", mgmtIp: "10.99.0.11/24", mgmtGw: "", accessVlan: "", accessPort: "", uplink: "" });
  const [done, setDone] = useState({});
  const list = useMemo(() => { const t = q.trim().toLowerCase(); return MODELS.filter(m => (!ven || m.vendor === ven) && (!t || `${m.name} ${m.models} ${m.type}`.toLowerCase().includes(t))); }, [q, ven]);
  const V = vlans.filter(v => String(v.hotel) === o.hotel).sort((a, b) => a.vid - b.vid).map(v => ({ id: v.vid, name: v.name }));
  const vl = V.length ? V : [{ id: 10, name: "Staff" }, { id: 20, name: "Guest" }, { id: 30, name: "IPTV" }];
  const m = pick, cli = m.cli, app = C.APP_VENDORS.includes((cli as any)), gwOf = o.mgmtGw || (C.subnet(o.mgmtIp) || {}).first || "10.99.0.1";
  const base = { vlans: vl, allowed: [...vl.map(x => x.id), Number(o.mgmtVlan) || 99], native: 1, hostname: o.hostname, user: o.user, mgmtVlan: o.mgmtVlan, mgmtIp: o.mgmtIp, mgmtGw: o.mgmtGw };
  const gen = (task, extra = {}) => cli && cli !== "web" && C.VENDORS[(cli as any)] ? C.generate(cli, task, { ...base, ...extra }) : "";
  const f = (k, label, ph = "") => <label className="block space-y-1"><span>{label}</span><input aria-label={label} className={inp} value={o[k]} placeholder={ph} onChange={(e) => setO({ ...o, [k]: e.target.value })} /></label>;
  const blocked = typeof navigator !== "undefined" && "serial" in navigator && !serialAllowed();
  const steps = !cli || cli === "web" ? [] : [
    app ? { k: "adopt", t: "Add it to the app", why: `${m.family} is set up in its app, not with a console cable. Plug its uplink into a port that reaches the Internet, open ${C.VENDORS[(cli as any)]}, and add (adopt) the device by its serial number or the QR code on its label. The app gives it its password.`, cmd: "" }
      : { k: "cable", t: "Plug in the console cable", why: `The console port works even before the switch has an address. Use a console cable for its ${m.port || "console"} port, plug the other end into this computer, and connect at ${m.baud || 9600} baud, 8 data bits, no parity, 1 stop bit, no flow control.${blocked ? " Inside claude.ai the browser can't use the cable: press Download the terminal app and open that file in Chrome or Edge." : " Press Open a console session above."}`, cmd: "", console: true },
    !app && { k: "login", t: "Log in the first time", why: m.login, cmd: cli === "ios" ? "enable\nconfigure terminal" : cli === "cbs" ? "configure terminal" : cli === "aruba" ? "configure terminal" : cli === "aoss" ? "configure" : cli === "junos" ? "cli\nconfigure" : cli === "fortios" ? "" : cli === "mikrotik" ? "" : "" },
    { k: "harden", t: "Name it and protect it", why: "Give the switch a name you'll recognise and an administrator account, and turn on the safe ways in (SSH, HTTPS). Type your own password where it says <password>.", cmd: gen("harden") },
    { k: "mgmt", t: "Give it a management address", why: `So you can reach it later from the network instead of the cable: an address in the management VLAN (${o.mgmtVlan || 99}) and the gateway it uses (${gwOf}).`, cmd: gen("mgmt") },
    { k: "vlans", t: "Make the hotel's VLANs", why: `Each VLAN is a separate network: ${vl.map(x => `${x.id} ${x.name}`).join(", ")}${V.length ? " (from this hotel's IP plan)" : " (an example: add the hotel's VLANs in the IP plan)"}.`, cmd: gen("vlans") },
    { k: "access", t: "Set the ports for devices", why: `Ports where PCs, phones, printers or TVs plug in: each belongs to one VLAN. Here ${o.accessPort || "the first ports"} go in VLAN ${o.accessVlan || vl[0].id}.`, cmd: gen("access", { vlan: Number(o.accessVlan) || vl[0].id, port: o.accessPort }) },
    { k: "trunk", t: "Set the uplink", why: "The port that goes to the core switch or the firewall. It carries every VLAN, each with its tag; the other end must allow the same VLANs and the same native VLAN.", cmd: gen("trunk", { port: o.uplink }) },
    { k: "save", t: "Save", why: "Otherwise the switch forgets everything when it restarts.", cmd: gen("save") },
    { k: "check", t: "Check it works", why: app ? "In the app the device shows Online, and each port shows its VLAN. Plug in a PC and check it gets an address in the right VLAN." : `These show the VLANs, which ports carry them, and that the switch reaches its gateway. Then plug in a PC and check it gets an address in the right VLAN.`, cmd: CHECK[(cli as any)] ? CHECK[(cli as any)](gwOf) : "" },
  ].filter(Boolean);
  const all = steps.filter(s => s.cmd).map(s => `${cli === "mikrotik" || cli === "fortios" || cli === "junos" || app ? "#" : "!"} ${s.t}\n${s.cmd}`).join("\n\n");
  const copy = (t, what) => { navigator.clipboard && navigator.clipboard.writeText(t); setNote(`${what} copied.`); };
  return <div className="p-4 grid gap-4 xl:grid-cols-[20rem_1fr] text-xs" id="ncfGuide">
    <aside className="space-y-2 min-w-0"><h2 className="font-bold text-sm flex items-center gap-2"><BookOpen className="w-4 h-4 text-cyan-400" />Setup guide</h2>
      <p style={{ color: P.muted }}>Choose your switch, router or firewall. The guide gives each step in order, in plain words, with the commands for that model.</p>
      <div className="relative"><Search className="w-3.5 h-3.5 absolute left-2 top-2.5 text-slate-500" /><input id="ncfGuideQ" aria-label="Find a model" className={`${inp} pl-7`} value={q} onChange={(e) => setQ(e.target.value)} placeholder="9300, 2930F, CRS328, FortiGate…" /></div>
      <select id="ncfGuideVendor" aria-label="Vendor" className={inp} value={ven} onChange={(e) => setVen(e.target.value)}><option value="">Every vendor ({MODELS.length} model families)</option>{VENDOR_NAMES.map(v => <option key={(v as any)} value={(v as any)}>{v} ({MODELS.filter(x => x.vendor === v).length})</option>)}</select>
      <div className="max-h-[62vh] overflow-y-auto rounded border divide-y" style={{ borderColor: P.line }} id="ncfModelList">
        {!list.length && <p className="p-3" style={{ color: P.muted }}>No model matches "{q}". Ask Claude about it in AI Config.</p>}
        {list.map(x => <button key={x.id} type="button" data-model={x.family} onClick={() => { setPick(x); setDone({}); }} className="w-full text-left px-2.5 py-2 hover:bg-slate-700/60" style={{ borderColor: P.line, background: x.id === m.id ? "#1E3A5F" : "transparent" }}>
          <span className="flex items-center gap-1.5"><b className="truncate">{x.vendor} {x.family}</b>{x.isNew && <span className="shrink-0 px-1.5 rounded text-[10px] font-bold bg-emerald-600 text-white">New</span>}</span>
          <span className="block truncate" style={{ color: P.muted }}>{x.type} · {x.cli && C.VENDORS[(x.cli as any)] ? (C.APP_VENDORS.includes((x.cli as any)) ? "app" : "commands") : x.cli === "web" ? "web page" : "ask Claude"}</span></button>)}</div>
    </aside>
    <section className="space-y-3 min-w-0" id="ncfGuideModel">
      <div className="rounded-lg p-3 space-y-2" style={{ background: P.panel, border: `1px solid ${P.line}` }}>
        <h3 className="text-sm font-bold flex items-center gap-2"><Cpu className="w-4 h-4 text-amber-400" />{m.vendor} {m.family}{m.isNew && <span className="px-1.5 rounded text-[10px] font-bold bg-emerald-600 text-white">New 2025–2026</span>}</h3>
        <p style={{ color: P.muted }}>{m.models}</p><p>{m.note}</p>
        <dl className="grid sm:grid-cols-2 gap-x-4 gap-y-1" id="ncfFacts">
          <div><dt className="inline font-semibold">Type: </dt><dd className="inline">{m.type}</dd></div>
          <div><dt className="inline font-semibold">Set up with: </dt><dd className="inline">{cli && C.VENDORS[(cli as any)] ? C.VENDORS[(cli as any)] : cli === "web" ? "its web page (no command line)" : "its own commands: ask Claude"}</dd></div>
          <div><dt className="inline font-semibold">Console port: </dt><dd className="inline">{m.port === "none" ? "none (set up in the app or web page)" : `${m.port}, ${m.baud} baud`}</dd></div>
          <div className="sm:col-span-2"><dt className="inline font-semibold">First login: </dt><dd className="inline">{m.login}</dd></div></dl>
        <div className="flex flex-wrap gap-2">
          {m.port !== "none" && (blocked ? <button type="button" className={btn} id="ncfGuideDl" onClick={() => onDownloadConsole(m.family, m.baud || 9600)}><Download className="w-4 h-4" />Download the terminal app ({m.baud || 9600} baud)</button>
            : <button type="button" className={btn} id="ncfGuideConsole" onClick={() => onConsole(m.family, m.baud || 9600)}><Usb className="w-4 h-4" />Open a console session ({m.baud || 9600} baud)</button>)}
          <button type="button" className={btn} id="ncfGuideAsk" onClick={() => onAsk(`${m.vendor} ${String(m.models).split(/,\s*/)[0].replace(/\s*\(.*\)$/, "")}`)}><Bot className="w-4 h-4" />Ask Claude about this model</button>
          {all && <button type="button" className={btn} id="ncfGuideCopyAll" onClick={() => copy(all, "Every step's commands are")}><Copy className="w-4 h-4" />Copy all steps</button>}</div>
      </div>
      {!steps.length ? <div className="rounded-lg p-3 space-y-1" style={{ background: P.panel, border: `1px solid ${P.line}` }} id="ncfGuideNone">
          <p className="font-semibold">{cli === "web" ? "This model is set up from its web page." : "The guide doesn't write commands for this model yet."}</p>
          <p style={{ color: P.muted }}>{cli === "web" ? "Plug a PC into it, open the address on its label (or the one your router gave it) in a browser, log in, and use its VLAN and Port settings. The words below explain what each setting means." : "Press Ask Claude about this model: Claude explains each step and writes the commands for it. The words below explain what each setting means."}</p></div>
        : <>
        <div className="rounded-lg p-3 grid sm:grid-cols-2 lg:grid-cols-4 gap-2" style={{ background: P.panel, border: `1px solid ${P.line}` }} id="ncfGuideForm">
          <p className="sm:col-span-2 lg:col-span-4 font-semibold">Your answers (the commands below change as you type)</p>
          <label className="block space-y-1"><span>Hotel (its VLANs)</span><select aria-label="Hotel" className={inp} value={o.hotel} onChange={(e) => setO({ ...o, hotel: e.target.value })}>{hotelsOn().map((x, i) => <option key={i} value={i}>{x}</option>)}</select></label>
          {f("hostname", "Switch name", "IDF1-SW1")}{f("user", "Admin user", "netadmin")}{f("mgmtVlan", "Management VLAN", "99")}
          {f("mgmtIp", "Management address/prefix", "10.99.0.11/24")}{f("mgmtGw", "Gateway", gwOf)}
          <label className="block space-y-1"><span>VLAN for device ports</span><select aria-label="VLAN for device ports" className={inp} value={o.accessVlan || vl[0].id} onChange={(e) => setO({ ...o, accessVlan: e.target.value })}>{vl.map(v => <option key={v.id} value={v.id}>{v.id} {v.name}</option>)}</select></label>
          {f("accessPort", "Device port(s)", cli === "aoss" ? "1-24" : cli === "aruba" ? "1/1/1" : cli === "mikrotik" ? "ether2" : "GigabitEthernet1/0/1")}{f("uplink", "Uplink port", cli === "aoss" ? "49-52" : cli === "aruba" ? "1/1/52" : cli === "mikrotik" ? "sfp-sfpplus1" : "the last port")}
        </div>
        <ol className="space-y-2 list-none p-0" id="ncfSteps">{steps.map((s, i) => <li key={s.k} data-step={s.k} className="rounded-lg p-3 space-y-1.5" style={{ background: P.panel, border: `1px solid ${done[s.k] ? "#16A34A" : P.line}` }}>
          <div className="flex items-center gap-2"><span className="grid place-items-center w-6 h-6 rounded-full text-[11px] font-bold" style={{ background: done[s.k] ? "#16A34A" : "#3B82F6", color: "#fff" }}>{done[s.k] ? <Check className="w-3.5 h-3.5" /> : i + 1}</span><b className="text-[13px]">{s.t}</b>
            <label className="ml-auto flex items-center gap-1" style={{ color: P.muted }}><input type="checkbox" checked={!!done[s.k]} onChange={(e) => setDone({ ...done, [s.k]: e.target.checked })} />Done</label></div>
          <p>{s.why}</p>
          {s.cmd && <><pre className="text-[11px] font-mono rounded p-2 overflow-x-auto" style={{ background: P.term, color: "#D1FAE5" }}>{s.cmd}</pre>
            <div className="flex gap-2"><button type="button" className={btn} onClick={() => copy(s.cmd, "The commands are")}><Copy className="w-3.5 h-3.5" />Copy</button>{!app && <button type="button" className={btn} onClick={() => sendTo(s.cmd)}><Send className="w-3.5 h-3.5" />Send to console</button>}</div></>}
        </li>)}</ol>
        <p style={{ color: P.muted }}>The commands follow each vendor's documented command line. Firmware versions differ: if a command is refused, press Ask Claude about this model and paste the error.</p></>}
      <details className="rounded-lg p-3" style={{ background: P.panel, border: `1px solid ${P.line}` }} id="ncfGlossary" open={!steps.length}><summary className="font-semibold cursor-pointer">Words used here, in plain language</summary>
        <dl className="mt-2 space-y-1.5">{GLOSSARY.map(([w, d]) => <div key={w}><dt className="inline font-semibold">{w}: </dt><dd className="inline" style={{ color: P.muted }}>{d}</dd></div>)}</dl></details>
    </section>
  </div>;
}
