// Config templates with logic (NCCM plan, Phase 2 groundwork): a small Jinja-style language that runs in the app,
// with no Python. {{ name }} puts in a value, {{ name | upper }} and {{ name | default("x") }} change it,
// {% if %} / {% elif %} / {% else %} / {% endif %} and {% for x in list %} / {% endfor %} choose and repeat lines,
// {# ... #} is a note. A note "{# vlan: vlan, mgmt_ip: ip #}" says what kind of value each field takes, so the values
// are checked before anything reaches a device. Old-style {name} fields from Run on many still work.

// ---------- value checks ----------
const ipv4 = (s: string) => /^(25[0-5]|2[0-4]\d|1?\d?\d)(\.(25[0-5]|2[0-4]\d|1?\d?\d)){3}$/.test(s);
const ipv6 = (s: string) => s.includes(":") && /^[0-9a-f:.]+$/i.test(s) && (s.match(/::/g) || []).length <= 1 && s.split(":").length <= 8;
const maskOk = (s: string) => { if (!ipv4(s)) return false; const n = s.split(".").reduce((a, o) => (a << 8 | +o) >>> 0, 0); const inv = (~n) >>> 0; return (inv & (inv + 1)) === 0; };
export const TYPES: Record<string, { label: string; ok: (v: string) => boolean }> = {
  text: { label: "text", ok: v => v.length > 0 },
  int: { label: "a whole number", ok: v => /^-?\d+$/.test(v) },
  vlan: { label: "a VLAN number from 1 to 4094", ok: v => /^\d+$/.test(v) && +v >= 1 && +v <= 4094 },
  vlans: { label: "VLAN numbers or ranges, like 10,20,30-35", ok: v => v.split(",").every(p => { const m = p.trim().match(/^(\d+)(?:-(\d+))?$/); return !!m && +m[1] >= 1 && +(m[2] || m[1]) <= 4094 && +m[1] <= +(m[2] || m[1]); }) },
  ip: { label: "an IPv4 or IPv6 address", ok: v => ipv4(v) || ipv6(v) },
  ipv4: { label: "an IPv4 address", ok: ipv4 },
  mask: { label: "a subnet mask like 255.255.255.0", ok: maskOk },
  cidr: { label: "an address with a prefix, like 10.0.0.0/24", ok: v => { const m = v.match(/^(.+)\/(\d+)$/); return !!m && ((ipv4(m[1]) && +m[2] <= 32) || (ipv6(m[1]) && +m[2] <= 128)); } },
  interface: { label: "an interface name, like Gi1/0/1 or ge-0/0/1", ok: v => /^[A-Za-z][A-Za-z-]*\s?\d+([/:.]\d+)*$/.test(v) },
  hostname: { label: "a host name (letters, digits, - and ., no spaces)", ok: v => /^[A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?(\.[A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?)*$/.test(v) },
  mac: { label: "a MAC address", ok: v => /^([0-9a-f]{2}[:-]){5}[0-9a-f]{2}$/i.test(v) || /^([0-9a-f]{4}\.){2}[0-9a-f]{4}$/i.test(v) },
  bool: { label: "yes or no", ok: v => /^(yes|no|true|false|on|off|1|0)$/i.test(v) },
  list: { label: "a list separated by commas", ok: v => v.split(",").some(x => x.trim()) },
};
// A field's kind from its name when the template does not say: vlan, ip, gateway, mask, subnet, port, hostname.
export function guessType(name: string): string {
  const n = name.toLowerCase();
  if (/vlans$|allowed|trunk_vlans/.test(n)) return "vlans";
  if (/vlan|vid$/.test(n)) return "vlan";
  if (/mask$/.test(n)) return "mask";
  if (/(subnet|network|prefix|cidr)$/.test(n)) return "cidr";
  if (/(^|_)(ip|gw|gateway|addr|address|ntp|syslog|dns|tftp)($|_)/.test(n)) return "ip";
  if (/(port|interface|intf|uplink)s?$/.test(n)) return "interface";
  if (/hostname$/.test(n)) return "hostname";
  if (/mac$/.test(n)) return "mac";
  return "text";
}

// ---------- parsing ----------
type Tok = { t: "text"; v: string } | { t: "var"; v: string } | { t: "tag"; v: string } | { t: "note"; v: string };
function lex(src: string): Tok[] {
  const out: Tok[] = [], re = /\{\{([\s\S]*?)\}\}|\{%-?([\s\S]*?)-?%\}|\{#([\s\S]*?)#\}|\{([A-Za-z_][\w-]*)\}/g; let last = 0, m: RegExpExecArray | null;
  while ((m = re.exec(src))) { if (m.index > last) out.push({ t: "text", v: src.slice(last, m.index) });
    if (m[1] != null) out.push({ t: "var", v: m[1].trim() }); else if (m[2] != null) out.push({ t: "tag", v: m[2].trim() });
    else if (m[3] != null) out.push({ t: "note", v: m[3].trim() }); else out.push({ t: "var", v: m[4] });
    last = re.lastIndex; }
  if (last < src.length) out.push({ t: "text", v: src.slice(last) });
  // A line holding only a tag or a note leaves no blank line behind.
  for (let i = 0; i < out.length; i++) { const k = out[i]; if (k.t !== "tag" && k.t !== "note") continue;
    const p = out[i - 1], n = out[i + 1];
    const before = !p || (p.t === "text" && /(^|\n)[ \t]*$/.test(p.v)), after = !n || (n.t === "text" && /^[ \t]*(\r?\n|$)/.test(n.v));
    if (before && after) { if (p && p.t === "text") p.v = p.v.replace(/[ \t]*$/, ""); if (n && n.t === "text") n.v = n.v.replace(/^[ \t]*\r?\n?/, ""); } }
  return out;
}

type Node = { k: "text"; v: string } | { k: "var"; expr: string } | { k: "if"; arms: { cond: string | null; body: Node[] }[] } | { k: "for"; name: string; list: string; body: Node[] };
function parse(toks: Tok[]): Node[] {
  let i = 0;
  const block = (ends: string[]): { nodes: Node[]; end: string } => { const nodes: Node[] = [];
    while (i < toks.length) { const k = toks[i++];
      if (k.t === "text") nodes.push({ k: "text", v: k.v }); else if (k.t === "var") nodes.push({ k: "var", expr: k.v }); else if (k.t === "note") continue;
      else { const word = k.v.split(/\s+/)[0];
        if (ends.includes(word)) return { nodes, end: k.v };
        if (word === "if") { const arms: { cond: string | null; body: Node[] }[] = []; let cond: string | null = k.v.slice(2).trim();
          for (;;) { const r = block(["elif", "else", "endif"]); arms.push({ cond, body: r.nodes });
            if (r.end.startsWith("elif")) cond = r.end.slice(4).trim(); else if (r.end === "else") cond = null; else if (r.end === "endif") break; else throw new Error("An {% if %} has no {% endif %}."); }
          nodes.push({ k: "if", arms }); }
        else if (word === "for") { const m = k.v.match(/^for\s+([A-Za-z_]\w*)\s+in\s+(.+)$/); if (!m) throw new Error(`Can't read "{% ${k.v} %}": write {% for x in list %}.`);
          const r = block(["endfor"]); if (r.end !== "endfor") throw new Error("A {% for %} has no {% endfor %}."); nodes.push({ k: "for", name: m[1], list: m[2].trim(), body: r.nodes }); }
        else throw new Error(`Unknown tag "{% ${k.v} %}".`); } }
    if (ends.length) return { nodes, end: "" }; return { nodes, end: "" }; };
  const r = block([]); return r.nodes;
}

// ---------- expressions: a, a.b, "text", 12, ==, !=, <, >, <=, >=, in, not in, and, or, not, ( ), | filters ----------
type Scope = Record<string, unknown>;
function tokens(s: string): string[] {
  const out: string[] = [], re = /\s*("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|-?\d+(?:\.\d+)?|==|!=|<=|>=|[<>()|,]|[A-Za-z_][\w.]*)/y; let m: RegExpExecArray | null; re.lastIndex = 0;
  while (re.lastIndex < s.length && (m = re.exec(s))) out.push(m[1]);
  if (s.slice(re.lastIndex).trim()) throw new Error(`Can't read "${s}".`); return out;
}
const truthy = (v: unknown) => Array.isArray(v) ? v.length > 0 : v != null && v !== "" && v !== false && !/^(no|false|off|0)$/i.test(String(v));
const asList = (v: unknown): unknown[] => Array.isArray(v) ? v : v == null || v === "" ? [] : String(v).split(",").map(x => x.trim()).filter(Boolean).flatMap(x => {
  const m = x.match(/^(\d+)-(\d+)$/); if (m && +m[2] >= +m[1] && +m[2] - +m[1] < 5000) return Array.from({ length: +m[2] - +m[1] + 1 }, (_, k) => String(+m[1] + k)); return [x]; });
const FILTERS: Record<string, (v: unknown, ...a: unknown[]) => unknown> = {
  upper: v => String(v ?? "").toUpperCase(), lower: v => String(v ?? "").toLowerCase(), trim: v => String(v ?? "").trim(),
  default: (v, d) => truthy(v) ? v : d, join: (v, sep = ",") => asList(v).join(String(sep)), list: v => asList(v),
  length: v => asList(v).length, int: v => parseInt(String(v), 10) || 0, replace: (v, a, b) => String(v ?? "").split(String(a)).join(String(b ?? "")),
};
function evaluate(src: string, scope: Scope, used: Set<string>): unknown {
  const T = tokens(src); let p = 0;
  const peek = () => T[p], take = (x?: string) => { const t = T[p++]; if (x && t !== x) throw new Error(`Expected "${x}" in "${src}".`); return t; };
  const lookup = (name: string) => { used.add(name.split(".")[0]); return name.split(".").reduce<unknown>((o, k) => o == null ? undefined : (o as Scope)[k], scope); };
  const primary = (): unknown => { const t = take(); if (t == null) throw new Error(`"${src}" ends too soon.`);
    if (t === "(") { const v = or(); take(")"); return v; }
    if (/^["']/.test(t)) return t.slice(1, -1).replace(/\\(.)/g, "$1");
    if (/^-?\d/.test(t)) return Number(t);
    if (t === "true" || t === "false") return t === "true"; if (t === "none") return null;
    if (t === "range" && peek() === "(") { take("("); const a = Number(or()); let b: number | null = null; if (peek() === ",") { take(","); b = Number(or()); } take(")");
      const [lo, hi] = b == null ? [0, a] : [a, b]; return Array.from({ length: Math.max(0, Math.min(5000, hi - lo)) }, (_, k) => lo + k); }
    return lookup(t); };
  const filtered = (): unknown => { let v = primary();
    while (peek() === "|") { take("|"); const f = take(); const fn = FILTERS[f]; if (!fn) throw new Error(`Unknown filter "${f}".`); const args: unknown[] = [];
      if (peek() === "(") { take("("); if (peek() !== ")") { args.push(or()); while (peek() === ",") { take(","); args.push(or()); } } take(")"); }
      v = fn(v, ...args); } return v; };
  const cmp = (): unknown => { const a = filtered(); const op = peek();
    if (op === "not" && T[p + 1] === "in") { p += 2; return !asList(filtered()).map(String).includes(String(a)); }
    if (!["==", "!=", "<", ">", "<=", ">=", "in"].includes(op)) return a; take(); const b = filtered();
    if (op === "in") return Array.isArray(b) || String(b).includes(",") ? asList(b).map(String).includes(String(a)) : String(b ?? "").includes(String(a));
    const num = a !== "" && b !== "" && !isNaN(Number(a)) && !isNaN(Number(b)), x = num ? Number(a) : String(a ?? ""), y = num ? Number(b) : String(b ?? "");
    return op === "==" ? x === y : op === "!=" ? x !== y : op === "<" ? x < y : op === ">" ? x > y : op === "<=" ? x <= y : x >= y; };
  const not = (): unknown => { if (peek() === "not") { take(); return !truthy(not()); } return cmp(); };
  const and = (): unknown => { let v = not(); while (peek() === "and") { take(); const w = not(); v = truthy(v) && truthy(w); } return v; };
  const or = (): unknown => { let v = and(); while (peek() === "or") { take(); const w = and(); v = truthy(v) || truthy(w); } return v; };
  const v = or(); if (p < T.length) throw new Error(`Can't read "${src}" after "${T[p - 1]}".`); return v;
}

// ---------- the template's fields ----------
// Every value the template asks for, in the order first used, with its kind (from a {# name: kind #} note or the name).
export function fieldsOf(src: string): { name: string; type: string }[] {
  const toks = lex(String(src || "")), declared: Record<string, string> = {}, seen: string[] = [], loopVars = new Set<string>(), add = (n: string) => { if (!loopVars.has(n) && !seen.includes(n)) seen.push(n); };
  for (const k of toks) {
    if (k.t === "note") for (const m of k.v.matchAll(/([A-Za-z_]\w*)\s*:\s*([a-z0-9]+)/g)) if (TYPES[m[2]]) { declared[m[1]] = m[2]; add(m[1]); }
    if (k.t === "tag") { const f = k.v.match(/^for\s+([A-Za-z_]\w*)\s+in\s+(.+)$/); if (f) loopVars.add(f[1]); }
    if (k.t === "var" || k.t === "tag") { let ts: string[] = []; try { ts = tokens(k.t === "tag" ? k.v.replace(/^(if|elif|for\s+[A-Za-z_]\w*\s+in)\b/, "") : k.v); } catch (e) { continue; }
      ts.forEach((t, i) => { if (!/^[A-Za-z_]/.test(t) || ["and", "or", "not", "in", "true", "false", "none", "range", "loop", "else", "endif", "endfor"].includes(t) || ts[i - 1] === "|") return; add(t.split(".")[0]); }); } }
  return seen.map(name => ({ name, type: declared[name] || guessType(name) }));
}

// Each value that is missing or of the wrong kind, as a sentence for the person.
export function checkValues(src: string, values: Record<string, unknown>, optional: string[] = []): string[] {
  const out: string[] = [];
  for (const f of fieldsOf(src)) { const v = values[f.name], s = v == null ? "" : String(Array.isArray(v) ? v.join(",") : v).trim();
    if (!s) { if (!optional.includes(f.name) && !mayBeEmpty(src, f.name)) out.push(`${f.name} is empty.`); continue; }
    const T = TYPES[f.type] || TYPES.text; if (!T.ok(s)) out.push(`${f.name} should be ${T.label}, not "${s}".`); }
  return out;
}
// A field tested in an {% if %} or {% elif %}, or given a default, may be left empty (that is how a template turns a
// part off).
function mayBeEmpty(src: string, name: string): boolean {
  const re = new RegExp(`\\b${name}\\b`), toks = lex(src);
  return toks.some(k => k.t === "tag" && /^(if|elif)\b/.test(k.v) && re.test(k.v))
    || (toks.some(k => k.t === "var" && re.test(k.v)) && toks.filter(k => k.t === "var" && re.test(k.v)).every(k => /\|\s*default\b/.test(k.v)));
}

// ---------- rendering ----------
// The config the template gives for these values, the fields it used that had no value, and any error in the template.
export function render(src: string, values: Record<string, unknown> = {}): { text: string; missing: string[]; error: string | null } {
  const used = new Set<string>(), missing = new Set<string>();
  let nodes: Node[]; try { nodes = parse(lex(String(src || ""))); } catch (e) { return { text: "", missing: [], error: (e as Error).message }; }
  const run = (ns: Node[], scope: Scope): string => ns.map(n => {
    if (n.k === "text") return n.v;
    if (n.k === "var") { const v = evaluate(n.expr, scope, used); if (v == null || v === "") { missing.add(n.expr.split(/[\s|]/)[0]); return `{{ ${n.expr} }}`; } return Array.isArray(v) ? v.join(",") : String(v); }
    if (n.k === "if") { for (const a of n.arms) if (a.cond == null || truthy(evaluate(a.cond, scope, used))) return run(a.body, scope); return ""; }
    const L = asList(evaluate(n.list, scope, used)); return L.map((x, i) => run(n.body, { ...scope, [n.name]: x, loop: { index: i + 1, index0: i, first: i === 0, last: i === L.length - 1, length: L.length } })).join("");
  }).join("");
  try { return { text: run(nodes, { ...values }), missing: [...missing], error: null }; } catch (e) { return { text: "", missing: [...missing], error: (e as Error).message }; }
}
