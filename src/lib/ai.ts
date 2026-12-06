// The AI assistant needs a model to ask. The desktop app has none (no paid service), so the AI Config page gives the
// commands NetConfig's own builder knows instead. The tests stand one in with window.__SAMPLE (lib/live.ts).
import { S } from "./live";
export const aiReady = () => typeof S.sample === "function";
export const aiWhyNot = () => "AI isn't available in the NetConfig desktop app.";
