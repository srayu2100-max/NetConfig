// Grounding the AI in what is true about a device (the market report's Must 3 and 4, 21 Dec 2026). The AI is told the
// device's facts (facts.ts), its newest saved config and what changed since the one before, so it writes commands for
// that exact model, software and config instead of guessing. Before anything is sent the commands are checked against
// the saved config (a dry run that says which lines are new, already there, or remove something), and each one is
// sorted into "only reads", "changes the config" or "risky" (reload, erase, shut an uplink…), which the change jobs
// and the terminal agent use to ask for approval. Secrets are hidden before any config text goes to an AI.
// The tests run it in Node (scripts/test-facts.mjs).
import { factsText, type Facts } from "./facts";

// ---- secrets out ----
// Passwords, keys, communities and pre-shared keys are replaced by <hidden> before a config leaves this computer.
const SECRET_LINES: [RegExp, string][] = [
  [/^(\s*(?:enable )?(?:secret|password)\s+(?:\d+\s+)?)\S+/gim, "$1<hidden>"],
  [/^(\s*username\s+\S+.*?\b(?:secret|password)\s+(?:\d+\s+)?)\S+/gim, "$1<hidden>"],
  [/^(\s*snmp-server community\s+)\S+/gim, "$1<hidden>"],
  [/^(\s*snmp-server (?:user|host)\s+.*?\b(?:auth|priv)\s+\S+\s+)\S+/gim, "$1<hidden>"],
  [/\b((?:pre-shared-key|key-string|authentication-key|md5|ascii-text|encrypted-password|secret|psk|passphrase|password|auth-key|priv-key|community)\s+(?:\d\s+)?)("[^"]*"|\S+)/gi, "$1<hidden>"],
  [/^(\s*(?:tacacs|radius)-server (?:host .*?)?key\s+(?:\d\s+)?)\S+/gim, "$1<hidden>"],
  [/^(\s*key\s+(?:\d\s+)?)\S+$/gim, "$1<hidden>"],
  [/^(\s*set (?:password|passwd|psksecret|secret|key|auth-pwd|priv-pwd|community)\s+)\S+(.*)$/gim, "$1<hidden>"],
  [/\b(password|secret|psk|community|wpa-pre-shared-key|wpa2-pre-shared-key|authentication-password|encryption-password)=("[^"]*"|\S+)/gi, "$1=<hidden>"],
  [/(-----BEGIN [A-Z ]*PRIVATE KEY-----)[\s\S]*?(-----END [A-Z ]*PRIVATE KEY-----)/g, "$1 <hidden> $2"],
];
export function maskSecrets(text: string): string {
  let t = String(text || "");
  for (const [re, to] of SECRET_LINES) t = t.replace(re, to);
  return t;
}

// ---- what changed between two configs, as + and - lines (order kept, unchanged lines left out) ----
export function lineDiff(a: string, b: string, max = 200): { added: string[]; removed: string[]; text: string } {
  const A = String(a || "").split(/\r?\n/).map(l => l.replace(/\s+$/, "")).filter(l => l.trim()), B = String(b || "").split(/\r?\n/).map(l => l.replace(/\s+$/, "")).filter(l => l.trim());
  const count = (L: string[]) => { const m = new Map<string, number>(); for (const l of L) m.set(l, (m.get(l) || 0) + 1); return m; };
  const cb = count(B), ca = count(A);
  const removed = A.filter(l => { const n = cb.get(l) || 0; if (n > 0) { cb.set(l, n - 1); return false; } return true; });
  const added = B.filter(l => { const n = ca.get(l) || 0; if (n > 0) { ca.set(l, n - 1); return false; } return true; });
  const text = [...removed.slice(0, max).map(l => `- ${l}`), ...added.slice(0, max).map(l => `+ ${l}`)].join("\n") + (removed.length + added.length > 2 * max ? "\n… more changes left out" : "");
  return { added, removed, text };
}

// ---- what kind of command it is ----
export type Kind = "read" | "mode" | "change" | "risky";
const READ = /^\s*(show|display|get(?!\s+-)|ping|traceroute|tracert|trace|dir|more|who|whoami|uptime|terminal (?:length|width|datadump)|screen-length|no page|\?|help|history|diagnose (?:sys|hardware|debug report)|execute (?:ping|traceroute|telnet-options)|monitor\s+(?:interface|traffic)|test\s+|request support information|\/(?:\S+\s+)*(?:print|monitor|export)\b|\/ping|\/tool (?:ping|traceroute)|cat |ls |ip (?:a|addr|route|link)(?:\s+show)?\s*$|ifconfig|netstat|ss )/i;
const MODE = /^\s*(conf(?:igure)?(?:\s+t(?:erminal)?|\s+private|\s+exclusive)?|system-view|sys|edit\s+\S|config\s+(?:system|firewall|router|vpn|user|switch|wireless)\S*|interface\s+\S|router\s+\S+|line\s+(?:vty|con)|enable|top|up|next|abort|exit|end|quit|return)\s*$/i;
const RISKY = /^\s*(reload|reboot|restart|erase|format|delete\s+(?:flash|nvram|bootflash|startup|\/)|write\s+erase|clear\s+(?:config|counters|ip bgp \*|line|arp|mac)|request\s+system\s+(?:reboot|halt|power-off|zeroize|software)|execute\s+(?:reboot|factoryreset|shutdown|formatlogdisk|restore)|factory-reset|reset\s+saved-configuration|startup saved-configuration|boot\s+system|install\s+(?:add|activate|remove)|copy\s+\S+\s+(?:startup-config|running-config|flash:)|no\s+(?:vlan|interface|router|ip routing|spanning-tree|aaa|username|feature|ip ssh|crypto key)|shutdown|delete(?:\s+(?:interfaces|vlans|protocols|system|security|routing-options))|rollback|load\s+(?:override|replace|factory-default)|\/system\s+(?:reboot|reset-configuration|shutdown|package\s+(?:uninstall|downgrade))|\/(?:\S+\s+)+remove\b|undo\s+(?:vlan|interface|ip|stp|user|aaa|local-user)|switchport mode (?:access|trunk)\s*$|switchport trunk allowed vlan (?!add|remove)\S+|crypto key zeroize|purge|commit\s+(?:confirmed\s+)?$|commit\s+and-quit)/i;
export function kindOf(cmd: string): Kind {
  const c = String(cmd || "").trim();
  if (!c || /^[!#]/.test(c)) return "read";
  if (RISKY.test(c)) return "risky";
  if (READ.test(c)) return "read";
  if (MODE.test(c)) return "mode";
  return "change";
}
export const changes = (cmd: string) => { const k = kindOf(cmd); return k === "change" || k === "risky"; };

// The prompt shows the device is in configuration mode: Cisco (config)#, Junos [edit], Huawei/H3C [~name] or [name],
// FortiOS "(global) #", MikroTik never has a mode.
export const inConfigMode = (screenTail: string) => {
  const last = String(screenTail || "").replace(/\r/g, "").split("\n").filter(l => l.trim()).slice(-2).join("\n");
  return /\(config[^)]*\)#\s*$|\[edit[^\]]*\]\s*\n?\S*[#>%]\s*$|^\[[~*]?[\w.-]+(?:-[\w\/.-]+)?\]\s*$|\(\S+\)\s*#\s*$/m.test(last);
};

// ---- the dry run: each command against the saved config ----
export type Predicted = { cmd: string; kind: Kind; effect: "new" | "present" | "removes" | "nothing-to-remove" | "context" | "reads" | "unknown"; note: string };
export function predict(config: string, commands: string[], vendor = ""): Predicted[] {
  const cfg = String(config || ""), lines = new Set(cfg.split(/\r?\n/).map(l => l.trim()).filter(Boolean));
  const has = (l: string) => lines.has(l.trim());
  return commands.map((raw) => {
    const cmd = raw.replace(/\s+$/, ""), c = cmd.trim(), kind = kindOf(c);
    if (!c) return { cmd, kind, effect: "context", note: "" };
    if (kind === "read") return { cmd, kind, effect: "reads", note: "Only reads." };
    if (kind === "mode") return { cmd, kind, effect: "context", note: "Enters or leaves a mode; changes nothing by itself." };
    if (!cfg) return { cmd, kind, effect: "unknown", note: "No saved config to compare with." };
    let m;
    if (vendor === "junos" && (m = c.match(/^delete\s+(.*)$/))) { const there = [...lines].some(l => l.startsWith(`set ${m[1]}`)); return { cmd, kind, effect: there ? "removes" : "nothing-to-remove", note: there ? "Removes lines that are in the saved config." : "Nothing like this is in the saved config." }; }
    if ((m = c.match(/^(?:no|undo)\s+(.*)$/))) { const there = has(m[1]) || [...lines].some(l => l.startsWith(m[1])); return { cmd, kind, effect: there ? "removes" : "nothing-to-remove", note: there ? "Removes a line that is in the saved config." : "The saved config doesn't have this, so there is nothing to remove." }; }
    if (has(c)) return { cmd, kind, effect: "present", note: "Already in the saved config." };
    return { cmd, kind, effect: "new", note: kind === "risky" ? "Risky: read it twice." : "New: not in the saved config." };
  });
}

// ---- the context block the AI is given ----
export function groundingText(o: { name?: string; vendor?: string; facts?: Partial<Facts> | null; config?: string; configAt?: string; previous?: string; previousAt?: string; maxConfig?: number }): string {
  const parts: string[] = [];
  parts.push(`Device: ${o.name || "unnamed"}${o.vendor ? ` (CLI family: ${o.vendor})` : ""}`);
  const ft = factsText(o.facts || null);
  parts.push(ft ? `Facts read from the device:\n${ft}` : "Facts: none read yet. Say which software version your commands are for and how to check it.");
  if (o.config) {
    const max = o.maxConfig || 24000, c = maskSecrets(o.config);
    parts.push(`Running config saved ${o.configAt ? o.configAt.slice(0, 16).replace("T", " ") : ""} (secrets hidden${c.length > max ? `, first ${max} characters` : ""}):\n<config>\n${c.slice(0, max)}\n</config>`);
    if (o.previous) { const d = lineDiff(o.previous, o.config, 80); if (d.text.trim()) parts.push(`What changed since the backup of ${o.previousAt ? o.previousAt.slice(0, 16).replace("T", " ") : "before"}:\n<diff>\n${maskSecrets(d.text)}\n</diff>`); }
  } else parts.push("No saved config: commands can't be checked against it.");
  return parts.join("\n\n");
}

// ---- the AI's answer for a change job ----
// The prompt asks for these sections; each code block is read as one list of lines.
export type Plan = { summary: string; commands: string[]; verify: string[]; rollback: string[]; risk: "low" | "medium" | "high"; notes: string };
export function parsePlan(md: string): Plan {
  const t = String(md || "").replace(/\r/g, ""), sec: Record<string, string> = {};
  let cur = "summary"; sec[cur] = "";
  for (const l of t.split("\n")) { const h = l.match(/^\s*#{1,4}\s+(.*)$/); if (h) { cur = h[1].toLowerCase().replace(/[^a-z ]/g, "").trim().split(" ")[0] || "x"; sec[cur] = sec[cur] || ""; continue; } sec[cur] += l + "\n"; }
  const code = (s = "") => { const out: string[] = []; for (const m of s.matchAll(/```[^\n]*\n([\s\S]*?)```/g)) out.push(...m[1].split("\n").map(x => x.replace(/\s+$/, "")).filter(x => x.trim())); return out; };
  const words = (s = "") => s.replace(/```[\s\S]*?```/g, "").trim();
  const r = (sec.risk || "").toLowerCase(), risk = /\bhigh\b/.test(r) ? "high" : /\bmedium\b/.test(r) ? "medium" : /\blow\b/.test(r) ? "low" : "medium";
  return { summary: words(sec.summary || sec.what || ""), commands: code(sec.commands || sec.change || ""), verify: code(sec.verify || sec.check || ""), rollback: code(sec.rollback || sec.undo || ""), risk, notes: words(sec.notes || sec.risk || "") };
}

// The higher of the AI's own risk and what the commands say: any risky line makes it high.
export const riskOf = (p: Pick<Plan, "commands" | "risk">): "low" | "medium" | "high" => {
  if (p.commands.some(c => kindOf(c) === "risky")) return "high";
  if (p.risk === "high") return "high";
  return p.commands.some(changes) ? (p.risk === "low" ? "low" : "medium") : "low";
};

// ---- how risky a config change was, read from its + and - lines (Backups › What changed) ----
// A first look without the AI: lines that take away sign-in, access control, routing or monitoring, or that turn a
// port off or open a rule to everything, are high; lines that change switching or addressing are medium.
export type DiffFlag = { sign: "+" | "-"; line: string; level: "medium" | "high"; why: string };
const DIFF_RULES: [("+" | "-" | "±"), RegExp, "medium" | "high", string][] = [
  ["-", /^\s*(aaa |username |enable (?:secret|password)|tacacs|radius|ip ssh|transport input|login |set system (?:login|authentication)|config system admin|\/user )/i, "high", "Takes away a sign-in or access setting."],
  ["-", /^\s*(ip access-group|access-class|ip access-list|access-list|ipv6 access-list|ipv6 traffic-filter|set firewall|config firewall policy|\/ip firewall)/i, "high", "Takes away access control: traffic it blocked may now pass."],
  ["-", /^\s*(router |ip route |ipv6 route |ip default-gateway|neighbor |network |set routing-options|set protocols|config router|\/ip route)/i, "high", "Takes away routing: networks may become unreachable."],
  ["-", /^\s*(ntp server|logging (?:host|server)|snmp-server host|set system (?:ntp|syslog)|sflow|netflow|flow exporter)/i, "medium", "Takes away time, logging or monitoring."],
  ["+", /^\s*shutdown\s*$/i, "high", "Turns a port or interface off."],
  ["+", /^\s*(no ip routing|no spanning-tree|spanning-tree portfast trunk|no switchport port-security)/i, "high", "Turns off routing, loop protection or port security."],
  ["+", /\bpermit\s+(?:ip\s+)?any\s+any\b|set action accept.*\ball\b|dstaddr "?all"?.*srcaddr "?all"?/i, "high", "Opens a rule to all traffic."],
  ["+", /^\s*(transport input (?:telnet|all)|ip http server|snmp-server community \S+ RW|no service password-encryption|no aaa new-model)/i, "high", "Weakens how the device is reached or protected."],
  ["±", /^\s*(switchport trunk allowed vlan|switchport (?:mode|access vlan|trunk native)|spanning-tree|channel-group|ip address |ipv6 address |ip helper-address|vlan \d|set interfaces|set vlans|config system interface|\/interface )/i, "medium", "Changes how traffic is switched or addressed."],
];
export function diffRisk(removed: string[], added: string[]): { level: "low" | "medium" | "high"; flags: DiffFlag[] } {
  const flags: DiffFlag[] = [], seen = new Set<string>();
  const look = (sign: "+" | "-", l: string) => { for (const [s, re, level, why] of DIFF_RULES) { if (s !== "±" && s !== sign) continue; if (!re.test(l)) continue;
    const k = sign + l; if (!seen.has(k)) { seen.add(k); flags.push({ sign, line: l, level, why }); } return; } };
  for (const l of removed) look("-", l); for (const l of added) look("+", l);
  flags.sort((a, b) => (a.level === b.level ? 0 : a.level === "high" ? -1 : 1));
  return { level: flags.some(f => f.level === "high") ? "high" : flags.length ? "medium" : "low", flags };
}
