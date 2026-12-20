// NetConfig › AI Config: the AI behind the switch setup helper (owner, 20 Dec 2026: "my AI NetConfig configuration
// assistant is missing"; the AI chosen in Settings: "Both"). Two kinds, chosen in Settings › AI Config:
//   claude   Claude, asked with the person's own Anthropic API key. The key is kept on this computer only, encrypted
//            with the computer's own key store (Electron safeStorage), and never goes to the page.
//   ollama   a free model running in Ollama (https://ollama.com), on this computer or one on the network.
// The page asks, this file calls the AI and streams the answer back. With neither set up, the AI Config page shows
// NetConfig's own builder commands instead.
const { app, ipcMain, safeStorage } = require("electron");
const path = require("path");
const fs = require("fs");
const Anthropic = require("@anthropic-ai/sdk");
const AnthropicClient = Anthropic.default || Anthropic;

const MODEL = "claude-opus-5-5";
const FILE = () => path.join(app.getPath("userData"), "ai-key.bin");
const PREFS = () => path.join(app.getPath("userData"), "ai.json");
const OLLAMA = "http://127.0.0.1:11434";
const SYSTEM = "You are a senior network engineer inside NetConfig, a desktop app for configuring network switches, routers and firewalls of every brand. You help IT staff, many with no experience of network devices, set them up safely. Answer in Markdown as asked, and never invent a command.";

let key = null;
function readKey() {
  if (key !== null) return key;
  try {
    const raw = fs.readFileSync(FILE());
    key = safeStorage.isEncryptionAvailable() ? safeStorage.decryptString(raw) : raw.toString("utf8");
  } catch (e) { key = ""; }
  return key;
}
function writeKey(k) {
  key = k || "";
  if (!key) { try { fs.unlinkSync(FILE()); } catch (e) {} return; }
  const data = safeStorage.isEncryptionAvailable() ? safeStorage.encryptString(key) : Buffer.from(key, "utf8");
  fs.writeFileSync(FILE(), data, { mode: 0o600 });
}
const hint = (k) => (k ? `…${k.slice(-4)}` : "");

// Which AI, and the Ollama address and model: { provider, ollamaUrl, ollamaModel }.
let prefs = null;
function readPrefs() {
  if (prefs) return prefs;
  try { prefs = JSON.parse(fs.readFileSync(PREFS(), "utf8")); } catch (e) { prefs = {}; }
  prefs = { provider: prefs.provider === "ollama" ? "ollama" : "claude", ollamaUrl: prefs.ollamaUrl || OLLAMA, ollamaModel: prefs.ollamaModel || "" };
  return prefs;
}
const cleanUrl = (u) => { try { const x = new URL(String(u || "").trim() || OLLAMA); return /^https?:$/.test(x.protocol) ? x.origin : null; } catch (e) { return null; } };
function status() {
  const p = readPrefs(), k = readKey();
  const on = p.provider === "ollama" ? !!p.ollamaModel : !!k;
  return { on, provider: p.provider, hint: hint(k), hasKey: !!k, model: p.provider === "ollama" ? p.ollamaModel : MODEL, ollamaUrl: p.ollamaUrl, ollamaModel: p.ollamaModel };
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

// What went wrong, in words the page shows as they are.
function why(e) {
  if (e instanceof AnthropicClient.AuthenticationError) return { code: "bad_key", message: "Claude didn't accept the API key. Check it in Settings › AI Config." };
  if (e instanceof AnthropicClient.PermissionDeniedError) return { code: "denied", message: "This API key isn't allowed to use Claude. Check the key's workspace in the Claude Console." };
  if (e instanceof AnthropicClient.RateLimitError) return { code: "rate_limited", message: "Claude is busy or the key's limit is reached. Try again in a minute." };
  if (e instanceof AnthropicClient.APIConnectionError) return { code: "offline", message: "NetConfig couldn't reach Claude. Check the internet connection." };
  if (e instanceof AnthropicClient.APIError) return { code: "api", message: `Claude couldn't answer (${e.status || "error"}). Try again.` };
  return { code: "error", message: (e && e.message) || "Claude couldn't answer." };
}

const running = new Map();   // request id -> stream, so the page can stop one

function setup(fromApp) {
  ipcMain.handle("ai:status", (e) => (fromApp(e) ? status() : { on: false }));
  ipcMain.handle("ai:setProvider", (e, o) => {
    if (!fromApp(e)) return { ok: false };
    o = o || {}; const p = readPrefs(), url = o.ollamaUrl === undefined ? p.ollamaUrl : cleanUrl(o.ollamaUrl);
    if (!url) return { ok: false, message: "That isn't a web address (for example http://127.0.0.1:11434)." };
    prefs = { provider: o.provider === "ollama" ? "ollama" : o.provider === "claude" ? "claude" : p.provider, ollamaUrl: url, ollamaModel: o.ollamaModel === undefined ? p.ollamaModel : String(o.ollamaModel || "").slice(0, 200) };
    fs.writeFileSync(PREFS(), JSON.stringify(prefs)); return { ok: true, ...status() };
  });
  ipcMain.handle("ai:ollamaModels", (e, url) => (fromApp(e) ? ollamaModels(url) : { ok: false }));
  ipcMain.handle("ai:setKey", (e, k) => {
    if (!fromApp(e)) return { ok: false };
    k = String(k || "").trim();
    if (k && !/^sk-ant-[A-Za-z0-9_\-]{20,}$/.test(k)) return { ok: false, message: "That doesn't look like an Anthropic API key (it starts with sk-ant-)." };
    writeKey(k); return { ok: true, ...status() };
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
  ipcMain.handle("ai:stop", (e, id) => { const s = running.get(id); if (s) s.abort(); return { ok: true }; });
}

module.exports = { setup, _test: { reset: () => { key = null; prefs = null; } } };
