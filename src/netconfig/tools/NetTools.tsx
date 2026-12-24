// The tools added after comparing NetConfig with network engineers' tool lists (owner, 20 Dec 2026: "do I have these
// tools?", then "ok add it" and "add with good UI design"):
//   DNS lookup   nslookup / dig, reverse lookups, MX + SPF + DKIM + DMARC checks with fixes, and WHOIS / AS owner
//   Mail server  an SMTP session shown line by line (TLS, login, a test email), and a spam blacklist check
//   This computer  ipconfig, gateway, DNS servers, routes, listening ports (netstat) and the ARP table
//   Uptime monitor  ping, port, web or SNMP checks on a timer, with alerts when something goes down or comes back
//   Certificate  an HTTPS certificate's days left, issuer, names and chain
// The engine is electron/lookups.js (desktop app) and lookups.ts (DNS-over-HTTPS and RDAP when it runs as a web page).
import { useEffect, useMemo, useRef, useState } from "react";
import { Search, Play, Square, Copy, Check, X, TriangleAlert, CircleCheck, CircleX, CircleHelp, Eye, EyeOff, RefreshCw, Plus, Trash2, Pause, BellRing, Globe, Mail, ShieldCheck, Server, Network, Laptop, Lock } from "lucide-react";
import { look, dnsQuery, TYPES, checkSpf, checkDmarc, checkDkim, SELECTORS, whois, asnOf, blacklist, isIp, type DnsResult, type Spf, type Dmarc, type Dkim, type BlRow } from "./lookups";
import { desktop } from "../../lib/desktop";
import { toolColor } from "./Hub";
import { TlsGrade } from "./TlsGrade";

// ---------- shared look ----------
const a = (c, x) => c + Math.round(x * 255).toString(16).padStart(2, "0");
const vars = (c) => ({ "--c": c, "--c10": a(c, .10), "--c15": a(c, .15), "--c25": a(c, .25), "--c40": a(c, .4) }) as any;
const G = { ok: "#34D399", warn: "#FBBF24", bad: "#F87171", off: "#8a919b", blue: "#60A5FA", violet: "#A78BFA" };
const panel = "nct-panel rounded-[14px] border border-[#2a2e34] bg-[#1a1d21] p-4", sub = "text-[12px]", muted = { color: "#8a919b" };
const copy = (t) => { try { navigator.clipboard.writeText(t); } catch (e) {} };

function Tabs({ value, set, items, c }) {
  return <div className="inline-flex flex-wrap gap-1 rounded-xl p-1 border border-[#2a2e34]" role="tablist" style={{ background: "#181b1f" }}>{items.map(([k, l, I]) => <button key={k} type="button" role="tab" data-sub={k} aria-selected={value === k} onClick={() => set(k)}
    className="h-9 px-3.5 rounded-lg inline-flex items-center gap-2 font-medium" style={value === k ? { background: a(c, .15), color: "#fff", boxShadow: `inset 0 0 0 1px ${a(c, .45)}` } : { color: "#b9bec6" }}>{I && <I className="w-4 h-4" style={{ color: value === k ? c : undefined }} />}{l}</button>)}</div>;
}
// The big input with its icon and the coloured Go button, as on Check a host.
const NeedIt = () => <p role="alert" data-need className="m-0 w-full text-[12px]" style={{ color: G.warn }}>Fill in the box first, then press the button.</p>;
function Bar({ label, value, set, onGo, go, c, I, busy = false, placeholder = "", id = "", children = null, onStop = null }) {
  // Pressed with nothing typed, the button did nothing (owner, 24 Dec 2026: "check the dead button"): it says what is missing.
  const [need, setNeed] = useState(false), press = () => { const none = !String(value || "").trim(); setNeed(none); if (none) { const e = document.getElementById(id); if (e) e.focus(); } else onGo(); };
  return <div className={`${panel} flex flex-wrap items-end gap-3`}>
    <label className="flex-1 min-w-[240px] flex flex-col gap-1.5 text-[12px]" style={{ color: "#9aa3ad" }}>{label}
      <span className="flex items-center gap-2.5 h-11 px-3 rounded-[10px] border border-[#343a41] focus-within:border-[#2fb36d]" style={{ background: "#0f1113" }}><I className="w-4 h-4 text-slate-500" />
        <input id={id} aria-label={label} className="flex-1 min-w-0 bg-transparent border-0 p-0 mono text-[14px] text-slate-100" style={{ outline: "none" }} value={value} placeholder={placeholder} spellCheck={false}
          onChange={(e) => set(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !busy) press(); }} /></span></label>
    {children}
    {busy && onStop ? <button type="button" onClick={onStop} className="h-11 px-5 rounded-[10px] inline-flex items-center gap-2 text-[14px] nc2-btn"><Square className="w-4 h-4" />Stop</button>
      : <button type="button" data-go={id} disabled={busy} onClick={press} className="nct-go h-11 px-5 rounded-[10px] inline-flex items-center gap-2 text-[14px] disabled:opacity-60" style={vars(c)}>{busy ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4" />}{go}</button>}
    {need && !String(value || "").trim() && <NeedIt />}
  </div>;
}
const Pill = ({ s, children }) => { const c = s === "ok" ? G.ok : s === "warn" ? G.warn : s === "bad" ? G.bad : G.off;
  return <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold whitespace-nowrap" style={{ background: a(c, .14), color: c, border: `1px solid ${a(c, .35)}` }}>{children}</span>; };
const Icon = ({ s }) => s === "ok" ? <CircleCheck className="w-4 h-4 flex-none" style={{ color: G.ok }} /> : s === "warn" ? <TriangleAlert className="w-4 h-4 flex-none" style={{ color: G.warn }} /> : s === "bad" ? <CircleX className="w-4 h-4 flex-none" style={{ color: G.bad }} /> : <CircleHelp className="w-4 h-4 flex-none" style={{ color: G.off }} />;
const Notes = ({ good = [], problems = [], warnOnly = false }) => <ul className="m-0 p-0 list-none space-y-1.5">{problems.map((p, i) => <li key={"p" + i} className="flex gap-2"><Icon s={warnOnly ? "warn" : /^(There is no|There are|It needs|\+all|The record has no)/.test(p) ? "bad" : "warn"} /><span>{p}</span></li>)}
  {good.map((p, i) => <li key={"g" + i} className="flex gap-2"><Icon s="ok" /><span>{p}</span></li>)}</ul>;
const Rows = ({ rows }) => <table className="w-full text-[12.5px]"><tbody>{rows.map(([k, v]) => <tr key={k}><td className="w-48" style={muted}>{k}</td><td className="mono break-all">{v}</td></tr>)}</tbody></table>;
function CopyBtn({ text, label = "Copy" }) { const [d, setD] = useState(false);
  return <button type="button" className="nc2-btn inline-flex items-center gap-1.5 h-7 px-2.5 rounded-md text-[11.5px]" onClick={() => { copy(text); setD(true); setTimeout(() => setD(false), 1200); }}>{d ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}{d ? "Copied" : label}</button>; }
export const DesktopOnly = ({ what }) => <div className={`${panel} flex gap-3 items-start`} id="ncfDesktopOnly"><Laptop className="w-5 h-5 flex-none" style={{ color: G.warn }} />
  <div><div className="font-semibold text-slate-100">{what} runs in the NetConfig desktop app</div><div style={muted} className="mt-1">A web page isn't allowed to open connections like this. Open NetConfig on a Mac to use it.</div></div></div>;

// ======================================================================================================================
// DNS lookup
// ======================================================================================================================
const DNS_C = toolColor("dnslookup");
export function DnsTool({ setNote = (_: string) => {} }) {
  const [tab, setTab] = useState("lookup");
  return <div className="px-6 pb-6 space-y-3 text-[13px]" id="ncfDns">
    <Tabs value={tab} set={setTab} c={DNS_C} items={[["lookup", "DNS lookup", Search], ["mail", "Email records (MX, SPF, DKIM, DMARC)", Mail], ["whois", "WHOIS / owner", Globe]]} />
    {tab === "lookup" && <DnsLookup />}{tab === "mail" && <MailRecords />}{tab === "whois" && <Whois />}
  </div>;
}
const SERVERS_APP = [["", "This computer's DNS"], ["1.1.1.1", "Cloudflare 1.1.1.1"], ["8.8.8.8", "Google 8.8.8.8"], ["9.9.9.9", "Quad9 9.9.9.9"], ["custom", "Another server…"]];
const SERVERS_WEB = [["cloudflare", "Cloudflare (DNS over HTTPS)"], ["google", "Google (DNS over HTTPS)"]];
function useServer() {
  const app = !!look(), [srv, setSrv] = useState(app ? "" : "cloudflare"), [custom, setCustom] = useState(""), [mine, setMine] = useState<string[]>([]);
  useEffect(() => { if (app) look().dnsServers().then(r => r && r.ok && setMine(r.servers || [])).catch(() => {}); }, []);
  const server = srv === "custom" ? custom.trim() : srv;
  const pick = <label className="flex flex-col gap-1.5 text-[12px]" style={{ color: "#9aa3ad" }}>DNS server
    <span className="flex gap-2"><select aria-label="DNS server" className="nc2-in h-11 rounded-[10px] px-2.5 text-[13px]" value={srv} onChange={(e) => setSrv(e.target.value)}>{(app ? SERVERS_APP : SERVERS_WEB).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
      {srv === "custom" && <input aria-label="Server address" className="nc2-in h-11 rounded-[10px] px-2.5 mono text-[13px] w-36" placeholder="10.0.0.1" value={custom} onChange={(e) => setCustom(e.target.value)} />}</span></label>;
  return { server, pick, mine, app };
}
const ALL = ["A", "AAAA", "CNAME", "MX", "NS", "TXT", "SOA", "CAA"];
function DnsLookup() {
  const [name, setName] = useState(""), [type, setType] = useState("A"), [busy, setBusy] = useState(false), [res, setRes] = useState<DnsResult[] | null>(null), [asn, setAsn] = useState(null);
  const { server, pick, mine, app } = useServer();
  const go = async () => { const n = name.trim().replace(/^https?:\/\//i, "").replace(/\/.*$/, ""); if (!n) return; setBusy(true); setRes(null); setAsn(null);
    const ip = isIp(n), types = ip ? ["PTR"] : type === "ALL" ? ALL : [type];
    const out = await Promise.all(types.map(t => dnsQuery(n, t, server))); setRes(type === "ALL" && !ip ? out.filter(r => r.answers.length || !r.ok) : out);
    if (ip) asnOf(n, app ? server : server).then(setAsn).catch(() => {}); setBusy(false); };
  const asText = (res || []).flatMap(r => r.answers.map(x => `${r.name}\t${x.ttl ?? ""}\tIN\t${x.type}\t${x.priority != null ? x.priority + " " : ""}${x.value}`)).join("\n");
  return <div className="space-y-3">
    {app && mine.length > 0 && <div className="flex flex-wrap items-center gap-2" id="ncfMyDns"><span style={muted}>This computer asks:</span>{mine.map(s => <span key={s} className="mono px-2 py-0.5 rounded-md border border-[#2a2e34]" style={{ background: "#15181b" }}>{s}</span>)}</div>}
    <Bar id="ncfDnsQ" label="A name (example.com) or an IP address for a reverse lookup" value={name} set={setName} onGo={go} go="Look up" c={DNS_C} I={Search} busy={busy} placeholder="example.com">{pick}</Bar>
    <div className="flex flex-wrap gap-1.5" role="group" aria-label="Record type">{[...TYPES.filter(t => t !== "PTR"), "ALL"].map(t => <button key={t} type="button" data-type={t} aria-pressed={type === t} onClick={() => setType(t)}
      className="nct-chip h-8 px-3 rounded-full border border-[#2a2e34] text-[12px] mono" style={{ ...vars(DNS_C), ...(type === t ? {} : { color: "#b9bec6" }) }}>{t === "ALL" ? "All common" : t}</button>)}
      <span className="self-center ml-1" style={muted}>An IP address is looked up in reverse (PTR) by itself.</span></div>
    {res && <div className={`${panel} space-y-3`} id="ncfDnsOut">
      <div className="flex flex-wrap items-center gap-2"><span className="font-semibold text-slate-100 mono">{res[0] && res[0].name}</span>{res[0] && <span style={muted}>asked {res[0].server || "this computer's DNS"}{res[0].ms != null ? ` · ${res[0].ms} ms` : ""}</span>}<span className="flex-1" />{asText && <CopyBtn text={asText} label="Copy as text" />}</div>
      {res.map(r => <div key={r.type} className="space-y-1"><div className="flex items-center gap-2"><span className="mono font-semibold text-[12px] px-2 py-0.5 rounded" style={{ background: a(DNS_C, .14), color: DNS_C }}>{r.type}</span>
        {!r.answers.length && <span style={{ color: r.ok ? G.off : G.bad }}>{r.message || "No answer."}</span>}</div>
        {r.answers.length > 0 && <table className="w-full text-[12.5px]"><tbody>{r.answers.map((x, i) => <tr key={i}><td className="mono break-all">{x.priority != null && <span className="mr-2" style={muted}>priority {x.priority}</span>}{x.value}</td><td className="w-24 text-right mono" style={muted}>{x.ttl != null ? `TTL ${x.ttl}` : ""}</td></tr>)}</tbody></table>}</div>)}
      {asn && <div className="rounded-lg p-3 border border-[#2a2e34]" style={{ background: "#15181b" }}><span style={muted}>Network: </span><span className="mono">AS{asn.asn}</span> {asn.name} <span style={muted}>· {asn.prefix} · {asn.country}</span></div>}
    </div>}
  </div>;
}

function MailRecords() {
  const [dom, setDom] = useState(""), [sel, setSel] = useState(""), [busy, setBusy] = useState(""), [r, setR] = useState<any>(null);
  const { server } = useServer();
  const go = async () => { const d = dom.trim().toLowerCase().replace(/^.*@/, "").replace(/^https?:\/\//, "").replace(/\/.*$/, ""); if (!d) return; setR(null);
    setBusy("Reading MX, SPF and DMARC…"); const [mx, spf, dmarc] = await Promise.all([dnsQuery(d, "MX", server), checkSpf(d, server), checkDmarc(d, server)]);
    const ips = await Promise.all(mx.answers.slice(0, 6).map(async x => ({ host: x.value, prio: x.priority, ips: (await dnsQuery(x.value, "A", server)).answers.map(a => a.value) })));
    setR({ d, mx, ips, spf, dmarc, dkim: [] }); setBusy(sel.trim() ? `Checking DKIM selector ${sel.trim()}…` : `Looking for DKIM keys (${SELECTORS.length} common selectors)…`);
    const sels = sel.trim() ? sel.split(/[\s,]+/).filter(Boolean) : SELECTORS, found: Dkim[] = [];
    await Promise.all(sels.map(async s => { const k = await checkDkim(d, s, server).catch(() => null); if (k) found.push(k); }));
    setR(x => ({ ...x, dkim: found, dkimScanned: !sel.trim() })); setBusy(""); };
  const st = r && { mx: r.mx.answers.length ? "ok" : "bad", spf: !r.spf.record ? "bad" : r.spf.problems.length ? "warn" : "ok",
    dkim: r.dkim.length ? (r.dkim.some(k => k.problems.length) ? "warn" : "ok") : busy ? "" : "warn", dmarc: !r.dmarc.record ? "bad" : r.dmarc.problems.length ? "warn" : "ok" };
  const fixSpf = r && !r.spf.record ? `v=spf1 mx ~all` : "", fixDmarc = r && !r.dmarc.record ? `v=DMARC1; p=quarantine; rua=mailto:dmarc@${r.d}; adkim=r; aspf=r` : "";
  const T = ({ k, l, I }) => <div className="nct-stat flex items-center gap-3" data-mailstat={k}><Icon s={st[k]} /><div><div className="text-[11px] uppercase tracking-wide" style={muted}>{l}</div>
    <div className="font-semibold" style={{ color: st[k] === "ok" ? G.ok : st[k] === "warn" ? G.warn : st[k] === "bad" ? G.bad : G.off }}>{st[k] === "ok" ? "Good" : st[k] === "warn" ? "Needs a look" : st[k] === "bad" ? "Missing" : "Checking…"}</div></div></div>;
  return <div className="space-y-3">
    <Bar id="ncfMailDom" label="Domain (or an email address)" value={dom} set={setDom} onGo={go} go="Check email setup" c={DNS_C} I={Mail} busy={!!busy} placeholder="hotel.com">
      <label className="flex flex-col gap-1.5 text-[12px]" style={{ color: "#9aa3ad" }}>DKIM selector (optional)<input aria-label="DKIM selector" className="nc2-in h-11 rounded-[10px] px-2.5 mono text-[13px] w-44" placeholder="google, selector1…" value={sel} onChange={(e) => setSel(e.target.value)} /></label></Bar>
    {busy && <div style={muted} className="flex items-center gap-2"><RefreshCw className="w-3.5 h-3.5 animate-spin" />{busy}</div>}
    {r && <>
      <div className="grid gap-3" style={{ gridTemplateColumns: "repeat(auto-fit,minmax(170px,1fr))" }}><T k="mx" l="Mail servers (MX)" I={Server} /><T k="spf" l="SPF" I={ShieldCheck} /><T k="dkim" l="DKIM" I={Lock} /><T k="dmarc" l="DMARC" I={ShieldCheck} /></div>
      <div className={`${panel} space-y-2`} id="ncfMx"><h3 className="m-0 text-[14px] font-semibold text-slate-100">Mail servers (MX)</h3>
        {r.ips.length ? <table className="w-full text-[12.5px]"><thead><tr style={muted}><th>Priority</th><th>Server</th><th>IP addresses</th></tr></thead><tbody>{r.ips.map(x => <tr key={x.host}><td className="mono w-20">{x.prio}</td><td className="mono">{x.host}</td><td className="mono">{x.ips.join(", ") || "-"}</td></tr>)}</tbody></table>
          : <Notes problems={[`${r.d} has no MX record, so nobody can send email to it.`]} />}</div>
      <div className={`${panel} space-y-2`} id="ncfSpf"><h3 className="m-0 text-[14px] font-semibold text-slate-100">SPF: which servers may send as {r.d}</h3>
        {r.spf.record && <div className="flex gap-2 items-start"><code className="mono flex-1 break-all rounded-lg p-2.5" style={{ background: "#0f1113" }}>{r.spf.record}</code><CopyBtn text={r.spf.record} /></div>}
        <Notes good={r.spf.good} problems={r.spf.problems} />
        {r.spf.tree.length > 1 && <details><summary className="cursor-pointer" style={muted}>Every include and its DNS lookups</summary><table className="w-full text-[12px] mt-1"><tbody>{r.spf.tree.map((t, i) => <tr key={i}><td className="mono w-56">{t.name}</td><td className="mono w-14">{t.lookups}</td><td className="mono break-all" style={muted}>{t.record}</td></tr>)}</tbody></table></details>}
        {fixSpf && <Fix label="A starting SPF record (only your MX servers may send)" text={fixSpf} host={r.d} />}</div>
      <div className={`${panel} space-y-2`} id="ncfDkim"><h3 className="m-0 text-[14px] font-semibold text-slate-100">DKIM: signing keys</h3>
        {r.dkim.map(k => <div key={k.selector} className="rounded-lg p-3 border border-[#2a2e34] space-y-1.5" style={{ background: "#15181b" }}><div className="flex flex-wrap items-center gap-2"><span className="mono font-semibold">{k.selector}._domainkey.{r.d}</span>
          <Pill s={k.problems.length ? "warn" : "ok"}>{k.keyType.toUpperCase()}{k.bits ? ` ${k.bits}-bit` : ""}</Pill></div><Notes problems={k.problems} warnOnly /></div>)}
        {!r.dkim.length && !busy && <Notes problems={[r.dkimScanned ? `No DKIM key was found under ${SELECTORS.length} common selectors. The selector is in the DKIM-Signature header (s=) of an email from ${r.d}: type it above.` : "No DKIM key under that selector."]} warnOnly />}</div>
      <div className={`${panel} space-y-2`} id="ncfDmarc"><h3 className="m-0 text-[14px] font-semibold text-slate-100">DMARC: what receivers do with fake mail</h3>
        {r.dmarc.record && <div className="flex gap-2 items-start"><code className="mono flex-1 break-all rounded-lg p-2.5" style={{ background: "#0f1113" }}>{r.dmarc.record}</code><CopyBtn text={r.dmarc.record} /></div>}
        {r.dmarc.explain.length > 0 && <Rows rows={r.dmarc.explain} />}
        <Notes good={r.dmarc.good} problems={r.dmarc.problems} />
        {fixDmarc && <Fix label="A safe DMARC record to start with" text={fixDmarc} host={`_dmarc.${r.d}`} />}</div>
    </>}
  </div>;
}
const Fix = ({ label, text, host }) => <div className="rounded-lg p-3 space-y-1.5" style={{ background: a(G.blue, .08), border: `1px solid ${a(G.blue, .3)}` }}><div className="font-semibold" style={{ color: "#bfdbfe" }}>{label}</div>
  <div style={muted}>Add a TXT record named <span className="mono text-slate-200">{host}</span> at your DNS provider:</div><div className="flex gap-2 items-start"><code className="mono flex-1 break-all">{text}</code><CopyBtn text={text} /></div></div>;

function Whois() {
  const [q, setQ] = useState(""), [busy, setBusy] = useState(false), [r, setR] = useState(null), [asn, setAsn] = useState(null);
  const go = async () => { const x = q.trim().replace(/^https?:\/\//i, "").replace(/\/.*$/, ""); if (!x) return; setBusy(true); setR(null); setAsn(null);
    const [w, n] = await Promise.all([whois(x), isIp(x) ? asnOf(x).catch(() => null) : Promise.resolve(null)]); setR(w); setAsn(n); setBusy(false); };
  return <div className="space-y-3">
    <Bar id="ncfWhoisQ" label="An IP address, a domain or an AS number" value={q} set={setQ} onGo={go} go="Who owns it?" c={DNS_C} I={Globe} busy={busy} placeholder="203.0.113.7, hotel.com or AS13335" />
    <p className="m-0" style={muted}>Useful for a strange address in the firewall or Syslog, or to see when a domain expires. It uses RDAP, the modern WHOIS.</p>
    {r && (r.ok ? <div className={`${panel} space-y-2`} id="ncfWhoisOut"><div className="flex items-center gap-2"><Globe className="w-4 h-4" style={{ color: DNS_C }} /><span className="font-semibold text-slate-100 text-[14px]">{r.info.title || q}</span><span className="flex-1" /><CopyBtn text={r.info.rows.map(([k, v]) => `${k}: ${v}`).join("\n")} /></div>
      {asn && <div className="rounded-lg p-2.5 border border-[#2a2e34]" style={{ background: "#15181b" }}><span style={muted}>Network operator: </span><span className="mono">AS{asn.asn}</span> {asn.name} <span style={muted}>· announced as {asn.prefix}</span></div>}
      <Rows rows={r.info.rows} /></div> : <div className={panel} style={{ color: G.bad }}>{r.message}</div>)}
  </div>;
}

// ======================================================================================================================
// Mail server test (SMTP) and blacklist check
// ======================================================================================================================
const MAIL_C = toolColor("smtp");
export function MailTool() {
  const [tab, setTab] = useState("smtp");
  return <div className="px-6 pb-6 space-y-3 text-[13px]" id="ncfMail">
    <Tabs value={tab} set={setTab} c={MAIL_C} items={[["smtp", "SMTP test", Server], ["bl", "Blacklist check", ShieldCheck]]} />
    {tab === "smtp" ? (look() ? <SmtpTest /> : <DesktopOnly what="The SMTP test" />) : <Blacklist />}
  </div>;
}
const PRESETS = [["", "Choose a provider…", "", 587], ["gmail", "Gmail / Google Workspace", "smtp.gmail.com", 587], ["o365", "Microsoft 365 / Outlook", "smtp.office365.com", 587], ["yahoo", "Yahoo", "smtp.mail.yahoo.com", 465],
  ["zoho", "Zoho Mail", "smtp.zoho.com", 587], ["sendgrid", "SendGrid", "smtp.sendgrid.net", 587], ["brevo", "Brevo (Sendinblue)", "smtp-relay.brevo.com", 587], ["ses", "Amazon SES (Singapore)", "email-smtp.ap-southeast-1.amazonaws.com", 587]];
const LINE_C = { c: "#93c5fd", s: "#d1d5db", info: "#6ee7b7", err: "#fca5a5" };
function SmtpTest() {
  const [f, setF] = useState({ host: "", port: 587, security: "auto", user: "", pass: "", send: false, from: "", to: "" }), [show, setShow] = useState(false);
  const [lines, setLines] = useState([]), [state, setState] = useState("idle"), [sum, setSum] = useState(null), job = useRef(""), out = useRef<HTMLDivElement>(null);
  const set = (k) => (e) => setF(x => ({ ...x, [k]: e && e.target ? (e.target.type === "checkbox" ? e.target.checked : e.target.value) : e }));
  useEffect(() => { if (out.current) out.current.scrollTop = out.current.scrollHeight; }, [lines]);
  const [need, setNeed] = useState(false);
  const run = async () => { setNeed(!f.host.trim()); if (!f.host.trim()) { const e = document.getElementById("ncfSmtpHost"); if (e) e.focus(); return; } setLines([]); setSum(null); setState("running");
    const r = await look().smtp({ ...f, port: +f.port }, (x) => setLines(l => [...l, x])); job.current = ""; setSum(r); setState(r.ok ? "ok" : "bad"); };
  const stop = () => { const id = job.current; if (id) look().smtpStop(id); };
  const text = lines.map(l => `${l.dir === "c" ? "C: " : l.dir === "s" ? "S: " : "   "}${l.text}`).join("\n");
  const lbl = "flex flex-col gap-1.5 text-[12px]", fld = "nc2-in h-10 rounded-[10px] px-3 text-[13px]";
  return <div className="grid gap-3 items-start" style={{ gridTemplateColumns: "minmax(320px,420px) minmax(0,1fr)" }} id="ncfSmtp">
    <div className={`${panel} space-y-3`}>
      <div className="flex items-center justify-between"><h3 className="m-0 text-[14px] font-semibold text-slate-100">SMTP server</h3>
        <select aria-label="Provider" className="nc2-in h-8 rounded-md px-2 text-[12px]" value="" onChange={(e) => { const p = PRESETS.find(x => x[0] === e.target.value); if (p && p[2]) setF(x => ({ ...x, host: p[2] as string, port: p[3] as number, security: "auto" })); }}>{PRESETS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></div>
      <div className="flex gap-2"><label className={`${lbl} flex-1`} style={{ color: "#9aa3ad" }}>Server<input id="ncfSmtpHost" className={`${fld} mono`} value={f.host} onChange={set("host")} placeholder="smtp.example.com" spellCheck={false} /></label>
        <label className={`${lbl} w-24`} style={{ color: "#9aa3ad" }}>Port<input id="ncfSmtpPort" className={`${fld} mono`} value={f.port} onChange={set("port")} inputMode="numeric" /></label></div>
      <select aria-label="Security" className={`${fld} w-full`} value={f.security} onChange={set("security")}><option value="auto">Security: Auto (TLS on 465, STARTTLS when offered)</option><option value="starttls">STARTTLS (must)</option><option value="tls">TLS from the start (SSL)</option><option value="none">None (plain)</option></select>
      <div className="flex flex-wrap items-center gap-2"><span style={muted}>Common ports:</span>{[25, 465, 587, 2525].map(p => <button key={p} type="button" data-port={p} aria-pressed={+f.port === p} onClick={() => setF(x => ({ ...x, port: p }))} className="nct-chip h-8 px-2.5 rounded-md border border-[#2a2e34] mono text-[12px]" style={vars(MAIL_C)}>{p}</button>)}</div>
      <div className="flex gap-2"><label className={`${lbl} flex-1`} style={{ color: "#9aa3ad" }}>Username<input className={fld} value={f.user} onChange={set("user")} placeholder="optional" autoComplete="off" /></label>
        <label className={`${lbl} flex-1`} style={{ color: "#9aa3ad" }}>Password<span className="relative"><input type={show ? "text" : "password"} className={`${fld} w-full pr-9`} value={f.pass} onChange={set("pass")} autoComplete="new-password" />
          <button type="button" aria-label={show ? "Hide password" : "Show password"} className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400" onClick={() => setShow(s => !s)}>{show ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}</button></span></label></div>
      <label className="flex items-start gap-2.5 rounded-[10px] p-3 border border-[#2a2e34] cursor-pointer" style={{ background: "#15181b" }}><input type="checkbox" className="mt-0.5" checked={f.send} onChange={set("send")} />
        <span><span className="font-semibold text-slate-100 block">Send a test email</span><span style={muted}>After the login works, send a short email to check delivery.</span></span></label>
      {f.send && <div className="flex gap-2"><label className={`${lbl} flex-1`} style={{ color: "#9aa3ad" }}>From<input className={fld} value={f.from} onChange={set("from")} placeholder={f.user || "you@hotel.com"} /></label>
        <label className={`${lbl} flex-1`} style={{ color: "#9aa3ad" }}>To<input className={fld} value={f.to} onChange={set("to")} placeholder="it@hotel.com" /></label></div>}
      {need && !f.host.trim() && <NeedIt />}
      <button type="button" id="ncfSmtpGo" disabled={state === "running"} onClick={run} className="nct-go w-full h-11 rounded-[10px] inline-flex items-center justify-center gap-2 text-[14px] disabled:opacity-60" style={vars(MAIL_C)}>{state === "running" ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4" />}{state === "running" ? "Testing…" : "Test SMTP connection"}</button>
      <p className="m-0" style={muted}>The password goes only to that server. It isn't saved, and the log hides it.</p>
    </div>
    <div className="rounded-[14px] overflow-hidden border border-[#2a2e34]" style={{ background: "#0b0d10" }}>
      <div className="flex items-center gap-2 px-3.5 h-11 border-b border-[#1f2328]"><span className="flex gap-1.5">{["#3a3f45", "#3a3f45", "#3a3f45"].map((c, i) => <span key={i} className="w-2.5 h-2.5 rounded-full" style={{ background: c }} />)}</span>
        <span className="ml-2 font-semibold text-slate-200">Server conversation</span><span className="flex-1" />
        <Pill s={state === "ok" ? "ok" : state === "bad" ? "bad" : state === "running" ? "warn" : ""}>{state === "ok" ? "Passed" : state === "bad" ? "Failed" : state === "running" ? "Running" : "Idle"}</Pill>
        {state === "running" && <button type="button" className="nc2-btn h-7 px-2.5 rounded-md text-[11.5px]" onClick={stop}>Stop</button>}{text && <CopyBtn text={text} />}</div>
      <div ref={out} id="ncfSmtpLog" className="mono text-[12px] leading-relaxed p-3.5 h-[380px] overflow-y-auto">{!lines.length && <div style={muted}>The SMTP conversation appears here, line by line.<br />$ Ready to test…</div>}
        {lines.map((l, i) => <div key={i} style={{ color: LINE_C[l.dir] }}><span style={{ color: "#4b5563" }}>{l.dir === "c" ? "C: " : l.dir === "s" ? "S: " : "▸  "}</span>{l.text}</div>)}</div>
      {sum && <div className="flex flex-wrap gap-2 px-3.5 py-3 border-t border-[#1f2328]" id="ncfSmtpSum">
        <Pill s={sum.banner ? "ok" : "bad"}>{sum.banner ? "Connected" : "Not connected"}</Pill>
        {sum.banner && <Pill s={sum.tls ? "ok" : "warn"}>{sum.tls ? `Encrypted (${sum.tlsVersion})` : "Not encrypted"}</Pill>}
        {sum.tls && <Pill s={sum.trusted ? "ok" : "warn"}>{sum.trusted ? "Certificate trusted" : "Certificate not trusted"}</Pill>}
        {sum.auth && <Pill s={sum.auth === "ok" ? "ok" : sum.auth === "failed" ? "bad" : ""}>{sum.auth === "ok" ? "Login OK" : sum.auth === "failed" ? "Login failed" : "Login not tried"}</Pill>}
        {f.send && <Pill s={sum.sent ? "ok" : "bad"}>{sum.sent ? "Test email accepted" : "Email not sent"}</Pill>}
        {!sum.ok && sum.message && <div className="w-full mt-1" style={{ color: G.bad }}>{sum.message}</div>}</div>}
    </div>
  </div>;
}
async function publicIp() { const d = desktop(); try { if (d && d.net && d.net.wifi && d.net.wifi.whoami) { const r = await d.net.wifi.whoami(); if (r && r.ok) return r.ip; } } catch (e) {}
  try { const t = await (await fetch("https://speed.cloudflare.com/cdn-cgi/trace", { cache: "no-store" })).text(); return (t.match(/^ip=(.*)$/m) || [])[1] || ""; } catch (e) { return ""; } }
function Blacklist() {
  const [q, setQ] = useState(""), [busy, setBusy] = useState(false), [r, setR] = useState(null);
  const go = async (v = q) => { if (!String(v).trim()) return; setBusy(true); setR(null); setR(await blacklist(String(v).trim())); setBusy(false); };
  const mine = async () => { setBusy(true); const ip = await publicIp(); setBusy(false); if (ip) { setQ(ip); go(ip); } };
  const listed = r && r.ok ? r.lists.filter(x => x.state === "listed") : [], unknown = r && r.ok ? r.lists.filter(x => x.state === "unknown") : [];
  return <div className="space-y-3">
    <Bar id="ncfBlQ" label="The public IP that sends your email, or the mail server's name" value={q} set={setQ} onGo={() => go()} go="Check blacklists" c={MAIL_C} I={ShieldCheck} busy={busy} placeholder="203.0.113.7 or mail.hotel.com">
      <button type="button" id="ncfBlMine" onClick={mine} disabled={busy} className="nc2-btn h-11 px-3.5 rounded-[10px] text-[13px]">Use my public IP</button></Bar>
    {r && !r.ok && <div className={panel} style={{ color: G.bad }}>{r.message}</div>}
    {r && r.ok && <>
      <div className={`${panel} flex items-center gap-4`} id="ncfBlSum" style={{ borderColor: listed.length ? a(G.bad, .5) : a(G.ok, .4) }}>
        <span className="grid place-items-center w-12 h-12 rounded-2xl" style={{ background: a(listed.length ? G.bad : G.ok, .14) }}>{listed.length ? <CircleX className="w-6 h-6" style={{ color: G.bad }} /> : <CircleCheck className="w-6 h-6" style={{ color: G.ok }} />}</span>
        <div><div className="text-[16px] font-semibold text-slate-100">{listed.length ? `Listed on ${listed.length} of ${r.lists.length} blacklists` : `Not listed on any of ${r.lists.length - unknown.length} blacklists checked`}</div>
          <div style={muted}><span className="mono">{r.ip}</span>{listed.length ? " · Mail from this address may bounce or land in spam. Fix the cause (an infected PC, an open relay), then ask each list to remove it." : unknown.length ? ` · ${unknown.length} list${unknown.length === 1 ? "" : "s"} couldn't be asked.` : " · Good: mail servers have no reason to block it."}</div></div></div>
      <div className="grid gap-2" style={{ gridTemplateColumns: "repeat(auto-fill,minmax(230px,1fr))" }}>{r.lists.map((x: BlRow) => <div key={x.zone} data-bl={x.zone} className="rounded-xl p-3 border" style={{ background: "#1a1d21", borderColor: x.state === "listed" ? a(G.bad, .5) : "#2a2e34" }}>
        <div className="flex items-center gap-2"><Icon s={x.state === "listed" ? "bad" : x.state === "clean" ? "ok" : ""} /><span className="font-semibold text-slate-100">{x.name}</span><span className="flex-1" /><Pill s={x.state === "listed" ? "bad" : x.state === "clean" ? "ok" : ""}>{x.state === "listed" ? "Listed" : x.state === "clean" ? "Clean" : "Unknown"}</Pill></div>
        <div className="mono text-[11px] mt-1" style={muted}>{x.zone}</div>{x.note && <div className="mt-1.5 text-[12px]" style={{ color: x.state === "listed" ? "#fecaca" : "#9aa3ad" }}>{x.note}</div>}</div>)}</div>
    </>}
  </div>;
}

// ======================================================================================================================
// Certificate check
// ======================================================================================================================
const CERT_C = toolColor("ssl");
export function CertTool() {
  const [q, setQ] = useState(""), [busy, setBusy] = useState(false), [r, setR] = useState(null), [graded, setGraded] = useState(""), [run, setRun] = useState(0);
  if (!look()) return <div className="px-6 pb-6 text-[13px]"><DesktopOnly what="The certificate check" /></div>;
  // The TLS grade follows every certificate check of a new target (it takes a little longer, so it shows its own steps).
  const go = async () => { if (!q.trim()) return; setBusy(true); setR(null); const x = await look().tls({ host: q.trim() }); setR(x); setBusy(false); if (x && x.ok) { setGraded(q.trim()); setRun((n) => n + 1); } };
  const s = r && r.ok ? (r.days < 0 ? "bad" : r.days < 14 ? "bad" : r.days < 30 ? "warn" : r.trusted ? "ok" : "warn") : "";
  const sc = s === "ok" ? G.ok : s === "warn" ? G.warn : G.bad, fmt = (d) => { const x = new Date(d); return isNaN(+x) ? d : x.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" }); };
  return <div className="px-6 pb-6 space-y-3 text-[13px]" id="ncfCert">
    <Bar id="ncfCertQ" label="A website or a device's HTTPS page (add :port if it isn't 443)" value={q} set={setQ} onGo={go} go="Check certificate" c={CERT_C} I={Lock} busy={busy} placeholder="portal.hotel.com or 10.0.0.1:8443" />
    {r && !r.ok && <div className={panel} style={{ color: G.bad }}>{r.message}</div>}
    {r && r.ok && <>
      <div className={`${panel} flex flex-wrap items-center gap-5`} id="ncfCertSum">
        <div className="grid place-items-center w-24 h-24 rounded-full flex-none" style={{ background: `conic-gradient(${sc} ${Math.max(0, Math.min(1, r.days / 365)) * 360}deg, #23272c 0)` }}>
          <div className="grid place-items-center w-[78px] h-[78px] rounded-full text-center" style={{ background: "#1a1d21" }}><div><div className="text-[22px] font-bold leading-none" style={{ color: sc }}>{r.days < 0 ? "0" : r.days}</div><div className="text-[10.5px]" style={muted}>days left</div></div></div></div>
        <div className="flex-1 min-w-[240px] space-y-1.5"><div className="text-[16px] font-semibold text-slate-100 mono">{r.subject}</div>
          <div className="flex flex-wrap gap-1.5"><Pill s={r.days < 0 ? "bad" : r.days < 30 ? "warn" : "ok"}>{r.days < 0 ? `Expired ${-r.days} days ago` : `Valid until ${fmt(r.to)}`}</Pill>
            <Pill s={r.trusted ? "ok" : "warn"}>{r.trusted ? "Trusted" : r.selfSigned ? "Self-signed: not trusted" : "Not trusted"}</Pill><Pill s="">{r.protocol}</Pill></div>
          {!r.trusted && r.why && <div style={{ color: "#fde68a" }}>Why: {r.why}{r.selfSigned ? ". Normal for a switch, printer or controller's own page; browsers will warn." : ""}</div>}</div></div>
      {graded && <TlsGrade host={graded} run={run} />}
      <div className={panel}><Rows rows={[["Issued by", `${r.issuer}${r.issuerOrg && r.issuerOrg !== r.issuer ? ` (${r.issuerOrg})` : ""}`], ["Valid from", fmt(r.from)], ["Valid until", fmt(r.to)], ["Names it covers", r.names.join(", ") || "-"],
        ["Key", r.bits ? `${r.keyType || "RSA"} ${r.bits}-bit` : r.keyType || "-"], ["TLS", `${r.protocol} · ${r.cipher}`], ["Serial number", r.serial], ["SHA-256 fingerprint", r.sha256], ["Answered in", `${r.ms} ms`]]} /></div>
      {r.chain.length > 1 && <div className={`${panel} space-y-2`}><h3 className="m-0 text-[14px] font-semibold text-slate-100">Certificate chain</h3>
        <ol className="m-0 p-0 list-none space-y-1.5">{r.chain.map((c, i) => <li key={i} className="flex items-center gap-2" style={{ paddingLeft: i * 16 }}><ShieldCheck className="w-4 h-4" style={{ color: i === r.chain.length - 1 ? G.violet : CERT_C }} /><span className="mono">{c.subject}</span><span style={muted}>· until {fmt(c.to)}</span></li>)}</ol></div>}
    </>}
  </div>;
}

// ======================================================================================================================
// This computer
// ======================================================================================================================
const PC_C = toolColor("thispc");
const WELL = { 21: "FTP", 22: "SSH", 23: "Telnet", 25: "SMTP", 53: "DNS", 67: "DHCP server", 68: "DHCP client", 69: "TFTP", 80: "HTTP", 123: "NTP", 135: "Windows RPC", 137: "NetBIOS", 138: "NetBIOS", 139: "NetBIOS / SMB", 161: "SNMP", 443: "HTTPS", 445: "SMB file sharing", 514: "Syslog", 1900: "UPnP / SSDP", 3306: "MySQL", 3389: "Remote Desktop", 5353: "mDNS / Bonjour", 5355: "LLMNR", 5900: "VNC", 8080: "HTTP alt", 8443: "HTTPS alt" };
export function ThisPc() {
  const [r, setR] = useState(null), [busy, setBusy] = useState(false), [tab, setTab] = useState("ports"), [q, setQ] = useState(""), [lo, setLo] = useState(false), [pub, setPub] = useState("");
  const load = async () => { setBusy(true); try { setR(await look().thisPc()); } catch (e) { setR({ ok: false, message: e.message }); } setBusy(false); publicIp().then(setPub); };
  useEffect(() => { if (look()) load(); }, []);
  const ports = useMemo(() => !r || !r.listen ? [] : r.listen.filter(p => !q.trim() || `${p.proto} ${p.addr} ${p.port} ${p.proc} ${p.pid} ${WELL[p.port] || ""}`.toLowerCase().includes(q.trim().toLowerCase())), [r, q]);
  if (!look()) return <div className="px-6 pb-6 text-[13px]"><DesktopOnly what="This computer" /></div>;
  const ads = r && r.adapters ? r.adapters.filter(x => lo || !x.internal) : [];
  const Stat = ({ l, v, id }) => <div className="nct-stat" data-pc={id}><div className="text-[11px] uppercase tracking-wide" style={muted}>{l}</div><div className="mono text-[13.5px] text-slate-100 mt-0.5 break-all">{v || "-"}</div></div>;
  return <div className="px-6 pb-6 space-y-3 text-[13px]" id="ncfThisPc">
    {r && !r.ok && <div className={panel} style={{ color: G.bad }}>{r.message}</div>}
    <div className="grid gap-3" style={{ gridTemplateColumns: "repeat(auto-fit,minmax(180px,1fr))" }}><Stat id="host" l="Computer name" v={r && r.host} /><Stat id="gw" l="Default gateway" v={r && r.gateway} /><Stat id="dns" l="DNS servers" v={r && r.dns && r.dns.join(", ")} /><Stat id="pub" l="Public IP (internet)" v={pub} /></div>
    <div className="flex items-center gap-2"><h3 className="m-0 text-[14px] font-semibold text-slate-100">Network adapters</h3><label className="flex items-center gap-1.5 ml-2" style={muted}><input type="checkbox" checked={lo} onChange={(e) => setLo(e.target.checked)} />Show loopback</label><span className="flex-1" />
      <button type="button" id="ncfPcRefresh" onClick={load} disabled={busy} className="nc2-btn h-8 px-3 rounded-md inline-flex items-center gap-1.5 text-[12px]"><RefreshCw className={`w-3.5 h-3.5 ${busy ? "animate-spin" : ""}`} />Refresh</button></div>
    <div className="grid gap-3" style={{ gridTemplateColumns: "repeat(auto-fill,minmax(280px,1fr))" }}>{ads.map(x => <div key={x.name} className={`${panel} space-y-1.5`} data-adapter={x.name}>
      <div className="flex items-center gap-2"><Network className="w-4 h-4" style={{ color: PC_C }} /><span className="font-semibold text-slate-100">{x.name}</span><span className="flex-1" />{x.v4.length ? <Pill s="ok">Connected</Pill> : <Pill s="">No IPv4</Pill>}</div>
      {x.v4.map(v => <div key={v.ip} className="flex justify-between gap-2"><span style={muted}>IPv4</span><span className="mono">{v.cidr || v.ip} <span style={muted}>mask {v.mask}</span></span></div>)}
      {x.v6.slice(0, 3).map(v => <div key={v.ip} className="flex justify-between gap-2"><span style={muted}>IPv6</span><span className="mono break-all text-right">{v.ip}</span></div>)}
      {x.mac && <div className="flex justify-between gap-2"><span style={muted}>MAC</span><span className="mono">{x.mac}</span></div>}</div>)}</div>
    <Tabs value={tab} set={setTab} c={PC_C} items={[["ports", `Listening ports${r && r.listen ? ` (${r.listen.length})` : ""}`, Server], ["routes", "Routing table", Network], ["arp", "ARP table", Laptop]]} />
    {tab === "ports" && <div className={`${panel} space-y-2`}><div className="flex items-center gap-2"><Search className="w-4 h-4 text-slate-500" /><input aria-label="Filter ports" className="nc2-in h-8 rounded-md px-2.5 text-[12.5px] flex-1" placeholder="Filter: 3389, TCP, svchost…" value={q} onChange={(e) => setQ(e.target.value)} />{r && <CopyBtn text={r.listenRaw || ""} label="Copy raw" />}</div>
      <div className="max-h-[420px] overflow-y-auto"><table className="w-full text-[12.5px]" id="ncfPcPorts"><thead><tr style={muted}><th>Protocol</th><th>Address</th><th>Port</th><th>Usually</th><th>Program</th><th>PID</th></tr></thead>
        <tbody>{ports.map((p, i) => <tr key={i}><td className="mono">{p.proto}</td><td className="mono">{p.addr}</td><td className="mono font-semibold text-slate-100">{p.port ?? "*"}</td><td style={muted}>{WELL[p.port] || ""}</td><td>{p.proc}</td><td className="mono" style={muted}>{p.pid ?? ""}</td></tr>)}</tbody></table>
        {r && !ports.length && <p style={muted}>{r.listen && r.listen.length ? "Nothing matches the filter." : "No listening ports could be read."}</p>}</div></div>}
    {tab !== "ports" && r && <div className={`${panel} space-y-2`}><div className="flex justify-end"><CopyBtn text={tab === "routes" ? r.routes : r.arp} /></div><pre className="mono text-[12px] m-0 max-h-[420px] overflow-auto" style={{ whiteSpace: "pre", color: "#cbd5e1" }} id={tab === "routes" ? "ncfPcRoutes" : "ncfPcArp"}>{(tab === "routes" ? r.routes : r.arp) || "Nothing to show."}</pre></div>}
  </div>;
}

// ======================================================================================================================
// Uptime monitor
// ======================================================================================================================
const MON_C = toolColor("monitor"), MON_KEY = "netconfig.monitor";
// Uptime Kuma parity (market report item 13): a check can depend on another (an access point behind its switch): when
// the parent is down the child shows "unreachable" and sends no alert of its own. Alerts go through the alert hub
// (Tools › Schedules and alerts: email, Slack, Teams, Telegram, …) and the checks can be published as a status page on the network.
type Check = { id: string; name: string; kind: "ping" | "tcp" | "http" | "snmp" | "cert"; host: string; port?: number; community?: string; every: number; parent?: string; warnDays?: number; keyword?: string };
type Hist = { at: number; ok: boolean; ms: number | null; detail: string };
const KINDS = [["ping", "Ping"], ["tcp", "Port"], ["http", "Web page"], ["snmp", "SNMP"], ["cert", "Certificate expiry"]];
// The monitor keeps running when its tab is closed, while NetConfig is open.
const M = { checks: [] as Check[], hist: {} as Record<string, Hist[]>, events: [] as { at: number; id: string; name: string; up: boolean; detail: string; blocked?: boolean }[], on: true, alerts: true, sound: true, timers: {} as Record<string, any>, subs: new Set<() => void>(),
  page: { on: false, port: 8099, title: "Network status", urls: [] as string[] } };
let pushT: any = null;
// The status page (electron/diag.js) gets the checks a moment after each change.
const pushStatus = () => { const D = desktop(); if (!M.page.on || !D || !D.diag) return; clearTimeout(pushT); pushT = setTimeout(() => D.diag.status.update({ title: M.page.title, checks: M.checks.map(c => { const l = M.hist[c.id] || [], p = M.checks.find(x => x.id === c.parent);
  return { name: c.name, state: M.on ? eff(c) : "paused", detail: l.length ? l[l.length - 1].detail : "", uptime: uptime(l), parent: p ? p.name : "", hist: l.slice(-60).map(h => h.ok) }; }) }).catch(() => {}), 300); };
const emit = () => { for (const f of M.subs) f(); pushStatus(); };
const saveM = () => { try { localStorage.setItem(MON_KEY, JSON.stringify({ checks: M.checks, on: M.on, alerts: M.alerts, sound: M.sound, page: { on: M.page.on, port: M.page.port, title: M.page.title } })); } catch (e) {} };
const loadM = (() => { let done = false; return () => { if (done) return; done = true; try { const j = JSON.parse(localStorage.getItem(MON_KEY) || "{}"); M.checks = j.checks || []; M.on = j.on !== false; M.alerts = j.alerts !== false; M.sound = j.sound !== false; if (j.page) M.page = { ...M.page, ...j.page, urls: [] }; } catch (e) {} for (const c of M.checks) arm(c);
  if (M.page.on) startPage(); }; })();
async function startPage() { const D = desktop(); if (!D || !D.diag) return { ok: false, message: "The status page runs in the NetConfig desktop app." };
  const r = await D.diag.status.start({ port: M.page.port, title: M.page.title }); if (r.ok) { M.page.on = true; M.page.urls = r.urls || []; } else M.page.on = false; saveM(); emit(); return r; }
async function stopPage() { const D = desktop(); M.page.on = false; M.page.urls = []; if (D && D.diag) await D.diag.status.stop(); saveM(); emit(); }
// The effective state: a check whose parent (or the parent's parent) is down is "blocked", not down.
const eff = (c: Check, seen = new Set<string>()): string => { const own = state(M.hist[c.id]); if (own !== "down" && own !== "flaky") return own;
  const p = c.parent && !seen.has(c.parent) ? M.checks.find(x => x.id === c.parent) : null; if (!p) return own; seen.add(c.id); const ps = eff(p, seen); return ps === "down" || ps === "blocked" ? "blocked" : own; };
function alertOut(c: Check, up: boolean, detail: string) {
  const D = desktop(), title = `${c.name} is ${up ? "back up" : "DOWN"}`, body = `${c.kind === "http" ? c.host : `${c.host}${c.port ? `:${c.port}` : ""}`} · ${detail}`;
  if (D && D.diag) { D.diag.notify({ source: "uptime", severity: up ? "info" : "critical", title, body, key: `uptime:${c.id}:${up ? "up" : "down"}`, repeatMinutes: 0 }).catch(() => {}); return; }
  try { if ("Notification" in window && Notification.permission === "granted") new Notification(title, { body }); } catch (e) {}
}
const beep = () => { try { const A = new AudioContext(), o = A.createOscillator(), g = A.createGain(); o.frequency.value = 880; o.connect(g); g.connect(A.destination); g.gain.setValueAtTime(.15, A.currentTime); g.gain.exponentialRampToValueAtTime(.001, A.currentTime + .5); o.start(); o.stop(A.currentTime + .5); } catch (e) {} };
async function probe(c: Check): Promise<Hist> {
  const L = look(), t0 = performance.now();
  if (L && c.kind === "cert") { const r = await L.tls({ host: c.host }).catch(e => ({ ok: false, message: e.message })); const warn = c.warnDays || 14;
    if (!r.ok) return { at: Date.now(), ok: false, ms: null, detail: r.message || "no answer" };
    return { at: Date.now(), ok: r.days >= warn && r.trusted !== false, ms: r.ms, detail: r.days < 0 ? `expired ${-r.days} days ago` : `${r.days} days left${r.trusted === false ? ", not trusted" : ""}${r.days < warn ? ` (under ${warn})` : ""}` }; }
  if (L) { const r = await L.probe({ kind: c.kind, host: c.host, port: c.port, community: c.community }).catch(e => ({ ok: false, ms: null, detail: e.message }));
    // Keyword: the web page must contain this text (a portal that answers 200 with an error page counts as down).
    if (c.kind === "http" && c.keyword && r.ok) { try { const t = await fetch(/^https?:/i.test(c.host) ? c.host : `http://${c.host}`, { cache: "no-store", signal: AbortSignal.timeout(8000) }).then(x => x.text()); if (!t.includes(c.keyword)) return { at: Date.now(), ok: false, ms: r.ms, detail: `"${c.keyword}" not on the page` }; } catch (e) {} }
    return { at: Date.now(), ok: !!r.ok, ms: r.ms, detail: r.detail || "" }; }
  if (c.kind !== "http") return { at: Date.now(), ok: false, ms: null, detail: "needs the desktop app" };
  try { await fetch(/^https?:/i.test(c.host) ? c.host : `https://${c.host}`, { mode: "no-cors", cache: "no-store", signal: AbortSignal.timeout(8000) }); return { at: Date.now(), ok: true, ms: Math.round(performance.now() - t0), detail: "answered" }; }
  catch (e) { return { at: Date.now(), ok: false, ms: null, detail: "no answer" }; }
}
async function tick(c: Check) {
  if (!M.on || !M.checks.some(x => x.id === c.id)) return; const h = await probe(c), list = (M.hist[c.id] = M.hist[c.id] || []), prev = list[list.length - 1];
  // A device is "down" after two failed checks in a row, so one lost ping doesn't raise an alarm.
  const wasUp = prev ? state(list) !== "down" : true; list.push(h); if (list.length > 500) list.shift(); const nowUp = state(list) !== "down";
  if (prev && wasUp !== nowUp) { const blocked = !nowUp && eff(c) === "blocked", p = blocked ? M.checks.find(x => x.id === c.parent) : null;
    M.events.unshift({ at: h.at, id: c.id, name: c.name, up: nowUp, detail: blocked ? `unreachable: ${p ? p.name : "its parent"} is down` : h.detail, blocked }); M.events = M.events.slice(0, 200);
    if (M.alerts && !blocked) { alertOut(c, nowUp, h.detail); if (M.sound && !nowUp) beep(); } }
  emit();
}
const state = (l: Hist[]) => !l || !l.length ? "wait" : l[l.length - 1].ok ? "up" : l.length >= 2 && !l[l.length - 2].ok ? "down" : "flaky";
function arm(c: Check) { clearInterval(M.timers[c.id]); tick(c); M.timers[c.id] = setInterval(() => tick(c), Math.max(10, c.every) * 1000); }
const uptime = (l: Hist[]) => l && l.length ? Math.round(l.filter(h => h.ok).length / l.length * 1000) / 10 : null;
const since = (l: Hist[]) => { if (!l || !l.length) return null; const last = l[l.length - 1].ok; let i = l.length - 1; while (i > 0 && l[i - 1].ok === last) i--; return l[i].at; };
const ago = (t) => { const s = Math.round((Date.now() - t) / 1000); return s < 60 ? `${s}s` : s < 3600 ? `${Math.floor(s / 60)}m` : s < 86400 ? `${Math.floor(s / 3600)}h ${Math.floor(s / 60) % 60}m` : `${Math.floor(s / 86400)}d`; };
function Spark({ l }) { const xs = (l || []).slice(-40); return <span className="inline-flex items-end gap-[2px] h-6" aria-hidden="true">{xs.map((h, i) => <span key={i} className="w-[4px] rounded-sm" style={{ height: h.ok ? `${Math.max(25, Math.min(100, 100 - (h.ms || 0) / 3))}%` : "100%", background: h.ok ? G.ok : G.bad, opacity: .5 + i / xs.length / 2 }} />)}</span>; }
export function Monitor({ devices = [] }: { devices?: any[] }) {
  const [, re] = useState(0), app = !!look();
  useEffect(() => { loadM(); const f = () => re(n => n + 1); M.subs.add(f); const t = setInterval(f, 5000); return () => { M.subs.delete(f); clearInterval(t); }; }, []);
  const blank = { name: "", kind: (app ? "ping" : "http") as Check["kind"], host: "", port: 443, community: "public", every: 60, parent: "", warnDays: 14, keyword: "" }, [f, setF] = useState(blank), [adding, setAdding] = useState(false), [err, setErr] = useState("");
  const add = (c?: Partial<Check>) => { const x = { ...f, ...(c || {}) }; if (!String(x.host).trim()) return setErr("Type the address to watch.");
    const ck: Check = { id: Math.random().toString(36).slice(2, 10), name: String(x.name || x.host).trim(), kind: x.kind, host: String(x.host).trim(), port: x.kind === "tcp" ? +x.port || 80 : undefined, community: x.kind === "snmp" ? x.community || "public" : undefined, every: x.kind === "cert" ? Math.max(+x.every || 60, 3600) : +x.every || 60,
      parent: x.parent || undefined, warnDays: x.kind === "cert" ? +x.warnDays || 14 : undefined, keyword: x.kind === "http" && x.keyword ? String(x.keyword) : undefined };
    M.checks.push(ck); saveM(); arm(ck); setF(blank); setAdding(false); setErr("");
    if (M.alerts && "Notification" in window && Notification.permission === "default") Notification.requestPermission().catch(() => {}); emit(); };
  const remove = (id) => { clearInterval(M.timers[id]); M.checks = M.checks.filter(c => c.id !== id).map(c => c.parent === id ? { ...c, parent: undefined } : c); delete M.hist[id]; saveM(); emit(); };
  const setParent = (id, parent) => { if (parent === id) return; M.checks = M.checks.map(c => c.id === id ? { ...c, parent: parent || undefined } : c); saveM(); emit(); };
  const [pageErr, setPageErr] = useState(""), [pagePort, setPagePort] = useState(String(M.page.port));
  const toggle = () => { M.on = !M.on; saveM(); if (M.on) M.checks.forEach(arm); else Object.values(M.timers).forEach(clearInterval); emit(); };
  const fromDevices = () => { const have = new Set(M.checks.map(c => c.host)); const list = (devices || []).filter(d => (d.ip || d.host) && !have.has(d.ip || d.host)).slice(0, 50);
    for (const d of list) add({ name: d.name || d.ip, kind: "ping", host: d.ip || d.host, every: 60 }); if (!list.length) setErr("Every device with an IP address is already watched, or Devices has none."); };
  const n = { up: 0, down: 0, flaky: 0, wait: 0, blocked: 0 }; for (const c of M.checks) n[eff(c)]++;
  const fld = "nc2-in h-10 rounded-[10px] px-3 text-[13px]";
  return <div className="px-6 pb-6 space-y-3 text-[13px]" id="ncfMonitor">
    {!app && <div className={`${panel} flex gap-3 items-start`}><Laptop className="w-5 h-5 flex-none" style={{ color: G.warn }} /><div style={muted}>In a web page only web pages can be watched. Ping, port and SNMP checks run in the NetConfig desktop app.</div></div>}
    <div className="grid gap-3" style={{ gridTemplateColumns: "repeat(auto-fit,minmax(150px,1fr))" }}>
      {[["up", "Up", G.ok], ["down", "Down", G.bad], ["flaky", "Missed one check", G.warn], ...(n.blocked ? [["blocked", "Unreachable (parent down)", G.off]] : []), ["all", "Watched", G.blue]].map(([k, l, c]) => <div key={k} className="nct-stat" data-mon={k}><div className="text-[11px] uppercase tracking-wide" style={muted}>{l}</div><div className="text-[24px] font-bold" style={{ color: c }}>{k === "all" ? M.checks.length : n[k]}</div></div>)}</div>
    <div className="flex flex-wrap items-center gap-2">
      <button type="button" id="ncfMonAdd" onClick={() => setAdding(x => !x)} className="nct-go h-9 px-4 rounded-[10px] inline-flex items-center gap-2" style={vars(MON_C)}><Plus className="w-4 h-4" />Add a check</button>
      {devices && devices.length > 0 && <button type="button" id="ncfMonDevices" onClick={fromDevices} className="nc2-btn h-9 px-3.5 rounded-[10px]">Watch all my devices (ping)</button>}
      <button type="button" id="ncfMonToggle" onClick={toggle} className="nc2-btn h-9 px-3.5 rounded-[10px] inline-flex items-center gap-1.5">{M.on ? <><Pause className="w-4 h-4" />Pause</> : <><Play className="w-4 h-4" />Resume</>}</button>
      {M.checks.length > 0 && <button type="button" id="ncfMonNow" onClick={() => { M.checks.forEach(c => tick(c)); }} className="nc2-btn h-9 px-3.5 rounded-[10px] inline-flex items-center gap-1.5"><RefreshCw className="w-4 h-4" />Check now</button>}
      <span className="flex-1" />
      <label className="flex items-center gap-1.5" style={muted}><input type="checkbox" checked={M.alerts} onChange={(e) => { M.alerts = e.target.checked; saveM(); if (M.alerts && "Notification" in window) Notification.requestPermission().catch(() => {}); emit(); }} /><BellRing className="w-3.5 h-3.5" />Alerts</label>
      <label className="flex items-center gap-1.5" style={muted}><input type="checkbox" checked={M.sound} onChange={(e) => { M.sound = e.target.checked; saveM(); emit(); }} />Sound</label></div>
    {adding && <div className={`${panel} flex flex-wrap items-end gap-2.5`} id="ncfMonForm">
      <label className="flex flex-col gap-1.5 text-[12px]" style={{ color: "#9aa3ad" }}>Check<select aria-label="Check type" className={fld} value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value as any, port: e.target.value === "tcp" ? 22 : f.port })}>{KINDS.map(([k, l]) => <option key={k} value={k} disabled={!app && k !== "http"}>{l}</option>)}</select></label>
      <label className="flex flex-col gap-1.5 text-[12px] flex-1 min-w-[180px]" style={{ color: "#9aa3ad" }}>{f.kind === "http" ? "Web address" : "Address"}<input id="ncfMonHost" className={`${fld} mono`} value={f.host} onChange={(e) => setF({ ...f, host: e.target.value })} placeholder={f.kind === "http" ? "https://portal.hotel.com" : "10.0.0.1"} /></label>
      {f.kind === "tcp" && <label className="flex flex-col gap-1.5 text-[12px] w-24" style={{ color: "#9aa3ad" }}>Port<input className={`${fld} mono`} value={f.port} onChange={(e) => setF({ ...f, port: +e.target.value.replace(/\D/g, "") })} /></label>}
      {f.kind === "snmp" && <label className="flex flex-col gap-1.5 text-[12px] w-32" style={{ color: "#9aa3ad" }}>Community<input className={`${fld} mono`} value={f.community} onChange={(e) => setF({ ...f, community: e.target.value })} /></label>}
      {f.kind === "cert" && <label className="flex flex-col gap-1.5 text-[12px] w-36" style={{ color: "#9aa3ad" }}>Alert under (days)<input aria-label="Alert under days" className={`${fld} mono`} value={f.warnDays} onChange={(e) => setF({ ...f, warnDays: +e.target.value.replace(/\D/g, "") })} /></label>}
      {f.kind === "http" && app && <label className="flex flex-col gap-1.5 text-[12px] w-40" style={{ color: "#9aa3ad" }}>Page must contain<input aria-label="Keyword" className={fld} value={f.keyword} onChange={(e) => setF({ ...f, keyword: e.target.value })} placeholder="optional: Welcome" /></label>}
      {M.checks.length > 0 && <label className="flex flex-col gap-1.5 text-[12px]" style={{ color: "#9aa3ad" }}>Depends on<select aria-label="Depends on" id="ncfMonParent" className={fld} value={f.parent} onChange={(e) => setF({ ...f, parent: e.target.value })}><option value="">nothing</option>{M.checks.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>}
      <label className="flex flex-col gap-1.5 text-[12px] flex-1 min-w-[140px]" style={{ color: "#9aa3ad" }}>Name<input id="ncfMonName" className={fld} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="Core switch" /></label>
      <label className="flex flex-col gap-1.5 text-[12px]" style={{ color: "#9aa3ad" }}>Every<select aria-label="Every" className={fld} value={f.every} onChange={(e) => setF({ ...f, every: +e.target.value })}>{[[30, "30 seconds"], [60, "1 minute"], [300, "5 minutes"], [900, "15 minutes"]].map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
      <button type="button" id="ncfMonSave" onClick={() => add()} className="nct-go h-10 px-4 rounded-[10px]" style={vars(MON_C)}>Start watching</button>
      {err && <div className="w-full" style={{ color: G.bad }}>{err}</div>}</div>}
    {!adding && err && <div style={{ color: G.bad }}>{err}</div>}
    <div className="nct-panel rounded-[14px] border border-[#2a2e34] bg-[#1a1d21] overflow-x-auto"><table className="w-full text-[12.5px]" id="ncfMonTable"><thead><tr style={muted}><th></th><th>Name</th><th>Check</th><th>Last result</th><th>Response</th><th>Uptime</th><th>History</th><th></th></tr></thead>
      <tbody>{M.checks.map(c => { const l = M.hist[c.id] || [], s = eff(c), last = l[l.length - 1], sc = s === "up" ? G.ok : s === "down" ? G.bad : s === "flaky" ? G.warn : G.off, t = since(l), par = M.checks.find(x => x.id === c.parent);
        return <tr key={c.id} data-check={c.name}><td className="w-6"><span className={`block w-2.5 h-2.5 rounded-full ${s === "down" ? "animate-pulse" : ""}`} style={{ background: sc, boxShadow: `0 0 0 4px ${a(sc, .18)}` }} /></td>
          <td><div className="font-semibold text-slate-100">{c.name}</div><div style={muted}>{s === "up" ? "Up" : s === "down" ? "Down" : s === "flaky" ? "Missed a check" : s === "blocked" ? `Unreachable: ${par ? par.name : "parent"} is down` : "Checking…"}{t ? ` for ${ago(t)}` : ""}</div>
            {M.checks.length > 1 && <select aria-label={`${c.name} depends on`} data-parent-of={c.name} className="mt-1 bg-transparent text-[11px] border border-[#2a2e34] rounded px-1" style={muted} value={c.parent || ""} onChange={(e) => setParent(c.id, e.target.value)}><option value="">depends on nothing</option>{M.checks.filter(x => x.id !== c.id).map(x => <option key={x.id} value={x.id}>depends on {x.name}</option>)}</select>}</td>
          <td className="mono">{(KINDS.find(k => k[0] === c.kind) || [])[1]} {c.host}{c.port ? `:${c.port}` : ""}<div style={muted}>every {c.every < 60 ? `${c.every}s` : `${c.every / 60} min`}</div></td>
          <td style={{ color: last && !last.ok ? "#fecaca" : undefined }}>{last ? last.detail : "-"}</td><td className="mono">{last && last.ms != null ? `${last.ms} ms` : "-"}</td>
          <td className="mono" style={{ color: uptime(l) == null ? undefined : uptime(l) >= 99 ? G.ok : uptime(l) >= 95 ? G.warn : G.bad }}>{uptime(l) == null ? "-" : `${uptime(l)}%`}</td><td><Spark l={l} /></td>
          <td className="w-8"><button type="button" aria-label={`Stop watching ${c.name}`} className="text-slate-500 hover:text-red-300" onClick={() => remove(c.id)}><Trash2 className="w-4 h-4" /></button></td></tr>; })}</tbody></table>
      {!M.checks.length && <div className="p-6 text-center" style={muted}>Nothing is watched yet. Add a switch, the firewall, the PMS server or the guest portal, and NetConfig tells you when one goes down.</div>}</div>
    {M.events.length > 0 && <div className={`${panel} space-y-1.5`} id="ncfMonEvents"><h3 className="m-0 text-[14px] font-semibold text-slate-100">What happened</h3>
      {M.events.slice(0, 30).map((e, i) => <div key={i} className="flex items-center gap-2"><Icon s={e.up ? "ok" : "bad"} /><span className="mono" style={muted}>{new Date(e.at).toLocaleTimeString()}</span><span className="font-semibold">{e.name}</span><span>{e.up ? "came back up" : "went down"}</span><span style={muted}>· {e.detail}</span></div>)}</div>}
    {app && desktop() && desktop().diag && <div className={`${panel} flex flex-wrap items-center gap-2.5`} id="ncfMonPage"><Globe className="w-4 h-4" style={{ color: MON_C }} /><span className="font-semibold text-slate-100">Status page</span><span style={muted}>for the front desk or the team, on this network</span>
      <input aria-label="Status page title" className="nc2-in h-8 rounded-md px-2.5 text-[12.5px] w-48" value={M.page.title} disabled={M.page.on} onChange={(e) => { M.page.title = e.target.value; saveM(); emit(); }} />
      <input aria-label="Status page port" className="nc2-in h-8 rounded-md px-2.5 text-[12.5px] w-20 mono" value={pagePort} disabled={M.page.on} onChange={(e) => setPagePort(e.target.value.replace(/\D/g, ""))} />
      {!M.page.on ? <button type="button" id="ncfMonPageStart" className="nc2-btn h-8 px-3 rounded-md text-[12px]" onClick={async () => { M.page.port = +pagePort || 8099; const r = await startPage(); setPageErr(r.ok ? "" : r.message); }}>Publish</button>
        : <button type="button" id="ncfMonPageStop" className="nc2-btn h-8 px-3 rounded-md text-[12px]" onClick={() => stopPage()}>Stop publishing</button>}
      {M.page.on && M.page.urls.map(u => <a key={u} className="mono text-[12px]" style={{ color: G.blue }} href={u} target="_blank" rel="noreferrer">{u}</a>)}{pageErr && <span style={{ color: G.bad }}>{pageErr}</span>}</div>}
    <p className="m-0" style={muted}>A check counts as down after two misses in a row. A check that depends on one that is down shows "unreachable" and sends no alert of its own. Alerts go to the channels in Tools › Schedules and alerts. The monitor keeps running while NetConfig is open, even with this tab closed.</p>
  </div>;
}
export const _monitorTest = { M, state, uptime, tick, eff }
