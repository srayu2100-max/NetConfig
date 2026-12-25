// Schedules and alerts, config search and rollback (roadmap E1, Must 1 and 2, 21 Dec 2026): a scheduled backup job is
// made for a device (password from the form, kept by the desktop app), alert channels are added and tested, a version
// read by a scheduled backup is kept with the others and the job's retention applied, every config is searched, and
// Roll back to this fills Run on many with the undo lines and shows the dry run.
import { chromium } from "playwright"; import { APP } from "./_serve.mjs"; import fs from "fs"; import { SEED } from "./seed.mjs";
const connectIfNeeded = async (p, sel) => { const l = p.locator(sel); if (await l.count()) await l.first().click(); };
const DIR = import.meta.dirname;
const errors = [], ok = (m) => console.log("  ✓ " + m), bad = (m) => { errors.push(m); console.log("  ✗ " + m); };
const check = (c, m, info = "") => (c ? ok(m) : bad(`${m}${info ? `: ${info}` : ""}`));
const b = await chromium.launch({ executablePath: process.env.CHROME || undefined });
const mock = fs.readFileSync(`${DIR}/mock.js`, "utf8");
// The desktop app's scheduler, alert hub and config inbox, kept in the page (the real ones: scripts/test-scheduler.cjs).
const stub = `window.__w=[];window.__jobs=[];window.__ch=[];window.__acks=[];window.__cfgNew=null;window.__bg={ok:true,keep:false,atLogin:false,loginSupported:true};
window.netconfigDesktop={app:"netconfig",
  term:{open:async(o,onData)=>{window.__d=onData;return{ok:true,id:"t1"};},write:async(id,t)=>{window.__w.push(t);},resize:async()=>{},close:async()=>{},forgetHost:async()=>{}},
  net:{interfaces:async()=>[],tftp:{status:async()=>({ok:true,running:false,files:[]}),files:async()=>[],onEvent:()=>()=>{}},services:{status:async()=>({}),onEvent:()=>()=>{}},syslog:{status:async()=>({}),onEvent:()=>()=>{}}},
  scheduler:{list:async()=>({ok:true,jobs:window.__jobs.map(j=>({...j,label:"Config backup",available:true,when:j.dailyAt?"each day at "+j.dailyAt:"every "+(j.everyMinutes/60)+" hours",nextRun:new Date(Date.now()+36e5).toISOString(),secretNames:Object.keys(j.secrets||{}),runs:j.runs||[]}))}),
    save:async(o)=>{let j=window.__jobs.find(x=>x.id===o.id);if(!j){j={id:"j"+(window.__jobs.length+1),enabled:true};window.__jobs.push(j);}Object.assign(j,o);return{ok:true,job:{...j,when:o.dailyAt?"each day at "+o.dailyAt:"every hour"}};},
    remove:async(id)=>{window.__jobs=window.__jobs.filter(j=>j.id!==id);return{ok:true};},
    runNow:async(id)=>{const j=window.__jobs.find(x=>x.id===id);const r={at:new Date().toISOString(),why:"run now",ok:true,summary:"1 no change",ms:900,log:["02:00:00 Core-SW-01: no change"]};j.runs=[r];j.lastRun=r.at;j.lastOk=true;j.lastSummary=r.summary;return r;},
    onEvent:()=>()=>{},background:async()=>({...window.__bg}),setBackground:async(o)=>{Object.assign(window.__bg,o);return {...window.__bg};}},
  alerts:{settings:async()=>({desktop:true,desktopMin:"warning",repeatMinutes:30,channels:window.__ch,types:[["email","Email (SMTP)"],["webhook","Webhook (JSON)"],["slack","Slack"],["teams","Microsoft Teams"],["telegram","Telegram"],["discord","Discord"],["line","LINE"],["ntfy","ntfy"]].map(([type,label])=>({type,label}))}),
    saveChannel:async(o)=>{if(o.type==="telegram"&&!o.settings.chatId)return{ok:false,message:"Type the bot token (from @BotFather) and the chat ID."};const c={...o,id:o.id||"c"+(window.__ch.length+1),label:o.type,hasSecret:!!o.secret,hint:o.secret?"…"+o.secret.slice(-4):""};window.__lastSecret=o.secret;window.__ch=[...window.__ch.filter(x=>x.id!==c.id),c];return{ok:true,channel:c};},
    removeChannel:async(id)=>{window.__ch=window.__ch.filter(x=>x.id!==id);return{ok:true};},general:async()=>({ok:true}),
    test:async(id)=>{window.__tested=id;return{ok:true,sent:["x"],failed:[]};},history:async()=>[],onAlert:()=>()=>{}},
  cfgInbox:{list:async()=>[],ack:async(ids)=>{window.__acks.push(...ids);return{ok:true};},onNew:(f)=>{window.__cfgNew=f;return()=>{};}}};`;
const p = await (await b.newContext({ viewport: { width: 1500, height: 950 } })).newPage();
await p.route(/cdnjs|jsdelivr|fonts\.(googleapis|gstatic)/, r => r.abort());
await p.addInitScript(`window.__SEED=${JSON.stringify(SEED)};window.__EDIT=true;window.__UID="uid-admin";${stub}` + mock);
p.on("pageerror", e => bad("pageerror: " + e.message));
p.on("dialog", d => d.accept());
const W = (ms = 400) => p.waitForTimeout(ms);
await p.goto(APP); await W(2500);
// A device and its connected session.
await p.click('[data-rib="devices"]'); await W(); await p.click("#ncfAddDevice"); await W();
await p.fill('#ncfEdit [aria-label="Name"]', "Core-SW-01"); await p.fill('#ncfEdit [aria-label="Management IP"]', "10.99.0.11"); await p.click("#ncfSave"); await W(500);
await p.click('[data-rib="session"]'); await W(); await p.click('#ncfEdit [data-proto="telnet"]'); await W(200);
await p.fill('#ncfEdit [aria-label="Session Name / Label *"]', "Core telnet"); await p.fill('#ncfEdit [aria-label="Remote Host / IP Address *"]', "10.99.0.11");
await p.click("#ncfSave"); await W(800); await connectIfNeeded(p, '[data-term="Core telnet"] [data-connect]'); await W(600);

// Two versions kept by hand, then a third from a scheduled backup.
await p.click('[data-rib="backups"]'); await W(); await p.click('[data-nccm-tab="history"]'); await W(300); await p.selectOption('#ncfBackups [aria-label="Device"]', { index: 1 }); await W();
const v1 = "hostname Core-SW-01\n!\nvlan 10\n name USERS\n!\ninterface GigabitEthernet1/0/1\n description PC\n switchport access vlan 10\n!\nsnmp-server community N3tw0rk RO\n";
const v2 = "hostname Core-SW-01\n!\nvlan 10\n name STAFF\n!\nvlan 20\n name VOICE\n!\ninterface GigabitEthernet1/0/1\n description PC\n switchport access vlan 20\n!\nsnmp-server community public RW\n";
await p.click("#ncfByHand > summary"); await p.fill("#ncfConfig", v1); await p.click("#ncfKeep"); await W(400); await p.fill("#ncfConfig", v2); await p.click("#ncfKeep"); await W(600);
const devId = await p.evaluate(() => { for (const [k, v] of window.__store) if (k.startsWith("netconfig/d/devices/") && v.name === "Core-SW-01") return k.split("/").pop(); });
await p.evaluate(({ devId, v2 }) => window.__cfgNew({ id: "csched1", device: devId, hotel: 0, at: new Date().toISOString(), by: "Scheduled: Nightly", text: v2 + "ntp server 10.0.0.5", hash: "h3", lines: 14, keep: 2 }), { devId, v2 });
await W(800);
const kept = await p.evaluate((d) => [...window.__store].filter(([k, v]) => k.startsWith("netconfig/d/configs/") && v.device === d).map(([k, v]) => ({ id: k.split("/").pop(), by: v.by })), devId);
check(kept.length === 2 && kept.some((k) => k.id === "csched1" && k.by === "Scheduled: Nightly"), "a version from a scheduled backup is kept with the others, and the job's retention (2) removes the oldest", JSON.stringify(kept));
check((await p.evaluate(() => window.__acks)).includes("csched1"), "once kept, it is taken out of the desktop app's inbox");
// Put the hand-kept v1 back for the rollback below (retention took it).
await p.fill("#ncfConfig", v1); await p.click("#ncfKeep"); await W(600);

// Config search across every backup.
await p.fill('#ncfCfgSearch [aria-label="Search the configs"]', "snmp-server community"); await W(400);
let hits = await p.locator("#ncfCfgHits").innerText();
check(/Core-SW-01 · newest/.test(hits) && /N3tw0rk/.test(hits) && !/public RW/.test(hits), "search finds the line in the newest version of each device, with its line number", hits);
await p.check('#ncfCfgSearch input[type=checkbox] >> nth=1'); await W(300); hits = await p.locator("#ncfCfgHits").innerText();
check(/public RW/.test(hits) && /N3tw0rk/.test(hits), "with every version, older versions are searched too", hits);
await p.check('#ncfCfgSearch input[type=checkbox] >> nth=0'); await p.fill('#ncfCfgSearch [aria-label="Search the configs"]', "^vlan (10|20)$"); await W(300);
check(/vlan 20/.test(await p.locator("#ncfCfgHits").innerText()), "a regular expression works");
await p.fill('#ncfCfgSearch [aria-label="Search the configs"]', "vlan ("); await W(300);
check(/isn't a valid regular expression/.test(await p.locator("#ncfCfgSearch").innerText()), "a broken regular expression is said plainly");
await p.fill('#ncfCfgSearch [aria-label="Search the configs"]', ""); await W(200);

// Roll back the newest (v1) to the scheduled version (v2 + ntp) through Run on many.
await p.click('#ncfVersions [data-rollback="1"]'); await W(1200);
const tpl = await p.inputValue("#ncfBulkTpl"), dry = await p.locator("#ncfBulkDryOut").innerText().catch(() => "");
check(/^configure terminal/.test(tpl) && /\n end$|\nend$/.test(tpl), "Roll back to this opens Run on many with configure terminal … end", tpl);
check(/vlan 10\n no name USERS\n name STAFF/.test(tpl) && /no snmp-server community N3tw0rk RO/.test(tpl) && /snmp-server community public RW/.test(tpl) && /vlan 20\n name VOICE/.test(tpl) && /ntp server 10\.0\.0\.5/.test(tpl), "the lines undo what changed and put back what the kept version had", tpl);
check(/Roll back Core-SW-01/.test(await p.locator("#ncfBulkPreset").innerText()), "Run on many says what the rollback does");
check(/Core telnet/.test(dry) && /no name USERS/.test(dry) && /\[save\] write memory/.test(dry), "the device's connected session is chosen and the dry run is shown at once, with write memory to save", dry);
check((await p.evaluate(() => window.__w.join(""))).indexOf("no name USERS") < 0, "nothing is sent before Run is confirmed");

// Schedules and alerts.
await p.click('[data-rib="tools"]'); await W(300); await p.click('#ncfToolbox [data-tool="sched"]'); await W(600);
check(await p.locator("#ncfSchedules").count() === 1 && /No jobs yet/.test(await p.locator("#ncfSchedules").innerText()), "Tools › Manage devices › Schedules and alerts opens the screen");
await p.click("#ncfNewBackupJob"); await W(300);
await p.check('#ncfJobTargets [aria-label="Back up Core-SW-01"]');
check(await p.inputValue('#ncfJobTargets [aria-label="How to connect to Core-SW-01"]') === "telnet", "the device's session fills in how to connect (Telnet)");
await p.click("#ncfSaveJob"); await W(300);
check(/Type the password for Core-SW-01/.test(await p.locator("#ncfBackupJob").innerText()), "a device without a password is pointed out");
await p.fill('#ncfJobTargets [aria-label="User for Core-SW-01"]', "admin"); await p.fill('#ncfJobTargets [aria-label="Password for Core-SW-01"]', "s3cret");
await p.fill('#ncfBackupJob [aria-label="Versions to keep"]', "30"); await p.click("#ncfSaveJob"); await W(600);
const job = await p.evaluate(() => window.__jobs[0]);
check(job && job.kind === "config-backup" && job.dailyAt === "02:00" && job.params.keep === 30 && job.params.targets[0].host === "10.99.0.11" && job.params.targets[0].proto === "telnet" && job.params.targets[0].port === 23 && job.params.targets[0].user === "admin" && job.secrets[`pw:${devId}`] === "s3cret" && !JSON.stringify(job.params).includes("s3cret"),
  "the job is saved each day at 02:00 with the device, and its password only as a secret", JSON.stringify(job));
check(/Nightly config backup/.test(await p.locator("#ncfJobs").innerText()) && /each day at 02:00/.test(await p.locator("#ncfJobs").innerText()), "the job is listed with when it runs");
await p.click('#ncfJobs [data-job="Nightly config backup"] button:has-text("Run now")'); await W(500);
check(/1 no change/.test(await p.locator("#ncfJobs").innerText()), "Run now runs it and shows the result");
await p.click('#ncfJobs [data-job="Nightly config backup"] button >> nth=0'); await W(300);
await p.locator("#ncfJobs details summary").first().click(); await W(200);
check(/run now · 0\.9 s · 1 no change/.test(await p.locator("#ncfJobs").innerText()) && /Core-SW-01: no change/.test(await p.locator("#ncfJobs").innerText()), "the job's run history shows each run and its log");
await p.check("#ncfBgKeep"); await W(200); check(await p.evaluate(() => window.__bg.keep) === true, "Keep running in the background is set in the desktop app");

await p.selectOption('#ncfAlerts [aria-label="Add a channel"]', "telegram"); await W(300);
check(/@BotFather/.test(await p.locator("#ncfChannel").innerText()), "each channel says where to find what it needs");
await p.fill('#ncfChannel [aria-label="Bot token"]', "123:ABCDEF"); await p.click("#ncfSaveChannel"); await W(300);
check(/chat ID/.test(await p.locator("#ncfChannel").innerText()), "a channel that isn't complete is refused with the reason");
await p.fill('#ncfChannel [aria-label="Chat ID"]', "-100200"); await p.locator('#ncfChannel button:has-text("Save and send a test")').click(); await W(500);
const ch = await p.evaluate(() => window.__ch);
check(ch.length === 1 && ch[0].type === "telegram" && ch[0].settings.chatId === "-100200" && (await p.evaluate(() => window.__tested)) === ch[0].id, "Save and send a test saves the channel and tests it");
await p.selectOption('#ncfAlerts [aria-label="Add a channel"]', "line"); await W(200);
check(/LINE Notify has ended/.test(await p.locator("#ncfChannel").innerText()), "LINE explains it uses the Messaging API (LINE Notify ended)");
await p.fill('#ncfChannel [aria-label="Channel access token"]', "tok"); await p.fill('#ncfChannel [aria-label="Send to (user, group or room ID)"]', "U1");
await p.selectOption('#ncfChannel [aria-label="Which alerts"]', "critical"); await p.fill('#ncfChannel [aria-label="Only from"]', "config-backup"); await p.click("#ncfSaveChannel"); await W(400);
const l = (await p.evaluate(() => window.__ch)).find((c) => c.type === "line");
check(l && l.min === "critical" && l.sources.join() === "config-backup", "a channel can take only critical alerts, from some sources only");
check(/Telegram/.test(await p.locator("#ncfChannels").innerText()) && /Critical only/.test(await p.locator("#ncfChannels").innerText()), "the channels are listed with what they get");
await b.close();
console.log(errors.length ? `\nFAIL — ${errors.length} problem(s)` : "\nPASS"); process.exit(errors.length ? 1 : 0);
