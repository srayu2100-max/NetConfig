// AI change jobs and the terminal agent (the market report's Must 3 and 4, 21 Dec 2026). A device's facts come from
// pasted show version output; the AI is asked with those facts and the saved config (secrets hidden) and its answer
// becomes a draft job; the dry run marks each line against the saved config; approval needs the tick (and the device's
// name when the risk is high); Send runs it on the connected session and the checks after it; every step is audited.
// In a session, Agent mode proposes one command at a time: a read runs on Run, a config change is held until "Allow
// config changes" is ticked, and the output goes back to the AI. Explain selection asks about the selected text.
import { chromium } from "playwright"; import { APP } from "./_serve.mjs"; import fs from "fs";
const DIR = import.meta.dirname;
const errors = [], ok = (m) => console.log("  ✓ " + m), bad = (m) => { errors.push(m); console.log("  ✗ " + m); };
const b = await chromium.launch({ executablePath: process.env.CHROME || undefined });
const mock = fs.readFileSync(`${DIR}/mock.js`, "utf8");
const CFG1 = "hostname SW-CORE-1\nenable secret 9 $9$verysecret\nsnmp-server community PrivComm RO\nvlan 10\n name STAFF\ninterface Vlan10\n ip address 10.0.10.1 255.255.255.0\n";
const CFG2 = CFG1 + "vlan 20\n name GUEST\n";
const EDGE1 = "hostname EDGE-RTR\nusername ops privilege 15 secret 9 $9$edgesecret\ninterface Gi0/0\n description WAN\n ip access-group WAN-IN in\n ip address 203.0.113.2 255.255.255.252\nip route 0.0.0.0 0.0.0.0 203.0.113.1\n";
const EDGE2 = "hostname EDGE-RTR\nusername ops privilege 15 secret 9 $9$edgesecret\ninterface Gi0/0\n description WAN link\n ip address 203.0.113.2 255.255.255.252\n shutdown\n";
const SEED = { "netconfig/d/devices/d1": { name: "SW-CORE-1", ip: "10.99.0.50", vendor: "ios", role: "Core switch", hotel: 0 },
  "netconfig/d/configs/c1": { device: "d1", hotel: 0, at: "2026-12-01T10:00:00.000Z", by: "max", text: CFG1, hash: "h1", lines: 7 },
  "netconfig/d/configs/c2": { device: "d1", hotel: 0, at: "2026-12-20T10:00:00.000Z", by: "max", text: CFG2, hash: "h2", lines: 9 },
  "netconfig/d/devices/d2": { name: "EDGE-RTR", ip: "10.99.0.60", vendor: "ios", role: "Router", hotel: 0 },
  "netconfig/d/configs/e1": { device: "d2", hotel: 0, at: "2026-12-10T10:00:00.000Z", by: "max", text: EDGE1, hash: "e1", lines: 8 },
  "netconfig/d/configs/e2": { device: "d2", hotel: 0, at: "2026-12-21T10:00:00.000Z", by: "max", text: EDGE2, hash: "e2", lines: 8 } };
const PLAN = "## Summary\nAdds VLAN 30 for the cameras.\n## Commands\n```\nconfigure terminal\nvlan 30\n name CCTV\nvlan 10\nend\nwrite memory\n```\n## Verify\n```\nshow vlan brief\n```\n## Rollback\n```\nconfigure terminal\nno vlan 30\nend\n```\n## Risk\nlow: a new VLAN.\n## Notes\nNone";
const EXPLAIN = "## What changed\n- The WAN access list is no longer applied on Gi0/0.\n## Effect\nInbound traffic from the internet is no longer filtered.\n## Risk\nhigh: the ACL and the default route are gone and Gi0/0 is shut down.\n## Check after\nshow ip interface Gi0/0";
// The AI stand-in: a change job answer, the agent's steps in turn, or a plain answer.
const sample = `window.__asks=[];window.__agent=0;window.__SAMPLE=async (input, o) => { window.__asks.push(input);
  let t = "It means the port is up.";
  if (/## What changed\\s/.test(input)) t = ${JSON.stringify(EXPLAIN)};
  else if (/exactly these sections/.test(input)) t = ${JSON.stringify(PLAN)};
  else if (/Answer with exactly one of these/.test(input)) { window.__agent++; t = window.__agent === 1 ? "NEXT: show vlan brief\\nWHY: Lists the VLANs." : window.__agent === 2 ? "NEXT: vlan 60\\nWHY: Creates VLAN 60." : "DONE: VLAN 60 is there now."; }
  if (o && o.onText) o.onText({ text: t }); return { text: t }; };`;
const stub = `window.__a=[];window.__h={};window.__w=[];window.netconfigDesktop={app:"netconfig",
  term:{open:async(o,onData,onEnd)=>{window.__h={onData,onEnd};return{ok:true,id:"t1"};},resize:async()=>{},close:async()=>{},forgetHost:async()=>{},
    write:async(id,t)=>{ window.__w.push(t); const m = String(t).match(/^(.*)\\r$/); if (!m) return; const c = m[1].trim();
      const out = /^show vlan/.test(c) ? "VLAN Name Status\\n10 STAFF active\\n20 GUEST active\\n30 CCTV active" : /^vlan /.test(c) ? "" : "";
      setTimeout(() => window.__h.onData && window.__h.onData("\\r\\n" + c + "\\r\\n" + (out ? out.replace(/\\n/g, "\\r\\n") + "\\r\\n" : "") + "SW-CORE-1#"), 30); }},
  audit:{add:async(o)=>{window.__a.push(o);return{ok:true};},list:async()=>[],verify:async()=>({ok:true,count:0}),export:async()=>({ok:true}),openFolder:async()=>{}},
  net:{interfaces:async()=>[],tftp:{status:async()=>({ok:true,running:false,files:[]}),files:async()=>[],onEvent:()=>()=>{}},
    services:{status:async()=>({}),onEvent:()=>()=>{}},syslog:{status:async()=>({}),onEvent:()=>()=>{}}}};`;
const p = await (await b.newContext({ permissions: ["clipboard-read", "clipboard-write"], viewport: { width: 1600, height: 1000 } })).newPage();
await p.route(/cdnjs|jsdelivr|fonts\.(googleapis|gstatic)/, r => r.abort());
await p.addInitScript(`window.__SEED=${JSON.stringify(SEED)};window.__EDIT=true;window.__UID="uid-admin";${stub}${sample}` + mock);
p.on("pageerror", e => bad("pageerror: " + e.message));
const W = (ms = 400) => p.waitForTimeout(ms);
await p.goto(APP); await W(2500);

// A connected Telnet session to the device's address.
await p.click('[data-rib="session"]'); await W(); await p.click('#ncfEdit [data-proto="telnet"]'); await W(200);
await p.fill('#ncfEdit [aria-label="Session Name / Label *"]', "Core"); await p.fill('#ncfEdit [aria-label="Remote Host / IP Address *"]', "10.99.0.50");
await p.click("#ncfSave"); await W(800); { const c = p.locator('[data-term="Core"] [data-connect]'); if (await c.count()) await c.first().click(); } await W(600);
await p.evaluate(() => window.__h.onData("SW-CORE-1#")); await W(200);

console.log("\nDevice facts");
await p.click('[data-rib="tools"]'); await W(300); await p.click('#ncfToolbox [data-tool="jobs"]'); await W(600);
if (await p.locator("#ncfJobs [data-nofacts]").count()) ok("no facts yet: it says how to get them"); else bad("facts shown before any were read");
await p.click("#ncfFacts >> text=Paste output"); await p.fill("#ncfFactsPaste", "Cisco IOS XE Software, Version 17.09.04a\nSW-CORE-1 uptime is 3 weeks\nModel Number : C9300-48P\nSystem Serial Number : FCW2233L0AB\n");
await p.click("#ncfFactsKeep"); await W(500);
{ const t = await p.locator("#ncfFacts [data-facts]").innerText().catch(() => "");
  if (/Cisco IOS XE 17\.09\.04a/.test(t) && /C9300-48P/.test(t) && /FCW2233L0AB/.test(t)) ok("pasted show version becomes facts: software, model, serial"); else bad("facts: " + t); }
{ const d = await p.evaluate(() => window.__store.get("netconfig/d/devices/d1"));
  if (d.model === "C9300-48P" && d.firmware === "17.09.04a" && d.serial === "FCW2233L0AB") ok("the device record gets the model, serial and software"); else bad("device: " + JSON.stringify(d)); }

console.log("\nA job drafted by the AI");
await p.fill("#ncfJobAsk", "Add VLAN 30 for the cameras"); await p.click("#ncfJobDraft"); await W(800);
{ const q = (await p.evaluate(() => window.__asks)).find(x => /exactly these sections/.test(x)) || "";
  if (/C9300-48P/.test(q) && /Cisco IOS XE 17\.09\.04a/.test(q) && /vlan 20/.test(q) && /\+ vlan 20/.test(q) && !/verysecret|PrivComm/.test(q) && /<hidden>/.test(q)) ok("the AI gets the facts, the saved config, what changed since the one before, and no secrets"); else bad("prompt: " + q.slice(0, 1500)); }
if (/Add VLAN 30/.test(await p.locator("#ncfJob [data-jobtitle]").innerText()) && /Draft/.test(await p.locator("#ncfJob").innerText())) ok("the answer is a draft job"); else bad("no draft job");
if (!(await p.locator("#ncfJobApprove").count()) && !(await p.locator("#ncfJobRun").count())) ok("a draft can't be approved or sent before its dry run"); else bad("approve before dry run");
await p.click("#ncfJobDry"); await W(500);
{ const eff = await p.locator("#ncfJobDryOut [data-effect]").evaluateAll(r => r.map(x => x.getAttribute("data-effect")));
  if (eff.join() === "context,new,new,present,context,new") ok("dry run: mode, new, new, already there (vlan 10), mode, new"); else bad("effects: " + eff.join()); }
const shot = async (n) => { if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/${n}.png` }); };
await shot("1-change-job-dry-run");
const go = p.locator("#ncfJobApproveGo");
if (await go.isDisabled()) ok("Approve waits for the tick"); else bad("approve without the tick");
await p.check("#ncfJobAck"); await go.click(); await W(400);
if (await p.locator("#ncfJobRun").count() && /Approved by/.test(await p.locator("#ncfJobSend").innerText())) ok("approved: Send to device, on the connected session"); else bad("not approved");
await p.evaluate(() => { window.__w = []; });
await p.click("#ncfJobRun"); for (let i = 0; i < 60 && /Sending…/.test(await p.locator("#ncfJob").innerText()); i++) await W(500);
{ const w = (await p.evaluate(() => window.__w)).join("");
  if (/configure terminal\r/.test(w) && /vlan 30\r/.test(w) && /write memory\r/.test(w) && /show vlan brief\r/.test(w)) ok("every command, then the check, went to the device"); else bad("sent: " + JSON.stringify(w)); }
if (/Done/.test(await p.locator("#ncfJob").innerText()) && /30 CCTV active/.test(await p.locator("#ncfJob [data-jobout]").textContent())) ok("done, with the device's answer kept"); else bad("not done: " + (await p.locator("#ncfJob").innerText()).slice(0, 1500));
{ const a = (await p.evaluate(() => window.__a)).filter(x => x.kind === "change" && x.via === "AI job").map(x => x.text);
  if (a.some(t => /^drafted/.test(t)) && a.some(t => /^dry run/.test(t)) && a.some(t => /^approved/.test(t)) && a.some(t => /^sending/.test(t)) && a.some(t => /sent; checks run/.test(t))) ok("drafted, dry run, approved, sent: each in the audit log"); else bad("audit: " + JSON.stringify(a)); }
await p.click("#ncfJobRollback"); await W(400);
if (/Roll back: Add VLAN 30/.test(await p.locator("#ncfJob [data-jobtitle]").innerText()) && /Draft/.test(await p.locator("#ncfJob").innerText())) ok("the rollback is a new draft job, approved the same way"); else bad("rollback");

console.log("\nHigh risk needs the device's name");
await p.click("#ncfJobOwn"); await W(300);
await p.locator('#ncfJob [data-edit="commands"]').fill("reload"); await p.click("#ncfJobDry"); await W(400);
if (await p.locator("#ncfJob [data-risky]").count() && /risk high/.test(await p.locator("#ncfJob").innerText())) ok("a reload is marked risky, the job high risk"); else bad("risky not marked");
if (!(await p.locator("#ncfJobAck").count())) bad("no approve box: " + (await p.locator("#ncfJob").innerText()).slice(0, 1500));
await p.check("#ncfJobAck"); await W(100);
if (await p.locator("#ncfJobApproveGo").isDisabled()) ok("ticking isn't enough for high risk"); else bad("high risk approved with a tick");
await p.fill("#ncfJobType", "SW-CORE-1"); await W(100);
if (!(await p.locator("#ncfJobApproveGo").isDisabled())) ok("typing the device's name allows it"); else bad("name typed, still disabled");

console.log("\nAn outside agent's proposal (MCP)");
// The page keeps a proposal as a draft job, the same way as one it made.
await p.evaluate(() => { window.__store.set("netconfig/d/aijobs/mcp1", { id: "mcp1", device: "d1", deviceName: "SW-CORE-1", title: "From MCP", request: "", summary: "", commands: ["vlan 70"], verify: [], rollback: [], risk: "low", status: "draft", source: "mcp", history: [], createdAt: new Date().toISOString() }); }); await W(400);
if (/from an outside AI \(MCP\)/.test(await p.locator('#ncfJobList [data-job="From MCP"]').innerText())) ok("a job from an outside AI is listed as such, as a draft"); else bad("mcp job");

console.log("\nTwo people approve");
await p.check("#ncfJobsTwo"); await W(200);
await p.click('#ncfJobList [data-job="From MCP"]'); await W(300); await p.click("#ncfJobDry"); await W(400);
await p.check("#ncfJobAck"); await W(100);
if (/first of two/.test(await p.locator("#ncfJobApproveGo").innerText())) ok("with Two people approve on, the button says first of two"); else bad("button: " + await p.locator("#ncfJobApproveGo").innerText());
await p.click("#ncfJobApproveGo"); await W(400);
if (await p.locator("#ncfJobSecondBox").count() && !(await p.locator("#ncfJobRun").count()) && /Dry run done/.test(await p.locator("#ncfJob").innerText())) ok("after the first approval the job still waits"); else bad("first approval: " + (await p.locator("#ncfJob").innerText()).slice(0, 800));
await p.check("#ncfJobAck"); await p.fill("#ncfJobSecond", "me"); await W(100);
if (await p.locator("#ncfJobApprove [data-samename]").count() && await p.locator("#ncfJobApproveGo").isDisabled()) ok("the same name can't be the second approver"); else bad("same name allowed");
await p.fill("#ncfJobSecond", "Somchai"); await W(100); await p.click("#ncfJobApproveGo"); await W(400);
if (/Approved by Me and Somchai/.test(await p.locator("#ncfJobSend").innerText().catch(() => ""))) ok("a second name approves it: Approved by Me and Somchai"); else bad("second approval: " + (await p.locator("#ncfJob").innerText()).slice(0, 800));
{ const a = (await p.evaluate(() => window.__a)).filter(x => x.kind === "change").map(x => x.text);
  if (a.some(t => /first approval by Me/.test(t)) && a.some(t => /approved by Me and Somchai/.test(t))) ok("both approvals are in the audit log"); else bad("audit: " + JSON.stringify(a.slice(-4))); }
await p.uncheck("#ncfJobsTwo"); await W(200);

console.log("\nExplain a config change (Config backups)");
await p.click('[data-rib="backups"]'); await W(400); await p.click('[data-nccm-tab="history"]'); await W(300); await p.selectOption('#ncfBackups [aria-label="Device"]', "d2"); await W(500);
{ const risk = await p.locator("#ncfDiffRisk").getAttribute("data-risk").catch(() => ""), fl = await p.locator("#ncfDiffFlags [data-flag]").allInnerTexts();
  if (risk === "high" && fl.some(t => /ip access-group WAN-IN/.test(t)) && fl.some(t => /ip route 0\.0\.0\.0/.test(t)) && fl.some(t => /\+ shutdown/.test(t))) ok("without the AI: high risk, with the removed ACL and route and the shutdown flagged"); else bad(`risk ${risk}: ${fl.join(" | ")}`); }
await p.click("#ncfDiffExplain"); await W(800);
{ const q = (await p.evaluate(() => window.__asks)).pop() || "";
  if (/EDGE-RTR/.test(q) && /-\s+ip access-group WAN-IN in/.test(q) && /\+\s+shutdown/.test(q) && !/edgesecret/.test(q)) ok("the AI gets the device, the + and - lines and the flagged ones, and no secrets"); else bad("diff prompt: " + q.slice(0, 900)); }
if (/no longer filtered/.test(await p.locator("#ncfDiffAnswer").innerText()) && (await p.locator("#ncfDiffRisk [data-airisk]").getAttribute("data-airisk")) === "high") ok("the AI's explanation is shown, with its own risk: high"); else bad("no explanation");
await shot("3-explain-config-change");
await p.selectOption('#ncfBackups [aria-label="Device"]', "d1"); await W(400);
if ((await p.locator("#ncfDiffRisk").getAttribute("data-risk")) === "medium" && !(await p.locator("#ncfDiffAnswer").count())) ok("another device: its own risk read (a new VLAN is medium), the old answer gone"); else bad("d1 risk");

console.log("\nTerminal agent mode");
await p.click('[data-tab="s:' + (await p.evaluate(() => [...window.__store.keys()].find(k => k.startsWith("netconfig/d/sessions/")).split("/").pop())) + '"]').catch(async () => { await p.locator('text="Core"').first().click(); });
await W(400);
await p.locator('[data-term="Core"] [data-askai]').click(); await W(300);
await p.click('[data-aimode="agent"]'); await W(200); await p.evaluate(() => { window.__w = []; });
await p.fill("[data-agentgoalin]", "Make VLAN 60"); await p.press("[data-agentgoalin]", "Enter"); await W(600);
if ((await p.locator("[data-agentcmd]").inputValue()) === "show vlan brief" && /reads/.test(await p.locator('[data-agentstep="proposed"]').innerText())) ok("the agent proposes one command, marked as only reading"); else bad("first step");
{ const q = (await p.evaluate(() => window.__asks)).filter(x => /Answer with exactly one of these/.test(x)).pop() || "";
  if (/C9300-48P/.test(q) && /Make VLAN 60/.test(q)) ok("the agent knows the device's facts and the goal"); else bad("agent prompt: " + q.slice(0, 600)); }
if (!(await p.evaluate(() => window.__w.some(x => /show vlan brief/.test(x))))) ok("nothing runs before Run"); else bad("ran by itself");
await p.evaluate(() => { window.__w = []; });
await p.click("[data-agentrun]"); await W(2500);
if ((await p.evaluate(() => window.__w.join(""))).includes("show vlan brief\r")) ok("Run sends it on the session"); else bad("not sent");
if ((await p.locator("[data-agentcmd]").inputValue()) === "vlan 60" && await p.locator("[data-agentguard]").count() && await p.locator("[data-agentrun]").isDisabled()) ok("the next is a config change: held until Allow config changes"); else bad("guard");
{ const q = (await p.evaluate(() => window.__asks)).filter(x => /Answer with exactly one of these/.test(x)).pop() || "";
  if (/30 CCTV active/.test(q)) ok("the output went back to the AI"); else bad("output not fed back"); }
await shot("2-terminal-agent-guard");
await p.check("[data-agentallow]"); await W(100); await p.click("[data-agentrun]"); await W(2500);
if ((await p.evaluate(() => window.__w.join(""))).includes("vlan 60\r") && /VLAN 60 is there now/.test(await p.locator("[data-agentdone]").innerText())) ok("allowed, run, and the agent says it's done"); else bad("agent end");
if ((await p.evaluate(() => window.__a)).some(x => x.kind === "command" && x.via === "AI agent" && x.text === "vlan 60")) ok("the agent's commands are in the audit log as AI agent"); else bad("agent audit: " + JSON.stringify((await p.evaluate(() => window.__a)).filter(x => x.kind === "command")));

console.log("\nExplain selection");
await p.click('[data-aimode="ask"]'); await W(200);
await p.locator('[data-term="Core"] .xterm').click(); await p.evaluate(() => { const t = document.querySelector('[data-term="Core"] .xterm'); return !!t; });
await p.locator('[data-term="Core"] .xterm-screen').dblclick(); await W(200);
await p.click('[data-aichip="Explain selection"]'); await W(600);
{ const q = (await p.evaluate(() => window.__asks)).pop() || "";
  if (/Explain this, from the terminal/.test(q) || /Select some text/.test(await p.locator("body").innerText())) ok("Explain selection asks about the selected text (or says to select some)"); else bad("explain selection: " + q.slice(0, 200)); }

await b.close();
console.log(errors.length ? `FAIL: ${errors.length}` : "PASS: Change with AI and the terminal agent");
process.exit(errors.length ? 1 : 0);
