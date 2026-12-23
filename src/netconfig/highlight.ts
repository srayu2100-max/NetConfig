// Coloured words in terminal output (roadmap Must 6, after SecureCRT's keyword highlighting; owner, 20 Dec 2026:
// "Terminal and sessions need to have text color with is important, error, common IP make it easy to look").
// - Built-in colours, on by default: critical messages, errors, warnings, good states, IPv4 and IPv6 addresses, MAC
//   addresses and interface names. Each kind can be turned off in Settings.
// - Your own rules: a word or a regular expression with its colour (text, background, bold, underline, or the whole
//   line), kept in named rule sets. Settings chooses the set every session uses; a session can choose another, or none.
// - Ad hoc: a word typed in a session's Highlight bar is marked in that tab only, until it is cleared.
// Your rules and the ad hoc word win over the built-in colours where they overlap. Escape sequences the device sent are
// never changed, so its own colours and cursor moves still work.

export type Rule = { id: string; pattern: string; regex?: boolean; caseSensitive?: boolean; word?: boolean;
  fg?: string; bg?: string; bold?: boolean; underline?: boolean; line?: boolean; on?: boolean };
export type RuleSet = { id: string; name: string; rules: Rule[] };
type Style = { fg?: string; bg?: string; bold?: boolean; underline?: boolean };

// ---------- the built-in kinds ----------
const IP4 = String.raw`\b(?:25[0-5]|2[0-4]\d|1?\d?\d)(?:\.(?:25[0-5]|2[0-4]\d|1?\d?\d)){3}(?:\/\d{1,2})?\b`;
// Full IPv6 (8 groups) or any form with "::" (fe80::1, 2001:db8::/32). Times like 12:30:45 and MAC addresses don't match.
const IP6 = String.raw`(?<![\w:])(?:(?:[0-9a-f]{1,4}:){7}[0-9a-f]{1,4}|(?:[0-9a-f]{1,4}:){1,7}:(?:[0-9a-f]{1,4}(?::[0-9a-f]{1,4}){0,6})?|::(?:[0-9a-f]{1,4}(?::[0-9a-f]{1,4}){0,6}))(?:\/\d{1,3})?(?![\w:])`;
const MAC = String.raw`\b(?:[0-9a-f]{2}(?:[:-][0-9a-f]{2}){5}|[0-9a-f]{4}\.[0-9a-f]{4}\.[0-9a-f]{4})\b`;
// Cisco (long and short names), Arista, Juniper (ge-0/0/0, ae1), Huawei, Linux and Windows-ish names.
const IFACE = String.raw`\b(?:(?:GigabitEthernet|FastEthernet|TenGigabitEthernet|TwentyFiveGigE|FortyGigabitEthernet|HundredGigE|Ethernet|Port-channel|Vlan|Loopback|Tunnel|Serial|Management|mgmt|Gi|Fa|Te|Tw|Fo|Hu|Eth?|Po|Vl|Lo|Tu|Se|XGigabitEthernet|GE|XGE|BAGG)\s?\d+(?:\/\d+){0,3}(?:[.:]\d+)?|(?:ge|xe|et|fe|mge)-\d+\/\d+\/\d+(?:\.\d+)?|(?:ae|irb|lo|em|fxp|vlan)\d+(?:\.\d+)?|(?:eth|ens|enp\d+s|eno|wlan|wlp\d+s|bond|br)\d+)\b`;
export const BUILTIN: { k: string; label: string; example: string; style: Style; re: RegExp }[] = [
  { k: "critical", label: "Critical", example: "%SYS-2-MALLOCFAIL, fatal, crash", style: { fg: "#ffffff", bg: "#b91c1c", bold: true },
    re: /%[A-Z0-9_]+-[0-2]-[A-Z0-9_]+|\b(?:critical|emergency|emerg|fatal|panic|crash(?:ed)?|core dump(?:ed)?|traceback)\b/gi },
  { k: "error", label: "Errors", example: "down, err-disabled, % Invalid input", style: { fg: "#f87171", bold: true },
    re: /%[A-Z0-9_]+-3-[A-Z0-9_]+|% ?(?:Invalid input|Incomplete command|Ambiguous command|Unknown command|Bad (?:mask|IP address)|Error)[^\r\n]*|err-disabled|administratively down|\b(?:down|notconnect|not connected|disabled|failed|failure|fail|errors?|denied|invalid|unreachable|refused|rejected|unauthori[sz]ed|deny|no route|bad|lost|broken|offline|inactive|shutdown)\b/gi },
  { k: "warn", label: "Warnings", example: "warning, timed out, flapping, CRC", style: { fg: "#fbbf24" },
    re: /%[A-Z0-9_]+-4-[A-Z0-9_]+|\b(?:warn(?:ing)?s?|timed? ?out|timeouts?|flapp?(?:ing|ed)|retry(?:ing)?|retries|drops?|dropped|discards?|discarded|crc|collisions?|runts?|giants?|overruns?|blocked|blocking|mismatch(?:ed)?|duplicate|deprecated|degraded|expired?|expiring|half-duplex|unknown|pending|loop(?:ed)?|storm)\b/gi },
  { k: "ok", label: "Good states", example: "up, connected, FULL, established", style: { fg: "#4ade80" },
    re: /\b(?:up|connected|established|forwarding|full|success(?:ful(?:ly)?)?|succeeded|ok|passed|active|online|reachable|enabled|running|healthy|synchroni[sz]ed|accepted|permit(?:ted)?|full-duplex)\b/gi },
  { k: "ip", label: "IPv4 addresses", example: "10.0.0.1, 192.168.1.0/24", style: { fg: "#22d3ee" }, re: new RegExp(IP4, "g") },
  { k: "ip6", label: "IPv6 addresses", example: "2001:db8::1, fe80::1", style: { fg: "#67e8f9", underline: true }, re: new RegExp(IP6, "gi") },
  { k: "mac", label: "MAC addresses", example: "00:1a:2b:3c:4d:5e, 001a.2b3c.4d5e", style: { fg: "#e879f9" }, re: new RegExp(MAC, "gi") },
  { k: "vlan", label: "VLANs", example: "vlan 10, VLAN0010, Vlan20", style: { fg: "#c4b5fd", bold: true }, re: /\b(?:vlan[ -]?\d{1,4}|vl\d{1,4}|vlan id:? ?\d{1,4})\b/gi },
  { k: "iface", label: "Interfaces", example: "Gi1/0/24, Te1/1/1, ge-0/0/0, eth0, Vlan10", style: { fg: "#93c5fd" }, re: new RegExp(IFACE, "g") },
];

// ---------- ready-made rule sets to start from ----------
let n = 0; const rid = () => `r${Date.now().toString(36)}${(n++).toString(36)}`;
export const newRule = (p: Partial<Rule> = {}): Rule => ({ id: rid(), pattern: "", regex: false, caseSensitive: false, word: true, fg: "#facc15", bold: true, on: true, ...p });
export const PRESETS: { name: string; rules: Partial<Rule>[] }[] = [
  { name: "Routing neighbours", rules: [
    { pattern: String.raw`(OSPF|BGP|EIGRP|ISIS|LDP|BFD)[^\r\n]*\b(Down|Idle|Active|Init|Connect)\b`, regex: true, word: false, fg: "#ffffff", bg: "#9a3412", line: true },
    { pattern: String.raw`(OSPF|BGP|EIGRP|ISIS)[^\r\n]*\b(FULL|Established|Up)\b`, regex: true, word: false, fg: "#86efac", line: true } ] },
  { name: "Spanning tree and loops", rules: [
    { pattern: String.raw`TOPOLOGY ?CHANGE|TCN|ROOT ?CHANGE|BPDU ?GUARD|LOOP ?GUARD|ROOT ?GUARD|INCONSISTENT|MACFLAP|MAC_MOVE|LOOP_DETECT`, regex: true, word: false, fg: "#000000", bg: "#f59e0b", bold: true },
    { pattern: "Root", fg: "#c4b5fd", bold: true } ] },
  { name: "Logins and AAA", rules: [
    { pattern: String.raw`LOGIN_FAILED|authentication fail\w*|Invalid user|Failed password|bad password|SEC_LOGIN-\d-\w+`, regex: true, word: false, fg: "#ffffff", bg: "#7f1d1d", bold: true },
    { pattern: String.raw`LOGIN_SUCCESS|Accepted (password|publickey)|session opened`, regex: true, word: false, fg: "#86efac" } ] },
  { name: "Ports and PoE", rules: [
    { pattern: String.raw`POWER_DENY|POWER_GRANT|IEEE_DISCONNECT|PSECURE_VIOLATION|port-security|SECURITY_VIOLATION`, regex: true, word: false, fg: "#fda4af", bold: true },
    { pattern: String.raw`\b\d{2,}(?=\s+(input|output) errors)`, regex: true, word: false, fg: "#ffffff", bg: "#b91c1c" } ] },
];
export const presetSet = (i: number): RuleSet => ({ id: `s${rid()}`, name: PRESETS[i].name, rules: PRESETS[i].rules.map((r) => newRule(r)) });

// ---------- checking a rule ----------
const escRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
// The regular expression a rule stands for, or { error } when it can't be used.
export function compile(r: Partial<Rule>): RegExp | { error: string } {
  const p = String(r.pattern || ""); if (!p.trim()) return { error: "Type a word or a pattern." };
  if (p.length > 400) return { error: "The pattern is too long (400 characters at most)." };
  let src = r.regex ? p : escRe(p); if (r.word) src = `(?<![\\w])(?:${src})(?![\\w])`;
  let re: RegExp; try { re = new RegExp(src, r.caseSensitive ? "g" : "gi"); } catch (e) { return { error: `That is not a regular expression NetConfig can use: ${(e as Error).message}` }; }
  if (re.test("")) return { error: "The pattern matches empty text, so it would colour nothing. Make it match at least one character." };
  return re;
}
const okRe = (x: any): x is RegExp => x instanceof RegExp;

// ---------- the colours as escape sequences ----------
const rgb = (hex?: string) => { const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || "")); if (!m) return null; const v = parseInt(m[1], 16); return `${v >> 16};${(v >> 8) & 255};${v & 255}`; };
export const sgr = (s: Style) => { const p: string[] = []; if (s.bold) p.push("1"); if (s.underline) p.push("4"); const f = rgb(s.fg), b = rgb(s.bg);
  if (f) p.push(`38;2;${f}`); if (b) p.push(`48;2;${b}`); return p.length ? `\x1b[${p.join(";")}m` : ""; };
const OFF = (s: Style) => `\x1b[${[s.bold ? "22" : "", s.underline ? "24" : "", rgb(s.fg) ? "39" : "", rgb(s.bg) ? "49" : ""].filter(Boolean).join(";")}m`;

// ---------- the highlighter ----------
// The escape sequences a device sends (colours, cursor moves, titles): they split the text and are kept as they are.
export const ESC = /(\x1b\[[0-9;?]*[ -\/]*[@-~]|\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)|\x1b[@-Z\\-_])/;
export type HlOptions = { on?: boolean; off?: Record<string, boolean>; rules?: Rule[]; adhoc?: string; adhocColor?: string };
type Compiled = { re: RegExp; style: Style; line?: boolean };
// Makes the function that colours a piece of terminal output. Earlier entries win where matches overlap:
// the ad hoc word, then your rules in their order, then the built-in kinds.
export function makeHighlighter(o: HlOptions = {}): (s: string) => string {
  const list: Compiled[] = [];
  if (o.adhoc && o.adhoc.trim()) { const re = compile({ pattern: o.adhoc.trim(), word: false }); if (okRe(re)) list.push({ re, style: { fg: "#000000", bg: o.adhocColor || "#facc15", bold: true } }); }
  for (const r of o.rules || []) { if (r.on === false) continue; const re = compile(r); if (okRe(re)) list.push({ re, style: { fg: r.fg, bg: r.bg, bold: r.bold, underline: r.underline }, line: !!r.line }); }
  if (o.on !== false) for (const b of BUILTIN) if (!(o.off && o.off[b.k])) list.push({ re: new RegExp(b.re.source, b.re.flags), style: b.style });
  if (!list.length) return (s) => s;
  // Line by line: matches never cross a line end, and each line's list of matches stays short.
  return (s: string) => s.split(ESC).map((part, i) => i % 2 || !part ? part : part.split(/(\r\n|\r|\n)/).map((l, j) => j % 2 || !l ? l : paint(l, list)).join("")).join("");
}
function paint(text: string, list: Compiled[]) {
  // Words and whole lines are kept apart: a coloured word inside a coloured line keeps its own colour.
  const words: [number, number, Style][] = [], lines: [number, number, Style][] = [];
  const free = (L: [number, number, Style][], a: number, b: number) => L.every(([x, y]) => b <= x || a >= y);
  for (const c of list) {
    c.re.lastIndex = 0; let m: RegExpExecArray | null, guard = 0;
    while ((m = c.re.exec(text)) && guard++ < 5000) {
      if (!m[0]) { c.re.lastIndex++; continue; }
      let a = m.index, b = a + m[0].length;
      // A whole-line rule colours the line the match is on (within this piece of output).
      if (c.line) { while (a > 0 && text[a - 1] !== "\n" && text[a - 1] !== "\r") a--; while (b < text.length && text[b] !== "\r" && text[b] !== "\n") b++; c.re.lastIndex = Math.max(c.re.lastIndex, b);
        if (free(lines, a, b)) lines.push([a, b, c.style]); }
      else if (free(words, a, b)) words.push([a, b, c.style]);
    }
  }
  if (!words.length && !lines.length) return text;
  const cuts = [...new Set([0, text.length, ...words.flatMap(([a, b]) => [a, b]), ...lines.flatMap(([a, b]) => [a, b])])].sort((x, y) => x - y);
  const at = (L: [number, number, Style][], i: number) => { const r = L.find(([a, b]) => i >= a && i < b); return r ? r[2] : null; };
  let out = ""; for (let k = 0; k + 1 < cuts.length; k++) { const a = cuts[k], b = cuts[k + 1], w = at(words, a), l = at(lines, a), st = w && l ? { ...l, ...Object.fromEntries(Object.entries(w).filter(([, v]) => v)) } : w || l, piece = text.slice(a, b);
    out += st ? sgr(st) + piece + OFF(st) : piece; }
  return out;
}

// ---------- which rules a session uses ----------
// cfg.hl: built-in colours on (default) or off; cfg.hlOff: built-in kinds turned off; cfg.hlSets: the rule sets;
// cfg.hlDefault: the set sessions use unless they choose another. A session's hlSet: "" (the default), "none", or a set id.
export const rulesFor = (cfg: any, s?: any): Rule[] => { const sets: RuleSet[] = (cfg && cfg.hlSets) || [], want = s && s.hlSet;
  if (want === "none") return []; const id = want || (cfg && cfg.hlDefault) || ""; const set = sets.find((x) => x.id === id); return set ? set.rules : []; };
export const optionsFor = (cfg: any, s?: any, adhoc = ""): HlOptions => ({ on: !cfg || cfg.hl !== false, off: (cfg && cfg.hlOff) || {}, rules: rulesFor(cfg, s), adhoc });
