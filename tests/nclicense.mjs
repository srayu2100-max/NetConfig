// The licence on screen (owner, 20 Dec 2026: 39 free days, then the licensee and a Talio Enterprise key), in the web
// version's own check (src/lib/license.ts). The desktop app's back end is checked by scripts/test-license.cjs.
import { chromium } from "playwright";
import fs from "fs"; import http from "http"; import path from "path"; import crypto from "crypto";
import { SEED } from "./seed.mjs";
const DIR = import.meta.dirname, ROOT = path.resolve(DIR, "..");
const mock = fs.readFileSync(`${DIR}/mock.js`, "utf8");
const srv = http.createServer((q, r) => { const f = path.join(ROOT, decodeURIComponent(q.url.split("?")[0])); if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { "content-type": f.endsWith(".html") ? "text/html" : "application/octet-stream" }); fs.createReadStream(f).pipe(r); }).listen(0);
const errors = [], ok = (m) => console.log("  ✓ " + m), bad = (m) => { errors.push(m); console.log("  ✗ " + m); };
const { publicKey, privateKey } = crypto.generateKeyPairSync("ed25519"), PUB = publicKey.export({ format: "jwk" }).x;
const make = (o) => { const d = Buffer.from(JSON.stringify({ v: 1, product: "NetConfig", issuer: "Talio Enterprise", licensee: "Acme Hotels Co., Ltd.", edition: "Enterprise", seats: 10, id: "TE-1", ...o })).toString("base64url"); return `NCL1.${d}.${crypto.sign(null, Buffer.from(d), privateKey).toString("base64url")}`; };
const KEY = make({}), DAY = 86400000;
const b = await chromium.launch({ executablePath: process.env.CHROME || undefined });
async function open(lic) {
  const p = await (await b.newContext({ viewport: { width: 1400, height: 860 } })).newPage();
  await p.route(/cdnjs|jsdelivr|fonts\.(googleapis|gstatic)/, r => r.abort());
  await p.addInitScript(`window.__SEED=${JSON.stringify(SEED)};window.__LIC=${JSON.stringify(lic)};window.__LIC_PUB=${JSON.stringify(PUB)};` + mock);
  p.on("pageerror", e => bad("pageerror: " + e.message));
  await p.goto(`http://127.0.0.1:${srv.address().port}/dist/index.html`); await p.waitForTimeout(1500); return p;
}
const W = (p, ms = 400) => p.waitForTimeout(ms);

let p = await open({});
if (/Welcome to NetConfig/.test(await p.locator("#ncLicGate").innerText().catch(() => ""))) ok("the first start asks for the licensee, with a 39-day trial"); else bad("no first-start window");
await p.click("#ncLicTrial"); await W(p);
if (/Type the licensee/.test(await p.locator("#ncLicErr").innerText().catch(() => ""))) ok("the trial needs the licensee"); else bad("trial without licensee");
await p.fill("#ncLicName", "Acme Hotels Co., Ltd."); await p.click("#ncLicTrial"); await W(p);
const lic = await p.evaluate(() => window.__LIC);
if (!(await p.locator("#ncLicGate").count()) && /Trial: 39 days left/.test(await p.locator("#ncLicChip").innerText()) && lic.licensee === "Acme Hotels Co., Ltd." && lic.first) ok("Start trial: the window closes, the top bar shows 39 days left"); else bad("trial start " + JSON.stringify(lic));
await p.context().close();

p = await open({ first: Date.now() - 27 * DAY, licensee: "Acme Hotels Co., Ltd." });
if (/12 days left/.test(await p.locator("#ncLicChip").innerText().catch(() => ""))) ok("day 28: 12 days left"); else bad("chip");
await p.click("#ncLicChip"); await W(p); await p.fill("#ncLicKey", KEY); await p.click("#ncLicActivate"); await W(p, 800);
if (!(await p.locator("#ncLicChip").count()) && !(await p.locator("#ncLicAsk").count())) ok("a key from the trial chip activates it, and the chip goes"); else bad("activate from chip");
await p.click('[data-about="netcfg"]'); await W(p);
if (/Licensed to Acme Hotels Co\., Ltd\./.test(await p.locator("#aboutLicense").innerText())) ok("About: Licensed to Acme Hotels Co., Ltd."); else bad("about");
await p.context().close();

p = await open({ first: Date.now() - 40 * DAY, licensee: "Acme Hotels Co., Ltd." });
if (/Your free trial has ended/.test(await p.locator("#ncLicGate").innerText().catch(() => "")) && !(await p.locator("#ncLicTrial").count())) ok("after 39 days: the trial has ended, no new trial"); else bad("ended");
for (const [name, key, want, what] of [["Someone Else", KEY, /someone else/, "another licensee"], ["Acme Hotels Co., Ltd.", KEY.replace(/\.([^.])/, (m, c) => "." + (c === "e" ? "f" : "e")), /isn't valid|damaged/, "a changed key"],
  ["Acme Hotels Co., Ltd.", make({ expires: "2020-01-01" }), /ended on 2020-01-01/, "an expired key"], ["Acme Hotels Co., Ltd.", "hello", /isn't a NetConfig licence key/, "something that isn't a key"]]) {
  await p.fill("#ncLicName", name); await p.fill("#ncLicKey", key); await p.click("#ncLicActivate"); await W(p, 500);
  if (want.test(await p.locator("#ncLicErr").innerText().catch(() => "")) && await p.locator("#ncLicGate").count()) ok("refused: " + what); else bad("not refused: " + what);
}
await p.fill("#ncLicName", "acme hotels co., ltd."); await p.fill("#ncLicKey", KEY); await p.click("#ncLicActivate"); await W(p, 800);
if (!(await p.locator("#ncLicGate").count())) ok("the right licensee and key open NetConfig"); else bad("right key");
await p.click('[data-rib="settings"]'); await W(p, 500);
if (/Licensed to\s*Acme Hotels Co\., Ltd\.[\s\S]*10 seats/.test(await p.locator("#ncLicSettings").innerText())) ok("Settings › Licence: licensee, edition and seats"); else bad("settings");
await p.click("#ncLicRemove"); await p.click("#ncLicRemoveYes"); await W(p, 800);
if (await p.locator("#ncLicGate").count()) ok("Remove the key: the trial was used, so NetConfig asks again"); else bad("remove");
await p.context().close();

await b.close(); srv.close();
console.log(errors.length ? `FAIL ${errors.length}` : "PASS"); process.exit(errors.length ? 1 : 0);
