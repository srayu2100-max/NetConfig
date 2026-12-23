// NetConfig › AI Config: the AI behind the switch setup helper and every other "ask AI" in NetConfig (owner, 20 Dec 2026:
// "my AI NetConfig configuration assistant is missing"; "seting can have option connet AI with goodle gimini, chat GPT,
// cloud"). One of four, chosen in Settings › AI Config:
//   claude   Claude, asked with the person's own Anthropic API key.
//   gemini   Google Gemini, asked with the person's own Gemini API key (Google AI Studio), Interactions API.
//   openai   ChatGPT's models, asked with the person's own OpenAI API key, Responses API.
//   ollama   a free model running in Ollama (https://ollama.com), on this computer or one on the network.
// Each key is kept on this computer only, in its own file, encrypted with the computer's own key store (Electron
// safeStorage), and never goes to the page: only its last four characters. The page asks, this file calls the AI and
// streams the answer back. With none set up, the AI Config page shows NetConfig's own builder commands instead.
const { app, ipcMain, safeStorage } = require("electron");
const path = require("path");
const fs = require("fs");
const Anthropic = require("@anthropic-ai/sdk");
const AnthropicClient = Anthropic.default || Anthropic;

const MODEL = "claude-opus-5-5";
// The models offered in Settings for Gemini and ChatGPT, best first (Google's and OpenAI's model pages, Dec 2026). The
// first is the default; Settings can also take any other model id the key can use.
const GEMINI_MODELS = ["gemini-4-carbon", "gemini-4-neon", "gemini-helium"];
const OPENAI_MODELS = ["gpt-6.3-astra", "gpt-6.2-sol", "gpt-6-luna"];
const GEMINI = () => (process.env.GEMINI_BASE_URL || "https://generativelanguage.googleapis.com").replace(/\/+$/, "");
const OPENAI = () => (process.env.OPENAI_BASE_URL || "https://api.openai.com/v1").replace(/\/+$/, "");
const NAME = { claude: "Claude", gemini: "Gemini", openai: "ChatGPT", ollama: "Ollama" };
const KEYED = ["claude", "gemini", "openai"];
const FILES = { claude: "ai-key.bin", gemini: "ai-key-gemini.bin", openai: "ai-key-openai.bin" };
const FILE = (p = "claude") => path.join(app.getPath("userData"), FILES[p]);
const PREFS = () => path.join(app.getPath("userData"), "ai.json");
const OLLAMA = "http://127.0.0.1:11434";
const SYSTEM = "You are a senior network engineer inside NetConfig, a desktop app for configuring network switches, routers and firewalls of every brand. You help IT staff, many with no experience of network devices, set them up safely. Answer in Markdown as asked, and never invent a command.";

let keys = {};   // provider -> key, read once
function readKey(p = "claude") {
  if (keys[p] !== undefined) return keys[p];
  try {
    const raw = fs.readFileSync(FILE(p));
    keys[p] = safeStorage.isEncryptionAvailable() ? safeStorage.decryptString(raw) : raw.toString("utf8");
  } catch (e) { keys[p] = ""; }
  return keys[p];
}
function writeKey(k, p = "claude") {
  keys[p] = k || "";
  if (!keys[p]) { try { fs.unlinkSync(FILE(p)); } catch (e) {} return; }
  const data = safeStorage.isEncryptionAvailable() ? safeStorage.encryptString(keys[p]) : Buffer.from(keys[p], "utf8");
  fs.writeFileSync(FILE(p), data, { mode: 0o600 });
}
// What each key looks like, and what to say when a pasted value isn't one.
function badKey(k, p) {
  if (p === "claude") return /^sk-ant-[A-Za-z0-9_\-]{20,}$/.test(k) ? "" : "That doesn't look like an Anthropic API key (it starts with sk-ant-).";
  if (p === "openai") return /^sk-(?!ant-)[A-Za-z0-9_\-]{20,}$/.test(k) ? "" : "That doesn't look like an OpenAI API key (it starts with sk-).";
  return /^[A-Za-z0-9_\-.]{30,}$/.test(k) && !/^sk-/.test(k) ? "" : "That doesn't look like a Gemini API key (copy it from Google AI Studio › Get API key; it often starts with AIza).";
}
const hint = (k) => (k ? `…${k.slice(-4)}` : "");

// Which AI, and each one's model: { provider, ollamaUrl, ollamaModel, geminiModel, openaiModel }.
const PROVIDERS = ["claude", "gemini", "openai", "ollama"];
const cleanModel = (m, def) => { m = String(m || "").trim().slice(0, 120); return /^[A-Za-z0-9][A-Za-z0-9._:\-\/]*$/.test(m) ? m : def; };
let prefs = null;
function readPrefs() {
  if (prefs) return prefs;
  try { prefs = JSON.parse(fs.readFileSync(PREFS(), "utf8")); } catch (e) { prefs = {}; }
  prefs = { provider: PROVIDERS.includes(prefs.provider) ? prefs.provider : "claude", ollamaUrl: prefs.ollamaUrl || OLLAMA, ollamaModel: prefs.ollamaModel || "",
    geminiModel: cleanModel(prefs.geminiModel, GEMINI_MODELS[0]), openaiModel: cleanModel(prefs.openaiModel, OPENAI_MODELS[0]) };
  return prefs;
}
const cleanUrl = (u) => { try { const x = new URL(String(u || "").trim() || OLLAMA); return /^https?:$/.test(x.protocol) ? x.origin : null; } catch (e) { return null; } };
const modelOf = (p) => ({ claude: MODEL, gemini: p.geminiModel, openai: p.openaiModel, ollama: p.ollamaModel })[p.provider];
// hint and hasKey are the chosen AI's key (none for Ollama); keys has every key's state.
function status() {
  const p = readPrefs(), all = Object.fromEntries(KEYED.map((x) => { const k = readKey(x); return [x, { hasKey: !!k, hint: hint(k) }]; }));
  const mine = all[p.provider] || { hasKey: false, hint: "" };
  const on = p.provider === "ollama" ? !!p.ollamaModel : mine.hasKey;
  return { on, provider: p.provider, name: NAME[p.provider], hint: mine.hint, hasKey: mine.hasKey, keys: all, model: modelOf(p), ollamaUrl: p.ollamaUrl, ollamaModel: p.ollamaModel,
    geminiModel: p.geminiModel, openaiModel: p.openaiModel, geminiModels: GEMINI_MODELS, openaiModels: OPENAI_MODELS };
}

// Ollama: the models installed there, and one answer streamed from its chat API (one JSON object per line).
async function ollamaModels(url) {
  const base = cleanUrl(url); if (!base) return { ok: false, message: "That isn't a web address (for example http://127.0.0.1:11434)." };
  try {
    const r = await fetch(`${base}/api/tags`, { signal: AbortSignal.timeout(5000) });
    if (!r.ok) return { ok: false, message: `Ollama answered ${r.status}.` };
    const j = await r.json(), models = (j.models || []).map((m) => m.name).filter(Boolean);
    return models.length ? { ok: true, models } : { ok: false, message: "Ollama has no models yet. Install one first, for example: ollama pull qwen3" };
  } catch (e) { return { ok: false, message: `NetConfig couldn't reach Ollama at ${base}. Is Ollama installed and running?` }; }
}
async function askOllama(p, prompt, onText, signal) {
  const r = await fetch(`${p.ollamaUrl}/api/chat`, { method: "POST", signal, headers: { "content-type": "application/json" },
    body: JSON.stringify({ model: p.ollamaModel, stream: true, messages: [{ role: "system", content: SYSTEM }, { role: "user", content: prompt }] }) });
  if (!r.ok) { let m = ""; try { m = (await r.json()).error || ""; } catch (e) {} throw { code: "ollama", message: `Ollama couldn't answer${m ? `: ${m}` : ` (${r.status})`}.` }; }
  let text = "", buf = "";
  const dec = new TextDecoder();
  for await (const chunk of r.body) {
    buf += dec.decode(chunk, { stream: true });
    let i; while ((i = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1); if (!line) continue;
      let j; try { j = JSON.parse(line); } catch (e) { continue; }
      if (j.error) throw { code: "ollama", message: `Ollama couldn't answer: ${j.error}` };
      if (j.message && j.message.content) { text += j.message.content; onText(text); }
    }
  }
  return text;
}

// Server-sent events: each event's JSON data, in order. The last line of a stream may end without a blank line.
async function* sse(body) {
  const dec = new TextDecoder(); let buf = "", data = [];
  const flush = function* () { if (!data.length) return; const d = data.join("\n"); data = []; if (d === "[DONE]") return; try { yield JSON.parse(d); } catch (e) {} };
  for await (const chunk of body) {
    buf += dec.decode(chunk, { stream: true });
    let i; while ((i = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, i).replace(/\r$/, ""); buf = buf.slice(i + 1);
      if (!line) { yield* flush(); continue; }
      if (line.startsWith("data:")) data.push(line.slice(5).replace(/^ /, ""));
    }
  }
  if (buf.startsWith("data:")) data.push(buf.slice(5).replace(/^ /, ""));
  yield* flush();
}
// An error answer from Gemini or OpenAI, in plain words: { code, message }.
async function httpWhy(r, who, place) {
  let m = ""; try { const j = await r.json(); m = (j.error && (j.error.message || j.error)) || j.message || ""; } catch (e) {}
  m = String(m || "").slice(0, 300);
  if (r.status === 401 || r.status === 403 || /api.?key/i.test(m) && r.status === 400) return { code: "bad_key", message: `${who} didn't accept the API key. Check it in Settings › AI Config.${m ? ` (${m})` : ""}` };
  if (r.status === 404) return { code: "model", message: `${who} doesn't know that model, or this key can't use it. Choose another model in Settings › AI Config.${m ? ` (${m})` : ""}` };
  if (r.status === 429) return { code: "rate_limited", message: `${who} is busy or the key's limit or credit is used up. Try again in a minute, or check the key's billing at ${place}.` };
  return { code: "api", message: `${who} couldn't answer (${r.status}${m ? `: ${m}` : ""}). Try again.` };
}
// Gemini (Interactions API): one answer, streamed as step.delta events with text deltas.
async function askGemini(p, k, prompt, onText, signal) {
  const r = await fetch(`${GEMINI()}/v1beta/interactions?alt=sse`, { method: "POST", signal,
    headers: { "content-type": "application/json", "x-goog-api-key": k, "api-revision": "2026-05-20" },
    body: JSON.stringify({ model: p.geminiModel, system_instruction: SYSTEM, input: prompt, stream: true, store: false }) });
  if (!r.ok) throw await httpWhy(r, "Gemini", "aistudio.google.com");
  let text = "", done = false;
  for await (const j of sse(r.body)) {
    const t = j.event_type || j.type;
    if (t === "step.delta" && j.delta && j.delta.type === "text" && j.delta.text) { text += j.delta.text; onText(text); }
    else if (t === "error") throw { code: "api", message: `Gemini couldn't answer: ${(j.error && j.error.message) || "error"}.` };
    else if (t === "interaction.completed") done = true;
    else if (t === "interaction.status_update" && /fail|cancel/i.test(j.status || "")) throw { code: "api", message: `Gemini couldn't answer (${j.status}).` };
  }
  if (!done && !text) throw { code: "api", message: "Gemini stopped before answering. Try again." };
  return text;
}
// ChatGPT's models (OpenAI Responses API): one answer, streamed as response.output_text.delta events.
async function askOpenai(p, k, prompt, onText, signal) {
  const r = await fetch(`${OPENAI()}/responses`, { method: "POST", signal,
    headers: { "content-type": "application/json", authorization: `Bearer ${k}` },
    body: JSON.stringify({ model: p.openaiModel, instructions: SYSTEM, input: prompt, stream: true, store: false }) });
  if (!r.ok) throw await httpWhy(r, "ChatGPT", "platform.openai.com");
  let text = "", done = false;
  for await (const j of sse(r.body)) {
    if (j.type === "response.output_text.delta" && j.delta) { text += j.delta; onText(text); }
    else if (j.type === "response.completed") done = true;
    else if (j.type === "response.incomplete") done = true;
    else if (j.type === "response.failed") throw { code: "api", message: `ChatGPT couldn't answer: ${(j.response && j.response.error && j.response.error.message) || "it failed"}.` };
    else if (j.type === "error") throw { code: "api", message: `ChatGPT couldn't answer: ${j.message || (j.error && j.error.message) || "error"}.` };
  }
  if (!done && !text) throw { code: "api", message: "ChatGPT stopped before answering. Try again." };
  return text;
}

// What went wrong, in words the page shows as they are.
function why(e) {
  if (e instanceof AnthropicClient.AuthenticationError) return { code: "bad_key", message: "Claude didn't accept the API key. Check it in Settings › AI Config." };
  if (e instanceof AnthropicClient.PermissionDeniedError) return { code: "denied", message: "This API key isn't allowed to use Claude. Check the key's workspace in the Claude Console." };
  if (e instanceof AnthropicClient.RateLimitError) return { code: "rate_limited", message: "Claude is busy or the key's limit is reached. Try again in a minute." };
  if (e instanceof AnthropicClient.APIConnectionError) return { code: "offline", message: "NetConfig couldn't reach Claude. Check the internet connection." };
  if (e instanceof AnthropicClient.APIError) return { code: "api", message: `Claude couldn't answer (${e.status || "error"}). Try again.` };
  return { code: "error", message: (e && e.message) || "Claude couldn't answer." };
}

// One short answer for autocomplete in the terminal (src/netconfig/suggest.ts): it has to be there while the person types, so
// Claude is asked with its small, fast model, without thinking. The other AIs use the model chosen in Settings.
const QUICK = "claude-haiku-5-5";
let quickNow = null;
async function quick(prompt) {
  if (quickNow) quickNow.abort();
  const ac = quickNow = new AbortController(), late = setTimeout(() => ac.abort(), 8000), p = readPrefs(), none = () => {};
  try {
    if (p.provider === "ollama") return p.ollamaModel ? { ok: true, text: await askOllama(p, prompt, none, ac.signal) } : { ok: false, code: "no_key" };
    const k = readKey(p.provider); if (!k) return { ok: false, code: "no_key" };
    if (p.provider !== "claude") return { ok: true, text: await (p.provider === "gemini" ? askGemini : askOpenai)(p, k, prompt, none, ac.signal) };
    const m = await new AnthropicClient({ apiKey: k, maxRetries: 0 }).messages.create({ model: QUICK, max_tokens: 200, thinking: { type: "disabled" }, output_config: { effort: "low" }, system: SYSTEM,
      messages: [{ role: "user", content: prompt }] }, { signal: ac.signal });
    return m.stop_reason === "end_turn" ? { ok: true, text: m.content.filter((b) => b.type === "text").map((b) => b.text).join("") } : { ok: false, code: m.stop_reason };
  } catch (err) { return ac.signal.aborted ? { ok: false, code: "stopped" } : { ok: false, ...(p.provider === "claude" ? why(err) : { code: (err && err.code) || "offline", message: (err && err.message) || "" }) }; }
  finally { clearTimeout(late); if (quickNow === ac) quickNow = null; }
}

const running = new Map();   // request id -> stream, so the page can stop one

function setup(fromApp) {
  ipcMain.handle("ai:status", (e) => (fromApp(e) ? status() : { on: false }));
  ipcMain.handle("ai:setProvider", (e, o) => {
    if (!fromApp(e)) return { ok: false };
    o = o || {}; const p = readPrefs(), url = o.ollamaUrl === undefined ? p.ollamaUrl : cleanUrl(o.ollamaUrl);
    if (!url) return { ok: false, message: "That isn't a web address (for example http://127.0.0.1:11434)." };
    prefs = { provider: PROVIDERS.includes(o.provider) ? o.provider : p.provider, ollamaUrl: url, ollamaModel: o.ollamaModel === undefined ? p.ollamaModel : String(o.ollamaModel || "").slice(0, 200),
      geminiModel: o.geminiModel === undefined ? p.geminiModel : cleanModel(o.geminiModel, ""), openaiModel: o.openaiModel === undefined ? p.openaiModel : cleanModel(o.openaiModel, "") };
    if (!prefs.geminiModel || !prefs.openaiModel) { prefs = p; return { ok: false, message: "That isn't a model name (for example gemini-4-carbon or gpt-6.3-astra)." }; }
    fs.writeFileSync(PREFS(), JSON.stringify(prefs)); return { ok: true, ...status() };
  });
  ipcMain.handle("ai:ollamaModels", (e, url) => (fromApp(e) ? ollamaModels(url) : { ok: false }));
  // setKey(key, provider): provider is claude (the default, as before), gemini or openai. An empty key removes it.
  ipcMain.handle("ai:setKey", (e, k, prov) => {
    if (!fromApp(e)) return { ok: false };
    const p = KEYED.includes(prov) ? prov : "claude";
    k = String(k || "").trim();
    const bad = k && badKey(k, p); if (bad) return { ok: false, message: bad };
    writeKey(k, p); return { ok: true, ...status() };
  });
  ipcMain.handle("ai:ask", async (e, id, prompt) => {
    if (!fromApp(e)) return { ok: false };
    const send = (t) => { if (!e.sender.isDestroyed()) e.sender.send("ai:text", id, t); };
    const p = readPrefs();
    if (p.provider === "ollama") {
      if (!p.ollamaModel) return { ok: false, code: "no_key", message: "Choose an Ollama model in Settings › AI Config to use AI." };
      const ac = new AbortController(); running.set(id, ac);
      try { return { ok: true, text: await askOllama(p, String(prompt || ""), send, ac.signal) }; }
      catch (err) { if (ac.signal.aborted) return { ok: false, code: "stopped", message: "Stopped." };
        return { ok: false, code: (err && err.code) || "offline", message: (err && err.code && err.message) || `NetConfig couldn't reach Ollama at ${p.ollamaUrl}. Is Ollama running?` }; }
      finally { running.delete(id); }
    }
    if (p.provider === "gemini" || p.provider === "openai") {
      const who = NAME[p.provider], k = readKey(p.provider);
      if (!k) return { ok: false, code: "no_key", message: `Add your ${p.provider === "gemini" ? "Gemini" : "OpenAI"} API key in Settings › AI Config to use ${who}.` };
      const ac = new AbortController(); running.set(id, ac);
      try { return { ok: true, text: await (p.provider === "gemini" ? askGemini : askOpenai)(p, k, String(prompt || "").slice(0, 60000), send, ac.signal) }; }
      catch (err) { if (ac.signal.aborted) return { ok: false, code: "stopped", message: "Stopped." };
        return { ok: false, code: (err && err.code) || "offline", message: (err && err.code && err.message) || `NetConfig couldn't reach ${who}. Check the internet connection.` }; }
      finally { running.delete(id); }
    }
    const k = readKey();
    if (!k) return { ok: false, code: "no_key", message: "Add your Claude API key in Settings › AI Config to use AI." };
    const client = new AnthropicClient({ apiKey: k });
    try {
      // Server-side fallback: if Claude declines a request, the API runs it again on a fallback model by itself.
      const stream = client.beta.messages.stream({
        model: MODEL, max_tokens: 64000, betas: ["server-side-fallback-2026-07-01"], fallbacks: "default",
        output_config: { effort: "medium" }, system: SYSTEM,
        messages: [{ role: "user", content: String(prompt || "").slice(0, 60000) }],
      });
      running.set(id, stream); stream.on("error", () => {});
      let text = "";
      stream.on("text", (d) => { text += d; send(text); });
      const msg = await stream.finalMessage();
      if (msg.stop_reason === "refusal") return { ok: false, code: "refusal", message: "Claude declined to answer this one. Try saying the job another way." };
      const out = msg.content.filter((b) => b.type === "text").map((b) => b.text).join("");
      return { ok: true, text: out || text };
    } catch (err) {
      if (err instanceof AnthropicClient.APIUserAbortError) return { ok: false, code: "stopped", message: "Stopped." };
      return { ok: false, ...why(err) };
    } finally { running.delete(id); }
  });
  ipcMain.handle("ai:quick", (e, prompt) => (fromApp(e) ? quick(String(prompt || "").slice(0, 8000)) : { ok: false }));
  ipcMain.handle("ai:stop", (e, id) => { const s = running.get(id); if (s) s.abort(); return { ok: true }; });
}

module.exports = { setup, _test: { reset: () => { keys = {}; prefs = null; } } };
