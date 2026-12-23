// What the Floor heatmap needs from this Mac beyond the Wi-Fi scan (23 Dec 2026):
//   bleScan     the Bluetooth Low Energy devices heard for a few seconds, through CoreBluetooth (osascript, as the Wi-Fi
//               scan reads CoreWLAN in nettools.js). macOS asks once whether NetConfig may use Bluetooth, with the sentence
//               in package.json (NSBluetoothAlwaysUsageDescription).
//   gpsStart    GPS positions from a phone app that sends NMEA over the network (TCP), passed to the page as text. A USB
//               receiver is read by the page itself, over the serial port.
// Nothing here needs Electron, so scripts/test-survey3.mjs and the Mac build check it with plain Node.
const { execFile } = require("child_process");
const net = require("net");
const MAC = process.platform === "darwin";

// CBManagerState: 0 unknown, 1 resetting, 2 no Bluetooth LE, 3 not allowed, 4 off, 5 on. While macOS shows its question
// the state stays 0, so the script waits up to WAIT seconds for the answer, then listens for SECS seconds.
const script = (secs, wait) => `ObjC.import('Foundation'); ObjC.import('CoreBluetooth');
var seen = {}, state = 0, started = 0;
ObjC.registerSubclass({ name: 'NcBle', superclass: 'NSObject', protocols: ['CBCentralManagerDelegate'], methods: {
  'centralManagerDidUpdateState:': { types: ['void', ['id']], implementation: function (c) { state = Number(c.state);
    if (state === 5 && !started) { started = Date.now(); c.scanForPeripheralsWithServicesOptions($(), $({ kCBScanOptionAllowDuplicates: true })); } } },
  'centralManager:didDiscoverPeripheral:advertisementData:RSSI:': { types: ['void', ['id', 'id', 'id', 'id']], implementation: function (c, p, ad, rssi) {
    try { var r = Number(ObjC.unwrap(rssi)); if (!(r < 0)) return; var id = ObjC.unwrap(p.identifier.UUIDString), o = seen[id] || (seen[id] = { id: id, name: '', sum: 0, n: 0, mfr: '', services: [], tx: null });
      o.sum += r; o.n++;
      var g = function (k) { var v = ad.objectForKey(k); return v && !v.isNil() ? v : null; };
      var nm = g('kCBAdvDataLocalName') || (p.name && !p.name.isNil() ? p.name : null); if (nm) o.name = String(ObjC.unwrap(nm));
      var m = g('kCBAdvDataManufacturerData'); if (m) o.mfr64 = ObjC.unwrap(m.base64EncodedStringWithOptions(0));
      var s = g('kCBAdvDataServiceUUIDs'); if (s) { o.services = []; for (var i = 0; i < s.count; i++) o.services.push(ObjC.unwrap(s.objectAtIndex(i).UUIDString)); }
      var t = g('kCBAdvDataTxPowerLevel'); if (t) o.tx = Number(ObjC.unwrap(t)); } catch (e) { } } } } });
var d = $.NcBle.alloc.init, m = $.CBCentralManager.alloc.initWithDelegateQueue(d, $()), t0 = Date.now();
while (true) { $.NSRunLoop.currentRunLoop.runUntilDate($.NSDate.dateWithTimeIntervalSinceNow(0.1)); var now = Date.now();
  if (started ? now - started >= ${secs} * 1000 : (state >= 2 && state <= 4 && now - t0 > 1500) || now - t0 > ${wait} * 1000) break; }
if (started) m.stopScan;
JSON.stringify({ state: state, list: Object.keys(seen).map(function (k) { var o = seen[k]; return { id: o.id, name: o.name, rssi: Math.round(o.sum / o.n), n: o.n, mfr64: o.mfr64 || '', services: o.services, tx: o.tx }; }) });`;
const WHY = { 0: "macOS hasn't allowed Bluetooth yet. Answer its question, or turn NetConfig on in System Settings › Privacy & Security › Bluetooth, then try again.",
  1: "Bluetooth is restarting. Try again in a moment.", 2: "This Mac has no Bluetooth LE.", 3: "NetConfig isn't allowed to use Bluetooth: turn it on in System Settings › Privacy & Security › Bluetooth, then try again.", 4: "Bluetooth is off. Turn it on in the menu bar or System Settings › Bluetooth, then try again." };
// The script's answer, or its failure, in the page's words.
function bleAnswer(out, err) {
  let j = null; try { j = JSON.parse(String(out || "").trim()); } catch (e) { /* not JSON */ }
  if (!j) return { ok: false, message: `The Bluetooth scan didn't run.${err ? ` ${String(err).trim().split("\n").pop().slice(0, 160)}` : ""}` };
  if (j.state !== 5) return { ok: false, state: j.state, message: WHY[j.state] || WHY[0] };
  return { ok: true, list: (j.list || []).map(({ mfr64, ...o }) => ({ ...o, mfr: mfr64 ? Buffer.from(mfr64, "base64").toString("hex") : "" })) };
}
let running = null;   // one scan at a time: a second asker gets the same answer
function bleScan(o = {}) {
  if (!MAC) return Promise.resolve({ ok: false, message: "The Bluetooth scan works in NetConfig on a Mac." });
  const secs = Math.max(1, Math.min(15, +o.seconds || 4)), wait = 25;
  if (!running) running = new Promise((r) => execFile("osascript", ["-l", "JavaScript", "-e", script(secs, wait)], { timeout: (secs + wait + 10) * 1000, maxBuffer: 8e6 }, (e, out, err) => r(bleAnswer(out, err || (e && e.message))))).finally(() => { running = null; });
  return running;
}

const gps = { sock: null, wc: null };
const tell = (wc, x) => { if (wc && !wc.isDestroyed()) wc.send("net:gps", x); };
function gpsStop() { const s = gps.sock; gps.sock = null; gps.wc = null; if (s) s.destroy(); return { ok: true }; }
function gpsStart(wc, o = {}) {
  const host = String(o.host || "").trim(), port = +o.port;
  if (!/^[\w.:-]+$/.test(host)) return Promise.resolve({ ok: false, message: "Type the phone's address, as its GPS app shows it." });
  if (!(Number.isInteger(port) && port > 0 && port < 65536)) return Promise.resolve({ ok: false, message: "Type the port the GPS app shows." });
  gpsStop();
  return new Promise((resolve) => {
    const s = net.connect({ host, port }); let up = false; gps.sock = s; gps.wc = wc; s.setEncoding("latin1"); s.setTimeout(6000);
    const end = (why) => { const mine = gps.sock === s; if (mine) { gps.sock = null; gps.wc = null; } s.destroy(); if (!up) resolve({ ok: false, message: why }); else if (mine) tell(wc, { end: why }); };
    s.on("connect", () => { up = true; s.setTimeout(0); s.setKeepAlive(true, 5000); resolve({ ok: true }); });
    s.on("data", (d) => { if (gps.sock === s) tell(wc, { text: d }); });
    s.on("timeout", () => end(`${host} port ${port} didn't answer. Is the phone on the same Wi-Fi, with the GPS app open?`));
    s.on("error", (e) => end(up ? "The phone stopped sending its position." : `${host} port ${port} can't be reached (${e.code || e.message}). Is the phone on the same Wi-Fi, with the GPS app open?`));
    s.on("close", () => end(up ? "The phone stopped sending its position." : `${host} port ${port} closed the connection.`));
  });
}
function closeFor(wc) { if (gps.wc === wc) gpsStop(); }
module.exports = { bleScan, bleAnswer, bleScript: script, gpsStart, gpsStop, closeFor };
