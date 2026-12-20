// DNS, WHOIS and mail record checks for the new tools (owner, 20 Dec 2026: "ok add it", then "add with good UI design").
// In the desktop app the questions go through this computer (electron/lookups.js), so a DNS server can be chosen and the
// answers are the ones this network gets. In a web page they go to a public DNS-over-HTTPS service (Cloudflare or Google)
// and to rdap.org, which answer web pages.
import { desktop } from "../../lib/desktop";

export const look = () => { const d = desktop(); return d && d.look ? d.look : null; };
export const TYPES = ["A", "AAAA", "CNAME", "MX", "NS", "TXT", "SOA", "PTR", "SRV", "CAA"] as const;
const NUM = { A: 1, NS: 2, CNAME: 5, SOA: 6, PTR: 12, MX: 15, TXT: 16, AAAA: 28, SRV: 33, CAA: 257 };
export type Answer = { type: string; value: string; ttl?: number; priority?: number };
export type DnsResult = { ok: boolean; name?: string; type?: string; server?: string; ms?: number; answers: Answer[]; code?: string; message?: string };
export const DOH = [["cloudflare", "Cloudflare (1.1.1.1)", "https://cloudflare-dns.com/dns-query"], ["google", "Google (8.8.8.8)", "https://dns.google/resolve"]];
const isIp4 = (s) => /^(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)$/.test(String(s || "").trim());
export const isIp = (s) => isIp4(s) || /^[0-9a-f:]+$/i.test(String(s || "").trim()) && String(s).includes(":");
export const ptrName = (ip) => isIp4(ip) ? `${ip.trim().split(".").reverse().join(".")}.in-addr.arpa`
  : (() => { const h = expand6(ip); return h ? `${h.replace(/:/g, "").split("").reverse().join(".")}.ip6.arpa` : ip; })();
function expand6(ip) { const s = String(ip).trim().toLowerCase(); if (!/^[0-9a-f:]+$/.test(s)) return ""; const [l, r] = s.split("::"); const L = l ? l.split(":") : [], R = r != null && r ? r.split(":") : [];
  const fill = s.includes("::") ? 8 - L.length - R.length : 0; const all = [...L, ...Array(fill).fill("0"), ...R]; return all.length === 8 ? all.map(x => x.padStart(4, "0")).join(":") : ""; }
const RCODE = { 2: ["ESERVFAIL", "The DNS server failed to answer (SERVFAIL)."], 3: ["ENOTFOUND", "That name doesn't exist (NXDOMAIN)."], 5: ["EREFUSED", "The DNS server refused the question."] };

// One DNS question. server: an IP (desktop app) or "cloudflare" / "google" (web page, or chosen in the app).
export async function dnsQuery(name: string, type: string, server = ""): Promise<DnsResult> {
  name = String(name || "").trim().replace(/\.$/, ""); const L = look();
  if (type === "PTR" && isIp(name)) name = L && !DOH.some(d => d[0] === server) ? name : ptrName(name);
  if (L && !DOH.some(d => d[0] === server)) { try { const r = await L.dns({ name, type, server }); return { answers: [], ...r }; } catch (e) { return { ok: false, answers: [], message: e.message }; } }
  const svc = DOH.find(d => d[0] === server) || DOH[0], t0 = performance.now();
  try {
    const r = await fetch(`${svc[2]}?name=${encodeURIComponent(name)}&type=${type}`, { headers: { Accept: "application/dns-json" }, cache: "no-store", signal: AbortSignal.timeout(8000) });
    if (!r.ok) throw new Error(`The DNS service answered ${r.status}.`); const j = await r.json(), ms = Math.round(performance.now() - t0);
    if (j.Status && j.Status !== 0) { const [code, message] = RCODE[j.Status] || ["ERR", `DNS error ${j.Status}.`]; return { ok: code === "ENOTFOUND", name, type, server: svc[1], ms, answers: [], code, message }; }
    const answers = (j.Answer || []).filter(a => a.type === NUM[type]).map(a => { const d = String(a.data || "");
      if (type === "MX") { const [p, ...h] = d.split(/\s+/); return { type, value: h.join(" ").replace(/\.$/, ""), priority: +p, ttl: a.TTL }; }
      if (type === "TXT") return { type, value: d.replace(/^"|"$/g, "").replace(/"\s*"/g, ""), ttl: a.TTL };
      return { type, value: d.replace(/\.$/, ""), ttl: a.TTL }; });
    if (type === "MX") answers.sort((a, b) => a.priority - b.priority);
    return { ok: true, name, type, server: svc[1], ms, answers, ...(answers.length ? {} : { code: "ENODATA", message: "The name exists but has no record of this type." }) };
  } catch (e) { return { ok: false, name, type, server: svc[1], answers: [], message: e.name === "TimeoutError" ? "The DNS service didn't answer." : `The DNS service couldn't be reached (${e.message}).` }; }
}
export const txt = async (name, server = "") => (await dnsQuery(name, "TXT", server)).answers.map(a => a.value);

// ---------- SPF ----------
export type Spf = { record: string; count: number; all: string; mechanisms: string[]; lookups: number; tree: { name: string; record: string; lookups: number }[]; problems: string[]; good: string[] };
const LOOKUP_MECH = /^[+\-~?]?(include:|a\b|a:|a\/|mx\b|mx:|mx\/|ptr|exists:|redirect=)/i;
export async function checkSpf(domain: string, server = ""): Promise<Spf> {
  const tree = [], problems = [], good = []; let lookups = 0;
  const walk = async (d, depth) => { const recs = (await txt(d, server)).filter(t => /^v=spf1(\s|$)/i.test(t)); if (!recs.length) return null;
    const rec = recs[0], parts = rec.split(/\s+/).slice(1), mine = parts.filter(p => LOOKUP_MECH.test(p)).length; lookups += mine; tree.push({ name: d, record: rec, lookups: mine });
    if (depth < 8) for (const p of parts) { const m = p.match(/^[+\-~?]?include:(.+)$/i) || p.match(/^redirect=(.+)$/i); if (m) { const r = await walk(m[1], depth + 1); if (r === null) problems.push(`${m[1]} (included) has no SPF record, so receivers treat this as an error (permerror).`); } }
    return recs; };
  const recs = (await txt(domain, server)).filter(t => /^v=spf1(\s|$)/i.test(t));
  if (!recs.length) return { record: "", count: 0, all: "", mechanisms: [], lookups: 0, tree: [], problems: ["There is no SPF record. Anyone can send mail as this domain, and much of it lands in spam."], good };
  if (recs.length > 1) problems.push(`There are ${recs.length} SPF records. A domain may have only one: receivers reject both (permerror). Merge them.`);
  await walk(domain, 0); const rec = recs[0], parts = rec.split(/\s+/).slice(1), all = (parts.find(p => /^[+\-~?]?all$/i.test(p)) || "").toLowerCase();
  if (lookups > 10) problems.push(`It needs ${lookups} DNS lookups. The limit is 10, so receivers fail SPF (permerror). Remove includes you don't use.`); else good.push(`${lookups} of the 10 allowed DNS lookups.`);
  if (all === "+all" || all === "all") problems.push("+all lets every server on the internet send as this domain. Use ~all or -all.");
  else if (all === "?all") problems.push("?all (neutral) gives no protection. Use ~all or -all.");
  else if (all === "~all") good.push("~all: mail from other servers is marked as suspicious (soft fail).");
  else if (all === "-all") good.push("-all: mail from other servers is rejected (hard fail).");
  else if (!parts.some(p => /^redirect=/i.test(p))) problems.push("The record doesn't end with ~all or -all, so it says nothing about other servers.");
  if (parts.some(p => /^[+\-~?]?ptr/i.test(p))) problems.push("ptr is slow and deprecated; most receivers ignore it.");
  return { record: rec, count: recs.length, all, mechanisms: parts, lookups, tree, problems, good };
}

// ---------- DMARC ----------
export type Dmarc = { record: string; tags: Record<string, string>; problems: string[]; good: string[]; explain: [string, string][] };
export async function checkDmarc(domain: string, server = ""): Promise<Dmarc> {
  const recs = (await txt(`_dmarc.${domain}`, server)).filter(t => /^v=DMARC1/i.test(t)), problems = [], good = [], explain: [string, string][] = [];
  if (!recs.length) return { record: "", tags: {}, problems: ["There is no DMARC record (_dmarc." + domain + "). Gmail and Yahoo require one from bulk senders, and without it spoofed mail isn't stopped."], good, explain };
  if (recs.length > 1) problems.push("There is more than one DMARC record; receivers ignore all of them.");
  const tags = Object.fromEntries(recs[0].split(";").map(s => s.trim()).filter(Boolean).map(s => { const i = s.indexOf("="); return [s.slice(0, i).trim().toLowerCase(), s.slice(i + 1).trim()]; }));
  const P = { none: "only watch: failing mail is still delivered", quarantine: "failing mail goes to spam", reject: "failing mail is refused" };
  explain.push(["Policy (p)", tags.p ? `${tags.p}: ${P[tags.p.toLowerCase()] || "unknown value"}` : "missing"]);
  if (tags.sp) explain.push(["Subdomains (sp)", `${tags.sp}: ${P[tags.sp.toLowerCase()] || "unknown value"}`]);
  explain.push(["Applies to (pct)", `${tags.pct || "100"}% of failing mail`]);
  explain.push(["Reports to (rua)", tags.rua ? tags.rua.replace(/mailto:/gi, "") : "nobody: you get no reports"]);
  if (tags.ruf) explain.push(["Failure reports (ruf)", tags.ruf.replace(/mailto:/gi, "")]);
  explain.push(["DKIM alignment (adkim)", (tags.adkim || "r") === "s" ? "strict: the exact domain" : "relaxed: subdomains count"]);
  explain.push(["SPF alignment (aspf)", (tags.aspf || "r") === "s" ? "strict: the exact domain" : "relaxed: subdomains count"]);
  if (!tags.p) problems.push("The record has no p= policy, so it is ignored.");
  else if (tags.p.toLowerCase() === "none") problems.push("p=none only watches. Once the reports look right, move to quarantine, then reject.");
  else good.push(`p=${tags.p}: spoofed mail is ${tags.p.toLowerCase() === "reject" ? "refused" : "sent to spam"}.`);
  if (!tags.rua) problems.push("Add rua=mailto:… to get daily reports of who sends mail as this domain.");
  if (tags.pct && +tags.pct < 100) problems.push(`pct=${tags.pct}: the policy applies to only part of the failing mail.`);
  return { record: recs[0], tags, problems, good, explain };
}

// ---------- DKIM ----------
export const SELECTORS = ["google", "selector1", "selector2", "default", "dkim", "mail", "k1", "k2", "k3", "s1", "s2", "smtp", "mx", "sig1", "fm1", "fm2", "fm3", "zoho", "protonmail", "mandrill", "smtpapi", "everlytickey1", "mxvault", "20230601", "20221208", "20210112", "20161025", "amazonses", "cm", "pm", "mailjet"];
export type Dkim = { selector: string; record: string; keyType: string; bits: number | null; problems: string[] };
export async function checkDkim(domain: string, selector: string, server = ""): Promise<Dkim | null> {
  const recs = (await txt(`${selector}._domainkey.${domain}`, server)).filter(t => /(^|;)\s*(v=DKIM1|p=|k=)/i.test(t)); if (!recs.length) return null;
  const rec = recs[0], tags = Object.fromEntries(rec.split(";").map(s => s.trim()).filter(Boolean).map(s => { const i = s.indexOf("="); return [s.slice(0, i).trim().toLowerCase(), s.slice(i + 1).replace(/\s+/g, "")]; }));
  const keyType = (tags.k || "rsa").toLowerCase(), p = tags.p || "", problems = []; let bits = null;
  if (!p) problems.push("The key is empty (p=): this selector has been revoked.");
  else if (keyType === "ed25519") bits = 256;
  else { const n = Math.floor(p.length * 3 / 4) - (p.endsWith("==") ? 2 : p.endsWith("=") ? 1 : 0); bits = n >= 540 ? 4096 : n >= 290 ? 2048 : n >= 160 ? 1024 : 512; if (bits < 1024) problems.push(`A ${bits}-bit key is too short; receivers ignore it. Use 2048 bits.`); else if (bits === 1024) problems.push("1024-bit keys still work, but 2048 bits is the advice now."); }
  if (tags.t && /y/.test(tags.t)) problems.push("t=y: the domain says it is still testing DKIM, so receivers may ignore it.");
  return { selector, record: rec, keyType, bits, problems };
}

// ---------- WHOIS (RDAP) and the AS of an IP ----------
const vcard = (e) => { const v = (e && e.vcardArray && e.vcardArray[1]) || []; const g = (k) => (v.find(x => x[0] === k) || [])[3]; return { name: g("fn") || "", email: g("email") || "", org: g("org") || "" }; };
const entities = (j) => { const out = []; const walk = (l) => { for (const e of l || []) { out.push(e); walk(e.entities); } }; walk(j.entities); return out; };
const ev = (j, a) => ((j.events || []).find(e => e.eventAction === a) || {}).eventDate || "";
export type Whois = { kind: string; title: string; rows: [string, string][]; url: string };
export function summarize(kind: string, j: any, url = ""): Whois {
  const ents = entities(j), role = (r) => ents.filter(e => (e.roles || []).includes(r)).map(vcard).filter(v => v.name || v.email);
  const rows: [string, string][] = [], add = (k, v) => { if (v) rows.push([k, String(v)]); };
  const day = (s) => s ? String(s).slice(0, 10) : "";
  if (kind === "ip") { add("Network name", j.name); add("Range", j.startAddress && `${j.startAddress} – ${j.endAddress}`); add("CIDR", (j.cidr0_cidrs || []).map(c => `${c.v4prefix || c.v6prefix}/${c.length}`).join(", "));
    add("Owner", (role("registrant")[0] || {}).name || (role("administrative")[0] || {}).name); add("Country", j.country); add("Type", j.type);
    add("Abuse contact", role("abuse").map(v => v.email || v.name).join(", ")); add("Registered", day(ev(j, "registration"))); add("Last changed", day(ev(j, "last changed"))); add("Handle", j.handle);
    return { kind, title: j.name || j.handle || "", rows, url }; }
  if (kind === "autnum") { add("AS name", j.name); add("AS number", j.startAutnum && `AS${j.startAutnum}${j.endAutnum && j.endAutnum !== j.startAutnum ? ` – AS${j.endAutnum}` : ""}`);
    add("Owner", (role("registrant")[0] || {}).name); add("Country", j.country); add("Abuse contact", role("abuse").map(v => v.email || v.name).join(", ")); add("Registered", day(ev(j, "registration")));
    return { kind, title: j.name || `AS${j.startAutnum}`, rows, url }; }
  add("Domain", (j.ldhName || "").toLowerCase()); add("Registrar", (role("registrar")[0] || {}).name); add("Registered", day(ev(j, "registration"))); add("Expires", day(ev(j, "expiration")));
  add("Last changed", day(ev(j, "last changed"))); add("Name servers", (j.nameservers || []).map(n => String(n.ldhName || "").toLowerCase()).join(", ")); add("Status", (j.status || []).join(", "));
  add("Owner", (role("registrant")[0] || {}).org || (role("registrant")[0] || {}).name); add("Abuse contact", role("abuse").map(v => v.email).filter(Boolean).join(", "));
  return { kind, title: (j.ldhName || "").toLowerCase(), rows, url };
}
export async function whois(q: string): Promise<{ ok: boolean; message?: string; info?: Whois }> {
  q = String(q || "").trim(); if (!q) return { ok: false, message: "Type an IP address, a domain or an AS number." };
  const L = look(); let r;
  if (L) r = await L.rdap({ q });
  else { const kind = /^(AS)?\d+$/i.test(q) ? "autnum" : isIp(q) ? "ip" : "domain", url = `https://rdap.org/${kind}/${encodeURIComponent(kind === "autnum" ? q.replace(/^AS/i, "") : q)}`;
    try { const x = await fetch(url, { headers: { Accept: "application/rdap+json" }, signal: AbortSignal.timeout(9000) }); r = x.status === 404 ? { ok: false, message: "No WHOIS record was found for that." } : x.ok ? { ok: true, kind, url, data: await x.json() } : { ok: false, message: `The WHOIS server answered ${x.status}.` }; }
    catch (e) { r = { ok: false, message: "The WHOIS server couldn't be reached from this page. The desktop app asks it directly." }; } }
  if (!r || !r.ok) return { ok: false, message: (r && r.message) || "The lookup failed." };
  return { ok: true, info: summarize(r.kind, r.data, r.url) };
}
// The AS (network operator) an IPv4 address belongs to, from Team Cymru's DNS service.
export async function asnOf(ip: string, server = "") {
  if (!isIp4(ip)) return null; const t = (await txt(`${ip.split(".").reverse().join(".")}.origin.asn.cymru.com`, server))[0]; if (!t) return null;
  const [asn, prefix, cc] = t.split("|").map(s => s.trim()), n = (await txt(`AS${asn.split(" ")[0]}.asn.cymru.com`, server))[0] || "";
  return { asn: asn.split(" ")[0], prefix, country: cc, name: (n.split("|")[4] || "").trim() };
}

// ---------- blacklists (web page fallback; the desktop app asks through this computer) ----------
export const DNSBL = [["zen.spamhaus.org", "Spamhaus ZEN"], ["bl.spamcop.net", "SpamCop"], ["b.barracudacentral.org", "Barracuda"], ["dnsbl.sorbs.net", "SORBS"],
  ["psbl.surriel.com", "PSBL"], ["bl.mailspike.net", "Mailspike"], ["dnsbl-1.uceprotect.net", "UCEPROTECT 1"], ["dnsbl.dronebl.org", "DroneBL"], ["ix.dnsbl.manitu.net", "NiX Spam"]];
export type BlRow = { zone: string; name: string; state: "listed" | "clean" | "unknown"; codes?: string[]; note?: string };
export async function blacklist(q: string): Promise<{ ok: boolean; ip?: string; lists?: BlRow[]; message?: string }> {
  const L = look(); if (L) return L.blacklist({ ip: q });
  let ip = String(q || "").trim(); if (!isIp4(ip)) { const a = (await dnsQuery(ip, "A")).answers[0]; if (!a) return { ok: false, message: `${q} couldn't be found.` }; ip = a.value; }
  const rev = ip.split(".").reverse().join(".");
  const lists = await Promise.all(DNSBL.map(async ([zone, name]) => { const r = await dnsQuery(`${rev}.${zone}`, "A");
    if (!r.ok) return { zone, name, state: "unknown", note: r.message } as BlRow; if (!r.answers.length) return { zone, name, state: "clean" } as BlRow;
    const codes = r.answers.map(a => a.value); if (codes.some(c => /^127\.255\.255\./.test(c) || c === "127.0.0.255")) return { zone, name, state: "unknown", note: "This list doesn't answer public DNS services. The desktop app asks it directly." } as BlRow;
    return { zone, name, state: "listed", codes, note: (await txt(`${rev}.${zone}`)).join(" ") } as BlRow; }));
  return { ok: true, ip, lists };
}
