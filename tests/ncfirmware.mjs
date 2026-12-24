// The guided firmware upgrade on the page (24 Dec 2026): a pretend Catalyst 9300 behind a session tab. Check and copy, Switch over
// with a restart and a new connection, and the person's decision when something is missing. The rules are in scripts/test-firmware.mjs.
import { chromium } from "playwright"; import { APP } from "./_serve.mjs"; import fs from "fs"; import { SEED } from "./seed.mjs";
const DIR = import.meta.dirname, SHOTS = process.env.SHOTS || "", errors = [], ok = (m) => console.log("  ✓ " + m), bad = (m) => { errors.push(m); console.log("  ✗ " + m); };
const b = await chromium.launch({ executablePath: process.env.CHROME || undefined }), mock = fs.readFileSync(`${DIR}/mock.js`, "utf8"), W = (ms = 300) => p.waitForTimeout(ms);
const FILE = "cat9k_iosxe.17.12.04.SPA.bin", SHA = "ab".repeat(64);
function device() { // runs in the page
  const F = "cat9k_iosxe.17.12.04.SPA.bin", s = window.__sw = { v: "17.09.04", st: "", file: false, ask: "", opens: 0, lose: false, sent: [] }, P = "\r\nCore-SW-01#";
  const answer = (c) => { if (s.ask) { const a = s.ask; s.ask = ""; if (a === "copy") { s.file = true; return "\r\n!!!!\r\n1200000000 bytes copied in 9 secs" + P; } if (a === "act") { s.v = "17.12.04"; s.st = "U"; setTimeout(() => window.__close && window.__close(), 900); return "\r\nSUCCESS: install_activate\r\n"; } if (a === "abort") { s.v = "17.09.04"; s.st = "I"; return "\r\nSUCCESS: install_abort" + P; } }
    s.sent.push(c); const e = c + "\r\n";
    if (c === "show privilege") return e + "Current privilege level is 15" + P;
    if (c === "show version") return e + `Cisco IOS XE Software, Version ${s.v}\r\nSwitch Ports Model              SW Version        SW Image              Mode\r\n*    1 65    C9300-48P          ${s.v}          CAT9K_IOSXE           INSTALL` + P;
    if (c === "show install summary") return e + `IMG   C    17.09.04.0.5557\r\n${s.st ? `IMG   ${s.st}    17.12.04.0.4567\r\n` : ""}Auto abort timer: ${s.st === "U" ? "active on install_activate, time before rollback - 00:58:42" : "inactive"}` + P;
    if (c === "show switch") return e + "*1       Active   0c75.bd11.4e00     15     V01     Ready" + P;
    if (c === "show boot system") return e + "BOOT variable = flash:packages.conf;\r\nManual Boot = no" + P;
    if (c === "show running-config") return e + "Building configuration...\r\n\r\nCurrent configuration : 99 bytes\r\nversion 17.9\r\nhostname Core-SW-01\r\nend" + P;
    if (/bytes free/.test(c)) return e + "11353194496 bytes total (5000000000 bytes free)" + P;
    if (/^dir flash:cat/.test(c)) return e + (s.file ? `434184  -rw-  1200000000  Dec 20 2026 08:11:22 +00:00  ${F}` : "%Error opening flash:/x (No such file or directory)") + P;
    if (/^copy/.test(c)) { s.ask = "copy"; return e + `Destination filename [${F}]? `; } if (/^verify/.test(c)) return e + `verify /sha512 (flash:${F}) = ${"ab".repeat(64)}` + P;
    if (/^install add/.test(c)) { s.st = "I"; return e + "SUCCESS: install_add" + P; } if (/^install activate/.test(c)) { s.ask = "act"; return e + "This operation may require a reload of the system. Do you want to proceed? [y/n]"; }
    if (c === "install abort") { s.ask = "abort"; return e + "This operation may require a reload of the system. Do you want to proceed? [y/n]"; } if (c === "install commit") { s.st = "C"; return e + "SUCCESS: install_commit" + P; }
    if (c === "write memory") return e + "[OK]" + P; if (c === "show interfaces status") return e + `Gi1/0/1   AP-1               connected    10         a-full a-1000 10/100/1000BaseTX\r\nTe1/1/1   up                 ${s.lose && s.st === "U" ? "notconnect  " : "connected   "} trunk      full    10G SFP-10GBase-SR` + P;
    if (c === "show ip route summary") return e + "Total           2           10          0" + P; return e.trimEnd() + "\r\n" + P; };
  window.netconfigDesktop = { app: "netconfig", awake: async (on) => { (window.__awake = window.__awake || []).push(on); return { ok: true }; },
    term: { open: async (o, onData, onClose) => { s.opens++; window.__close = () => onClose({ id: "t" + s.opens, message: "disconnected" }); window.__data = onData; setTimeout(() => onData("Core-SW-01#"), 50); return { ok: true, id: "t" + s.opens }; }, write: async (id, t) => { const c = t.replace(/[\r\n]+$/, ""); if (!c && !s.ask) return; setTimeout(() => window.__data(answer(c)), 20); }, resize: async () => {}, close: async () => {}, forgetHost: async () => {} },
    audit: { add: async (e) => { (window.__audit = window.__audit || []).push(e); return { ok: true }; }, list: async () => [] },
    net: { interfaces: async () => [], tftp: { status: async () => ({ ok: true, running: false, files: [] }), files: async () => [], onEvent: () => () => {} }, services: { status: async () => ({}), onEvent: () => () => {} }, syslog: { status: async () => ({}), onEvent: () => () => {} } } }; }
const at = "2026-12-24T01:00:00.000Z", flat = { ...SEED, "netconfig/d/devices/d1": { id: "d1", hotel: 0, updatedAt: at, name: "Core-SW-01", vendor: "ios", ip: "10.99.0.11" }, "netconfig/d/devices/d2": { id: "d2", hotel: 0, updatedAt: at, name: "FW-01", vendor: "fortios", ip: "10.99.0.1" } };
const p = await (await b.newContext({ viewport: { width: 1500, height: 1050 }, deviceScaleFactor: SHOTS ? 2 : 1 })).newPage(); p.setDefaultTimeout(8000);
await p.route(/cdnjs|jsdelivr|fonts\.(googleapis|gstatic)/, r => r.abort()); p.on("pageerror", e => bad("pageerror: " + e.message));
// The waits for a restart are minutes; here every long wait is cut to a tenth of a second.
await p.addInitScript(`{const T=window.setTimeout;window.setTimeout=(f,ms,...a)=>T(f,ms>=5000&&ms<=30000?100:ms,...a);}window.__SEED=${JSON.stringify(flat)};window.__EDIT=true;window.__UID="uid-admin";(${device})();` + mock);
const shot = async (n) => { if (SHOTS) await p.screenshot({ path: `${SHOTS}/${n}.png` }); }, txt = (s) => p.locator(s).innerText().catch(() => ""), sw = () => p.evaluate(() => window.__sw);
await p.goto(APP); await W(2300);
await p.click('[data-rib="session"]'); await W(); await p.click('#ncfEdit [data-proto="telnet"]'); await p.fill('#ncfEdit [aria-label="Session Name / Label *"]', "Core telnet"); await p.fill('#ncfEdit [aria-label="Remote Host / IP Address *"]', "10.99.0.11"); await p.click("#ncfSave"); await W(800);
const cb = p.locator('[data-term="Core telnet"] [data-connect]'); if (await cb.count()) await cb.first().click(); await W(600);
await p.click('[data-rib="backups"]'); await W(); await p.click('[data-nccm-tab="firmware"]'); await W();
if (/1 other device isn't covered/.test(await txt("#ncfFirmware")) && !(await p.locator('[data-fwdev="FW-01"]').count())) ok("only Cisco switches can be chosen, and the page says so"); else bad("devices");
await p.check('[data-fwdev="Core-SW-01"] input'); await p.fill('[aria-label="Firmware file"]', FILE); await p.fill('[aria-label="Copy from"]', "http://10.99.0.5:8080/"); await p.fill('[aria-label="Firmware reason"]', "CHG-7"); await p.click("#ncfFwPrep"); await W(200);
if (/SHA512/.test(await txt("#ncfFwErr")) && !(await sw()).sent.length) ok("nothing starts without the hash from Cisco"); else bad("hash");
await p.fill('[aria-label="Hash from Cisco"]', SHA); await p.click("#ncfFwPrep"); await p.waitForFunction(() => /1 ready\./.test((document.querySelector("#ncfFwNote") || {}).innerText || ""), null, { timeout: 40000 }).catch(async () => bad("prepare " + await txt("#ncfFwSteps")));
let s = await sw(); if (s.st === "I" && !s.sent.some(c => /activate/.test(c)) && /17\.12\.04 is ready/.test(await txt("#ncfFwSteps"))) ok("Check and copy ends with the version ready, without a restart"); else bad("prepared " + JSON.stringify(s)); await shot("fw1-ready");
await p.click("#ncfFwOver"); await p.click("#ncfFwGo"); await W(200); if (/Type RESTART/.test(await txt("#ncfFwErr"))) ok("Switch over needs RESTART typed"); else bad("restart word");
await p.evaluate(() => { window.__sw.lose = true; }); await p.fill('[aria-label="Type RESTART"]', "RESTART"); await p.click("#ncfFwGo"); await p.waitForSelector("#ncfFwDecide", { timeout: 60000 }).catch(async () => bad("over " + await txt("#ncfFwSteps"))); s = await sw(); await shot("fw2-decide");
if (s.opens === 2 && s.v === "17.12.04" && /Te1\/1\/1/.test(await txt("#ncfFwSteps")) && !s.sent.includes("install commit")) ok("after the restart it connects again, sees the missing port and asks the person"); else bad("decide " + JSON.stringify(s));
await p.click('[data-nccm-tab="overview"]'); await W(200); await p.click('[data-nccm-tab="firmware"]'); await W(200); if (await p.locator("#ncfFwDecide").count()) ok("the run and its question are still there after looking at another tab"); else bad("lost the run");
await p.click('#ncfFwDecide [data-fwkeep]'); await p.waitForFunction(() => /is kept/.test((document.querySelector("#ncfFwNote") || {}).innerText || "")).catch(() => bad("keep"));
const au = await p.evaluate(() => window.__audit.filter(e => e.via === "firmware" && e.kind === "change").map(e => e.text).join("|")), aw = await p.evaluate(() => window.__awake.join());
if ((await sw()).st === "C" && /copy and unpack[^|]*CHG-7/.test(au) && /install commit\): done/.test(au) && aw === "true,false,true,false") ok("Keep commits; the audit log has each part, and the computer was kept awake only during the runs"); else bad("end " + au + aw);
await b.close(); console.log(errors.length ? `FAIL ${errors.length}` : "PASS"); process.exit(errors.length ? 1 : 0);
