// The AI behind AI Config. In the desktop app it is Claude, asked with the person's own Anthropic API key, or a free
// model in Ollama, as chosen in Settings › AI Config (electron/ai.js); the page never sees the key. Opened as a plain page there is no AI, and the
// AI Config page gives the commands NetConfig's own builder knows instead. The tests stand one in with window.__SAMPLE.
import { desktop } from "./desktop";
import { bump } from "./live";

export const AI = { on: false, provider: "claude", hint: "", hasKey: false, model: "", ollamaUrl: "http://127.0.0.1:11434", ollamaModel: "", checked: false };
const sample = (): any => { try { const w: any = window; return typeof w.__SAMPLE === "function" ? w.__SAMPLE : null; } catch (e) { return null; } };
const bridge = () => { const d = desktop(); return d && d.ai ? d.ai : null; };

const put = (s: any) => { if (!s) return; AI.on = !!s.on; AI.provider = s.provider === "ollama" ? "ollama" : "claude"; AI.hint = s.hint || ""; AI.hasKey = !!s.hasKey;
  AI.model = s.model || ""; AI.ollamaUrl = s.ollamaUrl || AI.ollamaUrl; AI.ollamaModel = s.ollamaModel || ""; };
// Who answers, for the page's words: Claude, or the Ollama model's name.
export const aiName = () => !sample() && AI.provider === "ollama" ? (AI.ollamaModel ? AI.ollamaModel.replace(/:latest$/, "") : "the AI") : "Claude";
// Ask the desktop app whether a key is set (at start, and after Settings changes it).
export async function refreshAi() {
  const b = bridge();
  if (b) { try { put(await b.status()); } catch (e) { AI.on = false; } }
  AI.checked = true; bump();
}
export const aiAvailable = () => !!(bridge() || sample());    // this copy of NetConfig can use AI once a key is set
export const aiReady = () => !!sample() || AI.on;
export const aiWhyNot = () => !bridge() ? "AI needs the NetConfig desktop app."
  : AI.provider === "ollama" ? "Choose an Ollama model in Settings › AI Config to get AI answers." : "Add your Claude API key in Settings › AI Config, or choose a free local model, to get AI answers.";

export async function setAiKey(k: string): Promise<{ ok: boolean; message?: string }> {
  const b = bridge(); if (!b) return { ok: false, message: aiWhyNot() };
  const r = await b.setKey(k); await refreshAi(); return r || { ok: false };
}

export async function setAiProvider(o: { provider?: string; ollamaUrl?: string; ollamaModel?: string }): Promise<{ ok: boolean; message?: string }> {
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
  if (!r || !r.ok) { if (r && (r.code === "no_key" || r.code === "bad_key")) refreshAi(); throw { code: (r && r.code) || "error", message: (r && r.message) || "Claude couldn't answer." }; }
  return r.text;
}
export const stopAi = () => { const b = bridge(); if (b) b.stop(); };

if (typeof window !== "undefined") refreshAi();
