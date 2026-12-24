// Tickets in ServiceNow or Jira (24 Dec 2026): the settings, and the Make a ticket button. The person sees and can change the text
// before it goes out; passwords and keys NetConfig recognises are hidden in it first (electron/tickets.js sends it).
import { useEffect, useState } from "react";
import { Ticket } from "lucide-react";
import { desktop } from "../../lib/desktop";
import { P, btn, inp } from "../shared";
import { pri, inpText, btnSm } from "../theme";
import { hideSecrets } from "../nccm/secrets";
import { Card } from "../nccm/ui";

export type Made = { kind: string; table?: string; id: string; key: string; url: string };
const api = () => (desktop() && desktop().tickets) || null;
const changed = () => window.dispatchEvent(new CustomEvent("nc-tickets"));

export function TicketSettings() {
  const T = api(), [c, setC] = useState<any>(null), [f, setF] = useState<any>(null), [msg, setMsg] = useState(""); useEffect(() => { if (T) T.get().then(setC).catch(() => {}); }, []);
  if (!T) return null;
  const save = async () => { const r = await T.save(f); if (!r.ok) return setMsg(r.message); setC(r); setF(null); changed(); setMsg("Checking…"); const t = await T.test(); setMsg(t.message || "It didn't answer."); };
  const I = (k: string, label: string, ph = "", type = "text") => <input aria-label={label} title={label} type={type} autoComplete={type === "password" ? "new-password" : "off"} className={inp} placeholder={ph || label} value={f[k] || ""} onChange={(e) => setF({ ...f, [k]: e.target.value })} />;
  return <div className="space-y-1.5 pt-2 border-t border-slate-700" id="ncfSetTickets"><h4 className="font-bold text-slate-300">Tickets</h4>
    <p className="text-slate-500">Make a ServiceNow or Jira ticket from a safe change, a security finding or a known hole. You see the text before it is sent.</p>
    {c && c.on && !f && <p className="text-slate-300">{c.kind === "jira" ? `Jira, project ${c.project}` : `ServiceNow, ${c.table === "incident" ? "incidents" : "change requests"}`} · {c.url}</p>}
    {!f ? <div className="flex gap-2"><button type="button" id="ncfTickSet" className={btnSm} onClick={() => { setMsg(""); setF(c && c.on ? { ...c, secret: "" } : { kind: "servicenow", table: "change_request" }); }}>{c && c.on ? "Change" : "Set up"}</button>{c && c.on && <button type="button" className={btnSm} onClick={async () => { setC(await T.save(null)); setMsg("Removed."); changed(); }}>Remove</button>}</div>
    : <div className="space-y-1.5" id="ncfTickForm"><select aria-label="Ticket system" className={inp} value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })}><option value="servicenow">ServiceNow</option><option value="jira">Jira</option></select>
      {I("url", "Ticket system address", f.kind === "jira" ? "https://company.atlassian.net" : "https://company.service-now.com")}
      {f.kind === "jira" ? <div className="grid grid-cols-2 gap-1.5">{I("project", "Project key", "Project key, like NET")}{I("type", "Issue type", "Issue type (Task)")}</div> : <select aria-label="Kind of ticket" className={inp} value={f.table || "change_request"} onChange={(e) => setF({ ...f, table: e.target.value })}><option value="change_request">Change request</option><option value="incident">Incident</option></select>}
      <div className="grid grid-cols-2 gap-1.5">{I("user", "Ticket user", f.kind === "jira" ? "Email (Jira Cloud)" : "User name")}{I("secret", "Ticket password or token", c && c.on ? "kept (unchanged)" : f.kind === "jira" ? "API token" : "Password", "password")}</div>{I("ca", "CA file for tickets", "Company CA file (PEM, if needed)")}
      <p className="text-slate-500">Leave the user empty to sign in with a token only (Jira Data Center). It is encrypted with this computer's keychain.</p>
      <div className="flex gap-2"><button type="button" id="ncfTickSave" className={btnSm} onClick={save}>Save and check</button><button type="button" className={btnSm} onClick={() => setF(null)}>Cancel</button></div></div>}
    {msg && <p role="status" id="ncfTickMsg" className="text-slate-300">{msg}</p>}</div>;
}
// Whether a ticket system is set up, kept in step with Settings.
export function useTickets() { const [on, setOn] = useState(false); useEffect(() => { const T = api(), g = () => { if (T) T.get().then((r: any) => setOn(!!(r && r.on))).catch(() => {}); }; g(); window.addEventListener("nc-tickets", g); return () => window.removeEventListener("nc-tickets", g); }, []); return on; }
export const ticketNote = (t: Made, text: string) => api().comment(t, hideSecrets(text).text);
// The text is made when the button is pressed. after(made) gets the ticket's number.
export function TicketButton({ title, text, after, id = "ncfTicket", disabled = false }: { title: string; text: () => string; after?: (t: Made) => void; id?: string; disabled?: boolean }) {
  const on = useTickets(), [f, setF] = useState<{ title: string; text: string } | null>(null), [busy, setBusy] = useState(false), [err, setErr] = useState(""), [made, setMade] = useState<Made | null>(null);
  if (!on) return null;
  const send = async () => { if (!f) return; setBusy(true); setErr(""); const r = await api().create({ title: hideSecrets(f.title).text, text: hideSecrets(f.text).text }).catch((e: any) => ({ ok: false, message: String(e) })); setBusy(false);
    if (!r.ok) return setErr(r.message); setF(null); setMade(r); const D = desktop(); if (D && D.audit) D.audit.add({ kind: "change", session: "", host: "", proto: "", via: "ticket", text: `${r.key} made: ${f.title}` }).catch(() => {}); if (after) after(r); };
  return <><button type="button" id={id} className={btn} disabled={disabled} onClick={() => { setErr(""); setF({ title, text: hideSecrets(text()).text }); }}><Ticket className="w-4 h-4" />Make a ticket</button>
    {made && !f && <a className="underline text-xs ml-1" href={made.url} target="_blank" rel="noreferrer" data-ticket={made.key}>{made.key}</a>}
    {f && <div className="basis-full w-full mt-2"><Card id={`${id}Form`}><b className="text-xs">This goes to your ticket system</b><input aria-label="Ticket title" className={`${inpText} w-full mt-1`} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} />
      <textarea aria-label="Ticket text" className="nc2-in w-full h-40 rounded-md p-2 text-[11px] font-mono mt-1" value={f.text} onChange={(e) => setF({ ...f, text: e.target.value })} />
      <p className="text-[11px]" style={{ color: P.muted }}>Passwords and keys that NetConfig recognises are hidden. Read it once before you send it.</p>{err && <p className="text-xs text-red-400" role="alert">{err}</p>}
      <div className="flex gap-2 mt-2"><button type="button" className={pri} id={`${id}Send`} disabled={busy || !f.title.trim()} onClick={send}>{busy ? "Sending…" : "Create the ticket"}</button><button type="button" className={btn} onClick={() => setF(null)}>Cancel</button></div></Card></div>}</>;
}
