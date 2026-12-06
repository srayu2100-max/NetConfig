// SSH sign-in with a key file or the SSH agent, logon actions, and reconnecting by itself when the link drops
// (owner, 6 Dec 2026: "Please start" on the plan's Phase 1). The desktop app is stood in for by window.netconfigDesktop,
// which records what NetConfig asks it to do and lets the test send text or end the connection.
import { chromium } from "playwright"; import { APP } from "./_serve.mjs"; import fs from "fs"; import { SEED } from "./seed.mjs";
// Save & Launch and quick connect now connect by themselves (6 Dec 2026); a console cable still has its Connect button.
const connectIfNeeded = async (p, sel) => { const l = p.locator(sel); if (await l.count()) await l.first().click(); };
const DIR = import.meta.dirname;
const errors = [], ok = (m) => console.log("  ✓ " + m), bad = (m) => { errors.push(m); console.log("  ✗ " + m); };
const b = await chromium.launch({ executablePath: process.env.CHROME || undefined });
const mock = fs.readFileSync(`${DIR}/mock.js`, "utf8"), W = (ms = 400) => p.waitForTimeout(ms);
// open(): a key with a passphrase answers need_passphrase until one is given; "nope" is a wrong one.
const stub = `window.__opens=[];window.__sent=[];window.__h={};let __n=0;window.netconfigDesktop={app:"netconfig",
  term:{open:async(o,onData,onEnd)=>{window.__opens.push(o);
      if(o.auth==="key"&&/enc/.test(o.keyPath)&&!o.passphrase)return{ok:false,code:"need_passphrase",message:"This key file has a passphrase."};
      if(o.auth==="key"&&o.passphrase==="nope")return{ok:false,code:"bad_passphrase",message:"The passphrase for the key file is not right."};
      const id="t"+(++__n);window.__h={id,onData,onEnd};return{ok:true,id};},
    write:async(id,t)=>{window.__sent.push(t);},resize:async()=>{},close:async()=>{},forgetHost:async()=>{},
    pickKey:async()=>({ok:true,path:"/home/me/.ssh/id_enc",locked:true}),agent:async()=>({ok:true,path:"/tmp/agent"})},
  net:{interfaces:async()=>[],tftp:{status:async()=>({ok:true,running:false,files:[]}),files:async()=>[],onEvent:()=>()=>{}},
    services:{status:async()=>({}),onEvent:()=>()=>{}},syslog:{status:async()=>({}),onEvent:()=>()=>{}}}};`;
const p = await (await b.newContext({ permissions: ["clipboard-read", "clipboard-write"], viewport: { width: 1500, height: 950 } })).newPage();
await p.route(/cdnjs|jsdelivr|fonts\.(googleapis|gstatic)/, r => r.abort());
await p.addInitScript(`window.__SEED=${JSON.stringify(SEED)};window.__EDIT=true;window.__UID="uid-admin";${stub}` + mock);
p.on("pageerror", e => bad("pageerror: " + e.message));
await p.goto(APP); await W(2500);
const newSsh = async (name, host) => { await p.click('[data-rib="session"]'); await W(); await p.click('#ncfEdit [data-proto="ssh"]'); await W(200);
  await p.fill('#ncfEdit [aria-label="Session Name / Label *"]', name); await p.fill('#ncfEdit [aria-label="Remote Host / IP Address *"]', host); await p.fill('#ncfEdit [aria-label="Username"]', "admin"); };
const last = () => p.evaluate(() => window.__opens.at(-1));

console.log("Key file");
await newSsh("Core with key", "10.99.0.21");
await p.selectOption('#ncfEdit [aria-label="Sign in with"]', "key"); await W(200);
await p.click("#ncfPickKey"); await W(200);
if (await p.inputValue('#ncfEdit [aria-label="Private key file"]') === "/home/me/.ssh/id_enc") ok("Choose… fills in the key file the computer's dialog picked"); else bad("key path not filled");
if (/Key passphrase/.test(await p.locator("#ncfEdit").innerText())) ok("with a key file, the vault entry is the key's passphrase"); else bad("no passphrase label");
await p.click("#ncfSave"); await W(800);
await connectIfNeeded(p, '[data-term="Core with key"] [data-connect]'); await W(500);
await p.keyboard.type("nope\r"); await W(500);
await p.keyboard.type("right\r"); await W(600);
const opens = await p.evaluate(() => window.__opens.filter(o => o.host === "10.99.0.21"));
const term = await p.locator('[data-term="Core with key"]').innerText();
if (opens.length === 3 && opens[0].auth === "key" && opens[0].keyPath === "/home/me/.ssh/id_enc" && !opens[0].password && opens[2].passphrase === "right") ok("Connect uses the key file, asks for its passphrase, and asks again after a wrong one");
else bad("key opens: " + JSON.stringify(opens));
if (/passphrase is not right/i.test(term) && !/right\b.*right/.test(term.replace(/not right/g, ""))) ok("a wrong passphrase is said in the terminal; the passphrase itself is not shown"); else bad("terminal: " + term.slice(-300));

console.log("SSH agent");
await newSsh("Core with agent", "10.99.0.22");
await p.selectOption('#ncfEdit [aria-label="Sign in with"]', "agent"); await W(200);
await p.click("#ncfSave"); await W(800);
await connectIfNeeded(p, '[data-term="Core with agent"] [data-connect]'); await W(600);
let o = await last();
if (o && o.host === "10.99.0.22" && o.auth === "agent" && o.password == null) ok("an agent session connects without asking for a password"); else bad("agent open: " + JSON.stringify(o));

console.log("X11");
await newSsh("Lab server", "10.99.0.24");
await p.check('#ncfEdit [aria-label="X11 forwarding"]'); await p.fill('#ncfEdit [aria-label="X display"]', "localhost:10.0");
await p.click("#ncfSave"); await W(800);
await connectIfNeeded(p, '[data-term="Lab server"] [data-connect]'); await W(400); await p.keyboard.type("pw\r"); await W(600);
o = await last();
if (o && o.host === "10.99.0.24" && o.x11 === true && o.display === "localhost:10.0") ok("X11 forwarding and the display chosen go with the connection"); else bad("x11 open: " + JSON.stringify(o));

console.log("Logon actions and reconnect");
await newSsh("Old router", "10.99.0.23");
await p.fill('#ncfEdit [aria-label="Logon actions"]', "> => enable\nPassword: => secret123\n# => terminal length 0");
await p.check('#ncfEdit [aria-label="Reconnect by itself"]');
await p.click("#ncfSave"); await W(800);
await connectIfNeeded(p, '[data-term="Old router"] [data-connect]'); await W(400); await p.keyboard.type("pw\r"); await W(600);
const say = (t) => p.evaluate((t) => window.__h.onData(t), t);
await p.evaluate(() => { window.__sent = []; });
await say("\r\nRouter>"); await W(300); await say("\r\nPassword: "); await W(300); await say("\r\nRouter#"); await W(300);
const sent = await p.evaluate(() => window.__sent.join(""));
if (/enable\r/.test(sent) && /secret123\r/.test(sent) && /terminal length 0\r/.test(sent) && sent.indexOf("enable") < sent.indexOf("secret123")) ok("logon actions wait for each prompt, then type the answer"); else bad("logon sent: " + JSON.stringify(sent));
const before = await p.evaluate(() => window.__opens.length);
await p.evaluate(() => window.__h.onEnd({ id: window.__h.id, message: "the connection dropped", lost: true }));
await W(600);
if (/reconnecting in 3 s/.test(await p.locator('[data-term="Old router"]').innerText())) ok("a dropped link says it will reconnect"); else bad("no reconnect note");
await W(3200);
o = await last();
if (await p.evaluate(() => window.__opens.length) === before + 1 && o.host === "10.99.0.23" && o.password === "pw") ok("it connects again by itself with the same sign-in, without asking"); else bad("reconnect: " + JSON.stringify(o));
// Disconnect pressed by the person: no reconnect.
const n2 = await p.evaluate(() => window.__opens.length);
await p.locator('[data-term="Old router"] button', { hasText: "Disconnect" }).first().click(); await W(4000);
if (await p.evaluate(() => window.__opens.length) === n2) ok("pressing Disconnect does not reconnect"); else bad("reconnected after Disconnect");
await b.close();
console.log(errors.length ? `\nFAIL — ${errors.length} problem(s)` : "\nPASS"); process.exit(errors.length ? 1 : 0);
