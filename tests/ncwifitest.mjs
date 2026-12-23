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
await p.route(/a573\.net|cesnet\.cz|e-caps\.net|fs-it\.systems|garr\.it|kamilszczepanski\.com|librespeed\.fi|rackgenius\.com|sharktech\.net|skoultsos\.eu|sox\.rs|clouvider\.net|turris\.cz/, r => r.abort());   // the public LibreSpeed servers: not reached from the tests
await p.route(/cdnjs|jsdelivr|fonts\.(googleapis|gstatic)|google\.com|facebook|amazon|chatgpt|wikipedia|cloudflare\.com|bcel\.com\.la|sanook|straitstimes|baidu|yahoo\.co\.jp|abc\.net\.au|spiegel|bbc\.co\.uk|craigslist|uol\.com\.br/, r => r.abort());
await p.addInitScript(`window.__SEED=${JSON.stringify(SEED)};window.__EDIT=true;window.__UID="uid-admin";localStorage.setItem("talio.netconfig.settings", JSON.stringify({ speedServers: [{ name: "Local test server", url: "${origin}/srv" }], speedChoice: "${origin}/srv", streamUrl: "${origin}/tests/fixtures/dash/stream.mpd" }));` + fs.readFileSync(`${DIR}/mock.js`, "utf8"));
p.on("pageerror", e => bad("pageerror: " + e.message));
// The Video step streams a real video (owner, 20 Dec 2026: YouTube's player stayed black in the app, "can we find
// other way?"): here a small DASH stream made for the test (tests/fixtures/dash: 180p, 360p and 720p in 4-second
// pieces), watched for 8 s.
await p.addInitScript("window.__NCF_STREAM_PLAY = 8;");
const W = (ms = 300) => p.waitForTimeout(ms);
await p.goto(`${origin}/dist/index.html`); await W(2500);

await p.click('[data-rib="tools"]'); await W(); await p.click('#ncfToolbox [data-tool="wifi"]'); await W(500);
if (await p.locator("#ncfWifi").isVisible() && /Wi-Fi and LAN/.test(await p.locator("[data-toolhead=wifi] h2").innerText())) ok("Tools › Wi-Fi and LAN test opens the one Wi-Fi and LAN tool, on its Room test"); else bad("no wifi tab");
if ((await p.locator('#ncfWifiAn [role="tablist"] [data-wview]').allInnerTexts()).join(",") === "Location test,Networks around you,Beacon details,Roaming and capture") ok("the analyzer's views are in the same tool (Floor heatmap is its own tool, Speed only is a mode of the Room test)"); else bad("views");
// One list of your servers (clean-up, 20 Dec 2026): the server kept in the old Room test settings moved into it.
if (await p.evaluate(() => (JSON.parse(localStorage.getItem("netconfig.wifi") || "{}").mine || []).some(x => x.name === "Local test server"))) ok("the Room test's own server moved into the one list the Speed test uses"); else bad("server not moved");
if ((await p.locator("#ncfWifiSteps [data-wt]").allInnerTexts()).map(x => x.replace(/\s+/g, " ").trim()).join(",") === "1 Speed,2 Websites,3 Video") ok("the tests are steps 1, 2, 3: Speed, Websites, Video"); else bad("steps " + await p.locator("#ncfWifiSteps").innerText());
// The Test server box can be typed in (owner, 20 Dec 2026: "all server around the world, make the dropdown can typing searching").
await p.click('#ncfWifiServer [role="combobox"]'); await W(300);
const opts = await p.locator("#ncfWifiServerList [data-sv]").allInnerTexts(), lt = await p.locator("#ncfWifiServerList").innerText();
if (/Automatic/.test(opts[0]) && !opts.some(o => /This app/.test(o)) && opts.some(o => /Cloudflare\s+Nearest city/.test(o)) && opts.some(o => /Local test server/.test(o)) && /Add your own server/.test(lt)) ok("server list: Automatic, Cloudflare, your own servers, Add your own server (no \"This app\": it measured the disk)"); else bad("servers: " + opts.join(" | "));
if (opts.length >= 25 && /EUROPE/i.test(lt) && /NORTH AMERICA/i.test(lt) && /Frankfurt, Germany/.test(lt) && /Tokyo, Japan/.test(lt)) ok(`…and ${opts.length - 1} servers around the world, by continent`); else bad("world " + opts.length);
await p.keyboard.type("japan"); await W(200);
const jp = await p.locator("#ncfWifiServerList [data-sv]").allInnerTexts();
if (jp.length >= 2 && jp.every(x => /Tokyo, Japan/.test(x)) && jp.some(x => /A573[\s\S]*Web/.test(x)) && jp.some(x => /iperf3/.test(x))) ok(`typing "japan" finds the ${jp.length} Tokyo servers, web and iperf3`); else bad("japan " + jp.join(" | "));
await p.keyboard.press("Escape"); await W(150);
if (!(await p.locator("#ncfWifiServerList").count()) && /Local test server/.test(await p.inputValue('#ncfWifiServer [role="combobox"]'))) ok("Esc closes it and keeps the server chosen"); else bad("esc " + await p.inputValue('#ncfWifiServer [role="combobox"]'));
await p.click('[data-kind="lan"]'); await p.fill('[aria-label="Location"]', "Room 305"); await p.fill('[aria-label="Network name"]', "SW-FL3-1 Gi1/0/12");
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
const best = await p.locator("#ncfVideoBest").innerText(), st = await p.locator("#ncfStResult").innerText().catch(() => "");
if (/The video streamed at\s+HD 720p\s+Played smoothly/.test(best) && await p.locator("#ncfStVideo").isVisible() && await p.evaluate(() => document.getElementById("ncfStVideo").videoHeight) === 720) ok(`the video streams in the step and the result names the quality it played (${best.split("\n").slice(1, 3).join(", ")})`); else bad("best " + best);
const stv = (k) => p.locator(`[data-st="${k}"]`).innerText();
if (/^\d\.\d\d s$/.test(await stv("Time to start")) && await stv("Stops to load") === "None" && /^\d+\.\d\d %$/.test(await stv("Performance rate")) && /Mbit\/s$/.test(await stv("Speed while streaming")) && /MB$/.test(await stv("Data used")) && /HD 720p 100 %/.test(st))
  ok(`streaming: started in ${await stv("Time to start")}, no stops, ${await stv("Performance rate")}, ${await stv("Data used")}, with the share of time at each quality`); else bad("stream result: " + st);
await p.click('[data-wt="web"]'); await p.click('[data-wrun="web"]'); await p.waitForSelector("#ncfWifiAll", { timeout: 60000 }); await W(300);
const wheres = await p.locator("#ncfWifiWeb [data-where]").allInnerTexts();
if ((await p.locator("#ncfWifiWeb tbody tr").count()) === 10 && new Set(wheres).size === 10 && wheres[0] === "Laos" && wheres.includes("Brazil")) ok(`websites: 10 sites in 10 countries (${wheres.join(", ")}), each gets a time or says why not`); else bad("web: " + await p.locator("#ncfWifiWeb").innerText());
if ((await p.locator('#ncfWifiSteps [data-step="done"]').count()) === 3) ok("each step is ticked when done"); else bad("ticks");
if (await p.locator("#ncfWifiDone").isVisible()) ok("when a test ends, a bar offers Save and make the report (PDF)"); else bad("no done bar");
console.log("Save and report");
await p.click("#ncfWifiSaveReport"); await W(1500);
if (/^Wi-Fi and LAN report Room 305 .*\.pdf$/.test((await p.evaluate(() => (window.__saves || []).slice(-1)[0])) || "") && /Downloads folder/.test(await p.locator("#ncfNote").innerText().catch(() => ""))) ok("…which saves the result and the room's PDF, and says it is in Downloads"); else bad("save and report");
const hist = await p.locator("#ncfWifiHistory").innerText();
if (/HD 720p/.test(hist)) ok("the history keeps the quality the video streamed at"); else bad("history stream: " + hist);
if (/LAN\s+Room 305\s+SW-FL3-1 Gi1\/0\/12/.test(hist)) ok("the result is saved with LAN, the place and the switch port"); else bad("history: " + hist);
if (!(await p.getByRole("button", { name: /CSV/ }).count())) ok("the report is PDF only (no CSV button)"); else bad("a CSV button is still there");
const pdfText = (re) => p.evaluate(async (src) => { const re = new RegExp(src), n = (window.__saves || []).slice(-1)[0]; return n && re.test(n) ? { name: n, text: await window.__lastBlob.text() } : null; }, re.source);
await p.selectOption("#ncfWifiRp", "summary"); await p.click("#ncfWifiReport"); await W(1500);
let got = await pdfText(/^Wi-Fi and LAN summary report .*\.pdf$/);
if (got) ok("Summary report saves the PDF"); else bad("summary report: " + await p.locator("#ncfNote").innerText().catch(() => ""));
const has = (t, s) => t && (t.includes(s) || t.includes(s.replace(/ /g, "")));
if (got && has(got.text, "CERTIFIED BY NETCONFIG") && has(got.text, "Tested and reported with NetConfig")) ok("the summary has the NetConfig certification note and credit"); else bad("summary certificate/credit missing" + (got ? ` (keys ${got.keys})` : ""));
if (got && ["Speed by location", "Websites by location", "Video by location", "Streamed at"].every(k => has(got.text, k)) && has(got.text, "HD 720p")) ok("the summary has every test: speed, websites and video (each quality and the streamed video) by place"); else bad("summary is missing speed, websites or video by place");
await p.selectOption("#ncfWifiRp", "p:Room 305"); await p.click("#ncfWifiReport"); await W(1500);
got = await pdfText(/^Wi-Fi and LAN report Room 305 .*\.pdf$/);
if (got && has(got.text, "Location report: Room 305") && has(got.text, "CERTIFIED BY NETCONFIG")) ok("Room 305 report has its own page and certification note"); else bad("place report: " + await p.locator("#ncfNote").innerText().catch(() => ""));
if (got && has(got.text, "LAN: streaming a real video") && has(got.text, "Quality it streamed at")) ok("…and the streaming video's result"); else bad("place report has no streaming section");
console.log("4K on a slow connection");
// Owner, 8 Dec 2026: "4K video test have issue not run". At 6 Mbit/s, 4K's 10 seconds can't arrive in the test's 25 s;
// 4K still gets a time to start, its waiting and a rate (the rest worked out from the speed), and says so.
const cdp = await p.context().newCDPSession(p); await cdp.send("Network.enable");
await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: 20, downloadThroughput: 6e6 / 8, uploadThroughput: 6e6 / 8 });
await p.click('[data-wt="video"]'); await p.fill("#ncfStUrl", `${origin}/tests/fixtures/dash/missing.mpd`); await p.click('[data-wrun="video"]'); await p.waitForSelector("#ncfWifiAll", { timeout: 60000 }); await W(300);
await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
const s4 = await p.locator('[data-vv="2160p-Performance rate"]').innerText(), b4 = await p.locator('[data-vv="2160p-Buffering total time"]').innerText(), n4 = await p.locator("#ncfVideoEst").innerText().catch(() => "");
if (/^\d+\.\d\d %$/.test(s4) && parseFloat(s4) > 0 && /^\d+\.\d\d s$/.test(b4) && /^4K 2160p: the test stops at 25 s/.test(n4)) ok(`4K at 6 Mbit/s: ${s4}, ${b4} waiting, and says the rest is worked out from the speed`); else bad(`4K slow: ${s4} / ${b4} / ${n4}`);
if (/The stream answered 404/.test(await p.locator("[data-st-err]").innerText().catch(() => ""))) ok("a stream that can't be reached says so, and the download table still gives each quality"); else bad("stream err: " + await p.locator("#ncfVideoBest").innerText());
await b.close(); srv.close();
console.log(errors.length ? `\nFAIL — ${errors.length} problem(s)` : "\nPASS"); process.exit(errors.length ? 1 : 0);
