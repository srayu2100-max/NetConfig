// The path of a first-time user (owner, 24 Dec 2026: "very good and clear to user to use the app", "add device, need to
// allow to choose workspace also"): First steps on Home, Add device with a workspace, Connect and Back up from the
// device itself, one press to save its settings, and How this page works.
import { chromium } from "playwright"; import { APP } from "./_serve.mjs"; import fs from "fs"; import { SEED } from "./seed.mjs";
const errors = [], ok = (m) => console.log("  ✓ " + m), bad = (m) => { errors.push(m); console.log("  ✗ " + m); }, is = (c, m) => (c ? ok(m) : bad(m)), SHOT = process.env.SHOT;
const b = await chromium.launch({ executablePath: process.env.CHROME || undefined });
const mock = fs.readFileSync(import.meta.dirname + "/mock.js", "utf8");
// The "device" asks for a password first, refuses show running-config until window.__right, then answers with a config.
const stub = `window.__w=[];window.__opens=[];window.__right=false;window.netconfigDesktop={app:"netconfig",
  term:{open:async(o,onData)=>{window.__opens.push(o);window.__d=onData;setTimeout(()=>onData("User Access Verification\\r\\nPassword: "),50);return{ok:true,id:"t"+window.__opens.length};},write:async(id,t)=>{window.__w.push(t);
    if(/show running-config/.test(t))setTimeout(()=>window.__d("show running-config\\r\\n"+(window.__right?"hostname Core-SW-01\\r\\nvlan 10\\r\\n name STAFF\\r\\nvlan 20\\r\\n name GUEST\\r\\ninterface Gi1/0/1\\r\\n switchport access vlan 10\\r\\nend\\r\\nCore-SW-01#":"          ^\\r\\n% Invalid input detected at '^' marker.\\r\\nCore-SW-01>")),60);},
    resize:async()=>{},close:async()=>{},forgetHost:async()=>{}},
  net:{interfaces:async()=>[],tftp:{status:async()=>({ok:true,running:false,files:[]}),files:async()=>[],onEvent:()=>()=>{}},services:{status:async()=>({}),onEvent:()=>()=>{}},syslog:{status:async()=>({}),onEvent:()=>()=>{}}}};`;
const p = await (await b.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: SHOT ? 2 : 1 })).newPage(), W = (ms = 300) => p.waitForTimeout(ms); p.setDefaultTimeout(5000);
p.on("pageerror", e => bad("pageerror: " + e.message));
await p.addInitScript(`window.__SEED=${JSON.stringify(SEED)};window.__EDIT=true;window.__UID="uid-admin";${stub}` + mock);
const shot = async (n) => { if (SHOT) { await W(300); await p.screenshot({ path: `${SHOT}/${n}.png` }); } };
const rec = (c) => p.evaluate((c) => [...window.__store.entries()].filter(([k]) => k.startsWith(`netconfig/d/${c}/`)).map(([k, v]) => ({ id: k.split("/").pop(), ...v })), c);
const spaces = () => p.evaluate(() => JSON.parse(localStorage.getItem("netconfig.workspaces") || "{}").list || []);
await p.goto(APP); await W(1500);
const doneSteps = () => p.locator('[data-first][data-done="true"]').evaluateAll(l => l.map(e => e.dataset.first).join());
is(await p.locator("[data-first]").count() === 4 && await doneSteps() === "", "Home starts with four first steps, none done"); await shot("1-first-steps");

await p.click('[data-firstgo="add"]'); await W();
await p.click('#ncfEdit button:has-text("New workspace")'); await p.fill('[aria-label="New workspace name"]', "Site B"); await p.keyboard.press("Enter"); await W();
is(await p.getAttribute('#ncfEditWs button:has-text("Site B")', "aria-pressed") === "true", "Add device: a new workspace is made and chosen in the window");
await p.fill('#ncfEdit [aria-label="Name"]', "Core-SW-01"); await p.click("#ncfSave"); await W();
is(/management IP first/.test(await p.locator('#ncfEdit [role="alert"]').innerText()) && !(await rec("devices")).length, "a workspace without an IP address is explained, and nothing is saved yet");
await p.fill('#ncfEdit [aria-label="Management IP"]', "10.99.0.11"); await p.selectOption('#ncfEdit [aria-label="Connect with"]', "telnet"); await p.fill('#ncfEdit [aria-label="Username"]', "admin");
is(!(await p.locator('#ncfEdit [aria-label="Serial number"]').isVisible()), "the seldom used boxes are under More details"); await shot("2-add-device");
await p.click("#ncfSaveConnect"); await W(1200);
const s = await rec("sessions"), ws = await spaces();
is(s.length === 1 && s[0].host === "10.99.0.11" && s[0].proto === "telnet" && s[0].user === "admin" && +s[0].port === 23, "Save and connect saves how to reach it");
is(ws.length === 1 && ws[0].name === "Site B" && ws[0].ids.join() === s[0].id, "the device is in the workspace");
is((await p.evaluate(() => window.__opens.length)) === 1 && /save a copy of its settings/.test(await p.locator("#ncfNext").innerText()), "it connects, and a bar says what comes next"); await shot("3-connected");

await p.click("#ncfNextGo"); await W();
is(await p.locator("#ncfBackupGo").isVisible() && /Core-SW-01/.test(await p.locator("#ncfBackupNow").innerText()), "the bar opens the backup of that device, with one button");
await p.click("#ncfBackupGo"); await W();
is(/still asking you to sign in/.test(await p.locator("#ncfNote").innerText()) && !(await p.evaluate(() => window.__w.length)), "before the sign-in it says so, and types nothing at the password question");
await p.evaluate(() => window.__d("\r\nCore-SW-01>")); await W(); await p.click("#ncfBackupGo"); await W(4200);
is(/refused/.test(await p.locator("#ncfNote").innerText()) && !(await rec("configs")).length, "an error answer is explained and not kept as a backup");
await p.evaluate(() => { window.__right = true; }); await p.click("#ncfBackupGo"); await W(4200);
const c = await rec("configs"); is(c.length === 1 && /^hostname Core-SW-01/.test(c[0].text) && /Done/.test(await p.locator("#ncfBackupNow").innerText()), "one press reads and saves the settings"); await shot("4-backup-done");
is(!(await p.locator("#ncfConfig").isVisible()), "pasting by hand is folded away");

await p.click('[data-rib="devices"]'); await W();
is(await p.innerText('[data-devconnect="Core-SW-01"]') === "Open", "Devices: a connected device says Open"); await p.click('[data-pagehelp="devices"]'); await W(); is(await p.locator('[data-pagehelpbox="devices"] li').count() === 3, "How this page works: three steps"); await shot("5-devices");
await p.click('[data-devbackup="Core-SW-01"]'); await W(); is(await p.locator("#ncfBackupNow").isVisible(), "Back up on a device goes to its backup");
await p.click('[data-rib="devices"]'); await p.locator('[data-device="Core-SW-01"] button:text-is("Edit")').click(); await W();
is(await p.getAttribute('#ncfEditWs button:has-text("Site B")', "aria-pressed") === "true", "Edit shows its workspace"); await p.click('#ncfEditWs button:has-text("None")'); await p.click("#ncfSave"); await W(500);
is(!(await spaces())[0].ids.length && (await rec("sessions")).length === 1, "None takes it out of the workspace; no second session is made");

await p.click('[data-rib="servers"]'); await W(); is(await p.locator('[data-pagehelpbox="servers"]').isVisible(), "Servers explains itself the first time"); await shot("6-servers");
await p.click('[data-pagehelpok="servers"]'); await p.reload(); await W(1500); await p.click('[data-rib="servers"]'); await W(); is(!(await p.locator('[data-pagehelpbox="servers"]').count()), "after Got it, it stays closed");
await p.click('[data-rib="home"]'); await W(); await p.click("#ncfFirstHide"); await W(); is(!(await p.locator("#ncfFirst").count()), "Hide puts the first steps away");
await p.click('[data-rib="devices"]'); await p.click("#ncfAddDevice"); await W(); await p.fill('#ncfEdit [aria-label="Name"]', "AP-1"); await p.fill('#ncfEdit [aria-label="Management IP"]', "10.99.0.12"); const before = (await rec("sessions")).length; await p.click("#ncfSave"); await W(500);
is((await rec("devices")).some(d => d.name === "AP-1") && (await rec("sessions")).length === before, "plain Save adds only the device");
await p.click('[data-devconnect="AP-1"]'); await W(); is(await p.inputValue('#ncfEdit [aria-label="Remote Host / IP Address *"]') === "10.99.0.12", "Connect without a saved session opens New session, filled in");
await b.close(); console.log(errors.length ? `\nFAIL nceasy (${errors.length})` : "\nPASS nceasy"); process.exit(errors.length ? 1 : 0);
