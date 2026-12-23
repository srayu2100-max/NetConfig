// Config search across every backup, and rollback to a kept version through Run on many (roadmap Must 2, 21 Dec 2026).
//
// search(): finds a word or a regular expression in the newest version of every device, or in every version kept,
// with the line numbers and the lines around each hit (like rConfig's config search).
// rollback(): the commands that turn the device's current config back into a kept version, for the CLI families where
// that can be done line by line: Cisco IOS/IOS-XE, Catalyst 1300/CBS, Aruba CX and AOS-S (no …), Comware and Huawei
// (undo …) and Junos (delete / set). The lines go to Run on many, so they are shown in a dry run, confirmed, sent with
// checks after, and written to the audit log. FortiOS and RouterOS have no safe line-by-line undo: for them the
// answer says so and gives the kept version to restore with the vendor's own restore.

export type Hit = { device: string; name: string; version: string; at: string; latest: boolean; matches: { n: number; line: string; before: string[]; after: string[] }[] };

export function matcher(q: string, regex = false, caseSens = false): ((l: string) => boolean) | null {
  q = String(q || ""); if (!q.trim()) return null;
  if (regex) { try { const re = new RegExp(q, caseSens ? "" : "i"); return (l) => re.test(l); } catch (e) { return null; } }
  const n = caseSens ? q : q.toLowerCase(); return (l) => (caseSens ? l : l.toLowerCase()).includes(n);
}

export function search(configs: any[], devices: any[], q: string, o: { regex?: boolean; caseSens?: boolean; all?: boolean; context?: number; max?: number } = {}): { hits: Hit[]; lines: number; error: string } {
  const m = matcher(q, o.regex, o.caseSens); if (!m) return { hits: [], lines: 0, error: o.regex && String(q || "").trim() ? "That isn't a valid regular expression." : "" };
  const ctx = o.context == null ? 1 : o.context, max = o.max || 2000, byDev = new Map<string, any[]>();
  for (const c of configs || []) { if (!c || !c.device) continue; if (!byDev.has(c.device)) byDev.set(c.device, []); byDev.get(c.device).push(c); }
  const hits: Hit[] = []; let total = 0;
  for (const [dev, vs] of byDev) {
    vs.sort((a, b) => String(b.at).localeCompare(String(a.at)));
    const D = (devices || []).find((d) => d.id === dev), name = D ? D.name : "(a removed device)";
    for (const [i, v] of (o.all ? vs : vs.slice(0, 1)).entries()) {
      const L = String(v.text || "").split("\n"), found = [];
      L.forEach((l, k) => { if (m(l) && total < max) { total++; found.push({ n: k + 1, line: l, before: L.slice(Math.max(0, k - ctx), k), after: L.slice(k + 1, k + 1 + ctx) }); } });
      if (found.length) hits.push({ device: dev, name, version: v.id, at: v.at, latest: i === 0, matches: found });
    }
  }
  hits.sort((a, b) => a.name.localeCompare(b.name) || String(b.at).localeCompare(String(a.at)));
  return { hits, lines: total, error: "" };
}

// ---------- rollback ----------
const SKIP = /^(!.*|#.*|end|return|exit|Building configuration.*|Current configuration.*|version \S+.*|\s*)$/i;
type Block = { line: string; kids: string[] };
// Top-level lines with the indented lines under them (IOS-style and Comware/Huawei-style configs).
export function blocks(text: string): Map<string, Block> {
  const out = new Map<string, Block>(); let cur: Block | null = null;
  for (const raw of String(text || "").split("\n")) { const l = raw.replace(/\s+$/, "");
    if (!l.trim() || SKIP.test(l.trim()) && !/^\s/.test(l)) { if (!/^\s/.test(l)) cur = null; continue; }
    if (/^\s/.test(l)) { if (cur && !/^\s*(!|#|exit)\s*$/.test(l)) cur.kids.push(l.trim()); continue; }
    let k = l.trim(), n = 2; while (out.has(k)) k = `${l.trim()}\u0000${n++}`;   // a repeated top line (rare) is kept apart
    cur = { line: l.trim(), kids: [] }; out.set(k, cur);
  }
  return out;
}
const NEG: Record<string, string> = { ios: "no", cbs: "no", aruba: "no", aoss: "no", comware: "undo", huawei: "undo" };
const WRAP: Record<string, [string, string]> = { ios: ["configure terminal", "end"], cbs: ["configure terminal", "end"], aruba: ["configure terminal", "end"], aoss: ["configure terminal", "end"], comware: ["system-view", "return"], huawei: ["system-view", "return"], junos: ["configure", ""] };
export const SAVE: Record<string, string> = { ios: "write memory", cbs: "write memory", aruba: "write memory", aoss: "write memory", comware: "save force", huawei: "save\ny", junos: "commit and-quit" };
// "no no shutdown" is "shutdown"; "undo undo x" the same.
const negate = (neg: string, l: string) => l.startsWith(`${neg} `) ? l.slice(neg.length + 1) : `${neg} ${l}`;

export function rollback(vendor: string, current: string, target: string): { ok: boolean; lines: string[]; removed: number; added: number; message: string } {
  const v = vendor || "ios";
  if (v === "junos") {
    const set = (t: string) => new Set(String(t || "").split("\n").map((l) => l.trim()).filter((l) => /^set /.test(l)));
    const A = set(current), B = set(target); if (!A.size || !B.size) return { ok: false, lines: [], removed: 0, added: 0, message: "Junos versions must be in set form (show configuration | display set) to roll back line by line." };
    const del = [...A].filter((l) => !B.has(l)).map((l) => `delete ${l.slice(4)}`), add = [...B].filter((l) => !A.has(l));
    return { ok: true, lines: del.length + add.length ? [WRAP.junos[0], ...del, ...add, "show | compare"] : [], removed: del.length, added: add.length, message: "" };
  }
  const neg = NEG[v];
  if (!neg) return { ok: false, lines: [], removed: 0, added: 0, message: `${v === "fortios" ? "FortiOS" : v === "mikrotik" ? "RouterOS" : "This device"} can't be rolled back safely line by line. Save the kept version as a file and restore it with the device's own restore (FortiOS: System › Configuration › Restore; RouterOS: /import).` };
  const A = blocks(current), B = blocks(target), L: string[] = []; let removed = 0, added = 0;
  // Lines in the current config that the kept version doesn't have: undone (a removed section goes with its lines).
  for (const [k, a] of A) {
    const b = B.get(k);
    if (!b) { removed++;
      // A physical port can't be removed: its lines are undone. Anything else (a VLAN, an SVI, a route) is removed.
      if (/^interface /i.test(a.line) && !/^interface (vlan|loopback|port-channel|tunnel|bridge-aggregation|lag|vlanif|eth-trunk)/i.test(a.line)) { if (a.kids.length) L.push(a.line, ...a.kids.map((x) => ` ${negate(neg, x)}`)); }
      else L.push(negate(neg, a.line));
      continue; }
    const gone = a.kids.filter((x) => !b.kids.includes(x)), come = b.kids.filter((x) => !a.kids.includes(x));
    if (gone.length || come.length) { L.push(a.line, ...gone.map((x) => ` ${negate(neg, x)}`), ...come.map((x) => ` ${x}`)); removed += gone.length; added += come.length; }
  }
  // Lines the kept version has and the device doesn't: put back, with their indented lines.
  for (const [k, b] of B) if (!A.has(k)) { L.push(b.line, ...b.kids.map((x) => ` ${x}`)); added += 1 + b.kids.length; }
  if (!L.length) return { ok: true, lines: [], removed, added, message: "The device already has this version." };
  const [open, close] = WRAP[v];
  return { ok: true, lines: [open, ...L, close].filter(Boolean), removed, added, message: "" };
}
