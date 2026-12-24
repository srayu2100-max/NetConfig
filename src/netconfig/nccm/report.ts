// The audit report (24 Dec 2026): one document with the backups, changes, compliance, findings, known holes and support dates,
// as plain HTML that electron/report.js prints to PDF. Only text goes in, every value is escaped, and secrets are hidden.
import { changes } from "./quiet";
import { hideSecrets, type Finding } from "./secrets";
import type { ControlResult } from "./frameworks";
import { STATE, SEEN, type Row, type Support } from "./vuln";

export type ReportIn = {
  org: string; by: string; now: Date; days: number; frameworkName: string; about: string;
  devices: { id: string; name: string; model: string; software: string; ip: string; lastBackup: string | null; sw: Support; hw: Support }[];
  versions: { device: string; at: string; by?: string; text: string }[];
  audit: { at: string; user: string; session: string; host?: string; via?: string; text: string }[]; auditCheck: { ok: boolean; count?: number; message?: string } | null;
  comp: { rows: ControlResult[]; score: number | null; passed: number; total: number };
  findings: (Finding & { deviceName: string; w: { control: string; until: string; by?: string } | null })[];
  holes: Row[]; holesAt: string;
};
const h = (v: unknown) => String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c] as string));
const s = (v: unknown) => h(hideSecrets(String(v ?? "")).text);
const plain = (l: string) => hideSecrets(l).text.trim();   // before a + or - goes in front: the patterns start at the line's start
const two = (n: number) => String(n).padStart(2, "0");
export const stamp = (d: string | Date) => { const x = new Date(d); return isNaN(x.getTime()) ? "" : `${x.getFullYear()}-${two(x.getMonth() + 1)}-${two(x.getDate())} ${two(x.getHours())}:${two(x.getMinutes())}`; };
const table = (head: string[], rows: string[][], none: string) => (rows.length ? `<table><thead><tr>${head.map(x => `<th>${h(x)}</th>`).join("")}</tr></thead><tbody>${rows.map(r => `<tr>${r.map(c => `<td>${c}</td>`).join("")}</tr>`).join("")}</tbody></table>` : `<p class="none">${h(none)}</p>`);
const more = (n: number, max: number, what: string) => (n > max ? `<p class="none">${n - max} more ${h(what)} are not printed here. Export the CSV in NetConfig for the whole list.</p>` : "");

// The changes seen between kept versions in the period: [device id, time, added, removed, by].
export function changesIn(versions: ReportIn["versions"], since: number) {
  const by = new Map<string, ReportIn["versions"]>(); for (const v of versions) { const l = by.get(v.device); if (l) l.push(v); else by.set(v.device, [v]); }
  const out: { device: string; at: string; by: string; added: number; removed: number; lines: string[] }[] = [];
  for (const [device, l] of by) { l.sort((a, b) => a.at.localeCompare(b.at)); for (let i = 1; i < l.length; i++) { if (new Date(l[i].at).getTime() < since) continue;
    const c = changes(l[i - 1].text, l[i].text); if (!c.added.length && !c.removed.length) continue;
    out.push({ device, at: l[i].at, by: l[i].by || "", added: c.added.length, removed: c.removed.length, lines: [...c.removed.map(x => "- " + plain(x)), ...c.added.map(x => "+ " + plain(x))].slice(0, 6) }); } }
  return out.sort((a, b) => b.at.localeCompare(a.at));
}
const sup = (x: Support) => (x.state === "ended" ? `<b class="bad">ended ${h(x.end)}</b>` : x.end ? `${x.state === "soon" ? '<b class="warn">' : "<span>"}ends ${h(x.end)}${x.state === "soon" ? "</b>" : "</span>"}` : x.state === "nodate" ? "no end date set" : "not known");

export function reportHtml(i: ReportIn): string {
  const since = i.now.getTime() - i.days * 864e5, name = (id: string) => (i.devices.find(d => d.id === id) || { name: "a device that was removed" }).name;
  const ch = changesIn(i.versions, since), aud = i.audit.filter(a => new Date(a.at).getTime() >= since), open = i.findings.filter(f => !f.w), acc = i.findings.filter(f => f.w), first = i.holes.filter(r => r.first), dec = i.holes.filter(r => r.mark);
  const backed = i.devices.filter(d => d.lastBackup).length, fresh = i.devices.filter(d => d.lastBackup && i.now.getTime() - new Date(d.lastBackup).getTime() <= 7 * 864e5).length, ended = i.devices.filter(d => d.sw.state === "ended" || d.hw.state === "ended").length;
  const failing = i.comp.rows.filter(r => r.failing.length), manual = i.comp.rows.filter(r => (r.manual || []).length), M = 200;
  const tile = (v: unknown, l: string, bad = false) => `<div class="tile"><b class="${bad ? "bad" : ""}">${h(v)}</b><span>${h(l)}</span></div>`;
  const count = (r: ControlResult, c: string) => r.cells.filter(x => x === c).length;
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'"><title>Network audit report</title><style>
body{font:10.5px/1.45 -apple-system,"Helvetica Neue",Arial,"Noto Sans",sans-serif;color:#17202a;margin:0}h1{font-size:23px;margin:2px 0 4px}h2{font-size:15px;margin:22px 0 6px;padding-bottom:3px;border-bottom:2px solid #0f766e;break-after:avoid}h3{font-size:11.5px;margin:12px 0 4px;break-after:avoid}
.brand{color:#0f766e;font-weight:700;font-size:9px;letter-spacing:.06em}.meta,.none,.note{color:#5b6672}.tiles{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin:14px 0}.tile{border:1px solid #d5dbe1;border-radius:6px;padding:8px 10px}.tile b{display:block;font-size:18px}.tile span{color:#5b6672}
table{width:100%;border-collapse:collapse;margin:4px 0 8px}th{text-align:left;font-size:9px;color:#5b6672;border-bottom:1px solid #9aa5b1;padding:3px 6px 3px 0}td{vertical-align:top;border-bottom:1px solid #e5e9ed;padding:4px 6px 4px 0;overflow-wrap:anywhere}tr{break-inside:avoid}thead{display:table-header-group}
td:first-child{white-space:nowrap}code{font:9px/1.4 ui-monospace,Menlo,Consolas,monospace;white-space:pre-wrap}.bad{color:#b42318}.warn{color:#9a5b00}.good{color:#0f7a4d}</style></head><body>
<div class="brand">NETCONFIG</div><h1>Network audit report</h1><div class="meta">${i.org ? `${h(i.org)} · ` : ""}${stamp(since ? new Date(since) : i.now).slice(0, 10)} to ${stamp(i.now).slice(0, 10)} (${i.days} days) · made ${stamp(i.now)}${i.by ? ` by ${h(i.by)}` : ""}</div>
<div class="tiles">${tile(`${fresh} of ${i.devices.length}`, "devices backed up in the last 7 days", fresh < i.devices.length)}${tile(ch.length, "config changes in this period")}${tile(i.comp.score == null ? "—" : `${i.comp.score}%`, `${i.frameworkName}: ${i.comp.passed} of ${i.comp.total} checks pass`)}${tile(open.filter(f => f.sev === "high").length, "high security findings open", open.some(f => f.sev === "high"))}
${tile(i.holesAt ? first.length : "—", i.holesAt ? "known holes to fix first" : "known holes: not checked", first.length > 0)}${tile(ended, "devices with support ended", ended > 0)}${tile(aud.length, "changes sent with NetConfig")}${tile(manual.length, "requirements to look at by hand")}</div>
<h2>1. Devices</h2>${table(["Device", "Model", "Software", "Last backup", "Software support", "Hardware support"], i.devices.map(d => [`<b>${h(d.name)}</b><br>${h(d.ip)}`, h(d.model), h(d.software), d.lastBackup ? h(stamp(d.lastBackup)) : '<b class="bad">never</b>', sup(d.sw), sup(d.hw)]), "No devices.")}
${backed < i.devices.length ? `<p class="note">${i.devices.length - backed} without a backup: nothing below was checked on ${i.devices.length - backed === 1 ? "it" : "them"}.</p>` : ""}
<h2>2. Changes</h2><h3>Seen between kept configs</h3>${table(["Time", "Device", "Lines", "First lines", "Backup by"], ch.slice(0, M).map(c => [h(stamp(c.at)), h(name(c.device)), `+${c.added} −${c.removed}`, `<code>${s(c.lines.join("\n"))}</code>`, h(c.by)]), "No change was seen in this period.")}${more(ch.length, M, "changes")}
<p class="note">The time is when the changed config was read, not when the change was made.</p>
<h3>Sent with NetConfig</h3>${table(["Time", "Who", "Where", "What"], aud.slice(0, M).map(a => [h(stamp(a.at)), h(a.user), h([a.session, a.host].filter(Boolean).join(" · ")), `${a.via ? `${h(a.via)}: ` : ""}${s(String(a.text).slice(0, 400))}`]), "No change was sent with NetConfig in this period.")}${more(aud.length, M, "changes")}
<p class="note">${!i.auditCheck ? "The audit log could not be read." : i.auditCheck.ok ? `The audit log's chain was checked: ${i.auditCheck.count} entries, none changed or removed.` : `<b class="bad">The audit log is not whole: ${h(i.auditCheck.message)}</b>`}</p>
<h2>3. Compliance: ${h(i.frameworkName)}</h2><p class="note">${h(i.about)}</p>${table(["No.", "Requirement", "Pass", "Not met", "By hand"], i.comp.rows.map(r => [h(r.code), `<b>${h(r.control.title)}</b><br>${h(r.control.checks)}`, `<span class="good">${count(r, "pass")}</span>`, count(r, "fail") ? `<b class="bad">${count(r, "fail")}</b>` : "0", String(count(r, "manual"))]), "Nothing was checked.")}
<h3>Not met</h3>${table(["No.", "Device", "What was found", "Fix"], failing.flatMap(r => r.failing.map(f => [h(r.code), h(f.device), s(f.lines.join("; ")), `<code>${s(f.fix.join("\n"))}</code>`])), "Everything that could be checked is met.")}
${manual.length ? `<h3>To look at by hand</h3>${table(["No.", "Device", "What to look at", "Result and name"], manual.flatMap(r => (r.manual || []).map(m => [h(r.code), h(m.device), s(m.lines.join("; ")), "&nbsp;"])), "")}` : ""}
<h2>4. Security findings</h2>${table(["Level", "Finding", "Device", "Line (secret hidden)"], open.slice(0, M).map(f => [`<b class="${f.sev === "high" ? "bad" : "warn"}">${h(f.sev)}</b>`, h(f.title), h(f.deviceName), `line ${f.line}: <code>${s(f.text)}</code>`]), "No open finding.")}${more(open.length, M, "findings")}
${acc.length ? `<h3>Accepted for now, with a workaround</h3>${table(["Finding", "Device", "Workaround", "Fix by", "Accepted by"], acc.map(f => [h(f.title), h(f.deviceName), s(f.w!.control), h(f.w!.until), h(f.w!.by || "")]), "")}` : ""}
<h2>5. Known holes (CVE)</h2>${!i.holesAt ? '<p class="none">Not checked yet: press Check now under Known holes, then make the report again.</p>' : `<p class="note">${i.holes.length} listed for these software versions. Oldest answer used: ${h(stamp(i.holesAt))}. "First" means that attackers use it or that it scores 9 or more, and the config doesn't say the feature is off.</p>
<h3>To fix first</h3>${table(["CVE", "Score", "Device", "Software", "Feature", "Used by attackers", "Decision"], first.slice(0, M).map(r => [h(r.hole.id), h(r.hole.score ?? ""), h(r.deviceName), h(r.label), `${h(r.names.join(" + "))} ${h(SEEN[r.seen])}`, r.hole.kev ? `since ${h(r.hole.kev.added)}` : "", r.mark ? h(STATE[r.mark.state]) : "open"]), "None.")}${more(first.length, M, "holes")}
<h3>Decisions</h3>${table(["CVE", "Device", "Decision", "Reason or plan", "Fix by", "By"], dec.map(r => [h(r.hole.id), h(r.deviceName), h(STATE[r.mark!.state]), s(r.mark!.note), h(r.mark!.until), h(r.mark!.by)]), "No decision was written down.")}`}
<h2>What this report is</h2><p>NetConfig read the newest kept config of each device and compared its text with the rules above. It did not test the devices, and it can't see what a config doesn't show. It is evidence for an audit, not a certification. An auditor decides what each requirement needs.</p>
</body></html>`;
}
