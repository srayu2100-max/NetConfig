// Virtual lab files (24 Dec 2026): the saved configs and the Topology map as a Containerlab lab (containerlab.dev), to try a change
// on virtual devices first. Each config is made fit for the lab: secrets, users and sign-in servers are left out, and the ports of
// the links get the names they have in the virtual device. The device images are the person's own; none come with NetConfig.
import { hideSecrets, HIDDEN } from "./secrets";
import { ifShort, short, type Topo } from "../tools/topomap";

export type Kind = { kind: string; label: string; image: string; port: (n: number) => string; style: "ios" | "junos" | "forti" | "ros"; max: number };
export const KINDS: Record<string, Kind> = {
  cat9kv: { kind: "cisco_cat9kv", label: "Cisco Catalyst 9000v", image: "vrnetlab/vr-cat9kv:17.12.01p", port: n => `GigabitEthernet1/0/${n}`, style: "ios", max: 8 },
  iol: { kind: "cisco_iol", label: "Cisco IOL (small and fast)", image: "vrnetlab/cisco_iol:L2-17.12.01", port: n => `Ethernet${Math.floor(n / 4)}/${n % 4}`, style: "ios", max: 63 },
  aoscx: { kind: "aruba_aoscx", label: "Aruba AOS-CX", image: "vrnetlab/aruba_arubaos-cx:YOUR-VERSION", port: n => `1/1/${n}`, style: "ios", max: 50 },
  vjunos: { kind: "juniper_vjunosswitch", label: "Juniper vJunos-switch", image: "vrnetlab/juniper_vjunos-switch:YOUR-VERSION", port: n => `ge-0/0/${n - 1}`, style: "junos", max: 96 },
  vrp: { kind: "huawei_vrp", label: "Huawei VRP", image: "vrnetlab/huawei_vrp:YOUR-VERSION", port: n => `Ethernet1/0/${n - 1}`, style: "ios", max: 30 },
  forti: { kind: "fortinet_fortigate", label: "FortiGate", image: "vrnetlab/fortinet_fortigate:YOUR-VERSION", port: n => `port${n + 1}`, style: "forti", max: 9 },
  ros: { kind: "mikrotik_ros", label: "MikroTik RouterOS", image: "vrnetlab/mikrotik_routeros:YOUR-VERSION", port: n => `ether${n + 1}`, style: "ros", max: 30 },
  linux: { kind: "linux", label: "Plain Linux, in its place", image: "ghcr.io/srl-labs/network-multitool", port: n => `eth${n}`, style: "ios", max: 200 },
};
// Which virtual devices can stand in for a make. No lab image exists for the others, so a plain Linux box holds their place.
export const KINDS_FOR: Record<string, string[]> = { ios: ["cat9kv", "iol", "linux"], cbs: ["cat9kv", "iol", "linux"], aruba: ["aoscx", "linux"], junos: ["vjunos", "linux"], huawei: ["vrp", "linux"], fortios: ["forti", "linux"], mikrotik: ["ros", "linux"] };
export const kindsFor = (vendor: string) => KINDS_FOR[vendor] || ["linux"];

export type LabDev = { id: string; name: string; vendor: string; text: string | null; kind: string; image?: string };
export type LabLink = { a: string; aPort: string; b: string; bPort: string };   // device ids and their real ports
export type Lab = { files: [string, string][]; ports: Record<string, [string, string][]>; dropped: Record<string, number>; warn: string[] };
const safe = (s: string) => s.toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "node";
const re = (s: string) => s.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");
const LONG: Record<string, string> = { Gi: "GigabitEthernet", Fa: "FastEthernet", Te: "TenGigabitEthernet", Twe: "TwentyFiveGigE", Fo: "FortyGigabitEthernet", Hu: "HundredGigE", Eth: "Ethernet", GE: "GigabitEthernet", XGE: "XGigabitEthernet" };
const PHYS = /^interface\s+(?!vlan|loopback|lo\d|port-channel|lag|tunnel|bvi|eth-trunk|vlanif|vlan-interface|nve|mgmt|meth|null|bridge-aggregation)\S*(?:[a-z]*\s?\d+(?:\/\d+)+|ethernet\s?\d+)/i;
const AWAY = /^(username |enable |aaa|tacacs|radius|snmp-server |snmp-agent|crypto (pki|key|isakmp)|license |boot |hostname |sysname |line |ip (http|ssh|domain)|banner|archive|key |ntp authentication|local-user |user |password|stelnet|ssh |telnet|version |service |Building configuration|Current configuration|end$|return$|quit$|call-home|diagnostic|redundancy|platform )/i;

// One config made fit for the lab. map: the real port and the name it has in the lab.
export function forLab(k: Kind, text: string, map: [string, string][]): { text: string; dropped: number } {
  const hid = hideSecrets(String(text || "").replace(/\r/g, "")).text; let dropped = 0; const names: [RegExp, string][] = [];
  for (const [from, to] of map) { const s = ifShort(from), m = s.match(/^([A-Za-z]+)(\d.*)$/), all = [from, s, ...(m && LONG[m[1]] ? [LONG[m[1]] + m[2]] : [])]; for (const x of new Set(all)) if (x) names.push([new RegExp(`(^|[\\s"'=,])${re(x)}(?![\\w/])`, "gi"), to]); }
  // Two steps, so a port that takes the old name of another isn't renamed twice.
  const ren = (l: string) => { let o = l; names.forEach(([r], i) => { o = o.replace(r, `$1\u0001${i}\u0002`); }); return o.replace(/\u0001(\d+)\u0002/g, (_m, i) => names[+i][1]); };
  if (k.style === "junos" || k.style === "ros") { const out = hid.split("\n").filter(l => { const bad = l.includes(HIDDEN) || /^set (version|system (login|root-authentication|host-name|services))|^\/user/.test(l); if (bad) dropped++; return !bad; }); return { text: out.map(ren).join("\n").trim() + "\n", dropped }; }
  if (k.style === "forti") { const out: string[] = []; let skip = 0, dep = 0; for (const l of hid.split("\n")) { const t = l.trim(); if (!skip && /^config (system (admin|accprofile|ha|global|central-management|fortiguard)|vpn certificate|certificate|user )/.test(t)) { skip = 1; dep = 0; dropped++; }
      if (skip) { if (/^config /.test(t)) dep++; if (t === "end" && --dep === 0) skip = 0; continue; } if (l.includes(HIDDEN) || /^#/.test(t)) { dropped++; continue; } out.push(ren(l)); } return { text: out.join("\n").trim() + "\n", dropped }; }
  // Cisco style: whole blocks. Ports that have no link in the lab don't exist there, so they are left out.
  const blocks: string[][] = []; for (const l of hid.split("\n")) { if (!l.trim() || /^[!#]\s*$/.test(l.trim())) continue; if (/^\s/.test(l) && blocks.length) blocks[blocks.length - 1].push(l); else blocks.push([l]); }
  const out: string[] = []; let banner = ""; for (const b of blocks) { if (banner) { dropped++; if (b.some(l => l.includes(banner))) banner = ""; continue; }
    if (/^banner /i.test(b[0])) { const c = (b[0].match(/^banner \S+ (\^C|\S)/i) || [])[1]; if (c && b.join("\n").split(c).length < 3) banner = c; dropped++; continue; }
    if (AWAY.test(b[0]) || b[0].includes(HIDDEN)) { dropped += b.length; continue; }
    const head = ren(b[0]); if (PHYS.test(b[0]) && head === b[0] && !map.some(([, to]) => b[0].toLowerCase() === `interface ${to}`.toLowerCase() && map.some(([f]) => ifShort(f) === ifShort(to)))) { dropped += b.length; continue; }
    out.push(head, ...b.slice(1).filter(l => { const bad = l.includes(HIDDEN); if (bad) dropped++; return !bad; }).map(ren), k.style === "ios" ? "!" : ""); }
  return { text: out.join("\n").replace(/\n!$/, "") + "\n", dropped };
}

// The whole lab: the topology file, one config per device and a short read-me.
export function makeLab(name: string, devs: LabDev[], links: LabLink[]): Lab {
  const lab = safe(name), warn: string[] = [], node: Record<string, string> = {}, used = new Set<string>(), ports: Lab["ports"] = {}, dropped: Lab["dropped"] = {}, files: [string, string][] = [];
  for (const d of devs) { let n = safe(short(d.name)), i = 2; while (used.has(n)) n = `${safe(short(d.name))}-${i++}`; used.add(n); node[d.id] = n; ports[d.id] = []; }
  const at = (id: string, port: string) => { const l = ports[id], s = ifShort(port), i = port ? l.findIndex(([p]) => ifShort(p) === s) : -1; if (i >= 0) return i + 1; const k = KINDS[devs.find(d => d.id === id).kind]; l.push([port, k.port(l.length + 1)]); return l.length; };
  const ends: string[] = []; for (const l of links) { if (!node[l.a] || !node[l.b]) continue; ends.push(`    - endpoints: ["${node[l.a]}:eth${at(l.a, l.aPort)}", "${node[l.b]}:eth${at(l.b, l.bPort)}"]   # ${devs.find(d => d.id === l.a).name} ${l.aPort || "?"} - ${devs.find(d => d.id === l.b).name} ${l.bPort || "?"}`.replace(/[\r\n]/g, " ")); }
  const y = [`# ${lab}: made by NetConfig from saved configs. Start it with: sudo containerlab deploy -t ${lab}.clab.yml`, `name: ${lab}`, "topology:", "  nodes:"];
  for (const d of devs) { const k = KINDS[d.kind] || KINDS.linux; y.push(`    ${node[d.id]}:`, `      kind: ${k.kind}`, `      image: ${JSON.stringify(d.image || k.image)}`); if (k.kind === "cisco_iol") y.push("      type: l2");
    if (ports[d.id].length > k.max) warn.push(`${d.name}: ${ports[d.id].length} links, but ${k.label} has ${k.max} ports.`);
    if (d.kind === "linux") { if (d.vendor && d.text) warn.push(`${d.name}: a plain Linux box stands in for it, without its config.`); continue; } if (!d.text) { warn.push(`${d.name}: no saved config, so it starts empty.`); continue; }
    const r = forLab(k, d.text, ports[d.id].filter(([p]) => p)); dropped[d.id] = r.dropped; files.push([`configs/${node[d.id]}.cfg`, r.text]); y.push(`      startup-config: configs/${node[d.id]}.cfg`); }
  if (ends.length) y.push("  links:", ...ends); else warn.push("There are no links between these devices yet: read the neighbours in the Topology map first.");
  const table = devs.map(d => [`${d.name} (${node[d.id]})`, ...ports[d.id].map(([p, v]) => `  ${p || "?"} is ${v}`)].join("\n")).join("\n\n");
  files.unshift([`${lab}.clab.yml`, y.join("\n") + "\n"]); files.push(["README.txt", `${lab}: a virtual copy of a network, made by NetConfig.

1. On a Linux computer with Docker, install Containerlab: https://containerlab.dev/install/
2. Get the image of each device from its maker and check the "image:" lines in ${lab}.clab.yml. NetConfig brings no images.
3. sudo containerlab deploy -t ${lab}.clab.yml
4. Sign in with admin and admin (Juniper: admin and admin@123).
5. When you are done: sudo containerlab destroy -t ${lab}.clab.yml

The configs are changed for the lab: passwords, users, keys, SNMP, sign-in servers and ports without a link are left out.
A virtual switch doesn't do everything the real one does. PoE, port hardware and speed can't be tried here.

Ports, real and in the lab
${table}
`]); return { files, ports, dropped, warn };
}

// The devices and links of the Topology map that are among the given devices, by name or address.
export function linksOf(t: Topo, devs: { id: string; name: string; ip?: string }[]): LabLink[] {
  const f = (n: string) => { const k = short(n).toLowerCase(), ip = (t.nodes[n] || ({} as any)).ip, d = devs.find(x => short(x.name).toLowerCase() === k) || (ip && devs.find(x => x.ip === ip)); return d ? d.id : ""; };
  return t.links.map(l => ({ a: f(l.a), aPort: l.aPort, b: f(l.b), bPort: l.bPort })).filter(l => l.a && l.b && l.a !== l.b);
}

// A zip file without compression, made on the page.
export function zip(files: [string, string][]): Uint8Array<ArrayBuffer> { const T = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; }), enc = new TextEncoder(), parts: Uint8Array[] = [], dir: Uint8Array[] = []; let at = 0;
  const rec = (sig: number, f: [number, 2 | 4][], tail: Uint8Array[]) => { const n = 4 + f.reduce((s, x) => s + x[1], 0), o = new Uint8Array(n + tail.reduce((s, x) => s + x.length, 0)), v = new DataView(o.buffer); v.setUint32(0, sig, true); let p = 4; for (const [x, w] of f) { w === 2 ? v.setUint16(p, x, true) : v.setUint32(p, x, true); p += w; } for (const x of tail) { o.set(x, p); p += x.length; } return o; };
  for (const [name, text] of files) { const n = enc.encode(name), d = enc.encode(text); let c = 0xffffffff; for (const b of d) c = T[(c ^ b) & 255] ^ (c >>> 8); const h: [number, 2 | 4][] = [[20, 2], [0x800, 2], [0, 2], [0, 2], [0x21, 2], [(c ^ 0xffffffff) >>> 0, 4], [d.length, 4], [d.length, 4], [n.length, 2], [0, 2]];
    const l = rec(0x04034b50, h, [n, d]); dir.push(rec(0x02014b50, [[20, 2], ...h, [0, 2], [0, 2], [0, 2], [0, 4], [at, 4]], [n])); parts.push(l); at += l.length; }
  const len = dir.reduce((s, x) => s + x.length, 0), all = [...parts, ...dir, rec(0x06054b50, [[0, 2], [0, 2], [files.length, 2], [files.length, 2], [len, 4], [at, 4], [0, 2]], [])], out = new Uint8Array(all.reduce((s, x) => s + x.length, 0)); let p = 0; for (const x of all) { out.set(x, p); p += x.length; } return out; }
