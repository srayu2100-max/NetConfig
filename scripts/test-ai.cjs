// Checks ai.js (AI Config's Claude calls) without Electron and without the internet: node scripts/test-ai.cjs
// A small local server stands in for the Anthropic API and streams an answer back.
const Module = require("module"), os = require("os"), fs = require("fs"), path = require("path"), http = require("http");
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), "ai-")), handlers = {}, sent = [];
const enc = (s) => Buffer.from(Buffer.from(s, "utf8").reverse());
const fake = { ipcMain: { handle: (ch, f) => { handlers[ch] = f; } }, app: { getPath: () => DATA },
  safeStorage: { isEncryptionAvailable: () => true, encryptString: enc, decryptString: (b) => Buffer.from(b).reverse().toString("utf8") } };
const o = Module._load; Module._load = function (r, ...a) { return r === "electron" ? fake : o.call(this, r, ...a); };
let fail = 0; const ok = (c, m) => { console.log((c ? "  ✓ " : "  ✗ ") + m); if (!c) fail++; };
const KEY = "sk-ant-api03-" + "x".repeat(40);
let last = null;
const srv = http.createServer((q, r) => { let body = ""; q.on("data", (d) => body += d); q.on("end", () => {
  if (q.url === "/api/tags") { r.writeHead(200, { "content-type": "application/json" }); return r.end(JSON.stringify({ models: [{ name: "qwen3:latest" }, { name: "llama3.1:8b" }] })); }
  if (q.url === "/api/chat") { const j = JSON.parse(body); last = { url: q.url, body: j }; r.writeHead(200, { "content-type": "application/x-ndjson" });
    for (const t of ["## Step 1: ", "Name it\n", "```\nhostname SW1\n```"]) r.write(JSON.stringify({ model: j.model, message: { role: "assistant", content: t }, done: false }) + "\n");
    return r.end(JSON.stringify({ model: j.model, message: { role: "assistant", content: "" }, done: true }) + "\n"); }
  const key = q.headers["x-api-key"] || String(q.headers.authorization || "").replace(/^Bearer /, "");
  last = { url: q.url, key, beta: q.headers["anthropic-beta"], body: JSON.parse(body || "{}") };
  if (key !== KEY) { r.writeHead(401, { "content-type": "application/json" }); return r.end(JSON.stringify({ type: "error", error: { type: "authentication_error", message: "invalid x-api-key" } })); }
  r.writeHead(200, { "content-type": "text/event-stream" });
  const ev = (type, data) => r.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`);
  ev("message_start", { message: { id: "msg_1", type: "message", role: "assistant", model: "claude-opus-5-5", content: [], stop_reason: null, usage: { input_tokens: 10, output_tokens: 0 } } });
  ev("content_block_start", { index: 0, content_block: { type: "text", text: "" } });
  ev("content_block_delta", { index: 0, delta: { type: "text_delta", text: "## Step 1: Name it\n" } });
  ev("content_block_delta", { index: 0, delta: { type: "text_delta", text: "```\nhostname SW1\n```" } });
  ev("content_block_stop", { index: 0 });
  ev("message_delta", { delta: { stop_reason: "end_turn" }, usage: { output_tokens: 12 } });
  ev("message_stop", {}); r.end(); }); });
const ev = (sink) => ({ sender: { isDestroyed: () => false, send: (ch, id, t) => sink && sink.push([ch, id, t]) }, senderFrame: { url: "https://netconfig.invalid/" } });

srv.listen(0, "127.0.0.1", async () => {
  process.env.ANTHROPIC_BASE_URL = `http://127.0.0.1:${srv.address().port}`;
  const A = require("../electron/ai.js"); A.setup(() => true);
  try {
    let s = await handlers["ai:status"](ev());
    ok(s.on === false, "no key at first: AI is off");
    let r = await handlers["ai:ask"](ev(), "x1", "hello");
    ok(!r.ok && r.code === "no_key" && /Settings › AI Config/.test(r.message), "asking without a key says where to add one");
    r = await handlers["ai:setKey"](ev(), "not-a-key");
    ok(!r.ok && /sk-ant-/.test(r.message), "a value that isn't an Anthropic key is refused");
    r = await handlers["ai:setKey"](ev(), KEY);
    s = await handlers["ai:status"](ev());
    const raw = fs.readFileSync(path.join(DATA, "ai-key.bin"));
    ok(r.ok && s.on && s.hint === "…xxxx" && !raw.toString("utf8").includes(KEY), "the key is saved encrypted, and only its last 4 characters are shown");
    const sink = [];
    r = await handlers["ai:ask"](ev(sink), "x2", "Set up a switch");
    ok(r.ok && r.text === "## Step 1: Name it\n```\nhostname SW1\n```", "the answer comes back whole");
    ok(sink.length >= 2 && sink.every(([ch, id]) => ch === "ai:text" && id === "x2") && sink.at(-1)[2] === r.text, `the page gets the answer as it is written (${sink.length} updates)`);
    ok(last.url.startsWith("/v1/messages") && last.key === KEY && last.body.model === "claude-opus-5-5" && last.body.stream === true && last.body.fallbacks === "default" && /server-side-fallback/.test(last.beta || "") && last.body.messages[0].content === "Set up a switch",
      "Claude Opus 5.5 is asked with the key, streaming, with the server-side fallback");
    fs.writeFileSync(path.join(DATA, "ai-key.bin"), enc("sk-ant-api03-" + "y".repeat(40)));
    delete require.cache[require.resolve("../electron/ai.js")]; require("../electron/ai.js").setup(() => true);
    r = await handlers["ai:ask"](ev(), "x3", "hi");
    ok(!r.ok && r.code === "bad_key" && /didn't accept the API key/.test(r.message), "a key Claude refuses says so in plain words");
    r = await handlers["ai:setKey"](ev(), "");
    s = await handlers["ai:status"](ev());
    ok(r.ok && !s.on && !fs.existsSync(path.join(DATA, "ai-key.bin")), "Remove deletes the key file");
    const base = process.env.ANTHROPIC_BASE_URL;
    r = await handlers["ai:ollamaModels"](ev(), base + "/some/path");
    ok(r.ok && r.models.join() === "qwen3:latest,llama3.1:8b", "Find models lists the models installed in Ollama");
    r = await handlers["ai:ollamaModels"](ev(), "http://127.0.0.1:1");
    ok(!r.ok && /couldn't reach Ollama/.test(r.message), "an address where Ollama isn't running says so");
    r = await handlers["ai:setProvider"](ev(), { provider: "ollama", ollamaUrl: base + "/x", ollamaModel: "" });
    ok(r.ok && r.provider === "ollama" && !r.on && r.ollamaUrl === base, "choosing Ollama without a model leaves AI off");
    r = await handlers["ai:ask"](ev(), "x4", "hi");
    ok(!r.ok && /Choose an Ollama model/.test(r.message), "asking before a model is chosen says to choose one");
    r = await handlers["ai:setProvider"](ev(), { ollamaModel: "qwen3:latest" });
    s = await handlers["ai:status"](ev());
    ok(s.on && s.provider === "ollama" && s.model === "qwen3:latest", "with a model chosen, AI is on with Ollama");
    const sink2 = [];
    r = await handlers["ai:ask"](ev(sink2), "x5", "Set up a switch");
    ok(r.ok && r.text === "## Step 1: Name it\n```\nhostname SW1\n```" && sink2.length === 3 && last.url === "/api/chat" && last.body.model === "qwen3:latest" && last.body.stream === true && last.body.messages.at(-1).content === "Set up a switch",
      "Ollama is asked for the chosen model, and its answer streams to the page");
    r = await handlers["ai:setProvider"](ev(), { ollamaUrl: "file:///etc/passwd" });
    ok(!r.ok, "an address that isn't http or https is refused");
    require("../electron/ai.js")._test.reset();
    s = await handlers["ai:status"](ev());
    ok(s.provider === "ollama" && s.ollamaModel === "qwen3:latest", "the choice is kept after NetConfig restarts");
    await handlers["ai:setProvider"](ev(), { provider: "claude" });
    s = await handlers["ai:status"](ev());
    ok(s.provider === "claude" && !s.on, "switching back to Claude with no key saved leaves AI off");
    require("../electron/ai.js").setup(() => false);
    s = await handlers["ai:status"](ev()); r = await handlers["ai:setKey"](ev(), KEY);
    ok(!s.on && !r.ok, "a page that isn't NetConfig can't read or set the key");
  } catch (e) { fail++; console.log("  ✗ " + (e && e.stack)); }
  srv.close(); console.log(fail ? `FAIL ${fail}` : "OK"); process.exit(fail ? 1 : 0);
});
