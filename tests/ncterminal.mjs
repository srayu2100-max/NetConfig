// A terminal on this computer with Ask AI (owner, 20 Dec 2026: "can add terminal in ?", "terminal with AI", "add opend
// terminal card on home also"). The desktop app is stood in for by window.netconfigDesktop, but the shell is real: the
// test runs electron/localterm.js here and passes its text to the page. The AI is stood in for by window.__SAMPLE.
import { chromium } from "playwright"; import { APP } from "./_serve.mjs"; import fs from "fs"; import { createRequire } from "module"; import { SEED } from "./seed.mjs";
const require = createRequire(import.meta.url), LT = require("../electron/localterm.js");
const DIR = import.meta.dirname, SHOTS = process.env.SHOTS || "";
const errors = [], ok = (m) => console.log("  ✓ " + m), bad = (m) => { errors.push(m); console.log("  ✗ " + m); };
if (process.platform === "win32") { console.log("PASS (skipped on Windows: the test shell is bash)"); process.exit(0); }
const b = await chromium.launch({ executablePath: process.env.CHROME || undefined });
const mock = fs.readFileSync(`${DIR}/mock.js`, "utf8"), W = (ms = 400) => p.waitForTimeout(ms);
const p = await (await b.newContext({ permissions: ["clipboard-read", "clipboard-write"], viewport: { width: 1500, height: 950 }, deviceScaleFactor: SHOTS ? 2 : 1 })).newPage();
const procs = new Map(); let n = 0;
await p.exposeFunction("__ltOpen", (o) => { const id = `l${++n}`, shells = LT.shells().filter((s) => s.id === "bash" || s.id === "sh");
  const r = LT.open({ ...o, shell: o.shell || "bash" }, (d) => p.evaluate(([id, d]) => window.__ltData(id, d), [id, d]).catch(() => {}), (info) => p.evaluate(([id, i]) => window.__ltEnd(id, i), [id, info]).catch(() => {}), shells);
  if (!r.ok) return r; procs.set(id, r.session); return { ok: true, id, mode: r.mode, shell: r.shell }; });
await p.exposeFunction("__ltWrite", (id, d) => { const s = procs.get(id); if (s) s.write(d); });
await p.exposeFunction("__ltResize", (id, c, r) => { const s = procs.get(id); if (s) s.resize(c, r); });
await p.exposeFunction("__ltClose", (id) => { const s = procs.get(id); if (s) { procs.delete(id); s.close(); } });
const stub = `window.__lt={};window.__ltData=(id,d)=>{const h=window.__lt[id];if(h)h.onData(d);};window.__ltEnd=(id,i)=>{const h=window.__lt[id];if(h){delete window.__lt[id];h.onEnd({...i,id});}};
window.__opens=[];window.netconfigDesktop={app:"secure-office",term:{open:async(o,onData,onEnd)=>{window.__opens.push(o);const r=await window.__ltOpen(o);if(r.ok)window.__lt[r.id]={onData,onEnd};return r;},
  write:async(id,d)=>window.__ltWrite(id,d),resize:async(id,c,r)=>window.__ltResize(id,c,r),close:async(id)=>window.__ltClose(id),forgetHost:async()=>{},
  shells:async()=>({shells:[{id:"bash",name:"bash",path:"/bin/bash"},{id:"sh",name:"sh",path:"/bin/sh"}],home:"/tmp",platform:"linux"}),pickDir:async()=>"/tmp"}};
window.__SAMPLE=async(input,o)=>{(window.__asks=window.__asks||[]).push(input);const t=/COMMAND:/.test(input)?"COMMAND: echo found-port-8080\\nWHAT: Shows which program uses port 8080."
  :"**The folder doesn't exist.** Check the name, then list what is there:\\n\\n\`\`\`\\necho from-ai\\n\`\`\`\\n\\nIt lists the folder.";if(o&&o.onText)o.onText({text:t.slice(0,20)});return {text:t};};`;
await p.route(/cdnjs|jsdelivr|fonts\.(googleapis|gstatic)/, r => r.abort());
await p.addInitScript(`window.__SEED=${JSON.stringify(SEED)};window.__EDIT=true;window.__UID="uid-admin";${stub}` + mock);
p.on("pageerror", e => bad("pageerror: " + e.message));
const screen = (sel) => p.evaluate((sel) => { const e = document.querySelector(`${sel} .xterm-rows`); return e ? [...e.children].map((r) => r.textContent).join("\n") : ""; }, sel);
const last = (sc) => sc.split("\n").filter((x) => x.trim()).at(-1) || "";
const until = async (f, ms = 4000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await f()) return true; await W(100); } return false; };
await p.goto(APP); await W(2500);

console.log("Open a terminal from Home");
if (await p.locator('[data-home="terminal"]').count()) ok("Home has an Open a terminal card"); else bad("no Home card");
if (await p.locator('[data-rib="terminal"]').count()) ok("the top bar has a Terminal button"); else bad("no top bar button");
await p.click('[data-home="terminal"]'); await W(800);
const T = '[data-localterm="Terminal"]';
if (await until(async () => (await p.locator(`${T} [data-ltstate]`).textContent()) === "Running")) ok("the terminal tab starts this computer's shell (Running)"); else bad("not running: " + await p.locator(`${T} [data-ltstate]`).textContent());
await p.click(`${T} .xterm`); await p.keyboard.type("echo hello-$((40+2))\r");
if (await until(async () => /hello-42/.test(await screen(T)))) ok("a command runs in the real shell and its output shows"); else bad("no output: " + await screen(T));
await p.keyboard.type("tput cols\r"); await W(600);
const cols = await p.evaluate((T) => { const r = [...document.querySelector(`${T} .xterm-rows`).children].map(x => x.textContent.trim()); const i = r.findIndex(x => /tput cols$/.test(x)); return +r[i + 1]; }, T);
if (cols > 40) ok(`the shell knows the terminal's width (${cols} columns)`); else bad("cols " + cols);

console.log("A command that fails, and Ask AI why");
await p.keyboard.type("ls /no-such-folder-here\r");
if (await until(async () => await p.locator(`${T} [data-failbar]`).count() > 0)) ok("a failed command shows \"That didn't work. Ask AI why\""); else bad("no fail bar");
if (SHOTS) await p.screenshot({ path: `${SHOTS}/1-failed-command.png` });
await p.click(`${T} [data-askwhy]`); await W(800);
const ask1 = await p.evaluate(() => (window.__asks || []).at(-1) || "");
if (await p.locator(`${T} [data-aipanel]`).count() && /ls \/no-such-folder-here/.test(ask1) && /No such file/i.test(ask1) && /Shell: bash/.test(ask1)) ok("Ask AI opens beside the terminal and sends the failed command, the terminal's text and the shell");
else bad("ask: " + ask1.slice(0, 400));
if (await p.locator(`${T} [data-aicmd]`).count()) ok("the answer shows the command in its own card"); else bad("no command card");
await p.click(`${T} [data-put]`); await W(600);
let sc = await screen(T);
if (/[#$] echo from-ai\s*$/.test(last(sc)) && !/^from-ai\s*$/m.test(sc)) ok("Put in terminal types the command and doesn't run it"); else bad("put: " + sc.slice(-300));
if (SHOTS) await p.screenshot({ path: `${SHOTS}/2-ask-ai-panel.png` });
await p.keyboard.press("Enter");
if (await until(async () => /^from-ai\s*$/m.test(await screen(T)))) ok("Enter runs it"); else bad("enter: " + (await screen(T)).slice(-300));
if (await p.locator(`${T} [data-failbar]`).count() === 0) ok("the Ask AI why line goes away on the next command"); else bad("fail bar stayed");

console.log("# a question, then Tab");
await p.click(`${T} .xterm`); await p.keyboard.type("# which program uses port 8080"); await p.keyboard.press("Tab");
if (await until(async () => /Shows which program uses port 8080/.test((await p.locator(`${T} [data-hashbar]`).textContent().catch(() => "")) || ""))) ok("the AI says what the command does");
else bad("no hash bar");
await W(500); sc = await screen(T);
if (/[#$] echo found-port-8080\s*$/.test(last(sc)) && !/which program/.test(last(sc))) ok("the question is replaced by the command on the prompt line"); else bad("hash line: " + sc.slice(-300));
const ask2 = await p.evaluate(() => (window.__asks || []).at(-1) || "");
if (/which program uses port 8080/.test(ask2) && /COMMAND:/.test(ask2)) ok("the question goes to the AI as a request for one command"); else bad("ask2 " + ask2.slice(0, 200));
if (SHOTS) await p.screenshot({ path: `${SHOTS}/3-hash-question.png` });
await p.keyboard.press("Escape"); await W(500); sc = await screen(T);
if (/[#$]\s*$/.test(last(sc)) && await p.locator(`${T} [data-hashbar]`).count() === 0) ok("Esc takes the command away"); else bad("esc: " + JSON.stringify(last(sc)));
await p.keyboard.type("echo still-here\r");
if (await until(async () => /^still-here\s*$/m.test(await screen(T)))) ok("the prompt works normally after Esc"); else bad("after esc: " + (await screen(T)).slice(-200));

console.log("Type a question in the panel");
await p.fill(`${T} [data-aiask]`, "what is using port 443?"); await p.keyboard.press("Enter"); await W(600);
if (await p.evaluate(() => /what is using port 443\?/.test((window.__asks || []).at(-1) || ""))) ok("a question typed in the panel is asked with the terminal's text"); else bad("panel ask");

console.log("Top bar, saved terminal session, Close");
await p.click('[data-rib="terminal"]'); await W(800);
if (await until(async () => (await p.locator('[data-localterm="Terminal 2"] [data-ltstate]').textContent().catch(() => "")) === "Running")) ok("the top bar Terminal button opens another terminal"); else bad("no second terminal");
await p.click('[data-localterm="Terminal 2"] [data-ltclose]'); await W(500);
if (await p.locator('[data-localterm="Terminal 2"]').count() === 0 && await p.evaluate(() => Object.keys(window.__lt).length) === 1) ok("Close ends the shell and closes the tab"); else bad("close");
await p.click('[data-rib="session"]'); await W(); await p.click('#ncfEdit [data-proto="local"]'); await W(400);
if (await p.locator('#ncfLocal [aria-label="Shell"] option').count() === 2 && await p.locator('#ncfEdit [aria-label="Remote Host / IP Address *"]').count() === 0) ok("New session › Terminal asks for the shell and folder, not a host"); else bad("session form");
await p.selectOption('#ncfLocal [aria-label="Shell"]', "sh"); await p.fill('#ncfEdit [aria-label="Session Name / Label *"]', "Scripts"); await p.fill('#ncfLocal [aria-label="Start in folder"]', "/tmp");
if (SHOTS) await p.screenshot({ path: `${SHOTS}/4-new-terminal-session.png` });
await p.click("#ncfSave"); await W(1000);
const S2 = '[data-localterm="Scripts"]';
await p.click(`${S2} .xterm`); await p.keyboard.type("pwd; echo $0\r");
const o2 = await p.evaluate(() => window.__opens.at(-1));
if (await until(async () => /^\/tmp\s*$/m.test(await screen(S2))) && o2.shell === "sh" && o2.cwd === "/tmp") ok("a saved terminal session starts its shell in its folder"); else bad("saved: " + JSON.stringify(o2) + " " + (await screen(S2)).slice(-200));
await p.keyboard.type("exit\r");
if (await until(async () => (await p.locator(`${S2} [data-ltstate]`).textContent()) === "Ended" && await p.locator(`${S2} [data-ltrestart]`).count() > 0)) ok("exit ends the shell, and Restart is offered"); else bad("exit");
await p.click(`${S2} [data-ltrestart]`);
if (await until(async () => (await p.locator(`${S2} [data-ltstate]`).textContent()) === "Running")) ok("Restart opens the shell again"); else bad("restart");
await p.click('#netConfig [aria-label="Close Terminal"]').catch(() => {});
for (const s of procs.values()) s.close();
await b.close();
console.log(errors.length ? `\nFAIL — ${errors.length} problem(s)` : "\nPASS"); process.exit(errors.length ? 1 : 0);
