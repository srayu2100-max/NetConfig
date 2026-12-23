// The team folder's merge (electron/team.js keeps the files). Each computer's file holds every shared record with the
// time it last changed; the newest change wins, record by record. A deleted record stays in the file as deleted, so it
// goes away on the other computers too instead of coming back from them.

type Rec = Record<string, any>;
export type Entry = { at: number; d?: Rec; del?: 1 };
export type Recs = Record<string, Entry>;
export const KINDS: [string, string, string[]][] = [["sessions", "Sessions and send groups", ["sessions", "sendgroups"]], ["snippets", "Snippets", ["snippets"]], ["scripts", "Scripts", ["scripts"]], ["devices", "Devices", ["devices"]], ["ipplan", "IP plan", ["vlans", "prefixes", "ips"]]];
const PATH = /^netconfig\/d\/([a-z]+)\/[\w-]{1,80}$/;
// What stays on each computer: passwords from its own vault, its key files, logon actions (they can hold passwords) and what depends on its screen or disk.
export const OWN: Record<string, string[]> = { sessions: ["cred", "jumpCred", "otpCred", "keyPath", "certPath", "pkcs", "logon", "display", "record", "teamOut"], devices: ["cred"] };
// If someone else changes where a session goes, the passwords chosen for it here are taken off it, so they are never sent to an address this person hasn't seen.
const AIM = ["host", "port", "proto", "jump"], CREDS = ["cred", "jumpCred", "otpCred", "logon"];
const colOf = (p: string) => (PATH.exec(p) || [])[1] || "";
export const same = (a: any, b: any): boolean => canon(a) === canon(b);
const canon = (v: any): string => Array.isArray(v) ? `[${v.map(canon).join()}]` : v && typeof v === "object" ? `{${Object.keys(v).filter((k) => v[k] !== undefined).sort().map((k) => JSON.stringify(k) + ":" + canon(v[k])).join()}}` : JSON.stringify(v ?? null);
const strip = (col: string, r: Rec) => { const o: Rec = {}; for (const [k, v] of Object.entries(r)) if (!(OWN[col] || []).includes(k) && k !== "__proto__" && v !== undefined) o[k] = v; return o; };
const shared = (col: string, r: Rec) => !(col === "sessions" && (r.proto === "local" || r.teamOut));   // a local terminal is this computer's own
const MONTHS6 = 180 * 864e5;

export type Merged = { held: string[]; apply: Record<string, Rec | null>; out: Recs; retargeted: string[] };
export function merge(o: { local: Record<string, Rec>; mine: Recs | null; others: Recs[]; kinds: string[]; restored?: boolean; allowGone?: boolean; now: number }): Merged {
  const cols = new Set(KINDS.filter(([k]) => o.kinds.includes(k)).flatMap(([, , c]) => c)), ok = (p: string) => cols.has(colOf(p));
  const good = (p: string, e: any): e is Entry => ok(p) && !!e && Number.isFinite(e.at) && (e.del === 1 || (!!e.d && typeof e.d === "object" && !Array.isArray(e.d)));
  const mine = o.mine || {}, best: Recs = {}, gone: string[] = []; let had = 0;
  for (const [p, r] of Object.entries(o.local)) { const col = colOf(p); if (!ok(p) || !shared(col, r)) continue;
    const d = strip(col, r), m = good(p, mine[p]) ? mine[p] : null, t = Date.parse(r.updatedAt) || 0;
    // A change made here comes after what this computer last knew, whatever its clock says.
    best[p] = m && (o.restored || (!m.del && same(m.d, d))) ? m : { at: Math.max(t, m ? m.at + 1 : 0), d }; }
  for (const [p, m] of Object.entries(mine)) { if (!good(p, m)) continue; if (!m.del) had++; if (best[p]) continue;
    if (m.del || o.restored) best[p] = m; else { gone.push(p); best[p] = { at: Math.max(o.now, m.at + 1), del: 1 }; } }
  // Many records gone at once is more likely a lost data file than a decision, so nothing is sent or changed until the person says.
  if (!o.allowGone && gone.length > 5 && gone.length > had * 0.2) return { held: gone, apply: {}, out: {}, retargeted: [] };
  for (const recs of o.others) for (const [p, e] of Object.entries(recs)) { if (!good(p, e)) continue; const b = best[p]; if (!b || e.at > b.at || (e.at === b.at && canon(e) > canon(b))) best[p] = e; }
  const apply: Merged["apply"] = {}, out: Recs = {}, retargeted: string[] = [];
  for (const [p, e] of Object.entries(best)) { const col = colOf(p), l = o.local[p]; if (l && !shared(col, l)) continue;
    if (e.del) { if (l) apply[p] = null; if (e.at > o.now - MONTHS6) out[p] = { at: e.at, del: 1 }; continue; }
    const d = strip(col, e.d!); out[p] = { at: e.at, d }; if (l && same(strip(col, l), d)) continue;
    const next: Rec = { ...d }; if (l) { for (const k of OWN[col] || []) if (l[k] !== undefined) next[k] = l[k];
      if (col === "sessions" && AIM.some((k) => String(l[k] ?? "") !== String(d[k] ?? "")) && CREDS.some((k) => next[k])) { for (const k of CREDS) delete next[k]; retargeted.push(String(d.name || "")); } }
    apply[p] = next; }
  return { held: [], apply, out, retargeted };
}
