// Checks recording.js and recmask.js without Electron: node scripts/test-recording.cjs
const Module = require("module"), os = require("os"), fs = require("fs"), path = require("path");
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), "rec-")), H = {}, L = {}; let lock = true, saveAs = "";
process.env.NC_REC_MAX = "60000";
const fake = { ipcMain: { handle: (c, f) => { H[c] = f; }, on: (c, f) => { L[c] = f; } }, app: { getPath: () => DATA }, BrowserWindow: { fromWebContents: () => null }, dialog: { showSaveDialog: async () => ({ filePath: saveAs }) },
  safeStorage: { isEncryptionAvailable: () => lock, encryptString: (s) => Buffer.from("K" + s).map((x) => x ^ 0x5a), decryptString: (b) => { const s = Buffer.from(b).map((x) => x ^ 0x5a).toString(); if (s[0] !== "K") throw new Error("bad"); return s.slice(1); } } };
const o0 = Module._load; Module._load = function (r, ...a) { return r === "electron" ? fake : o0.call(this, r, ...a); };
const { Masker } = require("../electron/recmask.js"), A = require("../electron/audit.js"), R = require("../electron/recording.js");
A.register(() => true); R.register(() => true);
let fail = 0; const ok = (c, m, x) => { console.log((c ? "  ✓ " : "  ✗ ") + m + (c || x === undefined ? "" : `: ${JSON.stringify(x)}`)); if (!c) fail++; };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const run = (pieces, secrets = []) => { const m = new Masker(secrets), out = []; pieces.forEach((p, i) => out.push(...m.push(i, p))); out.push(...m.flush()); return out; };
const txt = (ev) => ev.map((e) => e[1]).join("");

console.log("Hiding secrets");
for (const [line, secret] of [["SW1(config)#enable secret 9 $9$abcDEF", "$9$abcDEF"], ["SW1(config)# username bob privilege 15 secret Winter2026", "Winter2026"], ["snmp-server community S3cretRO ro", "S3cretRO"],
  [" key 7 0822455D0A16", "0822455D0A16"], ["set psksecret ENC AbC123==", "AbC123=="], ["/user add name=x password=hunter22 group=full", "hunter22"], ["export AWS_SECRET_ACCESS_KEY=abcd/efgh", "abcd/efgh"],
  ["curl -H 'Authorization: Bearer eyJhbGci.x.y' https://x", "eyJhbGci.x.y"], ["git clone https://me:ghp_123456@github.com/x", "ghp_123456"], ["radius-server host 10.0.0.5 key 0 Rad1usKey", "Rad1usKey"],
  ["wpa-psk ascii 0 MyWifiPass", "MyWifiPass"], ["snmp-server user u g v3 auth sha AuthPw11 priv aes 128 PrivPw22", "PrivPw22"], ["snmp-server user u g v3 auth sha AuthPw11 priv aes 128 PrivPw22", "AuthPw11"], ["neighbor 10.0.0.1 password 7 02050D48", "02050D48"]])
  { const r = txt(run([line + "\r\n"])); ok(!r.includes(secret) && r.includes("[hidden]"), `hidden in: ${line}`, r); }
for (const line of ["Gi1/0/1 is up, line protocol is up", "% Password: the password is not set", "show key chain", "service password-encryption", "Last login: Tue Dec 22", "crypto key generate rsa modulus 2048"])
  ok(txt(run([line + "\r\n"])) === line + "\r\n", `left alone: ${line}`, txt(run([line + "\r\n"])));
let ev = run([..."SW1(config)#enable secret Wint\b \b\b \btter1!\r\n"]);
ok(txt(ev) === "SW1(config)#enable secret [hidden]\r\n", "typed one letter at a time, with letters rubbed out", txt(ev));
ok(ev[0][0] === 0 && ev[5][0] === 5, "each piece keeps its own time");
ok(txt(run(["the pass is Tal", "\x1b[31mio#99\x1b[0m ok\r\n"], ["Talio#99"])) === "the pass is [hidden]\x1b[31m\x1b[0m ok\r\n", "a password from the vault, split in two pieces with a colour in it");
const pem = txt(run(["-----BEGIN OPENSSH PRIVATE KEY-----\r\nb3BlbnNzaC1r\r\nZXktdjEAAAAA\r\n-----END OPENSSH PRIVATE KEY-----\r\nnext\r\n"]));
ok(!/b3Blbn|ZXktdj/.test(pem) && /next/.test(pem), "a private key shown on the screen", pem);
{ const m = new Masker(), t0 = Date.now(); for (let i = 0; i < 20000; i++) m.push(i, `GigabitEthernet1/0/${i} is up, line protocol is up (connected) input errors 0\r\n`); const d = Date.now() - t0; ok(d < 4000, `20,000 lines in ${d} ms`); }

(async () => {
  const sent = [], wc = { isDestroyed: () => false, send: (...a) => sent.push(a) }, e = { sender: wc, senderFrame: { url: "https://netconfig.invalid/" } };
  console.log("Recording");
  lock = false; let r = await H["rec:start"](e, { session: "Core" }); ok(!r.ok && /keychain/.test(r.message) && !fs.existsSync(path.join(DATA, "recordings")), "without a keychain nothing is recorded"); lock = true;
  r = await H["rec:start"](e, { session: "Core", host: "10.0.0.1", proto: "ssh", cols: 100, rows: 30, hide: ["Vault!Pass"] }); const id = r.id; ok(r.ok, "starts");
  L["rec:data"](e, id, "SW1#"); await wait(120); L["rec:mark"](e, id, "enable secret Foo12345", ""); L["rec:data"](e, id, "show clock\r\n12:00 Vault!Pass\r\nSW1#"); L["rec:size"](e, id, 120, 40);
  await H["audit:add"](e, { kind: "command", session: "Core", host: "10.0.0.1", proto: "ssh", text: "show clock", rec: id });
  ok(!(await H["rec:read"](e, id)).ok && !(await H["rec:remove"](e, id)).ok, "one still being made can't be opened or deleted");
  L["rec:data"]({ sender: {} }, id, "other window\r\n"); await H["rec:stop"](e, id);
  const F = R._test.fileOf(id), raw = fs.readFileSync(F, "utf8");
  ok(!/show clock|Vault|Foo12345/.test(raw) && (fs.statSync(F).mode & 0o77) === 0, "the file is encrypted, and only this user can read it");
  r = await H["rec:read"](e, id); const all = JSON.stringify(r.events);
  ok(r.ok && /show clock/.test(all) && !/Vault!Pass|Foo12345|other window/.test(all), "it opens again, without the passwords or another window's text", all);
  ok(r.events.some((x) => x[1] === "r" && x[2] === 120) && r.events.some((x) => x[1] === "c") && r.events.find((x) => /show clock/.test(x[2]))[0] >= 100, "with the size, the commands and the times");
  ok(r.check.ok && r.check.seq === 3, "and it matches the audit log", r.check);
  const au = await H["audit:list"](e, { rec: id }); ok(au.length === 3 && /SHA-256/.test(au[0].text) && au[1].text === "show clock", "the audit log's entries name the recording");
  console.log("Changes are found");
  const ls = raw.trim().split("\n"); fs.writeFileSync(F, [ls[0], ls[1].slice(0, -8) + "AAAAAAA=", ...ls.slice(2)].join("\n") + "\n"); r = await H["rec:read"](e, id);
  ok(!r.check.ok && r.check.state === "changed" && r.bad, "a changed file is named, and its damaged part isn't played", r.check);
  fs.writeFileSync(F, raw); ok((await H["rec:read"](e, id)).check.ok, "the original is fine again");
  console.log("Export, limits and tidying");
  saveAs = path.join(DATA, "x.cast"); await H["rec:export"](e, id, "cast"); const c = fs.readFileSync(saveAs, "utf8").trim().split("\n").map((x) => JSON.parse(x));
  ok(c[0].version === 2 && c[0].width === 100 && c[1][1] === "o" && c.some((x) => x[1] === "r" && x[2] === "120x40"), "exports an asciinema file");
  saveAs = path.join(DATA, "x.txt"); await H["rec:export"](e, id, "text"); ok(/12:00 \[hidden\]\n/.test(fs.readFileSync(saveAs, "utf8")), "exports plain text");
  r = await H["rec:start"](e, { session: "Big" }); for (let i = 0; i < 6000 && R._test.live.size; i++) L["rec:data"](e, r.id, `line ${i} ${Math.random()}\r\n`);
  ok(!R._test.live.size && sent.some((x) => x[0] === "rec:end" && /largest size/.test(x[2].why)), "one that grows too big ends, and the session is told");
  const mf = F.replace(/ncrec$/, "json"), m = JSON.parse(fs.readFileSync(mf, "utf8")); fs.writeFileSync(mf, JSON.stringify({ ...m, start: new Date(Date.now() - 40 * 864e5).toISOString() }));
  ok((await H["rec:days"](e, 0)).removed === 0, "0 days keeps everything"); r = await H["rec:days"](e, 30); ok(r.removed === 1 && !fs.existsSync(F) && R._test.list().length === 1, "older than 30 days is deleted, newer stays");
  ok((await H["audit:list"](e, { q: "deleted" })).length === 1 && (await H["audit:verify"](e)).ok, "the deletion is in the audit log, whose chain is whole");
  console.log(fail ? `FAIL ${fail}` : "OK"); process.exit(fail ? 1 : 0);
})();
