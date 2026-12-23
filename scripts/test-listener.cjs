const Module = require("module"); const fake = { ipcMain: { handle() {} }, app: { getPath: () => require("os").tmpdir() } };
const o = Module._load; Module._load = function (r, ...a) { return r === "electron" ? fake : o.call(this, r, ...a); };
// Checks listener.js (switch port finder, network jack test, Wake-on-LAN) without Electron or a switch: node scripts/test-listener.cjs
const { _test: T } = require("../electron/listener.js");
const dgram = require("dgram"), net = require("net");
let fail = 0; const ok = (c, m) => { console.log((c ? "  ✓ " : "  ✗ ") + m); if (!c) fail++; };
const hex = (s) => Buffer.from(s.replace(/\s+/g, ""), "hex");

// ---- an LLDP frame as a Cisco / Aruba / HPE switch sends it ----
const tlv = (type, v) => { const b = Buffer.alloc(2); b.writeUInt16BE((type << 9) | v.length); return Buffer.concat([b, v]); };
const org = (oui, sub, d) => tlv(127, Buffer.concat([hex(oui), Buffer.from([sub]), d]));
const u16 = (n) => { const b = Buffer.alloc(2); b.writeUInt16BE(n); return b; };
const lldpBody = Buffer.concat([
  tlv(1, Buffer.concat([Buffer.from([4]), hex("00 1b 54 aa bb cc")])),          // chassis: MAC
  tlv(2, Buffer.concat([Buffer.from([5]), Buffer.from("Gi1/0/24")])),          // port: interface name
  tlv(3, u16(120)),
  tlv(4, Buffer.from("Room 214 wall jack")),
  tlv(5, Buffer.from("SW-Floor2")),
  tlv(6, Buffer.from("Cisco IOS Software, C9200L")),
  tlv(7, Buffer.concat([u16(0x0014), u16(0x0004)])),                           // bridge + router, bridge on
  tlv(8, Buffer.concat([Buffer.from([5, 1, 10, 20, 0, 2]), Buffer.from([2]), hex("00000001"), Buffer.from([0])])),
  org("0080c2", 1, u16(20)),                                                    // port VLAN 20
  org("0080c2", 3, Buffer.concat([u16(20), Buffer.from([5]), Buffer.from("Staff")])),
  org("0012bb", 2, Buffer.from([1, 0x40 | (110 >> 7), ((110 & 0x7f) << 1), 0x00])),   // LLDP-MED voice VLAN 110, tagged
  org("00120f", 4, u16(1500)),
  tlv(0, Buffer.alloc(0))]);
const eth = (dst, src, et, body) => Buffer.concat([hex(dst), hex(src), u16(et), body]);
const lldp = eth("0180c200000e", "001b54aabb98", 0x88cc, lldpBody);
let n = T.parseFrame(lldp);
ok(n && n.proto === "LLDP" && n.name === "SW-Floor2" && n.portId === "Gi1/0/24" && n.portDesc === "Room 214 wall jack", "LLDP: switch name, port and port description");
ok(n && n.chassisId === "00:1b:54:aa:bb:cc" && n.ttl === 120 && n.mgmt[0] === "10.20.0.2", "LLDP: chassis MAC, TTL and management address");
ok(n && n.vlan === 20 && n.vlans[0].name === "Staff" && n.voiceVlan === 110 && n.voiceTagged === true, "LLDP: port VLAN, VLAN name and LLDP-MED voice VLAN");
ok(n && n.caps.includes("Bridge") && n.caps.includes("Router") && n.enabled.join() === "Bridge" && n.mtu === 1500, "LLDP: capabilities and frame size");
const tagged = eth("0180c200000e", "001b54aabb98", 0x8100, Buffer.concat([u16(20), u16(0x88cc), lldpBody]));
ok((T.parseFrame(tagged) || {}).name === "SW-Floor2", "LLDP inside an 802.1Q tag is read too");

// ---- a CDP frame (802.3 length + LLC/SNAP) ----
const ct = (type, v) => Buffer.concat([u16(type), u16(v.length + 4), v]);
const addr = (ip) => Buffer.concat([hex("00000001"), Buffer.from([1, 1, 0xcc]), u16(4), Buffer.from(ip.split(".").map(Number))]);
const cdpBody = Buffer.concat([Buffer.from([2, 180]), u16(0),
  ct(1, Buffer.from("SW-Lobby.hotel.local")), ct(2, addr("10.10.0.3")), ct(3, Buffer.from("FastEthernet0/7")), ct(4, hex("00000028")),
  ct(5, Buffer.from("Cisco IOS Software, C2960 Software (C2960-LANBASEK9-M), Version 15.0(2)SE11")), ct(6, Buffer.from("cisco WS-C2960-24TT-L")),
  ct(0x0a, u16(30)), ct(0x0b, Buffer.from([1])), ct(0x0e, Buffer.concat([Buffer.from([1]), u16(130)]))]);
const llc = Buffer.concat([hex("aaaa03 00000c 2000"), cdpBody]);
const cdp = Buffer.concat([hex("01000ccccccc"), hex("0019e8112233"), u16(llc.length), llc]);
n = T.parseFrame(cdp);
ok(n && n.proto === "CDP" && n.name === "SW-Lobby.hotel.local" && n.portId === "FastEthernet0/7" && n.platform === "cisco WS-C2960-24TT-L", "CDP: device, port and platform");
ok(n && n.vlan === 30 && n.voiceVlan === 130 && n.duplex === "full" && n.mgmt[0] === "10.10.0.3" && n.caps.includes("Switch"), "CDP: native VLAN, voice VLAN, duplex, address, switch");
ok(T.parseFrame(eth("ffffffffffff", "001122334455", 0x0800, Buffer.alloc(40))) === null, "an ordinary IPv4 frame is not a neighbour");
ok(T.neighbourKey(T.parseFrame(lldp)) === T.neighbourKey(T.parseFrame(tagged)), "the same switch port heard twice is one neighbour");

// ---- pcap (tcpdump -w -, read in pieces) and pcapng (pktmon etl2pcap) ----
const rec = (f) => { const h = Buffer.alloc(16); h.writeUInt32LE(f.length, 8); h.writeUInt32LE(f.length, 12); return Buffer.concat([h, f]); };
const ghdr = Buffer.alloc(24); ghdr.writeUInt32LE(0xa1b2c3d4, 0); ghdr.writeUInt16LE(2, 4); ghdr.writeUInt16LE(4, 6); ghdr.writeUInt32LE(65535, 16); ghdr.writeUInt32LE(1, 20);
const pcap = Buffer.concat([ghdr, rec(lldp), rec(cdp)]);
let st = null, rest = Buffer.alloc(0), got = [];
for (let i = 0; i < pcap.length; i += 37) { const r = T.readPcap(Buffer.concat([rest, pcap.slice(i, i + 37)]), st); st = r.st; rest = r.rest; got.push(...r.frames); }
ok(got.length === 2 && T.parseFrame(got[0].data).proto === "LLDP" && T.parseFrame(got[1].data).proto === "CDP", "pcap read as a live stream, in small pieces");
const blk = (type, body) => { const pad = (4 - (body.length % 4)) % 4, len = 12 + body.length + pad, b = Buffer.alloc(len); b.writeUInt32LE(type, 0); b.writeUInt32LE(len, 4); body.copy(b, 8); b.writeUInt32LE(len, len - 4); return b; };
const shb = blk(0x0a0d0d0a, Buffer.concat([hex("4d3c2b1a"), u16(1).reverse(), Buffer.alloc(2), Buffer.alloc(8, 0xff)]));
const idb = blk(1, Buffer.concat([Buffer.from([1, 0, 0, 0]), Buffer.from([0xff, 0xff, 0, 0])]));
const epb = (f) => { const h = Buffer.alloc(20); h.writeUInt32LE(0, 0); h.writeUInt32LE(f.length, 12); h.writeUInt32LE(f.length, 16); return blk(6, Buffer.concat([h, f])); };
const ng = T.readPcap(Buffer.concat([shb, idb, epb(cdp), epb(lldp)])).frames;
ok(ng.length === 2 && T.parseFrame(ng[0].data, ng[0].linktype).proto === "CDP" && T.parseFrame(ng[1].data, ng[1].linktype).name === "SW-Floor2", "pcapng (Windows pktmon) is read");

// ---- the commands ----
const [c1, a1] = T.listenCmd("linux", "eth1"); ok(c1 === "tcpdump" && a1.includes("eth1") && a1.includes("-w") && /88cc/.test(a1[a1.length - 1]), "Linux and Mac listen with tcpdump, only LLDP and CDP frames");
const [c2, a2] = T.listenCmd("win32", "", "C:\\t\\x.etl"); ok(c2 === "pktmon" && a2.includes("--capture") && a2.includes("C:\\t\\x.etl"), "Windows listens with pktmon");

// ---- link speed ----
ok(T.parseLink("linux", "1000\nfull\nup").speed === "1 Gbps" && T.parseLink("linux", "100\nhalf\nup").duplex === "half", "Linux link speed and duplex");
ok(JSON.stringify(T.parseLink("darwin", "en7: flags=8863\n\tmedia: autoselect (1000baseT <full-duplex,flow-control>)\n\tstatus: active\n")) === JSON.stringify({ up: true, speed: "1 Gbps", duplex: "full", desc: "1000baseT" }), "Mac ifconfig media line");
ok(T.parseLink("win32", JSON.stringify([{ Name: "Ethernet", InterfaceDescription: "Intel I219-LM", Status: "Up", LinkSpeed: "1 Gbps", FullDuplex: true, MacAddress: "00-11-22-33-44-55" }]), { mac: "00:11:22:33:44:55" }).speed === "1 Gbps", "Windows Get-NetAdapter");

// ---- DHCP ----
const mac = T.macBytes("00:11:22:33:44:55"), d = T.dhcpDiscover(mac, 0x1234abcd);
ok(d[0] === 1 && d.readUInt32BE(4) === 0x1234abcd && d.readUInt16BE(10) === 0x8000 && d.slice(28, 34).equals(mac) && d[240] === 53 && d[242] === 1, "DHCP discover: broadcast flag, our MAC, message type 1");
const offer = (server, ip) => { const b = Buffer.alloc(300); b[0] = 2; b.writeUInt32BE(0x1234abcd, 4); Buffer.from(ip.split(".").map(Number)).copy(b, 16); b.writeUInt32BE(0x63825363, 236);
  Buffer.from([53, 1, 2, 54, 4, ...server.split(".").map(Number), 1, 4, 255, 255, 255, 0, 3, 4, 10, 0, 0, 1, 6, 4, 8, 8, 8, 8, 51, 4, 0, 1, 81, 128, 255]).copy(b, 240); return b; };
const of = T.dhcpOffer(offer("10.0.0.1", "10.0.0.50"), 0x1234abcd);
ok(of && of.server === "10.0.0.1" && of.ip === "10.0.0.50" && of.router === "10.0.0.1" && of.dns[0] === "8.8.8.8" && of.lease === 86400, "DHCP offer: server, address, gateway, DNS, lease");
ok(T.dhcpOffer(offer("10.0.0.1", "10.0.0.50"), 0x99) === null, "an offer for someone else's discover is ignored");
let v = T.dhcpVerdict([{ server: "10.0.0.1", ms: 20 }, { server: "192.168.0.1", ms: 35 }, { server: "10.0.0.1", ms: 40 }]);
ok(v.servers.length === 2 && v.rogue.length === 2 && v.firstMs === 20, "two DHCP servers answer: both flagged when the right one isn't known");
v = T.dhcpVerdict([{ server: "10.0.0.1", ms: 20 }, { server: "192.168.0.1", ms: 35 }], "10.0.0.1"); ok(v.rogue.join() === "192.168.0.1", "with the expected server known, only the other one is rogue");
v = T.dhcpVerdict([{ server: "10.0.0.1", ms: 20 }]); ok(v.servers.length === 1 && !v.rogue.length, "one DHCP server: no rogue");

// ---- ping, targets ----
ok(T.pingMs("64 bytes from 10.0.0.1: icmp_seq=1 ttl=64 time=0.42 ms") === 0.42 && T.pingMs("Reply from 10.0.0.1: bytes=32 time<1ms TTL=64") === 1 && T.pingMs("Request timed out.") === null, "ping times from Linux, Mac and Windows");
ok(JSON.stringify(T.parseTargets("1.1.1.1:443, www.google.com intranet:8080")) === JSON.stringify([{ host: "1.1.1.1", port: 443 }, { host: "www.google.com", port: 443 }, { host: "intranet", port: 8080 }]), "targets: host:port, port 443 when none");

// ---- Wake-on-LAN ----
const p = T.magicPacket("00-11-22-33-44-55");
ok(p.length === 102 && p.slice(0, 6).equals(Buffer.alloc(6, 0xff)) && p.slice(6, 12).equals(mac) && p.slice(96, 102).equals(mac), "magic packet: 6 x FF then the MAC 16 times");
ok(T.magicPacket("0011.2233.4455", "01-02-03-04-05-06").length === 108 && T.magicPacket("001122334455", "nope") === null && T.magicPacket("12:34") === null, "Cisco-style MAC, SecureOn password, bad input");
const ifs = { eth0: [{ family: "IPv4", address: "192.168.1.20", netmask: "255.255.255.0", internal: false }], wlan0: [{ family: "IPv4", address: "10.5.0.9", netmask: "255.255.0.0", internal: false }], lo: [{ family: "IPv4", address: "127.0.0.1", netmask: "255.0.0.0", internal: true }] };
ok(JSON.stringify(T.wolTargets({ ip: "192.168.1.77" }, ifs)) === JSON.stringify(["192.168.1.255", "255.255.255.255", "192.168.1.77"]), "WoL to the device's own subnet broadcast, everyone, and its last IP");
ok(JSON.stringify(T.wolTargets({}, ifs)) === JSON.stringify(["192.168.1.255", "10.5.255.255", "255.255.255.255"]), "WoL with no IP: every network's broadcast");
ok(JSON.stringify(T.wolTargets({ broadcast: "10.9.9.255" }, ifs)) === JSON.stringify(["10.9.9.255"]) && T.wolTargets({ broadcast: "x" }, ifs) === null, "WoL to a chosen broadcast address");

// ---- Network watch: ARP and DHCP from the wire, and what they mean ----
const arpPkt = eth("ffffffffffff", "0019e8aabbcc", 0x0806, Buffer.concat([hex("0001 0800 06 04 0002"), hex("0019e8aabbcc"), Buffer.from([10, 0, 0, 7]), hex("000000000000"), Buffer.from([10, 0, 0, 1])]));
const ar = T.arpFrame(arpPkt); ok(ar && ar.ip === "10.0.0.7" && ar.mac === "00:19:e8:aa:bb:cc" && ar.op === 2, "an ARP reply on the wire: who has which IP");
const udpDhcp = (() => { const m = offer("192.168.0.1", "192.168.0.100"); const udp = Buffer.concat([u16(67), u16(68), u16(8 + m.length), u16(0), m]);
  const ip = Buffer.alloc(20); ip[0] = 0x45; ip[9] = 17; Buffer.from([192, 168, 0, 1]).copy(ip, 12); Buffer.from([255, 255, 255, 255]).copy(ip, 16); return eth("ffffffffffff", "c0ffee000001", 0x0800, Buffer.concat([ip, udp])); })();
const dh = T.dhcpFrame(udpDhcp); ok(dh && dh.type === "offer" && dh.server === "192.168.0.1" && dh.from === "c0:ff:ee:00:00:01" && dh.ip === "192.168.0.100", "a DHCP offer on the wire: which server, which MAC");
let w = T.watchState(["10.0.0.1"], "10.0.0.1");
ok(T.seeDhcp(w, "10.0.0.1").level === "info" && T.seeDhcp(w, "10.0.0.1") === null && T.seeDhcp(w, "192.168.0.1", { from: "c0:ff:ee:00:00:01" }).level === "alarm", "an allowed DHCP server is fine, any other is a rogue alarm, each said once");
w = T.watchState([], ""); T.seeDhcp(w, "10.0.0.1"); ok(T.seeDhcp(w, "10.0.0.2").level === "alarm", "with no allowed list, a second DHCP server is the alarm");
w = T.watchState([], "10.0.0.1");
ok(T.seeArp(w, "10.0.0.1", "00:00:0c:00:00:01").level === "info" && T.seeArp(w, "10.0.0.1", "00:00:0c:00:00:01") === null, "the gateway's MAC is noted once");
ok(T.seeArp(w, "10.0.0.1", "de:ad:be:ef:00:01").level === "alarm", "the gateway moving to another MAC is an alarm (spoofing)");
T.seeArp(w, "10.0.0.50", "00:11:22:33:44:55"); ok(T.seeArp(w, "10.0.0.50", "00:11:22:33:44:66").level === "warn", "an IP moving to a new MAC once is a warning");
ok(/IP conflict/.test(T.seeArp(w, "10.0.0.50", "00:11:22:33:44:55").text), "moving back and forth is an IP conflict");

// ---- Quick capture: the summary ----
const ip4 = (src, dst, proto, payload) => { const h = Buffer.alloc(20); h[0] = 0x45; h.writeUInt16BE(20 + payload.length, 2); h[9] = proto; Buffer.from(src.split(".").map(Number)).copy(h, 12); Buffer.from(dst.split(".").map(Number)).copy(h, 16); return eth("001122334455", "66778899aabb", 0x0800, Buffer.concat([h, payload])); };
const udp = (sp, dp, d) => Buffer.concat([u16(sp), u16(dp), u16(8 + d.length), u16(0), d]);
const tcp = (sp, dp, flags, d = Buffer.alloc(0)) => { const h = Buffer.alloc(20); h.writeUInt16BE(sp, 0); h.writeUInt16BE(dp, 2); h[12] = 0x50; h[13] = flags; return Buffer.concat([h, d]); };
const dnsQ = Buffer.concat([hex("abcd 0100 0001 0000 0000 0000"), Buffer.from([7]), Buffer.from("example"), Buffer.from([3]), Buffer.from("com"), Buffer.from([0]), hex("0001 0001")]);
const sniExt = (() => { const n = Buffer.from("portal.hotel.test"); const list = Buffer.concat([Buffer.from([0]), u16(n.length), n]); const body = Buffer.concat([u16(list.length), list]); return Buffer.concat([u16(0), u16(body.length), body]); })();
const hello = (() => { const body = Buffer.concat([hex("0303"), Buffer.alloc(32), Buffer.from([0]), u16(2), hex("1301"), Buffer.from([1, 0]), u16(sniExt.length), sniExt]);
  const hs = Buffer.concat([Buffer.from([1, 0]), u16(body.length), body]); return Buffer.concat([Buffer.from([22, 3, 1]), u16(hs.length), hs]); })();
ok(T.tlsSni(hello) === "portal.hotel.test", "TLS ClientHello: the site name (SNI)");
const caps = [ip4("10.0.0.5", "10.0.0.1", 17, udp(50000, 53, dnsQ)), ip4("10.0.0.5", "10.0.0.1", 17, udp(50001, 53, dnsQ)), ip4("10.0.0.5", "203.0.113.9", 6, tcp(51000, 443, 0x02)),
  ip4("203.0.113.9", "10.0.0.5", 6, tcp(443, 51000, 0x12)), ip4("10.0.0.5", "203.0.113.9", 6, tcp(51000, 443, 0x18, hello)), ip4("10.0.0.5", "10.0.0.9", 6, tcp(51001, 3389, 0x02)), ip4("10.0.0.9", "10.0.0.5", 6, tcp(3389, 51001, 0x14)), arpPkt, lldp].map(d => ({ linktype: 1, data: d }));
const sm = T.summarize(caps);
ok(sm.frames === 9 && sm.dns[0][0] === "example.com" && sm.dns[0][1] === 2 && sm.sni[0][0] === "portal.hotel.test", "summary: names looked up and sites opened");
ok(sm.resets === 1 && sm.syns === 2 && sm.synacks === 1 && sm.unanswered === 1 && sm.arp === 1 && sm.lldp === 1, "summary: TCP resets, unanswered SYNs, ARP and LLDP");
ok(sm.proto.find(x => x[0] === "DNS")[1] === 2 && sm.proto.some(x => x[0] === "HTTPS") && sm.proto.some(x => x[0] === "RDP") && sm.talkers[0][0] === "10.0.0.5", "summary: protocols by port and the top talker");
const sll = Buffer.concat([Buffer.alloc(14), u16(0x0800), caps[0].data.slice(14)]);
ok(T.summarize([{ linktype: 113, data: sll }]).dns[0][0] === "example.com", "Linux 'any' captures (SLL) are read too");
ok(T.capFilterOk("host 10.0.0.5 and port 443") && T.capFilterOk("") && !T.capFilterOk("-w /etc/x") && !T.capFilterOk("port 80; rm -rf /"), "capture filters: normal ones pass, options and shell characters don't");

(async () => {
  // a magic packet really goes out: a listener on 127.0.0.1 gets it
  const s = dgram.createSocket("udp4"); await new Promise(r => s.bind(0, "127.0.0.1", r)); const port = s.address().port;
  const hit = new Promise(r => s.once("message", r));
  const r = await T.wol({ mac: "00:11:22:33:44:55", broadcast: "127.0.0.1", port });
  const m = await Promise.race([hit, new Promise(r2 => setTimeout(() => r2(null), 2000))]); s.close();
  ok(r.ok && r.sent[0] === `127.0.0.1:${port}` && m && m.length === 102 && m.slice(6, 12).equals(mac), "Wake-on-LAN sends the magic packet");
  ok(!(await T.wol({ mac: "nope" })).ok, "Wake-on-LAN refuses a bad MAC");
  // the TCP target check
  const srv = net.createServer(c => c.end()); await new Promise(r2 => srv.listen(0, "127.0.0.1", r2));
  const t1 = await T.tcpTime("127.0.0.1", srv.address().port); srv.close(); const t2 = await T.tcpTime("127.0.0.1", 1);
  ok(t1.ok && typeof t1.ms === "number" && !t2.ok && t2.message === "refused", "TCP target: answered, and refused");
  console.log(fail ? `\n${fail} check(s) failed` : "\nAll listener checks passed");
  process.exit(fail ? 1 : 0);
})();
