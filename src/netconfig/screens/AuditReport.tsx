// The audit report button in Config backups › Overview: asks for the period and the names, then saves one PDF (24 Dec 2026).
import { useState } from "react";
import { FileText } from "lucide-react";
import { me } from "../../suite/data";
import { desktop } from "../../lib/desktop";
import { P, btn } from "../shared";
import { pri, inpText } from "../theme";
import { Card } from "../nccm/ui";
import { FRAMEWORKS } from "../nccm/frameworks";
import { fits } from "../nccm/stig";
import { reportHtml } from "../nccm/report";

const ORG = "netconfig.nccm.reportOrg";
export function AuditReport({ rows, configs, comp, fw, findings, vuln }) {
  const [open, setOpen] = useState(false), [org, setOrg] = useState(() => { try { return localStorage.getItem(ORG) || ""; } catch (e) { return ""; } }), [by, setBy] = useState(() => String(me() || "")), [days, setDays] = useState(30), [busy, setBusy] = useState(false), [msg, setMsg] = useState("");
  const F = FRAMEWORKS.find(f => f.id === fw) || FRAMEWORKS[0];
  const make = async () => { const D = desktop(); if (!D || !D.report) return setMsg("The report can only be made by the NetConfig app on a Mac."); setBusy(true); setMsg("");
    try { localStorage.setItem(ORG, org); } catch (e) {}
    try {
      const now = new Date(), since = new Date(now.getTime() - days * 864e5).toISOString();
      const log = D.audit ? await D.audit.list({ from: since, limit: 20000 }) : [], check = D.audit ? await D.audit.verify() : null;
      const out = fw === "stig" ? rows.map(({ d, last }) => ({ n: d.name, why: fits(d.vendor, last ? last.text : null) })).filter(x => x.why).map(x => `${x.n} (${x.why.replace(/\.$/, "")})`) : [];
      const html = reportHtml({ org: org.trim(), by: by.trim(), now, days, frameworkName: F.name, about: `${F.about || "Each check runs once on the newest kept config."}${out.length ? ` Not checked: ${out.join("; ")}.` : ""}`,
        devices: vuln.devs.map(({ d, t, sw, hw }) => { const r = rows.find(x => x.d.id === d.id); return { id: d.id, name: d.name, model: d.model || "", ip: d.ip || "", software: t.label || d.firmware || "", lastBackup: r && r.last ? r.last.at : null, sw, hw }; }),
        versions: configs, audit: (log || []).filter(e => e.kind === "change" && e.via !== "audit report"), auditCheck: check, comp, findings, holes: vuln.rows, holesAt: vuln.at });
      const r = await D.report.pdf(`Network audit report ${now.toISOString().slice(0, 10)}`, html);
      if (r && r.ok) { setMsg(`Saved: ${r.path}`); if (D.audit) D.audit.add({ kind: "change", session: "", host: "", proto: "", via: "audit report", text: `report made for ${days} days, ${F.name}` }).catch(() => {}); } else if (!r || !r.cancelled) setMsg((r && r.message) || "The report couldn't be made.");
    } catch (e: any) { setMsg(String(e.message || e)); } setBusy(false); };
  if (!open) return <div className="flex justify-end"><button type="button" className={btn} id="ncfReportOpen" onClick={() => setOpen(true)}><FileText className="w-4 h-4" />Audit report (PDF)</button></div>;
  return <Card id="ncfReport"><b>Audit report</b> <span className="text-xs" style={{ color: P.muted }}>· devices, changes, {F.name}, security findings, known holes and support dates in one PDF</span>
    <div className="flex flex-wrap items-end gap-2 mt-2 text-xs"><label>Organisation<input className={`${inpText} block !w-56`} aria-label="Organisation" value={org} onChange={(e) => setOrg(e.target.value)} /></label><label>Made by<input className={`${inpText} block !w-44`} aria-label="Made by" value={by} onChange={(e) => setBy(e.target.value)} /></label>
      <label>Period<select className={`${inpText} block !w-36`} aria-label="Period" value={days} onChange={(e) => setDays(+e.target.value)}><option value={7}>Last 7 days</option><option value={30}>Last 30 days</option><option value={90}>Last 90 days</option><option value={365}>Last year</option></select></label>
      <button type="button" className={pri} id="ncfReportSave" disabled={busy} onClick={make}>{busy ? "Making the PDF…" : "Save the PDF"}</button><button type="button" className={btn} onClick={() => setOpen(false)}>Close</button></div>
    <p className="text-[11px] mt-2" style={{ color: P.muted }}>The framework is the one chosen under Compliance. Passwords and keys are hidden in the report.</p>{msg && <p className="text-xs mt-1" role="status" id="ncfReportMsg">{msg}</p>}</Card>;
}
