import { useEffect, useState } from "react";
import { newId, put, me } from "../../suite/data";
import * as C from "../nc";
import { check, customRules, drift } from "../compliance";
import { gitPrefs, setGitPrefs, gitSync } from "../schedIngest";
import { desktop } from "../../lib/desktop";
import { search as cfgSearch, rollback as cfgRollback, SAVE } from "../cfgtools";
import { RefreshCw, X, History, Upload, Download, Search, Undo2, CalendarClock } from "lucide-react";
import { COL, hotelName, ago, P, btn, pri, inp } from "../shared";
import { DiffExplain } from "./DiffExplain";
import { hideSecrets } from "../nccm/secrets";
import { quiet } from "../nccm/quiet";

// ---------- config backups ----------
// The command that prints the whole config, and the one that turns paging off first, per vendor.
export const SHOWCFG = { ios: ["terminal length 0", "show running-config"], cbs: ["terminal datadump", "show running-config"], aruba: ["no page", "show running-config"], aoss: ["no page", "show running-config"],
  comware: ["screen-length disable", "display current-configuration"], huawei: ["screen-length 0 temporary", "display current-configuration"], junos: ["", "show configuration | display set | no-more"],
  fortios: ["", "show full-configuration"], mikrotik: ["", "/export"] };
export const RULES_KEY = "netconfig.customRules";
export function Backups({ devices, configs, setNote, live = () => [], sendTo = null, onRollback = null, openSchedules = null, focus = null, onConnect = null }: any) {
  const [dev, setDev] = useState(devices[0] ? devices[0].id : ""), [text, setText] = useState(""), [a, setA] = useState(null), [b, setB] = useState(null), [busy, setBusy] = useState(""), [from, setFrom] = useState("");
  const [custom, setCustom] = useState(() => { try { return localStorage.getItem(RULES_KEY) || ""; } catch (e) { return ""; } }), [alert, setAlert] = useState(null);
  useEffect(() => { if (focus && focus.id) { setDev(focus.id); setA(null); setB(null); } }, [focus && focus.n]);
  // What changed shows secrets hidden and the lines devices rewrite by themselves left out (NCCM design, 23 Dec 2026).
  const [reveal, setReveal] = useState(false), [noNoise, setNoNoise] = useState(true);
  const shown = (t) => { const q = noNoise ? quiet(t) : String(t || ""); return reveal ? q : hideSecrets(q).text; };
  const vers = configs.filter(c => c.device === dev).sort((x, y) => String(y.at).localeCompare(String(x.at)));
  const D = devices.find(d => d.id === dev), extra = customRules(custom);
  const keep = async (txt = text, d = D) => { if (!d) return; const t = C.clean(txt); if (!t) return setNote("Paste the device's configuration first.");
    const vs = configs.filter(c => c.device === d.id).sort((x, y) => String(y.at).localeCompare(String(x.at)));
    const h = await C.hash(t); if (vs[0] && vs[0].hash === h) { setNote(`No change since ${ago(vs[0].at)}: nothing new kept.`); return "same"; }
    await put(COL.configs, newId(), { device: d.id, hotel: d.hotel, at: new Date().toISOString(), by: me(), text: t.slice(0, 200000), hash: h, lines: t.split("\n").length }, `NetConfig backup ${d.name}`); setText("");
    if (vs[0]) { const df = drift(vs[0].text, t); setAlert({ name: d.name, ...df, since: vs[0].at }); setNote(`${d.name}'s config changed since ${ago(vs[0].at)}: ${df.added} lines added, ${df.removed} removed.`); return "changed"; }
    setNote(`A first version of ${d.name}'s config is kept.`); return "first"; };
  // Config history as a Git repository (roadmap #26): one commit per kept version, in a folder you choose.
  const [git, setGit] = useState(gitPrefs), Dk = desktop(), canGit = !!(Dk && Dk.cfgInbox && Dk.cfgInbox.exportGit);
  const saveGit = (v) => { setGit(v); setGitPrefs(v); };
  const exportGit = async (force = true) => { const r = await gitSync(force); if (!r) return; setNote(r.ok ? `Config history: ${r.added} new commit${r.added === 1 ? "" : "s"} (${r.total} versions) in ${r.folder}.` : r.message); };
  const keepAndGit = async (txt?, d?) => { const r = await keep(txt, d); if (r === "first" || r === "changed") setTimeout(() => exportGit(false), 300); return r; };
  const pick = (f) => { if (!f) return; if (f.size > 400000) return setNote("That file is too large for a config (over 400 KB)."); f.text().then(setText); };
  // Get the config from a connected session: paging off, the show command, then wait until the device is quiet.
  const fetchFrom = async (key, d = D) => { const c = (live().find(([k]) => k === key) || [])[1]; if (!c || !d) { setNote("Choose a connected session."); return null; }
    const [pg, show] = SHOWCFG[d.vendor] || SHOWCFG.ios; setBusy(`Reading the config from ${c.name}…`);
    try { if (pg) { c.write(pg, "config backup"); await new Promise(r => setTimeout(r, 700)); }
      const start = c.log().length; c.write(show, "config backup"); let len = -1, still = 0;
      for (let i = 0; i < 240 && still < 4; i++) { await new Promise(r => setTimeout(r, 500)); const L = c.log(); if (/(--\s?More\s?--|---- More ----)\s*$/.test(L.slice(-40))) { c.raw(" "); still = 0; continue; } if (L.length === len) still++; else { still = 0; len = L.length; } }
      let out = c.log().slice(start).replace(/\x1b\[[0-9;?]*[A-Za-z]/g, "").replace(/\r/g, "").replace(/ ?(--\s?More\s?--|---- More ----)\s*(\x08+\s*\x08+)?/g, "");
      const ls = out.split("\n"); if (ls.length && ls[0].includes(show.slice(0, 12))) ls.shift(); if (ls.length && /[#>$\]]\s*$/.test(ls[ls.length - 1]) && ls[ls.length - 1].length < 80) ls.pop();
      out = ls.join("\n").trim(); if (!out) { setNote(`${c.name} sent nothing back. Is it signed in and at the prompt?`); return null; }
      // An error answer is not a config, so it is never kept as one.
      if (out.split("\n").length < 6 && /^\s*(%|\^|error:|syntax error|unknown command|invalid|permission denied|authorization failed|bad command)/im.test(out)) { setNote(`${c.name} refused "${show}": ${out.split("\n").map(l => l.trim()).filter(l => l && l !== "^").pop()} Your user may need more rights; on Cisco, type enable first.`); return null; } return out; }
    finally { setBusy(""); } };
  const getNow = async () => { const t = await fetchFrom(from); if (t) { setText(t); setNote("The config is read. Keep this version to save it."); } };
  // One press: read the chosen device's config from its own connected session, and keep it.
  const mineOf = (d) => d && (live().find(([, c]: any) => c.host && d.ip && c.host === d.ip) || live().find(([, c]: any) => c.name === d.name)), [saved, setSaved] = useState<{ id: string; r: string } | null>(null);
  const backupNow = async () => { const hit = mineOf(D); setSaved(null); if (!hit) return;
    if (/(password|passphrase|username|user name|login|passcode)[^\n]{0,20}:\s*$/i.test(String(hit[1].log()).replace(/\x1b\[[0-9;?]*[A-Za-z]/g, "").slice(-80))) return setNote(`${hit[1].name} is still asking you to sign in. Open its tab, sign in, then press Back up now again.`);
    const t = await fetchFrom(hit[0], D); if (t) { const r = await keepAndGit(t, D); if (typeof r === "string") setSaved({ id: D.id, r }); } };
  // Every device with a connected session at its address: read, keep if changed, report.
  const [sweep, setSweep] = useState(null);
  const checkAll = async () => { const L = live(), out = [];
    for (const d of devices) { const hit = L.find(([, c]: any) => c.host && d.ip && c.host === d.ip) || L.find(([, c]: any) => c.name === d.name); if (!hit) continue;
      const t = await fetchFrom(hit[0], d); if (!t) { out.push({ name: d.name, r: "no answer" }); continue; } out.push({ name: d.name, r: await keepAndGit(t, d) }); }
    setSweep(out); if (!out.length) setNote("No connected session matches a device's management IP or name. Connect to the devices first."); };
  const A = vers.find(v => v.id === a) || vers[1], B = vers.find(v => v.id === b) || vers[0], parts = A && B && A.id !== B.id ? C.diff(shown(A.text), shown(B.text)) : null;
  const res = B && D ? check(B.text, D.vendor, extra) : null;
  const summary = devices.map(d => { const vs = configs.filter(c => c.device === d.id).sort((x, y) => String(y.at).localeCompare(String(x.at))); if (!vs[0]) return { d, none: true };
    const r = check(vs[0].text, d.vendor, extra), df = vs[1] ? drift(vs[1].text, vs[0].text) : null; return { d, last: vs[0], r, df }; });
  const LV = live();
  // Config search across every backup (roadmap Must 2): the newest version of each device, or every version kept.
  const [sq, setSq] = useState(""), [sRe, setSRe] = useState(false), [sAll, setSAll] = useState(false);
  const found = sq.trim() ? cfgSearch(configs, devices, sq, { regex: sRe, all: sAll }) : null;
  // Roll back: the commands that turn the newest kept version into the chosen one, sent through Run on many.
  const rollTo = (v) => { if (!D || !vers[0] || !onRollback) return; const r = cfgRollback(D.vendor, vers[0].text, v.text);
    if (!r.ok) return setNote(r.message); if (!r.lines.length) return setNote(r.message || "The newest version is already the same as that one.");
    const hit = LV.find(([, c]: any) => c.host && D.ip && c.host === D.ip) || LV.find(([, c]: any) => c.name === D.name);
    onRollback({ at: Date.now(), title: `Roll back ${D.name} to the version kept ${new Date(v.at).toLocaleString()}: ${r.removed} line${r.removed === 1 ? "" : "s"} undone, ${r.added} put back. Take a backup first if the device changed since the newest version (${ago(vers[0].at)}).`,
      tpl: r.lines.join("\n"), pre: "", post: "", save: SAVE[D.vendor] || "", pick: hit ? [hit[0]] : [] }); };
  return <div className="p-4 space-y-3" id="ncfBackups"><div className="flex flex-wrap items-center gap-2"><select aria-label="Device" className={`${inp} !w-64`} value={dev} onChange={(e) => { setDev(e.target.value); setA(null); setB(null); }}><option value="">Choose a device</option>{devices.map(d => <option key={d.id} value={d.id}>{hotelName(d.hotel)} · {d.name}</option>)}</select>
    {devices.length > 0 && <button type="button" id="ncfCheckAll" className={btn} disabled={!!busy} onClick={checkAll} title="Read the config of every device that has a connected session, keep it if it changed, and check the rules"><RefreshCw className="w-4 h-4" />Back up and check connected devices</button>}
    {openSchedules && <button type="button" id="ncfSchedBackups" className={btn} onClick={openSchedules} title="Back up devices by themselves, every few hours or each night, and get an alert when a config changes"><CalendarClock className="w-4 h-4" />Schedule backups</button>}</div>
    {D && <section id="ncfBackupNow" aria-label="Back up this device" className="rounded-xl p-4 flex flex-wrap items-center gap-x-4 gap-y-3" style={{ background: P.panel, border: "1px solid #2fb36d55" }}>
      <div className="flex-1 min-w-[260px]"><div className="text-[15px] font-semibold text-white"><span>Back up</span> <span data-notx>{D.name}</span></div>
        <div className="text-[13px] mt-0.5" role="status" style={{ color: P.muted }}>{busy ? "Reading the settings. This can take a minute." : saved && saved.id === D.id ? <span className="text-emerald-400">{saved.r === "same" ? "Nothing changed since the last copy, so no new copy was needed." : "Done. The copy is saved in the list below."}</span>
          : mineOf(D) ? "You are connected. Press Back up now to save a copy of its settings." : D.ip ? "Step 1: connect and sign in. Step 2: come back here and press Back up now." : "This device has no IP address yet. Add one in Devices, or paste its settings by hand below."}</div></div>
      {mineOf(D) ? <button type="button" id="ncfBackupGo" className={pri} disabled={!!busy} onClick={backupNow}><Download className="w-4 h-4" />Back up now</button>
        : D.ip && onConnect && <button type="button" id="ncfBackupConnect" className={pri} onClick={() => onConnect(D)}>Connect</button>}</section>}
    {canGit && <details open={!!git.folder} className="rounded-md px-3 py-2 text-xs" style={{ border: `1px solid ${P.line}` }}><summary className="cursor-pointer font-semibold">Config history in Git (optional)</summary><div className="flex flex-wrap items-center gap-2 pt-2" id="ncfGitHistory">
      <span className="mono" style={{ color: P.muted }}>{git.folder || "no folder yet"}</span>
      <button type="button" className={btn} onClick={async () => { const r = await Dk.cfgInbox.pickGit(); if (r && r.ok) saveGit({ ...git, folder: r.folder }); }}>{git.folder ? "Change folder" : "Choose a folder"}</button>
      {git.folder && <><button type="button" id="ncfGitExport" className={btn} onClick={() => exportGit(true)}>Export now</button>
        <label className="flex items-center gap-1"><input type="checkbox" checked={git.auto} onChange={(e) => saveGit({ ...git, auto: e.target.checked })} />Add each new version by itself</label></>}
      <span style={{ color: P.muted }}>Each version is a commit, one file per device: <code>git log -p</code> shows every change, and you can push it to your own Git server.</span></div></details>}
    <div className="rounded-md p-2 space-y-2" style={{ background: P.inp, border: `1px solid ${P.line}` }} id="ncfCfgSearch">
      <div className="flex flex-wrap items-center gap-2 text-xs"><Search className="w-4 h-4" style={{ color: P.muted }} /><input aria-label="Search the configs" className={`${inp} !w-72`} value={sq} onChange={(e) => setSq(e.target.value)} placeholder="Search every config: snmp-server, 10.0.0.5, vlan 20…" />
        <label className="flex items-center gap-1"><input type="checkbox" checked={sRe} onChange={(e) => setSRe(e.target.checked)} />Regular expression</label>
        <label className="flex items-center gap-1"><input type="checkbox" checked={sAll} onChange={(e) => setSAll(e.target.checked)} />Every version, not only the newest</label>
        {found && !found.error && <span style={{ color: P.muted }}>{found.lines} line{found.lines === 1 ? "" : "s"} in {new Set(found.hits.map(h => h.device)).size} device{new Set(found.hits.map(h => h.device)).size === 1 ? "" : "s"}</span>}</div>
      {found && found.error && <p className="text-xs text-red-400">{found.error}</p>}
      {found && found.hits.length > 0 && <div className="max-h-72 overflow-y-auto space-y-1 text-[11px] font-mono" id="ncfCfgHits">{found.hits.map(h => <div key={h.version} data-hit={h.name}>
        <button type="button" className="font-sans font-semibold underline text-xs" onClick={() => { setDev(h.device); setA(null); setB(h.version); }}>{h.name} · {h.latest ? "newest" : new Date(h.at).toLocaleString()}</button>
        {h.matches.slice(0, 50).map(m => <div key={m.n} className="pl-2"><span style={{ color: P.muted }}>{String(m.n).padStart(5)} </span><span className="text-amber-300">{m.line}</span></div>)}
        {h.matches.length > 50 && <div className="pl-2" style={{ color: P.muted }}>… {h.matches.length - 50} more</div>}</div>)}</div>}
      {found && !found.error && !found.hits.length && <p className="text-xs" style={{ color: P.muted }}>Nothing found{sAll ? "" : " in the newest versions"}.</p>}</div>
    {busy && <p className="text-xs text-amber-300">{busy}</p>}
    {alert && <div role="alert" id="ncfDrift" className="rounded p-2 text-xs flex items-center gap-2" style={{ background: "#3a2c12", border: "1px solid #6b4f1a", color: "#ffd48a" }}><b>{alert.name}'s config changed</b> since {new Date(alert.since).toLocaleString()}: {alert.added} lines added, {alert.removed} removed. The difference is shown under What changed.<button type="button" aria-label="Close" className="ml-auto" onClick={() => setAlert(null)}><X className="w-3 h-3" /></button></div>}
    {sweep && <p className="text-xs" id="ncfSweep">{sweep.map(x => `${x.name}: ${x.r === "same" ? "no change" : x.r === "changed" ? "CHANGED" : x.r === "first" ? "first backup" : x.r}`).join(" · ")}</p>}
    {!devices.length && <p className="text-xs" style={{ color: P.muted }}>Add devices first (Devices).</p>}
    {devices.length > 0 && <div className="overflow-x-auto"><table className="w-full text-xs" id="ncfCompliance"><thead><tr><th>Device</th><th>Last backup</th><th>Changed since the one before</th><th>Rules passed</th><th>Failing</th></tr></thead>
      <tbody>{summary.map(({ d, none, last, r, df }: any) => <tr key={d.id} data-comp={d.name} className="cursor-pointer" onClick={() => setDev(d.id)}><td className="font-semibold">{d.name}</td><td>{none ? "never" : ago(last.at)}</td>
        <td style={{ color: df && (df.added || df.removed) ? "#D97706" : undefined }}>{!df ? "—" : `+${df.added} −${df.removed}`}</td>
        <td style={{ color: !r || r.score == null ? undefined : r.score === 100 ? "#16A34A" : r.score >= 70 ? "#D97706" : "#DC2626" }}>{!r || r.score == null ? "—" : `${r.passed} of ${r.total} (${r.score}%)`}</td>
        <td className="truncate max-w-[24rem]">{r ? r.rows.filter(x => x.res === "fail").map(x => x.rule.title).join("; ") : ""}</td></tr>)}</tbody></table></div>}
    {D && <div className="grid gap-3 lg:grid-cols-2">
      <div className="space-y-2"><details id="ncfByHand" className="rounded-md px-3 py-2" style={{ border: `1px solid ${P.line}` }}><summary className="cursor-pointer text-xs font-semibold">By hand: paste the settings or choose a file</summary><div className="space-y-2 pt-2"><p className="text-xs" style={{ color: P.muted }}>Read it from a connected session, paste the output of <code>{(SHOWCFG[D.vendor] || SHOWCFG.ios)[1]}</code>, or choose a saved file. A version is kept only when the config changed; clock and uptime lines are ignored.</p>
        <div className="flex flex-wrap gap-2 items-center"><select aria-label="Connected session" className={`${inp} !w-56`} value={from} onChange={(e) => setFrom(e.target.value)}><option value="">{LV.length ? "Choose a connected session" : "No session connected"}</option>{LV.map(([k, c]: any) => <option key={k} value={k}>{c.name}</option>)}</select>
          <button type="button" id="ncfGetCfg" className={btn} disabled={!from || !!busy} title={from ? undefined : "Connect a session to this device first, or paste the config below"} onClick={getNow}><Download className="w-4 h-4" />Read the config</button></div>
        <textarea id="ncfConfig" className="nc2-in w-full h-56 rounded-md p-2 text-xs font-mono" value={text} onChange={(e) => setText(e.target.value)} placeholder="Paste the configuration here" />
        <div className="flex gap-2"><button type="button" id="ncfKeep" className={btn} onClick={() => keepAndGit()}><History className="w-4 h-4" />Keep this version</button><label className={`${btn} cursor-pointer`}><Upload className="w-4 h-4" />Choose file<input type="file" hidden accept=".txt,.cfg,.conf,.rsc,.log,text/plain" onChange={(e) => pick(e.target.files[0])} /></label></div></div></details>
        <table className="w-full text-xs" id="ncfVersions"><thead><tr><th>Kept</th><th>By</th><th>Lines</th><th>Change</th><th>Compare</th>{onRollback && <th></th>}</tr></thead><tbody>{vers.map((v, i) => { const df = vers[i + 1] ? drift(vers[i + 1].text, v.text) : null; return <tr key={v.id}><td>{new Date(v.at).toLocaleString()}</td><td>{v.by}</td><td>{v.lines}</td><td>{df ? `+${df.added} −${df.removed}` : "first"}</td>
          <td className="whitespace-nowrap"><label><input type="radio" name="ncfA" checked={(A || {}).id === v.id} onChange={() => setA(v.id)} /> from</label> <label><input type="radio" name="ncfB" checked={(B || {}).id === v.id} onChange={() => setB(v.id)} /> to</label></td>
          {onRollback && <td>{i > 0 && <button type="button" data-rollback={i} className="underline whitespace-nowrap inline-flex items-center gap-1" title="Send the commands that turn the device back into this version, through Run on many (dry run first)" onClick={() => rollTo(v)}><Undo2 className="w-3 h-3" />Roll back to this</button>}</td>}</tr>; })}</tbody></table>
        {!vers.length && <p className="text-xs" style={{ color: P.muted }}>No versions kept yet.</p>}</div>
      <div className="space-y-3"><div className="space-y-1"><div className="flex flex-wrap items-center gap-2"><b className="text-sm">What changed</b><span className="flex-1" />
          <label className="text-xs flex items-center gap-1" style={{ color: P.muted }}><input type="checkbox" checked={noNoise} onChange={(e) => setNoNoise(e.target.checked)} />Hide noise (change time, size, NTP drift)</label>
          <button type="button" id="ncfReveal" className={btn} onClick={() => { if (!reveal) { const Dk2 = desktop(); if (Dk2 && Dk2.audit && D) Dk2.audit.add({ kind: "view", session: "Config backups", host: D.ip || D.name, proto: "", via: "show secrets", text: `Secrets shown in ${D.name}'s config` }); } setReveal(!reveal); }}>{reveal ? "Hide secrets" : "Show secrets"}</button></div>
          {!reveal && <p className="text-[11px]" style={{ color: P.muted }}>Passwords, keys and SNMP communities are hidden here. Show secrets is written to the audit log.</p>}{!parts ? <p className="text-xs" style={{ color: P.muted }}>{vers.length < 2 ? "Keep two versions to compare them." : "Choose two different versions."}</p> :
        <pre className="text-[11px] font-mono rounded-md p-2 max-h-[40vh] overflow-y-auto" id="ncfDiff" style={{ background: P.inp, border: `1px solid ${P.line}` }}>{parts.map((p, i) => p.added || p.removed ? <span key={i} style={{ display: "block", background: p.added ? "rgba(22,163,74,.18)" : "rgba(220,38,38,.18)" }}>{p.value.replace(/\n$/, "").split("\n").map(l => `${p.added ? "+ " : "- "}${l}`).join("\n")}</span>
          : <span key={i} style={{ display: "block", opacity: 0.55 }}>{p.value.split("\n").length > 7 ? `  … ${p.value.split("\n").length - 1} lines the same …` : p.value.replace(/\n$/, "").split("\n").map(l => `  ${l}`).join("\n")}</span>)}</pre>}
        {parts && <DiffExplain device={D} from={A} to={B} configs={configs} />}</div>
        {res && <div className="space-y-1" id="ncfRules"><b className="text-sm">Rules for the {B === vers[0] ? "newest" : "chosen"} version: {res.score == null ? "none apply" : `${res.passed} of ${res.total} passed`}</b>
          <table className="w-full text-xs"><tbody>{res.rows.filter(x => x.res !== "na").sort((x, y) => (x.res === "fail" ? 0 : 1) - (y.res === "fail" ? 0 : 1)).map(({ rule, res: r }) => <tr key={rule.id} data-rule={rule.id} data-res={r}>
            <td className="w-5" style={{ color: r === "pass" ? "#16A34A" : "#DC2626" }}>{r === "pass" ? "✓" : "✗"}</td><td><b>{rule.title}</b>{r === "fail" && <span className="block" style={{ color: P.muted }}>{rule.why} Fix: <code className="text-emerald-400">{rule.fix.split("\n").join(" ; ")}</code></span>}</td>
            <td className="whitespace-nowrap">{r === "fail" && <><span className={`px-1 rounded text-[10px] ${rule.sev === "high" ? "bg-red-900 text-red-200" : rule.sev === "medium" ? "bg-amber-900 text-amber-200" : "bg-slate-700"}`}>{rule.sev}</span>
              {sendTo && !/</.test(rule.fix) && <button type="button" className="underline ml-1" onClick={() => sendTo(rule.fix)}>Send fix</button>}</>}</td></tr>)}</tbody></table>
          <details className="text-xs"><summary className="cursor-pointer" style={{ color: P.muted }}>Your own rules ({extra.length})</summary>
            <textarea aria-label="Your own rules" className="nc2-in w-full h-20 rounded p-2 font-mono mt-1" value={custom} placeholder={"must: ^ip domain[- ]name\nnever: ^snmp-server community \\S+ RW"} onChange={(e) => { setCustom(e.target.value); try { localStorage.setItem(RULES_KEY, e.target.value); } catch (x) {} }} />
            <p style={{ color: P.muted }}>One per line: <code>must: pattern</code> or <code>never: pattern</code> (a regular expression, matched on each line).</p></details></div>}</div></div>}
  </div>;
}
