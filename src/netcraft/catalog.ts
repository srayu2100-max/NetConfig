// NetCraft › Add a device by model (owner, 17 Nov 2026): every network device in NetConfig's catalogue (Cisco, HPE
// and the other popular vendors), each model as its own choice. A device added this way gets the right type, its
// model name, and ports named and counted the way that vendor and model has them (when the model name says so).
import { MODELS } from "../netconfig/models";
import { RACK_MODELS } from "./rackmodels";

const KIND_OF = { "Access switch": "switch", "Core switch": "l3switch", "Data centre switch": "l3switch", "Router": "router", "Gateway": "router", "Firewall": "firewall", "Wi-Fi controller": "server", "Wi-Fi access point": "ap", "Hub / repeater": "hub", "Unmanaged switch": "switch", "Load balancer": "lb", "Web application firewall": "l7", "Internet gateway": "igw", "SSL VPN": "l5", "CCTV camera": "camera" };
// Which device types a model can be (owner, 18 Nov 2026), so every layer's Model list has models: a load balancer
// (application delivery controller) does L4, L5, L6 and L7 in one box; L2 and L3 switches can stand in for each other.
export const kindsOf = (m) => m.kind === "lb" ? ["lb", "l5", "l6", "l7"] : m.kind === "switch" || m.kind === "l3switch" ? ["switch", "l3switch"] : [m.kind];
// Each catalogue family split into its models: "Cisco Catalyst 9300 …" → C9300-24P, C9300-48P, …
export const DEVICE_MODELS = MODELS.flatMap(m => String(m.models).split(/,\s*|;\s*/).map(x => x.trim()).filter(Boolean).map((x, i) => ({
  id: `${m.id}-${i}`, vendor: m.vendor, family: m.family, model: x, type: m.type, cli: m.cli, kind: KIND_OF[(m.type as any)] || "switch",
  label: x.replace(/\s*\(.*\)$/, "") })));
// One catalogue for the network and the racks (owner, 18 Nov 2026: "network and rack must have the same data"): rack
// equipment that is also a device on the network (servers, NAS, phone systems, Wi-Fi controllers, PCs) is offered in the
// network's Add a device by model too, with the same name, ports and rack size; network models go in racks as before.
const NET_KIND_OF_RACK = { NVR: "server", Server: "server", Storage: "server", "Tower server": "server", "NAS tower": "server", "PC tower": "pc", PBX: "pbx", "Wi-Fi controller": "server", Firewall: "firewall" };
const keyOf = (m) => `${m.vendor} ${m.label}`.toLowerCase().replace(/\s*\((1u|1u tray|rack kit|tower)\)\s*$/, "").replace(/[^a-z0-9]+/g, "");
const netKeys = new Set(DEVICE_MODELS.map(keyOf));
export const NET_MODELS = [...DEVICE_MODELS, ...RACK_MODELS.filter(m => NET_KIND_OF_RACK[m.type] && !(m.spec && m.spec.draw === "trayfw" && /tray/i.test(m.label)) && !netKeys.has(keyOf(m)) && m.vendor !== "Generic")
  .map(m => ({ ...m, kind: NET_KIND_OF_RACK[m.type], rack: true }))];
// Racks: every rack model, and the network models not already there as rack equipment (access points stay on ceilings).
const rackKeys = new Set(RACK_MODELS.map(keyOf));
export const RACK_ALL = [...DEVICE_MODELS.filter(m => !rackKeys.has(keyOf(m))), ...RACK_MODELS];
// The catalogue model a network device or rack item names ("Dell PowerEdge R760"), or null.
export const modelByName = (name) => { const k = String(name || "").toLowerCase().replace(/[^a-z0-9]+/g, ""); if (!k) return null; return RACK_ALL.find(m => `${m.vendor} ${m.label}`.toLowerCase().replace(/[^a-z0-9]+/g, "") === k) || NET_MODELS.find(m => `${m.vendor} ${m.label}`.toLowerCase().replace(/[^a-z0-9]+/g, "") === k) || null; };
export const DEVICE_VENDORS = [...new Set(DEVICE_MODELS.map(m => m.vendor))];

// How many ports: read from the model name where it says (24P, 48G, 8FP, 16G, 28P…), else typical for the type.
export function portCount(m) {
  if (m.rack && m.spec && m.spec.ports) return m.spec.ports;
  const t = `${m.label} ${m.model}`, n = (t.match(/(?:^|[\s-])(?:C\d+[A-Z]*-)?(\d{1,2})(?:[A-Z]{0,4})(?=[\s-]|$)/) || [])[1];
  // A firewall's or router's number is its model, not its ports (FG-40F is not 40 ports): those take the typical count.
  let acc = n && m.kind !== "firewall" && m.kind !== "router" && [5, 8, 10, 12, 16, 18, 24, 26, 28, 32, 40, 48, 52].includes(+n) ? +n : null;
  const up = /4X|4SFP|-4G|SFP\+|4XE|2XQ|2S\+|4S\+|6C|4C|2G|2X/i.test(t) ? (/2XQ|2S\+|2G|2X(?![A-Z])/i.test(t) ? 2 : 4) : 0;
  const rk = m.vendor === "Ruckus" && m.kind !== "ap" && (m.label.match(/-C?(\d{2})[A-Z]*\d?$/) || [])[1]; if (rk) return Math.min(56, +rk + (/^ICX7850/.test(m.label) ? 0 : 4));
  const um = m.type === "Unmanaged switch" && (m.label.match(/(?:GS3|SG10?)(\d\d)D?$/i) || [])[1]; if (um) return +um;
  if (m.kind === "igw") return { "UDM-Pro": 11, "UDM-SE": 11, "UXG-Pro": 4, "ER7206": 6, "ER8411": 10, "Balance 310X": 8, "Balance 380": 8, "UCG-Max": 5 }[m.label] || 5;
  if (m.kind === "hub" && /^MC/i.test(m.label)) return 2; // a media converter: copper in, fibre out
  if (/^(lb|l5|l6|l7)$/.test(m.kind) && !n) acc = /r[1-9]\d{4}|i7|MPX 1[56]|2200|X40/i.test(m.label) ? 16 : 8;
  if (m.kind === "ap" && /^H[35]50|^H510/.test(m.label)) return 5; // eth0 uplink + 4 room LAN ports
  // wall-plate (hospitality) access points: an uplink and the room's LAN ports
  if (m.kind === "ap" && /^AP-[35]0[35]H|wall plate|^H320|^MR36H|^AP12|^AP302W|^GWN7624|-Wall|C9105AXW|1815W|CW9172H|e430W|5761-11W|RAP1200\(P\)/i.test(m.label)) return /^H320/.test(m.label) ? 3 : 4;
  if (!acc) acc = { switch: 24, l3switch: 24, router: 8, firewall: 10, ap: 1, server: 4, hub: 4, camera: 1 }[m.kind] || 8;
  return Math.min(56, acc + (m.kind === "ap" ? 0 : up));
}
// Port names in the vendor's own style.
export function portName(m, i, total) {
  const c = m.cli, v = m.vendor, n = i + 1;
  if (m.kind === "ap") return i === 0 ? "eth0" : `eth${i}`;
  if (m.kind === "igw") return i === 0 ? "wan" : `lan${i}`;
  if (v === "Ruckus" && m.kind !== "ap") return `1/1/${n}`;
  if (c === "ios") return m.type === "Router" ? `Gi0/0/${i}` : `Gi1/0/${n}`;
  if (c === "cbs") return `GE${n}`;
  if (c === "aruba") return `1/1/${n}`;
  if (c === "aoss") return String(n);
  if (c === "comware") return `GE1/0/${n}`;
  if (c === "huawei") return `GE0/0/${n}`;
  if (c === "junos") return `ge-0/0/${i}`;
  if (c === "mikrotik") return n === total && total > 4 ? "sfp-sfpplus1" : `ether${n}`;
  if (c === "fortios") return m.type === "Firewall" ? (i === 0 ? "wan1" : i === 1 ? "wan2" : `port${i - 1}`) : `port${n}`;
  return `Port ${n}`;
}

// Rack equipment by model (owner, 17 Nov 2026): typical height, depth, power and weight for the kind of device, its
// port count and whether it gives PoE (worst case, for planning power and load). Modular chassis and Wi-Fi access
// points aren't offered: a chassis' height depends on the model and slots, and access points don't go in racks.
export const CHASSIS = /9400|9600|9610|C940\d|C960\d|6400|640\d|8400|chassis|5406R|5412R|5400R/i;
export const isPoe = (m) => /PoE|CL4|CL6|PWR|\d(?:FP|MP|P|HX|UX|UXM|U)(?:[-\s+]|$)|-P-/i.test(`${m.label} ${m.model}`);
// Every value below the brand list is a typical figure for the kind and size, read from the model name (owner, 19 Nov
// 2026 audit, bug 4): it is marked est so the picker says to check the datasheet.
export function rackSpec(m) { const x = rackSpec0(m); return m.spec ? x : { ...x, est: true }; }
function rackSpec0(m) {
  if (m.spec) return { ports: 0, ...m.spec }; // rack equipment by brand (rackmodels.ts)
  const ports = portCount(m), big = ports > 30, poe = m.kind === "switch" || m.kind === "l3switch" ? isPoe(m) : false;
  if (m.kind === "switch" || m.kind === "l3switch") return { h: 1, depth: big ? 445 : 350, watts: poe ? (big ? 820 : 440) : big ? 80 : 45, kg: poe ? (big ? 7.5 : 5.5) : big ? 5 : 4, draw: "switch", ports };
  // the bigger data-centre firewalls are 2U or 3U; everything else 1U in the rack (owner, 18 Nov 2026)
  if (m.kind === "firewall" && /FG-(1[0-9]{3}|2[0-9]{3}|3[0-9]{3})F|PA-54|Quantum (16|19|2[68])|SRX4[2-6]|NSsp|Secure Firewall 42|M4800|M5800|XGS [56]500/i.test(m.label)) return { h: /PA-54|Quantum 2[68]|FG-3[0-9]{3}/i.test(m.label) ? 3 : 2, depth: 600, watts: 800, kg: 18, draw: "appliance", ports: portCount(m) };
  if (m.kind === "firewall") return { h: 1, depth: 300, watts: /FG-[1-9]\d\d|PA-[13]|XGS [23]|SRX[12]\d\d\d|FPR|1210|1220/i.test(m.label) ? 250 : 40, kg: 4, draw: "appliance", ports };
  if (m.kind === "hub") return { h: 1, depth: 150, watts: 10, kg: 0.6, draw: "appliance", ports };
  if (/^(lb|l5|l6|l7)$/.test(m.kind)) return { h: /r[1-9]\d{4}|i[57]|MPX 1[56]|2200/i.test(m.label) ? 2 : 1, depth: 600, watts: /r[1-9]\d{4}|i7|MPX 1[56]|2200/i.test(m.label) ? 650 : 250, kg: 10, draw: "server", ports };
  if (m.kind === "router") return { h: 1, depth: 300, watts: /CCR2[12]|8300|8500|ISR4|AR6/i.test(m.label) ? 150 : 40, kg: 3.5, draw: "appliance", ports };
  return { h: 1, depth: 450, watts: 150, kg: 6, draw: "server", ports };
}
