// One-time codes (MFA) at SSH sign-in: asked in the terminal, or filled in from a TOTP key kept in the vault (owner,
// 6 Dec 2026: "I want to all is yes for every function"). The stand-in desktop app asks for a code like a device would.
import { chromium } from "playwright"; import { APP } from "./_serve.mjs"; import fs from "fs"; import { SEED } from "./seed.mjs";
// Save & Launch and quick connect now connect by themselves (6 Dec 2026); a console cable still has its Connect button.
const connectIfNeeded = async (p, sel) => { const l = p.locator(sel); if (await l.count()) await l.first().click(); };
const DIR = import.meta.dirname;
const errors = [], ok = (m) => console.log("  ✓ " + m), bad = (m) => { errors.push(m); console.log("  ✗ " + m); };
const b = await chromium.launch({ executablePath: process.env.CHROME || undefined });
const mock = fs.readFileSync(`${DIR}/mock.js`, "utf8"), W = (ms = 400) => p.waitForTimeout(ms);
const stub = `window.__sent=[];window.__h={};let __n=0;window.netconfigDesktop={app:"netconfig",
  term:{open:async(o,onData,onEnd,onPrompt)=>{const id="t"+(++__n);window.__h={id,onData,onEnd};
      window.__ans=await onPrompt({instructions:"Two-step sign-in",prompts:[{prompt:"Verification code: ",echo:true}]});return{ok:true,id};},
    write:async(id,t)=>{window.__sent.push(t);},resize:async()=>{},close:async()=>{},forgetHost:async()=>{},
    pickKey:async()=>({ok:false}),agent:async()=>({ok:false})},
  net:{interfaces:async()=>[],tftp:{status:async()=>({ok:true,running:false,files:[]}),files:async()=>[],onEvent:()=>()=>{}},
    services:{status:async()=>({}),onEvent:()=>()=>{}},syslog:{status:async()=>({}),onEvent:()=>()=>{}}}};`;
const p = await (await b.newContext({ viewport: { width: 1500, height: 950 } })).newPage();
await p.route(/cdnjs|jsdelivr|fonts\.(googleapis|gstatic)/, r => r.abort());
await p.addInitScript(`window.__SEED=${JSON.stringify(SEED)};window.__EDIT=true;window.__UID="uid-admin";${stub}` + mock);
p.on("pageerror", e => bad("pageerror: " + e.message));
await p.goto(APP); await W(2500);
const mk = async (name, host, otp) => { await p.click('[data-rib="session"]'); await W(); await p.click('#ncfEdit [data-proto="ssh"]'); await W(200);
  await p.fill('#ncfEdit [aria-label="Session Name / Label *"]', name); await p.fill('#ncfEdit [aria-label="Remote Host / IP Address *"]', host); await p.fill('#ncfEdit [aria-label="Username"]', "admin");
  if (otp) await p.selectOption('#ncfEdit [aria-label="One-time code key from the vault"]', { label: otp }); await p.click("#ncfSave"); await W(800); };
console.log("Asked in the terminal");
await mk("Bastion", "10.99.2.1");
await connectIfNeeded(p, '[data-term="Bastion"] [data-connect]'); await W(400); await p.keyboard.type("pw\r"); await W(400);
if (/Two-step sign-in/.test(await p.locator('[data-term="Bastion"]').innerText())) ok("the device's question is shown in the terminal"); else bad("no prompt shown");
await p.keyboard.type("123456\r"); await W(500);
if (JSON.stringify(await p.evaluate(() => window.__ans)) === '["123456"]') ok("the code typed is the answer"); else bad("answer: " + JSON.stringify(await p.evaluate(() => window.__ans)));
console.log("Filled in from the vault");
await p.click('[data-rib="more"]'); await W(200); await p.click('#ncfMore [data-rib="vault"]'); await W();
await p.fill("#ncfPass", "correct horse battery"); await p.fill("#ncfPass2", "correct horse battery"); await p.click("#ncfCreate"); await W(3000);
await p.fill('#ncfVault [aria-label="Name"]', "Bastion MFA"); await p.fill('#ncfVault [aria-label="User"]', "admin"); await p.fill('#ncfVault [aria-label="Password"]', "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ"); await p.click("#ncfAddCred"); await W(600);
await mk("Bastion 2", "10.99.2.2", "Fill it in from the key in the vault: Bastion MFA");
await connectIfNeeded(p, '[data-term="Bastion 2"] [data-connect]'); await W(400); await p.keyboard.type("pw\r"); await W(1200);
const want = await p.evaluate(async () => { // RFC 6238 with the same key, worked out here
  const raw = new TextEncoder().encode("12345678901234567890"), ctr = Math.floor(Date.now() / 30000), m = new Uint8Array(8); let c = ctr; for (let i = 7; i >= 0; i--) { m[i] = c & 255; c = Math.floor(c / 256); }
  const k = await crypto.subtle.importKey("raw", raw, { name: "HMAC", hash: "SHA-1" }, false, ["sign"]), h = new Uint8Array(await crypto.subtle.sign("HMAC", k, m)), o = h[19] & 15;
  return String((((h[o] & 127) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3]) % 1e6).padStart(6, "0"); });
const ans = await p.evaluate(() => window.__ans);
if (ans && ans[0] === want) ok("the one-time code is worked out from the vault key and sent without asking"); else bad(`answer ${JSON.stringify(ans)} want ${want}`);
if (/filled in from the vault/.test(await p.locator('[data-term="Bastion 2"]').innerText())) ok("the terminal says the code came from the vault (the code is not shown)"); else bad("no vault note");
await b.close();
console.log(errors.length ? `\nFAIL — ${errors.length} problem(s)` : "\nPASS"); process.exit(errors.length ? 1 : 0);
