// Known holes and end-of-support dates: node scripts/test-vuln.cjs. The version matching and the feature check
// (nccm/vuln.ts) with known answers, then electron/vuln.js against a stand-in for NVD, CISA and endoflife.date that serves
// real NVD records of Cisco IOS XE 17.9.4 (read 24 Dec 2026, shortened). Nothing here asks the internet.
const http = require("http"), fs = require("fs"), os = require("os"), path = require("path"), Module = require("module"), { pathToFileURL } = require("url");
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ncvuln-")), handlers = {};
const load = Module._load; Module._load = function (n, ...a) { return n === "electron" ? { app: { getPath: () => dir }, ipcMain: { handle: (c, f) => { handlers[c] = f; } }, safeStorage: { isEncryptionAvailable: () => true, encryptString: (t) => Buffer.from("sealed:" + Buffer.from(t).toString("base64")), decryptString: (b) => Buffer.from(String(b).slice(7), "base64").toString() } } : load.call(this, n, ...a); };
let bad = 0; const ok = (c, m) => { console.log(`  ${c ? "✓" : "✗"} ${m}`); if (!c) bad++; };
(async () => {
  Module.register("data:text/javascript," + encodeURIComponent(`export async function resolve(s, c, next) { try { return await next(s, c); } catch (e) { if (/^\\.\\.?\\//.test(s) && !/\\.[a-z]+$/.test(s)) return next(s + ".ts", c); throw e; } }`));
  const ts = (f) => import(pathToFileURL(path.join(__dirname, "../src/netconfig", f)).href), V = await ts("nccm/vuln.ts"), F = await ts("facts.ts");
  // ---- which software, as NVD names it ----
  const t = (v, version, o = "") => V.targetOf(v, { vendor: v, version, os: o }).cpe.replace("cpe:2.3:o:", "").replace(/(:\*)+$/, "");
  const same = [["ios", "17.09.04a", "cisco:ios_xe:17.9.4a"], ["ios", "17.9.4", "cisco:ios_xe:17.9.4"], ["ios", "03.16.05.S", "cisco:ios_xe:3.16.5s"], ["ios", "15.2(7)E3", "cisco:ios:15.2\\(7\\)e3"], ["nxos", "9.3(10)", "cisco:nx-os:9.3\\(10\\)"],
    ["junos", "21.4R3-S2.3", "juniper:junos:21.4:r3-s2"], ["junos", "23.4R2-S4.11-EVO", "juniper:junos_os_evolved:23.4:r2-s4"], ["junos", "12.3X48-D70.4", "juniper:junos:12.3x48:d70"], ["fortios", "v7.4.3,build2573,240201 (GA.F)", "fortinet:fortios:7.4.3"],
    ["aruba", "FL.10.13.1000", "hpe:arubaos-cx:10.13.1000"], ["mikrotik", "7.10.2 (stable)", "mikrotik:routeros:7.10.2"], ["mikrotik", "7.10", "mikrotik:routeros:7.10"]];
  for (const [v, ver, want] of same) ok(t(v, ver) === want, `${v} ${ver} is ${want}${t(v, ver) === want ? "" : `, got ${t(v, ver)}`}`);
  ok(["17.9", "", "garbage"].every((x) => /facts/.test(V.targetOf("ios", { vendor: "ios", version: x }).why)), "a version that isn't complete (17.9 from a config) is not guessed: it asks for the facts");
  ok(/don't cover/.test(V.targetOf("huawei", { version: "8.180" }).why) && /don't cover/.test(V.targetOf("cbs", { version: "4.1.3.36" }).why), "makers the lists don't cover by version say so");
  const sv = F.parseFacts("Cisco IOS XE Software, Version 17.09.04a\nCisco IOS Software [Cupertino], Catalyst L3 Switch Software (CAT9K_IOSXE), Version 17.9.4a, RELEASE SOFTWARE (fc3)\nsw1 uptime is 3 weeks\ncisco C9300-24P (X86) processor", "ios");
  ok(V.targetOf("ios", sv).label === "Cisco IOS XE 17.9.4a", "a real show version gives Cisco IOS XE 17.9.4a");
  // ---- the feature check ----
  const cfg = "hostname sw1\nno ip http server\nno ip http secure-server\nsnmp-server community x RO\ninterface Gi1/0/1\n!\n", web = "A vulnerability in the web UI feature of Cisco IOS XE Software could allow x. SNMP is not involved.", f = (d, c, v = "ios") => V.featureOf(v, d, c).seen;
  ok(f(web, cfg) === "off" && f(web, cfg.replace("no ip http secure-server", "ip http secure-server")) === "on", "web interface: off when both servers are off, on when one is on; later sentences are not read");
  ok(f(web, "hostname a\ninterface Gi1\n") === "" && f("A vulnerability in the SNMP subsystem of x.", "snmp part only") === "", "no line about the web server, or only a part of a config, is never called off");
  ok(f("A vulnerability in the SNMP subsystem of x.", cfg) === "on" && f("A vulnerability in the DHCP snooping feature of x.", cfg) === "off" && f("A vulnerability in the CLI of x.", cfg) === "", "SNMP on, DHCP snooping not in the config, the CLI not judged");
  ok(f("A flaw in SSL-VPN of FortiOS.", 'config system global\nconfig system interface\nconfig vpn ssl settings\n    set source-interface "wan1"\nend\n', "fortios") === "on" && f("A flaw in SSL-VPN of FortiOS.", "config system global\nconfig system interface\n", "fortios") === "", "FortiOS SSL VPN");
  // ---- support dates ----
  const now = new Date("2026-12-24T10:00:00"), E = { "cisco-ios-xe": { at: "", releases: [{ name: "17.9", fixesEnd: "2025-03-30", end: "2026-09-30", ended: true }, { name: "17.12", fixesEnd: "2026-03-30", end: "2027-09-30", ended: false }, { name: "26.1", fixesEnd: "", end: "", ended: false }] } };
  const st = (v) => V.softwareSupport(V.targetOf("ios", { version: v }), E, now).state;
  ok(st("17.9.4") === "ended" && st("17.12.4") === "soon" && st("26.1.1") === "nodate" && st("17.99.1") === "unknown", "software: ended, within a year, no date yet, and not known");
  const own = V.parseOwn("model,date,note\nC2960X-*, 2025-10-31, notice, page 2\nC9300-24P,2031-01-01\nbad line\nX, 2026-02-31");
  ok(own.rows.length === 2 && own.errors.length === 2 && /Line 4/.test(own.errors[0]), "own dates: a heading is skipped, a bad line and a date that doesn't exist are named");
  ok(V.hardwareSupport("c2960x-48ts", own.rows, now).state === "ended" && V.hardwareSupport("C9300-24P-A", own.rows, now).state === "unknown" && V.hardwareSupport("", own.rows, now).state === "unknown", "hardware dates match by model, with * and without guessing");
  ok(/"'=HYPERLINK/.test(V.csvOf(["a"], [["=HYPERLINK(1)"]])), "a CSV cell can't run as a formula");

  // ---- the lists ----
  const nvd = JSON.parse(fs.readFileSync(path.join(__dirname, "../tests/fixtures/nvd-iosxe-17.9.4.json"), "utf8")), asked = []; let mode = "ok", kev = "ok";
  const srv = http.createServer((q, r) => { const u = new URL(q.url, "http://x"); asked.push({ p: u.pathname, cpe: u.searchParams.get("cpeName"), key: q.headers.apikey, all: q.url + JSON.stringify(q.headers), at: Date.now() });
    const j = (o, c = 200) => { r.writeHead(c, { "content-type": "application/json" }); r.end(JSON.stringify(o)); };
    if (u.pathname === "/nvd") { if (mode === "busy") { mode = "ok"; return j({}, 503); } if (mode === "down") return j({}, 404); if (mode === "cut") return j({ ...nvd, totalResults: 9999 }); return j(nvd); }
    if (u.pathname === "/kev") return kev === "ok" ? j({ vulnerabilities: [{ cveID: "CVE-2023-20198", dateAdded: "2023-10-16", dueDate: "2023-10-20", knownRansomwareCampaignUse: "Known" }] }) : j({}, 500);
    if (u.pathname === "/eol/fortios") return j({}, 500);
    j({ result: { releases: [{ name: "17.9", eoasFrom: "2025-03-30", eolFrom: "2026-09-30", isEol: true, latest: null }] } }); });
  await new Promise((r) => srv.listen(0, "127.0.0.1", r)); const b = `http://127.0.0.1:${srv.address().port}`;
  const X = require("../electron/vuln"); Object.assign(X.BASE, { nvd: b + "/nvd", kev: b + "/kev", eol: b + "/eol" }); Object.assign(X.WAIT, { none: 150, key: 20, retry: 30 });
  X.register((u) => u === "app"); const call = (c, ...a) => handlers[c]({ senderFrame: { url: "app" } }, ...a), xe = V.targetOf("ios", { version: "17.9.4" }).cpe;
  ok((await handlers["vuln:check"]({ senderFrame: { url: "https://evil" } }, xe)).ok === false && !asked.length, "another page can't ask");
  ok(!(await call("vuln:check", "cpe:2.3:o:cisco:ios_xe:1&x=secret:*:*:*:*:*:*:*")).ok && !(await call("vuln:check", "cpe:2.3:a:acme:thing:1:*:*:*:*:*:*:*")).ok && !asked.length, "only the covered software names can be asked");
  mode = "busy"; const r = await call("vuln:check", xe), by = (id) => r.items.find((x) => x.id === id);
  ok(r.ok && r.items.length === 5 && asked.filter((a) => a.p === "/nvd").length === 2, "a busy NVD is asked again, and all 5 holes come back");
  ok(asked[0].cpe === xe && !/virtualMatch/.test(asked[0].all), "it asks for the exact version");
  ok(by("CVE-2025-20352").score === 7.7 && by("CVE-2025-20352").sev === "high" && /cisco-sa-snmp/.test(by("CVE-2025-20352").advisory), "score, severity and the maker's advice");
  ok(by("CVE-2023-20198").kev.ransom === true && by("CVE-2025-20352").kev.added === "2025-09-29" && !by("CVE-2025-20197").kev, "attacked holes are marked, from CISA's list or NVD's own field");
  ok(by("CVE-2024-20259").hw.length > 0 && by("CVE-2023-20198").hw.length === 0, "a hole that needs certain models says which");
  const n = asked.length; await call("vuln:check", xe); ok(asked.length === n, "asked again the same day, the kept answer is used");
  await call("vuln:check", xe, true); ok(asked.length === n + 1, "Check now asks again");
  mode = "cut"; const c2 = await call("vuln:check", xe, true); ok(!c2.ok && c2.old.items.length === 5, "a cut-off answer is an error and the older answer is kept");
  mode = "ok"; await Promise.all([call("vuln:check", xe, true), call("vuln:check", xe, true)]); const w = asked.filter((a) => a.p === "/nvd").slice(-2); ok(w[1].at - w[0].at >= 140, "questions are spaced as NVD asks");
  ok(!(await call("vuln:key", "nope")).ok && (await call("vuln:key", "1a2b3c4d-1234-1234-1234-1a2b3c4d5e6f")).keyHint === "…5e6f", "the key is checked, and only its end goes back");
  await call("vuln:check", xe, true); ok(asked.at(-1).key === "1a2b3c4d-1234-1234-1234-1a2b3c4d5e6f" && !fs.readFileSync(path.join(dir, "nvd-key.bin"), "utf8").includes("1a2b3c4d"), "the key goes to NVD and is sealed on disk");
  const e = await call("vuln:eol", true); ok(!e.ok && e.eol["cisco-ios-xe"].releases[0].end === "2026-09-30" && !e.eol.fortios, "support dates: what could be read is kept, what failed is said");
  X._forget(); const s = await call("vuln:status"); ok(s.cves[xe].items.length === 5 && s.keyHint === "…5e6f" && s.eol["cisco-ios-xe"], "everything is still there after a restart, without asking");
  const rows = V.sortRows(V.rowsFor({ id: "d", name: "sw1", vendor: "ios" }, V.targetOf("ios", { version: "17.9.4" }), s.cves[xe].items, cfg, []));
  ok(rows[0].hole.id === "CVE-2025-20352" && rows[0].first && !rows.find((x) => x.hole.id === "CVE-2023-20198").first, "the attacked SNMP hole comes first; the attacked web hole doesn't, because the web server is off");
  const mk = [{ device: "d", cve: "CVE-2025-20352", cpe: xe, state: "na", note: "x", until: "", by: "", at: "" }];
  ok(!V.rowsFor({ id: "d", name: "sw1", vendor: "ios" }, V.targetOf("ios", { version: "17.9.4" }), s.cves[xe].items, cfg, mk).some((x) => x.first) && V.rowsFor({ id: "d", name: "sw1", vendor: "ios" }, V.targetOf("ios", { version: "17.9.5" }), s.cves[xe].items, cfg, mk).some((x) => x.first), "a decision counts for its version only");
  await call("vuln:key", ""); ok(!fs.existsSync(path.join(dir, "nvd-key.bin")), "removing the key deletes it");
  srv.close(); fs.rmSync(dir, { recursive: true, force: true });
  console.log(bad ? `FAIL ${bad}` : "OK"); process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
