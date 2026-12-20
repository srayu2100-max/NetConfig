// NetConfig › AI Config, the switch setup assistant (owner, 4 Dec 2026: "not look good … not useful … help the IT with
// no work experience configure network switches of all brands"; 20 Dec 2026: "my AI NetConfig configuration assistant
// is missing"). With Claude: job buttons in plain words, the details you know, the answer laid out as numbered steps
// with Copy and Send to console, and a follow-up for an error the switch printed. Without AI (no key, or a plain page):
// NetConfig's own commands for a device it knows, and a device it doesn't know points to the Setup guide.
import { chromium } from "playwright"; import { APP } from "./_serve.mjs"; import fs from "fs"; import { SEED } from "./seed.mjs";
const DIR = import.meta.dirname;
const errors = [], ok = (m) => console.log("  ✓ " + m), bad = (m) => { errors.push(m); console.log("  ✗ " + m); };
const b = await chromium.launch({ executablePath: process.env.CHROME });
const ANSWER = "## Before you start\n- Plug in the **console cable** and log in.\n```\nshow running-config\n```\n## Step 1: Name the switch\nGives it a name you can recognise.\n```\nconfigure terminal\nhostname SW-LOBBY-1\n```\n## Step 2: Make the VLANs\n```\nvlan 10\n name STAFF\n```\n## Check it worked\n```\nshow vlan brief\n```\n## If something goes wrong\n- Type `no vlan 10` to undo.";
const open = async (withAi) => {
  const p = await (await b.newContext({ permissions: ["clipboard-read", "clipboard-write"], viewport: { width: 1600, height: 950 } })).newPage();
  await p.route(/cdnjs|jsdelivr|fonts\.(googleapis|gstatic)/, r => r.abort());
  await p.addInitScript(`window.__SEED=${JSON.stringify(SEED)};window.__EDIT=true;window.__UID="uid-admin";` + (withAi ? `window.__SAMPLE=async (input, o) => { (window.__asks = window.__asks || []).push(input); const t = /They now say/.test(input) ? "## What it means\\nThe VLAN name has a space.\\n\`\`\`\\nvlan 20\\n name GUEST\\n\`\`\`" : ${JSON.stringify(ANSWER)}; o && o.onText && o.onText({ text: t }); return { text: t }; };` : "") + fs.readFileSync(`${DIR}/mock.js`, "utf8"));
  p.on("pageerror", e => bad("pageerror: " + e.message));
  await p.goto(APP); await p.waitForTimeout(2500);
  await p.click('[data-rib="more"]'); await p.click('#ncfMore [data-rib="ai"]'); await p.waitForTimeout(400);
  return p; };
const Wp = (p, ms = 300) => p.waitForTimeout(ms);

console.log("\nWith Claude");
const p = await open(true);
{ const n = await p.locator("#ncfAiQuick [data-task]").count(), on = await p.locator('#ncfAiQuick [aria-pressed="true"]').innerText();
  if (n >= 8 && /Set up a new switch/.test(on)) ok(`${n} jobs in plain words, "Set up a new switch" chosen first`); else bad(`quick ${n} ${on}`); }
await p.click('#ncfAiQuick [data-task="Trunk between two switches"]'); await Wp(p, 150);
if (await p.inputValue("#ncfAiTask") === "Trunk between two switches") ok("a job button chooses the same job in the full list"); else bad("quick → select");
await p.click("#ncfAiDetails"); await Wp(p, 150);
await p.fill('[data-field="hostname"]', "SW-LOBBY-1"); await p.fill('[data-field="vlans"]', "10 Staff, 20 Guest");
await p.click("#ncfAiGo"); await Wp(p, 600);
{ const q = (await p.evaluate(() => window.__asks || []))[0] || "";
  if (/Task: Trunk between two switches\./.test(q) && /Switch name: SW-LOBBY-1/.test(q) && /VLANs: 10 Staff, 20 Guest/.test(q) && /no experience/.test(q) && /## Step 1/.test(q)) ok("Claude gets the job, the details typed, the beginner level and the step layout to answer in"); else bad("prompt: " + q.slice(0, 300)); }
// 5 Dec 2026, "not accurate": Claude gets the device's facts and NetConfig's own commands for the job even when the
// device name was typed, the rules to keep every detail and finish the whole job, and the most careful model.
{ const q = (await p.evaluate(() => window.__asks || []))[0] || "";
  if (/Command family: Cisco IOS/.test(q) && /NetConfig's own command builder/.test(q) && /switchport mode trunk/.test(q) && /Never leave one out/.test(q) && /whole task/.test(q) && !/hotel|Laos/i.test(q)) ok("Claude gets the device facts, NetConfig's trunk commands as a reference and the accuracy rules"); else bad("grounding " + q.slice(0, 400)); }
{ const secs = await p.locator("#ncfAiOut section").count(), steps = await p.locator('#ncfAiOut section input[type="checkbox"]').count(), boxes = await p.locator('#ncfAiOut [data-send="main"]').count();
  if (secs === 5 && steps === 2 && boxes === 4) ok("the answer is laid out: 5 sections, 2 numbered steps to tick, each command box with Send to console"); else bad(`layout ${secs} ${steps} ${boxes}`); }
if (/Name the switch/.test(await p.locator("#ncfAiOut").innerText()) && !(await p.locator("#ncfAiOut").innerText()).includes("##")) ok("headings show as titles, not as Markdown signs"); else bad("markdown shown raw");
await p.evaluate(() => { window.__sentTo = []; });
await p.locator('#ncfAiOut [data-send="main"]').nth(1).click(); await Wp(p, 200);
if (/Connect a console cable session first/.test(await p.locator("#ncfNote").innerText().catch(() => ""))) ok("Send to console on one step says to connect the cable first when no console is open"); else bad("send note");
await p.locator('#ncfAiOut section input[type="checkbox"]').first().check(); await Wp(p, 100);
if (await p.locator('#ncfAiOut section input[type="checkbox"]').first().isChecked()) ok("a step can be ticked as done"); else bad("tick");
if (await p.locator("#ncfAiCopyAll").count()) ok("Copy all commands is offered"); else bad("copy all");
await p.screenshot({ path: "/tmp/ncai-answer.png" });
await p.fill("#ncfAiFollow", "% Invalid input detected at '^' marker."); await p.click("#ncfAiAsk"); await Wp(p, 600);
{ const q = (await p.evaluate(() => window.__asks || []))[1] || "", t = await p.locator('[data-follow="0"]').innerText().catch(() => "");
  if (/Invalid input detected/.test(q) && /hostname SW-LOBBY-1/.test(q) && /The VLAN name has a space/.test(t) && await p.locator('[data-send="f0"]').count() === 1) ok("pasting an error asks Claude with the earlier answer, and the reply has its own command box"); else bad("follow-up " + t.slice(0, 120)); }

{ const t = await p.locator("#ncfAi").innerText();
  if (!/AI needs|Add your Claude API key/.test(t) && await p.locator("#ncfAiNew").count()) ok("with AI there is no key hint, and the beginner tick is offered"); else bad("ai state"); }
await p.selectOption("#ncfAiTask", "__own"); await Wp(p, 150); await p.fill("#ncfAiTaskOwn", "Set up a guest SSID on the controller"); await p.click("#ncfAiGo"); await Wp(p, 500);
if (/Task: Set up a guest SSID on the controller\./.test((await p.evaluate(() => window.__asks || [])).at(-1) || "")) ok("a job typed in your own words is sent to Claude"); else bad("own task");
console.log("\nWithout AI");
{ const p = await open(false); const W = (ms = 300) => p.waitForTimeout(ms);
{ const n = await p.locator("#ncfAiQuick [data-task]").count(), on = await p.locator('#ncfAiQuick [aria-pressed="true"]').innerText();
  if (n >= 8 && /Set up a new switch/.test(on)) ok(`${n} jobs in plain words, "Set up a new switch" chosen first`); else bad(`quick ${n} ${on}`); }
await p.click('#ncfAiQuick [data-task="Trunk between two switches"]'); await W(150);
if (await p.inputValue("#ncfAiTask") === "Trunk between two switches") ok("a job button chooses the same job in the full list"); else bad("quick → select");
await p.click("#ncfAiDev"); await W(300); await p.fill("#ncfDevQ", "C9300-24P"); await W(300);
await p.locator("#ncfDevList [data-dev]").first().click(); await W(200);
await p.click("#ncfAiDetails"); await W(150);
await p.fill('[data-field="hostname"]', "SW-LOBBY-1"); await p.fill('[data-field="vlans"]', "10 Staff, 20 Guest, 30 POS");
await p.click("#ncfAiGo"); await W(400);
{ const t = await p.locator("#ncfAiOut").innerText(), steps = await p.locator('#ncfAiOut section input[type="checkbox"]').count(), boxes = await p.locator('#ncfAiOut [data-send="main"]').count();
  if (steps >= 2 && boxes === steps && /switchport mode trunk/.test(t) && /NetConfig's own builder/.test(t)) ok(`a Cisco trunk job gets ${steps} numbered steps of NetConfig's own commands, each with Send to console`); else bad(`steps ${steps} ${boxes}: ` + t.slice(0, 200));
  if (/30/.test(t) && !t.includes("##")) ok("the VLANs typed are used, and headings show as titles, not as Markdown signs"); else bad("details or markdown"); }
await p.locator('#ncfAiOut [data-send="main"]').first().click(); await W(200);
if (/Connect a console cable session first/.test(await p.locator("#ncfNote").innerText().catch(() => ""))) ok("Send to console says to connect the cable first when no console is open"); else bad("send note");
await p.locator('#ncfAiOut section input[type="checkbox"]').first().check(); await W(100);
if (await p.locator('#ncfAiOut section input[type="checkbox"]').first().isChecked()) ok("a step can be ticked as done"); else bad("tick");
if (await p.locator("#ncfAiCopyAll").count()) ok("Copy all commands is offered"); else bad("copy all");
await p.screenshot({ path: "/tmp/ncai-steps.png" });
// A device NetConfig has no commands for
await p.fill("#ncfAiDev", "Palo Alto Networks PA-410"); await p.click("#ncfAiGo"); await W(300);
if (await p.locator("#ncfAiNone").count() && !(await p.locator("#ncfAiOut section").count())) ok("a device without a builder says so and points to the Setup guide"); else bad("none");
{ const t = await p.locator("#ncfAi").innerText();
  if (/AI needs the NetConfig desktop app/.test(t) && !(await p.locator("#ncfAiMore").count()) && !/hotel/i.test(t)) ok("without AI the page says AI needs the desktop app, and offers no Ask Claude box"); else bad("no-AI words: " + t.slice(-300)); }
await p.keyboard.press("Escape"); await W(200); await p.click('[data-rib="settings"]'); await W(400);
if (/AI needs the NetConfig desktop app/.test(await p.locator("#ncfAiKey").innerText().catch(() => ""))) ok("Settings › AI Config says the key needs the desktop app"); else bad("settings ai box");
}

console.log("\nSettings › AI Config in the desktop app");
{ const p = await (await b.newContext({ viewport: { width: 1600, height: 950 } })).newPage(); const W = (ms = 300) => p.waitForTimeout(ms);
  await p.route(/cdnjs|jsdelivr|fonts\.(googleapis|gstatic)/, r => r.abort());
  // A stand-in for the desktop app's AI bridge (electron/ai.js is checked by scripts/test-ai.cjs).
  await p.addInitScript(`window.__SEED=${JSON.stringify(SEED)};window.__EDIT=true;window.__UID="uid-admin";
    (() => { const st = { provider: "claude", ollamaUrl: "http://127.0.0.1:11434", ollamaModel: "", geminiModel: "gemini-4-carbon", openaiModel: "gpt-6.3-astra",
        geminiModels: ["gemini-4-carbon", "gemini-4-neon", "gemini-helium"], openaiModels: ["gpt-6.3-astra", "gpt-6.2-sol", "gpt-6-luna"], keys: { claude: "", gemini: "", openai: "" } }; window.__aiCalls = [];
      const S = () => { const k = st.keys[st.provider] || "", keys = Object.fromEntries(Object.entries(st.keys).map(([p, v]) => [p, { hasKey: !!v, hint: v ? "…" + v.slice(-4) : "" }]));
        return { ...st, keys, hasKey: !!k, hint: k ? "…" + k.slice(-4) : "", on: st.provider === "ollama" ? !!st.ollamaModel : !!k, name: { claude: "Claude", gemini: "Gemini", openai: "ChatGPT", ollama: "Ollama" }[st.provider],
          model: { claude: "claude-opus-5-5", gemini: st.geminiModel, openai: st.openaiModel, ollama: st.ollamaModel }[st.provider] }; };
      window.netconfigDesktop = { ai: {
        status: async () => S(),
        setKey: async (k, p) => { window.__aiCalls.push(["key", k, p]); st.keys[p || "claude"] = k; return { ok: true, ...S() }; },
        setProvider: async (o) => { window.__aiCalls.push(["prov", o]); Object.assign(st, Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined))); return { ok: true, ...S() }; },
        ollamaModels: async () => ({ ok: true, models: ["qwen3:latest", "llama3.1:8b"] }),
        ask: async (q, onText) => { window.__aiCalls.push(["ask", st.provider]); const t = "## Step 1: Name it\\n\`\`\`\\nhostname SW1\\n\`\`\`"; onText && onText(t); return { ok: true, text: t }; },
        stop: async () => ({ ok: true }) } }; })();` + fs.readFileSync(`${DIR}/mock.js`, "utf8"));
  p.on("pageerror", e => bad("pageerror: " + e.message));
  await p.goto(APP); await W(2500);
  await p.click('[data-rib="more"]'); await p.click('#ncfMore [data-rib="ai"]'); await W(400);
  if (/Add your Claude API key in Settings › AI Config, or choose Gemini, ChatGPT or a free local model/.test(await p.locator("#ncfAiKeyHint").innerText().catch(() => "")) && await p.locator("#ncfAiOpenSettings").count()) ok("with no AI set up, AI Config says how to set it up, with a button to Settings"); else bad("key hint");
  await p.click("#ncfAiOpenSettings"); await W(400);
  { const t = await p.locator("#ncfAiKey").innerText().catch(() => "");
    if (/Claude, with your own API key/.test(t) && /Google Gemini, with your own API key/.test(t) && /ChatGPT \(OpenAI\), with your own API key/.test(t) && /A free local model, with Ollama/.test(t) && await p.isChecked("#ncfAiProvClaude") && /No key is saved/.test(t)) ok("Open Settings shows AI Config: Claude, Gemini, ChatGPT or a free local model, Claude chosen, no key saved"); else bad("settings: " + t.slice(0, 300)); }
  await p.fill("#ncfAiKeyIn", "sk-ant-api03-abcdefghijklmnopqrstuvwxyz1234"); await p.click("#ncfAiKeySave"); await W(300);
  if (/A key is saved \(…1234\)/.test(await p.locator("#ncfAiKeyState").innerText()) && await p.inputValue("#ncfAiKeyIn") === "") ok("Save key keeps it in the app, empties the box, and shows only its last 4 characters"); else bad("save key");
  await p.screenshot({ path: "/tmp/ncai-settings-claude.png" });
  await p.check("#ncfAiProvGemini"); await W(300);
  if (/No key is saved/.test(await p.locator("#ncfAiGeminiKeyState").innerText()) && /aistudio\.google\.com/.test(await p.locator("#ncfAiGeminiBox").innerText())) ok("choosing Gemini asks for a Gemini key, with where to get one"); else bad("gemini box");
  await p.fill("#ncfAiGeminiKeyIn", "AIzaSyabcdefghijklmnopqrstuvwxyz12345678"); await p.click("#ncfAiGeminiKeySave"); await W(300);
  await p.selectOption("#ncfAiGeminiModel", "gemini-4-neon"); await W(300);
  { const calls = await p.evaluate(() => window.__aiCalls);
    if (calls.some(c => c[0] === "key" && c[2] === "gemini" && /^AIza/.test(c[1])) && calls.some(c => c[0] === "prov" && c[1].geminiModel === "gemini-4-neon") && /A key is saved \(…5678\)/.test(await p.locator("#ncfAiGeminiKeyState").innerText()) && /asks gemini-4-neon/.test(await p.locator("#ncfAiGeminiModelState").innerText()))
      ok("the Gemini key is saved as Gemini's, and the model chosen"); else bad("gemini key/model " + JSON.stringify(calls)); }
  await p.selectOption("#ncfAiGeminiModel", "__other"); await p.fill("#ncfAiGeminiModelOwn", "gemini-4-hydrogen"); await p.click("#ncfAiGeminiModelUse"); await W(300);
  if (/asks gemini-4-hydrogen/.test(await p.locator("#ncfAiGeminiModelState").innerText())) ok("another Gemini model can be typed by name"); else bad("gemini own model");
  await p.screenshot({ path: "/tmp/ncai-settings-gemini.png" });
  await p.keyboard.press("Escape"); await W(200);
  await p.click('[data-rib="more"]'); await p.click('#ncfMore [data-rib="ai"]'); await W(400); await p.click("#ncfAiGo"); await W(400);
  { const calls = await p.evaluate(() => window.__aiCalls), t = await p.locator("#ncfAi").innerText();
    if (calls.some(c => c[0] === "ask" && c[1] === "gemini") && /Ask Gemini/.test(t) && /Gemini's answer can be wrong/.test(t)) ok("AI Config then asks Gemini, and says so"); else bad("ask gemini " + JSON.stringify(calls)); }
  await p.keyboard.press("Escape"); await W(200); await p.click('[data-rib="settings"]'); await W(400);
  await p.check("#ncfAiProvOpenai"); await W(300);
  if (/platform\.openai\.com/.test(await p.locator("#ncfAiOpenaiBox").innerText()) && /No key is saved/.test(await p.locator("#ncfAiOpenaiKeyState").innerText()) && await p.inputValue("#ncfAiOpenaiModel") === "gpt-6.3-astra") ok("choosing ChatGPT asks for an OpenAI key, with OpenAI's flagship model chosen"); else bad("openai box");
  await p.screenshot({ path: "/tmp/ncai-settings-openai.png" });
  await p.check("#ncfAiProvOllama"); await W(300); await p.click("#ncfAiOllamaFind"); await W(300);
  await p.selectOption("#ncfAiOllamaModel", "qwen3:latest"); await W(300);
  if (/AI Config asks qwen3:latest at http:\/\/127\.0\.0\.1:11434/.test(await p.locator("#ncfAiOllamaState").innerText())) ok("choosing Ollama, Find models and a model sets AI Config to that model"); else bad("ollama setting");
  await p.screenshot({ path: "/tmp/ncai-settings-ollama.png" });
  await p.keyboard.press("Escape"); await W(200);
  await p.click('[data-rib="more"]'); await p.click('#ncfMore [data-rib="ai"]'); await W(400); await p.click("#ncfAiGo"); await W(400);
  { const calls = await p.evaluate(() => window.__aiCalls), t = await p.locator("#ncfAi").innerText();
    if (calls.some(c => c[0] === "ask" && c[1] === "ollama") && /hostname SW1/.test(t) && /Ask the AI/.test(t) && /small local models/.test(t)) ok("AI Config then asks the local model, with words for a local model"); else bad("ask ollama " + JSON.stringify(calls)); }
  await p.close(); }
await b.close();
console.log(errors.length ? `\nFAIL ${errors.length}` : "\nPASS"); process.exit(errors.length ? 1 : 0);
