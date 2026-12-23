// NetConfig's network tools in the desktop app (owner, 5 Dec 2026: "X Server it is the Tftpd64 … please make it working",
// "IP Scann, i want, the curent one not working well" with a picture of LanScan, and the Network Toolbox "not practical").
// A web page can't ping, scan or run servers; the app does it here, from this computer, and passes the results to the
// page (preload.js › netconfigDesktop.net). Only Node's own modules and the computer's own ping / traceroute / arp commands
// are used: nothing to buy or download.
//
//   Ping, Traceroute       the computer's ping and tracert / traceroute, line by line
//   Port scan              TCP connect to each port (open / closed / no answer)
//   LAN scan               like LanScan: ping every address of a range, then the computer's ARP table (MAC address),
//                          the name from DNS, mDNS (Bonjour, .local) and NetBIOS (Windows / SMB name), optional ports
//   TFTP server            like Tftpd64's TFTP server: send and receive files (firmware, configs) from a folder
//   Syslog server          like Tftpd64's Syslog server: every message devices send, live
//   DHCP, DNS, SNTP        like Tftpd64's: addresses from a pool (off until started), your own names, the time
//   WiFi, speed test       the WiFi this computer hears (netsh / system_profiler / nmcli) and iperf3 to your own server
const { ipcMain, dialog, app, BrowserWindow, shell } = require("electron");
const { spawn, execFile } = require("child_process");
const dgram = require("dgram");
const net = require("net");
const dns = require("dns");
const os = require("os");
const fs = require("fs");
const path = require("path");
const diag = require("./diag");
const survey = require("./survey");

const WIN = process.platform === "win32", MAC = process.platform === "darwin";
const send = (wc, ch, ...a) => { if (wc && !wc.isDestroyed()) wc.send(ch, ...a); };
const ipNum = (ip) => String(ip).split(".").reduce((n, x) => n * 256 + (+x || 0), 0) >>> 0;
const numIp = (n) => [24, 16, 8, 0].map((s) => (n >>> s) & 255).join(".");
const isIp = (s) => /^(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)$/.test(String(s || ""));
const normMac = (m) => { const p = String(m || "").toLowerCase().split(/[:-]/); return p.length === 6 && p.every((x) => /^[0-9a-f]{1,2}$/.test(x)) ? p.map((x) => x.padStart(2, "0")).join(":") : ""; };
const jobs = new Map();   // job id -> { stop() }

// ---------- this computer's networks ----------
function interfaces() {
  const out = [];
  for (const [name, list] of Object.entries(os.networkInterfaces())) for (const a of list || []) {
    if (a.family !== "IPv4" && a.family !== 4) continue;
    if (a.internal) continue;
    const bits = a.cidr ? +a.cidr.split("/")[1] : 24, mask = bits ? (0xffffffff << (32 - bits)) >>> 0 : 0, base = (ipNum(a.address) & mask) >>> 0;
    const size = 2 ** (32 - bits), first = size > 2 ? base + 1 : base, last = size > 2 ? base + size - 2 : base + size - 1;
    out.push({ name, ip: a.address, mac: normMac(a.mac), cidr: `${numIp(base)}/${bits}`, from: numIp(first), to: numIp(last) });
  }
  return out;
}

// ---------- ping ----------
const pingArgs = (host, count, waitMs) => WIN ? ["-n", String(count), "-w", String(waitMs), host] : MAC ? ["-c", String(count), "-W", String(waitMs), host] : ["-c", String(count), "-W", String(Math.max(1, Math.round(waitMs / 1000))), host];
const pingTime = (line) => { const m = String(line).match(/[=<]\s*([\d.]+)\s*ms/i); return m ? +m[1] : null; };
const pingAlive = (line) => /ttl[=\s]/i.test(line) && /(bytes from|reply from|from \d|[=<]\s*[\d.]+\s*ms)/i.test(line);
function pingOnce(host, waitMs = 1000) {
  return new Promise((resolve) => {
    execFile("ping", pingArgs(host, 1, waitMs), { timeout: waitMs + 3000, windowsHide: true }, (err, stdout) => {
      const lines = String(stdout || "").split(/\r?\n/), hit = lines.find(pingAlive);
      resolve(hit ? { alive: true, ms: pingTime(hit) } : { alive: false });
    });
  });
}
function streamCmd(wc, id, cmd, args, onLine) {
  return new Promise((resolve) => {
    let p; try { p = spawn(cmd, args, { windowsHide: true }); } catch (e) { send(wc, "net:line", id, `${cmd} couldn't start: ${e.message}`); return resolve({ ok: false }); }
    jobs.set(id, { stop: () => { try { p.kill(); } catch (e) {} } });
    let buf = "";
    const take = (d) => { buf += d.toString(); const ls = buf.split(/\r?\n/); buf = ls.pop(); for (const l of ls) { if (onLine) onLine(l); send(wc, "net:line", id, l); } };
    p.stdout.on("data", take); p.stderr.on("data", take);
    p.on("error", (e) => send(wc, "net:line", id, e.code === "ENOENT" ? `This computer has no ${cmd} command.` : `${cmd}: ${e.message}`));
    p.on("close", (code) => { if (buf) send(wc, "net:line", id, buf); jobs.delete(id); send(wc, "net:end", id, { code }); resolve({ ok: true, code }); });
  });
}
async function ping(wc, id, o) {
  const host = String(o.host || "").trim(); if (!/^[\w.:-]+$/.test(host)) return { ok: false, message: "Type an address or a name, like 192.168.1.1." };
  streamCmd(wc, id, "ping", pingArgs(host, Math.min(Math.max(+o.count || 4, 1), 100), 1000));
  return { ok: true };
}
async function trace(wc, id, o) {
  const host = String(o.host || "").trim(); if (!/^[\w.:-]+$/.test(host)) return { ok: false, message: "Type an address or a name, like 1.1.1.1." };
  if (WIN) streamCmd(wc, id, "tracert", ["-d", "-w", "1000", "-h", "30", host]);
  else streamCmd(wc, id, MAC ? "/usr/sbin/traceroute" : "traceroute", ["-n", "-w", "1", "-q", "1", "-m", "30", host]);
  return { ok: true };
}

// ---------- TCP port scan ----------
const SERVICES = { 21: "FTP", 22: "SSH", 23: "Telnet", 25: "SMTP", 53: "DNS", 80: "HTTP", 110: "POP3", 135: "RPC", 139: "NetBIOS", 143: "IMAP", 161: "SNMP", 443: "HTTPS", 445: "SMB", 515: "LPD printer", 548: "AFP", 554: "RTSP camera", 631: "IPP printer", 830: "NETCONF", 993: "IMAPS", 1433: "SQL Server", 1883: "MQTT", 3306: "MySQL", 3389: "RDP", 5000: "UPnP / NAS", 5060: "SIP phone", 5432: "PostgreSQL", 5900: "VNC", 8000: "HTTP alt", 8080: "HTTP alt", 8291: "MikroTik Winbox", 8443: "HTTPS alt", 9100: "Printer (RAW)" };
const COMMON = [21, 22, 23, 25, 53, 80, 110, 135, 139, 143, 443, 445, 515, 548, 554, 631, 830, 993, 1433, 3306, 3389, 5000, 5060, 5432, 5900, 8000, 8080, 8291, 8443, 9100];
function parsePorts(s) {
  const out = new Set(); for (const part of String(s || "").split(/[\s,]+/).filter(Boolean)) {
    const m = part.match(/^(\d+)(?:-(\d+))?$/); if (!m) continue; const a = +m[1], b = m[2] ? +m[2] : a;
    for (let p = Math.max(1, Math.min(a, b)); p <= Math.min(65535, Math.max(a, b)) && out.size < 10000; p++) out.add(p);
  }
  return [...out];
}
function tcpProbe(host, port, ms = 1200) {
  return new Promise((resolve) => {
    const s = new net.Socket(); let done = false;
    const end = (state) => { if (done) return; done = true; s.destroy(); resolve(state); };
    s.setTimeout(ms); s.once("connect", () => end("open")); s.once("timeout", () => end("filtered")); s.once("error", (e) => end(e.code === "ECONNREFUSED" ? "closed" : "filtered"));
    s.connect(port, host);
  });
}
async function pool(items, n, fn, stopped) { let i = 0; await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => { while (i < items.length && !stopped()) { const x = items[i++]; await fn(x); } })); }
async function ports(wc, id, o) {
  const host = String(o.host || "").trim(); if (!/^[\w.:-]+$/.test(host)) return { ok: false, message: "Type an address or a name." };
  const list = o.ports ? parsePorts(o.ports) : COMMON; if (!list.length) return { ok: false, message: "Type ports like 22,80,443 or 1-1024." };
  let stop = false; jobs.set(id, { stop: () => { stop = true; } });
  (async () => {
    let addr = host; if (!isIp(host)) { try { addr = (await dns.promises.lookup(host, 4)).address; } catch (e) { send(wc, "net:line", id, `${host} couldn't be found.`); send(wc, "net:end", id, {}); jobs.delete(id); return; } }
    send(wc, "net:line", id, `Scanning ${list.length} TCP port${list.length === 1 ? "" : "s"} on ${host}${addr !== host ? ` (${addr})` : ""}…`);
    let done = 0, open = 0;
    await pool(list, 100, async (p) => { const st = await tcpProbe(addr, p); done++; if (st === "open") { open++; send(wc, "net:port", id, { port: p, state: st, service: SERVICES[p] || "" }); } send(wc, "net:progress", id, { done, total: list.length }); }, () => stop);
    send(wc, "net:line", id, stop ? "Stopped." : `Done: ${open} open of ${list.length} scanned.`);
    jobs.delete(id); send(wc, "net:end", id, { open });
  })();
  return { ok: true };
}

// ---------- names: DNS, mDNS (Bonjour) and NetBIOS ----------
const withTimeout = (p, ms, v = "") => Promise.race([p, new Promise((r) => setTimeout(() => r(v), ms))]);
const rdns = (ip) => withTimeout(dns.promises.reverse(ip).then((n) => n[0] || "", () => ""), 2000);
function dnsName(buf, off) {   // reads a (possibly compressed) DNS name
  const parts = []; let jumped = false, end = off, guard = 0;
  while (guard++ < 64) {
    const len = buf[off]; if (len === undefined) break;
    if ((len & 0xc0) === 0xc0) { if (!jumped) end = off + 2; off = ((len & 0x3f) << 8) | buf[off + 1]; jumped = true; continue; }
    if (len === 0) { if (!jumped) end = off + 1; break; }
    parts.push(buf.slice(off + 1, off + 1 + len).toString("utf8")); off += len + 1;
  }
  return { name: parts.join("."), end };
}
function mdnsName(ip, ms = 1500) {   // PTR query for the address, answered by the device itself (Macs, phones, printers)
  return new Promise((resolve) => {
    const q = ip.split(".").reverse().join(".") + ".in-addr.arpa", labels = q.split(".");
    const head = Buffer.from([0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0]), name = Buffer.concat([...labels.map((l) => Buffer.concat([Buffer.from([l.length]), Buffer.from(l)])), Buffer.from([0])]);
    const pkt = Buffer.concat([head, name, Buffer.from([0, 12, 0x80, 1])]);   // PTR, class IN with "unicast answer"
    const s = dgram.createSocket({ type: "udp4", reuseAddr: true }); let done = false;
    const end = (v) => { if (done) return; done = true; try { s.close(); } catch (e) {} resolve(v); };
    s.on("error", () => end(""));
    s.on("message", (m) => { try { const an = m.readUInt16BE(6); if (!an) return; let off = 12; for (let i = m.readUInt16BE(4); i > 0; i--) off = dnsName(m, off).end + 4;
      for (let i = 0; i < an; i++) { const n = dnsName(m, off); off = n.end; const type = m.readUInt16BE(off), rdl = m.readUInt16BE(off + 8); off += 10; if (type === 12) return end(dnsName(m, off).name.replace(/\.$/, "")); off += rdl; } } catch (e) {} });
    s.bind(0, () => { s.send(pkt, 5353, ip, () => {}); s.send(pkt, 5353, "224.0.0.251", () => {}); });
    setTimeout(() => end(""), ms);
  });
}
function netbiosName(ip, ms = 1500) {   // NBSTAT query: the Windows / SMB computer name and workgroup
  return new Promise((resolve) => {
    const name = Buffer.from(" CKAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA\0", "latin1"); name[0] = 32;
    const pkt = Buffer.concat([Buffer.from([0x13, 0x37, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0]), name, Buffer.from([0, 0x21, 0, 1])]);
    const s = dgram.createSocket("udp4"); let done = false;
    const end = (v) => { if (done) return; done = true; try { s.close(); } catch (e) {} resolve(v); };
    s.on("error", () => end(null));
    s.on("message", (m) => { try { let off = 12 + 34 + 10; const n = m[off]; off++; let host = "", group = "";
      for (let i = 0; i < n; i++) { const nm = m.slice(off, off + 15).toString("latin1").trim(), suf = m[off + 15], flags = m.readUInt16BE(off + 16); off += 18;
        if (suf === 0 && !(flags & 0x8000) && !host) host = nm; else if (suf === 0 && (flags & 0x8000) && !group) group = nm; }
      end(host ? { name: host, group } : null); } catch (e) { end(null); } });
    s.bind(0, () => s.send(pkt, 137, ip, () => {}));
    setTimeout(() => end(null), ms);
  });
}

// ---------- ARP table (the MAC address of each device this computer has talked to) ----------
// Windows "  192.168.0.1   aa-bb-cc-dd-ee-ff   dynamic", Mac "? (192.168.0.1) at a:b:c:d:e:f on en0", Linux the same or ip neigh.
function parseArp(text) {
  const map = new Map();
  for (const line of String(text || "").split(/\r?\n/)) {
    const ip = (line.match(/\(?((?:\d{1,3}\.){3}\d{1,3})\)?/) || [])[1];
    const mac = normMac((line.match(/(?:[0-9a-f]{1,2}[:-]){5}[0-9a-f]{1,2}/i) || [])[0]);
    if (ip && mac && mac !== "ff:ff:ff:ff:ff:ff" && !/^01:00:5e/.test(mac)) map.set(ip, mac);
  }
  return map;
}
function arpTable() {
  return new Promise((resolve) => {
    const read = (cmd, args) => new Promise((r) => execFile(cmd, args, { timeout: 8000, windowsHide: true, maxBuffer: 4e6 }, (e, out) => r(String(out || ""))));
    (async () => {
      let text = await read(WIN ? "arp" : MAC ? "/usr/sbin/arp" : "arp", ["-a"]);
      if (!WIN && !MAC && !text.trim()) text = await read("ip", ["neigh"]);
      resolve(parseArp(text));
    })();
  });
}

// ---------- UPnP (SSDP) and WS-Discovery: what devices say they are (roadmap Must 12, 21 Dec 2026) ----------
// One multicast question each at the start of a scan; every device that answers is matched to its address. UPnP
// devices (TVs, NAS, routers, media boxes) point to an XML description with a friendly name, maker and model;
// WS-Discovery devices (Windows PCs, network printers, ONVIF cameras) answer with their types.
const xmlTag = (x, t) => { const m = String(x || "").match(new RegExp(`<(?:\\w+:)?${t}>([^<]{1,120})</(?:\\w+:)?${t}>`, "i")); return m ? m[1].trim() : ""; };
function ssdpDiscover(ms = 2500) {
  return new Promise((resolve) => {
    const found = new Map(), s = dgram.createSocket({ type: "udp4", reuseAddr: true }); let done = false;
    const end = () => { if (done) return; done = true; try { s.close(); } catch (e) {} resolve(found); };
    const msg = Buffer.from("M-SEARCH * HTTP/1.1\r\nHOST: 239.255.255.250:1900\r\nMAN: \"ssdp:discover\"\r\nMX: 2\r\nST: ssdp:all\r\n\r\n");
    s.on("error", end);
    s.on("message", (m, r) => { const t = m.toString("latin1"), loc = (t.match(/^location:\s*(\S+)/im) || [])[1], srv = (t.match(/^server:\s*(.+)$/im) || [])[1];
      const o = found.get(r.address) || { location: "", server: "" }; if (loc && !o.location && /^http:\/\//i.test(loc)) o.location = loc; if (srv && !o.server) o.server = srv.trim(); found.set(r.address, o); });
    s.bind(0, () => { try { s.send(msg, 1900, "239.255.255.250"); setTimeout(() => { try { s.send(msg, 1900, "239.255.255.250"); } catch (e) {} }, 400); } catch (e) { end(); } });
    setTimeout(end, ms);
  });
}
async function upnpDescribe(location, ms = 2000) {
  try { const u = new URL(location); if (!/^http:$/.test(u.protocol)) return null;
    const r = await fetch(location, { signal: AbortSignal.timeout(ms) }); if (!r.ok) return null; const x = (await r.text()).slice(0, 65536);
    return { name: xmlTag(x, "friendlyName"), maker: xmlTag(x, "manufacturer"), model: xmlTag(x, "modelName"), type: (xmlTag(x, "deviceType").match(/device:([^:]+)/) || [])[1] || "" }; }
  catch (e) { return null; }
}
function wsdDiscover(ms = 2500) {
  return new Promise((resolve) => {
    const found = new Map(), s = dgram.createSocket({ type: "udp4", reuseAddr: true }); let done = false;
    const end = () => { if (done) return; done = true; try { s.close(); } catch (e) {} resolve(found); };
    const id = `urn:uuid:${require("crypto").randomUUID()}`;
    const probe = Buffer.from(`<?xml version="1.0" encoding="utf-8"?><s:Envelope xmlns:s="http://www.w3.org/2003/05/soap-envelope" xmlns:a="http://schemas.xmlsoap.org/ws/2004/08/addressing" xmlns:d="http://schemas.xmlsoap.org/ws/2005/04/discovery"><s:Header><a:Action>http://schemas.xmlsoap.org/ws/2005/04/discovery/Probe</a:Action><a:MessageID>${id}</a:MessageID><a:To>urn:schemas-xmlsoap-org:ws:2005:04:discovery</a:To></s:Header><s:Body><d:Probe/></s:Body></s:Envelope>`);
    s.on("error", end);
    s.on("message", (m, r) => { const t = m.toString("utf8"), types = xmlTag(t, "Types");
      const kind = /NetworkVideoTransmitter|onvif/i.test(t) ? "Camera (ONVIF)" : /Print/i.test(types) ? "Printer" : /Scan/i.test(types) ? "Scanner" : /Computer|pub:Computer/i.test(types) ? "Computer" : types ? "WS-Discovery device" : "";
      if (kind) found.set(r.address, kind); });
    s.bind(0, () => { try { s.send(probe, 3702, "239.255.255.250"); } catch (e) { end(); } });
    setTimeout(end, ms);
  });
}
// Fills each found address with what UPnP and WS-Discovery said (done once per scan, in parallel with the pings).
async function discoverAll(stopped = () => false) {
  const [ssdp, wsd] = await Promise.all([ssdpDiscover().catch(() => new Map()), wsdDiscover().catch(() => new Map())]), out = new Map();
  const locs = [...ssdp].filter(([, o]) => o.location);
  await pool(locs, 8, async ([ip, o]) => { const d = await upnpDescribe(o.location); if (d) out.set(ip, { ...(out.get(ip) || {}), upnp: d.name, upnpMaker: d.maker, upnpModel: d.model, upnpType: d.type }); }, stopped);
  for (const [ip, o] of ssdp) if (!out.has(ip) && o.server) out.set(ip, { upnpServer: o.server.slice(0, 80) });
  for (const [ip, k] of wsd) out.set(ip, { ...(out.get(ip) || {}), wsd: k });
  return out;
}

// ---------- LAN scan (like LanScan) ----------
// scanRange is the scan itself, with no window: the page's Start scan (scan, below) and the scheduler's rescans
// (ipwatch.js) both use it. on.host(row) is called as each device is found and again once its names are read.
function rangeOf(o) {
  let a = String(o.from || "").trim(), b = String(o.to || "").trim();
  const cidr = String(o.cidr || "").trim().match(/^((?:\d{1,3}\.){3}\d{1,3})\/(\d{1,2})$/);
  if (cidr) { const bits = +cidr[2], mask = bits ? (0xffffffff << (32 - bits)) >>> 0 : 0, base = (ipNum(cidr[1]) & mask) >>> 0, size = 2 ** (32 - bits); a = numIp(size > 2 ? base + 1 : base); b = numIp(size > 2 ? base + size - 2 : base + size - 1); }
  if (!isIp(a) || !isIp(b)) return { message: "Type the range as two addresses (192.168.0.1 to 192.168.0.254) or as 192.168.0.0/24." };
  let lo = ipNum(a), hi = ipNum(b); if (lo > hi) [lo, hi] = [hi, lo];
  if (hi - lo > 4095) return { message: "That range has more than 4,096 addresses. Scan a /20 or smaller at a time." };
  return { lo, hi };
}
async function scanRange(o, on = {}, stopped = () => false) {
  const rg = rangeOf(o); if (rg.message) return { ok: false, message: rg.message };
  const { lo, hi } = rg, portList = o.ports ? (o.ports === true ? COMMON : parsePorts(o.ports)) : [];
  const emit = (k, x) => { try { if (on[k]) on[k](x); } catch (e) {} };
  const all = []; for (let n = lo; n <= hi; n++) all.push(numIp(n));
  const mine = new Map(interfaces().map((i) => [i.ip, i])), alive = new Map();
  const disc = o.identify === false ? Promise.resolve(new Map()) : discoverAll(stopped).catch(() => new Map());
  let done = 0;
  emit("progress", { done: 0, total: all.length, phase: "ping" });
  await pool(all, 64, async (ip) => {
    if (mine.has(ip)) alive.set(ip, { ms: 0 }); else { const r = await pingOnce(ip, 800); if (r.alive) alive.set(ip, { ms: r.ms }); }
    done++; if (alive.has(ip)) emit("host", { ip, ping: true, ms: alive.get(ip).ms, self: mine.has(ip) });
    if (done % 8 === 0 || done === all.length) emit("progress", { done, total: all.length, phase: "ping" });
  }, stopped);
  if (stopped()) return { ok: true, stopped: true, rows: [] };
  // Devices that don't answer ping still show in the ARP table once they were asked for.
  const arp = await arpTable(), ids = await disc;
  for (const [ip] of arp) { const n = ipNum(ip); if (n < lo || n > hi) continue; if (!alive.has(ip)) { alive.set(ip, { ms: null }); emit("host", { ip, ping: false }); } }
  for (const [ip] of ids) { const n = ipNum(ip); if (n < lo || n > hi || alive.has(ip)) continue; alive.set(ip, { ms: null }); emit("host", { ip, ping: false }); }
  const found = [...alive.keys()].sort((x, y) => ipNum(x) - ipNum(y)), rows = [];
  let named = 0;
  emit("progress", { done: 0, total: found.length, phase: "names" });
  await pool(found, 16, async (ip) => {
    const self = mine.get(ip);
    const [dn, md, nb] = await Promise.all([rdns(ip), mdnsName(ip), netbiosName(ip)]);
    const row = { ip, mac: self ? self.mac : arp.get(ip) || "", dns: dn, mdns: md, netbios: nb ? nb.name : "", group: nb ? nb.group : "", self: !!self, ms: alive.get(ip).ms, ping: alive.get(ip).ms != null, ...(ids.get(ip) || {}) };
    if (portList.length) { const open = []; await pool(portList, 50, async (p) => { if ((await tcpProbe(ip, p, 800)) === "open") open.push(p); }, stopped); row.ports = open.sort((x, y) => x - y).map((p) => ({ port: p, service: SERVICES[p] || "" })); }
    rows.push(row); emit("host", row); named++;
    emit("progress", { done: named, total: found.length, phase: "names" });
  }, stopped);
  return { ok: true, stopped: stopped(), rows: rows.sort((x, y) => ipNum(x.ip) - ipNum(y.ip)) };
}
async function scan(wc, id, o) {
  const rg = rangeOf(o); if (rg.message) return { ok: false, message: rg.message };
  let stop = false; jobs.set(id, { stop: () => { stop = true; } });
  (async () => {
    const r = await scanRange(o, { host: (h) => send(wc, "net:host", id, h), progress: (p) => send(wc, "net:progress", id, p) }, () => stop);
    jobs.delete(id); send(wc, "net:end", id, { found: (r.rows || []).length, stopped: stop });
  })();
  return { ok: true };
}

// ---------- TFTP server (RFC 1350, with blksize / tsize / timeout options, RFC 2347-2349) ----------
const tftp = { sock: null, port: 69, root: "", recv: "", exists: "rename", address: "", idleMin: 0, idleTimer: null, active: 0, allowWrite: true, allow: [], wc: null, peers: new Map() };
// Stop by itself after so many idle minutes (no transfer running), so a server left on doesn't stay open on the network.
const tftpIdle = () => { clearTimeout(tftp.idleTimer); tftp.idleTimer = null; if (!tftp.sock || !tftp.idleMin || tftp.active > 0) return;
  tftp.idleTimer = setTimeout(() => { if (tftp.active > 0) return tftpIdle(); tlog({ kind: "server", message: `No transfers for ${tftp.idleMin} minutes: the TFTP server stops by itself` }); tftpStop(); send(tftp.wc, "net:tftp", { at: Date.now(), kind: "stopped" }); }, tftp.idleMin * 60000); };
// A received file whose name is already in the folder: overwrite it, keep both (name-1.cfg, name-2.cfg…), or refuse.
function freeName(full) { if (!fs.existsSync(full)) return full; const ext = path.extname(full), base = full.slice(0, full.length - ext.length);
  for (let i = 1; i < 1000; i++) { const f = `${base}-${i}${ext}`; if (!fs.existsSync(f)) return f; } return null; }
// The allow-list: addresses (10.0.0.5), ranges (10.0.0.0/24) or "a-b" (10.0.0.10-10.0.0.50). Empty: every device may transfer.
function parseAllow(text) { const out = [], bad = [];
  for (const raw of String(text || "").split(/[\s,;]+/).filter(Boolean)) {
    let m;
    if (isIp(raw)) out.push([ipNum(raw), ipNum(raw)]);
    else if ((m = raw.match(/^([\d.]+)\/(\d{1,2})$/)) && isIp(m[1]) && +m[2] <= 32) { const size = 2 ** (32 - +m[2]), lo = Math.floor(ipNum(m[1]) / size) * size; out.push([lo, lo + size - 1]); }
    else if ((m = raw.match(/^([\d.]+)-([\d.]+)$/)) && isIp(m[1]) && isIp(m[2])) out.push([Math.min(ipNum(m[1]), ipNum(m[2])), Math.max(ipNum(m[1]), ipNum(m[2]))]);
    else bad.push(raw); }
  return { ranges: out, bad }; }
const allowed = (ip) => { if (!tftp.allow.length) return true; const a = String(ip).replace(/^::ffff:/, ""); if (!isIp(a)) return false; const n = ipNum(a); return tftp.allow.some(([lo, hi]) => n >= lo && n <= hi); };
const tlog = (ev) => send(tftp.wc, "net:tftp", { at: Date.now(), ...ev });
// The error packet; a transfer's own socket is closed once the packet is sent (closing straight away can drop it).
function tftpError(sock, rinfo, code, msg) { const m = Buffer.from(msg); const b = Buffer.alloc(5 + m.length); b.writeUInt16BE(5, 0); b.writeUInt16BE(code, 2); m.copy(b, 4); b[4 + m.length] = 0;
  sock.send(b, rinfo.port, rinfo.address, () => { if (sock !== tftp.sock) try { sock.close(); } catch (e) {} }); }
function tftpRequest(msg, rinfo) {
  const op = msg.readUInt16BE(0), parts = msg.slice(2).toString("latin1").split("\0");
  const file = parts[0] || "", mode = String(parts[1] || "octet").toLowerCase(), opts = {};
  for (let i = 2; i + 1 < parts.length; i += 2) if (parts[i]) opts[parts[i].toLowerCase()] = parts[i + 1];
  const who = `${rinfo.address}:${rinfo.port}`;
  if (!allowed(rinfo.address)) { if (tftp.sock) tftpError(tftp.sock, rinfo, 2, "Access violation"); tlog({ kind: "error", who, file, message: "refused: this address is not on the allow-list" }); return; }
  // A fresh socket on its own port for this transfer (the TFTP way), so many devices can transfer at once.
  const s = dgram.createSocket("udp4");
  s.on("error", (e) => { tlog({ kind: "error", who, file, message: e.message }); try { s.close(); } catch (x) {} });
  tftp.active++; clearTimeout(tftp.idleTimer); s.on("close", () => { tftp.active = Math.max(0, tftp.active - 1); tftpIdle(); });
  s.bind(0, () => {
    const base = op === 2 && tftp.recv ? tftp.recv : tftp.root;
    const rel = file.replace(/\\/g, "/").replace(/^\/+/, ""); let full = path.resolve(base, rel);
    if (!base || !(full === base || full.startsWith(base + path.sep)) || !rel) { tftpError(s, rinfo, 2, "Access violation"); tlog({ kind: "error", who, file, message: "refused: the file is outside the TFTP folder" }); return; }
    if (mode !== "octet" && mode !== "netascii") { tftpError(s, rinfo, 0, "Only octet and netascii"); return; }
    const blk = Math.min(Math.max(+opts.blksize || 512, 8), 65464), tmo = Math.min(Math.max(+opts.timeout || 3, 1), 255) * 1000;
    // windowsize (RFC 7440, market report item 55): several blocks per ACK, so big images go many times faster on a
    // link with some delay. Up to 64; a device that doesn't ask gets one block per ACK, as before.
    const win = Math.min(Math.max(+opts.windowsize || 1, 1), 64);
    const oack = {}; if (opts.blksize) oack.blksize = String(blk); if (opts.timeout) oack.timeout = String(tmo / 1000); if (opts.windowsize) oack.windowsize = String(win);
    const sendOack = (extra) => { const o = { ...oack, ...extra }; const keys = Object.keys(o); if (!keys.length) return false; const body = Buffer.from(keys.map((k) => `${k}\0${o[k]}\0`).join(""), "latin1"); const b = Buffer.alloc(2 + body.length); b.writeUInt16BE(6, 0); body.copy(b, 2); s.send(b, rinfo.port, rinfo.address); return b; };
    if (op === 1) {   // read: send the file to the device
      let data; try { data = fs.readFileSync(full); } catch (e) { tftpError(s, rinfo, 1, "File not found"); tlog({ kind: "error", who, file, message: "file not found" }); return; }
      if (mode === "netascii") data = Buffer.from(data.toString("latin1").replace(/\r?\n/g, "\r\n"), "latin1");
      tlog({ kind: "start", dir: "send", who, file: rel, size: data.length });
      const total = Math.floor(data.length / blk) + 1; let acked = 0, sent = 0, last = null, tries = 0, timer = null, lastPct = -1, oackOut = false;
      const pkt = (n) => { const chunk = data.slice((n - 1) * blk, n * blk), b = Buffer.alloc(4 + chunk.length); b.writeUInt16BE(3, 0); b.writeUInt16BE(n & 0xffff, 2); chunk.copy(b, 4); return b; };
      // Sends the window after the last acknowledged block; a timeout sends the whole window again.
      const sendWindow = () => { sent = Math.min(acked + win, total); for (let n = acked + 1; n <= sent; n++) s.send(pkt(n), rinfo.port, rinfo.address); arm(); };
      const arm = () => { clearTimeout(timer); timer = setTimeout(() => { if (++tries > 5) { tlog({ kind: "error", who, file: rel, message: "the device stopped answering" }); return s.close(); } if (oackOut) s.send(last, rinfo.port, rinfo.address); else sendWindow(); arm(); }, tmo); };
      s.on("message", (m, r) => { if (r.port !== rinfo.port || r.address !== rinfo.address) return; const o = m.readUInt16BE(0);
        if (o === 4) { const a = m.readUInt16BE(2);
          if (oackOut) { if (a !== 0) return; oackOut = false; tries = 0; return sendWindow(); }
          let n = 0; for (let k = acked + 1; k <= sent; k++) if ((k & 0xffff) === a) n = k;   // the block counter can wrap past 65535
          if (!n) return; acked = n; tries = 0;
          const pct = Math.floor((acked / total) * 100); if (pct !== lastPct && pct % 5 === 0) { lastPct = pct; tlog({ kind: "progress", dir: "send", who, file: rel, done: Math.min(acked * blk, data.length), size: data.length }); }
          if (acked >= total) { clearTimeout(timer); tlog({ kind: "done", dir: "send", who, file: rel, size: data.length, ...(win > 1 ? { window: win } : {}) }); return s.close(); }
          sendWindow(); }
        else if (o === 5) { clearTimeout(timer); tlog({ kind: "error", who, file: rel, message: `the device cancelled: ${m.slice(4).toString("latin1").replace(/\0.*$/, "")}` }); s.close(); } });
      const o = sendOack("tsize" in opts ? { tsize: String(data.length) } : {}); if (o) { last = o; oackOut = true; arm(); } else sendWindow();
    } else if (op === 2) {   // write: receive a file from the device (a config backup, for example)
      if (!tftp.allowWrite) { tftpError(s, rinfo, 2, "Uploads are switched off"); tlog({ kind: "error", who, file: rel, message: "refused: receiving files is switched off" }); return; }
      if (fs.existsSync(full)) {
        if (tftp.exists === "refuse") { tftpError(s, rinfo, 6, "File already exists"); tlog({ kind: "error", who, file: rel, message: "refused: a file with that name is already in the folder" }); return; }
        if (tftp.exists === "rename") { const f = freeName(full); if (!f) { tftpError(s, rinfo, 6, "File already exists"); return; } full = f; }
      }
      const saveAs = path.relative(base, full).replace(/\\/g, "/");
      const parts2 = []; let got = 0, block = 0, timer = null, lastLog = 0;
      tlog({ kind: "start", dir: "receive", who, file: rel, size: +opts.tsize || null });
      const ack = (n) => { const b = Buffer.alloc(4); b.writeUInt16BE(4, 0); b.writeUInt16BE(n & 0xffff, 2); s.send(b, rinfo.port, rinfo.address); };
      const arm = () => { clearTimeout(timer); timer = setTimeout(() => { tlog({ kind: "error", who, file: rel, message: "the device stopped sending" }); s.close(); }, tmo * 6); };
      s.on("message", (m, r) => { if (r.port !== rinfo.port || r.address !== rinfo.address) return; const o = m.readUInt16BE(0);
        if (o === 5) { clearTimeout(timer); tlog({ kind: "error", who, file: rel, message: "the device cancelled" }); return s.close(); }
        if (o !== 3) return; const n = m.readUInt16BE(2);
        if (n === ((block + 1) & 0xffff)) { block++; const d = m.slice(4); parts2.push(d); got += d.length; if (block % win === 0 || d.length < blk) ack(n); arm();
          if (Date.now() - lastLog > 400) { lastLog = Date.now(); tlog({ kind: "progress", dir: "receive", who, file: rel, done: got, size: +opts.tsize || null }); }
          if (d.length < blk) { clearTimeout(timer); try { fs.mkdirSync(path.dirname(full), { recursive: true }); let out = Buffer.concat(parts2); if (mode === "netascii") out = Buffer.from(out.toString("latin1").replace(/\r\n/g, os.EOL), "latin1"); fs.writeFileSync(full, out); tlog({ kind: "done", dir: "receive", who, file: rel, size: out.length, ...(saveAs !== rel ? { savedAs: saveAs } : {}) }); }
            catch (e) { tlog({ kind: "error", who, file: rel, message: `couldn't save: ${e.message}` }); } setTimeout(() => s.close(), tmo); } }
        else ack(block); });   // a repeat or a gap: say where we are, so the device sends again from there
      if (!sendOack("tsize" in opts ? { tsize: opts.tsize } : {})) ack(0); arm();
    } else tftpError(s, rinfo, 4, "Illegal TFTP operation");
  });
}
function tftpStart(wc, o) {
  return new Promise((resolve) => {
    tftpStop(); tftp.wc = wc;
    const root = path.resolve(String(o.root || "")); if (!o.root || !fs.existsSync(root) || !fs.statSync(root).isDirectory()) return resolve({ ok: false, message: "Choose the TFTP folder first (the files to send, and where received files are kept)." });
    const al = parseAllow(o.allow); if (al.bad.length) return resolve({ ok: false, message: `The allow-list has entries that aren't addresses or ranges: ${al.bad.join(", ")}` });
    let recv = root; if (o.recv) { recv = path.resolve(String(o.recv)); if (!fs.existsSync(recv) || !fs.statSync(recv).isDirectory()) return resolve({ ok: false, message: "The folder for received files is not there." }); }
    if (o.address && !isIp(o.address)) return resolve({ ok: false, message: "Choose one of this computer's addresses." });
    tftp.root = root; tftp.recv = recv; tftp.exists = ["overwrite", "rename", "refuse"].includes(o.exists) ? o.exists : "rename"; tftp.address = o.address || "";
    tftp.idleMin = Math.max(0, Math.min(1440, +o.idleMin || 0)); tftp.active = 0;
    tftp.allowWrite = o.allowWrite !== false; tftp.port = +o.port || 69; tftp.allow = al.ranges;
    const s = dgram.createSocket({ type: "udp4", reuseAddr: false });
    s.on("message", (m, r) => { try { const op = m.readUInt16BE(0); if (op === 1 || op === 2) tftpRequest(m, r); } catch (e) {} });
    s.once("error", (e) => { tftp.sock = null; resolve({ ok: false, message: e.code === "EADDRINUSE" ? `Port ${tftp.port} is already used by another program (another TFTP server?). Close it, or choose another port.` : e.code === "EACCES" ? `This computer didn't allow port ${tftp.port}. Run the app as administrator, or choose a port above 1024.` : e.message }); });
    s.bind(tftp.port, o.address && isIp(o.address) ? o.address : undefined, () => { tftp.sock = s; s.on("error", (e) => tlog({ kind: "error", message: e.message })); tlog({ kind: "server", message: `TFTP server started on ${tftp.address || "every network"}, port ${tftp.port}, folder ${root}${recv !== root ? `, received files to ${recv}` : ""}${tftp.allow.length ? `, only for ${String(o.allow).trim()}` : ""}${tftp.idleMin ? `, stops after ${tftp.idleMin} idle minutes` : ""}` }); tftpIdle();
      resolve({ ok: true, port: tftp.port, root, recv, addresses: tftp.address ? [tftp.address] : interfaces().map((i) => i.ip) }); });
  });
}
function tftpStop() { clearTimeout(tftp.idleTimer); tftp.idleTimer = null; if (tftp.sock) { try { tftp.sock.close(); } catch (e) {} tftp.sock = null; tlog({ kind: "server", message: "TFTP server stopped" }); } return { ok: true }; }
function tftpFiles() { if (!tftp.root) return []; try { return fs.readdirSync(tftp.root, { withFileTypes: true }).filter((d) => d.isFile()).map((d) => { const st = fs.statSync(path.join(tftp.root, d.name)); return { name: d.name, size: st.size, at: st.mtimeMs }; }).sort((a, b) => b.at - a.at); } catch (e) { return []; } }

// ---------- Syslog server ----------
const syslog = { sock: null, wc: null, port: 514 };
const SEV = ["emerg", "alert", "crit", "err", "warning", "notice", "info", "debug"];
function syslogStart(wc, o) {
  return new Promise((resolve) => {
    syslogStop(); syslog.wc = wc; syslog.port = +o.port || 514;
    const s = dgram.createSocket("udp4");
    // Rules, one file per device and forwarding (diag.js) see every message; a rule can also drop it.
    s.on("message", (m, r) => { const ev = diag.syslogIn(m.toString("utf8"), r.address, "udp"); if (ev) send(syslog.wc, "net:syslog", ev); });
    s.once("error", (e) => { syslog.sock = null; resolve({ ok: false, message: e.code === "EADDRINUSE" ? `Port ${syslog.port} is already used by another program. Close it, or choose another port.` : e.code === "EACCES" ? `This computer didn't allow port ${syslog.port}. Run the app as administrator, or choose a port above 1024.` : e.message }); });
    // TCP and TLS input next to UDP (RFC 6587 / RFC 5425), when asked for.
    s.bind(syslog.port, async () => { syslog.sock = s; const x = await diag.syslogExtrasStart(o, (ev) => send(syslog.wc, "net:syslog", ev));
      resolve({ ok: true, port: syslog.port, addresses: interfaces().map((i) => i.ip), tcp: x.tcp, tls: x.tls, certSha256: x.certSha256 || "", errors: x.errors }); });
  });
}
function syslogStop() { diag.syslogExtrasStop(); if (syslog.sock) { try { syslog.sock.close(); } catch (e) {} syslog.sock = null; } return { ok: true }; }

// ---------- SNTP server (like Tftpd64's): answers time requests with this computer's clock ----------
const sntp = { sock: null, wc: null, port: 123, served: 0 };
const NTP_EPOCH = 2208988800;
function ntpStamp(buf, off, ms) { const s = Math.floor(ms / 1000) + NTP_EPOCH, f = Math.floor(((ms % 1000) / 1000) * 0x100000000); buf.writeUInt32BE(s >>> 0, off); buf.writeUInt32BE(f >>> 0, off + 4); }
function sntpStart(wc, o) {
  return new Promise((resolve) => {
    sntpStop(); sntp.wc = wc; sntp.port = +o.port || 123; sntp.served = 0;
    const s = dgram.createSocket("udp4");
    s.on("message", (m, r) => { if (m.length < 48) return; const now = Date.now(), b = Buffer.alloc(48);
      const vn = (m[0] >> 3) & 7 || 4; b[0] = (0 << 6) | (vn << 3) | 4; b[1] = 3; b[2] = m[2] || 6; b[3] = 0xec;   // no leap warning, server mode, stratum 3
      b.write("LOCL", 12, "latin1"); ntpStamp(b, 16, now); m.copy(b, 24, 40, 48); ntpStamp(b, 32, now); ntpStamp(b, 40, Date.now());
      s.send(b, r.port, r.address); sntp.served++; send(sntp.wc, "net:svc", { svc: "sntp", at: now, from: r.address, text: "time sent" }); });
    s.once("error", (e) => { sntp.sock = null; resolve({ ok: false, message: portMsg(e, sntp.port) }); });
    s.bind(sntp.port, () => { sntp.sock = s; resolve({ ok: true, port: sntp.port, addresses: interfaces().map((i) => i.ip) }); });
  });
}
function sntpStop() { if (sntp.sock) { try { sntp.sock.close(); } catch (e) {} sntp.sock = null; } return { ok: true }; }
const portMsg = (e, port) => e.code === "EADDRINUSE" ? `Port ${port} is already used by another program (or the computer's own service). Close it, or choose another port.` : e.code === "EACCES" ? `This computer didn't allow port ${port}. Run the app as administrator, or choose a port above 1024.` : e.message;

// ---------- DNS server (like Tftpd64's): your own names first, everything else asked from this computer's DNS ----------
const dnsSrv = { sock: null, wc: null, port: 53, records: new Map(), upstream: "" };
function dnsQuestion(m) { const n = dnsName(m, 12); return { name: n.name.toLowerCase().replace(/\.$/, ""), type: m.readUInt16BE(n.end), cls: m.readUInt16BE(n.end + 2), end: n.end + 4 }; }
function dnsStart(wc, o) {
  return new Promise((resolve) => {
    dnsStop(); dnsSrv.wc = wc; dnsSrv.port = +o.port || 53; dnsSrv.records = new Map();
    for (const r of o.records || []) { const n = String(r.name || "").trim().toLowerCase().replace(/\.$/, ""); if (n && isIp(r.ip)) dnsSrv.records.set(n, r.ip); }
    const ups = (dns.getServers() || []).filter((x) => isIp(x) && !x.startsWith("127."));
    dnsSrv.upstream = isIp(o.upstream) ? o.upstream : ups[0] || "1.1.1.1";
    const s = dgram.createSocket("udp4");
    s.on("message", (m, r) => {
      let q; try { q = dnsQuestion(m); } catch (e) { return; }
      const mine = dnsSrv.records.get(q.name);
      if (mine && (q.type === 1 || q.type === 255)) {   // A record from the list
        const head = Buffer.from(m.slice(0, 12)); head[2] = 0x84 | (m[2] & 1); head[3] = 0x80; head.writeUInt16BE(1, 4); head.writeUInt16BE(1, 6); head.writeUInt16BE(0, 8); head.writeUInt16BE(0, 10);
        const ans = Buffer.alloc(16); ans.writeUInt16BE(0xc00c, 0); ans.writeUInt16BE(1, 2); ans.writeUInt16BE(1, 4); ans.writeUInt32BE(300, 6); ans.writeUInt16BE(4, 10); mine.split(".").forEach((x, i) => { ans[12 + i] = +x; });
        s.send(Buffer.concat([head, m.slice(12, q.end), ans]), r.port, r.address);
        send(dnsSrv.wc, "net:svc", { svc: "dns", at: Date.now(), from: r.address, text: `${q.name} → ${mine} (your list)` }); return;
      }
      // Anything else: ask the computer's DNS server and pass the answer back.
      const f = dgram.createSocket("udp4"); let done = false;
      const t = setTimeout(() => { if (!done) { done = true; try { f.close(); } catch (e) {} } }, 4000);
      f.on("message", (a) => { if (done) return; done = true; clearTimeout(t); s.send(a, r.port, r.address); try { f.close(); } catch (e) {}
        send(dnsSrv.wc, "net:svc", { svc: "dns", at: Date.now(), from: r.address, text: `${q.name} (type ${q.type}) → asked ${dnsSrv.upstream}` }); });
      f.on("error", () => { if (!done) { done = true; clearTimeout(t); try { f.close(); } catch (e) {} } });
      f.send(m, 53, dnsSrv.upstream);
    });
    s.once("error", (e) => { dnsSrv.sock = null; resolve({ ok: false, message: portMsg(e, dnsSrv.port) }); });
    s.bind(dnsSrv.port, () => { dnsSrv.sock = s; resolve({ ok: true, port: dnsSrv.port, upstream: dnsSrv.upstream, addresses: interfaces().map((i) => i.ip) }); });
  });
}
function dnsStop() { if (dnsSrv.sock) { try { dnsSrv.sock.close(); } catch (e) {} dnsSrv.sock = null; } return { ok: true }; }

// ---------- DHCP server (like Tftpd64's): hands out addresses from a pool. Off until started. ----------
const dhcp = { sock: null, wc: null, cfg: null, leases: new Map() };   // mac -> { ip, until, host }
const DHCP_MAGIC = 0x63825363;
function dhcpOptions(buf) { const o = {}; let i = 240; while (i < buf.length) { const c = buf[i]; if (c === 255) break; if (c === 0) { i++; continue; } const l = buf[i + 1]; o[c] = buf.slice(i + 2, i + 2 + l); i += 2 + l; } return o; }
function dhcpPick(mac, want) {
  const c = dhcp.cfg, lo = ipNum(c.start), hi = lo + c.count - 1, now = Date.now(), taken = new Set();
  for (const [m, l] of dhcp.leases) if (m !== mac && l.until > now) taken.add(l.ip);
  const res = c.reserved && c.reserved[mac]; if (res) return res;
  const cur = dhcp.leases.get(mac); if (cur && !taken.has(cur.ip)) return cur.ip;
  if (want && isIp(want) && ipNum(want) >= lo && ipNum(want) <= hi && !taken.has(want) && !c.exclude.has(want)) return want;
  for (let n = lo; n <= hi; n++) { const ip = numIp(n); if (!taken.has(ip) && !c.exclude.has(ip)) return ip; }
  return null;
}
// Provisioning (owner, 20 Dec 2026, market report item 17): extra options as hex (option 43 for access points and
// phones, 150, 66, ZTP URLs), a boot file by PXE client architecture (option 93) and reservations with their own boot
// file. An extra option can be only for devices whose vendor class (option 60) contains some text, like "Cisco AP".
const hexBytes = (h) => { const x = String(h || "").replace(/[^0-9a-f]/gi, ""); return x.length % 2 ? [] : (x.match(/../g) || []).map((v) => parseInt(v, 16)); };
function dhcpExtras(req) {
  const c = dhcp.cfg, op = req ? dhcpOptions(req) : {}, vc = op[60] ? op[60].toString("latin1") : "", arch = op[93] && op[93].length >= 2 ? op[93].readUInt16BE(0) : null;
  const mac = req ? [...req.slice(28, 34)].map((x) => x.toString(16).padStart(2, "0")).join(":") : "", res = c.reservations[mac];
  const extra = []; for (const x of c.extra) { if (x.vc && !vc.toLowerCase().includes(String(x.vc).toLowerCase())) continue; const bytes = hexBytes(x.hex); if (x.code > 0 && x.code < 255 && bytes.length && bytes.length < 256 && !extra.some((e) => e.code === x.code)) extra.push({ code: x.code, bytes }); }
  const boot = (res && res.bootfile) || (arch != null && c.archBoot[String(arch)]) || c.bootfile;
  return { extra, boot, vc, arch };
}
function dhcpReply(req, type, ip) {
  const c = dhcp.cfg, b = Buffer.alloc(1024), x = dhcpExtras(req); b[0] = 2; b[1] = 1; b[2] = 6; req.copy(b, 4, 4, 8); b.writeUInt16BE(req.readUInt16BE(10), 10);   // xid, flags
  ip && ip.split(".").forEach((x, i) => { b[16 + i] = +x; }); c.server.split(".").forEach((x, i) => { b[20 + i] = +x; }); req.copy(b, 24, 24, 28); req.copy(b, 28, 28, 44);
  b.writeUInt32BE(DHCP_MAGIC, 236); let i = 240;
  const opt = (code, bytes) => { b[i++] = code; b[i++] = bytes.length; for (const x of bytes) b[i++] = x; };
  const ipb = (s) => s.split(".").map(Number);
  opt(53, [type]); opt(54, ipb(c.server));
  if (type !== 6) { const lt = c.leaseSec; opt(51, [lt >>> 24 & 255, lt >>> 16 & 255, lt >>> 8 & 255, lt & 255]); opt(1, ipb(c.mask)); if (c.router) opt(3, ipb(c.router));
    const has = (code) => x.extra.some((e) => e.code === code);
    if (c.dns.length && !has(6)) opt(6, c.dns.flatMap(ipb)); if (c.domain && !has(15)) opt(15, [...Buffer.from(c.domain)]); if (c.tftp && !has(66)) opt(66, [...Buffer.from(c.tftp)]); if (x.boot && !has(67)) opt(67, [...Buffer.from(x.boot)]);
    if (x.boot && c.tftp && isIp(c.tftp)) c.tftp.split(".").forEach((v, k) => { b[20 + k] = +v; });   // siaddr: the PXE "next server"
    if (x.boot) Buffer.from(x.boot).copy(b, 108, 0, 127);                                              // file: older PXE ROMs read it here
    for (const e of x.extra) if (i + e.bytes.length + 3 < b.length) opt(e.code, e.bytes); }
  b[i++] = 255; return b.slice(0, Math.max(i, 300));
}
function dhcpStart(wc, o) {
  return new Promise((resolve) => {
    dhcpStop(); dhcp.wc = wc;
    const iface = interfaces().find((x) => x.ip === o.server) || interfaces()[0];
    const c = { start: String(o.start || "").trim(), count: Math.min(Math.max(+o.count || 0, 1), 1000), mask: String(o.mask || "255.255.255.0").trim(), router: String(o.router || "").trim(),
      dns: String(o.dns || "").split(/[\s,]+/).filter(isIp), domain: String(o.domain || "").trim(), leaseSec: Math.max(60, Math.round((+o.leaseHours || 24) * 3600)), server: isIp(o.server) ? o.server : iface ? iface.ip : "",
      tftp: String(o.tftp || "").trim(), bootfile: String(o.bootfile || "").trim(), exclude: new Set(), reserved: {}, reservations: {},
      extra: (Array.isArray(o.extra) ? o.extra : []).map((e) => ({ code: +e.code, hex: String(e.hex || ""), vc: String(e.vc || "").trim() })).filter((e) => e.code > 0 && e.code < 255 && hexBytes(e.hex).length),
      archBoot: Object.fromEntries(Object.entries(o.archBoot || {}).filter(([k, v]) => /^\d+$/.test(k) && String(v || "").trim()).map(([k, v]) => [k, String(v).trim()])) };
    for (const r of Array.isArray(o.reservations) ? o.reservations : []) { const mac = normMac(r.mac); if (mac && isIp(r.ip)) { c.reserved[mac] = r.ip; c.reservations[mac] = { ip: r.ip, host: String(r.host || ""), bootfile: String(r.bootfile || "").trim() }; } }
    if (!isIp(c.start) || !isIp(c.mask) || (c.router && !isIp(c.router)) || !isIp(c.server)) return resolve({ ok: false, message: "Type the first address of the pool, the mask, the gateway and this computer's address as addresses like 192.168.10.100." });
    if (!interfaces().some((x) => x.ip === c.server)) return resolve({ ok: false, message: `This computer doesn't have the address ${c.server}. Choose one of its own addresses.` });
    if ((ipNum(c.start) & ipNum(c.mask)) >>> 0 !== (ipNum(c.server) & ipNum(c.mask)) >>> 0) return resolve({ ok: false, message: `The pool (${c.start}) is not in this computer's network (${c.server} / ${c.mask}). DHCP only reaches the network this computer is on.` });
    c.exclude.add(c.server); if (c.router) c.exclude.add(c.router); for (const ip of Object.values(c.reserved)) c.exclude.add(ip);
    dhcp.cfg = c;
    const s = dgram.createSocket({ type: "udp4", reuseAddr: true });
    s.on("message", (m) => {
      try {
        if (m.length < 240 || m[0] !== 1 || m.readUInt32BE(236) !== DHCP_MAGIC) return;
        const op = dhcpOptions(m), type = op[53] ? op[53][0] : 0, mac = [...m.slice(28, 34)].map((x) => x.toString(16).padStart(2, "0")).join(":");
        const host = op[12] ? op[12].toString("latin1") : "", want = op[50] ? [...op[50]].join(".") : "", sid = op[54] ? [...op[54]].join(".") : "";
        const reply = (t, ip) => { const b = dhcpReply(m, t, ip), giaddr = [...m.slice(24, 28)].join("."), ci = [...m.slice(12, 16)].join(".");
          if (giaddr !== "0.0.0.0") s.send(b, 67, giaddr); else if (ci !== "0.0.0.0" && t === 5) s.send(b, 68, ci); else s.send(b, 68, "255.255.255.255"); };
        if (type === 1) { const ip = dhcpPick(mac, want); if (!ip) { send(dhcp.wc, "net:svc", { svc: "dhcp", at: Date.now(), from: mac, text: "the pool is full: no address to offer" }); return; }
          dhcp.leases.set(mac, { ip, until: Date.now() + 60000, host, offered: true }); reply(2, ip); send(dhcp.wc, "net:svc", { svc: "dhcp", at: Date.now(), from: mac, text: `offered ${ip}${host ? ` to ${host}` : ""}` }); }
        else if (type === 3) { if (sid && sid !== c.server) { dhcp.leases.delete(mac); return; }   // the device chose another DHCP server
          const ip = want || [...m.slice(12, 16)].join("."), ok = ip && dhcpPick(mac, ip) === ip;
          if (!ok) { reply(6, null); send(dhcp.wc, "net:svc", { svc: "dhcp", at: Date.now(), from: mac, text: `refused ${ip || "?"} (not free in the pool)` }); return; }
          dhcp.leases.set(mac, { ip, until: Date.now() + c.leaseSec * 1000, host }); reply(5, ip); send(dhcp.wc, "net:svc", { svc: "dhcp", at: Date.now(), from: mac, text: `gave ${ip}${host ? ` to ${host}` : ""} for ${Math.round(c.leaseSec / 3600)} h`, lease: { mac, ip, host } }); }
        else if (type === 7) { const l = dhcp.leases.get(mac); dhcp.leases.delete(mac); send(dhcp.wc, "net:svc", { svc: "dhcp", at: Date.now(), from: mac, text: `released ${l ? l.ip : ""}` }); }
      } catch (e) {}
    });
    s.once("error", (e) => { dhcp.sock = null; resolve({ ok: false, message: portMsg(e, 67) }); });
    s.bind(67, () => { s.setBroadcast(true); dhcp.sock = s; resolve({ ok: true, server: c.server, pool: `${c.start} – ${numIp(ipNum(c.start) + c.count - 1)}` }); });
  });
}
function dhcpStop() { if (dhcp.sock) { try { dhcp.sock.close(); } catch (e) {} dhcp.sock = null; } return { ok: true }; }
const dhcpLeases = () => [...dhcp.leases].filter(([, l]) => !l.offered && l.until > Date.now()).map(([mac, l]) => ({ mac, ip: l.ip, host: l.host, until: l.until }));

// ---------- WiFi analyzer (owner, 6 Dec 2026: NetSpot's features in NetConfig, "I choose all") ----------
// The WiFi this computer hears, with the computer's own command: Windows netsh, macOS system_profiler, Linux nmcli.
// The page reads the text (src/netconfig/wifiscan.ts), the same as text pasted in a browser.
// The speed test runs iperf3 (free, open source) to a computer on your network that runs `iperf3 -s`. The installers
// carry iperf3 in resources/iperf3/ (scripts/get-iperf3.sh); a copy chosen with Choose iperf3 is used first.
const runCmd = (cmd, args, ms = 15000) => new Promise((r) => execFile(cmd, args, { timeout: ms, windowsHide: true, maxBuffer: 8e6 }, (e, out, err) => r({ e, out: String(out || ""), err: String(err || "") })));
const connectedOf = (netshInterfaces) => ((String(netshInterfaces).match(/^\s*SSID\s*:\s*(.+)$/m) || [])[1] || "").trim();
// Windows: `netsh wlan show networks` lists what Windows heard at its last scan, which can be a minute old. WlanScan
// (wlanapi.dll, through PowerShell) asks every WiFi card to scan again; the answer is ready a few seconds later, so it
// is asked for after each read and the next read (Networks around you reads every few seconds) has fresh signals.
const WLANSCAN = `$s=@'
using System; using System.Runtime.InteropServices;
public static class NcWlan {
  [DllImport("wlanapi.dll")] static extern int WlanOpenHandle(uint v, IntPtr r, out uint nv, out IntPtr h);
  [DllImport("wlanapi.dll")] static extern int WlanEnumInterfaces(IntPtr h, IntPtr r, out IntPtr list);
  [DllImport("wlanapi.dll")] static extern int WlanScan(IntPtr h, ref Guid g, IntPtr ssid, IntPtr ie, IntPtr r);
  [DllImport("wlanapi.dll")] static extern void WlanFreeMemory(IntPtr p);
  [DllImport("wlanapi.dll")] static extern int WlanCloseHandle(IntPtr h, IntPtr r);
  public static int Scan() { uint nv; IntPtr h; if (WlanOpenHandle(2, IntPtr.Zero, out nv, out h) != 0) return -1; IntPtr list; int n = 0;
    if (WlanEnumInterfaces(h, IntPtr.Zero, out list) == 0) { int count = Marshal.ReadInt32(list);
      for (int i = 0; i < count; i++) { Guid g = (Guid)Marshal.PtrToStructure(new IntPtr(list.ToInt64() + 8 + i * 532), typeof(Guid)); if (WlanScan(h, ref g, IntPtr.Zero, IntPtr.Zero, IntPtr.Zero) == 0) n++; }
      WlanFreeMemory(list); }
    WlanCloseHandle(h, IntPtr.Zero); return n; } }
'@
Add-Type -TypeDefinition $s; [NcWlan]::Scan()`;
let rescanAt = 0;
const winRescan = () => { if (Date.now() - rescanAt < 4000) return; rescanAt = Date.now(); runCmd("powershell", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", WLANSCAN], 20000).catch(() => {}); };
// macOS: CoreWLAN (through osascript) scans afresh and gives BSSID, noise and 802.11 modes, but only when macOS allows
// it the location; otherwise it hides BSSIDs (and on newer macOS the names too). Tried once: when it gives no BSSIDs,
// system_profiler is used from then on.
const COREWLAN = `ObjC.import('CoreWLAN');
var itf = $.CWWiFiClient.sharedWiFiClient.interface, out = [];
if (itf && !itf.isNil()) { var set = itf.scanForNetworksWithSSIDError($(), $()); var arr = set && !set.isNil() ? set.allObjects : null;
  for (var i = 0; arr && i < arr.count; i++) { var n = arr.objectAtIndex(i), ch = n.wlanChannel, sec = [], phy = [];
    for (var k = 0; k <= 15; k++) if (n.supportsSecurity(k)) sec.push(k);
    for (var m = 1; m <= 7; m++) if (n.supportsPHYMode(m)) phy.push(m);
    out.push({ ssid: ObjC.unwrap(n.ssid) || "", bssid: ObjC.unwrap(n.bssid) || "", rssi: n.rssiValue, noise: n.noiseMeasurement, ch: ch && !ch.isNil() ? ch.channelNumber : 0, band: ch && !ch.isNil() ? ch.channelBand : 0, sec: sec, phy: phy }); } }
JSON.stringify({ corewlan: out });`;
let coreWlan = MAC;
async function macCoreWlan() {
  if (!coreWlan) return null;
  const r = await runCmd("osascript", ["-l", "JavaScript", "-e", COREWLAN], 15000);
  try { const j = JSON.parse(r.out.trim()); if ((j.corewlan || []).some((n) => n.bssid && n.ssid)) return r.out.trim(); } catch (e) { /* not JSON */ }
  coreWlan = false; return null;
}
async function wifiScan() {
  if (WIN) {
    const a = await runCmd("netsh", ["wlan", "show", "networks", "mode=bssid"]), i = await runCmd("netsh", ["wlan", "show", "interfaces"]);
    winRescan();
    return { ok: true, os: "windows", text: a.out || a.err, connected: connectedOf(i.out) };
  }
  if (MAC) {
    const cw = await macCoreWlan();
    if (cw) { const i = await runCmd("networksetup", ["-getairportnetwork", "en0"]); return { ok: true, os: "mac", text: cw, connected: ((i.out.match(/Network:\s*(.+)$/m) || [])[1] || "").trim() }; }
    const a = await runCmd("system_profiler", ["SPAirPortDataType", "-json"], 40000); let connected = "";
    try { for (const s of JSON.parse(a.out).SPAirPortDataType || []) for (const f of s.spairport_airport_interfaces || []) if (f.spairport_current_network_information) connected = f.spairport_current_network_information._name || connected; } catch (e) { /* not JSON: the page says nothing was found */ }
    return { ok: true, os: "mac", text: a.out, connected };
  }
  const a = await runCmd("nmcli", ["-t", "-f", "SSID,BSSID,CHAN,FREQ,SIGNAL,SECURITY", "dev", "wifi", "list", "--rescan", "auto"]);
  if (a.e && !a.out) return { ok: false, message: "This computer has no nmcli (NetworkManager), so its WiFi can't be read." };
  const c = await runCmd("nmcli", ["-t", "-f", "ACTIVE,SSID", "dev", "wifi"]);
  return { ok: true, os: "linux", text: a.out, connected: (c.out.split(/\r?\n/).find((l) => l.startsWith("yes:")) || "").slice(4) };
}
// Beacon details (roadmap Must 19, 21 Dec 2026): each access point's raw information elements (the beacon's body),
// decoded by the page (src/netconfig/tools/beacon.ts). Windows: WlanGetNetworkBssList (wlanapi.dll, through PowerShell),
// which gives every BSS with its elements, RSSI and centre frequency. macOS: CoreWLAN's informationElementData (base64).
// Linux: wpa_supplicant (wpa_cli bss RANGE=ALL), then its D-Bus BSS objects (busctl) when wpa_cli is not allowed.
// Answers { ok, os, list: [{ bssid, rssi, freq (MHz), ie (hex) | ie64 (base64), cap, bi }] }.
const WLANBSS = `$s=@'
using System; using System.Text; using System.Runtime.InteropServices;
public static class NcBss {
  [DllImport("wlanapi.dll")] static extern int WlanOpenHandle(uint v, IntPtr r, out uint nv, out IntPtr h);
  [DllImport("wlanapi.dll")] static extern int WlanEnumInterfaces(IntPtr h, IntPtr r, out IntPtr list);
  [DllImport("wlanapi.dll")] static extern int WlanGetNetworkBssList(IntPtr h, ref Guid g, IntPtr ssid, int type, bool sec, IntPtr r, out IntPtr list);
  [DllImport("wlanapi.dll")] static extern void WlanFreeMemory(IntPtr p);
  [DllImport("wlanapi.dll")] static extern int WlanCloseHandle(IntPtr h, IntPtr r);
  public static string Read() { uint nv; IntPtr h; var sb = new StringBuilder("["); bool first = true;
    if (WlanOpenHandle(2, IntPtr.Zero, out nv, out h) != 0) return "[]"; IntPtr il;
    if (WlanEnumInterfaces(h, IntPtr.Zero, out il) == 0) { int n = Marshal.ReadInt32(il);
      for (int i = 0; i < n; i++) { Guid g = (Guid)Marshal.PtrToStructure(new IntPtr(il.ToInt64() + 8 + i * 532), typeof(Guid)); IntPtr bl;
        if (WlanGetNetworkBssList(h, ref g, IntPtr.Zero, 3, false, IntPtr.Zero, out bl) != 0) continue; int m = Marshal.ReadInt32(bl, 4);
        for (int k = 0; k < m; k++) { long e = bl.ToInt64() + 8 + (long)k * 360; byte[] mac = new byte[6]; Marshal.Copy(new IntPtr(e + 40), mac, 0, 6);
          int rssi = Marshal.ReadInt32(new IntPtr(e + 56)); int bi = Marshal.ReadInt16(new IntPtr(e + 66)) & 0xffff; int cap = Marshal.ReadInt16(new IntPtr(e + 88)) & 0xffff; uint khz = (uint)Marshal.ReadInt32(new IntPtr(e + 92));
          int off = Marshal.ReadInt32(new IntPtr(e + 352)), size = Marshal.ReadInt32(new IntPtr(e + 356)); byte[] ie = new byte[Math.Max(0, size)]; if (size > 0) Marshal.Copy(new IntPtr(e + off), ie, 0, size);
          if (!first) sb.Append(","); first = false;
          sb.Append("{\\"bssid\\":\\"" + BitConverter.ToString(mac).Replace("-", ":").ToLower() + "\\",\\"rssi\\":" + rssi + ",\\"freq\\":" + (khz / 1000) + ",\\"bi\\":" + bi + ",\\"cap\\":" + cap + ",\\"ie\\":\\"" + BitConverter.ToString(ie).Replace("-", "") + "\\"}"); }
        WlanFreeMemory(bl); }
      WlanFreeMemory(il); }
    WlanCloseHandle(h, IntPtr.Zero); return sb.Append("]").ToString(); } }
'@
Add-Type -TypeDefinition $s; [NcBss]::Read()`;
const COREWLAN_IE = `ObjC.import('CoreWLAN');
var itf = $.CWWiFiClient.sharedWiFiClient.interface, out = [];
if (itf && !itf.isNil()) { var set = itf.scanForNetworksWithSSIDError($(), $()); var arr = set && !set.isNil() ? set.allObjects : null;
  for (var i = 0; arr && i < arr.count; i++) { var n = arr.objectAtIndex(i), d = n.informationElementData, ch = n.wlanChannel, num = ch && !ch.isNil() ? ch.channelNumber : 0, band = ch && !ch.isNil() ? ch.channelBand : 0;
    var f = band === 3 ? 5950 + 5 * num : band === 2 ? 5000 + 5 * num : num === 14 ? 2484 : num ? 2407 + 5 * num : 0;
    if (d && !d.isNil()) out.push({ bssid: ObjC.unwrap(n.bssid) || "", rssi: n.rssiValue, freq: f, bi: n.beaconInterval, ie64: ObjC.unwrap(d.base64EncodedStringWithOptions(0)) }); } }
JSON.stringify(out);`;
async function linuxWifiIface() {
  const r = await runCmd("nmcli", ["-t", "-f", "DEVICE,TYPE", "dev"]); const l = r.out.split(/\r?\n/).find((x) => /:wifi$/.test(x)); if (l) return l.split(":")[0];
  const i = await runCmd("iw", ["dev"]); return ((i.out.match(/Interface\s+(\S+)/) || [])[1]) || "wlan0";
}
async function wifiBeacons() {
  if (WIN) { winRescan(); const r = await runCmd("powershell", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", WLANBSS], 30000);
    try { const list = JSON.parse(r.out.trim() || "[]"); return { ok: true, os: "windows", list }; } catch (e) { return { ok: false, message: `Windows didn't give the beacons: ${(r.err || r.out || "").trim().slice(0, 200)}` }; } }
  if (MAC) { const r = await runCmd("osascript", ["-l", "JavaScript", "-e", COREWLAN_IE], 20000);
    try { const list = JSON.parse(r.out.trim()); if (list.length) return { ok: true, os: "mac", list }; } catch (e) { /* not JSON */ }
    return { ok: false, message: "macOS gives the beacon details only to apps with Location permission: System Settings › Privacy & Security › Location Services › NetConfig. Or capture in monitor mode (Roaming and capture) and open the file here." }; }
  const ifc = (await linuxWifiIface()).replace(/[^\w.-]/g, "");
  const w = await runCmd("wpa_cli", ["-i", ifc, "bss", "RANGE=ALL"], 15000);
  if (/^id=/m.test(w.out)) return { ok: true, os: "linux", text: w.out };
  const t = await runCmd("busctl", ["--system", "--list", "tree", "fi.w1.wpa_supplicant1"], 10000), paths = (t.out.match(/\/fi\/w1\/wpa_supplicant1\/Interfaces\/\d+\/BSSs\/\d+/g) || []).slice(0, 80);
  const list = [];
  for (const p of paths) { const r = await runCmd("busctl", ["--system", "--json=short", "call", "fi.w1.wpa_supplicant1", p, "org.freedesktop.DBus.Properties", "GetAll", "s", "fi.w1.wpa_supplicant1.BSS"], 5000);
    try { const v = JSON.parse(r.out).data[0], g = (k) => v[k] && v[k].data; const ie = g("IEs"), bs = g("BSSID"); if (!ie || !bs) continue;
      list.push({ bssid: bs.map((x) => x.toString(16).padStart(2, "0")).join(":"), rssi: g("Signal"), freq: g("Frequency"), ie: ie.map((x) => x.toString(16).padStart(2, "0")).join("") }); } catch (e) { /* skip this one */ } }
  if (list.length) return { ok: true, os: "linux", list };
  return { ok: false, message: `wpa_supplicant didn't answer on ${ifc}. Allow it once: sudo usermod -aG netdev $USER (then log in again), or run NetConfig with sudo. Or capture in monitor mode and open the file here.` };
}
// The access point this computer is joined to right now (for the roaming history); the page reads the text.
async function wifiLink() {
  if (WIN) { const i = await runCmd("netsh", ["wlan", "show", "interfaces"]); return { ok: true, os: "windows", text: i.out || i.err }; }
  if (MAC) { const a = await runCmd("system_profiler", ["SPAirPortDataType", "-json"], 40000); return { ok: true, os: "mac", text: a.out }; }
  const a = await runCmd("nmcli", ["-t", "-f", "ACTIVE,SSID,BSSID,CHAN,FREQ,SIGNAL,RATE", "dev", "wifi", "list", "--rescan", "no"]);
  if (a.e && !a.out) return { ok: false, message: "This computer has no nmcli (NetworkManager), so its WiFi can't be read." };
  return { ok: true, os: "linux", text: a.out };
}
// Packet capture to a file Wireshark opens. Windows: pktmon (built in, needs NetConfig run as administrator), then
// converted to pcapng. macOS: tcpdump, with -I for monitor mode (802.11 frames, the Mac leaves its network while it
// runs). Linux: tcpdump on the WiFi card (monitor mode needs a card put in monitor mode first, e.g. airmon-ng).
function captureCmd(os, iface, file, monitor) {
  if (os === "win32") return ["pktmon", ["start", "--capture", "--pkt-size", "0", "--file-name", file.replace(/\.pcapng$/, ".etl")]];
  if (os === "darwin") return ["tcpdump", ["-i", iface || "en0", ...(monitor ? ["-I", "-y", "IEEE802_11_RADIO"] : []), "-w", file]];
  return ["tcpdump", ["-i", iface || "any", "-w", file]];
}
const cap = { p: null, file: "", started: 0, os: process.platform };
async function captureStart(o) {
  if (cap.p || cap.win) return { ok: false, message: "A capture is already running." };
  const file = path.join(app.getPath("downloads"), `NetConfig capture ${new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-")}.pcapng`);
  const [cmd, args] = captureCmd(process.platform, o.iface ? String(o.iface).replace(/[^\w.:-]/g, "") : "", file, !!o.monitor);
  if (WIN) { const r = await runCmd(cmd, args, 20000); if (r.e) return { ok: false, message: /access|admin|elevat/i.test(r.out + r.err) || r.e.code === 5 ? "Packet capture on Windows needs NetConfig run as administrator (right-click › Run as administrator)." : `pktmon: ${(r.err || r.out || r.e.message).trim()}` };
    cap.win = true; cap.file = file; cap.started = Date.now(); return { ok: true, file }; }
  return new Promise((resolve) => { let err = "", done = false; const p = spawn(cmd, args, { windowsHide: true });
    p.stderr.on("data", (d) => { err += d; if (!done && /listening on/i.test(err)) { done = true; cap.p = p; cap.file = file; cap.started = Date.now(); resolve({ ok: true, file }); } });
    p.on("error", (e) => { if (!done) { done = true; resolve({ ok: false, message: e.code === "ENOENT" ? "tcpdump is not on this computer. Install it (Linux: sudo apt install tcpdump)." : e.message }); } });
    p.on("close", () => { if (cap.p === p) cap.p = null; if (!done) { done = true; resolve({ ok: false, message: /permission|not permitted|privilege/i.test(err) ? `Capturing needs permission: ${MAC ? "install Wireshark's ChmodBPF, or run NetConfig with sudo" : "run once: sudo setcap cap_net_raw,cap_net_admin=eip $(which tcpdump)"}.` : `tcpdump: ${err.trim() || "it stopped"}` }); } });
    setTimeout(() => { if (!done) { done = true; cap.p = p; cap.file = file; cap.started = Date.now(); resolve({ ok: true, file }); } }, 4000); });
}
async function captureStop() {
  if (cap.win) { cap.win = false; const etl = cap.file.replace(/\.pcapng$/, ".etl"); await runCmd("pktmon", ["stop"], 30000); const c = await runCmd("pktmon", ["etl2pcap", etl, "--out", cap.file], 60000);
    try { fs.unlinkSync(etl); } catch (e) {} return c.e ? { ok: false, message: `The capture couldn't be converted: ${(c.err || c.out).trim()}` } : { ok: true, file: cap.file, seconds: Math.round((Date.now() - cap.started) / 1000) }; }
  if (!cap.p) return { ok: false, message: "No capture is running." };
  const p = cap.p; cap.p = null; await new Promise((r) => { p.on("close", r); try { p.kill("SIGINT"); } catch (e) { r(); } setTimeout(r, 4000); });
  let size = 0; try { size = fs.statSync(cap.file).size; } catch (e) {}
  return { ok: true, file: cap.file, size, seconds: Math.round((Date.now() - cap.started) / 1000) };
}
let iperfPath = null;
const iperfFile = () => path.join(app.getPath("userData"), "iperf.json");
function iperfBin() {
  if (iperfPath === null) { try { iperfPath = JSON.parse(fs.readFileSync(iperfFile(), "utf8")).path || ""; } catch (e) { iperfPath = ""; } }
  if (iperfPath && fs.existsSync(iperfPath)) return iperfPath;
  const name = WIN ? "iperf3.exe" : "iperf3";
  for (const p of [process.resourcesPath && path.join(process.resourcesPath, "iperf3", name), process.resourcesPath && path.join(process.resourcesPath, name), path.join(app.getPath("userData"), name)]) if (p && fs.existsSync(p)) return p;
  return name;   // on the PATH
}
async function speed(o) {
  const host = String(o.host || "").trim(); if (!host || !/^[\w.:-]+$/.test(host)) return { ok: false, message: "Type the address of the computer running iperf3 -s." };
  const port = Math.max(1, Math.min(65535, +o.port || 5201)), t = Math.max(2, Math.min(30, +o.seconds || 5)), bin = iperfBin();
  const par = Math.max(1, Math.min(8, +o.streams || 1));   // Connections: Multi (several streams at once) or Single
  // -O 1: the first second (TCP slow start) is left out of the result, as speed tests do (owner, 20 Dec 2026: "accurate 99%").
  const one = (reverse) => runCmd(bin, ["-c", host, "-p", String(port), "-t", String(t), "-O", "1", "-J", ...(par > 1 ? ["-P", String(par)] : []), ...(reverse ? ["-R"] : [])], (t + 21) * 1000);
  const down = await one(true);
  if (down.e && (down.e.code === "ENOENT" || down.e.code === "EACCES")) return { ok: false, code: "noiperf", message: "iperf3 isn't on this computer. Get it free from iperf.fr, then press Choose iperf3 on this computer." };
  const up = await one(false), pings = [];
  // 11 pings: the first waits for ARP and the route and is dropped by the page (pingStats), 10 count.
  for (let i = 0; i < 11; i++) { const r = await pingOnce(host, 1000); if (r.alive && r.ms != null) pings.push(r.ms); }
  return { ok: true, down: down.out || down.err, up: up.out || up.err, pings };
}
// Who and where this computer is on the internet, for the speed test's header (owner's Speedtest-style screenshot,
// 7 Dec 2026: the provider and public IP, the server and its city). Cloudflare's speed test answers it; asked from here
// because it answers only with its own page as the referrer, which a page in the app can't send.
async function whoami() {
  try { const r = await fetch("https://speed.cloudflare.com/meta", { headers: { Referer: "https://speed.cloudflare.com/" }, signal: AbortSignal.timeout(6000) });
    if (!r.ok) return { ok: false }; const m = await r.json();
    return { ok: true, ip: m.clientIp || "", isp: m.asOrganization || "", city: m.city || "", country: m.country || "", colo: m.colo && m.colo.city ? m.colo.city : "" }; }
  catch (e) { return { ok: false }; }
}
async function pickIperf(wc) {
  const w = BrowserWindow.fromWebContents(wc);
  const r = await dialog.showOpenDialog(w, { title: "Choose iperf3", properties: ["openFile"], filters: WIN ? [{ name: "iperf3", extensions: ["exe"] }] : [] });
  if (r.canceled || !r.filePaths[0]) return { ok: false };
  iperfPath = r.filePaths[0]; try { fs.writeFileSync(iperfFile(), JSON.stringify({ path: iperfPath })); } catch (e) { /* kept for this run only */ }
  return { ok: true, path: iperfPath };
}

function register(isApp) {
  const okFrom = (e) => isApp(e.senderFrame ? e.senderFrame.url : e.sender.getURL());
  const h = (ch, fn) => ipcMain.handle(ch, async (e, ...a) => { if (!okFrom(e)) return { ok: false, message: "not allowed" }; try { return await fn(e.sender, ...a); } catch (err) { return { ok: false, message: err.message }; } });
  h("net:interfaces", () => interfaces());
  h("net:ping", (wc, id, o) => ping(wc, id, o || {}));
  h("net:trace", (wc, id, o) => trace(wc, id, o || {}));
  h("net:ports", (wc, id, o) => ports(wc, id, o || {}));
  h("net:scan", (wc, id, o) => scan(wc, id, o || {}));
  h("net:stop", (wc, id) => { const j = jobs.get(id); if (j) j.stop(); return { ok: true }; });
  h("net:tftpStart", (wc, o) => tftpStart(wc, o || {}));
  h("net:tftpStop", () => tftpStop());
  h("net:tftpStatus", () => ({ ok: true, running: !!tftp.sock, port: tftp.port, root: tftp.root, recv: tftp.recv, exists: tftp.exists, idleMin: tftp.idleMin, address: tftp.address, allowWrite: tftp.allowWrite, limited: tftp.allow.length > 0, files: tftpFiles(), addresses: tftp.address ? [tftp.address] : interfaces().map((i) => i.ip) }));
  h("net:tftpFiles", () => tftpFiles());
  h("net:pickFolder", async (wc, title) => { const w = BrowserWindow.fromWebContents(wc); const r = await dialog.showOpenDialog(w, { title: typeof title === "string" && title.length < 80 ? title : "Choose the TFTP folder", properties: ["openDirectory", "createDirectory"], defaultPath: tftp.root || app.getPath("documents") }); return r.canceled ? null : r.filePaths[0]; });
  h("net:syslogStart", (wc, o) => syslogStart(wc, o || {}));
  h("net:syslogStop", () => syslogStop());
  h("net:syslogStatus", () => ({ ok: true, running: !!syslog.sock, port: syslog.port }));
  h("net:sntpStart", (wc, o) => sntpStart(wc, o || {})); h("net:sntpStop", () => sntpStop());
  h("net:dnsStart", (wc, o) => dnsStart(wc, o || {})); h("net:dnsStop", () => dnsStop());
  h("net:dhcpStart", (wc, o) => dhcpStart(wc, o || {})); h("net:dhcpStop", () => dhcpStop());
  h("net:wifiScan", () => wifiScan());
  h("net:wifiLink", () => wifiLink());
  h("net:wifiBeacons", () => wifiBeacons());
  h("net:bleScan", (wc, o) => survey.bleScan(o || {}));
  h("net:gpsStart", (wc, o) => survey.gpsStart(wc, o || {})); h("net:gpsStop", () => survey.gpsStop());
  h("net:captureStart", (wc, o) => captureStart(o || {}));
  h("net:captureStop", () => captureStop());
  h("net:showFile", (wc, f) => { if (typeof f === "string" && f.startsWith(app.getPath("downloads"))) shell.showItemInFolder(f); });
  h("net:speed", (wc, o) => speed(o || {}));
  h("net:pickIperf", (wc) => pickIperf(wc));
  h("net:whoami", () => whoami());
  h("net:svcStatus", () => ({ ok: true, sntp: !!sntp.sock, dns: !!dnsSrv.sock, dhcp: !!dhcp.sock, leases: dhcpLeases(), sntpPort: sntp.port, dnsPort: dnsSrv.port }));
}
function closeFor(wc) { survey.closeFor(wc); for (const [, j] of jobs) { try { j.stop(); } catch (e) {} } if (tftp.wc === wc) tftpStop(); if (syslog.wc === wc) syslogStop(); if (sntp.wc === wc) sntpStop(); if (dnsSrv.wc === wc) dnsStop(); if (dhcp.wc === wc) dhcpStop(); }

// What is running now, for the question before NetConfig closes (main.js).
const busy = () => [tftp.sock && (tftp.active > 0 ? `TFTP server with ${tftp.active} transfer${tftp.active === 1 ? "" : "s"} in progress` : "TFTP server"),
  syslog.sock && "Syslog server", sntp.sock && "SNTP server", dnsSrv.sock && "DNS server", dhcp.sock && "DHCP server", (cap.p || cap.win) && "Packet capture"].filter(Boolean);

module.exports = { register, closeFor, busy, scanRange, interfaces, iperfBin, _test: { dhcp, dhcpExtras, dhcpReply, dhcpOptions, hexBytes, rangeOf, xmlTag, captureCmd, captureStart, captureStop, sntpStart, sntpStop, dnsStart, dnsStop, dhcpStart, dhcpStop, dhcpLeases, parseArp, interfaces, parsePorts, pingTime, pingAlive, normMac, dnsName, tftpStart, tftpStop, syslogStart, syslogStop, tftp, connectedOf } };
