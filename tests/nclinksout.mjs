// Company systems on the page (24 Dec 2026): the company vault, the ticket settings and Make a ticket, and Send back to NetBox.
import { chromium } from "playwright"; import { APP } from "./_serve.mjs"; import fs from "fs"; import { SEED } from "./seed.mjs";
const DIR = import.meta.dirname, SHOTS = process.env.SHOTS || "", errors = [], ok = (m) => console.log("  ✓ " + m), bad = (m) => { errors.push(m); console.log("  ✗ " + m); };
const b = await chromium.launch({ executablePath: process.env.CHROME || undefined }), mock = fs.readFileSync(`${DIR}/mock.js`, "utf8"), W = (ms = 300) => p.waitForTimeout(ms);
const stub = `window.__xv=[];window.__t={ok:true,on:false};window.netconfigDesktop={app:"netconfig",term:{open:async()=>({ok:false}),write:async()=>{},resize:async()=>{},close:async()=>{},forgetHost:async()=>{}},audit:{add:async(e)=>{(window.__audit=window.__audit||[]).push(e);return{ok:true};},list:async()=>[]},
  extvault:{list:async()=>({ok:true,list:window.__xv}),save:async(o)=>{const {secret,...r}=o;const c={id:"v1",label:"HashiCorp Vault",hasSecret:true,...r,name:r.name||"HashiCorp Vault"};window.__xv=[c];return{ok:true,connection:c};},remove:async()=>{window.__xv=[];return{ok:true};},read:async(r)=>{window.__read=r;return window.__down?{ok:false,message:"HQ didn't answer in time."}:{ok:true,value:"from-hq"};},test:async()=>({ok:true,length:14})},
  tickets:{get:async()=>window.__t,save:async(o)=>{const {secret,...r}=o;window.__t={ok:true,on:true,...r};return window.__t;},test:async()=>({ok:true,message:"Signed in. Project: Network."}),create:async(o)=>{window.__tick=o;return{ok:true,kind:"jira",id:"NET-7",key:"NET-7",url:"https://j.example.com/browse/NET-7"};},comment:async()=>({ok:true})},
  netbox:{devices:async()=>({ok:true,rows:[]}),compare:async(o)=>{window.__cmp=o;return{ok:true,seen:2,missing:["last_backup"],out:[{name:"Edge",why:"not in NetBox"}],rows:[{id:1,name:"Core-SW-01",field:"serial",from:"",to:"FCW1"},{id:1,name:"Core-SW-01",field:"sw_version",from:"17.6.1",to:"17.09.04"}]};},push:async(o)=>{window.__push=o;return{ok:true,done:o.rows,bad:[]};}},
  net:{interfaces:async()=>[],tftp:{status:async()=>({ok:true,running:false,files:[]}),files:async()=>[],onEvent:()=>()=>{}},services:{status:async()=>({}),onEvent:()=>()=>{}},syslog:{status:async()=>({}),onEvent:()=>()=>{}}}};`;
const at = "2026-12-24T01:00:00.000Z", seed = { ...SEED, "netconfig/d/devices": { d1: { name: "Core-SW-01", vendor: "ios", ip: "10.99.0.11", firmware: "17.09.04" }, d2: { name: "Edge", vendor: "ios", ip: "10.99.0.1" } },
  "netconfig/d/configs": { c1: { device: "d1", at, text: "version 17.9\nhostname Core-SW-01\nenable password cisco123\nsnmp-server community topsecret RO\ninterface Gi1/0/1\n switchport mode access" } } };
const flat = Object.fromEntries(Object.entries(seed).flatMap(([c, docs]) => Object.entries(docs).map(([id, v]) => [`${c}/${id}`, { id, hotel: 0, updatedAt: at, ...v }])));
const p = await (await b.newContext({ permissions: ["clipboard-read", "clipboard-write"], viewport: { width: 1400, height: 1000 }, deviceScaleFactor: SHOTS ? 2 : 1 })).newPage(); p.setDefaultTimeout(8000);
await p.route(/cdnjs|jsdelivr|fonts\.(googleapis|gstatic)/, r => r.abort());
await p.addInitScript(`window.__SEED=${JSON.stringify(flat)};window.__EDIT=true;window.__UID="uid-admin";${stub}` + mock); p.on("pageerror", e => bad("pageerror: " + e.message));
const shot = async (n) => { if (SHOTS) await p.screenshot({ path: `${SHOTS}/${n}.png` }); }, txt = (s) => p.locator(s).innerText().catch(() => "");
await p.goto(APP); await W(2300);
// the company vault
await p.click('[data-rib="vaultbar"]'); await W(); await p.fill("#ncfPass", "a long master password"); await p.fill("#ncfPass2", "a long master password"); await p.click("#ncfCreate"); await p.waitForSelector("#ncfCompanyVaults");
await p.click("#ncfXvNew"); await p.fill('[aria-label="Name"][placeholder="HashiCorp Vault"]', "HQ"); await p.fill('[aria-label="Vault address"]', "https://vault.example.com:8200"); await p.fill('[aria-label="Token"]', "hvs.x"); await p.click("#ncfXvSave"); await W();
await p.fill('[aria-label="Name for it here"]', "Core switches"); await p.fill('[aria-label="Device user"]', "admin"); await p.fill('[aria-label="Path in the vault"]', "secret/network/core"); await p.click("#ncfXvTest"); await W();
if (/a password of 14 characters/.test(await txt("#ncfXvMsg"))) ok("Test says that the password can be read, without showing it"); else bad("test " + await txt("#ncfXvMsg"));
await p.click("#ncfXvAddGo"); await W(500); await shot("1-company-vault");
await p.locator("#ncfCreds tr", { hasText: "Core switches" }).getByText("Copy password").click(); await W(500);
const ref = await p.evaluate(() => window.__read), clip = await p.evaluate(() => navigator.clipboard.readText());
if (/company vault/.test(await txt("#ncfCreds")) && ref && ref.src === "v1" && ref.path === "secret/network/core" && ref.field === "password" && clip === "from-hq") ok("the password is read from the company vault when it is used"); else bad("ref " + JSON.stringify(ref) + clip);
await p.evaluate(() => { window.__down = true; }); await p.locator("#ncfCreds tr", { hasText: "Core switches" }).getByText("Copy password").click(); await W(400);
if (/HQ didn't answer in time/.test(await txt("body"))) ok("when the vault can't be reached, it says so"); else bad("down");
// tickets
await p.click('[data-rib="settings"]'); await W(); await p.click("#ncfTickSet"); await p.selectOption('[aria-label="Ticket system"]', "jira"); await p.fill('[aria-label="Ticket system address"]', "https://company.atlassian.net"); await p.fill('[aria-label="Project key"]', "NET"); await p.fill('[aria-label="Ticket user"]', "net@example.com"); await p.fill('[aria-label="Ticket password or token"]', "tok"); await p.locator("#ncfTickForm").scrollIntoViewIfNeeded(); await shot("2-ticket-settings"); await p.click("#ncfTickSave"); await W();
if (/Signed in/.test(await txt("#ncfTickMsg"))) ok("the ticket system is set up and checked"); else bad("tick " + await txt("#ncfTickMsg"));
await p.keyboard.press("Escape"); await W(); if (await p.locator("#ncfSettings").count()) { await p.locator('[aria-label="Close"]').last().click(); await W(); }
await p.click('[data-rib="backups"]'); await W(); await p.click('[data-nccm-tab="security"]'); await W(); await p.click("#ncfSecTicket"); await W(200); await shot("3-make-a-ticket");
if (!(await p.evaluate(() => window.__tick))) ok("nothing is sent before Create"); else bad("sent too early");
await p.click("#ncfSecTicketSend"); await W(); const k = await p.evaluate(() => window.__tick);
if (k && /enable password/.test(k.text) && !/cisco123|topsecret/.test(k.text) && await p.locator('[data-ticket="NET-7"]').count() && await p.evaluate(() => window.__audit.some(e => e.via === "ticket"))) ok("the ticket has the findings with secrets hidden, its number is shown, and it is in the audit log"); else bad("ticket " + JSON.stringify(k));
// NetBox
await p.click('[data-rib="devices"]'); await W(); await p.click("#ncfNbSend"); await p.fill('[aria-label="NetBox address to send to"]', "https://netbox.example.com"); await p.fill('[aria-label="API token that may write"]', "t"); await p.fill('[aria-label="Custom field for the version"]', "sw_version"); await p.fill('[aria-label="Custom field for the backup"]', "last_backup"); await p.click("#ncfNbCompare"); await W();
const cmp = await p.evaluate(() => window.__cmp), d = cmp.devices.find(x => x.name === "Core-SW-01"); await shot("4-netbox");
if (d.backup === "2026-12-24" && d.version && /no custom field called last_backup/.test(await txt("#ncfNbSendBox")) && /Edge \(not in NetBox\)/.test(await txt("#ncfNbSendBox"))) ok("Compare sends what NetConfig knows and names what is missing in NetBox"); else bad("cmp " + JSON.stringify(d));
await p.click("#ncfNbGo"); await W(); const ps = await p.evaluate(() => window.__push);
if (ps.rows.length === 1 && ps.rows[0].field === "serial" && /1 value written/.test(await txt("#ncfNbMsg"))) ok("only the empty field is ticked by itself; a value that is there needs a tick"); else bad("push " + JSON.stringify(ps));
await b.close(); console.log(errors.length ? `FAIL ${errors.length}` : "PASS"); process.exit(errors.length ? 1 : 0);
