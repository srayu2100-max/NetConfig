// Known holes (CVE) and End of support, two tabs in Config backups (24 Dec 2026, from the NCM tools report). The desktop app
// asks NVD, CISA and endoflife.date (electron/vuln.js) when the person presses Check now; the matching is in nccm/vuln.ts.
import { useEffect, useMemo, useState } from "react";
import { Download, RefreshCw } from "lucide-react";
import { me } from "../../suite/data";
import { desktop } from "../../lib/desktop";
import { ago, P, btn } from "../shared";
import { pri, inpText } from "../theme";
import { TicketButton } from "./Tickets";
import { factsFor } from "./AiJobs";
import * as St from "../nccm/store";
import * as V from "../nccm/vuln";
import { Pill, Card, download } from "../nccm/ui";

type Kept = { at: string; items: V.Hole[] };
type Dev = { d: any; t: V.Target; kept: Kept | null; sw: V.Support; hw: V.Support & { note: string } };
export type Vuln = ReturnType<typeof useVuln>;
const api = () => { const d = desktop(); return d && d.vuln ? d.vuln : null; };
const audit = (d: any, text: string) => { const D = desktop(); if (D && D.audit) D.audit.add({ kind: "change", proto: "", session: d.name, host: d.ip || "", via: "known holes", text }).catch(() => {}); };

// What both tabs and the Overview read: each device's software, its known holes and its support dates.
export function useVuln(rows: { d: any; last: any }[], facts: any[]) {
  const [cves, setCves] = useState<Record<string, Kept>>({}), [eol, setEol] = useState<Record<string, { at: string; releases: V.Release[] }>>({}), [keyHint, setKeyHint] = useState("");
  const [marks, setMarksS] = useState(St.marks), [own, setOwnS] = useState(St.supportDates), [busy, setBusy] = useState(""), [msg, setMsg] = useState<string[]>([]);
  const setMarks = (v: V.Mark[]) => { setMarksS(v); St.setMarks(v); }, setOwn = (v: string) => { setOwnS(v); St.setSupportDates(v); };
  useEffect(() => { const A = api(); if (A) A.status().then((r: any) => { if (r && r.ok) { setCves(r.cves || {}); setEol(r.eol || {}); setKeyHint(r.keyHint || ""); } }).catch(() => {}); }, []);
  const devs: Dev[] = useMemo(() => { const list = V.parseOwn(own).rows; return rows.map(({ d, last }) => {
    const f = factsFor(facts, last ? [last] : [], d), vendor = (f && f.vendor) || d.vendor;
    // A Cisco config only says "17.9"; the version kept on the device record is then the full one.
    const t1 = V.targetOf(vendor, { ...(f || {}), vendor }), t2 = t1.cpe || !d.firmware ? t1 : V.targetOf(vendor, { vendor, os: (f && /NX-OS|XE/.test(f.os) && f.os) || "", version: d.firmware }), t = t2.cpe ? t2 : t1;
    return { d, t, kept: (t.cpe && cves[t.cpe]) || null, sw: V.softwareSupport(t, eol), hw: V.hardwareSupport(d.model || (f && f.model) || "", list) }; }); }, [rows, facts, cves, eol, own]);
  const holes = useMemo(() => V.sortRows(devs.flatMap(({ d, t, kept }) => { const r = rows.find(x => x.d.id === d.id); return kept ? V.rowsFor(d, t, kept.items, r && r.last ? r.last.text : null, marks) : []; })), [devs, rows, marks]);
  const states = devs.map(x => [x.sw.state, x.hw.state]);
  // One question per software version, however many devices run it.
  const checkHoles = async () => { const A = api(); if (!A || busy) return; const cpes = [...new Map(devs.filter(x => x.t.cpe).map(x => [x.t.cpe, (x.t as any).label])).entries()], bad: string[] = [];
    setMsg([]); try { for (let i = 0; i < cpes.length; i++) { const [cpe, label] = cpes[i]; setBusy(`Checking ${label} (${i + 1} of ${cpes.length})…`);
      const r = await A.check(cpe, true); if (r && r.ok) { setCves(c => ({ ...c, [cpe]: { at: r.at, items: r.items } })); if (r.note && !bad.includes(r.note)) bad.push(r.note); } else bad.push(`${label}: ${(r && r.message) || "it couldn't be checked."}`); }
    } catch (e: any) { bad.push(String(e.message || e)); } setMsg(bad); setBusy(""); };
  const checkDates = async () => { const A = api(); if (!A || busy) return; setMsg([]); setBusy("Reading the support dates…");
    try { const r = await A.eol(true); if (r && r.eol) setEol(r.eol); if (!r || !r.ok) setMsg([(r && r.message) || "The dates couldn't be read."]); } catch (e: any) { setMsg([String(e.message || e)]); } setBusy(""); };
  const saveKey = async (k: string) => { const r = await api().setKey(k); if (r && r.ok) setKeyHint(r.keyHint); return r; };
  const ats = devs.filter(x => x.kept).map(x => x.kept!.at).sort();
  return { devs, rows: holes, first: holes.filter(r => r.first), at: ats[0] || "", known: states.some(s => s.some(x => x !== "unknown")), ended: states.filter(s => s.includes("ended")).length, soon: states.filter(s => !s.includes("ended") && s.includes("soon")).length,
    marks, setMarks, own, setOwn, busy, msg, keyHint, saveKey, checkHoles, checkDates, has: !!api(), eolAt: Object.values(eol).map(x => x.at).sort()[0] || "" };
}

const Notes = ({ v }: { v: Vuln }) => <>{v.busy && <p className="text-xs text-sky-300" role="status" id="ncfVulnBusy">{v.busy}</p>}{v.msg.length > 0 && <div className="text-xs text-amber-300" role="alert" id="ncfVulnMsg">{v.msg.map((m, i) => <div key={i}>{m}</div>)}</div>}
  {!v.has && <p className="text-xs text-amber-300">These lists can only be read by the NetConfig app on a Mac, not in a browser.</p>}</>;
const sev = (h: V.Hole) => (h.sev === "critical" ? "high" : h.sev || "low");

// ---------- Known holes ----------
export function Holes({ v, devices, openFacts }: { v: Vuln; devices: any[]; openFacts?: () => void }) {
  const [show, setShow] = useState("first"), [dev, setDev] = useState(""), [n, setN] = useState(50), [open, setOpen] = useState(""), [form, setForm] = useState<any>(null), [err, setErr] = useState(""), [key, setKey] = useState(""), [keyMsg, setKeyMsg] = useState("");
  const byDev = v.rows.filter(r => !dev || r.device === dev), groups: Record<string, V.Row[]> = { first: byDev.filter(r => r.first), open: byDev.filter(r => !(r.mark && r.mark.state === "na") && r.seen !== "off"), off: byDev.filter(r => r.seen === "off" && !(r.mark && r.mark.state === "na")), na: byDev.filter(r => r.mark && r.mark.state === "na") };
  const list = groups[show], covered = v.devs.filter(x => x.t.cpe), out = v.devs.filter(x => !x.t.cpe), waiting = covered.filter(x => !x.kept);
  const save = () => { if (!form.note.trim() && form.state !== "confirmed") return setErr(form.state === "na" ? "Write why it isn't relevant." : "Write the plan."); if (form.state === "planned" && !form.until) return setErr("Choose the date to fix it by.");
    const r: V.Row = form.row; v.setMarks([...v.marks.filter(m => !(m.device === r.device && m.cve === r.hole.id)), { device: r.device, cve: r.hole.id, cpe: r.cpe, state: form.state, note: form.note.trim(), until: form.state === "planned" ? form.until : "", by: me(), at: new Date().toISOString() }]);
    audit(devices.find(d => d.id === r.device) || { name: r.deviceName }, `${r.hole.id} on ${r.label}: ${V.STATE[form.state]}${form.note.trim() ? ` · ${form.note.trim()}` : ""}`); setForm(null); };
  const clear = () => { const r: V.Row = form.row; v.setMarks(v.marks.filter(m => !(m.device === r.device && m.cve === r.hole.id))); audit(devices.find(d => d.id === r.device) || { name: r.deviceName }, `${r.hole.id} on ${r.label}: decision removed`); setForm(null); };
  const pick = (r: V.Row) => { setErr(""); setForm({ row: r, state: r.mark ? r.mark.state : "na", note: r.mark ? r.mark.note : "", until: r.mark ? r.mark.until : "" }); };
  return <div className="p-4 space-y-3" id="ncfHoles">
    <div className="flex flex-wrap items-center gap-2 text-xs"><button type="button" className={pri} id="ncfHolesCheck" disabled={!v.has || !!v.busy || !covered.length} title={!covered.length ? "No device with a software version that can be checked yet: read the facts first" : undefined} onClick={v.checkHoles}><RefreshCw className="w-4 h-4" />Check now</button>
      <span style={{ color: P.muted }}>{v.at ? `Checked ${ago(v.at)}` : "Not checked yet"} · {covered.length} of {v.devs.length} devices can be checked{waiting.length && v.at ? ` · ${waiting.length} waiting for a check` : ""}</span><span className="flex-1" />
      <select aria-label="Device" className={`${inpText} !w-48`} value={dev} onChange={(e) => { setDev(e.target.value); setN(50); }}><option value="">All devices</option>{devices.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}</select>
      <button type="button" className={btn} disabled={!byDev.length} onClick={() => download("netconfig-known-holes.csv", V.holesCsv(byDev))}><Download className="w-4 h-4" />Export CSV</button></div>
    <p className="text-xs" style={{ color: P.muted }}>Compares each device's software version with NVD, the US list of security holes (CVE), and with CISA's list of holes attackers use. Only the software name and version are sent: no device names, addresses or configs.</p>
    <Notes v={v} />
    {v.at && <><div className="flex flex-wrap gap-1.5 text-xs" role="tablist" aria-label="Which holes">{([["first", "Fix first"], ["open", "All open"], ["off", "Feature not in the config"], ["na", "Not relevant"]] as const).map(([k, l]) =>
      <button key={k} type="button" role="tab" aria-selected={show === k} data-holes={k} className={btn} style={show === k ? { borderColor: "#22c55e" } : undefined} onClick={() => { setShow(k); setN(50); }}>{l} ({groups[k].length})</button>)}</div>
      <p className="text-[11px]" style={{ color: P.muted }}>Fix first means attackers already use it, or its score is 9 or more, and the config doesn't show the feature is off.</p>
      {!list.length ? <p className="text-xs" style={{ color: P.muted }}>{show === "first" ? "Nothing to fix first in the versions checked. Look at All open as well." : "None here."}</p> :
      <Card className="!p-1 overflow-x-auto"><table className="w-full text-xs" id="ncfHolesTable"><thead><tr><th>Score</th><th>Hole</th><th>Device</th><th>Feature in the config</th><th>Decision</th></tr></thead>
        <tbody>{list.slice(0, n).map(r => { const k = `${r.device}-${r.hole.id}`, h = r.hole; return <tr key={k} data-cve={h.id} data-dev={r.deviceName} className="align-top">
          <td className="whitespace-nowrap"><Pill s={sev(h)}>{h.score == null ? "no score" : `${h.score} ${h.sev}`}</Pill>{h.kev && <div className="mt-1"><span className="px-1.5 rounded text-[10px] font-semibold" style={{ background: "#7f1d1d", color: "#fff" }} title={`On CISA's list since ${h.kev.added}`}>attackers use it</span></div>}</td>
          <td><a className="font-mono text-sky-400 underline" href={`https://nvd.nist.gov/vuln/detail/${h.id}`} target="_blank" rel="noreferrer">{h.id}</a>{h.advisory && <> · <a className="underline" href={h.advisory} target="_blank" rel="noreferrer">maker's advice</a></>}
            <div className="max-w-2xl" style={{ color: P.muted }}>{open === k ? h.text : V.firstSentence(h.text).slice(0, 220)} <button type="button" className="underline" onClick={() => setOpen(open === k ? "" : k)}>{open === k ? "less" : "more"}</button></div>
            {h.hw.length > 0 && <div className="text-amber-300 max-w-2xl">Only on some models: {h.hw.slice(0, open === k ? 40 : 4).join(", ")}{h.hw.length > (open === k ? 40 : 4) || h.hwMore ? ` and ${h.hw.length + h.hwMore - Math.min(h.hw.length, open === k ? 40 : 4)} more` : ""}</div>}</td>
          <td><b>{r.deviceName}</b><div style={{ color: P.muted }}>{r.label}</div>{r.model && <div style={{ color: P.muted }}>{r.model}</div>}</td>
          <td data-seen={r.seen || "unknown"}>{r.names.length ? <>{r.names.join(", ")}<div className={r.seen === "on" ? "text-red-400" : r.seen === "off" ? "text-emerald-400" : ""} style={r.seen ? undefined : { color: P.muted }}>{r.seen ? V.SEEN[r.seen] : "the config doesn't say"}</div></> : <span style={{ color: P.muted }}>read the maker's advice</span>}</td>
          <td>{r.mark && <div data-mark={r.mark.state}><b>{V.STATE[r.mark.state]}</b>{r.mark.until ? <span className={r.mark.until < new Date().toISOString().slice(0, 10) ? "text-red-400" : ""}> by {r.mark.until}</span> : null}<div style={{ color: P.muted }}>{r.mark.note}{r.mark.by ? ` · ${r.mark.by}` : ""}</div></div>}<button type="button" className={btn} data-decide={h.id} onClick={() => pick(r)}>{r.mark ? "Change" : "Decide"}</button></td></tr>; })}</tbody></table>
        {list.length > n && <button type="button" className={`${btn} m-2`} onClick={() => setN(n + 100)}>Show more ({list.length - n} left)</button>}</Card>}</>}
    {form && <Card className="max-w-2xl" id="ncfDecide"><b className="text-sm">{form.row.hole.id}</b> <span className="text-xs" style={{ color: P.muted }}>· {form.row.deviceName} · {form.row.label}</span>
      <div className="flex flex-wrap gap-1.5 mt-2 text-xs">{([["na", "Not relevant"], ["confirmed", "Confirmed"], ["planned", "Fix planned"]] as const).map(([k, l]) => <button key={k} type="button" className={btn} data-state={k} aria-pressed={form.state === k} style={form.state === k ? { borderColor: "#22c55e" } : undefined} onClick={() => setForm({ ...form, state: k })}>{l}</button>)}</div>
      <div className="flex flex-wrap gap-2 mt-2"><input aria-label="Reason or plan" className={`${inpText} flex-1 min-w-[260px]`} value={form.note} placeholder={form.state === "na" ? "Why it isn't relevant here" : form.state === "planned" ? "Upgrade to 17.12.5 in the January window" : "Note (optional)"} onChange={(e) => setForm({ ...form, note: e.target.value })} />
        {form.state === "planned" && <input aria-label="Fix by" type="date" className={inpText} value={form.until} onChange={(e) => setForm({ ...form, until: e.target.value })} />}</div>
      {err && <p className="text-xs text-red-400 mt-1" role="alert">{err}</p>}
      <p className="text-xs mt-2" style={{ color: P.muted }}>It counts for this software version only and goes to the audit log. After an upgrade, a hole that is still listed asks again.</p>
      <div className="flex gap-2 mt-2"><button type="button" className={pri} id="ncfDecideSave" onClick={save}>Save</button>{form.row.mark && <button type="button" className={btn} onClick={clear}>Remove the decision</button>}<button type="button" className={btn} onClick={() => setForm(null)}>Cancel</button></div>
      <div className="flex flex-wrap items-center gap-1 mt-2"><TicketButton key={`${form.row.device}-${form.row.hole.id}`} id="ncfHoleTicket" title={`${form.row.hole.id} on ${form.row.deviceName}`} text={() => [`Device: ${form.row.deviceName}${form.row.model ? ` (${form.row.model})` : ""}`, `Software: ${form.row.label}`, `Score: ${form.row.hole.score ?? "none"} ${form.row.hole.sev}`, form.row.hole.kev ? `Attackers use it (CISA, since ${form.row.hole.kev.added})` : "", form.row.names.length ? `Feature: ${form.row.names.join(", ")} (${V.SEEN[form.row.seen]})` : "", "", form.row.hole.text, "", `https://nvd.nist.gov/vuln/detail/${form.row.hole.id}`, form.row.hole.advisory].filter((x, i, a) => x || (i && a[i - 1])).join("\n")}
        after={(t) => setForm(f => f && { ...f, note: f.note ? `${f.note} · ${t.key}` : t.key })} /></div></Card>}
    <NotCovered list={out} openFacts={openFacts} />
    <p className="text-[11px]" style={{ color: P.muted }}>An empty list is not proof that a device is safe. NVD can be late with new releases and no longer describes every hole in full, so also follow the maker's own security notices. "Not in the config" is a hint from the newest backup: the maker's advice decides.</p>
    {v.has && <details className="text-xs"><summary className="cursor-pointer" style={{ color: P.muted }}>Faster checks with your own free NVD key {v.keyHint ? `(saved: ${v.keyHint})` : ""}</summary>
      <div className="flex flex-wrap items-center gap-2 mt-2"><input aria-label="NVD API key" type="password" autoComplete="off" className={`${inpText} !w-80`} value={key} placeholder="1a2b3c4d-1234-1234-1234-1a2b3c4d5e6f" onChange={(e) => setKey(e.target.value)} />
        <button type="button" className={btn} onClick={async () => { const r = await v.saveKey(key); setKeyMsg(r.ok ? "Saved." : r.message); if (r.ok) setKey(""); }}>Save key</button>{v.keyHint && <button type="button" className={btn} onClick={async () => { await v.saveKey(""); setKeyMsg("Removed."); }}>Remove</button>}
        <a className="underline" href="https://nvd.nist.gov/developers/request-an-api-key" target="_blank" rel="noreferrer">Ask NVD for a key</a><span>{keyMsg}</span></div>
      <p className="mt-1" style={{ color: P.muted }}>It works without a key, at about 6 seconds for each software version. The key is kept encrypted on this computer.</p></details>}
  </div>;
}

const NotCovered = ({ list, openFacts }: { list: Dev[]; openFacts?: () => void }) => !list.length ? null : <Card id="ncfNotCovered"><b className="text-xs">Not checked ({list.length})</b>
  <table className="w-full text-xs mt-1"><tbody>{list.map(({ d, t }) => <tr key={d.id} data-nocheck={d.name}><td className="font-semibold w-40">{d.name}</td><td style={{ color: P.muted }}>{(t as any).why}</td></tr>)}</tbody></table>
  {openFacts && list.some(x => /facts/.test((x.t as any).why)) && <button type="button" className={`${btn} mt-2`} onClick={openFacts}>Read the facts</button>}</Card>;

// ---------- End of support ----------
const LABEL = { ended: "ended", soon: "within a year", ok: "supported", nodate: "supported, no end date yet", unknown: "date not known" }, COLOR = { ended: "text-red-400", soon: "text-amber-300", ok: "text-emerald-400", nodate: "text-emerald-400", unknown: "" };
const When = ({ s, today }: { s: V.Support; today: string }) => <div data-support={s.state}><span className={COLOR[s.state]} style={s.state === "unknown" ? { color: P.muted } : undefined}>{s.end ? `${s.state === "ended" ? "ended" : "ends"} ${s.end}` : LABEL[s.state]}</span>
  {s.fixesEnd && s.fixesEnd !== s.end ? <div style={{ color: P.muted }}>normal fixes {s.fixesEnd < today ? "ended" : "end"} {s.fixesEnd}</div> : null}{s.from && <div className="text-[11px]" style={{ color: P.muted }}>from {s.from}</div>}</div>;
export function Support({ v, openFacts }: { v: Vuln; openFacts?: () => void }) {
  const order = { ended: 0, soon: 1, ok: 2, nodate: 3, unknown: 4 }, list = v.devs.slice().sort((a, b) => Math.min(order[a.sw.state], order[a.hw.state]) - Math.min(order[b.sw.state], order[b.hw.state]));
  const errs = V.parseOwn(v.own).errors, today = new Date().toISOString().slice(0, 10), soft = (x: Dev) => (x.t.cpe ? (x.t as any).label : x.d.firmware || "");
  const csv = () => download("netconfig-end-of-support.csv", V.csvOf(["device", "model", "hardware support ends", "hardware state", "hardware note", "software", "software support ends", "normal fixes end", "software state"],
    list.map(x => [x.d.name, x.d.model || "", x.hw.end, LABEL[x.hw.state], x.hw.note, soft(x), x.sw.end, x.sw.fixesEnd, LABEL[x.sw.state]])));
  return <div className="p-4 space-y-3" id="ncfSupport">
    <div className="flex flex-wrap items-center gap-2 text-xs"><button type="button" className={pri} id="ncfSupportCheck" disabled={!v.has || !!v.busy} onClick={v.checkDates}><RefreshCw className="w-4 h-4" />Update the dates</button>
      <span style={{ color: P.muted }}>{v.eolAt ? `Read ${ago(v.eolAt)}` : "Not read yet"} · {v.ended} ended · {v.soon} within a year</span><span className="flex-1" /><button type="button" className={btn} disabled={!list.length} onClick={csv}><Download className="w-4 h-4" />Export CSV</button></div>
    <Notes v={v} />
    {!list.length ? <p className="text-xs" style={{ color: P.muted }}>Add devices first (Devices).</p> : <Card className="!p-1 overflow-x-auto"><table className="w-full text-xs" id="ncfSupportTable"><thead><tr><th>Device</th><th>Software</th><th>Software support</th><th>Hardware support</th></tr></thead>
      <tbody>{list.map(x => <tr key={x.d.id} data-sup={x.d.name} className="align-top"><td><b>{x.d.name}</b><div style={{ color: P.muted }}>{x.d.model || "model not known"}</div></td><td>{soft(x) || <span style={{ color: P.muted }}>not known</span>}</td>
        <td><When s={x.sw} today={today} /></td><td><When s={x.hw} today={today} />{x.hw.note && <div style={{ color: P.muted }}>{x.hw.note}</div>}</td></tr>)}</tbody></table></Card>}
    <Card className="max-w-3xl"><b className="text-xs">Your own hardware dates</b>
      <p className="text-xs mt-1" style={{ color: P.muted }}>NetConfig has no public list for hardware, so type the date from the maker's notice: model, date, note. One a line; * stands for anything. You can paste rows from a CSV file.</p>
      <textarea aria-label="Hardware dates" id="ncfOwnDates" className="nc2-in w-full h-28 rounded-md p-2 text-[11px] font-mono mt-2" placeholder={"MODEL-24P-*, 2027-10-31, from the maker's notice"} value={v.own} onChange={(e) => v.setOwn(e.target.value)} />
      {errs.length > 0 && <div className="text-xs text-amber-300" role="alert" id="ncfOwnErrs">{errs.slice(0, 5).map((e, i) => <div key={i}>{e}</div>)}</div>}</Card>
    <p className="text-[11px]" style={{ color: P.muted }}>Software dates come from endoflife.date, kept by volunteers, for Cisco IOS XE, FortiOS and RouterOS. Check the maker's notice before you plan a purchase. {openFacts ? "A version that isn't known is read under AI change jobs." : ""}</p>
  </div>;
}
