// The alert hub (roadmap engine E1, 21 Dec 2026): one place that sends NetConfig's alerts to the channels the person
// set up in Schedules and alerts: email (SMTP), a webhook, Slack, Microsoft Teams, Telegram, Discord, LINE and ntfy,
// plus a notification on this computer. Every part of NetConfig that raises an alert calls the same function:
//
//   const alerts = require("./alerts");
//   await alerts.notify({ source, severity, title, body, key, link, repeatMinutes })
//     source    who raised it, like "config-backup", "ip-rescan", "syslog", "uptime", "certificate"
//     severity  "info" | "warning" | "critical"
//     title     one line; body: the details (plain text); link: an optional https address
//     key       optional: the same key is not sent again within repeatMinutes (default 30), so a flapping
//               device or a repeating syslog line doesn't flood the channels
//   answers { ok, sent: [channel names], failed: [{ channel, message }], skipped: "" | "repeat" | "no channel" }
//
// The page calls it as window.netconfigDesktop.alerts.notify(...) (preload.js). Each channel chooses the lowest
// severity it gets and, if it likes, only some sources; callers only describe what happened.
// Secrets (webhook addresses, bot tokens, the SMTP password) are kept encrypted with the computer's own key store
// (Electron safeStorage) and never go back to the page: only their last four characters.
const { app, ipcMain, safeStorage, BrowserWindow } = require("electron");
const fs = require("fs");
const path = require("path");
const os = require("os");
const net = require("net");
const tls = require("tls");

const FILE = () => path.join(app.getPath("userData"), "alerts.json");
const HIST = () => path.join(app.getPath("userData"), "alerts-history.json");
const LEVEL = { info: 1, warning: 2, critical: 3 };
const TYPES = {
  // type: [label, the secret's name (or ""), the settings it needs]
  email: ["Email (SMTP)", "password", ["host", "port", "security", "user", "from", "to"]],
  webhook: ["Webhook (JSON)", "url", []],
  slack: ["Slack", "url", []],
  teams: ["Microsoft Teams", "url", []],
  telegram: ["Telegram", "token", ["chatId"]],
  discord: ["Discord", "url", []],
  line: ["LINE", "token", ["to"]],
  ntfy: ["ntfy", "token", ["server", "topic"]],
};
// The services' addresses; the tests point them at a local server.
const BASE = { telegram: "https://api.telegram.org", line: "https://api.line.me" };

// ---------- settings ----------
let cfg = null;
function load() {
  if (cfg) return cfg;
  try { cfg = JSON.parse(fs.readFileSync(FILE(), "utf8")); } catch (e) { cfg = null; }
  if (!cfg || typeof cfg !== "object") cfg = {};
  if (!Array.isArray(cfg.channels)) cfg.channels = [];
  if (typeof cfg.desktop !== "boolean") cfg.desktop = true;   // a notification on this computer, on by default
  if (!LEVEL[cfg.desktopMin]) cfg.desktopMin = "warning";
  if (!(cfg.repeatMinutes >= 0)) cfg.repeatMinutes = 30;
  return cfg;
}
function save() { try { fs.mkdirSync(path.dirname(FILE()), { recursive: true }); fs.writeFileSync(FILE(), JSON.stringify(cfg, null, 1)); } catch (e) {} }
const seal = (s) => { s = String(s || ""); if (!s) return ""; return (safeStorage && safeStorage.isEncryptionAvailable() ? "e:" + safeStorage.encryptString(s).toString("base64") : "p:" + Buffer.from(s, "utf8").toString("base64")); };
const unseal = (s) => { s = String(s || ""); try { if (s.startsWith("e:")) return safeStorage.decryptString(Buffer.from(s.slice(2), "base64")); if (s.startsWith("p:")) return Buffer.from(s.slice(2), "base64").toString("utf8"); } catch (e) {} return ""; };
const clip = (v, n) => String(v == null ? "" : v).replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "").slice(0, n);
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

// What the page sees of a channel: everything but the secret.
const view = (c) => { const s = unseal(c.secret); const { secret, ...rest } = c; return { ...rest, label: TYPES[c.type] ? TYPES[c.type][0] : c.type, hasSecret: !!s, hint: s ? `…${s.slice(-4)}` : "" }; };
function settings() { const c = load(); return { desktop: c.desktop, desktopMin: c.desktopMin, repeatMinutes: c.repeatMinutes, channels: c.channels.map(view),
  types: Object.entries(TYPES).map(([type, [label, secret, fields]]) => ({ type, label, secret, fields })) }; }

// Adds or changes a channel. A secret left empty keeps the one saved before.
function saveChannel(o) {
  o = o || {}; const c = load(); if (!TYPES[o.type]) return { ok: false, message: "Choose what kind of channel this is." };
  const [, secretName, fields] = TYPES[o.type];
  const old = c.channels.find((x) => x.id === o.id);
  const ch = { id: old ? old.id : newId(), type: o.type, name: clip(o.name || TYPES[o.type][0], 60), enabled: o.enabled !== false,
    min: LEVEL[o.min] ? o.min : "warning", sources: Array.isArray(o.sources) ? o.sources.map((s) => clip(s, 40)).filter(Boolean).slice(0, 30) : [],
    settings: {}, secret: old ? old.secret : "" };
  for (const f of fields) ch.settings[f] = clip((o.settings || {})[f], 400).trim();
  if (o.secret != null && String(o.secret) !== "") ch.secret = seal(String(o.secret).trim());
  const bad = check(ch); if (bad) return { ok: false, message: bad };
  if (old) Object.assign(old, ch); else c.channels.push(ch);
  save(); return { ok: true, channel: view(ch) };
}
// Answers what is missing, or "".
function check(ch) {
  const s = ch.settings, secret = unseal(ch.secret), url = /^https?:\/\/\S+$/i;
  if (["webhook", "slack", "teams", "discord"].includes(ch.type) && !url.test(secret)) return "Paste the webhook address (https://…).";
  if (ch.type === "telegram" && (!secret || !s.chatId)) return "Type the bot token (from @BotFather) and the chat ID.";
  if (ch.type === "line" && (!secret || !s.to)) return "Type the channel access token and the user, group or room ID to send to.";
  if (ch.type === "ntfy" && !/^[\w-]{1,64}$/.test(s.topic || "")) return "Type the ntfy topic (letters, digits, - and _).";
  if (ch.type === "ntfy" && s.server && !url.test(s.server)) return "The ntfy server is an address like https://ntfy.sh.";
  if (ch.type === "email" && (!s.host || !/@/.test(s.to || ""))) return "Type the mail server and at least one address to send to.";
  return "";
}
function removeChannel(id) { const c = load(); const n = c.channels.length; c.channels = c.channels.filter((x) => x.id !== id); save(); return { ok: c.channels.length < n }; }
function setGeneral(o) { const c = load(); o = o || {};
  if (typeof o.desktop === "boolean") c.desktop = o.desktop; if (LEVEL[o.desktopMin]) c.desktopMin = o.desktopMin;
  if (o.repeatMinutes != null && +o.repeatMinutes >= 0) c.repeatMinutes = Math.min(24 * 60, Math.round(+o.repeatMinutes)); save(); return { ok: true }; }

// ---------- history ----------
let hist = null;
const history = () => { if (!hist) { try { hist = JSON.parse(fs.readFileSync(HIST(), "utf8")); } catch (e) { hist = []; } if (!Array.isArray(hist)) hist = []; } return hist; };
let histTimer = null;
const remember = (e) => { history().unshift(e); hist = hist.slice(0, 300); clearTimeout(histTimer); histTimer = setTimeout(() => { try { fs.writeFileSync(HIST(), JSON.stringify(hist)); } catch (x) {} }, 300); };

// ---------- sending ----------
const sevWord = { info: "Info", warning: "Warning", critical: "Critical" };
const plain = (a) => `[${sevWord[a.severity]}] ${a.title}${a.body ? `\n${a.body}` : ""}${a.link ? `\n${a.link}` : ""}\n— NetConfig on ${a.computer}, ${a.source}, ${new Date(a.at).toLocaleString("en-GB")}`;
async function post(url, body, headers = {}, ms = 15000) {
  const ac = new AbortController(), t = setTimeout(() => ac.abort(), ms);
  try {
    const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json", "User-Agent": "NetConfig", ...headers }, body: typeof body === "string" ? body : JSON.stringify(body), signal: ac.signal });
    const text = await r.text().catch(() => "");
    if (!r.ok) throw new Error(`HTTP ${r.status}${text ? `: ${text.slice(0, 200)}` : ""}`);
    return text;
  } catch (e) { throw new Error(e.name === "AbortError" ? "The service didn't answer in 15 seconds." : e.message); }
  finally { clearTimeout(t); }
}
const COLOR = { info: 0x3b82f6, warning: 0xd97706, critical: 0xdc2626 };
const SENDERS = {
  webhook: (a, s, secret) => post(secret, { app: "NetConfig", computer: a.computer, at: a.at, source: a.source, severity: a.severity, title: a.title, body: a.body, link: a.link || null, key: a.key || null }),
  slack: (a, s, secret) => post(secret, { text: `${a.severity === "critical" ? ":red_circle:" : a.severity === "warning" ? ":warning:" : ":information_source:"} *${a.title}*${a.body ? `\n${a.body}` : ""}${a.link ? `\n<${a.link}>` : ""}\n_NetConfig on ${a.computer} · ${a.source}_` }),
  // Teams: a Workflows "When a Teams webhook request is received" address (the old Office 365 connectors are retired).
  teams: (a, s, secret) => post(secret, { type: "message", attachments: [{ contentType: "application/vnd.microsoft.card.adaptive", contentUrl: null, content: {
    $schema: "http://adaptivecards.io/schemas/adaptive-card.json", type: "AdaptiveCard", version: "1.4", body: [
      { type: "TextBlock", text: a.title, weight: "Bolder", size: "Medium", wrap: true, color: a.severity === "critical" ? "Attention" : a.severity === "warning" ? "Warning" : "Accent" },
      ...(a.body ? [{ type: "TextBlock", text: a.body, wrap: true, fontType: "Monospace", size: "Small" }] : []),
      { type: "FactSet", facts: [{ title: "Severity", value: sevWord[a.severity] }, { title: "From", value: a.source }, { title: "Computer", value: a.computer }, { title: "When", value: new Date(a.at).toLocaleString("en-GB") }] }],
    ...(a.link ? { actions: [{ type: "Action.OpenUrl", title: "Open", url: a.link }] } : {}) } }] }),
  discord: (a, s, secret) => post(secret, { username: "NetConfig", embeds: [{ title: a.title.slice(0, 256), description: (a.body || "").slice(0, 4000), color: COLOR[a.severity], timestamp: a.at, ...(a.link ? { url: a.link } : {}), footer: { text: `${a.source} · ${a.computer}` } }] }),
  telegram: (a, s, secret) => post(`${BASE.telegram}/bot${secret}/sendMessage`, { chat_id: s.chatId, text: plain(a).slice(0, 4000), disable_web_page_preview: true }),
  // LINE Notify ended on 31 March 2025; this is the Messaging API's push message (a LINE Official Account's bot).
  line: (a, s, secret) => post(`${BASE.line}/v2/bot/message/push`, { to: s.to, messages: [{ type: "text", text: plain(a).slice(0, 4900) }] }, { Authorization: `Bearer ${secret}` }),
  ntfy: (a, s, secret) => post((s.server || "https://ntfy.sh").replace(/\/+$/, ""), { topic: s.topic, title: a.title, message: `${a.body || a.title}\n— ${a.source} on ${a.computer}`, priority: a.severity === "critical" ? 5 : a.severity === "warning" ? 4 : 3,
    tags: [a.severity === "critical" ? "rotating_light" : a.severity === "warning" ? "warning" : "information_source", a.source], ...(a.link ? { click: a.link } : {}) }, secret ? { Authorization: `Bearer ${secret}` } : {}),
  email: (a, s, secret) => sendMail({ ...s, pass: secret }, `[NetConfig ${sevWord[a.severity]}] ${a.title}`, plain(a)),
};

// A small SMTP client: TLS (465) or STARTTLS, AUTH PLAIN or LOGIN, one message to one or more addresses.
function sendMail(o, subject, text, ms = 20000) {
  const host = String(o.host || "").trim(), port = +o.port || (o.security === "tls" ? 465 : 587), sec = o.security || (port === 465 ? "tls" : "starttls");
  const to = String(o.to || "").split(/[,;\s]+/).filter((x) => /^[^\s@<>]+@[^\s@<>]+$/.test(x)), from = String(o.from || o.user || "").trim() || `netconfig@${os.hostname()}`;
  const strict = !o.allowSelfSigned;
  return new Promise((resolve, reject) => {
    let sock, buf = "", cur = [], waiting = null; const queue = [];
    const timer = setTimeout(() => fail(new Error(`${host}:${port} stopped answering.`)), ms);
    const fail = (e) => { clearTimeout(timer); try { sock && sock.destroy(); } catch (x) {} reject(e); };
    const onData = (d) => { buf += d.toString("utf8"); let i;
      while ((i = buf.indexOf("\n")) >= 0) { const l = buf.slice(0, i).replace(/\r$/, ""); buf = buf.slice(i + 1); cur.push(l); if (!/^\d{3}-/.test(l)) { queue.push(cur); cur = []; } }
      while (queue.length && waiting) { const w = waiting; waiting = null; w(queue.shift()); } };
    const next = () => queue.length ? Promise.resolve(queue.shift()) : new Promise((r) => { waiting = r; });
    const code = (r) => +String(r[r.length - 1]).slice(0, 3);
    const cmd = async (line, ok) => { sock.write(line + "\r\n"); const r = await next(); if (ok && !ok.includes(code(r))) throw new Error(`${line.split(" ")[0]}: ${r[r.length - 1]}`); return r; };
    const wire = (s) => { sock = s; s.on("data", onData); s.on("error", fail); };
    const run = async () => {
      try {
        let r = await next(); if (code(r) !== 220) throw new Error(`The mail server didn't greet us: ${r.join(" ")}`);
        const me = (os.hostname() || "netconfig").replace(/[^\w.-]/g, "") || "netconfig";
        r = await cmd(`EHLO ${me}`, [250]);
        if (sec === "starttls" && !(sock instanceof tls.TLSSocket)) {
          if (!r.some((l) => /STARTTLS/i.test(l))) throw new Error("The mail server doesn't offer STARTTLS. Choose TLS (port 465) or None.");
          await cmd("STARTTLS", [220]); sock.removeListener("data", onData);
          await new Promise((res, rej) => { const s = tls.connect({ socket: sock, servername: net.isIP(host) ? undefined : host, rejectUnauthorized: strict }, () => res()); s.once("error", rej); wire(s); });
          r = await cmd(`EHLO ${me}`, [250]);
        }
        if (o.user) { const b64 = (s) => Buffer.from(s, "utf8").toString("base64"), methods = r.join(" ").toUpperCase();
          if (/AUTH[ =][^\n]*PLAIN/.test(methods) || !/AUTH[ =][^\n]*LOGIN/.test(methods)) await cmd(`AUTH PLAIN ${b64(`\0${o.user}\0${o.pass || ""}`)}`, [235]);
          else { await cmd("AUTH LOGIN", [334]); await cmd(b64(o.user), [334]); await cmd(b64(o.pass || ""), [235]); } }
        await cmd(`MAIL FROM:<${from}>`, [250]);
        for (const t of to) await cmd(`RCPT TO:<${t}>`, [250, 251]);
        await cmd("DATA", [354]);
        const enc = (s) => /^[\x20-\x7e]*$/.test(s) ? s : `=?UTF-8?B?${Buffer.from(s, "utf8").toString("base64")}?=`;
        const msg = [`From: NetConfig <${from}>`, `To: ${to.join(", ")}`, `Subject: ${enc(subject)}`, `Date: ${new Date().toUTCString()}`, `Message-ID: <${newId()}.netconfig@${me}>`,
          "MIME-Version: 1.0", "Content-Type: text/plain; charset=utf-8", "Content-Transfer-Encoding: base64", "", Buffer.from(text, "utf8").toString("base64").replace(/.{76}/g, "$&\r\n")].join("\r\n");
        await cmd(`${msg}\r\n.`, [250]);
        try { sock.write("QUIT\r\n"); sock.end(); } catch (e) {}
        clearTimeout(timer); resolve("sent");
      } catch (e) { fail(e); }
    };
    if (!host || !to.length) return fail(new Error("Type the mail server and an address to send to."));
    const s = sec === "tls" ? tls.connect({ host, port, servername: net.isIP(host) ? undefined : host, rejectUnauthorized: strict }) : net.connect({ host, port });
    wire(s); s.once(sec === "tls" ? "secureConnect" : "connect", run);
  });
}

// A notification on this computer (also when no channel is set up yet, so nothing is lost).
function desktopNote(a) {
  try { const { Notification } = require("electron"); if (!Notification || !Notification.isSupported()) return false;
    const n = new Notification({ title: `NetConfig: ${a.title}`, body: (a.body || "").slice(0, 300), urgency: a.severity === "critical" ? "critical" : "normal" });
    n.on("click", () => { const w = BrowserWindow.getAllWindows()[0]; if (w) { w.show(); w.focus(); } }); n.show(); return true; } catch (e) { return false; }
}

const lastSent = new Map();   // key -> time it was last sent
const listeners = new Set();  // the page's windows hear every alert (the screen shows them)
async function notify(o) {
  o = o || {}; const c = load();
  const a = { id: newId(), at: new Date().toISOString(), computer: os.hostname(), source: clip(o.source || "netconfig", 40), severity: LEVEL[o.severity] ? o.severity : "warning",
    title: clip(o.title || "NetConfig alert", 200), body: clip(o.body, 6000).replace(/\r/g, ""), link: /^https?:\/\//i.test(o.link || "") ? clip(o.link, 500) : "", key: o.key ? clip(o.key, 200) : "" };
  const repeat = o.repeatMinutes != null && +o.repeatMinutes >= 0 ? +o.repeatMinutes : c.repeatMinutes;
  if (a.key) { const t = lastSent.get(a.key); if (t && Date.now() - t < repeat * 60000) return { ok: true, sent: [], failed: [], skipped: "repeat" }; lastSent.set(a.key, Date.now()); }
  const wants = (ch) => ch.enabled && LEVEL[a.severity] >= LEVEL[ch.min || "warning"] && (!ch.sources || !ch.sources.length || ch.sources.includes(a.source));
  const chosen = (o.only ? c.channels.filter((ch) => ch.id === o.only) : c.channels.filter(wants));
  const sent = [], failed = [];
  await Promise.all(chosen.map(async (ch) => {
    try { await SENDERS[ch.type](a, ch.settings || {}, unseal(ch.secret)); sent.push(ch.name); ch.lastOk = a.at; ch.lastError = ""; }
    catch (e) { failed.push({ channel: ch.name, message: String(e.message || e) }); ch.lastError = `${a.at.slice(0, 16).replace("T", " ")}: ${String(e.message || e).slice(0, 200)}`; }
  }));
  if (chosen.length) save();
  let here = false;
  if (!o.only && ((c.desktop && LEVEL[a.severity] >= LEVEL[c.desktopMin]) || (!sent.length && !c.channels.some((ch) => ch.enabled)))) here = desktopNote(a);
  const rec = { ...a, sent, failed, here }; remember(rec);
  for (const f of listeners) { try { f(rec); } catch (e) {} }
  for (const w of (BrowserWindow.getAllWindows ? BrowserWindow.getAllWindows() : [])) { try { if (!w.isDestroyed()) w.webContents.send("alerts:event", rec); } catch (e) {} }
  return { ok: !failed.length, sent, failed, skipped: !chosen.length && !here ? "no channel" : "" };
}
// A test message to one channel.
const test = (id) => notify({ only: id, source: "test", severity: "info", title: "Test alert from NetConfig", body: "If you can read this, NetConfig's alerts reach this channel." });
const onAlert = (f) => { listeners.add(f); return () => listeners.delete(f); };

function register(isApp) {
  const fromApp = (e) => { try { return isApp(e.senderFrame ? e.senderFrame.url : e.sender.getURL()); } catch (x) { return false; } };
  const h = (ch, f) => ipcMain.handle(ch, async (e, ...a) => { if (!fromApp(e)) return { ok: false }; try { return await f(...a); } catch (x) { return { ok: false, message: x.message }; } });
  h("alerts:settings", () => settings());
  h("alerts:saveChannel", (o) => saveChannel(o));
  h("alerts:removeChannel", (id) => removeChannel(String(id)));
  h("alerts:general", (o) => setGeneral(o));
  h("alerts:test", (id) => test(String(id)));
  h("alerts:notify", (o) => notify(o && typeof o === "object" ? { ...o, only: undefined } : {}));
  h("alerts:history", (n) => history().slice(0, Math.min(300, +n || 100)));
}

module.exports = { notify, onAlert, register, sendMail, _test: { BASE, load, saveChannel, removeChannel, setGeneral, settings, history, test, reset: () => { cfg = null; hist = null; lastSent.clear(); } } };
