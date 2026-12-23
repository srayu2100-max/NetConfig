// The packet listener (market report, 20 Dec 2026, engine E3 and Must 9 and 21; owner: "Ok" to turning the must-have
// list into work): what the switch says about the port this computer is plugged into, a one-press network jack test,
// and Wake-on-LAN. Like nettools.js it uses only Node's own modules and the computer's own commands: nothing to buy.
//
//   Switch port finder   switches announce themselves on every port with LLDP (all makers) or CDP (Cisco) every
//                        30 to 60 seconds. The computer's own capture tool hears them: tcpdump on Mac and Linux
//                        (live), pktmon on Windows (built in; read when listening ends). The frames are read here.
//   Network jack test    like NetAlly's LinkRunner AutoTest: link speed and duplex, a DHCP discover that counts
//                        every server that answers (two answers = a rogue DHCP server), gateway ping, DNS timing,
//                        and TCP to a few targets, one step after another.
//   Wake-on-LAN          the magic packet (6 x FF, then the MAC 16 times, optional SecureOn password) by UDP
//                        broadcast, to the device's subnet and to its last address.
const { ipcMain, app } = require("electron");
const { spawn, execFile } = require("child_process");
const dgram = require("dgram");
const net = require("net");
const dns = require("dns");
const os = require("os");
const fs = require("fs");
const path = require("path");

const WIN = process.platform === "win32", MAC = process.platform === "darwin";
const send = (wc, ch, ...a) => { if (wc && !wc.isDestroyed()) wc.send(ch, ...a); };
const ipNum = (ip) => String(ip).split(".").reduce((n, x) => n * 256 + (+x || 0), 0) >>> 0;
const numIp = (n) => [24, 16, 8, 0].map((s) => (n >>> s) & 255).join(".");
const isIp = (s) => /^(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)$/.test(String(s || ""));
const macStr = (b, off = 0) => [...b.slice(off, off + 6)].map((x) => x.toString(16).padStart(2, "0")).join(":");
const runCmd = (cmd, args, ms = 15000) => new Promise((r) => execFile(cmd, args, { timeout: ms, windowsHide: true, maxBuffer: 8e6 }, (e, out, err) => r({ e, out: String(out || ""), err: String(err || "") })));
const jobs = new Map();   // job id -> { stop() }

// ---------- MAC addresses ----------
// Any way a MAC is written (00:1a:.., 00-1A-.., 001a.2b3c.4d5e, 001A2B3C4D5E) -> 6 bytes, or null.
function macBytes(s) { const h = String(s || "").toLowerCase().replace(/[^0-9a-f]/g, ""); return h.length === 12 ? Buffer.from(h, "hex") : null; }

// ---------- Wake-on-LAN ----------
function magicPacket(mac, password) {
  const m = macBytes(mac); if (!m) return null;
  const pw = password ? (macBytes(password) || (/^(\d{1,3}\.){3}\d{1,3}$/.test(password) ? Buffer.from(password.split(".").map(Number)) : null)) : null;
  if (password && !pw) return null;
  return Buffer.concat([Buffer.alloc(6, 0xff), ...Array(16).fill(m), ...(pw ? [pw] : [])]);
}
// Where to send it: the broadcast of each of this computer's networks (or only the one holding the device's last
// address), plus 255.255.255.255, plus the device's own address (a router with a static ARP entry passes it on).
function wolTargets(o, ifs = os.networkInterfaces()) {
  const out = new Set(); const ip = isIp(o.ip) ? o.ip : "";
  if (o.broadcast) { if (!isIp(o.broadcast)) return null; out.add(o.broadcast); }
  else {
    const nets = [];
    for (const list of Object.values(ifs)) for (const a of list || []) {
      if ((a.family !== "IPv4" && a.family !== 4) || a.internal || !a.netmask) continue;
      const mask = ipNum(a.netmask), base = (ipNum(a.address) & mask) >>> 0; nets.push({ mask, base, bc: numIp((base | ~mask) >>> 0) });
    }
    const home = ip ? nets.filter((n) => ((ipNum(ip) & n.mask) >>> 0) === n.base) : [];
    for (const n of home.length ? home : nets) out.add(n.bc);
    out.add("255.255.255.255");
  }
  if (ip && !out.has(ip)) out.add(ip);
  return [...out];
}
async function wol(o) {
  if (!macBytes(o.mac)) return { ok: false, message: "Type the computer's MAC address, like 00:1A:2B:3C:4D:5E." };
  const pkt = magicPacket(o.mac, o.password ? String(o.password).trim() : "");
  if (!pkt) return { ok: false, message: "The SecureOn password is 6 bytes, written like a MAC address (00-11-22-33-44-55)." };
  if (o.ip && !isIp(o.ip)) return { ok: false, message: "The last IP address isn't an IPv4 address." };
  const to = wolTargets(o); if (!to) return { ok: false, message: "The broadcast address isn't an IPv4 address, like 192.168.1.255." };
  const port = Math.max(1, Math.min(65535, +o.port || 9));
  const sock = dgram.createSocket("udp4");
  await new Promise((r, j) => { sock.once("error", j); sock.bind(0, () => { sock.removeListener("error", j); r(); }); });
  sock.setBroadcast(true);
  const sent = [], failed = [];
  // three times, as most tools do: one lost packet shouldn't leave the computer asleep
  for (let round = 0; round < 3; round++) for (const a of to) {
    try { await new Promise((r, j) => sock.send(pkt, port, a, (e) => (e ? j(e) : r()))); if (!round) sent.push(`${a}:${port}`); }
    catch (e) { if (!round) failed.push(`${a}: ${e.code || e.message}`); }
  }
  sock.close();
  return sent.length ? { ok: true, sent, failed, mac: macStr(macBytes(o.mac)) } : { ok: false, message: `The magic packet couldn't be sent (${failed.join(", ")}).` };
}

// ---------- reading captures: pcap and pcapng ----------
// pcap (tcpdump -w): a 24-byte header, then [ts 8, caplen 4, len 4, data]. pcapng (pktmon etl2pcap): blocks.
// Answers { frames: [{ linktype, data }], rest } so a live pcap stream can be read as it comes.
function readPcap(buf, st = null) {
  const frames = []; let off = 0;
  if (!st) {
    if (buf.length < 4) return { frames, rest: buf, st };
    const magic = buf.readUInt32LE(0);
    if (magic === 0x0a0d0d0a) return { frames: readPcapng(buf), rest: Buffer.alloc(0), st: { ng: true } };
    if (buf.length < 24) return { frames, rest: buf, st };
    const le = magic === 0xa1b2c3d4 || magic === 0xa1b23c4d, be = magic === 0xd4c3b2a1 || magic === 0x4d3cb2a1;
    if (!le && !be) throw new Error("not a capture file");
    st = { le, linktype: le ? buf.readUInt32LE(20) : buf.readUInt32BE(20) }; off = 24;
  }
  const u32 = (o) => (st.le ? buf.readUInt32LE(o) : buf.readUInt32BE(o));
  while (off + 16 <= buf.length) {
    const cap = u32(off + 8); if (cap > 262144) throw new Error("broken capture");
    if (off + 16 + cap > buf.length) break;
    frames.push({ linktype: st.linktype, data: buf.slice(off + 16, off + 16 + cap) }); off += 16 + cap;
  }
  return { frames, rest: buf.slice(off), st };
}
function readPcapng(buf) {
  const frames = [], links = []; let off = 0, le = true;
  while (off + 12 <= buf.length) {
    let type = le ? buf.readUInt32LE(off) : buf.readUInt32BE(off);
    if (type === 0x0a0d0d0a) { const bom = buf.readUInt32LE(off + 8); le = bom === 0x1a2b3c4d; links.length = 0; type = 0x0a0d0d0a; }
    const len = le ? buf.readUInt32LE(off + 4) : buf.readUInt32BE(off + 4); if (len < 12 || off + len > buf.length) break;
    const u32 = (o) => (le ? buf.readUInt32LE(off + o) : buf.readUInt32BE(off + o)), u16 = (o) => (le ? buf.readUInt16LE(off + o) : buf.readUInt16BE(off + o));
    if (type === 1) links.push(u16(8));                                                   // interface description
    else if (type === 6) { const ifc = u32(8), cap = u32(20); frames.push({ linktype: links[ifc] ?? 1, data: buf.slice(off + 28, off + 28 + cap) }); }   // enhanced packet
    else if (type === 3) { const orig = u32(8); frames.push({ linktype: links[0] ?? 1, data: buf.slice(off + 12, off + 12 + Math.min(orig, len - 16)) }); }   // simple packet
    else if (type === 2) { const ifc = u16(8), cap = u32(20); frames.push({ linktype: links[ifc] ?? 1, data: buf.slice(off + 28, off + 28 + cap) }); }  // old packet block
    off += len;
  }
  return frames;
}

// ---------- LLDP and CDP ----------
const LLDP_CAPS = ["Other", "Repeater", "Bridge", "WLAN access point", "Router", "Telephone", "DOCSIS cable device", "Station", "C-VLAN", "S-VLAN", "Two-port MAC relay"];
const CDP_CAPS = ["Router", "Transparent bridge", "Source-route bridge", "Switch", "Host", "IGMP", "Repeater", "Phone", "Remote", "CVTA", "Two-port MAC relay"];
const capsOf = (bits, names) => names.filter((_, i) => bits & (1 << i));
const ascii = (b) => b.toString("latin1").replace(/\0+$/, "").replace(/[^\x20-\x7e\r\n\t]/g, "").trim();
// Address in an LLDP management address TLV or a chassis / port ID of subtype "network address": [family, bytes].
function lldpAddr(b) { const fam = b[0], a = b.slice(1); if (fam === 1 && a.length >= 4) return [...a.slice(0, 4)].join("."); if (fam === 2 && a.length >= 16) return a.slice(0, 16).toString("hex").match(/..../g).join(":").replace(/(^|:)0{1,3}/g, "$1"); if (fam === 6 && a.length >= 6) return macStr(a); return a.toString("hex"); }
function lldpId(sub, b, chassis) {
  if ((chassis && sub === 4) || (!chassis && sub === 3)) return b.length >= 6 ? macStr(b) : b.toString("hex");   // MAC address
  if ((chassis && sub === 5) || (!chassis && sub === 4)) return lldpAddr(b);                                    // network address
  return ascii(b) || b.toString("hex");
}
function parseLldp(p) {
  const n = { proto: "LLDP", caps: [], enabled: [], vlans: [], mgmt: [] }; let off = 0;
  while (off + 2 <= p.length) {
    const h = p.readUInt16BE(off), type = h >> 9, len = h & 0x1ff, v = p.slice(off + 2, off + 2 + len); off += 2 + len;
    if (type === 0) break;
    if (type === 1) { n.chassisId = lldpId(v[0], v.slice(1), true); n.chassisKind = v[0] === 4 ? "MAC" : v[0] === 5 ? "address" : "name"; }
    else if (type === 2) { n.portId = lldpId(v[0], v.slice(1), false); n.portKind = v[0] === 3 ? "MAC" : v[0] === 7 ? "local" : v[0] === 5 ? "name" : v[0] === 1 ? "alias" : ""; }
    else if (type === 3 && v.length >= 2) n.ttl = v.readUInt16BE(0);
    else if (type === 4) n.portDesc = ascii(v);
    else if (type === 5) n.name = ascii(v);
    else if (type === 6) n.desc = ascii(v);
    else if (type === 7 && v.length >= 4) { n.caps = capsOf(v.readUInt16BE(0), LLDP_CAPS); n.enabled = capsOf(v.readUInt16BE(2), LLDP_CAPS); }
    else if (type === 8 && v.length >= 2) { const al = v[0]; n.mgmt.push(lldpAddr(v.slice(1, 1 + al))); }
    else if (type === 127 && v.length >= 4) {
      const oui = v.slice(0, 3).toString("hex"), sub = v[3], d = v.slice(4);
      if (oui === "0080c2" && sub === 1 && d.length >= 2) n.vlan = d.readUInt16BE(0);                                   // 802.1 port VLAN ID
      else if (oui === "0080c2" && sub === 3 && d.length >= 3) n.vlans.push({ id: d.readUInt16BE(0), name: ascii(d.slice(3, 3 + d[2])) });   // VLAN name
      else if (oui === "00120f" && sub === 1 && d.length >= 5) n.autoneg = { supported: !!(d[0] & 1), enabled: !!(d[0] & 2), mau: d.readUInt16BE(3) };
      else if (oui === "00120f" && sub === 2 && d.length >= 3) n.poe = { supported: !!(d[0] & 2), enabled: !!(d[0] & 4), ...(d.length >= 12 ? { watts: d.readUInt16BE(8) / 10 } : {}) };
      else if (oui === "00120f" && sub === 4 && d.length >= 2) n.mtu = d.readUInt16BE(0);
      else if (oui === "0012bb" && sub === 2 && d.length >= 4) { const app = d[0], vid = ((d[1] & 0x1f) << 7) | (d[2] >> 1), tagged = !!(d[1] & 0x40);   // LLDP-MED network policy
        if (app === 1 && vid) n.voiceVlan = vid; else if (app === 2 && vid) n.voiceSignalVlan = vid; if (app === 1) n.voiceTagged = tagged; }
      else if (oui === "0012bb" && sub === 4 && d.length >= 3) { const w = d.readUInt16BE(1) / 10; n.poe = { ...(n.poe || {}), watts: w }; }
    }
  }
  return n.chassisId || n.portId ? n : null;
}
function parseCdp(p) {
  if (p.length < 4) return null;
  const n = { proto: "CDP", version: p[0], ttl: p[1], caps: [], mgmt: [], addrs: [] }; let off = 4;
  const addrs = (v) => { const out = []; if (v.length < 4) return out; let o = 4; const cnt = v.readUInt32BE(0);
    for (let i = 0; i < cnt && o + 2 < v.length; i++) { const pl = v[o + 1]; const proto = v.slice(o + 2, o + 2 + pl); o += 2 + pl; const al = v.readUInt16BE(o); const a = v.slice(o + 2, o + 2 + al); o += 2 + al;
      if (pl === 1 && proto[0] === 0xcc && al === 4) out.push([...a].join(".")); } return out; };
  while (off + 4 <= p.length) {
    const type = p.readUInt16BE(off), len = p.readUInt16BE(off + 2); if (len < 4) break; const v = p.slice(off + 4, off + len); off += len;
    if (type === 1) n.name = ascii(v);
    else if (type === 2) n.addrs = addrs(v);
    else if (type === 3) n.portId = ascii(v);
    else if (type === 4 && v.length >= 4) n.caps = capsOf(v.readUInt32BE(0), CDP_CAPS);
    else if (type === 5) n.desc = ascii(v);
    else if (type === 6) n.platform = ascii(v);
    else if (type === 9) n.vtpDomain = ascii(v);
    else if (type === 0x0a && v.length >= 2) n.vlan = v.readUInt16BE(0);
    else if (type === 0x0b && v.length >= 1) n.duplex = v[0] ? "full" : "half";
    else if (type === 0x0e && v.length >= 3) n.voiceVlan = v.readUInt16BE(1);
    else if (type === 0x10 && v.length >= 2) n.poe = { watts: v.readUInt16BE(0) / 1000 };
    else if (type === 0x16) n.mgmt = addrs(v);
  }
  if (!n.mgmt.length) n.mgmt = n.addrs; delete n.addrs;
  return n.name || n.portId ? n : null;
}
// One Ethernet frame (802.1Q tags skipped) -> a neighbour, or null.
function parseFrame(f, linktype = 1) {
  const b = f; let off = 12;
  if (linktype !== 1 || b.length < 16) return null;   // Ethernet only: the listener always names one adapter
  let et = b.readUInt16BE(off); while ((et === 0x8100 || et === 0x88a8) && b.length >= off + 6) { off += 4; et = b.readUInt16BE(off); }
  const src = macStr(b, 6), dst = macStr(b, 0), body = b.slice(off + 2);
  let n = null;
  if (et === 0x88cc) n = parseLldp(body);
  else if (et <= 1500 && body.length > 8 && body[0] === 0xaa && body[1] === 0xaa && body[2] === 0x03 && body.slice(3, 6).toString("hex") === "00000c" && body.readUInt16BE(6) === 0x2000) n = parseCdp(body.slice(8));
  if (!n) return null;
  n.from = src; n.dst = dst;
  return n;
}
// The same switch and port heard twice is one neighbour (the newest answer wins).
const neighbourKey = (n) => `${n.proto}|${n.chassisId || n.name || n.from}|${n.portId || ""}`;

// ---------- listening ----------
const FILTER = "ether proto 0x88cc or ether dst 01:00:0c:cc:cc:cc";
function listenCmd(plat, iface, file) {
  if (plat === "win32") return ["pktmon", ["start", "--capture", "--comp", "nics", "--pkt-size", "0", "--file-name", file]];
  return ["tcpdump", ["-i", iface || (plat === "darwin" ? "en0" : "eth0"), "-U", "-n", "-s", "1600", "-w", "-", FILTER]];
}
// The wired adapters a switch could be on (Wi-Fi access points rarely send LLDP to clients, but they are listed too).
function wiredIfaces(ifs = os.networkInterfaces()) {
  const out = [];
  for (const [name, list] of Object.entries(ifs)) {
    const l = (list || []).filter((a) => !a.internal); if (!l.length) continue;
    const v4 = l.find((a) => a.family === "IPv4" || a.family === 4), mac = (l.find((a) => a.mac && a.mac !== "00:00:00:00:00:00") || {}).mac || "";
    if (!mac) continue;
    const wifi = /wi-?fi|wlan|wireless|airport|^wl/i.test(name) || (MAC && name === "en0");
    if (/^(lo|docker|br-|veth|vmnet|vbox|utun|awdl|llw|bridge|anpi|ap\d|gif|stf|tun|tap)/i.test(name)) continue;
    out.push({ name, mac, ip: v4 ? v4.address : "", mask: v4 ? v4.netmask : "", wifi });
  }
  return out.sort((a, b) => (a.wifi - b.wifi) || ((b.ip ? 1 : 0) - (a.ip ? 1 : 0)));
}
async function neighbours(wc, id, o) {
  const seconds = Math.max(10, Math.min(180, +o.seconds || 65)), iface = String(o.iface || "").replace(/[^\w.:\- ]/g, "");
  const seen = new Map(); let finished = false, timer = null;
  const found = (n) => { n.at = Date.now(); n.iface = iface; const k = neighbourKey(n), first = !seen.has(k); seen.set(k, n); send(wc, "lis:found", id, { ...n, first }); };
  const end = (x) => { if (finished) return; finished = true; clearTimeout(timer); jobs.delete(id); send(wc, "lis:end", id, { count: seen.size, ...x }); };
  if (WIN) {
    const etl = path.join(app.getPath("temp"), `netconfig-lldp-${Date.now()}.etl`), pcap = etl.replace(/\.etl$/, ".pcapng");
    // pktmon keeps one set of filters for the whole computer: NetConfig's two are added, and taken off afterwards.
    await runCmd("pktmon", ["filter", "remove"], 10000);
    const f1 = await runCmd("pktmon", ["filter", "add", "NetConfig-LLDP", "-d", "35020"], 10000);
    if (f1.e) return { ok: false, message: /access|admin|elevat/i.test(f1.out + f1.err) || f1.e.code === 5 ? "Listening to the switch on Windows needs NetConfig run as administrator (right-click › Run as administrator)." : `pktmon: ${(f1.err || f1.out || f1.e.message).trim()}` };
    await runCmd("pktmon", ["filter", "add", "NetConfig-CDP", "-m", "01-00-0C-CC-CC-CC"], 10000);
    const r = await runCmd(...listenCmd("win32", iface, etl), 20000);
    if (r.e) { await runCmd("pktmon", ["filter", "remove"], 10000); return { ok: false, message: /already|running/i.test(r.out + r.err) ? "Another packet capture is running (Wi-Fi and LAN › Capture). Stop it first." : `pktmon: ${(r.err || r.out || r.e.message).trim()}` }; }
    const finish = async (why) => {
      if (finished) return; clearTimeout(timer);
      await runCmd("pktmon", ["stop"], 30000); const c = await runCmd("pktmon", ["etl2pcap", etl, "--out", pcap], 60000); await runCmd("pktmon", ["filter", "remove"], 10000);
      try { for (const fr of readPcap(fs.readFileSync(pcap)).frames) { const n = parseFrame(fr.data, fr.linktype); if (n) found(n); } } catch (e) { if (c.e) send(wc, "lis:line", id, `The capture couldn't be read: ${(c.err || c.out || e.message).trim()}`); }
      for (const p of [etl, pcap]) { try { fs.unlinkSync(p); } catch (e) {} }
      end({ why });
    };
    jobs.set(id, { stop: () => finish("stopped"), kind: "listen" }); timer = setTimeout(() => finish("time"), seconds * 1000);
    return { ok: true, live: false, seconds };
  }
  return new Promise((resolve) => {
    const [cmd, args] = listenCmd(process.platform, iface); let p, err = "", buf = Buffer.alloc(0), st = null, started = false;
    try { p = spawn(cmd, args, { windowsHide: true }); } catch (e) { return resolve({ ok: false, message: e.message }); }
    const stop = (why) => { if (finished) return; try { p.kill("SIGINT"); } catch (e) {} end({ why }); };
    const ok = () => { if (started) return; started = true; jobs.set(id, { stop: () => stop("stopped"), kind: "listen" }); timer = setTimeout(() => stop("time"), seconds * 1000); resolve({ ok: true, live: true, seconds }); };
    p.stdout.on("data", (d) => { ok(); buf = Buffer.concat([buf, d]); try { const r = readPcap(buf, st); st = r.st; buf = r.rest; for (const fr of r.frames) { const n = parseFrame(fr.data, fr.linktype); if (n) found(n); } } catch (e) { buf = Buffer.alloc(0); } });
    p.stderr.on("data", (d) => { err += d; if (/listening on/i.test(err)) ok(); });
    p.on("error", (e) => { if (!started) { started = true; resolve({ ok: false, message: e.code === "ENOENT" ? `tcpdump is not on this computer.${MAC ? "" : " Install it (sudo apt install tcpdump)."}` : e.message }); } });
    p.on("close", () => {
      if (!started) { started = true; resolve({ ok: false, message: /permission|not permitted|privilege|denied/i.test(err) ? `Listening needs permission: ${MAC ? "install Wireshark's ChmodBPF, or run NetConfig with sudo" : "run once: sudo setcap cap_net_raw,cap_net_admin=eip $(which tcpdump)"}.` : /no such device|doesn't exist|not found/i.test(err) ? `There is no adapter called ${iface}.` : `tcpdump: ${err.trim() || "it stopped"}` }); return; }
      end({ why: "closed" });
    });
    setTimeout(ok, 4000);
  });
}

// ---------- DHCP: every server that answers a discover ----------
function dhcpDiscover(mac, xid) {
  const b = Buffer.alloc(300); b[0] = 1; b[1] = 1; b[2] = 6; b.writeUInt32BE(xid, 4); b.writeUInt16BE(0x8000, 10);   // broadcast the answer: this computer may already have an address
  mac.copy(b, 28); b.writeUInt32BE(0x63825363, 236);
  const opts = [53, 1, 1, 61, 7, 1, ...mac, 55, 6, 1, 3, 6, 15, 51, 54, 255]; Buffer.from(opts).copy(b, 240);
  return b;
}
function dhcpOffer(m, xid) {
  if (m.length < 240 || m[0] !== 2 || m.readUInt32BE(4) !== xid || m.readUInt32BE(236) !== 0x63825363) return null;
  const o = {}; let i = 240; while (i < m.length) { const c = m[i]; if (c === 255) break; if (c === 0) { i++; continue; } o[c] = m.slice(i + 2, i + 2 + m[i + 1]); i += 2 + m[i + 1]; }
  if (!o[53] || o[53][0] !== 2) return null;
  const ips = (b) => (b ? [...Array(Math.floor(b.length / 4))].map((_, k) => [...b.slice(k * 4, k * 4 + 4)].join(".")) : []);
  return { server: ips(o[54])[0] || "", ip: [...m.slice(16, 20)].join("."), mask: ips(o[1])[0] || "", router: ips(o[3])[0] || "", dns: ips(o[6]), domain: o[15] ? ascii(o[15]) : "", lease: o[51] ? o[51].readUInt32BE(0) : 0, relay: [...m.slice(24, 28)].join(".") };
}
async function dhcpCheck(o) {
  const ifc = wiredIfaces().find((i) => i.name === o.iface) || wiredIfaces()[0], mac = macBytes(o.mac || (ifc && ifc.mac));
  if (!mac) return { ok: false, message: "No network adapter with a MAC address was found." };
  const wait = Math.max(2, Math.min(15, +o.seconds || 4)) * 1000, xid = (Math.random() * 0xffffffff) >>> 0;
  const sock = dgram.createSocket({ type: "udp4", reuseAddr: true });
  try { await new Promise((r, j) => { sock.once("error", j); sock.bind(68, "0.0.0.0", () => { sock.removeListener("error", j); r(); }); }); }
  catch (e) { try { sock.close(); } catch (x) {} return { ok: false, code: e.code, message: e.code === "EACCES" ? (WIN ? "The DHCP check needs NetConfig run as administrator." : "The DHCP check needs permission for port 68: run NetConfig with sudo, or once: sudo setcap cap_net_bind_service=eip on the NetConfig program.") : e.code === "EADDRINUSE" ? "Another program on this computer holds the DHCP client port (68), so the DHCP check can't listen." : e.message }; }
  sock.setBroadcast(true);
  const offers = [], t0 = Date.now();
  sock.on("message", (m, ri) => { const of = dhcpOffer(m, xid); if (of) offers.push({ ...of, from: ri.address, ms: Date.now() - t0 }); });
  try { await new Promise((r, j) => sock.send(dhcpDiscover(mac, xid), 67, "255.255.255.255", (e) => (e ? j(e) : r()))); }
  catch (e) { sock.close(); return { ok: false, message: `The DHCP discover couldn't be sent: ${e.message}` }; }
  await new Promise((r) => setTimeout(r, wait)); sock.close();
  return { ok: true, ...dhcpVerdict(offers, o.expect) };
}
// Two servers offering = one is rogue. Which: the one that isn't expected (the IP plan's DHCP server, or the one that
// gave this computer its address); without that, it can't be told, so both are listed.
function dhcpVerdict(offers, expect = "") {
  const by = new Map(); for (const of of offers) { const k = of.server || of.from; if (!by.has(k)) by.set(k, of); }
  const servers = [...by.values()].sort((a, b) => a.ms - b.ms);
  const rogue = servers.length > 1 ? servers.filter((s) => expect ? (s.server || s.from) !== expect : true) : expect && servers.length === 1 && (servers[0].server || servers[0].from) !== expect ? servers : [];
  return { servers, rogue: rogue.map((s) => s.server || s.from), firstMs: servers[0] ? servers[0].ms : null };
}

// ---------- link speed and duplex ----------
function parseLink(plat, text, ifc = {}) {
  const t = String(text || "");
  if (plat === "win32") {
    let rows = []; try { rows = JSON.parse(t); if (!Array.isArray(rows)) rows = [rows]; } catch (e) { return null; }
    const want = String(ifc.mac || "").toLowerCase().replace(/[^0-9a-f]/g, "");
    const r = rows.find((x) => String(x.MacAddress || "").toLowerCase().replace(/[^0-9a-f]/g, "") === want) || rows.find((x) => x.Name === ifc.name); if (!r) return null;
    return { up: /up/i.test(r.Status || ""), speed: String(r.LinkSpeed || "").replace(/\s+/g, " "), duplex: r.FullDuplex === false ? "half" : r.FullDuplex === true ? "full" : "", desc: r.InterfaceDescription || "" };
  }
  if (plat === "darwin") {
    const m = t.match(/media:.*?\(([^)<]+?)\s*(?:<([^>]*)>)?\)/), st = t.match(/status:\s*(\w+)/);
    if (!m && !st) return null;
    const s = m ? m[1].trim() : "", mb = s.match(/^(\d+)(G?)base/i);
    return { up: st ? st[1] === "active" : false, speed: mb ? (mb[2] ? `${mb[1]} Gbps` : +mb[1] >= 1000 ? `${+mb[1] / 1000} Gbps` : `${mb[1]} Mbps`) : s, duplex: m && m[2] ? (/full/.test(m[2]) ? "full" : /half/.test(m[2]) ? "half" : "") : "", desc: s };
  }
  const [speed, duplex, state] = t.split("\n").map((x) => x.trim());
  const sp = +speed;
  return { up: state === "up", speed: sp > 0 ? (sp >= 1000 ? `${sp / 1000} Gbps` : `${sp} Mbps`) : "", duplex: duplex === "full" || duplex === "half" ? duplex : "", desc: "" };
}
async function linkInfo(ifc) {
  if (!ifc) return null;
  if (WIN) { const r = await runCmd("powershell", ["-NoProfile", "-NonInteractive", "-Command", "Get-NetAdapter | Select-Object Name,InterfaceDescription,Status,LinkSpeed,FullDuplex,MacAddress | ConvertTo-Json"], 20000); return parseLink("win32", r.out, ifc); }
  if (MAC) { const r = await runCmd("ifconfig", [ifc.name]); return parseLink("darwin", r.out, ifc); }
  const rd = (f) => { try { return fs.readFileSync(`/sys/class/net/${ifc.name}/${f}`, "utf8").trim(); } catch (e) { return ""; } };
  return parseLink("linux", [rd("speed"), rd("duplex"), rd("operstate")].join("\n"), ifc);
}

// ---------- the network jack test ----------
const pingArgs = (host) => WIN ? ["-n", "1", "-w", "1500", host] : MAC ? ["-c", "1", "-W", "1500", host] : ["-c", "1", "-W", "2", host];
const pingMs = (out) => { const m = String(out).match(/(?:time|zeit|temps|tiempo)[=<]\s*([\d.]+)\s*ms/i) || String(out).match(/[=<]\s*([\d.]+)\s*ms/i); return m && /ttl/i.test(out) ? +m[1] : null; };
async function pingN(host, n = 4) { const ms = []; for (let i = 0; i < n; i++) { const r = await runCmd("ping", pingArgs(host), 5000); const t = pingMs(r.out); if (t != null) ms.push(t); } return { sent: n, got: ms.length, avg: ms.length ? +(ms.reduce((a, b) => a + b, 0) / ms.length).toFixed(1) : null, max: ms.length ? Math.max(...ms) : null }; }
async function gateway() {
  const { _test: L } = require("./lookups");
  const cmd = WIN ? ["route", ["print", "-4"]] : MAC ? ["netstat", ["-rn", "-f", "inet"]] : ["ip", ["-4", "route"]];
  const r = await runCmd(...cmd); return L.gatewayOf(r.out);
}
function tcpTime(host, port, ms = 4000) {
  return new Promise((resolve) => { const t0 = Date.now(); const s = net.connect({ host, port }); let done = false;
    const fin = (x) => { if (done) return; done = true; s.destroy(); resolve({ ...x, ms: Date.now() - t0 }); };
    s.setTimeout(ms, () => fin({ ok: false, message: "no answer" })); s.on("connect", () => fin({ ok: true })); s.on("error", (e) => fin({ ok: false, message: e.code === "ECONNREFUSED" ? "refused" : e.code === "ENOTFOUND" ? "name not found" : e.code || e.message })); });
}
const parseTargets = (s) => String(s || "").split(/[\s,;]+/).filter(Boolean).slice(0, 8).map((t) => { const m = t.match(/^\[?([^\]]+?)\]?(?::(\d+))?$/); return m ? { host: m[1], port: +m[2] || 443 } : null; }).filter((t) => t && /^[\w.:-]+$/.test(t.host));
async function jackTest(wc, id, o) {
  let stopped = false; jobs.set(id, { stop: () => { stopped = true; }, kind: "jack" });
  const step = (k, x) => send(wc, "lis:step", id, { k, at: Date.now(), ...x });
  const all = wiredIfaces(), ifc = all.find((i) => i.name === o.iface) || all[0];
  (async () => {
    try {
      // 1. Link
      step("link", { state: "run" });
      const ln = await linkInfo(ifc);
      step("link", { state: !ifc ? "fail" : ln && !ln.up ? "fail" : ln && ln.duplex === "half" ? "warn" : "ok", iface: ifc ? ifc.name : "", mac: ifc ? ifc.mac : "", ip: ifc ? ifc.ip : "", wifi: ifc ? ifc.wifi : false, ...(ln || {}) });
      if (stopped) return;
      // 2. DHCP
      step("dhcp", { state: "run" });
      const d = await dhcpCheck({ iface: ifc && ifc.name, expect: o.expectDhcp, seconds: o.dhcpSeconds });
      step("dhcp", d.ok ? { state: !d.servers.length ? "fail" : d.rogue.length ? "fail" : d.firstMs > 1000 ? "warn" : "ok", ...d } : { state: "skip", message: d.message });
      if (stopped) return;
      // 3. Gateway
      step("gateway", { state: "run" });
      const gw = await gateway();
      if (!gw) step("gateway", { state: "fail", message: "This computer has no default gateway." });
      else { const p = await pingN(gw, 4); step("gateway", { state: !p.got ? "fail" : p.got < p.sent ? "warn" : "ok", gw, ...p }); }
      if (stopped) return;
      // 4. DNS
      step("dns", { state: "run" });
      const name = /^[\w.-]+$/.test(o.dnsName || "") ? o.dnsName : "www.google.com", servers = dns.getServers().filter((s) => !/^(fe80|::1$|127\.)/.test(s)).slice(0, 4), res = [];
      for (const s of servers) { const r = new dns.promises.Resolver({ timeout: 2500, tries: 1 }); r.setServers([s]); const t0 = Date.now();
        try { const a = await r.resolve4(name); res.push({ server: s, ok: true, ms: Date.now() - t0, answer: a[0] }); } catch (e) { res.push({ server: s, ok: false, ms: Date.now() - t0, message: e.code || e.message }); } }
      step("dns", { state: !res.length || !res.some((r) => r.ok) ? "fail" : res.some((r) => !r.ok) || Math.min(...res.filter((r) => r.ok).map((r) => r.ms)) > 300 ? "warn" : "ok", name, servers: res });
      if (stopped) return;
      // 5. Targets
      step("targets", { state: "run" });
      const ts = parseTargets(o.targets || "1.1.1.1:443 www.google.com:443"), out = [];
      for (const t of ts) out.push({ ...t, ...(await tcpTime(t.host, t.port)) });
      step("targets", { state: !out.length ? "skip" : out.every((r) => r.ok) ? "ok" : out.some((r) => r.ok) ? "warn" : "fail", targets: out });
    } catch (e) { step("error", { state: "fail", message: e.message }); }
    finally { jobs.delete(id); send(wc, "lis:end", id, { stopped }); }
  })();
  return { ok: true, iface: ifc ? ifc.name : "" };
}

// ---------- Network watch: rogue DHCP servers and IP conflicts, while the tab is open ----------
// (market report, Should 34: "rogue DHCP detection", and "duplicate IP and rogue DHCP server detection", SoftPerfect's.)
//   DHCP   a discover every few minutes (every OS); Mac and Linux also hear every DHCP answer on the wire (tcpdump).
//          A server not on the allowed list, or a second server when none is listed, is an alarm.
//   ARP    the computer's ARP table every 30 seconds (every OS) and, on Mac and Linux, every ARP packet on the wire:
//          one IP answered by two MACs is an IP conflict (or ARP spoofing); a new MAC for the gateway is an alarm.
// Each finding goes to the page as { kind: "dhcp" | "arp" | "info", level: "alarm" | "warn" | "info", text, ... }.
function arpFrame(f) {
  if (f.length < 42) return null; let off = 12, et = f.readUInt16BE(off); while (et === 0x8100 && f.length >= off + 6) { off += 4; et = f.readUInt16BE(off); }
  if (et !== 0x0806) return null; const a = f.slice(off + 2); if (a.length < 28 || a.readUInt16BE(2) !== 0x0800 || a[4] !== 6 || a[5] !== 4) return null;
  return { op: a.readUInt16BE(6), mac: macStr(a, 8), ip: [...a.slice(14, 18)].join("."), target: [...a.slice(24, 28)].join(".") };
}
function dhcpFrame(f) {   // a DHCP answer from a server (UDP 67 -> 68) in an Ethernet frame
  let off = 12, et = f.readUInt16BE(off); while (et === 0x8100 && f.length >= off + 6) { off += 4; et = f.readUInt16BE(off); }
  if (et !== 0x0800) return null; const ip = f.slice(off + 2); const ihl = (ip[0] & 15) * 4; if (ip[9] !== 17 || ip.length < ihl + 8) return null;
  const sport = ip.readUInt16BE(ihl), dport = ip.readUInt16BE(ihl + 2); if (sport !== 67 || dport !== 68) return null;
  const m = ip.slice(ihl + 8); if (m.length < 240 || m[0] !== 2 || m.readUInt32BE(236) !== 0x63825363) return null;
  const o = {}; let i = 240; while (i < m.length) { const c = m[i]; if (c === 255) break; if (c === 0) { i++; continue; } o[c] = m.slice(i + 2, i + 2 + m[i + 1]); i += 2 + m[i + 1]; }
  const type = o[53] ? o[53][0] : 0; if (type !== 2 && type !== 5) return null;
  return { type: type === 2 ? "offer" : "ack", server: o[54] && o[54].length === 4 ? [...o[54]].join(".") : [...ip.slice(12, 16)].join("."), from: macStr(f, 6), ip: [...m.slice(16, 20)].join("."), client: macStr(m, 28) };
}
// The memory of a watch: what each IP's MAC has been, and which DHCP servers answered. Pure, so it can be tested.
function watchState(allowed = [], gw = "") { return { allowed: allowed.filter(isIp), gw, ipMac: new Map(), flips: new Map(), servers: new Map() }; }
function seeArp(st, ip, mac, now = Date.now()) {
  if (!isIp(ip) || ip === "0.0.0.0" || !mac || mac === "00:00:00:00:00:00" || mac === "ff:ff:ff:ff:ff:ff") return null;
  const prev = st.ipMac.get(ip); st.ipMac.set(ip, { mac, at: now });
  if (!prev) return st.gw === ip ? { kind: "arp", level: "info", ip, mac, text: `Gateway ${ip} is at ${mac}.` } : null;
  if (prev.mac === mac) return null;
  const k = `${ip}|${[prev.mac, mac].sort().join("|")}`, n = (st.flips.get(k) || 0) + 1; st.flips.set(k, n);
  if (ip === st.gw) return { kind: "arp", level: "alarm", ip, mac, old: prev.mac, text: `The gateway ${ip} moved from ${prev.mac} to ${mac}. If the router wasn't replaced, someone may be spoofing it (ARP spoofing).` };
  return { kind: "arp", level: n >= 2 ? "alarm" : "warn", ip, mac, old: prev.mac, text: n >= 2 ? `IP conflict: ${ip} is used by both ${prev.mac} and ${mac}.` : `${ip} moved from ${prev.mac} to ${mac} (a replaced device, or an IP conflict if it moves back).` };
}
function seeDhcp(st, server, extra = {}) {
  if (!server) return null; const first = !st.servers.has(server); st.servers.set(server, { at: Date.now(), ...extra }); if (!first) return null;
  const rogue = st.allowed.length ? !st.allowed.includes(server) : st.servers.size > 1;
  return { kind: "dhcp", level: rogue ? "alarm" : "info", server, ...extra, text: rogue ? `Rogue DHCP server: ${server}${extra.from ? ` (MAC ${extra.from})` : ""} is handing out addresses${extra.ip ? `, like ${extra.ip}` : ""}.` : `DHCP server ${server} answered${extra.ip ? `, offering ${extra.ip}` : ""}.` };
}
async function watch(wc, id, o) {
  const all = wiredIfaces(), ifc = all.find((i) => i.name === o.iface) || all[0]; if (!ifc) return { ok: false, message: "No network adapter with a MAC address was found." };
  const st = watchState(String(o.allowed || "").split(/[\s,;]+/), await gateway()), every = Math.max(1, Math.min(60, +o.dhcpMinutes || 5)) * 60000;
  const ev = (e) => { if (e) send(wc, "lis:found", id, { at: Date.now(), ...e }); };
  const { _test: NT } = require("./nettools"); let stopped = false, p = null; const timers = [];
  const stop = () => { if (stopped) return; stopped = true; timers.forEach(clearInterval); try { p && p.kill("SIGINT"); } catch (e) {} jobs.delete(id); send(wc, "lis:end", id, {}); };
  jobs.set(id, { stop, kind: "watch" });
  const arpPoll = async () => { const r = await runCmd(WIN ? "arp" : MAC ? "/usr/sbin/arp" : "arp", WIN ? ["-a"] : ["-an"], 8000); for (const [ip, mac] of NT.parseArp(r.out)) ev(seeArp(st, ip, mac)); };
  const dhcpPoll = async () => { const r = await dhcpCheck({ iface: ifc.name, seconds: 4 }); if (stopped) return; if (!r.ok) return ev({ kind: "info", level: "warn", text: r.message });
    if (!r.servers.length) ev({ kind: "dhcp", level: "warn", text: "No DHCP server answered the check." }); for (const s of r.servers) ev(seeDhcp(st, s.server || s.from, { ip: s.ip, ms: s.ms })); };
  ev({ kind: "info", level: "info", text: `Watching ${ifc.name}${st.gw ? `, gateway ${st.gw}` : ""}. DHCP is checked every ${every / 60000} min, the ARP table every 30 s.` });
  await arpPoll(); dhcpPoll();
  timers.push(setInterval(arpPoll, 30000), setInterval(dhcpPoll, every));
  if (!WIN) {   // and live, from the wire
    try { p = spawn("tcpdump", ["-i", ifc.name, "-U", "-n", "-s", "600", "-w", "-", "arp or (udp src port 67 and udp dst port 68)"], { windowsHide: true }); } catch (e) { p = null; }
    if (p) { let buf = Buffer.alloc(0), ps = null;
      p.on("error", () => ev({ kind: "info", level: "info", text: "tcpdump isn't here, so only the timed checks run." }));
      p.stdout.on("data", (d) => { buf = Buffer.concat([buf, d]); try { const r = readPcap(buf, ps); ps = r.st; buf = r.rest;
        for (const fr of r.frames) { const a = arpFrame(fr.data); if (a) ev(seeArp(st, a.ip, a.mac)); const dh = dhcpFrame(fr.data); if (dh) ev(seeDhcp(st, dh.server, { from: dh.from, ip: dh.ip })); } } catch (e) { buf = Buffer.alloc(0); } });
      p.on("close", () => { if (!stopped) ev({ kind: "info", level: "info", text: "Listening on the wire isn't allowed here (capture permission), so only the timed checks run." }); }); }
  }
  return { ok: true, iface: ifc.name, gateway: st.gw };
}

// ---------- Quick capture with a summary (market report, Nice 49: "supply the capture and the explanation") ----------
// tcpdump (Mac, Linux) or pktmon (Windows) to a .pcapng in Downloads that Wireshark opens; then NetConfig reads it and
// sums it up: protocols, who talked most, conversations, names looked up (DNS) and sites opened (TLS SNI), TCP resets,
// broadcasts and ARP, DHCP. The page can hand that summary to the AI to explain.
const PORTS = { 20: "FTP data", 21: "FTP", 22: "SSH", 23: "Telnet", 25: "SMTP", 53: "DNS", 67: "DHCP", 68: "DHCP", 69: "TFTP", 80: "HTTP", 110: "POP3", 123: "NTP", 137: "NetBIOS", 138: "NetBIOS", 139: "SMB", 143: "IMAP", 161: "SNMP", 162: "SNMP trap", 389: "LDAP", 443: "HTTPS", 445: "SMB", 465: "SMTPS", 514: "Syslog", 587: "SMTP", 636: "LDAPS", 853: "DNS over TLS", 993: "IMAPS", 1812: "RADIUS", 1813: "RADIUS acct", 1900: "SSDP", 3389: "RDP", 5060: "SIP", 5061: "SIP TLS", 5353: "mDNS", 5355: "LLMNR", 8080: "HTTP alt", 8443: "HTTPS alt" };
function qname(b, off) { const out = []; let jumps = 0; while (off < b.length && jumps < 10) { const l = b[off]; if (!l) break; if ((l & 0xc0) === 0xc0) { off = ((l & 0x3f) << 8) | b[off + 1]; jumps++; continue; } out.push(b.slice(off + 1, off + 1 + l).toString("latin1")); off += 1 + l; } return out.join("."); }
function tlsSni(p) {   // the server name in a TLS ClientHello, or ""
  try { if (p.length < 50 || p[0] !== 22 || p[5] !== 1) return ""; let o = 9 + 2 + 32; o += 1 + p[o]; o += 2 + p.readUInt16BE(o); o += 1 + p[o]; const end = o + 2 + p.readUInt16BE(o); o += 2;
    while (o + 4 <= end && o + 4 <= p.length) { const t = p.readUInt16BE(o), l = p.readUInt16BE(o + 2); if (t === 0) { const nl = p.readUInt16BE(o + 7); return p.slice(o + 9, o + 9 + nl).toString("latin1"); } o += 4 + l; } } catch (e) {} return ""; }
function summarize(frames) {
  const S = { frames: 0, bytes: 0, first: null, last: null, proto: {}, talkers: {}, convs: {}, dns: {}, sni: {}, resets: 0, syns: 0, synacks: 0, bcast: 0, arp: 0, arpReq: 0, dhcp: 0, icmp: 0, lldp: 0, stp: 0, ipv6: 0, other: 0 };
  const add = (o, k, n = 1) => { o[k] = (o[k] || 0) + n; };
  for (const fr of frames) {
    let f = fr.data;
    if (fr.linktype === 113 && f.length >= 16) f = Buffer.concat([Buffer.alloc(12), f.slice(14)]);          // Linux "any" (SLL): no MACs, the EtherType at 14
    else if (fr.linktype === 276 && f.length >= 20) f = Buffer.concat([Buffer.alloc(12), f.slice(0, 2), f.slice(20)]);   // SLL2
    else if (fr.linktype !== 1) { S.other++; continue; }
    if (f.length < 14) { S.other++; continue; } S.frames++; S.bytes += f.length;
    if (f[0] & 1) S.bcast++;
    let off = 12, et = f.readUInt16BE(off); while (et === 0x8100 && f.length >= off + 6) { off += 4; et = f.readUInt16BE(off); }
    const b = f.slice(off + 2);
    if (et === 0x0806) { S.arp++; if (b.length >= 8 && b.readUInt16BE(6) === 1) S.arpReq++; add(S.proto, "ARP"); continue; }
    if (et === 0x88cc) { S.lldp++; add(S.proto, "LLDP"); continue; }
    if (et <= 1500) { if (b[0] === 0x42 && b[1] === 0x42) { S.stp++; add(S.proto, "Spanning tree"); } else if (b[0] === 0xaa) add(S.proto, "CDP / other 802.3"); else add(S.proto, "Other 802.3"); continue; }
    if (et === 0x86dd) { S.ipv6++; add(S.proto, "IPv6"); continue; }
    if (et !== 0x0800 || b.length < 20) { add(S.proto, `EtherType 0x${et.toString(16)}`); continue; }
    const ihl = (b[0] & 15) * 4, pr = b[9], src = [...b.slice(12, 16)].join("."), dst = [...b.slice(16, 20)].join("."), len = b.readUInt16BE(2);
    add(S.talkers, src, len);
    if (pr === 1) { S.icmp++; add(S.proto, "ICMP (ping)"); add(S.convs, `${src} > ${dst} ICMP`, len); continue; }
    if ((pr !== 6 && pr !== 17) || b.length < ihl + 8) { add(S.proto, `IP protocol ${pr}`); continue; }
    const sp = b.readUInt16BE(ihl), dp = b.readUInt16BE(ihl + 2), srv = PORTS[dp] ? dp : PORTS[sp] ? sp : Math.min(sp, dp), name = PORTS[srv] || `${pr === 6 ? "TCP" : "UDP"} ${srv}`;
    add(S.proto, name);
    const a = srv === dp ? `${src} > ${dst}:${dp}` : `${dst} > ${src}:${sp}`; add(S.convs, `${a} ${pr === 6 ? "TCP" : "UDP"}`, len);
    if (pr === 6) { const fl = b[ihl + 13], doff = (b[ihl + 12] >> 4) * 4; if (fl & 4) S.resets++; if ((fl & 2) && !(fl & 16)) S.syns++; if ((fl & 2) && (fl & 16)) S.synacks++;
      if (dp === 443 || dp === 8443) { const n = tlsSni(b.slice(ihl + doff)); if (n) add(S.sni, n); } }
    else { const u = b.slice(ihl + 8);
      if ((dp === 53 || dp === 5353) && u.length > 12 && !(u[2] & 0x80)) { const n = qname(u, 12); if (n) add(S.dns, n); }
      if (dp === 67 || dp === 68) S.dhcp++; }
  }
  const top = (o, n = 10) => Object.entries(o).sort((x, y) => y[1] - x[1]).slice(0, n);
  return { frames: S.frames, bytes: S.bytes, proto: top(S.proto, 15), talkers: top(S.talkers), convs: top(S.convs), dns: top(S.dns, 15), sni: top(S.sni, 15),
    resets: S.resets, syns: S.syns, synacks: S.synacks, bcast: S.bcast, arp: S.arp, arpReq: S.arpReq, dhcp: S.dhcp, icmp: S.icmp, lldp: S.lldp, stp: S.stp, ipv6: S.ipv6, unanswered: Math.max(0, S.syns - S.synacks) };
}
const capFilterOk = (f) => !f || (/^[\w\s.:/()!&|<>=-]{1,200}$/.test(f) && !/^-/.test(f.trim()));
const qcap = { p: null, win: false, file: "", started: 0, id: "", wc: null, timer: null };
async function quickStart(wc, id, o) {
  if (qcap.p || qcap.win) return { ok: false, message: "A quick capture is already running." };
  const iface = String(o.iface || "").replace(/[^\w.:\- ]/g, ""), filter = String(o.filter || "").trim(), secs = Math.max(5, Math.min(600, +o.seconds || 30));
  if (!capFilterOk(filter)) return { ok: false, message: "The filter has characters a capture filter doesn't use. Example: host 10.0.0.5 and port 443" };
  const file = path.join(app.getPath("downloads"), `NetConfig quick capture ${new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-")}.pcapng`);
  qcap.file = file; qcap.started = Date.now(); qcap.id = id; qcap.wc = wc;
  const auto = () => { qcap.timer = setTimeout(() => quickStop(true), secs * 1000); };
  if (WIN) {
    const r = await runCmd("pktmon", ["start", "--capture", "--comp", "nics", "--pkt-size", "0", "--file-name", file.replace(/\.pcapng$/, ".etl")], 20000);
    if (r.e) return { ok: false, message: /access|admin|elevat/i.test(r.out + r.err) || r.e.code === 5 ? "Packet capture on Windows needs NetConfig run as administrator." : /already|running/i.test(r.out + r.err) ? "Another capture is running. Stop it first." : `pktmon: ${(r.err || r.out || r.e.message).trim()}` };
    qcap.win = true; auto(); return { ok: true, file, seconds: secs, filtered: false };
  }
  return new Promise((resolve) => { let err = "", done = false;
    const p = spawn("tcpdump", ["-i", iface || (MAC ? "en0" : "any"), "-n", "-s", "0", "-c", "200000", "-w", file, ...(filter ? [filter] : [])], { windowsHide: true });
    const fin = (r) => { if (done) return; done = true; if (r.ok) { qcap.p = p; auto(); } resolve(r); };
    p.stderr.on("data", (d) => { err += d; if (/listening on/i.test(err)) fin({ ok: true, file, seconds: secs, filtered: !!filter }); });
    p.on("error", (e) => fin({ ok: false, message: e.code === "ENOENT" ? "tcpdump is not on this computer." : e.message }));
    p.on("close", () => { if (qcap.p === p) { qcap.p = null; clearTimeout(qcap.timer); quickDone(); }
      fin({ ok: false, message: /permission|not permitted|privilege|denied/i.test(err) ? `Capturing needs permission: ${MAC ? "install Wireshark's ChmodBPF, or run NetConfig with sudo" : "sudo setcap cap_net_raw,cap_net_admin=eip $(which tcpdump)"}.` : /syntax|parse/i.test(err) ? `The filter isn't valid: ${err.trim().split("\n").pop()}` : `tcpdump: ${err.trim() || "it stopped"}` }); });
    setTimeout(() => fin({ ok: true, file, seconds: secs, filtered: !!filter }), 4000); });
}
function quickRead(file) {
  let size = 0; try { size = fs.statSync(file).size; } catch (e) { return { ok: false, message: "The capture file wasn't made." }; }
  if (size > 300e6) return { ok: true, file, size, summary: null, message: "The capture is over 300 MB: open it in Wireshark." };
  try { return { ok: true, file, size, summary: summarize(readPcap(fs.readFileSync(file)).frames) }; } catch (e) { return { ok: true, file, size, summary: null, message: `The capture couldn't be read here (${e.message}); Wireshark can open it.` }; }
}
function quickDone() { const r = quickRead(qcap.file); send(qcap.wc, "lis:end", qcap.id, { ...r, seconds: Math.round((Date.now() - qcap.started) / 1000) }); jobs.delete(qcap.id); }
async function quickStop() {
  clearTimeout(qcap.timer);
  if (qcap.win) { qcap.win = false; const etl = qcap.file.replace(/\.pcapng$/, ".etl"); await runCmd("pktmon", ["stop"], 30000); await runCmd("pktmon", ["etl2pcap", etl, "--out", qcap.file], 120000); try { fs.unlinkSync(etl); } catch (e) {} quickDone(); return { ok: true }; }
  if (qcap.p) { try { qcap.p.kill("SIGINT"); } catch (e) {} }   // its close event reads the file and reports
  return { ok: true };
}

function register(isApp) {
  const okFrom = (e) => isApp(e.senderFrame ? e.senderFrame.url : e.sender.getURL());
  const h = (ch, fn) => ipcMain.handle(ch, async (e, ...a) => { if (!okFrom(e)) return { ok: false, message: "not allowed" }; try { return await fn(e.sender, ...a); } catch (err) { return { ok: false, message: err.message }; } });
  h("lis:ifaces", () => ({ ok: true, platform: process.platform, ifaces: wiredIfaces() }));
  h("lis:neighbours", (wc, id, o) => { if ([...jobs.values()].some((j) => j.kind === "listen")) return { ok: false, message: "NetConfig is already listening to the switch." }; return neighbours(wc, id, o || {}); });
  h("lis:jack", (wc, id, o) => jackTest(wc, id, o || {}));
  h("lis:stop", (wc, id) => { const j = jobs.get(id); if (j) j.stop(); return { ok: true }; });
  h("lis:dhcp", (wc, o) => dhcpCheck(o || {}));
  h("lis:watch", (wc, id, o) => watch(wc, id, o || {}));
  h("lis:capStart", async (wc, id, o) => { const r = await quickStart(wc, id, o || {}); if (r.ok) jobs.set(id, { stop: () => quickStop(), kind: "capture" }); return r; });
  h("lis:capShow", (wc, f) => { if (typeof f === "string" && f.startsWith(app.getPath("downloads"))) require("electron").shell.showItemInFolder(f); return { ok: true }; });
  h("net:wol", (wc, o) => wol(o || {}));
}
function closeFor() { for (const [, j] of jobs) { try { j.stop(); } catch (e) {} } }
const busy = () => [[...jobs.values()].some((j) => j.kind === "listen") && "Listening to the switch (LLDP / CDP)", [...jobs.values()].some((j) => j.kind === "watch") && "Network watch (rogue DHCP and IP conflicts)", [...jobs.values()].some((j) => j.kind === "capture") && "Quick capture"].filter(Boolean);

module.exports = { register, closeFor, busy, _test: { macBytes, magicPacket, wolTargets, wol, readPcap, readPcapng, parseFrame, parseLldp, parseCdp, neighbourKey, listenCmd, wiredIfaces, dhcpDiscover, dhcpOffer, dhcpVerdict, parseLink, pingMs, parseTargets, tcpTime, arpFrame, dhcpFrame, watchState, seeArp, seeDhcp, summarize, tlsSni, capFilterOk } };
