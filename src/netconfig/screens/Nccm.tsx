// NCCM tabs in Config backups (the NCCM design, 23 Dec 2026): Overview, History (the backups screen), Security,
// Compliance, Golden config and Safe change. Everything here reads the newest kept config of each device, so it works
// on backups taken by hand, by the scheduler or after a syslog "config changed" message.
import { PageHead } from "../PageHead";
import { useEffect, useMemo, useRef, useState } from "react";
import { ShieldAlert, ListChecks, Target, Play, Square, LayoutDashboard, Bug, HardDriveDownload, CalendarClock, History as HistoryIcon, FlaskConical, Download, ShieldCheck } from "lucide-react";
import { newId, put, me } from "../../suite/data";
import { desktop } from "../../lib/desktop";
import * as C from "../nc";
import { COL, ago, P, btn } from "../shared";
import { pri, inpWide, inpText } from "../theme";
import { runCmd, ERR, approvalPrefs, pinHash } from "./Bulk";
import { Backups, SHOWCFG, RULES_KEY } from "./Backups";
import { rollback as cfgRollback } from "../cfgtools";
import { weakCrypto, waived, hideSecrets, type Finding } from "../nccm/secrets";
import { changes } from "../nccm/quiet";
import { assess, reportCsv, FRAMEWORKS, type FrameworkId, type DeviceRow } from "../nccm/frameworks";
import { fits } from "../nccm/stig";
import { compareGolden } from "../nccm/golden";
import { render, fieldsOf, checkValues } from "../nccm/template";
import { plan, script, waves } from "../nccm/safe";
import * as St from "../nccm/store";
import { Pill, Card, Code, download } from "../nccm/ui";
import { TicketButton, ticketNote, type Made } from "./Tickets";
import { Firmware } from "./Firmware";
import { Offline } from "./Offline";
import { AuditReport } from "./AuditReport";
import { useVuln, Holes, Support } from "./Vuln";

type Preset = { at: number; title: string; devices: string[]; lines: string };
export const sessionFor = (live, d) => live.find(([, c]: any) => c.host && d.ip && c.host === d.ip) || live.find(([, c]: any) => c.name === d.name) || null;
const placeholder = (l: string) => /<[^>]+>|…/.test(l);

export function ConfigHub(props) {
  const { devices, configs, setNote, live, conn, facts = [], openFacts, addDevice, go = null } = props;
  const [tab, setTab] = useState("overview"), [focus, setFocus] = useState(null), [preset, setPreset] = useState<Preset | null>(null);
  const [fw, setFwS] = useState<FrameworkId>(() => (St.framework() as FrameworkId)), setFw = (v) => { setFwS(v); St.setFramework(v); };
  const [wv, setWvS] = useState(St.waivers), setWv = (v) => { setWvS(v); St.setWaivers(v); };
  // Opened for one device ("Back up" on Devices or Home): its History, ready to back up.
  useEffect(() => { if (go && go.n) { if (go.id) setFocus({ id: go.id, n: go.n }); setTab("history"); } }, [go && go.n]);
  const own = (() => { try { return localStorage.getItem(RULES_KEY) || ""; } catch (e) { return ""; } })();
  // The newest and the one-before version of each device.
  const rows = useMemo(() => devices.map(d => { const vs = configs.filter(c => c.device === d.id).sort((x, y) => String(y.at).localeCompare(String(x.at)));
    return { d, last: vs[0] || null, prev: vs[1] || null }; }), [devices, configs]);
  const dr: DeviceRow[] = rows.map(({ d, last }) => ({ id: d.id, name: d.name, vendor: d.vendor, text: last ? last.text : null, at: last ? last.at : null }));
  const comp = useMemo(() => assess(fw, dr, own), [fw, configs, devices, own]);
  const findings = useMemo(() => rows.flatMap(({ d, last }) => last ? weakCrypto(last.text).map(f => ({ ...f, device: d.id, deviceName: d.name, w: waived(f, d.id, wv) })) : []), [rows, wv]);
  const open = findings.filter(f => !f.w);
  const [gold, setGoldS] = useState(St.goldens), setGold = (v) => { setGoldS(v); St.setGoldens(v); };
  const [use, setUseS] = useState(St.goldenUse), setUse = (v) => { setUseS(v); St.setGoldenUse(v); };
  const drift = useMemo(() => Object.fromEntries(rows.map(({ d, last }) => { const u = use[d.id], g = u && gold.find(x => x.id === u.golden);
    if (!g || !last) return [d.id, null]; const r = render(g.text, { hostname: d.name, ...u.values }); return [d.id, r.error ? null : { g, r, cmp: compareGolden(d.vendor, r.text, last.text, g.allow) }]; })), [rows, use, gold]);
  const offGold = Object.values(drift).filter((x: any) => x && (x.cmp.missing.length + x.cmp.extra.length)).length;
  const vuln = useVuln(rows, facts);
  const toSafe = (p: Omit<Preset, "at">) => { setPreset({ ...p, at: Date.now() }); setTab("safe"); };
  const TABS: [string, string, any, string][] = [["overview", "Overview", LayoutDashboard, ""], ["history", "History", HistoryIcon, ""], ["security", "Security", ShieldAlert, String(open.length)],
    ["vuln", "Known holes", Bug, String(vuln.first.length)], ["support", "End of support", CalendarClock, String(vuln.ended)],
    ["compliance", "Compliance", ListChecks, comp.score == null ? "" : `${comp.score}%`], ["golden", "Golden config", Target, String(offGold)], ["safe", "Safe change", ShieldCheck, ""], ["offline", "Test offline", FlaskConical, ""], ["firmware", "Firmware", HardDriveDownload, ""]];
  const head = <div className="-mx-2"><PageHead I={HistoryIcon} title="Config backups" desc="Every version of each device's config: what changed, what is risky, and how to go back." help="backups">{devices.length > 0 && <button type="button" id="ncfBackupOne" className={pri} onClick={() => setTab("history")}><HardDriveDownload className="w-4 h-4" />Back up a device</button>}</PageHead></div>;
  if (!devices.length && !configs.length) return <div id="ncfNccm" className="px-2 pb-4">{head}<Start addDevice={addDevice} /></div>;
  return <div id="ncfNccm" className="px-2 pb-4">{head}
    {/* Ten tabs in a row were hard to read (owner, 24 Dec 2026: "unclear"): three named groups, and none before there is a device. */}
    <div className="flex flex-wrap gap-x-5 gap-y-2.5 px-4" role="tablist" aria-label="Config backups">{TABS_IN.map(([g, keys]) => <div key={g} role="group" aria-label={g} data-nccm-group={g}><div className="text-[11px] mb-1" style={{ color: P.muted }}>{g}</div><div className="flex flex-wrap gap-1.5">{TABS.filter(t => keys.includes(t[0])).map(([k, label, Icon, n]) => <button key={k} type="button" role="tab" aria-selected={tab === k} data-nccm-tab={k} onClick={() => setTab(k)}
      className="inline-flex items-center gap-1.5 h-8 px-3 rounded-full text-xs" style={tab === k ? { background: "#173322", border: "1px solid #2fb36d77", color: "#e6ffe9" } : { background: P.panel, border: `1px solid ${P.line}`, color: P.muted }}>
      <Icon className="w-3.5 h-3.5" />{label}{n && n !== "0" ? <span className="px-1.5 rounded-full text-[10px]" style={{ background: "#262d31" }}>{n}</span> : null}</button>)}</div></div>)}</div>
    <p id="ncfTabSay" className="px-4 mt-3 mb-0 text-[13px]" style={{ color: P.muted }}>{SAY[tab]}</p>
    {tab === "overview" && <Overview rows={rows} comp={comp} fw={fw} findings={findings} drift={drift} offGold={offGold} vuln={vuln} configs={configs} open={(id) => { setFocus({ id, n: Date.now() }); setTab("history"); }} />}
    {tab === "history" && <Backups {...props} focus={focus} />}
    {tab === "security" && <Security findings={findings} wv={wv} setWv={setWv} devices={devices} toSafe={toSafe} />}
    {tab === "vuln" && <Holes v={vuln} devices={devices} openFacts={openFacts} />}
    {tab === "support" && <Support v={vuln} openFacts={openFacts} />}
    {tab === "compliance" && <Compliance comp={comp} fw={fw} setFw={setFw} dr={dr} own={own} devices={devices} toSafe={toSafe} />}
    {tab === "golden" && <GoldenTab devices={devices} rows={rows} gold={gold} setGold={setGold} use={use} setUse={setUse} drift={drift} toSafe={toSafe} />}
    {tab === "safe" && <Safe devices={devices} configs={configs} live={live} setNote={setNote} preset={preset} />}
    {tab === "offline" && <Offline rows={rows} toSafe={toSafe} />}
    {tab === "firmware" && <Firmware devices={devices} configs={configs} facts={facts} live={live} conn={conn} />}
  </div>;
}

const TABS_IN: [string, string[]][] = [["Backups", ["overview", "history"]], ["Check", ["security", "vuln", "support", "compliance", "golden"]], ["Change", ["safe", "offline", "firmware"]]];

// What each tab is for, in one plain sentence under the tabs.
const SAY: Record<string, string> = { overview: "All your devices at a glance: which have a backup, and which need attention.",
  history: "Save a copy of a device's settings, see what changed, and go back to an older copy.",
  security: "Weak passwords, Telnet and old SSH found in the saved copies, and how to fix them.",
  vuln: "Publicly known security holes in the software version each device runs.",
  support: "When the maker stops giving updates for each device.",
  compliance: "Checks the saved copies against a security standard, such as CIS or NIST.",
  golden: "Compares each device with the settings you want them all to have.",
  safe: "Send new settings to devices, with a dry run first and a way back if something goes wrong.",
  offline: "Try a change on the saved copies first. Nothing is sent to a real device.",
  firmware: "Copy a new software version to a device and switch over to it." };

// ---------- Before the first device ----------
const Start = ({ addDevice }) => <div className="px-4" id="ncfBackupStart"><Card className="max-w-xl"><b className="text-base">Start with one device</b>
  <ol className="my-3 space-y-2 text-[13px] list-decimal pl-5"><li>Add a switch, router or firewall.</li><li>Connect to it and sign in.</li><li>Press Back up now. NetConfig saves a copy of its settings here.</li></ol>
  <button type="button" className={pri} id="ncfBackupAdd" onClick={addDevice}>Add device</button></Card></div>;

// ---------- Overview ----------
function Overview({ rows, comp, fw, findings, drift, offGold, vuln, configs, open }) {
  const backed = rows.filter(r => r.last).length, day = rows.filter(r => r.last && r.prev && Date.now() - new Date(r.last.at).getTime() < 864e5).length;
  const high = findings.filter(f => !f.w && f.sev === "high").length, med = findings.filter(f => !f.w && f.sev === "medium").length, acc = findings.filter(f => f.w).length;
  const offLines: number = (Object.values(drift) as any[]).reduce((n: number, x: any) => n + (x ? x.cmp.missing.length + x.cmp.extra.length : 0), 0);
  const devScore = (i) => { const cells = comp.rows.map(r => r.cells[i]).filter(c => c === "pass" || c === "fail"); return cells.length ? Math.round(100 * cells.filter(c => c === "pass").length / cells.length) : null; };
  const Tile = ({ l, n, d, id }) => <Card className="flex-1 min-w-[180px]" id={id}><div className="text-xs" style={{ color: P.muted }}>{l}</div><div className="text-2xl font-bold mt-0.5">{n}</div><div className="text-xs mt-0.5">{d}</div></Card>;
  return <div className="p-4 space-y-3" id="ncfOverview">
    {rows.length > 0 && <AuditReport rows={rows} configs={configs} comp={comp} fw={fw} findings={findings} vuln={vuln} />}
    <div className="grid gap-3" style={{ gridTemplateColumns: "repeat(auto-fit,minmax(200px,1fr))" }}>
      <Tile id="ncfTileBackups" l="Devices backed up" n={<>{backed} <span className="text-base" style={{ color: P.muted }}>of {rows.length}</span></>} d={rows.length - backed ? <span className="text-red-400">{rows.length - backed} never backed up</span> : <span style={{ color: P.muted }}>all of them</span>} />
      <Tile id="ncfTileChanged" l="Changed in the last 24 h" n={day} d={<span style={{ color: P.muted }}>compared with the version before, noise ignored</span>} />
      <Tile id="ncfTileCompliance" l={`Compliance (${(FRAMEWORKS.find(f => f.id === fw) || FRAMEWORKS[0]).name})`} n={comp.score == null ? "—" : `${comp.score}%`} d={<span style={{ color: P.muted }}>{comp.passed} of {comp.total} checks pass</span>} />
      <Tile id="ncfTileSecurity" l="Security findings" n={high + med} d={<><span className="text-red-400">{high} high</span> · <span className="text-amber-300">{med} medium</span>{acc ? ` · ${acc} with workaround` : ""}</>} />
      <Tile id="ncfTileHoles" l="Known holes to fix first" n={vuln.at ? vuln.first.length : "—"} d={<span style={{ color: P.muted }}>{vuln.at ? `${vuln.rows.filter(r => !(r.mark && r.mark.state === "na")).length} listed for these versions` : "not checked yet"}</span>} />
      <Tile id="ncfTileSupport" l="Support has ended" n={vuln.known ? vuln.ended : "—"} d={<span style={{ color: P.muted }}>{vuln.known ? `${vuln.soon} more within a year` : "no dates yet"}</span>} />
      <Tile id="ncfTileGolden" l="Off the golden config" n={offGold} d={<span style={{ color: P.muted }}>{offLines} line{offLines === 1 ? "" : "s"} to fix in total</span>} /></div>
    {!rows.length ? <p className="text-xs" style={{ color: P.muted }}>Add devices first (Devices), then back them up.</p> :
    <Card className="!p-1 overflow-x-auto"><table className="w-full text-xs" id="ncfOverviewTable"><thead><tr><th>Device</th><th>Last backup</th><th>Last change</th><th>Compliance</th><th>Security</th><th>Off golden config</th><th></th></tr></thead>
      <tbody>{rows.map(({ d, last, prev }, i) => { const ch = last && prev ? changes(prev.text, last.text) : null, sc = devScore(i), fs = findings.filter(f => f.device === d.id && !f.w), g = drift[d.id];
        const fh = fs.filter(f => f.sev === "high").length, fm = fs.length - fh;
        return <tr key={d.id} data-ov={d.name}><td><b>{d.name}</b><div className="text-[11px]" style={{ color: P.muted }}>{d.model || d.vendor}{d.firmware ? ` · ${d.firmware}` : ""}</div></td>
          <td>{last ? ago(last.at) : <span className="text-red-400">never</span>}{last && last.by ? <span style={{ color: P.muted }}> · {last.by}</span> : null}</td>
          <td className="font-mono">{!ch ? <span style={{ color: P.muted }}>{last ? "first" : "—"}</span> : ch.added.length + ch.removed.length ? <span className="text-amber-400">+{ch.added.length} −{ch.removed.length}</span> : <span style={{ color: P.muted }}>no change</span>}</td>
          <td>{sc == null ? <span style={{ color: P.muted }}>—</span> : <span className="inline-flex items-center gap-2"><span className="inline-block w-24 h-1.5 rounded-full overflow-hidden" style={{ background: "#232a2e" }}><span className="block h-full" style={{ width: `${sc}%`, background: sc >= 80 ? "#22c55e" : sc >= 60 ? "#f59e0b" : "#ef4444" }} /></span>{sc}%</span>}</td>
          <td>{!last ? <span style={{ color: P.muted }}>—</span> : !fs.length ? <span className="text-emerald-400">0</span> : <>{fh ? <span className="text-red-400">{fh} high</span> : null}{fh && fm ? " · " : ""}{fm ? <span className="text-amber-300">{fm} medium</span> : null}</>}</td>
          <td>{!g ? <span style={{ color: P.muted }}>—</span> : g.cmp.missing.length + g.cmp.extra.length ? <span className="text-amber-400">{g.cmp.missing.length + g.cmp.extra.length} lines</span> : <span className="text-emerald-400">0</span>}</td>
          <td><button type="button" className={btn} onClick={() => open(d.id)}>{last ? "Open" : "Back up"}</button></td></tr>; })}</tbody></table></Card>}
  </div>;
}

// ---------- Security ----------
function Security({ findings, wv, setWv, devices, toSafe }) {
  const [only, setOnly] = useState(""), [form, setForm] = useState(null);
  const list = findings.filter(f => !only || f.device === only);
  const csv = () => download("netconfig-security-findings.csv", ["level,finding,device,line,text,fix,workaround,until"].concat(list.map(f => [f.sev, f.title, f.deviceName, f.line, f.text, f.fix, f.w ? f.w.control : "", f.w ? f.w.until : ""].map(v => `"${String(v).replace(/"/g, '""')}"`).join(","))).join("\n"));
  const saveW = () => { if (!form.control.trim()) return; const rest = wv.filter(w => !(w.device === form.device && w.id === form.id));
    setWv([...rest, { device: form.device, id: form.id, control: form.control.trim(), until: form.until, by: me(), at: new Date().toISOString() }]); setForm(null); };
  const high = list.filter(f => !f.w && f.sev === "high").length, med = list.filter(f => !f.w && f.sev === "medium").length;
  return <div className="p-4 space-y-3" id="ncfSecurity">
    <div className="flex flex-wrap items-center gap-2 text-xs"><Pill s="high">{high} high</Pill><Pill s="medium">{med} medium</Pill><span style={{ color: P.muted }}>· {list.filter(f => f.w).length} with a workaround · secrets are hidden in every line shown</span>
      <span className="flex-1" /><select aria-label="Device" className={`${inpText} !w-48`} value={only} onChange={(e) => setOnly(e.target.value)}><option value="">All devices</option>{devices.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}</select>
      <button type="button" className={btn} onClick={csv}><Download className="w-4 h-4" />Export CSV</button>
      <TicketButton id="ncfSecTicket" disabled={!list.some(f => !f.w)} title={`Network security: ${high} high and ${med} medium findings${only ? ` on ${(devices.find(d => d.id === only) || {}).name}` : ""}`} text={() => { const o = list.filter(f => !f.w); return o.slice(0, 100).map(f => `[${f.sev}] ${f.deviceName}, line ${f.line}: ${f.title}\n  ${f.text}\n  Fix: ${f.fix.replace(/\n/g, " / ")}`).join("\n") + (o.length > 100 ? `\n… and ${o.length - 100} more` : ""); }} /></div>
    {!list.length ? <p className="text-xs" style={{ color: P.muted }}>No weak passwords, Telnet or old SSH found in the newest backups.</p> :
    <Card className="!p-1 overflow-x-auto"><table className="w-full text-xs" id="ncfFindings"><thead><tr><th>Level</th><th>Finding</th><th>Device</th><th>Line (secret hidden) and fix</th><th></th></tr></thead>
      <tbody>{list.map((f, i) => <tr key={`${f.device}-${f.id}-${f.line}-${i}`} data-finding={f.id} data-dev={f.deviceName}><td><Pill s={f.sev} /></td>
        <td><b>{f.title}</b><div style={{ color: P.muted }}>{f.why}</div>{f.w && <div className="mt-1"><span className="px-1.5 rounded text-[10px] font-semibold" style={{ background: "#3b2f0b", color: "#fde68a" }}>workaround</span> <span className="text-amber-300">{f.w.control}{f.w.until ? ` · fix by ${f.w.until}` : ""}{f.w.by ? ` · ${f.w.by}` : ""}</span></div>}</td>
        <td>{f.deviceName}<div style={{ color: P.muted }}>line {f.line}</div></td>
        <td className="font-mono text-[11px]">{f.text}<div className="text-emerald-400 mt-0.5 whitespace-pre-wrap">fix: {f.fix}</div></td>
        <td className="whitespace-nowrap">{!placeholder(f.fix) && f.fix.split("\n").length < 6 && /^[a-z]/.test(f.fix) && !/ e\.g\.|Move|Use|Set|Turn|Keep|Allow|Back up/.test(f.fix) &&
          <button type="button" className={btn} onClick={() => toSafe({ title: `${f.title} · ${f.deviceName}`, devices: [f.device], lines: f.fix })}>Fix with a dry run</button>}
          <button type="button" className={`${btn} ml-1`} data-waive={f.id} onClick={() => setForm({ device: f.device, id: f.id, title: f.title, name: f.deviceName, control: f.w ? f.w.control : "", until: f.w ? f.w.until : "" })}>{f.w ? "Edit workaround" : "Add workaround"}</button></td></tr>)}</tbody></table></Card>}
    {form && <Card className="max-w-2xl" id="ncfWaiver"><b>{form.control ? "Edit the workaround" : "Add a workaround"}</b> <span style={{ color: P.muted }}>· {form.title} · {form.name}</span>
      <div className="grid gap-2 mt-2" style={{ gridTemplateColumns: "1fr 170px" }}><label className="text-xs"><span style={{ color: P.muted }}>What protects it until it is fixed</span><input aria-label="Workaround" className={inpText + " w-full"} value={form.control} placeholder="VTY ACL 10 allows only the NOC subnet" onChange={(e) => setForm({ ...form, control: e.target.value })} /></label>
        <label className="text-xs"><span style={{ color: P.muted }}>Fix by</span><input aria-label="Fix by" type="date" className={inpText + " w-full"} value={form.until} onChange={(e) => setForm({ ...form, until: e.target.value })} /></label></div>
      <p className="text-xs mt-2" style={{ color: P.muted }}>The finding stays listed, marked as accepted until that date, and counts again after it.</p>
      <div className="flex gap-2 mt-2"><button type="button" className={pri} id="ncfWaiverSave" onClick={saveW}>Save</button>{wv.some(w => w.device === form.device && w.id === form.id) && <button type="button" className={btn} onClick={() => { setWv(wv.filter(w => !(w.device === form.device && w.id === form.id))); setForm(null); }}>Remove the workaround</button>}<button type="button" className={btn} onClick={() => setForm(null)}>Cancel</button></div></Card>}
  </div>;
}

// ---------- Compliance ----------
function Compliance({ comp, fw, setFw, dr, own, devices, toSafe }) {
  const [only, setOnly] = useState(""), shown = fw === "stig" && only ? comp.rows.filter(r => r.cells.includes(only)) : comp.rows, manual = comp.rows.reduce((n, r) => n + r.cells.filter(c => c === "manual").length, 0);
  const [sel, setSel] = useState(null), row = comp.rows.find(r => r.control.id === sel) || comp.rows.find(r => r.failing.length) || comp.rows[0];
  const fwOf = FRAMEWORKS.find(f => f.id === fw) || FRAMEWORKS[0], fwName = fwOf.name, skipped = fw === "stig" ? dr.map(d => ({ name: d.name, why: fits(d.vendor, d.text) })).filter(x => x.why) : [];
  const json = () => download("netconfig-compliance.json", JSON.stringify({ framework: fwName, at: new Date().toISOString(), score: comp.score, controls: comp.rows.map(r => ({ control: r.code, title: r.control.title, devices: Object.fromEntries(dr.map((d, i) => [d.name, r.cells[i]])), failing: r.failing, manual: r.manual })) }, null, 2), "application/json");
  const fixLines: string[] = row ? [...new Set<string>(row.failing.flatMap(f => f.fix))].filter(l => !/^Schedule backups|^Move|^Use|^Set the|^Turn|^Keep|^Allow|^Back up/.test(l)) : [];
  return <div className="p-4 space-y-3" id="ncfComplianceTab">
    <div className="flex flex-wrap items-center gap-2 text-xs"><span style={{ color: P.muted }}>Framework</span>{FRAMEWORKS.map(f => <button key={f.id} type="button" data-fw={f.id} className={btn} style={fw === f.id ? { borderColor: "#22c55e" } : undefined} onClick={() => { setFw(f.id); setSel(null); }}>{f.name}</button>)}
      <span className="flex-1" />{fw === "stig" && <select aria-label="Show" className={`${inpText} !w-44`} value={only} onChange={(e) => setOnly(e.target.value)}><option value="">All requirements</option><option value="fail">Not met</option><option value="manual">To look at by hand</option></select>}
      <button type="button" className={btn} onClick={() => download(`netconfig-compliance-${fw}.csv`, reportCsv(fw, dr, own))}><Download className="w-4 h-4" />Report CSV</button><button type="button" className={btn} onClick={json}>JSON</button></div>
    {!comp.rows.length ? <p className="text-xs" style={{ color: P.muted }}>{fw === "own" ? "No rules of your own yet: add them under History › Your own rules." : "Nothing to check yet: back up a device first."}</p> :
    <div className="grid gap-3 xl:grid-cols-[1fr_420px]">
      <Card className="!p-1 overflow-x-auto"><table className="w-full text-xs" id="ncfMatrix"><thead><tr><th>Control</th><th>What is checked</th>{dr.map(d => <th key={d.id} className="text-center text-[10px]">{d.name}</th>)}</tr></thead>
        <tbody>{shown.map(r => <tr key={r.control.id} data-control={r.control.id} className="cursor-pointer" style={row === r ? { background: "#16201b" } : undefined} onClick={() => setSel(r.control.id)}>
          <td className="font-mono text-sky-400 whitespace-nowrap">{r.code}</td><td><b>{r.control.title}</b><div className="text-[11px]" style={{ color: P.muted }}>{r.control.checks}</div></td>
          {r.cells.map((c, i) => <td key={i} className="text-center"><span title={`${dr[i].name}: ${c === "na" ? "does not apply" : c === "manual" ? "look at it by hand" : c}`} data-cell={c} className="inline-block w-6 h-5 rounded" style={{ background: c === "pass" ? "#166534" : c === "fail" ? "#991b1b" : c === "manual" ? "#a16207" : "#262d31" }} /></td>)}</tr>)}</tbody></table>
        <p className="text-[11px] p-2" style={{ color: P.muted }}>{comp.score == null ? "" : `${comp.passed} of ${comp.total} checks pass (${comp.score}%). `}{manual ? `${manual} need a person (amber). ` : ""}{fwOf.about || "Each check runs once and counts for every framework it maps to."} This is a guide for your audit, not a certification.</p>
        {skipped.length > 0 && <p className="text-[11px] px-2 pb-2 text-amber-300" id="ncfStigSkipped">Not checked: {skipped.map(x => `${x.name} (${x.why.replace(/\.$/, "")})`).join("; ")}.</p>}</Card>
      {row && <Card id="ncfControl" className="self-start xl:sticky xl:top-2"><div className="text-[11px]" style={{ color: P.muted }}>{Object.entries(row.control.map).map(([k, v]) => `${(FRAMEWORKS.find(f => f.id === k) || { name: k }).name.split(" ")[0]} ${v}`).join(" · ")}</div>
        <div className="text-base font-bold mt-1">{row.control.title}</div><div className="text-xs mt-1">{row.failing.length ? <>Fails on <b>{row.failing.length} of {row.cells.filter(c => c === "pass" || c === "fail").length}</b> device{row.cells.filter(c => c === "pass" || c === "fail").length === 1 ? "" : "s"}.</> : row.cells.includes("pass") ? <span className="text-emerald-400">Passes on every device the config can answer for.</span> : row.cells.includes("manual") ? <span className="text-amber-300">The config alone can't answer this one.</span> : <span style={{ color: P.muted }}>Does not apply to these devices.</span>}</div>
        {(row.manual || []).length > 0 && <div className="text-xs mt-2" id="ncfManual"><div className="text-amber-300">Look at it by hand</div>{row.manual.map(m => <div key={m.device} className="mt-1"><b>{m.device}</b>: {m.lines.join("; ")}</div>)}</div>}
        {row.failing.length > 0 && <><table className="w-full text-xs mt-2"><tbody>{row.failing.map(f => <tr key={f.device}><td className="align-top font-semibold w-28">{f.device}</td><td className="font-mono text-[11px]">{f.lines.map((l, i) => <div key={i}>{l}</div>)}</td></tr>)}</tbody></table>
          <div className="text-xs mt-2" style={{ color: P.muted }}>Fix</div><Code>{[...new Set<string>(row.failing.flatMap(f => f.fix).map((x: string) => x.replace(/\s+$/, "")))].join("\n")}</Code>
          {fixLines.length > 0 && <button type="button" className={`${pri} mt-2`} id="ncfFixControl" onClick={() => toSafe({ title: `${row.code} ${row.control.title}`, devices: row.failing.map(f => (devices.find(d => d.name === f.device) || {}).id).filter(Boolean), lines: fixLines.join("\n") })}>Fix {row.failing.length === 1 ? "it" : `all ${row.failing.length}`} with a dry run</button>}
          <p className="text-[11px] mt-2" style={{ color: P.muted }}>Opens Safe change with these devices and the fix lines. Lines with &lt;…&gt; need your values first. Nothing is sent before you check the dry run.</p>
          <div className="flex flex-wrap items-center gap-1 mt-2"><TicketButton key={row.control.id} id="ncfCompTicket" title={`${fwName} ${row.code}: ${row.control.title}`} text={() => row.failing.map(f => `${f.device}: ${f.lines.join("; ")}`).join("\n") + `\n\nFix:\n${[...new Set(row.failing.flatMap(f => f.fix))].join("\n")}`} /></div></>}</Card>}</div>}
  </div>;
}

// ---------- Golden config ----------
function GoldenTab({ devices, rows, gold, setGold, use, setUse, drift, toSafe }) {
  const [gid, setGid] = useState(gold[0] ? gold[0].id : ""), G = gold.find(g => g.id === gid) || gold[0], [dev, setDev] = useState("");
  const users = devices.filter(d => use[d.id] && use[d.id].golden === (G && G.id)), D = devices.find(d => d.id === dev) || users[0];
  const fl = G ? fieldsOf(G.text).filter(f => f.name !== "hostname") : [];
  const upd = (p) => setGold(gold.map(g => g.id === G.id ? { ...g, ...p } : g));
  const setVal = (d, k, v) => setUse({ ...use, [d.id]: { golden: G.id, values: { ...((use[d.id] || {}).values || {}), [k]: v } } });
  const toggle = (d, on) => { const u = { ...use }; if (on) u[d.id] = { golden: G.id, values: (use[d.id] || {}).values || {} }; else delete u[d.id]; setUse(u); };
  const x = D ? drift[D.id] : null, vals = D && use[D.id] ? { hostname: D.name, ...use[D.id].values } : {}, errs = D && G ? checkValues(G.text, vals) : [];
  if (!G) return <div className="p-4"><button type="button" className={pri} onClick={() => setGold([St.STARTER])}>Start with an example golden config</button></div>;
  return <div className="p-4 grid gap-3 xl:grid-cols-[420px_1fr]" id="ncfGolden">
    <Card><div className="flex gap-2 items-center"><select aria-label="Golden config" className={`${inpText} flex-1`} value={G.id} onChange={(e) => setGid(e.target.value)}>{gold.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}</select>
      <button type="button" className={btn} onClick={() => { const g = { id: newId(), name: "New golden config", vendor: "ios", text: "", allow: [] }; setGold([...gold, g]); setGid(g.id); }}>New</button></div>
      <div className="grid grid-cols-2 gap-2 mt-2"><input aria-label="Name" className={inpText} value={G.name} onChange={(e) => upd({ name: e.target.value })} />
        <select aria-label="Vendor" className={inpText} value={G.vendor} onChange={(e) => upd({ vendor: e.target.value })}>{Object.keys(SHOWCFG).map(v => <option key={v} value={v}>{v}</option>)}</select></div>
      <textarea aria-label="Golden config template" id="ncfGoldenText" className="nc2-in w-full h-64 rounded-md p-2 text-[11px] font-mono mt-2" value={G.text} onChange={(e) => upd({ text: e.target.value })} />
      <p className="text-[11px]" style={{ color: P.muted }}>{"{{ name }}"} puts in a value, {"{% if x %}…{% endif %}"} and {"{% for p in ports %}…{% endfor %}"} choose and repeat lines, {"{# vlan: vlan, ntp: ip #}"} says what each value must be. Only the sections written here are compared.</p>
      <label className="text-xs block mt-2"><span style={{ color: P.muted }}>Lines allowed to differ (one regular expression a line)</span><textarea aria-label="Allowed lines" className="nc2-in w-full h-12 rounded-md p-2 text-[11px] font-mono" value={(G.allow || []).join("\n")} onChange={(e) => upd({ allow: e.target.value.split("\n").filter(Boolean) })} /></label>
      <div className="text-xs mt-2" style={{ color: P.muted }}>Devices using it</div>
      <div className="space-y-1 mt-1 max-h-60 overflow-y-auto">{devices.filter(d => d.vendor === G.vendor || use[d.id]).map(d => { const on = !!(use[d.id] && use[d.id].golden === G.id); return <div key={d.id} className="text-xs" data-gdev={d.name}>
        <label className="flex items-center gap-1"><input type="checkbox" checked={on} onChange={(e) => toggle(d, e.target.checked)} /><b>{d.name}</b><button type="button" className="underline ml-auto" onClick={() => setDev(d.id)}>compare</button></label>
        {on && fl.length > 0 && <div className="grid grid-cols-2 gap-1 pl-5 mt-1">{fl.map(f => <input key={f.name} aria-label={`${d.name} ${f.name}`} className={inpWide} placeholder={`${f.name} (${f.type})`} value={(use[d.id].values || {})[f.name] || ""} onChange={(e) => setVal(d, f.name, e.target.value)} />)}</div>}</div>; })}</div></Card>
    <div className="space-y-3">{!D ? <Card><p className="text-xs" style={{ color: P.muted }}>Tick the devices that should follow this golden config, fill in their values, and they are compared with their newest backup.</p></Card> : <>
      <div className="flex items-center gap-2"><b className="text-sm">{D.name} against {G.name}</b>{x && <><span className="px-1.5 rounded text-[10px] font-semibold" style={{ background: x.cmp.missing.length + x.cmp.extra.length ? "#713f12" : "#14532d", color: x.cmp.missing.length + x.cmp.extra.length ? "#fde68a" : "#bbf7d0" }}>{x.cmp.missing.length + x.cmp.extra.length} lines off</span><span className="text-xs" style={{ color: P.muted }}>{x.cmp.same}% the same</span></>}</div>
      {errs.length > 0 && <p className="text-xs text-amber-300" id="ncfGoldenErrs">{errs.join(" ")}</p>}
      {!rows.find(r => r.d.id === D.id)?.last ? <p className="text-xs" style={{ color: P.muted }}>{D.name} has no backup yet.</p> : !x ? <p className="text-xs text-amber-300">{render(G.text, vals).error || "Tick the device to use this golden config."}</p> : <>
        <div className="grid gap-3 md:grid-cols-2"><Card><div className="text-xs mb-1" style={{ color: P.muted }}>Missing on the device</div><Code id="ncfMissing">{x.cmp.missing.length ? x.cmp.missing.map(m => `+ ${m.section ? " " : ""}${m.line}`).join("\n") : "nothing"}</Code></Card>
          <Card><div className="text-xs mb-1" style={{ color: P.muted }}>On the device, not in the golden config</div><Code id="ncfExtra">{x.cmp.extra.length ? x.cmp.extra.map(m => `- ${m.section ? " " : ""}${m.line}`).join("\n") : "nothing"}</Code></Card></div>
        {x.cmp.fix.length > 0 && <Card><div className="text-xs mb-1" style={{ color: P.muted }}>Fix lines</div><Code id="ncfGoldenFix">{hideSecrets(x.cmp.fix.join("\n")).text}</Code>
          <button type="button" className={`${pri} mt-2`} id="ncfGoldenSafe" onClick={() => toSafe({ title: `${D.name} to ${G.name}`, devices: [D.id], lines: x.cmp.fix.join("\n") })}>Send the fix with a dry run</button></Card>}</>}
      <Card className="!p-1"><table className="w-full text-xs" id="ncfGoldenUsers"><thead><tr><th>Device using this golden config</th><th>Off</th><th>Same</th></tr></thead><tbody>{users.map(d => { const y = drift[d.id]; return <tr key={d.id} className="cursor-pointer" onClick={() => setDev(d.id)}><td>{d.name}</td>
        <td>{y ? (y.cmp.missing.length + y.cmp.extra.length ? <span className="text-amber-400">{y.cmp.missing.length + y.cmp.extra.length} lines</span> : <span className="text-emerald-400">0</span>) : "—"}</td><td>{y ? `${y.cmp.same}%` : "—"}</td></tr>; })}</tbody></table></Card></>}</div>
  </div>;
}

// ---------- Safe change ----------
type Step = { dev: string; name: string; step: string; state: "ok" | "run" | "fail" | "wait"; text: string };
function Safe({ devices, configs, live, setNote, preset }) {
  const LV = live();
  const [pick, setPick] = useState<string[]>([]), [lines, setLines] = useState(""), [title, setTitle] = useState(""), [canary, setCanary] = useState(""), [batch, setBatch] = useState(1), [mins, setMins] = useState(5);
  const [reason, setReason] = useState(""), [check, setCheck] = useState(""), [steps, setSteps] = useState<Step[]>([]), [running, setRunning] = useState(false), [ask, setAsk] = useState(false), [who, setWho] = useState(""), [pin, setPin] = useState(""), [err, setErr] = useState("");
  const stop = useRef(false), [ticket, setTicket] = useState<Made | null>(null), told = useRef<Step[]>([]);
  useEffect(() => { if (!preset) return; setTicket(null); setPick(preset.devices); setLines(preset.lines); setTitle(preset.title); setCanary(preset.devices[0] || ""); setSteps([]); setAsk(false); }, [preset && preset.at]);
  const chosen = devices.filter(d => pick.includes(d.id)), first = chosen.find(d => d.id === canary) || chosen[0];
  const P1 = first ? plan(first.vendor, lines, mins, check ? check.split("\n") : undefined) : null;
  const noSession = chosen.filter(d => !sessionFor(LV, d));
  const log = (s: Step) => { const k = told.current.findIndex(y => y.dev === s.dev && y.step === s.step); if (k < 0) told.current.push(s); else told.current[k] = s; return setSteps(x => { const i = x.findIndex(y => y.dev === s.dev && y.step === s.step); if (i < 0) return [...x, s]; const n = x.slice(); n[i] = s; return n; }); };
  const appr = approvalPrefs();
  const start = async () => { setErr("");
    if (!chosen.length || !lines.trim()) return setErr("Choose the devices and write the change first.");
    if (!reason.trim()) return setErr("Write the reason or ticket number: it goes to the audit log with the change.");
    if (noSession.length) return setErr(`Connect to ${noSession.map(d => d.name).join(", ")} first (a session at its management IP or with its name).`);
    let by = me(); if (appr.mode === "second") { if (!who.trim() || who.trim().toLowerCase() === String(me()).toLowerCase()) return setErr("A second person types their name and the approval PIN.");
      if (!appr.hash || (await pinHash(pin, appr.salt)) !== appr.hash) return setErr("That approval PIN isn't right."); by = who.trim(); }
    setAsk(false); setRunning(true); setSteps([]); told.current = []; stop.current = false; const D = desktop();
    const audit = (d, text) => { if (D && D.audit) D.audit.add({ kind: "change", session: "Safe change", host: d.ip || d.name, proto: "", via: "safe change", text: `${text} · reason: ${reason.trim()} · approved by ${by}` }); };
    const read = async (c, d) => { const [pg, show] = SHOWCFG[d.vendor] || SHOWCFG.ios; if (pg) await runCmd(c, pg, 600, 5000); let out = await runCmd(c, show, 2500, 120000);
      const ls = out.split("\n"); if (ls.length && ls[0].includes(show.slice(0, 12))) ls.shift(); if (ls.length && /[#>$\]]\s*$/.test(ls[ls.length - 1])) ls.pop(); return ls.join("\n").trim(); };
    const one = async (d) => { const c = (sessionFor(live(), d) || [])[1]; const p = plan(d.vendor, lines, mins, check ? check.split("\n") : undefined); const L = (s, state, text) => log({ dev: d.id, name: d.name, step: s, state, text });
      if (!c) { L("Session", "fail", "No connected session."); return false; }
      L("Back up first", "run", "Reading the config…"); const before = C.clean(await read(c, d));
      if (!before) { L("Back up first", "fail", "The device sent no config back: nothing was changed."); return false; }
      const vs = configs.filter(x => x.device === d.id).sort((a, b) => String(b.at).localeCompare(String(a.at))), h = await C.hash(before);
      if (!vs[0] || vs[0].hash !== h) await put(COL.configs, newId(), { device: d.id, hotel: d.hotel, at: new Date().toISOString(), by: me(), text: before.slice(0, 200000), hash: h, lines: before.split("\n").length, why: "before safe change" }, `NetConfig backup ${d.name}`);
      L("Back up first", "ok", `Kept as the version to go back to (${before.split("\n").length} lines).`);
      if (stop.current) { L("Stopped", "fail", "Stopped before sending anything."); return false; }
      L("Send the change", "run", p.timer ? p.note : "Sending…"); let out = "";
      for (const l of [...p.open, ...p.body, ...p.close]) { out += await runCmd(c, l, 700, 30000); if (ERR.test(out)) break; }
      const failed = (why) => { L("Send the change", "fail", why); };
      const goBack = async (why) => { failed(why); L("Go back", "run", p.timer ? "Going back now…" : "Sending the lines that undo the change…");
        if (p.timer) { for (const l of p.revertNow) await runCmd(c, l, 1500, 30000); L("Go back", "ok", `Went back with ${p.revertNow.join(" / ")}.`); audit(d, `${title || "change"}: failed (${why}); went back`); return false; }
        const now = C.clean(await read(c, d)), r = cfgRollback(d.vendor, now, before);
        if (!r.ok || !r.lines.length) { L("Go back", r.ok ? "ok" : "fail", r.ok ? "Nothing to undo." : r.message); audit(d, `${title || "change"}: failed (${why})`); return false; }
        for (const l of [...p.open, ...r.lines.filter(x => !/^(configure terminal|system-view|end|return)$/.test(x.trim())), ...p.close]) await runCmd(c, l, 1000, 30000);
        L("Go back", "ok", `${r.removed + r.added} line${r.removed + r.added === 1 ? "" : "s"} undone.`); audit(d, `${title || "change"}: failed (${why}); undone`); return false; };
      if (ERR.test(out)) return goBack(`The device refused a line: ${(out.match(ERR) || [""])[0].trim()}`);
      L("Send the change", "ok", `${p.body.length} line${p.body.length === 1 ? "" : "s"} sent.`);
      L("Check it still answers", "run", p.check.join(" · ")); let ck = "";
      for (const l of p.check) ck += await runCmd(c, l, 1500, 30000);
      const alive = !c.live || c.live();
      if (!alive) { L("Check it still answers", "fail", p.timer ? `The session dropped: the device goes back by itself within ${mins} minutes.` : "The session dropped. Reconnect and check the device: it has no revert timer."); audit(d, `${title || "change"}: session dropped after the change`); return false; }
      if (ERR.test(ck) || !ck.trim()) return goBack(!ck.trim() ? "No answer to the check." : "The check command failed.");
      if (stop.current) return goBack("Stopped by you.");
      L("Check it still answers", "ok", "The device answers.");
      for (const l of [...p.confirm, ...(p.save ? p.save.split("\n") : [])]) await runCmd(c, l, 1500, 60000);
      L("Confirm and save", "ok", [...p.confirm, p.save].filter(Boolean).join(" · ") || "Done."); audit(d, `${title || "change"}: ${p.body.length} lines, checked and confirmed`); return true; };
    try { for (const wave of waves(chosen, first, batch)) { const ok = await Promise.all(wave.map(one)); if (ok.some(x => !x) || stop.current) { setNote("Safe change stopped: the devices after this one were not changed."); break; } } }
    finally { setRunning(false);
      // The ticket made here gets the result, unless its number was taken out of the reason.
      if (ticket && reason.includes(ticket.key)) { const w = { ok: "done", fail: "FAILED", run: "not finished", wait: "waiting" }; ticketNote(ticket, `NetConfig safe change, ${new Date().toLocaleString("en-GB")}, by ${me()}, approved by ${by}\n${told.current.map(x => `${x.name} · ${x.step}: ${w[x.state]}. ${x.text}`).join("\n")}`)
        .then((r) => setNote(r && r.ok ? `The result is on ${ticket.key}.` : `The result couldn't be written on ${ticket.key}: ${(r && r.message) || "no answer"}`)).catch(() => {}); } } };
  const icon = (s) => s === "ok" ? "✓" : s === "fail" ? "✕" : s === "run" ? "…" : "○";
  return <div className="p-4 grid gap-3 xl:grid-cols-[1fr_480px]" id="ncfSafe">
    <Card><div className="flex items-center gap-2"><b className="text-sm">Safe change</b>{title && <span className="text-xs" style={{ color: P.muted }}>{title}</span>}</div>
      <div className="text-xs mt-2" style={{ color: P.muted }}>Devices</div>
      <div className="flex flex-wrap gap-2 mt-1 text-xs">{devices.map(d => <label key={d.id} className="flex items-center gap-1" data-sdev={d.name}><input type="checkbox" checked={pick.includes(d.id)} onChange={(e) => setPick(e.target.checked ? [...pick, d.id] : pick.filter(x => x !== d.id))} />{d.name}{!sessionFor(LV, d) && <span style={{ color: P.muted }}>(not connected)</span>}</label>)}</div>
      <div className="grid gap-2 mt-3" style={{ gridTemplateColumns: "1fr 140px 170px" }}>
        <label className="text-xs"><span style={{ color: P.muted }}>Canary first</span><select aria-label="Canary" className={inpText + " w-full"} value={first ? first.id : ""} onChange={(e) => setCanary(e.target.value)}>{chosen.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}</select></label>
        <label className="text-xs"><span style={{ color: P.muted }}>Then, at a time</span><input aria-label="Batch size" type="number" min={1} max={20} className={inpText + " w-full"} value={batch} onChange={(e) => setBatch(+e.target.value || 1)} /></label>
        <label className="text-xs"><span style={{ color: P.muted }}>Go back by itself after (min)</span><input aria-label="Revert minutes" type="number" min={1} max={120} className={inpText + " w-full"} value={mins} onChange={(e) => setMins(+e.target.value || 5)} /></label></div>
      <label className="text-xs block mt-3"><span style={{ color: P.muted }}>Reason or ticket (written to the audit log)</span><input aria-label="Reason" id="ncfSafeReason" className={inpText + " w-full"} value={reason} placeholder="CHG-2291 · close Telnet on VTY lines" onChange={(e) => setReason(e.target.value)} /></label>
      <div className="flex flex-wrap items-center gap-1 mt-1"><TicketButton id="ncfSafeTicket" disabled={!chosen.length || !lines.trim()} title={title || `Network change on ${chosen.length} device${chosen.length === 1 ? "" : "s"}`} text={() => `Devices: ${chosen.map(d => `${d.name}${d.ip ? ` (${d.ip})` : ""}`).join(", ")}\nFirst: ${first ? first.name : ""}, then ${batch} at a time\nGoes back by itself after ${mins} minutes where the device can\n\nChange:\n${lines}\n\nCheck after:\n${check || (P1 ? P1.check.join("\n") : "")}`}
        after={(t) => { setTicket(t); setReason(r => (r.trim() ? `${t.key} · ${r}` : `${t.key} · ${title || "network change"}`)); }} /></div>
      <label className="text-xs block mt-3"><span style={{ color: P.muted }}>The change (config lines, without conf t / end)</span><textarea aria-label="Change" id="ncfSafeLines" className="nc2-in w-full h-32 rounded-md p-2 text-[11px] font-mono" value={lines} onChange={(e) => setLines(e.target.value)} /></label>
      <label className="text-xs block mt-2"><span style={{ color: P.muted }}>Check after (one command a line; empty = the vendor's interface list)</span><textarea aria-label="Check commands" className="nc2-in w-full h-12 rounded-md p-2 text-[11px] font-mono" value={check} placeholder={P1 ? P1.check.join("\n") : ""} onChange={(e) => setCheck(e.target.value)} /></label>
      {P1 && <><div className="text-xs mt-3" style={{ color: P.muted }}>Dry run · {first.name}</div><Code id="ncfSafeDry">{hideSecrets(script(P1).join("\n")).text}</Code>
        <div className="rounded-md p-2 text-xs mt-2" style={{ borderLeft: "3px solid #22c55e", background: "#12201a", color: "#cfe9d8" }}>{P1.note}</div></>}</Card>
    <Card><b className="text-sm">Progress</b>
      {!steps.length && !running && <p className="text-xs mt-2" style={{ color: P.muted }}>Each device: back up first, send the change, check it still answers, then confirm and save. The canary goes alone; the rest follow {batch === 1 ? "one at a time" : `${batch} at a time`} and stop at the first failure.</p>}
      <div className="mt-2 space-y-1" id="ncfSafeSteps">{steps.map((s, i) => <div key={i} className="flex gap-2 text-xs" data-step={s.step} data-state={s.state}><span className="w-5 h-5 rounded-full grid place-items-center flex-none text-[11px] font-bold" style={{ background: s.state === "ok" ? "#14532d" : s.state === "fail" ? "#7f1d1d" : "#1e3a5f", color: "#e6e8ea" }}>{icon(s.state)}</span>
        <div><b>{s.name} · {s.step}</b><div style={{ color: P.muted }}>{s.text}</div></div></div>)}</div>
      {err && <p className="text-xs text-red-400 mt-2" id="ncfSafeErr">{err}</p>}
      <div className="flex gap-2 mt-3">{!running ? (!ask ? <button type="button" className={pri} id="ncfSafeStart" disabled={!chosen.length || !lines.trim()} title={!chosen.length ? "Tick a connected device first" : !lines.trim() ? "Write the change first" : undefined} onClick={() => { setErr(""); setAsk(true); }}><Play className="w-4 h-4" />Start the safe change</button> :
        <div className="space-y-2 w-full text-xs"><p>Change <b>{chosen.length}</b> device{chosen.length === 1 ? "" : "s"}, {first.name} first?</p>
          {appr.mode === "second" && <div className="flex gap-2"><input aria-label="Second person" className={inpText} placeholder="Second person's name" value={who} onChange={(e) => setWho(e.target.value)} /><input aria-label="Approval PIN" type="password" className={inpText} placeholder="Approval PIN" value={pin} onChange={(e) => setPin(e.target.value)} /></div>}
          <div className="flex gap-2"><button type="button" className={pri} id="ncfSafeGo" onClick={start}>Yes, start</button><button type="button" className={btn} onClick={() => setAsk(false)}>Cancel</button></div></div>)
        : <button type="button" className={btn} id="ncfSafeStop" style={{ borderColor: "#7c2d12", color: "#fdba74" }} onClick={() => { stop.current = true; }}><Square className="w-4 h-4" />Stop and go back</button>}</div></Card>
  </div>;
}
