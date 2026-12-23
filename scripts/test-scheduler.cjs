// Checks the alert hub, the scheduler and scheduled config backups without Electron: node scripts/test-scheduler.cjs
// A local web server stands in for Slack, Teams, Discord, Telegram, LINE, ntfy and a webhook; a local mail server for
// SMTP; and a small SSH server for a Cisco-style switch with --More-- paging.
const Module = require("module"), os = require("os"), fs = require("fs"), path = require("path"), net = require("net"), http = require("http");
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), "sched-")), handlers = {}, sentToPage = [];
const win = { isDestroyed: () => false, webContents: { send: (ch, ev) => sentToPage.push([ch, ev]) } };
const fake = { ipcMain: { handle: (ch, f) => { handlers[ch] = f; } }, app: { getPath: () => DATA }, safeStorage: { isEncryptionAvailable: () => false },
  BrowserWindow: { getAllWindows: () => [win] }, Notification: { isSupported: () => false } };
const o = Module._load; Module._load = function (r, ...a) { return r === "electron" ? fake : o.call(this, r, ...a); };
const { Server, utils } = require("ssh2"); const { ed25519 } = require("./_keys.cjs");
const A = require("../electron/alerts.js"), SCH = require("../electron/scheduler.js"), CB = require("../electron/cfgbackup.js"), T = require("../electron/terminal.js");
let fail = 0; const ok = (c, m) => { console.log((c ? "  ✓ " : "  ✗ ") + m); if (!c) fail++; };
const ev = { sender: {}, senderFrame: { url: "https://netconfig.invalid/" } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// The services: every POST is kept by its path.
const got = []; let failPath = "";
const web = http.createServer((q, r) => { let b = ""; q.on("data", (d) => { b += d; }); q.on("end", () => { got.push({ path: q.url, headers: q.headers, body: b ? JSON.parse(b) : null });
  if (q.url === failPath) { r.writeHead(500); r.end("broken"); } else { r.writeHead(200, { "Content-Type": "application/json" }); r.end("{\"ok\":true}"); } }); });
// The mail server: plain SMTP with AUTH PLAIN.
const mails = [];
const smtp = net.createServer((c) => { let data = false, msg = "", auth = ""; c.write("220 test ESMTP\r\n");
  c.on("data", (d) => { for (const l of d.toString().split("\r\n").filter((x, i, a) => x || i < a.length - 1)) {
    if (data) { if (l === ".") { data = false; mails.push({ auth, msg }); c.write("250 queued\r\n"); } else msg += l + "\n"; continue; }
    if (/^EHLO/.test(l)) c.write("250-test\r\n250 AUTH PLAIN LOGIN\r\n"); else if (/^AUTH PLAIN/.test(l)) { auth = Buffer.from(l.slice(11), "base64").toString(); c.write("235 ok\r\n"); }
    else if (/^(MAIL|RCPT)/.test(l)) c.write("250 ok\r\n"); else if (l === "DATA") { data = true; c.write("354 go\r\n"); } else if (l === "QUIT") { c.write("221 bye\r\n"); c.end(); } } }); });

// The switch: a prompt, paging off, and a running config sent in pages with --More--.
let CONFIG = ["Building configuration...", "", "Current configuration : 1200 bytes", "!", "hostname SW1", "!", "vlan 10", " name USERS", "!", "interface GigabitEthernet1/0/1", " description PC", " switchport access vlan 10", "!", "ntp server 10.0.0.5", "end"];
let paging = true, logins = 0;
const sw = new Server({ hostKeys: [ed25519().private] }, (c) => { c.on("error", () => {});
  c.on("authentication", (x) => (x.method === "password" && x.username === "admin" && x.password === "s3cret" ? x.accept() : x.reject(["password"])));
  c.on("ready", () => c.on("session", (acc) => { const s = acc(); s.on("pty", (a) => a && a()); s.on("shell", (a) => { logins++; const st = a(); st.write("\r\nSW1#"); let line = "";
    st.on("data", (d) => { for (const ch of d.toString()) { if (ch !== "\r") { line += ch; continue; } const cmd = line.trim(); line = ""; st.write(`${cmd}\r\n`);
      if (cmd === "terminal length 0") { paging = false; st.write("SW1#"); }
      else if (cmd === "show running-config") { const L = CONFIG.map((l) => l + "\r\n");
        if (paging) { st.write(L.slice(0, 6).join("") + " --More-- "); st.once("data", () => st.write("\b\b\b\b\b\b\b\b\b\b" + L.slice(6).join("") + "SW1#")); } else st.write(L.join("") + "SW1#"); }
      else if (cmd === "exit") { st.end(); } else st.write("SW1#"); } }); }); })); });

(async () => {
  await new Promise((r) => web.listen(0, "127.0.0.1", r)); await new Promise((r) => smtp.listen(0, "127.0.0.1", r)); await new Promise((r) => sw.listen(0, "127.0.0.1", r));
  const W = `http://127.0.0.1:${web.address().port}`; A._test.BASE.telegram = W; A._test.BASE.line = W;
  A.register(() => true);

  // ---------- the alert hub ----------
  const add = (o) => handlers["alerts:saveChannel"](ev, o);
  ok(!(await add({ type: "slack", secret: "not a url" })).ok, "a channel without its webhook address is refused");
  const chans = [
    await add({ type: "webhook", name: "Hook", min: "info", secret: `${W}/hook` }), await add({ type: "slack", name: "Slack", secret: `${W}/slack` }),
    await add({ type: "teams", name: "Teams", secret: `${W}/teams` }), await add({ type: "discord", name: "Discord", secret: `${W}/discord` }),
    await add({ type: "telegram", name: "Telegram", secret: "123:ABC", settings: { chatId: "-100200" } }), await add({ type: "line", name: "LINE", secret: "linetoken", settings: { to: "U123" } }),
    await add({ type: "ntfy", name: "ntfy", secret: "tk_ntfy", settings: { server: W, topic: "netops" } }),
    await add({ type: "email", name: "Mail", min: "critical", secret: "mailpw", settings: { host: "127.0.0.1", port: String(smtp.address().port), security: "none", user: "bot@example.com", to: "noc@example.com, me@example.com" } })];
  ok(chans.every((c) => c.ok), "eight channels are saved: webhook, Slack, Teams, Discord, Telegram, LINE, ntfy and email");
  const st = await handlers["alerts:settings"](ev);
  ok(st.channels.length === 8 && !JSON.stringify(st).includes("linetoken") && !JSON.stringify(st).includes("mailpw") && st.channels.find((c) => c.type === "line").hint === "…oken", "the page sees the channels without their secrets, only the last four characters");
  let r = await A.notify({ source: "config-backup", severity: "warning", title: "SW1: the config changed", body: "+1 −1", key: "k1" });
  const P = (p) => got.filter((g) => g.path === p);
  ok(r.ok && r.sent.length === 7 && !r.sent.includes("Mail"), `a warning goes to the seven channels that take warnings (email takes only critical): ${r.sent.join(", ")}`);
  ok(P("/hook")[0] && P("/hook")[0].body.severity === "warning" && P("/hook")[0].body.source === "config-backup" && P("/hook")[0].body.title === "SW1: the config changed", "the webhook gets the alert as JSON");
  ok(P("/slack")[0] && /\*SW1: the config changed\*/.test(P("/slack")[0].body.text), "Slack gets a text with the title in bold");
  const card = P("/teams")[0] && P("/teams")[0].body.attachments[0];
  ok(card && card.contentType === "application/vnd.microsoft.card.adaptive" && card.content.type === "AdaptiveCard" && card.content.body[0].color === "Warning", "Teams gets an Adaptive Card (Workflows webhook)");
  ok(P("/discord")[0] && P("/discord")[0].body.embeds[0].color === 0xd97706, "Discord gets an embed in the warning colour");
  ok(P("/bot123:ABC/sendMessage")[0] && P("/bot123:ABC/sendMessage")[0].body.chat_id === "-100200", "Telegram gets sendMessage with the chat ID");
  const ln = P("/v2/bot/message/push")[0]; ok(ln && ln.headers.authorization === "Bearer linetoken" && ln.body.to === "U123" && ln.body.messages[0].type === "text", "LINE gets a Messaging API push with the token");
  const nt = P("/")[0]; ok(nt && nt.body.topic === "netops" && nt.body.priority === 4 && nt.headers.authorization === "Bearer tk_ntfy", "ntfy gets a JSON message to the topic, priority 4 for a warning");
  r = await A.notify({ source: "config-backup", severity: "warning", title: "again", key: "k1" });
  ok(r.skipped === "repeat" && r.sent.length === 0, "the same key isn't sent again within 30 minutes");
  r = await A.notify({ source: "uptime", severity: "critical", title: "Core down", body: "10.0.0.1 doesn't answer ping", key: "k2" });
  ok(r.sent.includes("Mail") && mails.length === 1 && mails[0].auth === "\0bot@example.com\0mailpw" && /Subject: \[NetConfig Critical\] Core down/.test(mails[0].msg), "a critical alert is also emailed, signed in with AUTH PLAIN");
  ok(/MTAuMC4wLjEgZG9lc24ndCBhbnN3ZXIgcGluZw|10\.0\.0\.1/.test(mails[0].msg) || Buffer.from(mails[0].msg.split("\n\n").slice(1).join("").replace(/\s/g, ""), "base64").toString().includes("10.0.0.1 doesn't answer ping"), "the email carries the alert's text");
  await add({ ...st.channels.find((c) => c.type === "slack"), sources: ["syslog"] });
  const before = P("/slack").length; await A.notify({ source: "uptime", severity: "warning", title: "x" });
  ok(P("/slack").length === before, "a channel limited to some sources doesn't get the others");
  failPath = "/discord"; r = await A.notify({ source: "uptime", severity: "warning", title: "y" }); failPath = "";
  ok(!r.ok && r.failed.length === 1 && r.failed[0].channel === "Discord" && /HTTP 500/.test(r.failed[0].message), "a channel that fails is reported and the others still get it");
  ok((await handlers["alerts:settings"](ev)).channels.find((c) => c.type === "discord").lastError.includes("HTTP 500"), "the failure is shown on the channel");
  const tl = got.length; r = await handlers["alerts:test"](ev, chans[0].channel.id);
  ok(r.ok && r.sent.length === 1 && got.length === tl + 1 && got[got.length - 1].body.source === "test", "Test sends to that one channel only");
  const h = await handlers["alerts:history"](ev, 10); ok(h.length >= 5 && h[0].title === "Test alert from NetConfig" && h.some((x) => x.title === "Core down"), "the alerts sent are kept in the history");
  ok(sentToPage.some(([c, e]) => c === "alerts:event" && e.title === "Core down"), "the page hears each alert");
  ok((await handlers["alerts:removeChannel"](ev, chans[1].channel.id)).ok && (await handlers["alerts:settings"](ev)).channels.length === 7, "a channel can be removed");

  // ---------- the scheduler ----------
  const nx = SCH._test.nextAfter({ dailyAt: "02:30" }, new Date(2026, 11, 21, 3, 0).getTime());
  ok(new Date(nx).getDate() === 22 && new Date(nx).getHours() === 2 && new Date(nx).getMinutes() === 30, "a daily job at 02:30 seen at 03:00 runs tomorrow at 02:30");
  const nw = SCH._test.nextAfter({ dailyAt: "08:00", days: [1] }, new Date(2026, 11, 21, 9, 0).getTime());   // 21 Dec 2026 is a Monday
  ok(new Date(nw).getDay() === 1 && new Date(nw).getDate() === 28, "a Mondays-only job seen on Monday after the time runs next Monday");
  ok(SCH._test.describe({ everyMinutes: 120 }) === "every 2 hours" && SCH._test.describe({ dailyAt: "02:00" }) === "each day at 02:00", "the schedule is said in words");
  SCH.register(() => true, A);
  let calls = 0; SCH.define("demo", { label: "Demo", run: async (job, ctx) => { calls++; ctx.log(`hello ${ctx.secret("pw")}`); await sleep(150); await ctx.notify({ severity: "info", title: "demo ran" }); return { ok: true, summary: `ran ${job.params.n}` }; } });
  let jr = await handlers["sched:save"](ev, { kind: "demo", name: "Demo job", everyMinutes: 5, params: { n: 7 }, secrets: { pw: "hush" } });
  ok(jr.ok && jr.job.when === "every 5 minutes" && jr.job.available && !JSON.stringify(jr.job).includes("hush") && jr.job.secretNames.includes("pw"), "a job is saved; its secret stays in the main process");
  const [r1, r2] = await Promise.all([handlers["sched:runNow"](ev, jr.job.id), handlers["sched:runNow"](ev, jr.job.id)]);
  ok(calls === 1 && r1 === r2 && r1.ok && r1.summary === "ran 7" && r1.log.some((l) => l.endsWith("hello hush")), "Run now runs it once even when asked twice at once, with its secret and log");
  ok((await handlers["alerts:history"](ev, 1))[0].source === "demo", "ctx.notify sends through the hub with the job's kind as the source");
  await sleep(300); const saved = JSON.parse(fs.readFileSync(path.join(DATA, "scheduler.json"), "utf8")).jobs[0];
  ok(saved.runs.length === 1 && saved.lastOk && saved.secrets.pw && !saved.secrets.pw.includes("hush"), "the run is kept in scheduler.json, the secret only encrypted");
  SCH.define("slow", { label: "Slow", run: () => new Promise(() => {}) });
  const slow = SCH.upsert({ kind: "slow", everyMinutes: 1, timeoutMinutes: 1 }); const sj = SCH.get(slow.id); sj.timeoutMinutes = 0.005;
  const sr = await SCH.runNow(slow.id); ok(!sr.ok && /longer than/.test(sr.summary), "a job that never ends is stopped at its timeout");
  SCH.define("boom", { label: "Boom", run: async () => { throw new Error("no route"); } });
  const bj = SCH.upsert({ kind: "boom", everyMinutes: 1 }); SCH.get(bj.id).nextRun = new Date(Date.now() - 1000).toISOString(); calls = 0;
  SCH._test.tick(); await sleep(50); ok(SCH.get(bj.id).lastOk === false && SCH.get(bj.id).lastSummary === "no route" && Date.parse(SCH.get(bj.id).nextRun) > Date.now(), "a due job runs on the tick; its error is kept and its next run moves on");
  const gone = SCH.upsert({ kind: "not-here", everyMinutes: 10 }); ok(SCH.list().find((j) => j.id === gone.id).available === false, "a job of a kind this version doesn't have is listed as not available");
  for (const j of SCH.list()) if (j.kind !== "config-backup") SCH.remove(j.id);

  // ---------- scheduled config backups ----------
  const records = {};
  CB.setup({ scheduler: SCH, dial: T.dial, loadData: () => records, isApp: () => true });
  const hookId = (await add({ type: "webhook", name: "Backups", min: "warning", sources: ["config-backup"], secret: `${W}/backups` })).channel.id;
  const target = { device: "d1", name: "SW1", hotel: 0, vendor: "ios", host: "127.0.0.1", port: sw.address().port, proto: "ssh", user: "admin" };
  const job = SCH.upsert({ kind: "config-backup", name: "Nightly", dailyAt: "02:00", params: { targets: [target], keep: 5 }, secrets: { "pw:d1": "s3cret" } });
  let run = await SCH.runNow(job.id), inbox = CB._test.readInbox();
  ok(run.ok && /1 first backup/.test(run.summary) && inbox.length === 1 && inbox[0].device === "d1" && inbox[0].keep === 5, `the first run signs in over SSH and keeps a first version: ${run.summary}`);
  ok(inbox[0].text.includes("hostname SW1") && inbox[0].text.includes(" switchport access vlan 10") && !inbox[0].text.includes("Current configuration") && !inbox[0].text.includes("SW1#") && !inbox[0].text.includes("show running"), "the version is the config only: no prompt, no command, no clock lines");
  ok(paging === false, "paging is turned off first (terminal length 0)");
  ok(sentToPage.some(([c, e]) => c === "cfg:new" && e.device === "d1"), "the page hears the new version");
  records[`netconfig/d/configs/${inbox[0].id}`] = inbox[0]; CB._test.ack([inbox[0].id]);
  ok(CB._test.readInbox().length === 0, "once the page keeps it, it leaves the inbox");
  paging = true; run = await SCH.runNow(job.id);
  ok(run.ok && run.summary === "1 no change" && CB._test.readInbox().length === 0, "the next run finds no change and keeps nothing");
  CONFIG = CONFIG.map((l) => (l === " name USERS" ? " name STAFF" : l)).concat(["interface Vlan99", " ip address 10.9.9.1 255.255.255.0"]);
  const gb = got.length; run = await SCH.runNow(job.id); inbox = CB._test.readInbox();
  const alert = got.slice(gb).find((g) => g.path === "/backups");
  ok(run.ok && /1 changed/.test(run.summary) && inbox.length === 1, "a changed config is kept as a new version");
  ok(alert && alert.body.title === "SW1: the config changed" && /3 lines added, 1 removed/.test(alert.body.body) && alert.body.body.includes("- " + " name USERS") && alert.body.body.includes("+  name STAFF"), "a change raises an alert with the lines added and removed");
  SCH.upsert({ id: job.id, kind: "config-backup", secrets: { "pw:d1": "wrong" } });
  const gf = got.length; run = await SCH.runNow(job.id);
  const fa = got.slice(gf).find((g) => g.path === "/backups");
  ok(!run.ok && /1 failed \(SW1\)/.test(run.summary) && fa && fa.body.severity === "critical" && /not accepted/.test(fa.body.body), `a device that can't be read fails the run and raises a critical alert: ${fa && fa.body.body}`);
  ok(SCH.get(job.id).runs[0].log.some((l) => /SW1: FAILED/.test(l)), "the run's log says which device failed and why");
  ok(CB._test.lineDiff("a\nb\nb", "b\nc").added === 1 && CB._test.lineDiff("a\nb\nb", "b\nc").removed === 2, "the line count of a change counts repeated lines");
  ok(CB._test.clean("Current configuration : 5 bytes\nhostname X\n! Last configuration change at 10:00") === "hostname X", "clock and size lines are not part of a version (as in the page)");
  void hookId;

  web.close(); smtp.close(); sw.close(); SCH.stop();
  console.log(fail ? `FAIL ${fail}` : "OK"); process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
