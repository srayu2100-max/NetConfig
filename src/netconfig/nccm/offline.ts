// Test offline (24 Dec 2026): works out the config a change would give, and says in plain words what Batfish found in the kept
// configs and what the change would stop or open. electron/batfish.js does the talking. Text only: no device is reached.
export const READS = ["ios", "cbs", "junos", "fortios"];   // the makes Batfish can read, of those NetConfig keeps configs of

// ---------- The config after a change (Cisco style, and Junos "set") ----------
type Node = { t: string; kids: Node[] };
const ind = (l: string) => l.length - l.trimStart().length;
function tree(text: string): Node { const root: Node = { t: "", kids: [] }, st: { n: Node; d: number }[] = [{ n: root, d: -1 }];
  for (const l of text.replace(/\r/g, "").split("\n")) { if (!l.trim()) continue; const d = ind(l); while (st.length > 1 && st[st.length - 1].d >= d) st.pop(); const n = { t: l.trim(), kids: [] }; st[st.length - 1].n.kids.push(n); st.push({ n, d }); } return root; }
const flat = (n: Node, d = 0): string[] => n.kids.flatMap(k => [" ".repeat(d) + k.t, ...flat(k, d + 1)]);
const IF: [RegExp, string][] = [[/^(gigabitethernet|gi)(?=[\d/])/, "gi"], [/^(tengigabitethernet|te)(?=[\d/])/, "te"], [/^(fastethernet|fa)(?=[\d/])/, "fa"], [/^(twentyfivegige|twe)(?=[\d/])/, "twe"], [/^(fortygigabitethernet|fo)(?=[\d/])/, "fo"], [/^(hundredgige|hu)(?=[\d/])/, "hu"], [/^(port-channel|po)(?=\d)/, "po"], [/^(vlan|vl)(?=\d)/, "vlan"], [/^(loopback|lo)(?=\d)/, "lo"]];
// "int gi1/0/1", "interface GigabitEthernet 1/0/1" and "interface GigabitEthernet1/0/1" are one line.
const key = (l: string) => { const m = l.trim().match(/^int(?:erface)?\s+(.+)$/i); if (!m) return l.trim().replace(/\s+/g, " "); let n = m[1].toLowerCase().replace(/\s+/g, ""); for (const [re, s] of IF) if (re.test(n)) { n = n.replace(re, s); break; } return `interface ${n}`; };
const HEAD = /^(int(erface)?\s+(?!range)|router |ip access-list |ipv6 access-list |line |route-map |class-map |policy-map |vrf definition |ip vrf |vlan \d|key chain |ip dhcp pool |crypto map .* ipsec-isakmp|address-family |object-group )/i;
const ROOT = /^(hostname|ip route|ip default-gateway|ip routing|snmp-server|ntp|logging (?!synchronous|event)|username|enable|aaa|spanning-tree (mode|vlan|extend)|access-list|banner|service(?!-)|ip (domain|name-server|http|ssh|dhcp (snooping(?! trust| limit)|excluded))|tacacs|radius|vtp|cdp run|lldp run)\b/i;
// Lines a device keeps only one of: the new one takes the place of the old one. Group 1 is what is compared.
const ONE = [/^(hostname) /, /^(description) /, /^(ip address) (?!.*secondary)/, /^(switchport mode) /, /^(switchport (?:access|voice) vlan) /, /^(switchport trunk (?:native vlan|allowed vlan)) (?!add|remove)/, /^(speed) /, /^(duplex) /, /^(mtu) /, /^(ip mtu) /, /^(encapsulation) /, /^(ip default-gateway) /, /^(ip access-group) \S+ (in|out)$/, /^(ip ospf (?:cost|priority|network)) /, /^(router-id) /, /^(neighbor \S+ remote-as) /, /^(neighbor \S+ route-map) \S+ (in|out)$/, /^(bandwidth) /, /^(name) /];
const one = (l: string) => { for (const re of ONE) { const m = l.match(re); if (m) return `${m[1]}|${m[2] || ""}`; } return ""; };
const isNet = (v: string) => v === "ios" || v === "cbs";

export type Applied = { text: string; skipped: { line: string; why: string }[] };
// The config with the lines of a change worked in, and the lines that couldn't be: those are shown, never left out silently.
export function applyLines(vendor: string, config: string, change: string): Applied {
  const skipped: Applied["skipped"] = [], lines = String(change || "").replace(/\r/g, "").split("\n").filter(l => l.trim() && !/^\s*[!#]/.test(l));
  if (vendor === "junos") { if (!/^set \S/m.test(config)) return { text: config, skipped: lines.map(line => ({ line: line.trim(), why: "the kept config isn't in \"set\" form: edit the whole config instead" })) };
    let out = config.replace(/\r/g, "").replace(/\n+$/, "").split("\n"); for (const raw of lines) { const l = raw.trim(); if (/^(configure|commit.*|exit|top)$/.test(l)) continue; const s = l.match(/^set (.+)$/), d = l.match(/^delete (.+)$/);
      if (s) { if (!out.includes(l)) out.push(l); } else if (d) { const p = `set ${d[1]}`, n = out.length; out = out.filter(x => x !== p && !x.startsWith(p + " ")); if (out.length === n) skipped.push({ line: l, why: "there is nothing like it in the config" }); } else skipped.push({ line: l, why: "only set and delete are understood" }); } return { text: out.join("\n") + "\n", skipped }; }
  if (!isNet(vendor)) return { text: config, skipped: lines.map(line => ({ line: line.trim(), why: "edit the whole config for this make" })) };
  // Everything up to the first config line is what the device prints around it.
  const root = tree(config), indented = lines.some(l => /^\s/.test(l)); root.kids = root.kids.filter(k => !/^(Building configuration|Current configuration)/.test(k.t));
  let stack: { n: Node; d: number }[] = [{ n: root, d: -1 }]; const top = () => stack[stack.length - 1].n;
  const put = (at: Node, n: Node) => { if (at === root) { const e = root.kids.findIndex(k => k.t === "end"); e >= 0 ? root.kids.splice(e, 0, n) : root.kids.push(n); } else at.kids.push(n); };
  for (const raw of lines) { const l = raw.trim().replace(/\s+/g, " "), d = ind(raw);
    if (/^(conf(igure)?( t(erminal)?)?( revert.*)?|end|wr(ite)?( mem(ory)?)?|copy run.*)$/i.test(l)) { stack = [stack[0]]; continue; } if (/^(exit|exit-address-family)$/i.test(l)) { if (stack.length > 1) stack.pop(); continue; }
    if (/^int(erface)? range/i.test(l) || /^default int/i.test(l)) { skipped.push({ line: l, why: "write the ports one by one" }); stack = [stack[0], { n: { t: "", kids: [] }, d }]; continue; }
    const no = l.match(/^no (.+)$/i), bare = no ? no[1] : l;
    if (indented && d > 0) while (stack.length > 1 && stack[stack.length - 1].d >= d) stack.pop(); else if (ROOT.test(bare)) stack = [stack[0]]; else if (HEAD.test(bare) && !/^address-family/i.test(bare)) stack = [stack[0]]; else if (indented) while (stack.length > 1 && stack[stack.length - 1].d >= d) stack.pop();
    const at = top(), k = key(bare);
    if (no) { if (/^shut(down)?$/i.test(bare)) { at.kids = at.kids.filter(x => x.t !== "shutdown"); continue; } if (/^switchport$/i.test(bare)) { at.kids = at.kids.filter(x => !/^switchport\b/.test(x.t)); put(at, { t: "no switchport", kids: [] }); continue; }
      const n = at.kids.length; at.kids = at.kids.filter(x => { const q = key(x.t); return q !== k && !q.startsWith(k + " "); }); if (at.kids.length === n) skipped.push({ line: l, why: "there is nothing like it in the config" }); continue; }
    if (HEAD.test(l)) { let f = at.kids.find(x => key(x.t) === k); if (!f) { f = { t: l.replace(/^int\s/i, "interface "), kids: [] }; put(at, f); } stack.push({ n: f, d }); continue; }
    const t = /^shut$/i.test(l) ? "shutdown" : l, o = one(t); const i = o ? at.kids.findIndex(x => one(x.t) === o) : at.kids.findIndex(x => key(x.t) === key(t)); if (i >= 0) at.kids[i] = { ...at.kids[i], t }; else { if (/^switchport\b/.test(t)) at.kids = at.kids.filter(x => x.t !== "no switchport"); put(at, { t, kids: [] }); if (indented) stack.push({ n: at.kids[at.kids.length - 1], d }); } }
  return { text: flat(root).join("\n") + "\n", skipped };
}

// ---------- What Batfish answers, in plain words ----------
export type Flow = { key: string; what: string; from: string[]; to: string; opens: boolean; before: string; after: string };
export type Item = { sev: "high" | "medium" | "low"; device: string; title: string; text: string };
export type Result = { files: { device: string; state: "all" | "part" | "none"; warns: { line: number; text: string }[] }[]; items: Item[]; failed: string[]; flows: Flow[] | null; routes: { device: string; text: string; add: boolean }[]; fresh: Item[]; path: string[] | null };
type Dev = { id: string; name: string };
const idx = (f: string) => { const m = String(f || "").match(/-(\d+)\.cfg$/); return m ? +m[1] : -1; }, list = (x: any): any[] => Array.isArray(x) ? x : [], nm = (x: any) => typeof x === "string" ? x : (x && (x.name || x.hostname)) || "";
const GOOD = /^(ACCEPTED|DELIVERED_TO_SUBNET|EXITS_NETWORK)$/;
const SAY: Record<string, string> = { ACCEPTED: "arrives", DELIVERED_TO_SUBNET: "arrives", EXITS_NETWORK: "leaves the network", NO_ROUTE: "no route", NULL_ROUTED: "sent to Null0", NEIGHBOR_UNREACHABLE: "nobody answers there", INSUFFICIENT_INFO: "goes to a device that isn't in the list", LOOP: "goes round in a loop", DENIED_IN: "blocked", DENIED_OUT: "blocked" };
const nextHop = (h: any) => !h ? "" : h.ip || h.interface || h.type || "";

export function read(out: any, devs: Dev[]): Result {
  const by: Record<string, string> = {}; for (const f of [...list(out.checks.fileParseStatus), ...list(out.after && out.after.fileParseStatus)]) for (const n of list(f.Nodes)) { const d = devs[idx(f.File_Name)]; if (d) by[nm(n)] = d.name; }
  const D = (x: any) => by[nm(x)] || nm(x), file = (f: string) => (devs[idx(f)] || { name: f }).name;
  // Lines whose secret was hidden before sending aren't a fault of the config.
  const real = (w: any) => !/<hidden>/.test(w.Text || "");
  const problems = (c: any): Item[] => { const it: Item[] = [], seen = new Set<string>();
    for (const r of list(c.undefinedReferences)) it.push({ sev: "high", device: file(r.File_Name), title: `${r.Struct_Type} "${r.Ref_Name}" is used but doesn't exist`, text: `${r.Context}${r.Lines && list(r.Lines.lines).length ? ` (line ${r.Lines.lines.slice(0, 5).join(", ")})` : ""}` });
    const ips: Record<string, any[]> = {}; for (const r of list(c.ipOwners)) if (r.Active !== false) (ips[`${r.VRF}|${r.IP}`] = ips[`${r.VRF}|${r.IP}`] || []).push(r);
    for (const g of Object.values(ips)) if (g.length > 1) it.push({ sev: "high", device: [...new Set(g.map(r => D(r.Node)))].join(", "), title: `${g[0].IP} is set on more than one port`, text: g.map(r => `${D(r.Node)} ${r.Interface}`).join(" and ") + ". Fine only if it is shared on purpose (HSRP, VRRP, anycast)." });
    for (const r of list(c.ospfSessionCompatibility)) if (r.Session_Status !== "ESTABLISHED") { const a = `${D(r.Interface)} ${r.Interface.interface}`, b = `${D(r.Remote_Interface)} ${(r.Remote_Interface || {}).interface || ""}`, k = [a, b].sort().join(); if (seen.has(k)) continue; seen.add(k); it.push({ sev: "high", device: D(r.Interface), title: `OSPF won't come up: ${String(r.Session_Status).toLowerCase().replace(/_/g, " ")}`, text: `${a} (area ${r.Area}) and ${b} (area ${r.Remote_Area})` }); }
    for (const r of list(c.bgpSessionCompatibility)) { const s = r.Configured_Status; if (s === "UNIQUE_MATCH" || s === "DYNAMIC_MATCH") continue; const ip = (r.Remote_IP && r.Remote_IP.value) || r.Remote_IP, us = `AS ${r.Local_AS} to ${ip} (AS ${r.Remote_AS})`;
      const why = s === "HALF_OPEN" ? "The other side has no matching neighbour: check the address and AS numbers on both." : s === "NO_LOCAL_IP" ? "No port of this device is in the neighbour's network." : s === "UNKNOWN_REMOTE" ? "The other side isn't in your backups, so it can't be checked." : String(s).toLowerCase().replace(/_/g, " "); it.push({ sev: s === "UNKNOWN_REMOTE" ? "low" : s === "HALF_OPEN" ? "high" : "medium", device: D(r.Node), title: `BGP neighbour ${ip}`, text: `${us}. ${why}` }); }
    const un: Record<string, string[]> = {}; for (const r of list(c.unusedStructures)) { const k = r.Source_Lines ? file(r.Source_Lines.filename) : r.File_Name ? file(r.File_Name) : ""; (un[k] = un[k] || []).push(`${r.Structure_Type || r.Struct_Type} ${r.Structure_Name || r.Name}`); }
    for (const [k, v] of Object.entries(un)) it.push({ sev: "low", device: k, title: `${v.length} thing${v.length === 1 ? "" : "s"} set up but not used`, text: v.slice(0, 12).join(", ") + (v.length > 12 ? "…" : "") }); return it; };
  const now = out.checks, warns = (c: any) => list(c.parseWarning).filter(real), src = out.after || now, files = devs.map((d, i) => { const st = (list(src.fileParseStatus).find(f => idx(f.File_Name) === i) || {}).Status || "", w = warns(src).filter(x => idx(x.Filename) === i).map(x => ({ line: x.Line, text: String(x.Text || "").trim().split("\n")[0].slice(0, 160) })); return { device: d.name, state: (/^PASSED$/.test(st) || (/PARTIALLY/.test(st) && !w.length) ? "all" : /PARTIALLY/.test(st) ? "part" : "none") as "all" | "part" | "none", warns: w }; });
  const items = problems(now), ident = (i: Item) => `${i.device}|${i.title}|${i.text.replace(/\(line [^)]*\)/, "")}`, had = new Set(items.map(ident)), fresh = out.after ? problems(out.after).filter(i => i.sev !== "low" && !had.has(ident(i))) : [];
  // Where a packet ends, from its first path.
  const end = (tr: any[]) => { const t = list(tr).find(x => !GOOD.test(x.disposition)) || list(tr)[0]; if (!t) return { ok: false, say: "?" }; const h = t.hops && t.hops[t.hops.length - 1], s = h && h.steps[h.steps.length - 1], f = s && s.detail && s.detail.filter; return { ok: GOOD.test(t.disposition), say: `${SAY[t.disposition] || String(t.disposition).toLowerCase().replace(/_/g, " ")}${f ? ` by ${f}` : ""}${h ? ` ${GOOD.test(t.disposition) ? "at" : "on"} ${D(h.node)}` : ""}` }; };
  let flows: Flow[] | null = null; if (out.diff) { const m = new Map<string, Flow>(); for (const r of list(out.diff)) { const f = r.Flow, a = end(r.Reference_Traces), b = end(r.Snapshot_Traces), what = `${f.ipProtocol}${f.dstPort != null ? ` ${f.dstPort}` : ""}`, k = `${what}|${f.dstIp}|${a.say}|${b.say}`, from = `${D(f.ingressNode)}${f.ingressInterface ? ` ${f.ingressInterface}` : ""} (${f.srcIp})`, x = m.get(k); if (x) { if (!x.from.includes(from)) x.from.push(from); } else m.set(k, { key: k, what, from: [from], to: f.dstIp, opens: !a.ok && b.ok, before: a.say, after: b.say }); } flows = [...m.values()].sort((a, b) => +a.opens - +b.opens); }
  const routes = list(out.routes).map(r => { const add = /Snapshot/.test(r.Entry_Presence), ch = r.Entry_Presence === "In both"; const h = add ? nextHop(r.Snapshot_Next_Hop) : nextHop(r.Reference_Next_Hop), p = add ? r.Snapshot_Protocol : r.Reference_Protocol; return { device: D(r.Node), add, text: ch ? `${r.Network}: ${nextHop(r.Reference_Next_Hop)} (${r.Reference_Protocol}) becomes ${nextHop(r.Snapshot_Next_Hop)} (${r.Snapshot_Protocol})` : `${r.Network} by ${h} (${p})` }; });
  let path: string[] | null = null; if (out.trace) { const t = list(out.trace)[0], tr = t && list(t.Traces)[0]; path = tr ? [...tr.hops.map((h: any) => { const o = h.steps.map((s: any) => s.detail && s.detail.outputInterface).filter(Boolean).pop(); return `${D(h.node)}${o ? ` out ${typeof o === "string" ? o : o.interface}` : ""}`; }), end(t.Traces).say] : []; }
  return { files, items, failed: Object.entries(now).filter(([, v]: any) => v && v.error).map(([k, v]: any) => `${k}: ${v.error}`), flows, routes, fresh, path };
}
