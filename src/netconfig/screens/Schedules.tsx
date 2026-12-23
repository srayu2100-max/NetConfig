// Schedules and alerts (roadmap engine E1 and Must 1, 21 Dec 2026): the jobs that run by themselves (scheduled config
// backups here, and the jobs other parts of NetConfig add: rescans, checks), keeping NetConfig running in the tray, and
// where alerts go: email, a webhook, Slack, Microsoft Teams, Telegram, Discord, LINE and ntfy. The jobs run in the
// desktop app (electron/scheduler.js); this screen only sets them up and shows what they did.
import { useEffect, useState } from "react";
import { Play, Pause, Trash2, Pencil, Plus, Bell, Send, CalendarClock, Save, X, KeyRound } from "lucide-react";
import { desktop } from "../../lib/desktop";
import * as C from "../nc";
import { P, btn, btnSm, pri, inpText } from "../theme";
import { ago } from "../shared";

const inp = `${inpText} !w-full`;
const SEV = [["info", "Info and up"], ["warning", "Warnings and critical"], ["critical", "Critical only"]];
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
// What each channel needs, in the person's words, and where to find it.
const HELP: Record<string, [string, [string, string, string][]]> = {
  email: ["Your mail server sends the alert. Gmail and Microsoft 365 need an app password.", [["host", "Mail server", "smtp.gmail.com"], ["port", "Port", "587"], ["user", "Sign in as", "alerts@example.com"], ["from", "From (if not the same)", ""], ["to", "Send to (commas between)", "noc@example.com, me@example.com"]]],
  webhook: ["Any address that takes a JSON POST: { app, computer, at, source, severity, title, body, link, key }.", []],
  slack: ["Slack › Apps › Incoming Webhooks › Add to a channel, then copy the Webhook URL.", []],
  teams: ["Teams › the channel › ⋯ › Workflows › \"Send webhook alerts to a channel\", then copy the address it gives.", []],
  telegram: ["Make a bot with @BotFather (it gives the token), add it to the chat, and type the chat ID (a group's starts with -100).", [["chatId", "Chat ID", "-1001234567890"]]],
  discord: ["The channel › Edit › Integrations › Webhooks › New webhook › Copy Webhook URL.", []],
  line: ["LINE Notify has ended, so this uses a LINE Official Account: LINE Developers › your channel › Messaging API › Channel access token. Send to a user, group or room ID.", [["to", "Send to (user, group or room ID)", "U1234… or C1234…"]]],
  ntfy: ["Install the ntfy app and subscribe to the topic. Your own ntfy server works too; a token only if it asks for one.", [["server", "Server", "https://ntfy.sh"], ["topic", "Topic", "netconfig-alerts-7f3k"]]],
};
const SECRET: Record<string, string> = { email: "Password", webhook: "Webhook address", slack: "Webhook URL", teams: "Workflows webhook address", telegram: "Bot token", discord: "Webhook URL", line: "Channel access token", ntfy: "Access token (optional)" };

export function Schedules({ devices, sessions, vault, vkey, setNote }) {
  const D = desktop(), sch = D && D.scheduler, al = D && D.alerts;
  const [jobs, setJobs] = useState<any[]>([]), [bg, setBg] = useState<any>(null), [edit, setEdit] = useState<any>(null), [open, setOpen] = useState<string>("");
  const refresh = () => sch && sch.list().then((r) => r && r.ok && setJobs(r.jobs || [])).catch(() => {});
  useEffect(() => { if (!sch) return; refresh(); sch.background().then(setBg).catch(() => {}); return sch.onEvent(() => refresh()); }, []);
  if (!sch) return <div className="p-4 text-xs space-y-2" id="ncfSchedules"><h2 className="font-bold text-sm">Schedules and alerts</h2>
    <p style={{ color: P.muted }}>Jobs that run by themselves (scheduled config backups, rescans) and alerts to email, Slack, Teams, Telegram, Discord, LINE, ntfy or a webhook need the NetConfig desktop app: a web page stops when its tab closes and can't sign in to devices.</p></div>;
  const setBack = async (o) => { const r = await sch.setBackground(o); if (r && r.ok) setBg(r); };
  const act = async (j, what) => {
    if (what === "run") { setNote(`${j.name}: running…`); const r = await sch.runNow(j.id); setNote(`${j.name}: ${r.ok ? "" : "FAILED: "}${r.summary}`); }
    if (what === "pause") await sch.save({ id: j.id, kind: j.kind, enabled: !j.enabled });
    if (what === "delete") { if (!window.confirm(`Delete the scheduled job "${j.name}"?`)) return; await sch.remove(j.id); }
    refresh(); };
  return <div className="p-4 space-y-4 text-xs" id="ncfSchedules">
    <div className="flex flex-wrap items-center gap-2"><h2 className="font-bold text-sm">Schedules and alerts</h2><span style={{ color: P.muted }}>Jobs that run by themselves, and where their alerts go.</span></div>
    <div className="rounded-md p-3 space-y-1" style={{ background: P.inp, border: `1px solid ${P.line}` }} id="ncfBackground">
      <label className="flex items-center gap-2"><input type="checkbox" id="ncfBgKeep" checked={!!(bg && bg.keep)} onChange={(e) => setBack({ keep: e.target.checked })} /><b>Keep running in the background</b>
        <span style={{ color: P.muted }}>Closing the window keeps NetConfig in the tray (the menu bar on a Mac), so jobs and alerts go on. Quit is in the tray menu.</span></label>
      {bg && bg.loginSupported && <label className="flex items-center gap-2"><input type="checkbox" checked={!!bg.atLogin} disabled={!bg.keep} onChange={(e) => setBack({ atLogin: e.target.checked })} />Start with the computer, in the tray</label>}
      {bg && !bg.keep && jobs.some((j) => j.enabled) && <p className="text-amber-300">The jobs below only run while the NetConfig window is open.</p>}</div>

    <section className="space-y-2"><div className="flex items-center gap-2"><CalendarClock className="w-4 h-4" /><b className="text-sm">Scheduled jobs</b>
      <button type="button" id="ncfNewBackupJob" className={pri} onClick={() => setEdit({})}><Plus className="w-3.5 h-3.5" />Schedule config backups</button></div>
      {edit && <BackupJob job={edit} devices={devices} sessions={sessions} vault={vault} vkey={vkey} setNote={setNote} onClose={(saved) => { setEdit(null); if (saved) refresh(); }} />}
      {!jobs.length ? <p style={{ color: P.muted }}>No jobs yet. Schedule config backups to keep a version of every device each night and hear when one changes.</p> :
      <table className="w-full" id="ncfJobs"><thead><tr className="text-left" style={{ color: P.muted }}><th>Job</th><th>Kind</th><th>When</th><th>Last run</th><th>Result</th><th>Next</th><th></th></tr></thead>
        <tbody>{jobs.map((j) => [<tr key={j.id} data-job={j.name} className="align-top">
          <td className="font-semibold"><button type="button" className="underline" onClick={() => setOpen(open === j.id ? "" : j.id)}>{j.name}</button>{!j.enabled && <span className="ml-1 px-1 rounded bg-slate-700 text-[10px]">paused</span>}</td>
          <td>{j.label}{!j.available && <span className="text-amber-300"> (not in this version)</span>}</td><td>{j.when}</td>
          <td>{j.running ? <span className="text-amber-300">running…</span> : j.lastRun ? ago(j.lastRun) : "never"}</td>
          <td className={j.lastRun ? (j.lastOk ? "text-emerald-400" : "text-red-400") : ""}>{j.lastSummary || "—"}</td>
          <td>{j.enabled ? new Date(j.nextRun).toLocaleString() : "—"}</td>
          <td className="whitespace-nowrap space-x-1"><button type="button" className={btnSm} disabled={j.running || !j.available} onClick={() => act(j, "run")} title="Run it now"><Play className="w-3 h-3" />Run now</button>
            <button type="button" className={btnSm} onClick={() => act(j, "pause")}>{j.enabled ? <><Pause className="w-3 h-3" />Pause</> : <><Play className="w-3 h-3" />Resume</>}</button>
            {j.kind === "config-backup" && <button type="button" className={btnSm} aria-label={`Change ${j.name}`} onClick={() => setEdit(j)}><Pencil className="w-3 h-3" /></button>}
            <button type="button" className={btnSm} aria-label={`Delete ${j.name}`} onClick={() => act(j, "delete")}><Trash2 className="w-3 h-3" /></button></td></tr>,
          open === j.id && <tr key={`${j.id}-h`}><td colSpan={7}><div className="rounded p-2 space-y-1 max-h-72 overflow-y-auto" style={{ background: P.bg, border: `1px solid ${P.line}` }}>
            {!(j.runs || []).length && <span style={{ color: P.muted }}>It hasn't run yet.</span>}
            {(j.runs || []).map((r, i) => <details key={i}><summary className="cursor-pointer"><span className={r.ok ? "text-emerald-400" : "text-red-400"}>{r.ok ? "✓" : "✗"}</span> {new Date(r.at).toLocaleString()} · {r.why} · {(r.ms / 1000).toFixed(1)} s · {r.summary}</summary>
              <pre className="mono text-[11px] whitespace-pre-wrap pl-4">{(r.log || []).join("\n")}</pre></details>)}</div></td></tr>])}</tbody></table>}
    </section>
    {al && <Alerts al={al} setNote={setNote} />}
  </div>;
}

// ---------- a scheduled config backup ----------
function BackupJob({ job, devices, sessions, vault, vkey, setNote, onClose }) {
  const sch = desktop().scheduler, P0 = job.params || {}, had = new Set(job.secretNames || []);
  const sessFor = (d) => (sessions || []).find((s) => (s.proto === "ssh" || s.proto === "telnet") && d.ip && s.host === d.ip) || (sessions || []).find((s) => (s.proto === "ssh" || s.proto === "telnet") && s.name === d.name);
  const start = () => { const out = {}; for (const t of P0.targets || []) out[t.device] = { ...t, on: true }; return out; };
  const [name, setName] = useState(job.name || "Nightly config backup"), [mode, setMode] = useState(job.everyMinutes ? "every" : "daily"), [at, setAt] = useState(job.dailyAt || "02:00"), [days, setDays] = useState<number[]>(job.days || []);
  const [hours, setHours] = useState(job.everyMinutes ? String(job.everyMinutes / 60) : "6"), [keep, setKeep] = useState(String(P0.keep || 50)), [aChange, setAChange] = useState(P0.alertChange !== false), [aFail, setAFail] = useState(P0.alertFail !== false);
  const [t, setT] = useState<Record<string, any>>(start), [pw, setPw] = useState<Record<string, string>>({}), [busy, setBusy] = useState(false), [err, setErr] = useState("");
  const usable = (devices || []).filter((d) => d.ip && !["unifi", "meraki", "instanton", "omada", "other"].includes(d.vendor));
  const row = (d) => t[d.id] || (() => { const s = sessFor(d); return { device: d.id, name: d.name, hotel: d.hotel || 0, vendor: d.vendor, host: d.ip, proto: s ? s.proto : "ssh", port: s ? s.port : 22, user: s ? s.user || "" : "", auth: s ? s.auth || "password" : "password", keyPath: s ? s.keyPath || "" : "", oldSsh: s ? s.oldSsh !== false : true, cred: s ? s.cred : "", on: false }; })();
  const setR = (d, k, v) => setT({ ...t, [d.id]: { ...row(d), [k]: v } });
  // The password from the vault, when the device's session keeps one there and the vault is open.
  const fromVault = async (d) => { const r = row(d), item = r.cred && vault && (vault.items || {})[r.cred]; if (!item) return setNote(`${d.name}'s session has no password in the vault.`); if (!vkey) return setNote("Unlock the vault first (Vault).");
    try { const p = await C.open(vkey, item); setPw({ ...pw, [`pw:${d.id}`]: p }); setNote(`${d.name}: the vault password is filled in.`); } catch (e) { setNote("That password couldn't be read."); } };
  const saveJob = async () => {
    setErr(""); const targets = usable.map(row).filter((r) => r.on).map(({ on, cred, ...r }) => ({ ...r, port: +r.port || (r.proto === "telnet" ? 23 : 22) }));
    if (!targets.length) return setErr("Choose at least one device.");
    const miss = targets.filter((r) => r.auth === "password" && !pw[`pw:${r.device}`] && !had.has(`pw:${r.device}`)).map((r) => r.name);
    if (miss.length) return setErr(`Type the password for ${miss.join(", ")} (or Fill from the vault).`);
    if (mode === "every" && !(+hours > 0)) return setErr("Type how many hours between backups.");
    setBusy(true);
    try { const r = await sch.save({ id: job.id, kind: "config-backup", name, enabled: job.enabled !== false, ...(mode === "daily" ? { dailyAt: at, days } : { everyMinutes: Math.round(+hours * 60) }),
        timeoutMinutes: Math.max(5, targets.length * 3), params: { targets, keep: Math.max(2, +keep || 50), alertChange: aChange, alertFail: aFail }, secrets: pw });
      if (!r || !r.ok) { setErr((r && r.message) || "It couldn't be saved."); return; }
      setNote(`${name} is saved: ${r.job.when}, ${targets.length} device${targets.length === 1 ? "" : "s"}.`); onClose(true);
    } finally { setBusy(false); } };
  return <div className="rounded-md p-3 space-y-3" style={{ background: P.inp, border: `1px solid ${P.line}` }} id="ncfBackupJob">
    <div className="flex items-center gap-2"><b className="text-sm">{job.id ? "Change the scheduled backup" : "Schedule config backups"}</b><button type="button" aria-label="Close" className="ml-auto" onClick={() => onClose(false)}><X className="w-4 h-4" /></button></div>
    <div className="grid gap-2 md:grid-cols-3">
      <label className="block space-y-1"><span style={{ color: P.muted }}>Name</span><input aria-label="Job name" className={inp} value={name} onChange={(e) => setName(e.target.value)} /></label>
      <div className="space-y-1"><span style={{ color: P.muted }}>When</span><div className="flex flex-wrap items-center gap-2">
        <select aria-label="How often" className={`${inpText} !w-auto`} value={mode} onChange={(e) => setMode(e.target.value)}><option value="daily">Each day at</option><option value="every">Every … hours</option></select>
        {mode === "daily" ? <input aria-label="Time" type="time" className={`${inpText} !w-28`} value={at} onChange={(e) => setAt(e.target.value)} /> : <input aria-label="Hours" type="number" min={0.25} step={0.25} className={`${inpText} !w-20`} value={hours} onChange={(e) => setHours(e.target.value)} />}</div>
        {mode === "daily" && <div className="flex gap-1">{DAYS.map((n, i) => <label key={n} className="flex items-center gap-0.5"><input type="checkbox" checked={!days.length || days.includes(i)} onChange={(e) => { const all = days.length ? days : [0, 1, 2, 3, 4, 5, 6]; const nd = e.target.checked ? [...new Set([...all, i])].sort() : all.filter((x) => x !== i); setDays(nd.length === 7 ? [] : nd); }} />{n}</label>)}</div>}</div>
      <label className="block space-y-1"><span style={{ color: P.muted }}>Keep the newest versions of each device</span><input aria-label="Versions to keep" type="number" min={2} className={inp} value={keep} onChange={(e) => setKeep(e.target.value)} /></label></div>
    <div className="flex flex-wrap gap-4"><label className="flex items-center gap-1"><input type="checkbox" checked={aChange} onChange={(e) => setAChange(e.target.checked)} />Alert when a config changed (warning)</label>
      <label className="flex items-center gap-1"><input type="checkbox" checked={aFail} onChange={(e) => setAFail(e.target.checked)} />Alert when a device can't be read (critical)</label></div>
    {!usable.length ? <p style={{ color: P.muted }}>Add devices with a management IP first (Devices). Devices managed by a cloud app (UniFi, Meraki, Omada) are backed up there.</p> :
    <div className="overflow-x-auto"><table className="w-full" id="ncfJobTargets"><thead><tr className="text-left" style={{ color: P.muted }}><th></th><th>Device</th><th>Address</th><th>How</th><th>User</th><th>Password</th><th>Enable secret</th></tr></thead>
      <tbody>{usable.map((d) => { const r = row(d), k = `pw:${d.id}`, ke = `enable:${d.id}`; return <tr key={d.id} data-target={d.name}>
        <td><input type="checkbox" aria-label={`Back up ${d.name}`} checked={!!r.on} onChange={(e) => setR(d, "on", e.target.checked)} /></td><td className="font-semibold">{d.name}</td>
        <td className="mono">{r.host}:<input aria-label={`Port for ${d.name}`} className={`${inpText} !w-16 !inline-block`} value={r.port} onChange={(e) => setR(d, "port", e.target.value)} /></td>
        <td><select aria-label={`How to connect to ${d.name}`} className={`${inpText} !w-auto`} value={r.proto === "telnet" ? "telnet" : r.auth === "key" ? "key" : r.auth === "agent" ? "agent" : "ssh"} onChange={(e) => { const v = e.target.value; setT({ ...t, [d.id]: { ...r, proto: v === "telnet" ? "telnet" : "ssh", auth: v === "key" || v === "agent" ? v : "password", port: v === "telnet" ? 23 : (+r.port === 23 ? 22 : r.port) } }); }}>
          <option value="ssh">SSH, password</option><option value="key">SSH, key file</option><option value="agent">SSH, agent</option><option value="telnet">Telnet</option></select>
          {r.auth === "key" && <input aria-label={`Key file for ${d.name}`} className={`${inpText} !w-40 mt-1`} placeholder="key file path" value={r.keyPath} onChange={(e) => setR(d, "keyPath", e.target.value)} />}</td>
        <td><input aria-label={`User for ${d.name}`} className={`${inpText} !w-28`} value={r.user} onChange={(e) => setR(d, "user", e.target.value)} /></td>
        <td className="whitespace-nowrap">{r.auth === "password" || r.proto === "telnet" ? <><input aria-label={`Password for ${d.name}`} type="password" className={`${inpText} !w-32`} placeholder={had.has(k) ? "kept (unchanged)" : ""} value={pw[k] || ""} onChange={(e) => setPw({ ...pw, [k]: e.target.value })} />
          {r.cred && <button type="button" className="ml-1" title="Fill from the vault" aria-label={`Fill ${d.name}'s password from the vault`} onClick={() => fromVault(d)}><KeyRound className="w-3.5 h-3.5 inline" /></button>}</> : <span style={{ color: P.muted }}>—</span>}</td>
        <td>{["ios", "cbs", "aoss"].includes(d.vendor) ? <input aria-label={`Enable secret for ${d.name}`} type="password" className={`${inpText} !w-28`} placeholder={had.has(ke) ? "kept" : "if it asks"} value={pw[ke] || ""} onChange={(e) => setPw({ ...pw, [ke]: e.target.value })} /> : <span style={{ color: P.muted }}>—</span>}</td></tr>; })}</tbody></table></div>}
    <p style={{ color: P.muted }}>The passwords are kept by the desktop app, encrypted with this computer's own key store, so the backup can sign in while you're away. Each device's SSH key is checked as in its session.</p>
    {err && <p className="text-red-400" role="alert">{err}</p>}
    <div className="flex gap-2"><button type="button" id="ncfSaveJob" className={pri} disabled={busy} onClick={saveJob}><Save className="w-3.5 h-3.5" />Save the schedule</button><button type="button" className={btn} onClick={() => onClose(false)}>Cancel</button></div>
  </div>;
}

// ---------- where alerts go ----------
function Alerts({ al, setNote }) {
  const [st, setSt] = useState<any>(null), [hist, setHist] = useState<any[]>([]), [ed, setEd] = useState<any>(null);
  const load = () => { al.settings().then(setSt).catch(() => {}); al.history(30).then((h) => setHist(Array.isArray(h) ? h : [])).catch(() => {}); };
  useEffect(() => { load(); return al.onAlert(() => load()); }, []);
  if (!st) return null;
  const gen = async (o) => { await al.general(o); load(); };
  const test = async (c) => { setNote(`Sending a test to ${c.name}…`); const r = await al.test(c.id); setNote(r.ok && r.sent.length ? `${c.name}: the test was sent.` : `${c.name}: ${(r.failed && r.failed[0] && r.failed[0].message) || r.message || "it couldn't be sent"}`); load(); };
  return <section className="space-y-2" id="ncfAlerts"><div className="flex flex-wrap items-center gap-2"><Bell className="w-4 h-4" /><b className="text-sm">Alerts</b>
      <select aria-label="Add a channel" className={`${inpText} !w-auto`} value="" onChange={(e) => e.target.value && setEd({ type: e.target.value, min: "warning", settings: {}, enabled: true })}><option value="">+ Add a channel…</option>{st.types.map((t) => <option key={t.type} value={t.type}>{t.label}</option>)}</select></div>
    <div className="flex flex-wrap items-center gap-3"><label className="flex items-center gap-1"><input type="checkbox" checked={st.desktop} onChange={(e) => gen({ desktop: e.target.checked })} />A notification on this computer for</label>
      <select aria-label="Notifications on this computer" className={`${inpText} !w-auto`} value={st.desktopMin} onChange={(e) => gen({ desktopMin: e.target.value })}>{SEV.map(([k, l]) => <option key={k} value={k}>{l.toLowerCase()}</option>)}</select>
      <label className="flex items-center gap-1">The same alert again after<input aria-label="Minutes before the same alert again" type="number" min={0} className={`${inpText} !w-16`} value={st.repeatMinutes} onChange={(e) => gen({ repeatMinutes: +e.target.value })} />minutes</label></div>
    {ed && <Channel c={ed} types={st.types} al={al} onClose={(saved) => { setEd(null); if (saved) load(); }} />}
    {!st.channels.length ? <p style={{ color: P.muted }}>No channel yet: alerts show as notifications on this computer only.</p> :
    <table className="w-full" id="ncfChannels"><thead><tr className="text-left" style={{ color: P.muted }}><th>Channel</th><th>Kind</th><th>Gets</th><th>From</th><th>Last</th><th></th></tr></thead>
      <tbody>{st.channels.map((c) => <tr key={c.id} data-channel={c.name}><td className="font-semibold">{c.name}{!c.enabled && <span className="ml-1 px-1 rounded bg-slate-700 text-[10px]">off</span>}</td><td>{c.label}</td>
        <td>{(SEV.find(([k]) => k === c.min) || SEV[1])[1]}</td><td>{c.sources && c.sources.length ? c.sources.join(", ") : "everything"}</td>
        <td className={c.lastError ? "text-red-400" : "text-emerald-400"}>{c.lastError || (c.lastOk ? `sent ${ago(c.lastOk)}` : "")}</td>
        <td className="whitespace-nowrap space-x-1"><button type="button" className={btnSm} onClick={() => test(c)}><Send className="w-3 h-3" />Test</button><button type="button" className={btnSm} aria-label={`Change ${c.name}`} onClick={() => setEd(c)}><Pencil className="w-3 h-3" /></button>
          <button type="button" className={btnSm} aria-label={`Remove ${c.name}`} onClick={async () => { if (window.confirm(`Remove the channel ${c.name}?`)) { await al.removeChannel(c.id); load(); } }}><Trash2 className="w-3 h-3" /></button></td></tr>)}</tbody></table>}
    {hist.length > 0 && <details><summary className="cursor-pointer" style={{ color: P.muted }}>Recent alerts ({hist.length})</summary><table className="w-full mt-1" id="ncfAlertHist"><tbody>{hist.map((h) => <tr key={h.id} className="align-top">
      <td className="whitespace-nowrap">{new Date(h.at).toLocaleString()}</td><td className={h.severity === "critical" ? "text-red-400" : h.severity === "warning" ? "text-amber-300" : "text-sky-300"}>{h.severity}</td><td>{h.source}</td>
      <td><b>{h.title}</b>{h.body && <pre className="mono text-[11px] whitespace-pre-wrap" style={{ color: P.muted }}>{h.body.slice(0, 600)}</pre>}</td>
      <td>{h.sent.length ? `to ${h.sent.join(", ")}` : ""}{h.failed.length ? <span className="text-red-400"> · failed: {h.failed.map((f) => f.channel).join(", ")}</span> : ""}{h.here ? " · this computer" : ""}</td></tr>)}</tbody></table></details>}
  </section>;
}

function Channel({ c, types, al, onClose }) {
  const T = types.find((t) => t.type === c.type) || { label: c.type, fields: [] }, [help, fields] = HELP[c.type] || ["", []];
  const [v, setV] = useState({ name: c.name || T.label, min: c.min || "warning", enabled: c.enabled !== false, sources: (c.sources || []).join(", "), settings: { ...(c.type === "email" ? { port: "587", security: "starttls" } : {}), ...(c.settings || {}) }, secret: "" }), [err, setErr] = useState(""), [busy, setBusy] = useState(false);
  const S = (k, x) => setV({ ...v, settings: { ...v.settings, [k]: x } });
  const save = async (andTest) => { setErr(""); setBusy(true);
    try { const r = await al.saveChannel({ id: c.id, type: c.type, name: v.name, min: v.min, enabled: v.enabled, sources: v.sources.split(/[,\s]+/).filter(Boolean), settings: v.settings, secret: v.secret });
      if (!r || !r.ok) return setErr((r && r.message) || "It couldn't be saved.");
      if (andTest) { const t = await al.test(r.channel.id); if (!t.ok || !t.sent.length) { setErr(`Saved, but the test failed: ${(t.failed && t.failed[0] && t.failed[0].message) || "no answer"}`); return; } }
      onClose(true); } finally { setBusy(false); } };
  return <div className="rounded-md p-3 space-y-2" style={{ background: P.inp, border: `1px solid ${P.line}` }} id="ncfChannel" data-type={c.type}>
    <div className="flex items-center gap-2"><b>{c.id ? `Change ${c.name}` : `Add ${T.label}`}</b><button type="button" aria-label="Close" className="ml-auto" onClick={() => onClose(false)}><X className="w-4 h-4" /></button></div>
    <p style={{ color: P.muted }}>{help}</p>
    <div className="grid gap-2 md:grid-cols-2">
      <label className="block space-y-1"><span style={{ color: P.muted }}>Name</span><input aria-label="Channel name" className={inp} value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} /></label>
      <label className="block space-y-1"><span style={{ color: P.muted }}>{SECRET[c.type]}{c.hasSecret ? ` (kept: ${c.hint}; leave empty to keep)` : ""}</span><input aria-label={SECRET[c.type]} type={/url|address/i.test(SECRET[c.type]) ? "text" : "password"} className={inp} value={v.secret} onChange={(e) => setV({ ...v, secret: e.target.value })} placeholder={/url|address/i.test(SECRET[c.type]) ? "https://…" : ""} /></label>
      {fields.map(([k, l, ph]) => <label key={k} className="block space-y-1"><span style={{ color: P.muted }}>{l}</span><input aria-label={l} className={inp} value={v.settings[k] || ""} placeholder={ph} onChange={(e) => S(k, e.target.value)} /></label>)}
      {c.type === "email" && <label className="block space-y-1"><span style={{ color: P.muted }}>Encryption</span><select aria-label="Encryption" className={inp} value={v.settings.security || "starttls"} onChange={(e) => S("security", e.target.value)}><option value="starttls">STARTTLS (port 587)</option><option value="tls">TLS (port 465)</option><option value="none">None (inside the network only)</option></select></label>}
      <label className="block space-y-1"><span style={{ color: P.muted }}>Send</span><select aria-label="Which alerts" className={inp} value={v.min} onChange={(e) => setV({ ...v, min: e.target.value })}>{SEV.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
      <label className="block space-y-1"><span style={{ color: P.muted }}>Only from (empty: everything)</span><input aria-label="Only from" className={inp} value={v.sources} placeholder="config-backup, uptime, syslog, ip-rescan" onChange={(e) => setV({ ...v, sources: e.target.value })} /></label></div>
    <label className="flex items-center gap-1"><input type="checkbox" checked={v.enabled} onChange={(e) => setV({ ...v, enabled: e.target.checked })} />On</label>
    {err && <p className="text-red-400" role="alert">{err}</p>}
    <div className="flex gap-2"><button type="button" id="ncfSaveChannel" className={pri} disabled={busy} onClick={() => save(false)}><Save className="w-3.5 h-3.5" />Save</button><button type="button" className={btn} disabled={busy} onClick={() => save(true)}><Send className="w-3.5 h-3.5" />Save and send a test</button><button type="button" className={btn} onClick={() => onClose(false)}>Cancel</button></div>
  </div>;
}
