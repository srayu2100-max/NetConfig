// Known answers for the beacon decoder (src/netconfig/tools/beacon.ts): a Wi-Fi 7 beacon built element by element,
// an old WPA2 one, the same beacon inside a .pcap and a .pcapng (radiotap), and wpa_cli's text.
// Run: node scripts/test-beacon.mjs (Node 22.18 or newer reads the .ts file as it is).
import * as B from "../src/netconfig/tools/beacon.ts";
let bad = 0; const ok = (c, m) => { console.log(`${c ? "✓" : "✗"} ${m}`); if (!c) bad++; };
const el = (id, ...bytes) => [id, bytes.flat().length, ...bytes.flat()];
const ext = (e, ...bytes) => el(255, e, ...bytes);
const macb = (m) => m.split(":").map((x) => parseInt(x, 16));
const le16 = (n) => [n & 255, n >> 8];
const ssid = [..."Office-7"].map((c) => c.charCodeAt(0));

// RSN: version 1, group CCMP, pairwise CCMP, AKMs SAE + PSK + FT-SAE, capabilities MFPC (0x80)
const rsn = el(48, le16(1), [0, 15, 172, 4], le16(1), [0, 15, 172, 4], le16(3), [0, 15, 172, 8], [0, 15, 172, 2], [0, 15, 172, 9], le16(0x80));
const rm = el(70, 0x12, 0, 0, 0, 0);            // neighbor report (bit 1) and beacon passive (bit 4)
const extcap = el(127, 0, 0, 0x08, 0, 0, 0, 0, 0); // bit 19: BSS transition
const mde = el(54, 0x34, 0x12, 0x01);           // MDID 1234, FT over DS
const load = el(11, le16(17), 153, le16(0));     // 17 clients, 153/255 = 60 %
const heop = ext(36, [0, 0, 0x02], 0x2a, le16(0xfffc), 37, 0x03, 39, 47, 0); // 6 GHz info present (bit 17), colour 42, primary 37, 160 MHz
const ehtop = ext(106, 0x01, [0, 0, 0, 0], 0x04, 63, 31); // EHT operation info: 320 MHz
const ehtcap = ext(108, 0, 0, 0);
const hecap = ext(35, [0x04, 0, 0, 0, 0, 0], new Array(11).fill(0), le16(0xfffa), le16(0xfffa));   // 2 streams, TWT responder
// Basic multi-link: control type 0, presence link ID (bit 4) + MLD caps (bit 8): 0x0110; common info length 10
const ml = ext(107, le16(0x0110), 10, macb("02:aa:bb:cc:dd:00"), 0x01, le16(0x0002),
  // per-STA profile of link 2 with its MAC: STA control link 2 + complete + MAC present (0x0032), STA info length 7
  0, 9, le16(0x0032), 7, macb("aa:bb:cc:00:00:22"));
// RNR: one 5 GHz entry (op class 128, channel 36) with TBTT length 16 (BSSID, short SSID, BSS params, PSD, MLD params: MLD ID 0, link 0)
//      and one 2.4 GHz entry (op class 81, channel 6), link 2
const rnr = el(201, le16(16 << 8), 128, 36, 0xff, macb("aa:bb:cc:00:00:20"), [1, 2, 3, 4], 0x42, 0, 0, le16(0x0000),
  le16(16 << 8), 81, 6, 0xff, macb("aa:bb:cc:00:00:22"), [1, 2, 3, 4], 0x42, 0, 0, le16(0x0002));
const ies = Uint8Array.from([...el(0, ssid), ...el(5, 0, 3, 0, 0), ...el(7, 76, 65, 32), ...load, ...rsn, ...mde, ...rm, ...extcap, ...hecap, ...heop, ...ehtcap, ...ehtop, ...ml, ...rnr, ...el(221, 0, 80, 242, 2, 1, 1)]);
const b = B.decode(ies, { bssid: "AA:BB:CC:00:00:21", dbm: -52, freqMHz: 6135 });
ok(b.ssid === "Office-7" && b.bssid === "aa:bb:cc:00:00:21", `SSID and BSSID: ${b.ssid} ${b.bssid}`);
ok(b.band === "6 GHz" && b.channel === 37 && b.width === 320, `6 GHz channel 37, 320 MHz (${b.band} ${b.channel} ${b.width})`);
ok(b.gen === "Wi-Fi 7" && b.standard === "802.11be" && b.streams === 2, `Wi-Fi 7, 2 streams (${b.gen} ${b.streams})`);
ok(b.security === "WPA2/WPA3-Personal (transition)" && b.pmf === "Capable" && b.akms.join() === "SAE,PSK,FT-SAE", `security: ${b.security}, PMF ${b.pmf}, ${b.akms}`);
ok(b.k && b.kNeighbor && b.kBeacon && b.v && b.r && b.mdid === "3412" && b.ftOverDs, `802.11k/v/r: ${B.roamText(b)}, MDID ${b.mdid}`);
ok(b.bssColor === 42 && !b.bssColorOff, `BSS colour ${b.bssColor}`);
ok(b.stations === 17 && b.utilization === 60, `BSS Load: ${b.stations} clients, ${b.utilization} %`);
ok(b.country === "LA" && b.dtim === 3 && b.wmm && b.twt, `country ${b.country}, DTIM ${b.dtim}, WMM, TWT`);
ok(b.mlo && b.mlo.mldMac === "02:aa:bb:cc:dd:00" && b.mlo.linkId === 1 && b.mlo.maxLinks === 3, `MLD ${b.mlo && b.mlo.mldMac}, this link 1, up to ${b.mlo && b.mlo.maxLinks} links`);
const links = b.mlo ? b.mlo.links.map((l) => `${l.linkId}:${l.band}:${l.channel}:${l.bssid}${l.self ? "*" : ""}`) : [];
ok(links.join(" ") === "0:5 GHz:36:aa:bb:cc:00:00:20 1:6 GHz:37:aa:bb:cc:00:00:21* 2:2.4 GHz:6:aa:bb:cc:00:00:22", `MLO links: ${links.join(" ")}`);
ok(b.rnr.length === 2 && b.rnr[0].sameSsid && b.rnr[0].colocated, "the reduced neighbor report lists 2 co-located access points");
ok(b.elements.some((e) => e.ext === 107 && /Multi-link/.test(e.name)), "the raw element list names the multi-link element");

// An older access point: WPA2-Personal, HT 40 MHz on 2.4 GHz, no PMF, nothing for roaming
const old = B.decode(Uint8Array.from([...el(0, [..."Cafe"].map((c) => c.charCodeAt(0))), ...el(3, 6), ...el(48, le16(1), [0, 15, 172, 4], le16(1), [0, 15, 172, 4], le16(1), [0, 15, 172, 2], le16(0)),
  ...el(45, le16(0), 0, [255, 255, 0, 0], new Array(21).fill(0)), ...el(61, 6, 0x05, new Array(20).fill(0))]), { privacy: true });
ok(old.security === "WPA2-Personal" && old.pmf === "Off" && old.gen === "Wi-Fi 4" && old.width === 40 && old.channel === 6 && old.band === "2.4 GHz", `WPA2, Wi-Fi 4, 40 MHz ch 6 (${old.security} ${old.gen} ${old.width} ${old.channel})`);
const f = B.findings(old).join(" ");
ok(/PMF/.test(f) && /40 MHz on 2.4 GHz/.test(f), "what to look at: PMF off, 40 MHz on 2.4 GHz");
const open = B.decode(Uint8Array.from([...el(0, [65]), ...el(3, 1)]), { privacy: false });
ok(open.security === "Open" && /Open network/.test(B.findings(open).join()), "an open network is called out");

// The same beacon inside a capture: radiotap (flags, channel, antenna signal) + 802.11 beacon header
const rt = [0, 0, ...le16(16), 0x2a, 0, 0, 0, /*flags*/ 0, /*rate*/ 0, ...le16(6135), ...le16(0), /*dBm*/ 256 - 48, 0, 0, 0].slice(0, 16);
rt.splice(2, 2, ...le16(rt.length));
const hdr = [0x80, 0, 0, 0, ...macb("ff:ff:ff:ff:ff:ff"), ...macb("aa:bb:cc:00:00:21"), ...macb("aa:bb:cc:00:00:21"), 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, ...le16(100), ...le16(0x0411)];
const frame = Uint8Array.from([...rt, ...hdr, ...ies]);
const u32 = (n) => [n & 255, (n >> 8) & 255, (n >> 16) & 255, (n >>> 24) & 255];
const pcap = Uint8Array.from([...u32(0xa1b2c3d4), ...le16(2), ...le16(4), ...u32(0), ...u32(0), ...u32(65535), ...u32(127), ...u32(0), ...u32(0), ...u32(frame.length), ...u32(frame.length), ...frame]);
if (process.env.WRITE_FIXTURE) (await import("fs")).writeFileSync(new URL("../tests/fixtures/wifi7-beacon.pcap", import.meta.url), pcap);
const c = B.fromCapture(pcap);
ok(c.frames === 1 && c.beacons.length === 1 && c.beacons[0].dbm === -48 && c.beacons[0].beaconMs === 102 && c.beacons[0].gen === "Wi-Fi 7" && c.beacons[0].channel === 37, `.pcap: ${c.frames} beacon, ${c.beacons[0] && c.beacons[0].dbm} dBm, ${c.beacons[0] && c.beacons[0].beaconMs} ms`);
const pad = (a) => [...a, ...new Array((4 - (a.length % 4)) % 4).fill(0)];
const blk = (type, body) => { const b2 = pad(body), len = 12 + b2.length; return [...u32(type), ...u32(len), ...b2, ...u32(len)]; };
const ng = Uint8Array.from([...blk(0x0a0d0d0a, [...u32(0x1a2b3c4d), ...le16(1), ...le16(0), ...u32(0xffffffff), ...u32(0xffffffff)]), ...blk(1, [...le16(127), ...le16(0), ...u32(65535)]),
  ...blk(6, [...u32(0), ...u32(0), ...u32(0), ...u32(frame.length), ...u32(frame.length), ...frame])]);
const c2 = B.fromCapture(ng);
ok(c2.beacons.length === 1 && c2.beacons[0].ssid === "Office-7" && c2.beacons[0].mlo && c2.beacons[0].mlo.links.length === 3, ".pcapng: the beacon and its 3 MLO links");
ok(/isn't a .pcap/.test(B.fromCapture(new Uint8Array(40)).err || ""), "another file is refused in words");

// wpa_cli bss RANGE=ALL and the desktop app's answer
const hex = Array.from(ies, (x) => x.toString(16).padStart(2, "0")).join("");
const w = B.parseWpaCli(`id=0\nbssid=aa:bb:cc:00:00:21\nfreq=6135\nbeacon_int=100\ncapabilities=0x0411\nlevel=-55\nie=${hex}\nssid=Office-7\nid=1\nbssid=11:22:33:44:55:66\nfreq=2437\nlevel=-70\nie=000143`);
const d = B.fromDesktop({ list: w });
ok(d.length === 2 && d[0].dbm === -55 && d[0].mlo && d[1].channel === 6 && d[1].ssid === "C", `wpa_cli: ${d.length} access points, ${d[0].dbm} dBm, ${d[1].band} ch ${d[1].channel}`);
const d64 = B.fromDesktop({ list: [{ bssid: "aa:bb:cc:00:00:21", rssi: -60, freq: 6135, ie64: Buffer.from(ies).toString("base64") }] });
ok(d64[0].bssColor === 42, "base64 elements (macOS CoreWLAN) read the same");
ok(B.beaconCsv([b]).split("\r\n").length === 2 && /WPA2\/WPA3/.test(B.beaconCsv([b])), "CSV: header and one row");
ok(B.fromHex("dd 05 00:50:f2 02 01").length === 7, "hex pasted with spaces and colons");

console.log(bad ? `\n${bad} FAILED` : "\nOK beacon decoder");
process.exit(bad ? 1 : 0);
