// Workspaces (owner, 23 Dec 2026): the sessions list grouped by workspace. A new workspace with its devices, + to add a
// device to it, Open all, the menu, Save tabs as workspace (devices typed in the box at the top too), and the folders
// and tab lists of older versions turned into workspaces. window.netconfigDesktop stands in for the desktop app.
import { chromium } from "playwright"; import { APP } from "./_serve.mjs"; import fs from "fs";
const DIR = import.meta.dirname;
const errors = [], ok = (m) => console.log("  ✓ " + m), bad = (m) => { errors.push(m); console.log("  ✗ " + m); }, is = (c, m, d) => c ? ok(m) : bad(`${m}: ${JSON.stringify(d)}`);
const b = await chromium.launch({ executablePath: process.env.CHROME || undefined });
const mock = fs.readFileSync(`${DIR}/mock.js`, "utf8");
const stub = `window.__opens=[];let __n=0;window.netconfigDesktop={app:"netconfig",
  term:{open:async(o)=>{window.__opens.push(o);return{ok:true,id:"t"+(++__n)};},
    write:async()=>{},resize:async()=>{},close:async()=>{},forgetHost:async()=>{},pickKey:async()=>({ok:false}),agent:async()=>({ok:false})},
  net:{interfaces:async()=>[],tftp:{status:async()=>({ok:true,running:false,files:[]}),files:async()=>[],onEvent:()=>()=>{}},
    services:{status:async()=>({}),onEvent:()=>()=>{}},syslog:{status:async()=>({}),onEvent:()=>()=>{}}}};`;
// What an older version left: a session in a folder, a workspace that is a list of tabs, and a device with no session.
const SEED = { "netconfig/d/sessions/old1": { name: "Core A", proto: "ssh", host: "10.99.1.1", port: 22, user: "admin", folder: "Core" }, "netconfig/d/sessions/old2": { name: "Loose", proto: "ssh", host: "10.99.1.9", port: 22, user: "admin" },
  "netconfig/d/devices/dev1": { name: "Dist-1", hotel: 0, ip: "10.99.1.5", role: "Core switch", vendor: "ios" } };
const OLD = [{ name: "Old set", tabs: [{ k: "home", t: "Home" }, { k: "builder", t: "Config builder" }, { k: "bulk", t: "Run on many", c: "#fff" }, { k: "s:old1", t: "Core A" }], cur: "bulk", split: null }];
const p = await (await b.newContext({ viewport: { width: 1500, height: 950 } })).newPage(), W = (ms = 300) => p.waitForTimeout(ms);
await p.route(/cdnjs|jsdelivr|fonts\.(googleapis|gstatic)/, r => r.abort());
await p.addInitScript(`window.__SEED=${JSON.stringify(SEED)};window.__EDIT=true;window.__UID="uid-admin";if(!localStorage.getItem("netconfig.workspaces"))localStorage.setItem("netconfig.workspaces",${JSON.stringify(JSON.stringify(OLD))});${stub}` + mock);
p.on("pageerror", e => bad("pageerror: " + e.message));
await p.goto(APP); await W(2500);
const names = (ws) => p.$$eval(`#ncfTree [data-ws="${ws}"] [data-session]`, els => els.map(e => e.getAttribute("data-session")));
const groups = () => p.$$eval("#ncfTree [data-ws]", els => els.map(e => e.getAttribute("data-ws")));
const tabs = () => p.$$eval("[data-tabk]", els => els.map(e => e.textContent.trim()));
const saved = () => p.evaluate(() => JSON.parse(localStorage.getItem("netconfig.workspaces")));
const sess = () => p.evaluate(() => [...window.__store].filter(([k]) => k.startsWith("netconfig/d/sessions/")).map(([, v]) => v));
const act = (ws, a) => p.click(`#ncfTree [data-ws="${ws}"] [${a}]`), menu = async (ws, k) => { await act(ws, "data-wsmenu"); await W(150); await p.click(`[data-wsdo="${k}"]`); await W(); };
const closeAll = async () => { while (await p.locator('[data-tabk] [aria-label^="Close"]').count()) { await p.locator('[data-tabk] [aria-label^="Close"]').first().click(); await W(80); } };

console.log("From an older version");
is((await groups()).join() === "Old set,Core,Not in a workspace", "the old workspace and the folder are workspaces now", await groups());
is((await names("Core")).join() === "Core A" && (await names("Old set")).join() === "Core A" && (await names("Not in a workspace")).join() === "Loose", "with their sessions; the rest is under Not in a workspace", await names("Core"));
await act("Old set", "data-wsopen"); await W(600);
is((await tabs()).join() === "Home,Core A,Run on many" && await p.getAttribute('[data-tabk="bulk"]', "aria-selected") === "true", "the old one opens its session and page, without the Config builder", await tabs());
await closeAll();

console.log("New workspace");
await p.click("#ncfNewWs"); await W();
await p.click("#ncfWsSave"); is(/Give the workspace a name/.test(await p.innerText("#ncfWs [role=alert]")), "a name is needed");
await p.fill('#ncfWs [aria-label="Workspace name"]', "core"); await p.click("#ncfWsSave"); is(/already a workspace/.test(await p.innerText("#ncfWs [role=alert]")), "a name already used is refused");
await p.fill('#ncfWs [aria-label="Workspace name"]', "Site B"); await p.click('#ncfWs [aria-label="Purple"]');
await p.click('#ncfWs [data-wspick="Core A"]'); await p.click('#ncfWs [data-wspick="Dist-1"]');
is(/: 2$/.test(await p.innerText("#ncfWsCount")), "two devices are ticked, one of them from Devices");
await p.evaluate(() => { window.__opens = []; }); await p.click("#ncfWsSaveOpen"); await W(1200);
is((await names("Site B")).join() === "Core A,Dist-1" && (await saved()).list.find(w => w.name === "Site B").color === "#C084FC", "Site B is saved with both and its colour", await names("Site B"));
is((await sess()).some(s => s.name === "Dist-1" && s.host === "10.99.1.5" && s.proto === "ssh"), "the device from Devices has a saved SSH session now");
is((await tabs()).join() === "Home,Core A,Dist-1", "Save and open all opens both", await tabs());
const term = await p.locator('[data-term="Core A"]').innerText().catch(() => ""); is(/password/i.test(term), "and they start connecting (asks for the password)", term.slice(-200));

console.log("Add a device from the workspace");
await act("Site B", "data-wsadd"); await W();
is(await p.getAttribute('#ncfEditWs button:has-text("Site B")', "aria-pressed") === "true", "+ opens New session with the workspace chosen");
const fill = async (n, h) => { await p.fill('#ncfEdit [aria-label="Session Name / Label *"]', n); await p.fill('#ncfEdit [aria-label="Remote Host / IP Address *"]', h); };
await p.fill('#ncfEdit [aria-label="Username"]', "netadmin"); await fill("AP-1", "10.99.2.1"); await p.click("#ncfSaveNext"); await W();
is(await p.inputValue('#ncfEdit [aria-label="Username"]') === "netadmin" && await p.inputValue('#ncfEdit [aria-label="Remote Host / IP Address *"]') === "", "Save and add another keeps the login and empties the address");
await fill("AP-2", "10.99.2.2"); await p.click("#ncfSave"); await W(500);
is((await names("Site B")).join() === "Core A,Dist-1,AP-1,AP-2" && (await tabs()).includes("AP-2") && !(await tabs()).includes("AP-1"), "both are in the workspace, and the last one is open", await names("Site B"));

console.log("Open all, again and again");
for (let i = 0; i < 2; i++) { await closeAll(); await p.evaluate(() => { window.__opens = []; }); await act("Site B", "data-wsopen"); await W(500);
  is((await tabs()).join() === "Home,Core A,Dist-1,AP-1,AP-2", `time ${i + 1}: every device opens`, await tabs()); }
await act("Site B", "data-wsopen"); await W(300); is((await tabs()).length === 5, "pressing it while open does not open them twice", await tabs());
await menu("Site B", "close"); is((await tabs()).join() === "Home", "Close all its tabs", await tabs());

console.log("Sessions and the menu");
await p.hover('#ncfTree [data-ws="Site B"] [data-session="AP-1"]'); await p.click('#ncfTree [data-ws="Site B"] [aria-label="Edit AP-1"]'); await W();
await p.click('#ncfEditWs button:has-text("Core")'); await p.click('#ncfEditWs button:has-text("Site B")'); await p.click('#ncfEdit button:text-is("Save")'); await W();
is((await names("Core")).join() === "Core A,AP-1" && !(await names("Site B")).includes("AP-1"), "editing a session moves it to another workspace", await names("Core"));
await menu("Core", "edit"); await p.click('#ncfWs [data-wspick="Core A"]'); await p.fill('#ncfWs [aria-label="Workspace name"]', "Floor 3"); await p.click("#ncfWsSave"); await W();
is((await names("Floor 3")).join() === "AP-1" && !(await groups()).includes("Core"), "Edit renames it and takes a device out", await groups());
await menu("Floor 3", "copy"); is((await names("Floor 3 copy")).join() === "AP-1", "Duplicate");
const n0 = (await sess()).length; await menu("Floor 3 copy", "del"); is(!(await groups()).includes("Floor 3 copy") && (await sess()).length === n0, "Delete removes the workspace and keeps its devices");
await p.fill("#ncfFilter", "floor"); await W(); is((await groups()).join() === "Floor 3" && (await names("Floor 3")).join() === "AP-1", "the filter finds a workspace by name", await groups()); await p.fill("#ncfFilter", "");
await p.click('#ncfTree [data-ws="Site B"] [aria-expanded]'); await W(); is(!(await names("Site B")).length, "a workspace can be closed up");

console.log("Save tabs as workspace");
await closeAll(); await p.fill('[data-rib="vaultbar"] ~ input, header input', "admin@10.99.7.7"); await p.press("header input", "Enter"); await W(500);
await p.click('[data-rib="tools"]'); await W(); await p.click('#ncfToolbox [data-tool="audit"]'); await W();
await p.click('[data-rib="workspaces"]'); await W();
is(/10\.99\.7\.7.*Open now, will be saved/s.test(await p.innerText("#ncfWs")) && /Audit log/.test(await p.innerText("#ncfWsPages")), "a device typed in the box at the top is offered, and the open pages", await p.innerText("#ncfWs"));
await p.fill('#ncfWs [aria-label="Workspace name"]', "Tonight"); await p.click('#ncfWsPages [aria-label="Don\'t open Tools"]'); await p.click("#ncfWsSave"); await W();
is((await names("Tonight")).join() === "10.99.7.7" && (await sess()).some(s => s.host === "10.99.7.7" && s.user === "admin"), "it is a saved session in the workspace now", await names("Tonight"));
await closeAll(); await act("Tonight", "data-wsopen"); await W(600);
is((await tabs()).join() === "Home,10.99.7.7,Audit log" && await p.getAttribute('[data-tabk="audit"]', "aria-selected") === "true", "Open all brings back the device and the page, with the same one in front", await tabs());

const before = await saved(); await p.reload(); await W(2500);
is(JSON.stringify((await saved()).list.map(w => w.name)) === JSON.stringify(before.list.map(w => w.name)), "the workspaces are kept after a restart, and an old folder does not come back", (await saved()).list.map(w => w.name));
// The menu of a workspace is whole, also when the list is narrow (owner, 24 Dec 2026: its left side was cut off).
{ await p.focus("#ncfSideGrip"); for (let i = 0; i < 12; i++) await p.keyboard.press("ArrowLeft"); await W(200); await p.locator("#ncfTree [data-wsmenu]").first().click(); await W(200);
  const r = await p.evaluate(() => { const m = document.querySelector('#ncfTree [role="menu"]').getBoundingClientRect(), hit = [...document.querySelectorAll("[data-wsdo]")].every(e => { const b = e.getBoundingClientRect(); return [b.left + 2, b.right - 2].every(x => e.contains(document.elementFromPoint(x, b.top + b.height / 2))); }); return { hit, side: Math.round(document.querySelector("#ncfSide").getBoundingClientRect().width), w: Math.round(m.width) }; });
  is(r.hit && r.side === 180, "the workspace menu is not cut off in the narrowest list", r); await p.keyboard.press("Escape"); }
// A workspace that kept the old Setup guide page opens AI Config instead.
{ const q = await (await b.newContext()).newPage(); await q.addInitScript(`window.__SEED={};window.__EDIT=true;window.__UID="uid-admin";localStorage.setItem("netconfig.workspaces",'{"v":2,"adopted":[],"list":[{"id":"g","name":"G","color":"#34D399","ids":[],"pages":[{"k":"guide","t":"Setup guide","c":"#fff"}],"cur":"guide"}]}');${stub}` + mock);
  await q.goto(APP); await q.waitForTimeout(2000); await q.click('#ncfTree [data-ws="G"] [data-wsopen]'); await q.waitForTimeout(400); is(await q.locator("#ncfAiPage").isVisible() && await q.locator('[data-tabk="guide"]').count() === 0, "a workspace with the old Setup guide page opens Set up with AI", 0); await q.close(); }
await b.close();
console.log(errors.length ? `\nFAIL — ${errors.length} problem(s)` : "\nPASS"); process.exit(errors.length ? 1 : 0);
