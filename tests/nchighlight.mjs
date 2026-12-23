// Highlight rules and enterprise SSH sign-in in the session window (roadmap Must 6 and 7; owner, 20 Dec 2026:
// "Terminal and sessions need to have text color with is important, error, common IP make it easy to look").
// The desktop app is stood in for by window.netconfigDesktop: its SSH open() records the options and plays device output.
import { chromium } from "playwright"; import { APP } from "./_serve.mjs"; import fs from "fs"; import { SEED } from "./seed.mjs";
const DIR = import.meta.dirname, SHOTS = process.env.SHOTS || "";
const errors = [], ok = (m) => console.log("  ✓ " + m), bad = (m) => { errors.push(m); console.log("  ✗ " + m); };
const b = await chromium.launch({ executablePath: process.env.CHROME || undefined });
const p = await (await b.newContext({ viewport: { width: 1500, height: 950 }, deviceScaleFactor: SHOTS ? 2 : 1 })).newPage();
const OUT = "Switch# show int status\\r\\nGi1/0/3   err-disabled 20 core-sw1\\r\\n%LINK-3-UPDOWN: Interface GigabitEthernet1/0/2, changed state to down\\r\\nNbr 10.0.0.2 on Vlan10 FULL\\r\\nSwitch# ";
const stub = `window.__opens=[];window.netconfigDesktop={app:"secure-office",term:{open:async(o,onData,onEnd,onPrompt)=>{window.__opens.push(o);const id="t"+window.__opens.length;
  setTimeout(()=>onData("${OUT}"),100);window.__more=(t)=>onData(t);return {ok:true,id};},write:async()=>{},resize:async()=>{},close:async()=>{},forgetHost:async()=>{},
  pickKey:async()=>({ok:true,path:"/home/me/.ssh/id_ed25519"}),pickFile:async(k)=>({ok:true,path:k==="pkcs11"?"/usr/lib/opensc-pkcs11.so":"/home/me/.ssh/id_ed25519-cert.pub"}),
  pkcs11:async()=>({path:"/usr/lib/x86_64-linux-gnu/opensc-pkcs11.so"}),kerberos:async()=>({ok:true,principal:"max@CORP.EXAMPLE",text:""})}};`;
await p.route(/cdnjs|jsdelivr|fonts\.(googleapis|gstatic)/, r => r.abort());
await p.addInitScript(`window.__SEED=${JSON.stringify(SEED)};window.__EDIT=true;window.__UID="uid-admin";${stub}` + fs.readFileSync(`${DIR}/mock.js`, "utf8"));
p.on("pageerror", e => bad("pageerror: " + e.message));
const W = (ms = 400) => p.waitForTimeout(ms);
await p.goto(APP); await W(2500);
// Colours of the words on the screen of a session: { text: css colour }.
const colours = (sel) => p.evaluate((sel) => { const o = {}; document.querySelectorAll(`${sel} .xterm-rows span`).forEach((s) => { const t = s.textContent.trim(); if (t) o[t] = (s.getAttribute("style") || "") + " " + s.className; }); return o; }, sel);

// ---- Settings › Highlight rules ----
await p.click('[aria-label="Settings"], [data-rib="settings"]').catch(() => {}); await W(600);
if (!(await p.locator("#ncfHl").count())) { await p.locator('button:has-text("Settings")').first().click(); await W(600); }
const kinds = await p.locator("#ncfHlKinds input[type=checkbox]").count();
if (kinds >= 9 && await p.locator("#ncfSetHl").isChecked()) ok(`built-in colours are on, with ${kinds} kinds to turn off one by one`); else bad("kinds " + kinds);
let prev = await p.locator("#ncfHlPreview").innerHTML();
if (/rgb\(248, 113, 113\)[^>]*>err-disabled|err-disabled/.test(prev) && /color: rgb\(34, 211, 238\)[^>]*>10\.0\.0\.2/.test(prev)) ok("the preview colours errors and IP addresses"); else bad("preview " + prev.slice(0, 300));
await p.selectOption('[aria-label="Start from a ready-made set"]', "0"); await W(300);
if ((await p.locator("[data-hlrule]").count()) === 2 && (await p.inputValue('[aria-label="Rule set sessions use"]'))) ok("a ready-made set (routing neighbours) is added and sessions use it"); else bad("preset");
await p.click("#ncfHlAdd"); await W(200);
const last = p.locator("[data-hlrule]").last();
await last.locator('[aria-label="Word or pattern"]').fill("AP-1"); await last.locator('[aria-label="Text colour"]').fill("#ff00ff"); await W(300);
prev = await p.locator("#ncfHlPreview").innerHTML();
if (/rgb\(255, 0, 255\)[^>]*>AP-1/.test(prev)) ok("a new rule shows in the preview straight away"); else bad("rule preview " + prev.slice(0, 400));
await last.locator('[aria-label="Regular expression"]').check(); await last.locator('[aria-label="Word or pattern"]').fill("(oops"); await W(200);
if (await last.locator('[role="alert"]').count()) ok("a broken regular expression is explained under the rule"); else bad("no regex error");
await last.locator('[aria-label="Word or pattern"]').fill("core-sw\\d"); await W(200);
if (SHOTS) await p.locator("#ncfHl").screenshot({ path: `${SHOTS}/1-highlight-settings.png` });
await p.keyboard.press("Escape"); await W(300); await p.locator('[aria-label="Close"]').first().click().catch(() => {}); await W(300);

// ---- the session window: enterprise sign-in ----
await p.click('[aria-label="New session"]'); await W(400);
const opts = await p.locator('#ncfEdit [aria-label="Sign in with"] option').allTextContents();
if (["SSH certificate", "Security key (FIDO2)", "Smart card (PKCS#11, PIV/CAC)", "Kerberos (GSSAPI)"].every((x) => opts.includes(x))) ok("Sign in with offers SSH certificate, FIDO2 security key, smart card and Kerberos"); else bad("options " + opts);
await p.selectOption('#ncfEdit [aria-label="Sign in with"]', "pkcs11"); await W(400);
if (/opensc-pkcs11\.so/.test(await p.locator("#ncfCardNote").innerText())) ok("the smart card choice shows the OpenSC library found on this computer"); else bad("pkcs11 note");
await p.selectOption('#ncfEdit [aria-label="Sign in with"]', "kerberos"); await p.click("#ncfKrbCheck"); await W(300);
if (/Ticket found for max@CORP\.EXAMPLE/.test(await p.locator("[data-krb]").innerText())) ok("Check my ticket shows the Kerberos principal"); else bad("krb");
await p.selectOption('#ncfEdit [aria-label="Sign in with"]', "cert"); await W(200);
await p.fill('#ncfEdit [aria-label="Remote Host / IP Address *"]', "10.20.0.1"); await p.fill('#ncfEdit [aria-label="Session Name / Label *"]', "Core cert"); await p.fill('#ncfEdit [aria-label="Username"]', "netops");
await p.click("#ncfPickKey"); await p.locator('#ncfEdit button:has-text("Choose…")').nth(1).click(); await W(200);
if (SHOTS) await p.locator("#ncfAuth").screenshot({ path: `${SHOTS}/2-sign-in-certificate.png` });
await p.click("#ncfSave"); await W(1500);
let o = (await p.evaluate(() => window.__opens)).at(-1) || {};
if (o.auth === "cert" && o.keyPath === "/home/me/.ssh/id_ed25519" && o.certPath === "/home/me/.ssh/id_ed25519-cert.pub" && o.user === "netops") ok("connecting sends the certificate sign-in with the key and the certificate"); else bad("open " + JSON.stringify(o));
const T = '[data-term="Core cert"]';
let c = await colours(T);
const has = (k, re) => Object.entries(c).some(([t, s]) => t.includes(k) && re.test(s));
if (has("err-disabled", /248, ?113, ?113|f87171/i) && has("10.0.0.2", /34, ?211, ?238|22d3ee/i) && has("FULL", /74, ?222, ?128|4ade80/i)) ok("the session colours errors red, IP addresses cyan and good states green"); else bad("colours " + JSON.stringify(c).slice(0, 600));
if (has("core-sw1", /255, ?0, ?255|ff00ff/i)) ok("your own rule colours the session's output"); else bad("own rule " + JSON.stringify(c).slice(0, 400));
// Ad hoc highlight: a word typed in the bar is marked on what is already on the screen.
await p.click(`${T} [data-hlbtn]`); await p.fill(`${T} [aria-label="Highlight in this session"]`, "Gi1/0/3"); await W(800);
c = await colours(T);
if (has("Gi1/0/3", /250, ?204, ?21|facc15/i)) ok("ad hoc highlight marks the word already on the screen in yellow"); else bad("adhoc " + JSON.stringify(c).slice(0, 500));
await p.evaluate(() => window.__more("\r\nuplink Gi1/0/3 flapping\r\n")); await W(400);
if (SHOTS) await p.locator(T).screenshot({ path: `${SHOTS}/3-session-colours.png` });
c = await colours(T);
if (has("flapping", /251, ?191, ?36|fbbf24/i)) ok("new output is coloured too (warnings in amber)"); else bad("new output");
await b.close();
console.log(errors.length ? `FAIL ${errors.length}` : "PASS"); process.exit(errors.length ? 1 : 0);
