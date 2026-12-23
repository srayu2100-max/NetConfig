const Module = require("module"); const fake = { ipcMain: { handle() {} } };
const o = Module._load; Module._load = function (r, ...a) { return r === "electron" ? fake : o.call(this, r, ...a); };
// Checks the SNMP engine (electron/snmp.js) without Electron or a network: node scripts/test-snmp.cjs
// A stand-in agent here answers v1, v2c and v3 (built from the engine's own encoder, with the RFC 3414 key test values
// checked first so the two can't agree on a wrong answer). When Net-SNMP's snmpd and snmptrap are on this computer, the
// engine is also checked against them, the real agent most devices' SNMP comes from.
const { _test: S } = require("../electron/snmp.js");
const dgram = require("dgram"), crypto = require("crypto"), fs = require("fs"), os = require("os"), path = require("path"), { spawn, execFile, execFileSync } = require("child_process");
let fail = 0; const ok = (c, m) => { console.log((c ? "  ✓ " : "  ✗ ") + m); if (!c) fail++; };
const hex = (b) => Buffer.from(b).toString("hex");

// ---- BER ----
ok(hex(S.encOid("1.3.6.1.4.1.9.1.1208")) === "06092b0601040109018938", "an OID with numbers over 127");
ok(hex(S.intBody(-1)) === "ff" && hex(S.intBody(128)) === "0080" && hex(S.intBody(0)) === "00" && hex(S.intBody(-129)) === "ff7f", "integers in two's complement, shortest form");
const pk = S.encPdu(S.PDU.RESPONSE, 5, [["1.3.6.1.2.1.31.1.1.1.6.1", S.encValue("Counter64", "18446744073709551615")], ["1.3.6.1.2.1.1.9.0", S.encValue("i", -42)]]), back = S.decPdu(pk, S.readTlv(pk, 0)).binds;
ok(back[0].type === "Counter64" && back[0].value === "18446744073709551615" && back[1].value === -42, "Counter64 keeps every digit (as a string); negative integers stay negative");
ok(S.octets(Buffer.from([0, 0x1a, 0x2b, 0x3c, 0x4d, 0x5e])).value === "00:1a:2b:3c:4d:5e" && S.octets(Buffer.from("SW-Lobby\0")).value === "SW-Lobby", "octet strings: a MAC as hex, text as text (a trailing NUL dropped)");
ok(S.v1TrapOid({ generic: 2, enterprise: "1.3.6.1.4.1.9", specific: 0 }) === "1.3.6.1.6.3.1.1.5.3" && S.v1TrapOid({ generic: 6, enterprise: "1.3.6.1.4.1.9", specific: 17 }) === "1.3.6.1.4.1.9.0.17", "v1 traps get their v2 trap OID (RFC 3584)");
let threw = false; try { S.encValue("Integer", "abc"); } catch (e) { threw = true; } ok(threw, "a Set refuses a value of the wrong type");

// ---- v3 keys: the test values of RFC 3414 A.3 and RFC 7860 ----
const eid = Buffer.from("000000000000000000000002", "hex");
ok(hex(S.passwordToKey("md5", "maplesyrup")) === "9faf3283884e92834ebc9847d8edd963" && hex(S.localize("md5", S.passwordToKey("md5", "maplesyrup"), eid)) === "526f5eed9fcce26f8964c2930787d82b", "MD5 password to key, and localized (RFC 3414 A.3.1)");
ok(hex(S.passwordToKey("sha1", "maplesyrup")) === "9fb5cc0381497b3793528939ff788d5d79145211" && hex(S.localize("sha1", S.passwordToKey("sha1", "maplesyrup"), eid)) === "6695febc9288e36282235fc7151f128497b38f3f", "SHA-1 password to key, and localized (RFC 3414 A.3.2)");

// ---- a stand-in agent: v1, v2c and v3 ----
const MIBV = [["1.3.6.1.2.1.1.1.0", S.encValue("s", "Cisco IOS Software, C2960X")], ["1.3.6.1.2.1.1.2.0", S.encValue("o", "1.3.6.1.4.1.9.1.1208")], ["1.3.6.1.2.1.1.3.0", S.encValue("t", 123456)],
  ["1.3.6.1.2.1.1.5.0", S.encValue("s", "SW-Lobby")], ["1.3.6.1.2.1.1.6.0", S.encValue("s", "Lobby rack")]];
for (let i = 1; i <= 60; i++) { MIBV.push([`1.3.6.1.2.1.2.2.1.2.${i}`, S.encValue("s", `GigabitEthernet1/0/${i}`)]); MIBV.push([`1.3.6.1.2.1.2.2.1.8.${i}`, S.encValue("i", i % 3 ? 1 : 2)]); MIBV.push([`1.3.6.1.2.1.31.1.1.1.6.${i}`, S.encValue("Counter64", String(BigInt(i) * 10000000000n))]); }
MIBV.sort((x, y) => S.cmpOid(x[0], y[0]));
const writable = new Set(["1.3.6.1.2.1.1.6.0"]);
const V3 = { engineId: Buffer.from("80000009030000aabbccddee", "hex"), boots: 7, t0: Date.now() - 50000,
  users: { ops: { user: "ops", authProto: "SHA", authPass: "authpass123", privProto: "AES", privPass: "privpass123" }, md5: { user: "md5", authProto: "MD5", authPass: "authpass123", privProto: "DES", privPass: "privpass123" },
    big: { user: "big", authProto: "SHA-256", authPass: "authpass123", privProto: "AES-256", privPass: "privpass123" }, sig: { user: "sig", level: "authNoPriv", authProto: "SHA-512", authPass: "authpass123" } } };
const engTime = () => Math.floor((Date.now() - V3.t0) / 1000);
function answer(pdu, community) {
  const binds = pdu.binds.map(b => b.oid); let out = [], err = 0, idx = 0;
  const at = (o) => MIBV.find(x => x[0] === o), next = (o) => MIBV.find(x => S.cmpOid(x[0], o) > 0);
  const NOSUCH = Buffer.from([0x80, 0]), END = Buffer.from([0x82, 0]);
  if (pdu.tag === S.PDU.GET) out = binds.map(o => [o, (at(o) || [])[1] || NOSUCH]);
  else if (pdu.tag === S.PDU.NEXT) out = binds.map(o => next(o) || [o, END]);
  else if (pdu.tag === S.PDU.BULK) { const rep = pdu.errorIndex; for (const o of binds) { let c = o; for (let k = 0; k < rep; k++) { const n = next(c); if (!n) { out.push([c, END]); break; } out.push(n); c = n[0]; } } }
  else if (pdu.tag === S.PDU.SET) { if (community && community !== "private") { err = 6; idx = 1; out = binds.map(o => [o, null]); }
    else { for (let i = 0; i < pdu.binds.length; i++) { const b = pdu.binds[i]; if (!writable.has(b.oid)) { err = 17; idx = i + 1; break; } } if (!err) for (const b of pdu.binds) { const e = MIBV.find(x => x[0] === b.oid); e[1] = S.encValue("s", b.value); } out = binds.map(o => [o, (at(o) || [])[1]]); } }
  return S.encPdu(S.PDU.RESPONSE, pdu.reqId, out, err, idx);
}
function v1Answer(pdu) { // v1 has no NoSuchObject: a missing OID fails the request with noSuchName
  if (pdu.tag === S.PDU.GET) { const i = pdu.binds.findIndex(b => !MIBV.some(x => x[0] === b.oid)); if (i >= 0) return S.encPdu(S.PDU.RESPONSE, pdu.reqId, pdu.binds.map(b => [b.oid, null]), 2, i + 1); }
  if (pdu.tag === S.PDU.NEXT && !MIBV.some(x => S.cmpOid(x[0], pdu.binds[0].oid) > 0)) return S.encPdu(S.PDU.RESPONSE, pdu.reqId, pdu.binds.map(b => [b.oid, null]), 2, 1);
  return answer(pdu, "public");
}
const ag = dgram.createSocket("udp4");
let v3seen = 0;
ag.on("message", (m, ri) => {
  const reply = (b) => ag.send(b, ri.port, ri.address);
  try {
    const top = S.readTlv(m, 0), ver = m[top.start + 2];
    if (ver !== 3) { const r = S.decCommunity(m); if (!["public", "private"].includes(r.community)) return; reply(S.encCommunity(r.version, r.community, r.version === 0 ? v1Answer(r.pdu) : answer(r.pdu, r.community))); return; }
    const h = S.decV3Head(m); v3seen++;
    const report = (oid, keys = null) => reply(S.encV3({ msgId: h.msgId, engineId: V3.engineId, boots: V3.boots, time: engTime(), keys, reportable: false, pdu: S.encPdu(S.PDU.REPORT, 0, [[oid, S.encValue("c", 1)]]) }));
    if (!h.engineId.length) return report("1.3.6.1.6.3.15.1.1.4.0");
    const u = V3.users[h.user]; if (!u) return report("1.3.6.1.6.3.15.1.1.3.0");
    const keys = S.v3Keys(u, V3.engineId);
    let r; try { r = S.decV3Body(h, keys); } catch (e) { return report(e.code === "badmac" ? "1.3.6.1.6.3.15.1.1.5.0" : "1.3.6.1.6.3.15.1.1.6.0"); }
    if (Math.abs(h.time - engTime()) > 150 || h.boots !== V3.boots) return report("1.3.6.1.6.3.15.1.1.2.0", keys);
    reply(S.encV3({ msgId: h.msgId, engineId: V3.engineId, boots: V3.boots, time: engTime(), keys, reportable: false, pdu: answer(r.pdu, null) }));
  } catch (e) { console.log("agent error", e.message); }
});

(async () => {
  await new Promise(r => ag.bind(0, "127.0.0.1", r)); const port = ag.address().port, T = (x) => ({ host: "127.0.0.1", port, timeout: 800, retries: 0, ...x });
  // v2c
  let r = await S.get(T({ community: "public" }), ["1.3.6.1.2.1.1.5.0", "1.3.6.1.2.1.1.3.0", "1.3.6.1.2.1.1.2.0", "1.3.6.1.2.1.1.99.0"]);
  ok(r[0].value === "SW-Lobby" && r[1].type === "TimeTicks" && r[1].value === 123456 && r[2].value === "1.3.6.1.4.1.9.1.1208" && r[3].type === "NoSuchObject", "v2c get: text, timeticks, an OID, and a missing object");
  r = await S.getNext(T({ community: "public" }), ["1.3.6.1.2.1.1"]); ok(r[0].oid === "1.3.6.1.2.1.1.1.0", "v2c get next");
  r = await S.getBulk(T({ community: "public" }), ["1.3.6.1.2.1.2.2.1.2"], 0, 5); ok(r.length === 5 && r[4].value === "GigabitEthernet1/0/5", "v2c get bulk");
  let rows = []; let s = await new S.Session(T({ community: "public" })).open(); let w = await S.walkWith(s, "1.3.6.1.2.1.2.2.1.2", (x) => rows.push(...x)); s.close();
  ok(w.n === 60 && rows[59].value === "GigabitEthernet1/0/60" && rows.every(x => x.oid.startsWith("1.3.6.1.2.1.2.2.1.2.")), "v2c walk (bulk): all 60 rows of a column, and it stops at the column's end");
  const t = await S.walkAll(T({ community: "public" }), ["1.3.6.1.2.1.31.1.1.1.6", "1.3.6.1.2.1.2.2.1.8"]); ok(t["1.3.6.1.2.1.31.1.1.1.6"][59].value === "600000000000" && t["1.3.6.1.2.1.2.2.1.8"].length === 60, "a table read: two columns, Counter64 past 32 bits");
  rows = []; s = await new S.Session(T({ community: "public" })).open(); w = await S.walkWith(s, "1.3.6.1.2.1.1.5.0", (x) => rows.push(...x)); s.close(); ok(rows.length === 1 && rows[0].value === "SW-Lobby", "walking one object gives that object, as snmpwalk does");
  let stop = false; rows = []; s = await new S.Session(T({ community: "public" })).open(); w = await S.walkWith(s, "1.3.6.1", (x) => { rows.push(...x); stop = true; }, () => stop, 1e6, 10); s.close(); ok(w.stopped && rows.length === 10, "a walk stops when asked");
  try { await S.get(T({ community: "wrong" }), ["1.3.6.1.2.1.1.5.0"]); ok(false, "wrong community"); } catch (e) { ok(e.code === "timeout" && /community/.test(e.message), "a wrong community: no answer, and the message says what to check"); }
  try { await S.set(T({ community: "public" }), [{ oid: "1.3.6.1.2.1.1.6.0", type: "s", value: "x" }]); ok(false, "set ro"); } catch (e) { ok(/noAccess/.test(e.message), "a set with a read-only community: noAccess, in words"); }
  try { await S.set(T({ community: "private" }), [{ oid: "1.3.6.1.2.1.1.5.0", type: "s", value: "x" }]); ok(false, "set nw"); } catch (e) { ok(/notWritable/.test(e.message) && /1\.3\.6\.1\.2\.1\.1\.5\.0/.test(e.message), "a set of an object that can't change: notWritable, with the OID"); }
  r = await S.set(T({ community: "private" }), [{ oid: "1.3.6.1.2.1.1.6.0", type: "s", value: "Lobby rack 2" }]); ok(r[0].value === "Lobby rack 2", "v2c set changes the location");
  // v1
  r = await S.get(T({ version: "1", community: "public" }), ["1.3.6.1.2.1.1.5.0", "1.3.6.1.2.1.1.99.0"]); ok(r[0].value === "SW-Lobby" && r[1].type === "NoSuchObject", "v1 get: a missing OID doesn't lose the others");
  rows = []; s = await new S.Session(T({ version: "1", community: "public" })).open(); w = await S.walkWith(s, "1.3.6.1.2.1.2.2.1.8", (x) => rows.push(...x)); s.close(); ok(w.n === 60, "v1 walk (get next)");
  rows = []; s = await new S.Session(T({ version: "1", community: "public" })).open(); await S.walkWith(s, "1.3.6.1.2.1.31.1.1.1.6", (x) => rows.push(...x)); s.close(); ok(rows.length === 60, "v1 walk to the end of the agent's MIB (noSuchName ends it)");
  // v3
  for (const [u, what] of [["ops", "SHA-1 + AES-128"], ["md5", "MD5 + DES"], ["big", "SHA-256 + AES-256"], ["sig", "SHA-512, signed only"]]) {
    S.engines.clear(); try { r = await S.get(T({ version: "3", v3: V3.users[u] }), ["1.3.6.1.2.1.1.5.0"]); ok(r[0].value === "SW-Lobby", `v3 ${what}: discovers the engine, then reads sysName`); } catch (e) { ok(false, `v3 ${what}: ${e.message}`); } }
  rows = []; s = await new S.Session(T({ version: "3", v3: V3.users.ops })).open(); w = await S.walkWith(s, "1.3.6.1.2.1.2.2.1.2", (x) => rows.push(...x)); s.close(); ok(w.n === 60, "v3 walk, encrypted");
  for (const [p, re, what] of [[{ ...V3.users.ops, authPass: "wrongpass1" }, /authentication password/, "a wrong authentication password"], [{ ...V3.users.ops, privPass: "wrongpriv1" }, /privacy password/, "a wrong privacy password"], [{ ...V3.users.ops, user: "nobody" }, /user name/, "an unknown user"]]) {
    try { await S.get(T({ version: "3", v3: p }), ["1.3.6.1.2.1.1.5.0"]); ok(false, what); } catch (e) { ok(re.test(e.message), `v3 ${what} is named: ${e.message}`); } }
  // the agent restarted (boots changed): the engine learns the new time and asks again
  V3.boots = 8; try { r = await S.get(T({ version: "3", v3: V3.users.ops }), ["1.3.6.1.2.1.1.5.0"]); ok(r[0].value === "SW-Lobby", "v3 after the agent restarted: notInTimeWindow, then it asks again with the new boots and time"); } catch (e) { ok(false, "v3 resync: " + e.message); }
  ag.close();

  // ---- trap receiver ----
  const evs = [], wc = { isDestroyed: () => false, send: (ch, e) => evs.push(e) };
  let st = await S.trapStart(wc, { port: 0 + 21162, communities: ["public", "traps"], users: [V3.users.ops] }); ok(st.ok, "the trap receiver starts");
  await S.sendTrap({ port: 21162, version: "2c", community: "traps", trapOid: "1.3.6.1.6.3.1.1.5.3", binds: [{ oid: "1.3.6.1.2.1.2.2.1.1.7", type: "i", value: 7 }] });
  await S.sendTrap({ port: 21162, version: "1", trapOid: "1.3.6.1.6.3.1.1.5.4" });
  await S.sendTrap({ port: 21162, version: "2c", community: "other" });
  // a v3 trap: signed and encrypted by the sender, who is the authoritative engine for a trap
  const tk = S.v3Keys(V3.users.ops, V3.engineId), tsock = dgram.createSocket("udp4");
  const pdu3 = S.encPdu(S.PDU.TRAP2, 77, [["1.3.6.1.2.1.1.3.0", S.encValue("t", 500)], ["1.3.6.1.6.3.1.1.4.1.0", S.encValue("o", "1.3.6.1.6.3.1.1.5.5")]]);
  tsock.send(S.encV3({ msgId: 9, engineId: V3.engineId, boots: 1, time: 10, keys: tk, reportable: false, pdu: pdu3 }), 21162, "127.0.0.1");
  // an inform must be answered
  const inf = dgram.createSocket("udp4"); const ack = new Promise(res => { inf.on("message", (m) => res(S.decCommunity(m))); setTimeout(() => res(null), 1500); });
  inf.send(S.encCommunity(1, "public", S.encPdu(S.PDU.INFORM, 4242, [["1.3.6.1.2.1.1.3.0", S.encValue("t", 1)], ["1.3.6.1.6.3.1.1.4.1.0", S.encValue("o", "1.3.6.1.6.3.1.1.5.1")]])), 21162, "127.0.0.1");
  const a = await ack; await new Promise(r => setTimeout(r, 300)); tsock.close(); inf.close();
  ok(evs.some(e => e.version === "2c" && e.trapOid === "1.3.6.1.6.3.1.1.5.3" && e.binds.length === 1 && e.binds[0].value === 7), "a v2c linkDown trap, with its values (sysUpTime and snmpTrapOID taken out)");
  ok(evs.some(e => e.version === "1" && e.trapOid === "1.3.6.1.6.3.1.1.5.4" && e.generic === "linkUp"), "a v1 linkUp trap");
  ok(evs.some(e => e.error && /other/.test(e.error)), "a trap with a community the receiver doesn't accept is shown as refused");
  ok(evs.some(e => e.version === "3" && e.user === "ops" && e.trapOid === "1.3.6.1.6.3.1.1.5.5"), "a v3 trap, signed and encrypted, is read with the receiver's v3 user");
  ok(a && a.pdu.tag === S.PDU.RESPONSE && a.pdu.reqId === 4242 && evs.some(e => e.kind === "inform"), "a v2c inform is answered and shown");
  const b2 = await S.trapStart(wc, { port: 21162 }); ok(b2.ok, "starting again on the same port replaces the old receiver");
  await S.trapStop(); ok(!S.trap.sock, "the trap receiver stops");

  // ---- against Net-SNMP itself, when it is here ----
  const have = (c) => { try { execFileSync("sh", ["-c", `command -v ${c}`], { stdio: "ignore" }); return true; } catch (e) { return false; } };
  if (!have("snmpd") || !have("snmptrap")) { console.log("  - Net-SNMP (snmpd, snmptrap) isn't installed here: the check against it is skipped."); return; }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "snmpd-")), sp = 20000 + Math.floor(Math.random() * 20000);
  fs.writeFileSync(`${dir}/snmpd.conf`, ["rocommunity hotel 127.0.0.1", "createUser shaaes SHA authpass123 AES privpass123", "createUser md5des MD5 authpass123 DES privpass123",
    "createUser s256 SHA-256 authpass123 AES-256 privpass123", "createUser s512 SHA-512 authpass123 AES-192 privpass123", "rouser shaaes priv", "rouser md5des priv", "rouser s256 priv", "rouser s512 priv", "sysName NetSNMP-Test"].join("\n"));
  const d = spawn("snmpd", ["-f", "-C", "-c", `${dir}/snmpd.conf`, "-Lf", `${dir}/log`, `--persistentDir=${dir}`, `udp:127.0.0.1:${sp}`], { stdio: "ignore" });
  await new Promise(r => setTimeout(r, 1500));
  const N = (x) => ({ host: "127.0.0.1", port: sp, timeout: 2000, retries: 1, ...x });
  try {
    r = await S.get(N({ community: "hotel" }), ["1.3.6.1.2.1.1.5.0"]); ok(r[0].value === "NetSNMP-Test", "Net-SNMP snmpd: v2c get");
    rows = []; s = await new S.Session(N({ community: "hotel" })).open(); w = await S.walkWith(s, "1.3.6.1.2.1", (x) => rows.push(...x)); s.close(); ok(w.n > 500, `Net-SNMP snmpd: v2c walk of mib-2 (${w.n} objects)`);
    for (const [u, ap, pp] of [["shaaes", "SHA", "AES"], ["md5des", "MD5", "DES"], ["s256", "SHA-256", "AES-256"], ["s512", "SHA-512", "AES-192"]]) {
      try { r = await S.get(N({ version: "3", v3: { user: u, authProto: ap, authPass: "authpass123", privProto: pp, privPass: "privpass123" } }), ["1.3.6.1.2.1.1.5.0"]); ok(r[0].value === "NetSNMP-Test", `Net-SNMP snmpd: v3 ${ap} + ${pp}`); }
      catch (e) { ok(false, `Net-SNMP v3 ${ap} + ${pp}: ${e.message}`); } }
    const ev2 = [], wc2 = { isDestroyed: () => false, send: (ch, e) => ev2.push(e) }; await S.trapStart(wc2, { port: 21163, users: [{ user: "shaaes", authProto: "SHA", authPass: "authpass123", privProto: "AES", privPass: "privpass123" }] });
    const run = (args) => new Promise(res => execFile(args[0], args.slice(1), () => res()));
    await run(["snmptrap", "-v3", "-u", "shaaes", "-l", "authPriv", "-a", "SHA", "-A", "authpass123", "-x", "AES", "-X", "privpass123", "-e", "0x8000000001020304", "127.0.0.1:21163", "", "1.3.6.1.6.3.1.1.5.3", "1.3.6.1.2.1.2.2.1.1.5", "i", "5"]);
    await run(["snmpinform", "-v2c", "-c", "public", "-t", "2", "-r", "0", "127.0.0.1:21163", "", "1.3.6.1.6.3.1.1.5.1"]);
    await run(["snmptrap", "-v1", "-c", "public", "127.0.0.1:21163", "1.3.6.1.4.1.9", "10.0.0.9", "6", "17", "", "1.3.6.1.2.1.1.5.0", "s", "SW1"]);
    await new Promise(r => setTimeout(r, 300)); await S.trapStop();
    ok(ev2.some(e => e.version === "3" && e.trapOid === "1.3.6.1.6.3.1.1.5.3" && e.binds[0].value === 5), "Net-SNMP snmptrap: a v3 authPriv trap is read");
    ok(ev2.some(e => e.kind === "inform"), "Net-SNMP snmpinform: answered (snmpinform didn't time out) and shown");
    ok(ev2.some(e => e.version === "1" && e.trapOid === "1.3.6.1.4.1.9.0.17" && e.binds[0].value === "SW1"), "Net-SNMP snmptrap: a v1 enterprise trap");
  } finally { d.kill(); }
})().then(() => { console.log(fail ? `\n${fail} SNMP check(s) failed` : "\nAll SNMP checks passed"); process.exit(fail ? 1 : 0); }, (e) => { console.log("  ✗ " + e.stack); process.exit(1); });
