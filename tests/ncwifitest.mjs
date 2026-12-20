// NetConfig › Tools › Wi-Fi and LAN test (owner, 6 Dec 2026): speed (download, upload, latency) from a chosen test
// server, the video test, the website test, choosing Wi-Fi or LAN, saving a result and exporting the PDF report.
import { chromium } from "playwright";
import fs from "fs";
import http from "http";
import path from "path";
import { SEED } from "./seed.mjs";
const DIR = import.meta.dirname, ROOT = path.resolve(DIR, "..");
const CHROME = process.env.CHROME || undefined;
// The page, and a stand-in test server under /srv (the same paths as server/speedtest-worker.js).
const srv = http.createServer((q, r) => { const u = new URL(q.url, "http://x"), cors = { "Access-Control-Allow-Origin": "*", "Cache-Control": "no-store" };
  if (u.pathname === "/srv/__down") { const n = Math.min(4e6, +u.searchParams.get("bytes") || 0); r.writeHead(200, { ...cors, "content-type": "application/octet-stream", "content-length": n }); return r.end(Buffer.alloc(n)); }
  if (u.pathname === "/srv/__up") { let n = 0; q.on("data", d => n += d.length); q.on("end", () => { r.writeHead(200, { ...cors, "content-type": "application/json" }); r.end(JSON.stringify({ bytes: n })); }); return; }
  const f = path.join(ROOT, decodeURIComponent(u.pathname)); if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { "content-type": f.endsWith(".html") ? "text/html" : "application/octet-stream" }); if (q.method === "HEAD") return r.end(); fs.createReadStream(f).pipe(r); }).listen(0);
const origin = `http://127.0.0.1:${srv.address().port}`;
const errors = [], ok = (m) => console.log("  ✓ " + m), bad = (m) => { errors.push(m); console.log("  ✗ " + m); };
const b = await chromium.launch({ executablePath: CHROME });
const p = await (await b.newContext({ permissions: ["clipboard-read", "clipboard-write"], viewport: { width: 1500, height: 950 } })).newPage();
await p.route(/cdnjs|jsdelivr|fonts\.(googleapis|gstatic)|google\.com|facebook|amazon|chatgpt|wikipedia|cloudflare\.com/, r => r.abort());
await p.addInitScript(`window.__SEED=${JSON.stringify(SEED)};window.__EDIT=true;window.__UID="uid-admin";localStorage.setItem("talio.netconfig.settings", JSON.stringify({ speedServers: [{ name: "Local test server", url: "${origin}/srv" }], speedChoice: "${origin}/srv" }));` + fs.readFileSync(`${DIR}/mock.js`, "utf8"));
p.on("pageerror", e => bad("pageerror: " + e.message));
const W = (ms = 300) => p.waitForTimeout(ms);
await p.goto(`${origin}/dist/index.html`); await W(2500);

await p.click('[data-rib="tools"]'); await W(); await p.click('#ncfToolbox [data-tool="wifi"]'); await W(500);
if (await p.locator("#ncfWifi").isVisible() && /Wi-Fi and LAN/.test(await p.locator("[data-toolhead=wifi] h2").innerText())) ok("Tools › Wi-Fi and LAN test opens the one Wi-Fi and LAN tool, on its Room test"); else bad("no wifi tab");
if ((await p.locator("#ncfWifiAn [data-wview]").allInnerTexts()).join(",") === "Room test,Networks around you,Floor heatmap,Speed test,Roaming and capture") ok("the analyzer's views are in the same tool"); else bad("views");
if ((await p.locator("#ncfWifiSteps [data-wt]").allInnerTexts()).map(x => x.replace(/\s+/g, " ").trim()).join(",") === "1 Speed,2 Websites,3 Video") ok("the tests are steps 1, 2, 3: Speed, Websites, Video"); else bad("steps " + await p.locator("#ncfWifiSteps").innerText());
const opts = await p.locator("#ncfWifiServer option").allInnerTexts();
if (/Automatic/.test(opts[0]) && !opts.some(o => /This app/.test(o)) && opts.some(o => /Cloudflare speed test/.test(o)) && opts.some(o => /Local test server/.test(o)) && /Add a server/.test(opts.at(-1))) ok("server list: Automatic, Cloudflare, your own servers, Add a server (no \"This app\": it measured the disk)"); else bad("servers: " + opts.join(" | "));
await p.click('[data-kind="lan"]'); await p.fill('[aria-label="Place"]', "Room 305"); await p.fill('[aria-label="Network name"]', "SW-FL3-1 Gi1/0/12");
console.log("Speed");
await p.click('[data-wrun="speed"]'); await p.waitForSelector("#ncfWifiAll", { timeout: 40000 }); await W(300);
const sp = await p.locator("#ncfWifiSpeed").innerText();
const num = (k) => parseFloat((sp.split(k)[1] || "").trim());
if (num("Download") > 0 && num("Upload") > 0 && num("Latency") >= 0) ok(`download ${num("Download")}, upload ${num("Upload")} Mbit/s, latency ${num("Latency")} ms from the chosen server`); else bad("speed: " + sp);
console.log("Video and websites");
await p.click('[data-wt="video"]'); await p.click('[data-wrun="video"]'); await p.waitForSelector("#ncfWifiAll", { timeout: 120000 }); await W(300);
const v = await p.locator('[data-vv="720p-Performance rate"]').innerText(), d = await p.locator('[data-vv="2160p-Data used"]').innerText();
if (/^\d+\.\d\d %$/.test(v) && /^\d+\.\d\d MB$/.test(d)) ok(`video: 720p plays ${v}, 4K used ${d}`); else bad(`video: ${v} / ${d}`);
const v4 = await p.locator('[data-vv="2160p-Performance rate"]').innerText(), q1 = await p.locator('[data-vv="1080p-Video quality"]').innerText();
if (/^\d+\.\d\d %$/.test(v4) && /Plays smoothly|Stops to load|Can't start/.test(q1)) ok(`every quality gets a result from the one download: 1080p "${q1}", 4K ${v4}`); else bad(`4K ${v4} / ${q1}`);
const best = await p.locator("#ncfVideoBest").innerText();
if (/Best quality that plays smoothly/.test(best) && await p.locator("#ncfVideoView").isVisible()) ok(`the best quality is named (${best.split("\n")[1]}) and the picture plays`); else bad("best " + best);
await p.click('[data-vq="720p"]'); await W(200);
if ((await p.locator("#ncfVideoView").getAttribute("data-quality")) === "720p") ok("Watch at 720p shows the picture at 720p"); else bad("watch at");
await p.click('[data-wt="web"]'); await p.click('[data-wrun="web"]'); await p.waitForSelector("#ncfWifiAll", { timeout: 60000 }); await W(300);
if ((await p.locator("#ncfWifiWeb tbody tr").count()) === 5) ok("websites: each of the 5 sites gets a time or says why not"); else bad("web: " + await p.locator("#ncfWifiWeb").innerText());
if ((await p.locator('#ncfWifiSteps [data-step="done"]').count()) === 3) ok("each step is ticked when done"); else bad("ticks");
if (await p.locator("#ncfWifiDone").isVisible()) ok("when a test ends, a bar offers Save and make the report (PDF)"); else bad("no done bar");
console.log("Save and report");
await p.click("#ncfWifiSaveReport"); await W(1500);
if (/^Wi-Fi and LAN report Room 305 .*\.pdf$/.test((await p.evaluate(() => (window.__saves || []).slice(-1)[0])) || "") && /Downloads folder/.test(await p.locator("#ncfNote").innerText().catch(() => ""))) ok("…which saves the result and the room's PDF, and says it is in Downloads"); else bad("save and report");
const hist = await p.locator("#ncfWifiHistory").innerText();
if (/LAN\s+Room 305\s+SW-FL3-1 Gi1\/0\/12/.test(hist)) ok("the result is saved with LAN, the place and the switch port"); else bad("history: " + hist);
if (!(await p.getByRole("button", { name: /CSV/ }).count())) ok("the report is PDF only (no CSV button)"); else bad("a CSV button is still there");
const pdfText = (re) => p.evaluate(async (src) => { const re = new RegExp(src), n = (window.__saves || []).slice(-1)[0]; return n && re.test(n) ? { name: n, text: await window.__lastBlob.text() } : null; }, re.source);
await p.selectOption("#ncfWifiRp", "summary"); await p.click("#ncfWifiReport"); await W(1500);
let got = await pdfText(/^Wi-Fi and LAN summary report .*\.pdf$/);
if (got) ok("Summary report saves the PDF"); else bad("summary report: " + await p.locator("#ncfNote").innerText().catch(() => ""));
const has = (t, s) => t && (t.includes(s) || t.includes(s.replace(/ /g, "")));
if (got && has(got.text, "CERTIFIED BY NETCONFIG") && has(got.text, "Tested and reported with NetConfig")) ok("the summary has the NetConfig certification note and credit"); else bad("summary certificate/credit missing" + (got ? ` (keys ${got.keys})` : ""));
await p.selectOption("#ncfWifiRp", "p:Room 305"); await p.click("#ncfWifiReport"); await W(1500);
got = await pdfText(/^Wi-Fi and LAN report Room 305 .*\.pdf$/);
if (got && has(got.text, "Place report: Room 305") && has(got.text, "CERTIFIED BY NETCONFIG")) ok("Room 305 report has its own page and certification note"); else bad("place report: " + await p.locator("#ncfNote").innerText().catch(() => ""));
console.log("4K on a slow connection");
// Owner, 8 Dec 2026: "4K video test have issue not run". At 6 Mbit/s, 4K's 10 seconds can't arrive in the test's 25 s;
// 4K still gets a time to start, its waiting and a rate (the rest worked out from the speed), and says so.
const cdp = await p.context().newCDPSession(p); await cdp.send("Network.enable");
await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: 20, downloadThroughput: 6e6 / 8, uploadThroughput: 6e6 / 8 });
await p.click('[data-wt="video"]'); await p.click('[data-wrun="video"]'); await p.waitForSelector("#ncfWifiAll", { timeout: 60000 }); await W(300);
await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
const s4 = await p.locator('[data-vv="2160p-Performance rate"]').innerText(), b4 = await p.locator('[data-vv="2160p-Buffering total time"]').innerText(), n4 = await p.locator("#ncfVideoEst").innerText().catch(() => "");
if (/^\d+\.\d\d %$/.test(s4) && parseFloat(s4) > 0 && /^\d+\.\d\d s$/.test(b4) && /^4K 2160p: the test stops at 25 s/.test(n4)) ok(`4K at 6 Mbit/s: ${s4}, ${b4} waiting, and says the rest is worked out from the speed`); else bad(`4K slow: ${s4} / ${b4} / ${n4}`);
await p.click('[data-vq="2160p"]'); await W(300);
if ((await p.locator("#ncfVideoView").getAttribute("data-quality")) === "2160p") ok("Watch at 4K plays the picture at 4K"); else bad("watch at 4K");
await b.close(); srv.close();
console.log(errors.length ? `\nFAIL — ${errors.length} problem(s)` : "\nPASS"); process.exit(errors.length ? 1 : 0);
