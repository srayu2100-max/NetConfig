// Device facts (the market report's engine E4, 21 Dec 2026): what a device is, read from its own output rather than
// typed by hand. "show version", "show inventory", "display version", "get system status", "/system resource print",
// a saved config, or an SNMP sysDescr are parsed into one record: vendor, OS, version, model, serial, hostname, uptime
// and the modules in the chassis. The AI is told these facts (grounding.ts), the change jobs check against them, and
// the local MCP server hands them to outside AI agents. Nothing here reaches the network: it only reads text.
// This file has no imports, so the tests run it in Node as it is (scripts/test-facts.mjs).

export type Module = { name: string; descr: string; pid: string; serial: string };
export type Facts = {
  vendor: string;      // NetConfig's CLI family: ios, nxos, cbs, aruba, aoss, comware, huawei, junos, fortios, mikrotik, or "" when unknown
  os: string;          // the software's own name, e.g. "Cisco IOS XE", "Junos OS", "FortiOS"
  version: string;
  model: string;
  serial: string;
  hostname: string;
  uptime: string;
  image: string;
  modules: Module[];
  sources: string[];   // what the facts were read from: "show version", "show inventory", "config", "snmp"…
  at?: string;
};

export const emptyFacts = (): Facts => ({ vendor: "", os: "", version: "", model: "", serial: "", hostname: "", uptime: "", image: "", modules: [], sources: [] });

// The commands that print a device's facts, per CLI family: [turn paging off, ...commands].
export const SHOWFACTS: Record<string, string[]> = {
  ios: ["terminal length 0", "show version", "show inventory"], nxos: ["terminal length 0", "show version", "show inventory"],
  cbs: ["terminal datadump", "show version", "show inventory"],
  aruba: ["no page", "show version", "show system", "show inventory"], aoss: ["no page", "show version", "show system", "show modules"],
  comware: ["screen-length disable", "display version", "display device manuinfo"], huawei: ["screen-length 0 temporary", "display version", "display esn", "display device"],
  junos: ["", "show version | no-more", "show chassis hardware | no-more"], fortios: ["", "get system status"],
  mikrotik: ["", "/system resource print", "/system routerboard print", "/system identity print"],
};

const first = (t: string, re: RegExp) => { const m = t.match(re); return m ? (m[1] || "").trim() : ""; };
const plain = (t: string) => String(t || "").replace(/\x1b\[[0-9;?]*[A-Za-z]/g, "").replace(/\r/g, "");

// Which CLI family printed this text (a show command's output, a prompt, a config or an SNMP sysDescr).
export function detectVendor(text: string): string {
  const t = plain(text);
  if (/Cisco Nexus|NX-OS|NXOS:/i.test(t)) return "nxos";
  if (/Cisco IOS|IOS-XE|IOS XE|Cisco Internetwork Operating System/i.test(t)) return "ios";
  if (/Catalyst 1[23]00|CBS\s?\d{3}|SG\d{3}|Cisco Business/i.test(t) && /Active-image|SW version|Unit\s+SW version/i.test(t)) return "cbs";
  if (/ArubaOS-CX|AOS-CX|Aruba\w*\s?CX/i.test(t)) return "aruba";
  if (/ProCurve|ArubaOS-Switch|AOS-S\b|Image stamp:|HP J\d{4}|Aruba J\d{4}/i.test(t)) return "aoss";
  if (/Huawei Versatile Routing Platform|VRP \(R\) software|HUAWEI\s/i.test(t)) return "huawei";
  if (/Comware|H3C|HPE? (FlexNetwork|OfficeConnect)/i.test(t)) return "comware";
  if (/JUNOS|Junos:|Juniper Networks|^\s*set version /im.test(t)) return "junos";
  if (/FortiOS|FortiGate|^Version: Forti/im.test(t) || /^config system global/m.test(t)) return "fortios";
  if (/RouterOS|MikroTik|routerboard:|board-name:|^# .* by RouterOS/im.test(t)) return "mikrotik";
  if (/^version \d+\.\d+/m.test(t) && /^hostname /m.test(t) && /^interface /m.test(t)) return "ios";
  return "";
}

// "show inventory" (Cisco): NAME/DESCR then PID/VID/SN lines.
function ciscoInventory(t: string): Module[] {
  const out: Module[] = [], re = /NAME:\s*"([^"]*)"\s*,\s*DESCR:\s*"([^"]*)"\s*\n\s*PID:\s*([^,\n]*?)\s*,\s*VID:\s*([^,\n]*?)\s*,\s*SN:\s*(\S*)/g;
  let m; while ((m = re.exec(t))) out.push({ name: m[1].trim(), descr: m[2].trim(), pid: m[3].trim(), serial: m[5].trim() });
  return out;
}
// "show chassis hardware" (Junos): Item / Version / Part number / Serial number / Description columns.
function junosHardware(t: string): Module[] {
  const out: Module[] = [];
  for (const l of t.split("\n")) {
    const m = l.match(/^(\s*)(Chassis|Routing Engine.*?|FPC \d+|PIC \d+|Xcvr \d+|Power Supply \d+|PEM \d+|Fan Tray.*?|CB \d+|Midplane)\s{2,}(?:(REV \S+|\S+)\s+)?(?:(\d{3}-\d{6}|\S+)\s+)?(\S+)\s{2,}(.+)$/);
    if (m) out.push({ name: m[2].trim(), descr: m[6].trim(), pid: (m[4] || "").trim(), serial: m[5].trim() });
  }
  return out;
}

// Parse one block of output (or several pasted together) into facts. hint is the device's CLI family when known.
export function parseFacts(text: string, hint = ""): Facts {
  const t = plain(text), f = emptyFacts(), v = hint && hint !== "other" ? hint : detectVendor(t);
  f.vendor = v;
  const src = (s: string) => { if (!f.sources.includes(s)) f.sources.push(s); };
  if (v === "ios" || v === "nxos" || v === "cbs") {
    if (v === "nxos") { f.os = "Cisco NX-OS"; f.version = first(t, /NXOS:\s*version\s+(\S+)/i) || first(t, /system:\s+version\s+(\S+)/i) || first(t, /NX-OS.*?Version\s+([\w.()]+)/i);
      f.model = first(t, /cisco (Nexus\s?\S+(?: \S+)?) Chassis/i) || first(t, /Hardware\s*\n\s*cisco\s+(.+?)\s*\(/i); f.hostname = first(t, /Device name:\s*(\S+)/i);
      f.serial = first(t, /Processor Board ID\s+(\S+)/i); f.uptime = first(t, /Kernel uptime is\s+(.+)/i); f.image = first(t, /NXOS image file is:\s*(\S+)/i); }
    else if (v === "cbs") { f.os = "Cisco Business / Catalyst 1x00"; f.version = first(t, /(?:Active-image|SW version)[^\n]*?\s(\d+\.\d+[\w.()-]*)/i) || first(t, /^\s*1\s+(\d+\.\d+[\w.()-]*)/m);
      f.model = first(t, /(C1[23]00-\S+|CBS\d{3}-\S+|SG\d{3}\S*)/); f.serial = first(t, /Serial number[:\s]+(\S+)/i); f.uptime = first(t, /System Up Time[^:]*:\s*(.+)/i); }
    else {
      f.os = /IOS[- ]XE/i.test(t) ? "Cisco IOS XE" : "Cisco IOS";
      f.version = first(t, /Cisco IOS[^\n]*?Version\s+([\w.()]+)/i) || first(t, /^version\s+(\S+)/m);
      f.hostname = first(t, /^(\S+)\s+uptime is/m) || first(t, /^hostname\s+(\S+)/m);
      f.uptime = first(t, /^\S+\s+uptime is\s+(.+)$/m);
      f.image = first(t, /System image file is\s+"([^"]+)"/i);
      f.model = first(t, /^Model [Nn]umber\s*:\s*(\S+)/m) || first(t, /^cisco\s+(\S+)\s+\(/m);
      f.serial = first(t, /^System [Ss]erial [Nn]umber\s*:\s*(\S+)/m) || first(t, /Processor board ID\s+(\S+)/i);
    }
    if (/Cisco IOS|NX-OS|uptime is|Active-image/i.test(t)) src("show version");
    const inv = ciscoInventory(t);
    if (inv.length) { src("show inventory"); f.modules = inv; const ch = inv.find(m => /chassis|^switch\s*1$|stack/i.test(m.name)) || inv[0];
      if (!f.model && ch.pid) f.model = ch.pid; if (!f.serial && ch.serial) f.serial = ch.serial; }
  } else if (v === "aruba") {
    f.os = "AOS-CX"; f.version = first(t, /^Version\s*:\s*(\S+)/m) || first(t, /ArubaOS-CX\s+(\S+)/i);
    f.model = first(t, /^Product Name\s*:\s*(.+)$/m) || first(t, /^Platform\s*:\s*(.+)$/m); f.serial = first(t, /^(?:Chassis )?Serial Number\s*:\s*(\S+)/m);
    f.hostname = first(t, /^Hostname\s*:\s*(\S+)/m) || first(t, /^hostname\s+(\S+)/m); f.uptime = first(t, /^Up Time\s*:\s*(.+)$/m);
    if (f.version) src("show version"); if (f.serial || f.model) src("show system");
  } else if (v === "aoss") {
    f.os = "AOS-S (ProCurve)"; f.version = first(t, /Software revision\s*:\s*(\S+)/i) || first(t, /^\s*([A-Z]{2}\.\d+\.\d+\.\d+)/m);
    f.model = first(t, /(J\d{4}[A-Z])/) ; f.serial = first(t, /Serial Number\s*:\s*(\S+)/i); f.hostname = first(t, /System Name\s*:\s*(\S+)/i) || first(t, /^hostname\s+"?([^"\s]+)/m);
    f.uptime = first(t, /Up Time\s*:\s*(.+?)(?:\s{2,}|$)/im); f.image = first(t, /Image stamp:\s*(\S+)/i);
    if (f.version || f.image) src("show version");
  } else if (v === "huawei" || v === "comware") {
    f.os = v === "huawei" ? "Huawei VRP" : "H3C / HPE Comware";
    f.version = first(t, /VRP \(R\) software, Version\s+(\S+(?:\s\([^)]*\))?)/i) || first(t, /Comware Software, Version\s+([^\n]+?)(?:\s*$)/im) || first(t, /^\s*version\s+(\S+)/m);
    f.model = first(t, /^(?:HUAWEI|Huawei)\s+(\S+)\s+(?:uptime|Routing Switch)/m) || first(t, /^(?:H3C|HPE?)\s+(\S+(?:\s\S+)?)\s+uptime/m) || first(t, /DEVICE_NAME\s*:\s*(.+)$/m);
    f.uptime = first(t, /uptime is\s+(.+)$/m); f.serial = first(t, /(?:ESN of (?:slot|master)[^:]*|DEVICE_SERIAL_NUMBER|Serial number)\s*:\s*(\S+)/i);
    f.hostname = first(t, /^\s*sysname\s+(\S+)/m) || first(t, /^<([^>]+)>/m);
    if (f.version) src("display version");
  } else if (v === "junos") {
    f.os = "Junos OS"; f.version = first(t, /^Junos:\s*(\S+)/m) || first(t, /JUNOS (?:Software Release|Base OS boot) \[([^\]]+)\]/i) || first(t, /^\s*set version\s+(\S+)/m) || first(t, /^version\s+(\S+);/m);
    f.model = first(t, /^Model:\s*(\S+)/m); f.hostname = first(t, /^Hostname:\s*(\S+)/m) || first(t, /set system host-name\s+(\S+)/);
    if (f.version) src("show version");
    const hw = junosHardware(t); if (hw.length) { src("show chassis hardware"); f.modules = hw; const ch = hw.find(m => m.name === "Chassis"); if (ch) { f.serial = ch.serial; if (!f.model) f.model = ch.descr; } }
  } else if (v === "fortios") {
    f.os = "FortiOS"; f.version = first(t, /^Version:\s*\S+\s+(v[\d.]+[^\n]*)$/m) || first(t, /FortiOS[^\n]*?(v\d+\.\d+\.\d+[^\s]*)/i) || first(t, /#config-version=\S+?-(\d+\.\d+\.\d+)/);
    f.model = first(t, /^Version:\s*(\S+)/m) || first(t, /#config-version=([A-Z0-9]+)-/); f.serial = first(t, /^Serial-Number:\s*(\S+)/m);
    f.hostname = first(t, /^Hostname:\s*(\S+)/m) || first(t, /set hostname\s+"?([^"\s]+)/); f.uptime = first(t, /^(?:System time|Uptime):\s*(.+)$/m);
    if (f.serial || f.version) src("get system status");
  } else if (v === "mikrotik") {
    f.os = "RouterOS"; f.version = first(t, /^\s*version:\s*(\S+)/m) || first(t, /by RouterOS\s+(\S+)/); f.model = first(t, /^\s*(?:board-name|model):\s*(.+)$/m);
    f.serial = first(t, /^\s*serial-number:\s*(\S+)/m); f.uptime = first(t, /^\s*uptime:\s*(\S+)/m); f.hostname = first(t, /^\s*name:\s*(\S+)/m) || first(t, /set name=(\S+)/);
    if (f.version || f.model) src("/system resource print");
  }
  // A config saved as a backup also says the hostname and often the version.
  if (!f.hostname) f.hostname = first(t, /^hostname\s+"?([^"\s]+)/m) || first(t, /^\s*sysname\s+(\S+)/m) || first(t, /host-name\s+(\S+?);?$/m);
  if (/^(hostname|sysname|set system host-name|config system global|\/interface)/m.test(t) && !f.sources.length) src("config");
  return f;
}

// SNMP: sysDescr (1.3.6.1.2.1.1.1.0) and sysName (1.3.6.1.2.1.1.5.0), for when SNMP has been read.
export function factsFromSnmp(sysDescr: string, sysName = "", sysObjectId = ""): Facts {
  const f = parseFacts(sysDescr);
  if (!f.vendor && /^1\.3\.6\.1\.4\.1\.9\./.test(sysObjectId)) f.vendor = "ios";
  if (!f.version) f.version = first(sysDescr, /Version\s+([\w.()-]+)/i) || first(sysDescr, /\bv?(\d+\.\d+(?:\.\d+)*[\w()-]*)/);
  if (sysName) f.hostname = sysName;
  f.sources = ["snmp"];
  return f;
}

// Several reads merged: what a later read says wins, and nothing known is lost because a later read left it out.
export function mergeFacts(...all: (Partial<Facts> | null | undefined)[]): Facts {
  const f = emptyFacts();
  for (const x of all) { if (!x) continue;
    for (const k of ["vendor", "os", "version", "model", "serial", "hostname", "uptime", "image"] as const) if (x[k]) f[k] = String(x[k]);
    if (x.modules && x.modules.length) f.modules = x.modules.slice(0, 200);
    for (const s of x.sources || []) if (!f.sources.includes(s)) f.sources.push(s);
    if (x.at) f.at = x.at; }
  return f;
}

export const hasFacts = (f: Partial<Facts> | null | undefined) => !!f && !!(f.version || f.model || f.serial);

// The facts in a few lines, for the AI and for people.
export function factsText(f: Partial<Facts> | null | undefined): string {
  if (!hasFacts(f)) return "";
  const L = [f.os && `Software: ${f.os}${f.version ? ` ${f.version}` : ""}`, !f.os && f.version && `Software version: ${f.version}`, f.model && `Model: ${f.model}`, f.serial && `Serial: ${f.serial}`,
    f.hostname && `Hostname: ${f.hostname}`, f.uptime && `Uptime: ${f.uptime}`, f.image && `Image: ${f.image}`].filter(Boolean) as string[];
  if (f.modules && f.modules.length) L.push(`Modules: ${f.modules.slice(0, 24).map(m => `${m.name}${m.pid ? ` ${m.pid}` : ""}${m.serial ? ` (SN ${m.serial})` : ""}`).join("; ")}${f.modules.length > 24 ? `; and ${f.modules.length - 24} more` : ""}`);
  if (f.sources && f.sources.length) L.push(`Read from: ${f.sources.join(", ")}${f.at ? `, ${f.at.slice(0, 16).replace("T", " ")}` : ""}`);
  return L.join("\n");
}
