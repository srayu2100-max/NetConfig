// The AI behind AI Config and every other "ask AI" in NetConfig. In the desktop app it is Claude, Google Gemini or
// ChatGPT, each asked with the person's own API key, or a free model in Ollama, as chosen in Settings › AI Config
// (electron/ai.js); the page never sees a key. Opened as a plain page there is no AI, and the
// AI Config page gives the commands NetConfig's own builder knows instead. The tests stand one in with window.__SAMPLE.
import { desktop } from "./desktop";
import { bump } from "./live";

export type AiProvider = "claude" | "gemini" | "openai" | "ollama";
export const AI_PROVIDERS: AiProvider[] = ["claude", "gemini", "openai", "ollama"];
const NAMES: Record<AiProvider, string> = { claude: "Claude", gemini: "Gemini", openai: "ChatGPT", ollama: "Ollama" };
const noKey = { hasKey: false, hint: "" };
export const AI = { on: false, provider: "claude" as AiProvider, hint: "", hasKey: false, model: "", ollamaUrl: "http://127.0.0.1:11434", ollamaModel: "",
  keys: { claude: { ...noKey }, gemini: { ...noKey }, openai: { ...noKey } } as Record<string, { hasKey: boolean; hint: string }>,
  geminiModel: "", openaiModel: "", geminiModels: [] as string[], openaiModels: [] as string[], checked: false };
const sample = (): any => { try { const w: any = window; return typeof w.__SAMPLE === "function" ? w.__SAMPLE : null; } catch (e) { return null; } };
const bridge = () => { const d = desktop(); return d && d.ai ? d.ai : null; };

const put = (s: any) => { if (!s) return; AI.on = !!s.on; AI.provider = AI_PROVIDERS.includes(s.provider) ? s.provider : "claude"; AI.hint = s.hint || ""; AI.hasKey = !!s.hasKey;
  AI.model = s.model || ""; AI.ollamaUrl = s.ollamaUrl || AI.ollamaUrl; AI.ollamaModel = s.ollamaModel || "";
  // An older desktop app answers only the Claude key's state.
  AI.keys = s.keys || { claude: { hasKey: !!s.hasKey, hint: s.hint || "" }, gemini: { ...noKey }, openai: { ...noKey } };
  AI.geminiModel = s.geminiModel || ""; AI.openaiModel = s.openaiModel || ""; AI.geminiModels = s.geminiModels || []; AI.openaiModels = s.openaiModels || []; };
// Who answers, for the page's words: Claude, Gemini, ChatGPT, or the Ollama model's name.
export const providerName = (p: string) => NAMES[p as AiProvider] || "the AI";
export const aiName = () => sample() ? "Claude" : AI.provider === "ollama" ? (AI.ollamaModel ? AI.ollamaModel.replace(/:latest$/, "") : "the AI") : providerName(AI.provider);
// Whether the AI is a model the person runs themselves (Ollama), for words such as "small local models are often wrong".
export const aiLocal = () => !sample() && AI.provider === "ollama";
// Ask the desktop app whether a key is set (at start, and after Settings changes it).
export async function refreshAi() {
  const b = bridge();
  if (b) { try { put(await b.status()); } catch (e) { AI.on = false; } }
  AI.checked = true; bump();
}
export const aiAvailable = () => !!(bridge() || sample());    // this copy of NetConfig can use AI once a key is set
export const aiReady = () => !!sample() || AI.on;
export const aiWhyNot = () => !bridge() ? "AI needs the NetConfig desktop app."
  : AI.provider === "ollama" ? "Choose an Ollama model in Settings › AI Config to get AI answers."
  : AI.provider === "gemini" ? "Add your Gemini API key in Settings › AI Config, or choose another AI, to get AI answers."
  : AI.provider === "openai" ? "Add your OpenAI API key in Settings › AI Config, or choose another AI, to get AI answers."
  : "Add your Claude API key in Settings › AI Config, or choose Gemini, ChatGPT or a free local model, to get AI answers.";

// Save (or, with "", remove) the API key of Claude (the default), Gemini or ChatGPT.
export async function setAiKey(k: string, provider: "claude" | "gemini" | "openai" = "claude"): Promise<{ ok: boolean; message?: string }> {
  const b = bridge(); if (!b) return { ok: false, message: aiWhyNot() };
  const r = await b.setKey(k, provider); await refreshAi(); return r || { ok: false };
}

export async function setAiProvider(o: { provider?: AiProvider; ollamaUrl?: string; ollamaModel?: string; geminiModel?: string; openaiModel?: string }): Promise<{ ok: boolean; message?: string }> {
  const b = bridge(); if (!b) return { ok: false, message: aiWhyNot() };
  const r = await b.setProvider(o); await refreshAi(); return r || { ok: false };
}
export async function listOllamaModels(url: string): Promise<{ ok: boolean; models?: string[]; message?: string }> {
  const b = bridge(); if (!b) return { ok: false, message: aiWhyNot() };
  return (await b.ollamaModels(url)) || { ok: false };
}

// Ask the AI: answers the text; onText gets the answer so far while it is written. Throws { code, message }.
export async function askAi(prompt: string, onText?: (t: string) => void): Promise<string> {
  const s = sample();
  if (s) { const r = await s(prompt, { onText: ({ text }) => onText && onText(text) }); return r.text; }
  const b = bridge(); if (!b) throw { code: "no_ai", message: aiWhyNot() };
  const r = await b.ask(prompt, onText);
  if (!r || !r.ok) { if (r && (r.code === "no_key" || r.code === "bad_key")) refreshAi(); throw { code: (r && r.code) || "error", message: (r && r.message) || `${aiName()} couldn't answer.` }; }
  return r.text;
}
// One short answer for autocomplete; throws when there is none.
export async function quickAi(prompt: string): Promise<string> {
  const s = sample(); if (s) return (await s(prompt, { onText: () => {} })).text;
  const b = bridge(); if (!b || !b.quick) throw { code: "no_ai", message: aiWhyNot() };
  const r = await b.quick(prompt); if (!r || !r.ok) throw { code: (r && r.code) || "error", message: (r && r.message) || "" };
  return r.text;
}
export const stopAi = () => { const b = bridge(); if (b) b.stop(); };

if (typeof window !== "undefined") refreshAi();
