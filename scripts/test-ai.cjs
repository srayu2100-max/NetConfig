// Checks ai.js (AI Config's Claude, Gemini, ChatGPT and Ollama calls) without Electron and without the internet:
// node scripts/test-ai.cjs. A small local server stands in for each API and streams an answer back.
const Module = require("module"), os = require("os"), fs = require("fs"), path = require("path"), http = require("http");
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), "ai-")), handlers = {}, sent = [];
const enc = (s) => Buffer.from(Buffer.from(s, "utf8").reverse());
const fake = { ipcMain: { handle: (ch, f) => { handlers[ch] = f; } }, app: { getPath: () => DATA },
  safeStorage: { isEncryptionAvailable: () => true, encryptString: enc, decryptString: (b) => Buffer.from(b).reverse().toString("utf8") } };
const o = Module._load; Module._load = function (r, ...a) { return r === "electron" ? fake : o.call(this, r, ...a); };
let fail = 0; const ok = (c, m) => { console.log((c ? "  ✓ " : "  ✗ ") + m); if (!c) fail++; };
const KEY = "sk-ant-api03-" + "x".repeat(40), GKEY = "AIzaSy" + "g".repeat(33), OKEY = "sk-proj-" + "o".repeat(40);
let last = null;
const srv = http.createServer((q, r) => { let body = ""; q.on("data", (d) => body += d); q.on("end", () => {
  if (q.url === "/api/tags") { r.writeHead(200, { "content-type": "application/json" }); return r.end(JSON.stringify({ models: [{ name: "qwen3:latest" }, { name: "llama3.1:8b" }] })); }
  const sseOut = (evs) => { r.writeHead(200, { "content-type": "text/event-stream" }); for (const e of evs) r.write(`event: ${e.event_type || e.type}\ndata: ${JSON.stringify(e)}\n\n`); r.end("event: done\ndata: [DONE]\n\n"); };
  if (q.url.startsWith("/gemini/v1beta/interactions")) { last = { url: q.url, key: q.headers["x-goog-api-key"], rev: q.headers["api-revision"], body: JSON.parse(body) };
    if (last.key !== GKEY) { r.writeHead(400, { "content-type": "application/json" }); return r.end(JSON.stringify({ error: { code: 400, message: "API key not valid. Please pass a valid API key.", status: "INVALID_ARGUMENT" } })); }
    if (last.body.model === "gemini-nope") { r.writeHead(404, { "content-type": "application/json" }); return r.end(JSON.stringify({ error: { code: 404, message: "models/gemini-nope is not found" } })); }
    return sseOut([{ event_type: "interaction.created", interaction: { id: "v1_1", status: "in_progress" } }, { event_type: "step.start", index: 0, step: { type: "thought" } },
      { event_type: "step.delta", index: 0, delta: { type: "thought_signature", signature: "zzz" } }, { event_type: "step.stop", index: 0 }, { event_type: "step.start", index: 1, step: { type: "model_output" } },
      { event_type: "step.delta", index: 1, delta: { type: "text", text: "## Step 1: Name it\n" } }, { event_type: "step.delta", index: 1, delta: { type: "text", text: "```\nhostname SW1\n```" } },
      { event_type: "step.stop", index: 1 }, { event_type: "interaction.completed", interaction: { id: "v1_1", status: "completed" } }]); }
  if (q.url === "/openai/v1/responses") { last = { url: q.url, key: String(q.headers.authorization || "").replace(/^Bearer /, ""), body: JSON.parse(body) };
    if (last.key !== OKEY) { r.writeHead(401, { "content-type": "application/json" }); return r.end(JSON.stringify({ error: { message: "Incorrect API key provided.", type: "invalid_request_error", code: "invalid_api_key" } })); }
    if (last.body.model === "gpt-fail") return sseOut([{ type: "response.created", response: { id: "resp_1" } }, { type: "response.failed", response: { id: "resp_1", status: "failed", error: { code: "server_error", message: "The model broke" } } }]);
    return sseOut([{ type: "response.created", response: { id: "resp_1" } }, { type: "response.output_text.delta", item_id: "m1", output_index: 0, content_index: 0, delta: "## Step 1: Name it\n" },
      { type: "response.output_text.delta", item_id: "m1", output_index: 0, content_index: 0, delta: "```\nhostname SW1\n```" }, { type: "response.output_text.done", text: "## Step 1: Name it\n```\nhostname SW1\n```" },
      { type: "response.completed", response: { id: "resp_1", status: "completed" } }]); }
  if (q.url === "/api/chat") { const j = JSON.parse(body); last = { url: q.url, body: j }; r.writeHead(200, { "content-type": "application/x-ndjson" });
    for (const t of ["## Step 1: ", "Name it\n", "```\nhostname SW1\n```"]) r.write(JSON.stringify({ model: j.model, message: { role: "assistant", content: t }, done: false }) + "\n");
    return r.end(JSON.stringify({ model: j.model, message: { role: "assistant", content: "" }, done: true }) + "\n"); }
  const key = q.headers["x-api-key"] || String(q.headers.authorization || "").replace(/^Bearer /, "");
  last = { url: q.url, key, beta: q.headers["anthropic-beta"], body: JSON.parse(body || "{}") };
  if (key !== KEY) { r.writeHead(401, { "content-type": "application/json" }); return r.end(JSON.stringify({ type: "error", error: { type: "authentication_error", message: "invalid x-api-key" } })); }
  if (!last.body.stream) { r.writeHead(200, { "content-type": "application/json" }); return setTimeout(() => r.end(JSON.stringify({ id: "msg_2", type: "message", role: "assistant", model: last.body.model, content: [{ type: "text", text: "show ip route" }], stop_reason: "end_turn", usage: { input_tokens: 5, output_tokens: 4 } })), 100); }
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
  process.env.GEMINI_BASE_URL = `${process.env.ANTHROPIC_BASE_URL}/gemini`; process.env.OPENAI_BASE_URL = `${process.env.ANTHROPIC_BASE_URL}/openai/v1`;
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
    const two = await Promise.all([handlers["ai:quick"](ev(), "Typed: show"), new Promise((f) => setTimeout(f, 30)).then(() => handlers["ai:quick"](ev(), "Typed: show ip"))]);
    ok(!two[0].ok && two[0].code === "stopped" && two[1].ok && two[1].text === "show ip route" && last.body.model === "claude-haiku-5-5" && last.body.max_tokens === 200 && last.body.thinking.type === "disabled", "autocomplete asks Claude's fast model for a short answer, and a new question stops the one before");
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

    // Google Gemini, with its own key and model
    r = await handlers["ai:setProvider"](ev(), { provider: "gemini" });
    ok(r.ok && r.provider === "gemini" && !r.on && r.model === "gemini-4-carbon" && r.geminiModels.join() === "gemini-4-carbon,gemini-4-neon,gemini-helium", "choosing Gemini with no key leaves AI off, with Gemini's best model by default");
    r = await handlers["ai:ask"](ev(), "g0", "hi");
    ok(!r.ok && r.code === "no_key" && /Gemini API key in Settings › AI Config/.test(r.message), "asking Gemini without a key says where to add one");
    r = await handlers["ai:setKey"](ev(), KEY, "gemini");
    ok(!r.ok && /Gemini API key/.test(r.message), "a Claude key isn't taken as a Gemini key");
    r = await handlers["ai:setKey"](ev(), GKEY, "gemini");
    s = await handlers["ai:status"](ev());
    const graw = fs.readFileSync(path.join(DATA, "ai-key-gemini.bin"));
    ok(r.ok && s.on && s.hint === "…gggg" && s.keys.gemini.hasKey && !s.keys.claude.hasKey && !graw.toString("utf8").includes(GKEY), "the Gemini key is saved encrypted in its own file, apart from Claude's");
    const gs = [];
    r = await handlers["ai:ask"](ev(gs), "g1", "Set up a switch");
    ok(r.ok && r.text === "## Step 1: Name it\n```\nhostname SW1\n```" && gs.length === 2 && gs.at(-1)[2] === r.text, "Gemini's answer streams to the page and comes back whole, without its thinking");
    ok(last.url.startsWith("/gemini/v1beta/interactions") && last.key === GKEY && last.rev && last.body.model === "gemini-4-carbon" && last.body.stream === true && last.body.store === false && last.body.input === "Set up a switch" && /network engineer/.test(last.body.system_instruction),
      "Gemini is asked with the key in its header, the chosen model, streaming, not stored, with NetConfig's instructions");
    r = await handlers["ai:setProvider"](ev(), { geminiModel: "gemini-nope" });
    r = await handlers["ai:ask"](ev(), "g2", "hi");
    ok(!r.ok && r.code === "model" && /doesn't know that model/.test(r.message), "a model Gemini doesn't have says to choose another");
    r = await handlers["ai:setProvider"](ev(), { geminiModel: "gemini 4; rm -rf" });
    ok(!r.ok && (await handlers["ai:status"](ev())).geminiModel === "gemini-nope", "a model name with spaces or symbols is refused");
    await handlers["ai:setProvider"](ev(), { geminiModel: "gemini-4-neon" });
    fs.writeFileSync(path.join(DATA, "ai-key-gemini.bin"), enc("AIzaSy" + "h".repeat(33))); require("../electron/ai.js")._test.reset();
    r = await handlers["ai:ask"](ev(), "g3", "hi");
    ok(!r.ok && r.code === "bad_key" && /Gemini didn't accept the API key/.test(r.message) && last.body.model === "gemini-4-neon", "a key Gemini refuses says so in plain words (and the chosen model is kept)");

    // ChatGPT (OpenAI), with its own key and model
    r = await handlers["ai:setProvider"](ev(), { provider: "openai" });
    ok(r.ok && r.provider === "openai" && r.name === "ChatGPT" && !r.on && r.model === "gpt-6.3-astra", "choosing ChatGPT with no key leaves AI off, with OpenAI's flagship model by default");
    r = await handlers["ai:setKey"](ev(), KEY, "openai");
    ok(!r.ok && /OpenAI API key/.test(r.message), "a Claude key isn't taken as an OpenAI key");
    r = await handlers["ai:setKey"](ev(), OKEY, "openai");
    ok(r.ok && r.on && r.hint === "…oooo" && r.keys.gemini.hasKey, "the OpenAI key is saved, and the Gemini key is still there");
    const os2 = [];
    r = await handlers["ai:ask"](ev(os2), "o1", "Set up a switch");
    ok(r.ok && r.text === "## Step 1: Name it\n```\nhostname SW1\n```" && os2.length === 2, "ChatGPT's answer streams to the page and comes back whole");
    ok(last.url === "/openai/v1/responses" && last.key === OKEY && last.body.model === "gpt-6.3-astra" && last.body.stream === true && last.body.store === false && last.body.input === "Set up a switch" && /network engineer/.test(last.body.instructions),
      "ChatGPT is asked with a Bearer key, the chosen model, streaming, not stored, with NetConfig's instructions");
    await handlers["ai:setProvider"](ev(), { openaiModel: "gpt-fail" });
    r = await handlers["ai:ask"](ev(), "o2", "hi");
    ok(!r.ok && /ChatGPT couldn't answer: The model broke/.test(r.message), "a failed answer from ChatGPT says why");
    await handlers["ai:setProvider"](ev(), { openaiModel: "gpt-6-luna" });
    require("../electron/ai.js")._test.reset();
    s = await handlers["ai:status"](ev());
    ok(s.provider === "openai" && s.openaiModel === "gpt-6-luna" && s.geminiModel === "gemini-4-neon" && s.keys.openai.hasKey && s.keys.gemini.hasKey, "the choice, both models and both keys are kept after NetConfig restarts");
    fs.writeFileSync(path.join(DATA, "ai-key-openai.bin"), enc("sk-proj-" + "p".repeat(40))); require("../electron/ai.js")._test.reset();
    r = await handlers["ai:ask"](ev(), "o3", "hi");
    ok(!r.ok && r.code === "bad_key" && /ChatGPT didn't accept the API key/.test(r.message), "a key OpenAI refuses says so in plain words");
    r = await handlers["ai:setKey"](ev(), "", "openai");
    s = await handlers["ai:status"](ev());
    ok(r.ok && !s.on && !fs.existsSync(path.join(DATA, "ai-key-openai.bin")) && fs.existsSync(path.join(DATA, "ai-key-gemini.bin")), "Remove deletes only that AI's key");
    r = await handlers["ai:setProvider"](ev(), { provider: "skynet" });
    ok(r.ok && r.provider === "openai", "an unknown AI is ignored");

    require("../electron/ai.js").setup(() => false);
    s = await handlers["ai:status"](ev()); r = await handlers["ai:setKey"](ev(), KEY);
    ok(!s.on && !r.ok, "a page that isn't NetConfig can't read or set the key");
  } catch (e) { fail++; console.log("  ✗ " + (e && e.stack)); }
  srv.close(); console.log(fail ? `FAIL ${fail}` : "OK"); process.exit(fail ? 1 : 0);
});
