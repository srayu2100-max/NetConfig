// Checks the Git config history (cfggit.js) and the NetBox/Nautobot import (netbox.js) without Electron:
// node scripts/test-history.cjs. The Git checks use the computer's git when it has one.
const Module = require("module"), os = require("os"), fs = require("fs"), path = require("path"), http = require("http"), cp = require("child_process");
const o = Module._load; Module._load = function (r, ...a) { return r === "electron" ? { ipcMain: { handle() {} } } : o.call(this, r, ...a); };
const G = require("../electron/cfggit.js"), NB = require("../electron/netbox.js");
let fail = 0; const ok = (c, m) => { console.log((c ? "  ✓ " : "  ✗ ") + m); if (!c) fail++; };
const hasGit = (() => { try { cp.execSync("git --version", { stdio: "ignore" }); return true; } catch (e) { return false; } })();
const sh = (d, c) => cp.execSync(`git -C "${d}" ${c}`, { encoding: "utf8" });
(async () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "hist-"));
  const v = [{ id: "a", device: "d1", name: "Core-SW-01", at: "2026-12-20T01:00:00Z", by: "max", text: "hostname A\nvlan 10" },
    { id: "b", device: "d1", name: "Core-SW-01", at: "2026-12-21T01:00:00Z", by: "Scheduled: Nightly", text: "hostname A\nvlan 20" },
    { id: "c", device: "d2", name: "Edge", site: "HQ", at: "2026-12-20T05:00:00Z", by: "max", text: "hostname E" }];
  let r = G.exportVersions(d, v);
  ok(r.ok && r.added === 3 && fs.readFileSync(path.join(d, "Core-SW-01.cfg"), "utf8") === "hostname A\nvlan 20\n" && fs.existsSync(path.join(d, "HQ - Edge.cfg")), "every version is written; each device's file holds its newest config");
  r = G.exportVersions(d, [...v, { id: "e", device: "d2", name: "Edge", site: "HQ", at: "2026-12-22T05:00:00Z", by: "max", text: "hostname E2" }]);
  ok(r.ok && r.added === 1 && r.total === 4, "the next export adds only the new version");
  if (hasGit) {
    ok(/^$/.test(sh(d, "fsck --strict 2>&1").trim()) && sh(d, "status --porcelain").trim() === "", "git fsck finds nothing wrong and git status is clean");
    const log = sh(d, "log \"--format=%an|%ad|%s\" --date=iso-strict").trim().split("\n");
    ok(log.length === 4 && log[0].startsWith("max|2026-12-22T05:00:00") && log.some((l) => l.startsWith("Scheduled: Nightly|2026-12-21T01:00:00") && l.endsWith("Core-SW-01: config changed")), "each version is a commit with who kept it and when, oldest first");
    ok(/-vlan 10\n\+vlan 20/.test(sh(d, "log -p -1 --format= Core-SW-01.cfg")), "git log -p shows what changed in a device's config");
  } else console.log("  (git isn't installed here: the repository checks are skipped)");
  const other = fs.mkdtempSync(path.join(os.tmpdir(), "own-")); fs.mkdirSync(path.join(other, ".git"));
  let err = ""; try { G.exportVersions(other, v); } catch (e) { err = e.message; } ok(/didn't make/.test(err), "a Git repository NetConfig didn't make is never written to");
  const full = fs.mkdtempSync(path.join(os.tmpdir(), "full-")); fs.writeFileSync(path.join(full, "notes.txt"), "x");
  err = ""; try { G.exportVersions(full, v); } catch (e) { err = e.message; } ok(/empty folder/.test(err), "a folder with other files in it is refused");

  // NetBox: two pages of devices, a token check, and Nautobot's field names.
  let auth = "";
  const page = (n) => ({ count: 3, next: n === 1 ? `http://127.0.0.1:${srv.address().port}/api/dcim/devices/?limit=500&offset=2` : null, results: n === 1 ? [
    { id: 1, name: "core-sw-01", primary_ip4: { address: "10.0.0.2/24" }, device_type: { model: "C9300-48P", manufacturer: { name: "Cisco" } }, platform: { name: "Cisco IOS-XE" }, role: { name: "Core Switch" }, site: { name: "HQ" }, serial: "FOC123", status: { value: "active", label: "Active" }, custom_fields: { owner: "netops", nested: { a: 1 } } },
    { id: 2, name: "fw-01", primary_ip4: { address: "10.0.0.1/24" }, device_type: { model: "FortiGate 60F", manufacturer: { name: "Fortinet" } }, role: { name: "Firewall" }, site: { name: "HQ" } }] :
    [{ id: 3, name: "ap-lobby", primary_ip: { address: "10.0.5.10/24" }, device_type: { display: "U6-Pro", manufacturer: { display: "Ubiquiti" } }, device_role: { display: "Access Point" }, location: { display: "Lobby" } }] });
  const srv = http.createServer((q, s) => { auth = q.headers.authorization || ""; if (!/^(Token good|Bearer nbt_k\.s)$/.test(auth)) { s.writeHead(403); return s.end("{}"); }
    if (!q.url.startsWith("/api/dcim/devices/")) { s.writeHead(404); return s.end(); } s.writeHead(200, { "Content-Type": "application/json" }); s.end(JSON.stringify(page(/offset=2/.test(q.url) ? 2 : 1))); });
  await new Promise((res) => srv.listen(0, "127.0.0.1", res)); const U = `http://127.0.0.1:${srv.address().port}`;
  r = await NB.fetchDevices({ url: U + "/", token: "good" });
  ok(r.ok && r.rows.length === 3 && auth === "Token good", "all pages are read, with the token as \"Token …\"");
  const [a, b, c] = r.rows;
  ok(a.name === "core-sw-01" && a.ip === "10.0.0.2" && a.vendor === "ios" && a.role === "Core switch" && a.site === "HQ" && a.model === "C9300-48P" && a.serial === "FOC123" && a.status === "Active" && a.custom.owner === "netops" && !("nested" in a.custom), "a device brings its IP (without the prefix), vendor, role, site, model, serial, status and custom fields");
  ok(b.vendor === "fortios" && b.role === "Firewall" && c.vendor === "unifi" && c.role === "Access point" && c.ip === "10.0.5.10" && c.site === "Lobby", "Nautobot's names (primary_ip, device_role, location) work too");
  r = await NB.fetchDevices({ url: U, token: "nbt_k.s" }); ok(r.ok && auth === "Bearer nbt_k.s", "a NetBox 4.5 token (nbt_…) is sent as Bearer");
  r = await NB.fetchDevices({ url: U, token: "bad" }); ok(!r.ok && /not accepted/.test(r.message), "a wrong token is said plainly");
  r = await NB.fetchDevices({ url: "netbox", token: "good" }); ok(!r.ok && /address/.test(r.message), "an address that isn't one is refused");
  ok(NB.vendorOf({ platform: "Junos" }) === "junos" && NB.vendorOf({ manufacturer: "Aruba", model: "6300M" }) === "aruba" && NB.vendorOf({ manufacturer: "HPE", model: "Aruba 2930F" }) === "aoss" && NB.vendorOf({ manufacturer: "MikroTik" }) === "mikrotik", "the command family is guessed from the platform, maker and model");
  srv.close();
  console.log(fail ? `FAIL ${fail}` : "OK"); process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
