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
// A stand-in for YouTube's player (owner, 20 Dec 2026: the Video step plays a real YouTube video): it answers the same
// postMessage commands. "play": loads 0.4 s, plays 720p 1 s, stops to load 0.6 s, then plays 4K. "150": the video's
// owner doesn't allow it in other apps.
let ytMode = "play";
await p.addInitScript("window.__NCF_YT_PLAY = 4;");
await p.route(/^https:\/\/www\.youtube-nocookie\.com\/embed\//, r => r.fulfill({ contentType: "text/html", body: `<!doctype html><body style="margin:0;background:#123"><script>
  const mode = ${JSON.stringify(ytMode)}, post = (m) => parent.postMessage(JSON.stringify(m), "*"); let ready = false, st = -1, q = "unknown", started = false;
  const info = () => post({ event: "infoDelivery", info: { playerState: st, playbackQuality: q, videoData: { video_id: "LXb3EKWsInQ", title: "Test 4K video", errorCode: null } } });
  const at = (ms, s2, q2) => setTimeout(() => { if (st === 2) return; st = s2; if (q2) q = q2; post({ event: "onStateChange", info: st }); info(); }, ms);
  addEventListener("message", (e) => { const d = JSON.parse(e.data);
    if (d.event === "listening" && !ready) { ready = true; post({ event: "initialDelivery", info: { playerState: -1 } }); post({ event: "onReady", info: null }); }
    if (d.event === "command" && d.func === "playVideo" && !started) { started = true;
      if (mode === "150") { setTimeout(() => post({ event: "onError", info: 150 }), 300); return; }
      at(0, 3); at(400, 1, "hd720"); at(1400, 3); at(2000, 1, "hd2160"); }
    if (d.event === "command" && d.func === "pauseVideo") { st = 2; info(); } });
  setInterval(info, 200);<\/script></body>` }));
const W = (ms = 300) => p.waitForTimeout(ms);
await p.goto(`${origin}/dist/index.html`); await W(2500);

await p.click('[data-rib="tools"]'); await W(); await p.click('#ncfToolbox [data-tool="wifi"]'); await W(500);
if (await p.locator("#ncfWifi").isVisible() && /Wi-Fi and LAN/.test(await p.locator("[data-toolhead=wifi] h2").innerText())) ok("Tools › Wi-Fi and LAN test opens the one Wi-Fi and LAN tool, on its Room test"); else bad("no wifi tab");
if ((await p.locator('#ncfWifiAn [role="tablist"] [data-wview]').allInnerTexts()).join(",") === "Room test,Networks around you,Roaming and capture") ok("the analyzer's views are in the same tool (Floor heatmap is its own tool, Speed only is a mode of the Room test)"); else bad("views");
// One list of your servers (clean-up, 20 Dec 2026): the server kept in the old Room test settings moved into it.
if (await p.evaluate(() => (JSON.parse(localStorage.getItem("netconfig.wifi") || "{}").mine || []).some(x => x.name === "Local test server"))) ok("the Room test's own server moved into the one list the Speed test uses"); else bad("server not moved");
if ((await p.locator("#ncfWifiSteps [data-wt]").allInnerTexts()).map(x => x.replace(/\s+/g, " ").trim()).join(",") === "1 Speed,2 Websites,3 Video") ok("the tests are steps 1, 2, 3: Speed, Websites, Video"); else bad("steps " + await p.locator("#ncfWifiSteps").innerText());
const opts = await p.locator("#ncfWifiServer option").allInnerTexts();
if (/Automatic/.test(opts[0]) && !opts.some(o => /This app/.test(o)) && opts.some(o => /Cloudflare speed test/.test(o)) && opts.some(o => /Local test server/.test(o)) && /Add a server/.test(opts.at(-1))) ok("server list: Automatic, Cloudflare, your own servers, Add a server (no \"This app\": it measured the disk)"); else bad("servers: " + opts.join(" | "));
await p.click('[data-kind="lan"]'); await p.fill('[aria-label="Place"]', "Room 305"); await p.fill('[aria-label="Network name"]', "SW-FL3-1 Gi1/0/12");
console.log("Speed");
await p.click('[data-wrun="speed"]'); await p.waitForSelector("#ncfWifiAll", { timeout: 40000 }); await W(300);
const sp = await p.locator("#ncfWifiSpeed").innerText();
const num = (k) => parseFloat((sp.split(k)[1] || "").trim());
if (num("Download") > 0 && num("Upload") > 0 && num("Latency") >= 0) ok(`download ${num("Download")}, upload ${num("Upload")} Mbit/s, latency ${num("Latency")} ms from the chosen server`); else bad("speed: " + sp);
{ const g = await p.locator('#ncfBloat [data-wv="Bufferbloat"]').innerText().catch(() => ""), t = await p.locator("#ncfBloat").innerText().catch(() => "");
  if (/^(A\+|A|B|C|D|F)$/.test(g) && /Download \+\d+ ms · Upload \+\d+ ms/.test(t)) ok(`bufferbloat graded ${g}, with the latency added during download and upload`); else bad("bufferbloat: " + g + " " + t); }
console.log("Video and websites");
await p.click('[data-wt="video"]'); await p.click('[data-wrun="video"]'); await p.waitForSelector("#ncfWifiAll", { timeout: 120000 }); await W(300);
const v = await p.locator('[data-vv="720p-Performance rate"]').innerText(), d = await p.locator('[data-vv="2160p-Data used"]').innerText();
if (/^\d+\.\d\d %$/.test(v) && /^\d+\.\d\d MB$/.test(d)) ok(`video: 720p plays ${v}, 4K used ${d}`); else bad(`video: ${v} / ${d}`);
const v4 = await p.locator('[data-vv="2160p-Performance rate"]').innerText(), q1 = await p.locator('[data-vv="1080p-Video quality"]').innerText();
if (/^\d+\.\d\d %$/.test(v4) && /Plays smoothly|Stops to load|Can't start/.test(q1)) ok(`every quality gets a result from the one download: 1080p "${q1}", 4K ${v4}`); else bad(`4K ${v4} / ${q1}`);
const best = await p.locator("#ncfVideoBest").innerText(), yt = await p.locator("#ncfYtResult").innerText().catch(() => "");
if (/YouTube played it at\s+4K 2160p/.test(best) && /Stopped to load now and then, HD 720p most of the time|Stopped to load now and then/.test(best) && await p.locator("#ncfYtFrame").isVisible()) ok(`the YouTube player plays in the step and names the quality it played (${best.split("\n").slice(1, 3).join(", ")})`); else bad("best " + best);
const ytv = (k) => p.locator(`[data-yt="${k}"]`).innerText();
if (/Test 4K video/.test(await ytv("Video")) && /^0\.\d\d s$/.test(await ytv("Time to start")) && /^1 \(0\.\d\d s in all\)$/.test(await ytv("Stops to load")) && /^\d+\.\d\d %$/.test(await ytv("Performance rate")) && /4K 2160p \d+ %/.test(yt) && /HD 720p \d+ %/.test(yt))
  ok(`YouTube: started in ${await ytv("Time to start")}, stopped ${await ytv("Stops to load")}, ${await ytv("Performance rate")}, with the share of time at each quality`); else bad("yt result: " + yt);
if ((await p.locator("#ncfYtFrame").getAttribute("width")) === "3840") ok("the player is laid out at 3840 x 2160 (so YouTube offers 4K) and shown scaled down"); else bad("frame size");
await p.click('[data-wt="web"]'); await p.click('[data-wrun="web"]'); await p.waitForSelector("#ncfWifiAll", { timeout: 60000 }); await W(300);
if ((await p.locator("#ncfWifiWeb tbody tr").count()) === 5) ok("websites: each of the 5 sites gets a time or says why not"); else bad("web: " + await p.locator("#ncfWifiWeb").innerText());
if ((await p.locator('#ncfWifiSteps [data-step="done"]').count()) === 3) ok("each step is ticked when done"); else bad("ticks");
if (await p.locator("#ncfWifiDone").isVisible()) ok("when a test ends, a bar offers Save and make the report (PDF)"); else bad("no done bar");
console.log("Save and report");
await p.click("#ncfWifiSaveReport"); await W(1500);
if (/^Wi-Fi and LAN report Room 305 .*\.pdf$/.test((await p.evaluate(() => (window.__saves || []).slice(-1)[0])) || "") && /Downloads folder/.test(await p.locator("#ncfNote").innerText().catch(() => ""))) ok("…which saves the result and the room's PDF, and says it is in Downloads"); else bad("save and report");
const hist = await p.locator("#ncfWifiHistory").innerText();
if (/4K 2160p, 1 stop/.test(hist)) ok("the history keeps the quality YouTube played"); else bad("history yt: " + hist);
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
if (got && has(got.text, "LAN: a real YouTube video") && has(got.text, "Quality YouTube played")) ok("…and the YouTube video's result"); else bad("place report has no YouTube section");
console.log("4K on a slow connection");
ytMode = "150";
// Owner, 8 Dec 2026: "4K video test have issue not run". At 6 Mbit/s, 4K's 10 seconds can't arrive in the test's 25 s;
// 4K still gets a time to start, its waiting and a rate (the rest worked out from the speed), and says so.
const cdp = await p.context().newCDPSession(p); await cdp.send("Network.enable");
await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: 20, downloadThroughput: 6e6 / 8, uploadThroughput: 6e6 / 8 });
await p.click('[data-wt="video"]'); await p.click('[data-wrun="video"]'); await p.waitForSelector("#ncfWifiAll", { timeout: 60000 }); await W(300);
await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
const s4 = await p.locator('[data-vv="2160p-Performance rate"]').innerText(), b4 = await p.locator('[data-vv="2160p-Buffering total time"]').innerText(), n4 = await p.locator("#ncfVideoEst").innerText().catch(() => "");
if (/^\d+\.\d\d %$/.test(s4) && parseFloat(s4) > 0 && /^\d+\.\d\d s$/.test(b4) && /^4K 2160p: the test stops at 25 s/.test(n4)) ok(`4K at 6 Mbit/s: ${s4}, ${b4} waiting, and says the rest is worked out from the speed`); else bad(`4K slow: ${s4} / ${b4} / ${n4}`);
if (/doesn't allow it to play in other apps/.test(await p.locator("[data-yt-err]").innerText().catch(() => ""))) ok("a YouTube video that can't play in other apps says so, and the download table still gives each quality"); else bad("yt err: " + await p.locator("#ncfVideoBest").innerText());
await b.close(); srv.close();
console.log(errors.length ? `\nFAIL — ${errors.length} problem(s)` : "\nPASS"); process.exit(errors.length ? 1 : 0);
