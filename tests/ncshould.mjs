// The config Should items (roadmap #26, #46, #47, 21 Dec 2026): devices imported from NetBox, config history
// written to a Git folder as versions are kept, and approval before Run on many (typed, or a second person's PIN),
// written to the audit log.
import { chromium } from "playwright"; import { APP } from "./_serve.mjs"; import fs from "fs"; import { SEED } from "./seed.mjs";
const connectIfNeeded = async (p, sel) => { const l = p.locator(sel); if (await l.count()) await l.first().click(); };
const DIR = import.meta.dirname;
const errors = [], ok = (m) => console.log("  ✓ " + m), bad = (m) => { errors.push(m); console.log("  ✗ " + m); };
const check = (c, m, info = "") => (c ? ok(m) : bad(`${m}${info ? `: ${info}` : ""}`));
const b = await chromium.launch({ executablePath: process.env.CHROME || undefined });
const mock = fs.readFileSync(`${DIR}/mock.js`, "utf8");
const stub = `window.__w=[];window.__git=[];window.__audit=[];window.__nbAsk=null;
window.netconfigDesktop={app:"netconfig",user:"max",
  term:{open:async(o,onData)=>{window.__d=onData;return{ok:true,id:"t1"};},write:async(id,t)=>{window.__w.push(t);setTimeout(()=>window.__d&&window.__d(t.replace(/\\r$/,"")+"\\r\\nSW#"),30);},resize:async()=>{},close:async()=>{},forgetHost:async()=>{}},
  net:{interfaces:async()=>[],tftp:{status:async()=>({ok:true,running:false,files:[]}),files:async()=>[],onEvent:()=>()=>{}},services:{status:async()=>({}),onEvent:()=>()=>{}},syslog:{status:async()=>({}),onEvent:()=>()=>{}}},
  audit:{add:async(o)=>{window.__audit.push(o);return{ok:true};},list:async()=>[],verify:async()=>({ok:true,count:0})},
  netbox:{devices:async(o)=>{window.__nbAsk=o;if(o.token!=="good")return{ok:false,message:"The token was not accepted (or it can't read devices)."};return{ok:true,rows:[
    {name:"core-sw-02",ip:"10.0.0.2",vendor:"ios",role:"Core switch",site:"HQ",rack:"R1",model:"C9300-48P",manufacturer:"Cisco",serial:"FOC1",status:"Active",custom:{owner:"netops"},source:{id:1}},
    {name:"fw-01",ip:"10.0.0.1",vendor:"fortios",role:"Firewall",site:"HQ",model:"FortiGate 60F",manufacturer:"Fortinet",custom:{},source:{id:2}},
    {name:"Core-SW-01",ip:"10.99.0.11",vendor:"ios",role:"Core switch",site:"HQ",model:"",manufacturer:"",custom:{},source:{id:3}}]};}},
  cfgInbox:{list:async()=>[],ack:async()=>({ok:true}),onNew:()=>()=>{},pickGit:async()=>({ok:true,folder:"/home/max/config-history"}),exportGit:async(f,v)=>{window.__git.push({f,n:v.length,v});return{ok:true,added:1,total:v.length,folder:f};}}};`;
const p = await (await b.newContext({ viewport: { width: 1500, height: 950 } })).newPage();
await p.route(/cdnjs|jsdelivr|fonts\.(googleapis|gstatic)/, r => r.abort());
await p.addInitScript(`window.__SEED=${JSON.stringify(SEED)};window.__EDIT=true;window.__UID="uid-admin";${stub}` + mock);
p.on("pageerror", e => bad("pageerror: " + e.message));
const W = (ms = 400) => p.waitForTimeout(ms);
await p.goto(APP); await W(2500);
await p.click('[data-rib="devices"]'); await W(); await p.click("#ncfAddDevice"); await W();
await p.fill('#ncfEdit [aria-label="Name"]', "Core-SW-01"); await p.fill('#ncfEdit [aria-label="Management IP"]', "10.99.0.11"); await p.click("#ncfSave"); await W(500);

// NetBox import.
await p.click("#ncfNetbox"); await W(200);
await p.fill('#ncfNetboxBox [aria-label="NetBox address"]', "https://netbox.example.com"); await p.fill('#ncfNetboxBox [aria-label="API token"]', "bad"); await p.click("#ncfNetboxFetch"); await W(300);
check(/not accepted/.test(await p.locator("#ncfNetboxMsg").innerText()), "a wrong token is said plainly");
await p.fill('#ncfNetboxBox [aria-label="API token"]', "good"); await p.fill('#ncfNetboxBox [aria-label="Only the site (slug)"]', "hq"); await p.click("#ncfNetboxFetch"); await W(300);
check(/3 devices found; 1 already in Devices/.test(await p.locator("#ncfNetboxMsg").innerText()) && (await p.evaluate(() => window.__nbAsk.site)) === "hq", "the devices are shown first, with the one already in Devices marked, and the site filter is sent");
check(await p.locator('#ncfNetboxRows [data-nb="Core-SW-01"] input').isDisabled(), "a device already in Devices can't be added twice");
await p.uncheck('#ncfNetboxRows [aria-label="Import fw-01"]'); await p.click("#ncfNetboxImport"); await W(500);
const devs = await p.evaluate(() => [...window.__store].filter(([k]) => k.startsWith("netconfig/d/devices/")).map(([, v]) => v));
const c1 = devs.find((d) => d.name === "core-sw-02");
check(devs.length === 2 && c1 && c1.ip === "10.0.0.2" && c1.vendor === "ios" && c1.role === "Core switch" && c1.location === "HQ, R1" && c1.serial === "FOC1" && /owner: netops/.test(c1.notes) && !devs.some((d) => d.name === "fw-01"), "only the chosen new device is added, with its IP, vendor, role, site, rack, serial and custom fields", JSON.stringify(devs));
check(!(await p.evaluate(() => JSON.stringify(localStorage))).includes("good"), "the token isn't saved");

// Config history in Git.
await p.click('[data-rib="backups"]'); await W(); await p.click('[data-nccm-tab="history"]'); await W(300); await p.click('summary:has-text("Config history in Git")'); await p.click('#ncfGitHistory button:has-text("Choose a folder")'); await W(200);
await p.check('#ncfGitHistory input[type=checkbox]'); await W(100);
await p.selectOption('#ncfBackups [aria-label="Device"]', { label: "My network · Core-SW-01" }).catch(async () => p.selectOption('#ncfBackups [aria-label="Device"]', { index: 1 })); await W();
await p.click("#ncfByHand > summary"); await p.fill("#ncfConfig", "hostname Core-SW-01\nvlan 10\n"); await p.click("#ncfKeep"); await W(1000);
let g = await p.evaluate(() => window.__git);
check(g.length === 1 && g[0].f === "/home/max/config-history" && g[0].n === 1 && g[0].v[0].name && g[0].v[0].text.includes("vlan 10"), "with \"Add each new version by itself\", a kept version is written to the Git folder", JSON.stringify(g).slice(0, 300));
await p.click("#ncfGitExport"); await W(300); g = await p.evaluate(() => window.__git);
check(g.length === 2 && /1 new commit/.test(await p.locator("body").innerText()), "Export now writes the history and says how many commits were added");

// Approval before Run on many.
await p.click('[data-rib="session"]'); await W(); await p.click('#ncfEdit [data-proto="telnet"]'); await W(200);
await p.fill('#ncfEdit [aria-label="Session Name / Label *"]', "Core telnet"); await p.fill('#ncfEdit [aria-label="Remote Host / IP Address *"]', "10.99.0.11");
await p.click("#ncfSave"); await W(800); await connectIfNeeded(p, '[data-term="Core telnet"] [data-connect]'); await W(600);
await p.click('[data-rib="tools"]'); await W(300); await p.click('#ncfToolbox [data-tool="bulk"]'); await W(600);
await p.fill("#ncfBulkTpl", "conf t\nvlan 30\nend"); await p.fill('#ncfBulk [aria-label="Checks before (output kept)"]', ""); await p.fill('#ncfBulk [aria-label="Checks after (output kept)"]', ""); await p.fill('#ncfBulk [aria-label="Save the config at the end"]', "");
await p.check('#ncfBulkTargets [aria-label="Run on Core telnet"]');
await p.locator("#ncfApproval summary").click(); await p.check('#ncfApproval input[type=radio] >> nth=1'); await W(100);
await p.click("#ncfBulkRun"); await W(300);
check(await p.locator("#ncfBulkDryOut").count() === 1 && /vlan 30/.test(await p.locator("#ncfBulkDryOut").innerText()), "with typed approval, Run shows every line first (the dry run)");
await p.fill('#ncfBulkConfirm [aria-label="Type RUN and the number of devices"]', "yes"); await p.click("#ncfBulkGo"); await W(200);
check(/Type RUN 1/.test(await p.locator("#ncfBulkConfirm").innerText()) && !(await p.evaluate(() => window.__w.join(""))).includes("vlan 30"), "the wrong words don't run it");
await p.fill('#ncfBulkConfirm [aria-label="Type RUN and the number of devices"]', "run 1"); await p.click("#ncfBulkGo"); await W(2500);
check((await p.evaluate(() => window.__w.join(""))).includes("vlan 30"), "RUN 1 runs it");
let au = await p.evaluate(() => window.__audit.filter((a) => a.via === "approval"));
check(au.length === 1 && au[0].kind === "change" && /Confirmed by typing RUN for 1 device: Core telnet/.test(au[0].text), "the confirmation is written to the audit log", JSON.stringify(au));
// A second person.
await p.click('#ncfApproval input[type=radio] >> nth=2'); await W(200);
check(await p.evaluate(() => JSON.parse(localStorage.getItem("netconfig.runApproval")).mode) === "type", "a second person needs a PIN set first");
await p.fill('#ncfApproval [aria-label="Approval PIN to set"]', "482913"); await p.click('#ncfApproval input[type=radio] >> nth=2'); await W(800);
const ap = await p.evaluate(() => localStorage.getItem("netconfig.runApproval"));
check(/"mode":"second"/.test(ap) && !ap.includes("482913"), "the PIN is kept only as a hash");
await p.fill("#ncfBulkTpl", "conf t\nvlan 40\nend"); await p.click("#ncfBulkRun"); await W(300);
await p.fill('#ncfBulkConfirm [aria-label="Second person\'s name"]', "max"); await p.fill('#ncfBulkConfirm [aria-label="Approval PIN"]', "482913"); await p.click("#ncfBulkGo"); await W(200);
check(/someone else/.test(await p.locator("#ncfBulkConfirm").innerText()), "the person who runs it can't approve it themselves");
await p.fill('#ncfBulkConfirm [aria-label="Second person\'s name"]', "Somchai"); await p.fill('#ncfBulkConfirm [aria-label="Approval PIN"]', "000000"); await p.click("#ncfBulkGo"); await W(600);
check(/PIN isn't right/.test(await p.locator("#ncfBulkConfirm").innerText()) && !(await p.evaluate(() => window.__w.join(""))).includes("vlan 40"), "a wrong PIN doesn't run it");
await p.fill('#ncfBulkConfirm [aria-label="Approval PIN"]', "482913"); await p.click("#ncfBulkGo"); await W(2500);
au = await p.evaluate(() => window.__audit.filter((a) => a.via === "approval"));
check((await p.evaluate(() => window.__w.join(""))).includes("vlan 40") && /Approved by Somchai \(second person\)/.test(au[1] && au[1].text), "the second person's approval runs it and is written to the audit log");
await p.fill('#ncfApproval [aria-label="Approval PIN to set"]', "nope"); await p.click('#ncfApproval input[type=radio] >> nth=0'); await W(400);
check(await p.evaluate(() => JSON.parse(localStorage.getItem("netconfig.runApproval")).mode) === "second", "turning the second person off needs the PIN");
await b.close();
console.log(errors.length ? `\nFAIL — ${errors.length} problem(s)` : "\nPASS"); process.exit(errors.length ? 1 : 0);
