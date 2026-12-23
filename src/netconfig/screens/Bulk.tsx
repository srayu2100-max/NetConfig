// Run on many (the plan's Phase 2, 6 Dec 2026): push one template to many devices, with a value per device, a dry run
// first, checks before and after, and the output of each device kept and saved. Also plain scripts: a list of commands
// (or "text to wait for => what to type" lines, like logon actions) run on every chosen session in turn.
import { useEffect, useMemo, useState } from "react";
import { Play, Eye, Download, Square } from "lucide-react";
import { desktop } from "../../lib/desktop";
import { P, btn, pri, inpWide as inp } from "../theme";

const sleep = (ms) => new Promise(r => setTimeout(r, ms));
// A device's answer that means the command failed (Cisco, Aruba, Juniper, Huawei/H3C, FortiGate, MikroTik).
export const ERR = /(^%\s?(Invalid|Incomplete|Ambiguous|Unknown|Unrecognized|Error)|^\s*\^\s*$|Invalid input|syntax error|unknown command|Unrecognized command|command parse error|bad command name|^Error:|^error:)/im;
const clean = (t) => t.replace(/\x1b\[[0-9;?]*[A-Za-z]/g, "").replace(/\r/g, "");

// Sends one line and waits until the device is quiet (or the text to wait for shows), answering --More-- with a space.
// Answers the device's reply.
export async function runCmd(c, line, quietMs = 1200, maxMs = 60000) {
  const start = c.log().length; c.write(line, "run on many"); let len = -1, still = 0; const t0 = Date.now();
  while (Date.now() - t0 < maxMs) { await sleep(250); const L = c.log();
    if (/(--\s?More\s?--|---- More ----)\s*$/.test(L.slice(-40))) { c.raw(" "); still = 0; continue; }
    if (L.length === len) { still += 250; if (still >= quietMs) break; } else { still = 0; len = L.length; } }
  return clean(c.log().slice(start));
}
async function waitFor(c, text, maxMs = 30000) { const start = c.log().length, t0 = Date.now();
  while (Date.now() - t0 < maxMs) { if (clean(c.log().slice(start)).toLowerCase().includes(text.toLowerCase())) return true; await sleep(200); } return false; }

export const fields = (t) => [...new Set([...String(t || "").matchAll(/\{([A-Za-z_][\w-]*)\}/g)].map(m => m[1]))];
export const fill = (t, v) => String(t || "").replace(/\{([A-Za-z_][\w-]*)\}/g, (m, k) => v[k] != null && v[k] !== "" ? v[k] : m);
const lines = (t) => String(t || "").split(/\r?\n/).map(l => l.replace(/\s+$/, "")).filter(l => l.trim() && !/^\s*(!|#)\s/.test(l) && l.trim() !== "!");

// preset (a rollback from Config backups, 21 Dec 2026): { at, title, tpl, pre, post, save, pick: [session keys] } fills
// the screen, chooses the device's session and shows the dry run at once; Run still asks first.
export function Bulk({ live, setNote, preset = null }) {
  const LV = live();
  const [tpl, setTpl] = useState("conf t\nvlan {vlan}\n name {vlan_name}\ninterface {port}\n description {desc}\n switchport access vlan {vlan}\nend"), [pre, setPre] = useState("show vlan brief"), [post, setPost] = useState("show vlan brief\nshow interfaces {port} status");
  const [save, setSave] = useState("write memory"), [pick, setPick] = useState<Record<string, boolean>>({}), [vals, setVals] = useState<Record<string, Record<string, string>>>({}), [stopErr, setStopErr] = useState(true);
  const [dry, setDry] = useState(null), [confirm, setConfirm] = useState(false), [res, setRes] = useState<Record<string, any>>({}), [busy, setBusy] = useState(false), stopR = useMemo(() => ({ stop: false }), []);
  const [title, setTitle] = useState(""), [autoDry, setAutoDry] = useState(false);
  useEffect(() => { if (!preset) return; setTpl(preset.tpl || ""); setPre(preset.pre || ""); setPost(preset.post || ""); setSave(preset.save || ""); setStopErr(true); setRes({}); setConfirm(false);
    setPick(Object.fromEntries((preset.pick || []).map((k) => [k, true]))); setTitle(preset.title || ""); setAutoDry(true); }, [preset && preset.at]);
  useEffect(() => { if (autoDry) { setAutoDry(false); if (chosen.length) dryRun(); else { setDry(null); setNote("Connect to the device first, then choose its session here: the rollback is filled in."); } } });
  const F = fields(`${tpl}\n${pre}\n${post}\n${save}`).filter(k => k !== "name" && k !== "host");
  const chosen = LV.filter(([k]) => pick[k]);
  const valsOf = (k, c) => ({ name: c.name, host: c.host || "", ...(vals[k] || {}) });
  const missing = (k, c) => F.filter(f => !valsOf(k, c)[f]);
  const render = (k, c) => { const v = valsOf(k, c); return { pre: lines(fill(pre, v)), body: lines(fill(tpl, v)), post: lines(fill(post, v)), save: lines(fill(save, v)) }; };
  const setV = (k, f, x) => setVals({ ...vals, [k]: { ...(vals[k] || {}), [f]: x } });
  const dryRun = () => { if (!chosen.length) return setNote("Choose at least one connected session."); setDry(chosen.map(([k, c]) => ({ k, name: c.name, miss: missing(k, c), ...render(k, c) }))); };
  const run = async () => { setConfirm(false); setBusy(true); stopR.stop = false; const out = {};
    try {
      for (const [k, c] of chosen) {
        if (stopR.stop) break; const r = render(k, c), log = [], step = (s) => { out[k] = { ...(out[k] || {}), name: c.name, status: s, log: log.join("") }; setRes({ ...out }); };
        if (missing(k, c).length) { out[k] = { name: c.name, status: `skipped: no value for ${missing(k, c).join(", ")}`, log: "" }; setRes({ ...out }); continue; }
        step("before checks…"); for (const l of r.pre) log.push(`### ${l}\n${await runCmd(c, l)}\n`);
        step("sending…"); let failed = "";
        for (const l of r.body) { const m = l.match(/^(.*?)\s*=>\s*(.*)$/);
          if (m && m[1]) { if (!(await waitFor(c, m[1]))) { failed = `"${m[1]}" was not seen`; break; } log.push(await runCmd(c, m[2], 600)); continue; }
          const ans = await runCmd(c, m ? m[2] : l, 700); log.push(ans); if (ERR.test(ans.split("\n").slice(1).join("\n"))) { failed = `the device refused: ${l.trim()}`; if (stopErr) break; } if (stopR.stop) break; }
        if (!failed || !stopErr) { step("after checks…"); for (const l of r.post) log.push(`### ${l}\n${await runCmd(c, l)}\n`); for (const l of r.save) log.push(await runCmd(c, l, 2000)); }
        step(failed ? `FAILED: ${failed}` : stopR.stop ? "stopped" : "done");
        if (failed && stopErr) { setNote(`${c.name}: ${failed}. The run stopped there.`); break; }
      }
    } finally { setBusy(false); } };
  const saveOut = async (only?) => { const ks = only ? [only] : Object.keys(res), D = desktop();
    const text = ks.map(k => `===== ${res[k].name} · ${res[k].status} · ${new Date().toLocaleString("en-GB")} =====\n${res[k].log}`).join("\n\n");
    const name = `NetConfig run ${only ? res[only].name : `${ks.length} devices`} ${new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-")}.txt`.replace(/[\\/:*?"<>|]/g, "_");
    if (D && D.files) { const r = await D.files.save(name, new TextEncoder().encode(text)); if (r && r.ok) setNote(`Saved: ${r.path || name}`); }
    else { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([text], { type: "text/plain" })); a.download = name; a.click(); } };
  const T = (l, v, set, rows = 4, id = "") => <label className="block space-y-1"><span style={{ color: P.muted }}>{l}</span><textarea id={id || undefined} aria-label={l} rows={rows} className="nc2-in w-full rounded p-2 mono text-[11px]" value={v} onChange={(e) => set(e.target.value)} /></label>;
  return <div className="p-4 space-y-3 text-xs" id="ncfBulk">
    <div className="flex flex-wrap items-center gap-2"><h2 className="font-bold text-sm">Run on many</h2><span style={{ color: P.muted }}>One template or script for many devices: a value per device, a dry run first, checks before and after, and each device's output kept.</span></div>
    {title && <div id="ncfBulkPreset" className="rounded p-2" style={{ background: "#12263a", border: "1px solid #1e4a6b", color: "#bfe3ff" }}>{title} Check the dry run, then Run. Each line is written to the audit log.</div>}
    <div className="grid gap-3 lg:grid-cols-2">
      <div className="space-y-2">{T("Commands (template): {value} is filled in per device; a line \"text to wait for => what to type\" waits first", tpl, setTpl, 8, "ncfBulkTpl")}
        <div className="grid grid-cols-2 gap-2">{T("Checks before (output kept)", pre, setPre, 2)}{T("Checks after (output kept)", post, setPost, 2)}</div>
        {T("Save the config at the end", save, setSave, 1)}
        <label className="flex items-center gap-2"><input type="checkbox" checked={stopErr} onChange={(e) => setStopErr(e.target.checked)} />Stop everything at the first command a device refuses (% Invalid input, syntax error…)</label></div>
      <div className="space-y-2"><b>Devices: the connected sessions</b>
        {!LV.length ? <p style={{ color: P.muted }}>Connect the sessions first (SSH, Telnet or the console cable), then choose them here.</p> :
        <div className="overflow-x-auto"><table className="w-full" id="ncfBulkTargets"><thead><tr className="text-left" style={{ color: P.muted }}><th></th><th>Session</th>{F.map(f => <th key={f} className="mono">{`{${f}}`}</th>)}</tr></thead>
          <tbody>{LV.map(([k, c]: any) => <tr key={k} data-target={c.name}><td><input type="checkbox" aria-label={`Run on ${c.name}`} checked={!!pick[k]} onChange={(e) => setPick({ ...pick, [k]: e.target.checked })} /></td><td>{c.name}</td>
            {F.map(f => <td key={f}><input aria-label={`${f} for ${c.name}`} className={inp} value={(vals[k] || {})[f] || ""} onChange={(e) => setV(k, f, e.target.value)} /></td>)}</tr>)}</tbody></table></div>}
        <div className="flex flex-wrap gap-2"><button type="button" id="ncfBulkDry" className={btn} onClick={dryRun}><Eye className="w-3.5 h-3.5" />Dry run</button>
          <button type="button" id="ncfBulkRun" className={pri} disabled={busy || !chosen.length} onClick={() => setConfirm(true)}><Play className="w-3.5 h-3.5" />Run</button>
          {busy && <button type="button" className={btn} onClick={() => { stopR.stop = true; }}><Square className="w-3.5 h-3.5" />Stop</button>}
          {Object.keys(res).length > 0 && !busy && <button type="button" id="ncfBulkSave" className={btn} onClick={() => saveOut()}><Download className="w-3.5 h-3.5" />Save all output</button>}</div>
        {confirm && <div role="alertdialog" id="ncfBulkConfirm" className="rounded p-2 space-y-2" style={{ background: "#3a2c12", border: "1px solid #6b4f1a", color: "#ffd48a" }}>
          <b>Send to {chosen.length} device{chosen.length === 1 ? "" : "s"}?</b> {chosen.map(([, c]: any) => c.name).join(", ")}
          <div className="flex gap-2"><button type="button" id="ncfBulkGo" className="px-2 py-0.5 rounded bg-amber-500 text-black font-semibold" onClick={run}>Yes, run it</button><button type="button" className="px-2 py-0.5 rounded bg-slate-700 text-slate-100" onClick={() => setConfirm(false)}>Cancel</button></div></div>}
        {dry && <div id="ncfBulkDryOut" className="space-y-2">{dry.map(d => <div key={d.k} className="rounded border p-2" style={{ borderColor: P.line, background: P.bg }}><b>{d.name}</b>{d.miss.length > 0 && <span className="text-red-400"> · no value for {d.miss.join(", ")}: it will be skipped</span>}
          <pre className="mono text-[11px] text-emerald-300 whitespace-pre-wrap">{[...d.pre.map(l => `[before] ${l}`), ...d.body, ...d.post.map(l => `[after] ${l}`), ...d.save.map(l => `[save] ${l}`)].join("\n")}</pre></div>)}</div>}
        {Object.keys(res).length > 0 && <div id="ncfBulkRes" className="space-y-1">{Object.entries(res).map(([k, r]: any) => <details key={k} data-res={r.name} className="rounded border p-2" style={{ borderColor: P.line }}>
          <summary className="cursor-pointer"><b>{r.name}</b> · <span className={/FAILED/.test(r.status) ? "text-red-400" : r.status === "done" ? "text-emerald-400" : "text-amber-300"}>{r.status}</span>
            {!busy && <button type="button" className="underline ml-2" onClick={(e) => { e.preventDefault(); saveOut(k); }}>Save</button>}</summary>
          <pre className="mono text-[11px] whitespace-pre-wrap max-h-64 overflow-y-auto">{r.log}</pre></details>)}</div>}</div></div>
  </div>;
}
