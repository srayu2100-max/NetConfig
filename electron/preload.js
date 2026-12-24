// What the NetConfig page gets from the desktop app, as window.netconfigDesktop (src/lib/desktop.ts):
//   user                  the name of the person signed in to this computer (saved with each record)
//   store                 NetConfig's records, kept in a file on this computer, with backup and restore (main.js)
//   about                 the app's version and automatic updates (updater.js)
//   files                 Save a file NetConfig made, with the computer's own Save dialog (main.js)
//   term                  SSH and Telnet sessions, connected by the app itself (terminal.js)
//   net                   the network tools run from this computer (nettools.js)
const { contextBridge, ipcRenderer } = require("electron");

const open = new Map();   // session id -> { onData, onEnd }
ipcRenderer.on("term:data", (_e, id, data) => { const h = open.get(id); if (h) h.onData(data); });
ipcRenderer.on("term:prompt", async (_e, id, q) => { const h = open.get(id); let a = null; try { if (h && h.onPrompt) a = await h.onPrompt(q); } catch (e) {} ipcRenderer.invoke("term:answer", id, a); });
ipcRenderer.on("term:note", (_e, id, t) => { const h = open.get(id); if (h && h.onNote) try { h.onNote(String(t || "")); } catch (e) {} });
ipcRenderer.on("term:bin", (_e, id, data) => { const h = open.get(id); if (h) h.onData(data); });
const rdps = new Map();   // Remote Desktop id -> { onData, onCert, onEnd }
ipcRenderer.on("rdp:data", (_e, id, d) => { const h = rdps.get(id); if (h) h.onData(d); });
ipcRenderer.on("rdp:cert", (_e, id, c) => { const h = rdps.get(id); if (h) h.onCert(c); });
ipcRenderer.on("rdp:end", (_e, id, m) => { const h = rdps.get(id); if (h) { rdps.delete(id); h.onEnd(m); } });
const vncs = new Map();   // VNC id -> { onData, onClose }
ipcRenderer.on("vnc:data", (_e, id, d) => { const h = vncs.get(id); if (h) h.onData(d); });
ipcRenderer.on("vnc:close", (_e, id) => { const h = vncs.get(id); if (h) { vncs.delete(id); h.onClose(); } });
ipcRenderer.on("term:end", (_e, id, info) => { const h = open.get(id); if (!h) return; open.delete(id); h.onEnd({ ...(info || {}), id }); });

// The network is back (a laptop joining Wi-Fi): look for a new NetConfig version then (updater.js).
window.addEventListener("online", () => ipcRenderer.send("app:online"));

// Network tools: a job (ping, trace, port scan, LAN scan) reports lines, ports, hosts and progress, then its end.
const nets = new Map();   // job id -> handlers
const on = (ch, key) => ipcRenderer.on(ch, (_e, id, x) => { const h = nets.get(id); if (h && h[key]) { try { h[key](x); } catch (e) {} } if (key === "end") nets.delete(id); });
on("net:line", "line"); on("net:port", "port"); on("net:host", "host"); on("net:progress", "progress"); on("net:end", "end");
const listeners = { tftp: new Set(), syslog: new Set(), svc: new Set() };
ipcRenderer.on("net:tftp", (_e, ev) => { for (const f of listeners.tftp) { try { f(ev); } catch (e) {} } });
ipcRenderer.on("net:svc", (_e, ev) => { for (const f of listeners.svc) { try { f(ev); } catch (e) {} } });
ipcRenderer.on("net:syslog", (_e, ev) => { for (const f of listeners.syslog) { try { f(ev); } catch (e) {} } });
const gpsL = new Set();
ipcRenderer.on("net:gps", (_e, x) => { for (const f of gpsL) { try { f(x); } catch (e) {} } });
let j = 0;
const job = (ch) => async (opts, handlers) => {
  const id = `n${Date.now().toString(36)}${(j++).toString(36)}`; nets.set(id, handlers || {});
  const r = await ipcRenderer.invoke(ch, id, opts || {});
  if (!r || !r.ok) nets.delete(id);
  return { ...(r || { ok: false }), id };
};

// Lookups (lookups.js): the SMTP test reports each line { at, dir: "c" | "s" | "info" | "err", text } as it goes.
const smtpL = new Map();   // job id -> onLine
const tkL = new Map(), tkIperf = new Set(), tkFlow = new Set();
ipcRenderer.on("tk:listen", (_e, id, x) => { const f = tkL.get(id); if (f) { try { f(x); } catch (e) {} } });
ipcRenderer.on("tk:iperf", (_e, x) => { for (const f of tkIperf) { try { f(x); } catch (e) {} } });
ipcRenderer.on("tk:flow", (_e, x) => { for (const f of tkFlow) { try { f(x); } catch (e) {} } });
const diagL = new Map(), fsL = new Set();   // MTR / TLS grade job id -> handler; file server log listeners
ipcRenderer.on("diag:mtr", (_e, id, x) => { const f = diagL.get(id); if (f) { try { f(x); } catch (e) {} } if (x && x.kind === "end") diagL.delete(id); });
ipcRenderer.on("diag:tls", (_e, id, x) => { const f = diagL.get(id); if (f) { try { f(x); } catch (e) {} } });
ipcRenderer.on("diag:fs", (_e, ev) => { for (const f of fsL) { try { f(ev); } catch (e) {} } });
ipcRenderer.on("look:smtp", (_e, id, x) => { const f = smtpL.get(id); if (f) { try { f(x); } catch (e) {} } });

// SNMP (snmp.js): a walk sends its rows in batches, then its end; the trap receiver sends each trap it hears.
const snmpW = new Map();   // walk id -> { rows, end }
ipcRenderer.on("snmp:rows", (_e, id, rows) => { const h = snmpW.get(id); if (h && h.rows) { try { h.rows(rows); } catch (e) {} } });
ipcRenderer.on("snmp:end", (_e, id, x) => { const h = snmpW.get(id); snmpW.delete(id); if (h && h.end) { try { h.end(x); } catch (e) {} } });
const trapL = new Set();
ipcRenderer.on("snmp:trap", (_e, ev) => { for (const f of trapL) { try { f(ev); } catch (e) {} } });

// Tunnels: events { id, kind: "conn" | "end" | "error", conns, message } for every running tunnel.
const tunL = new Set();
ipcRenderer.on("tun:event", (_e, ev) => { for (const f of tunL) { try { f(ev); } catch (e) {} } });

// SFTP: events { id, kind: "progress" | "end", name, got, total, message }.
const sftpL = new Set();
ipcRenderer.on("sftp:event", (_e, ev) => { for (const f of sftpL) { try { f(ev); } catch (e) {} } });

// The local MCP server (mcp.js): a change an outside AI agent proposed, kept until the page listens.
const proposals = []; let onProposal = null;
ipcRenderer.on("mcp:propose", (_e, job) => { if (onProposal) { try { onProposal(job); } catch (e) {} } else proposals.push(job); });
// The packet listener (listener.js): switch neighbours (LLDP / CDP) and the network jack test report as they go.
const lis = new Map();   // job id -> { found, step, line, end }
const lon = (ch, key) => ipcRenderer.on(ch, (_e, id, x) => { const h = lis.get(id); if (h && h[key]) { try { h[key](x); } catch (e) {} } if (key === "end") lis.delete(id); });
lon("lis:found", "found"); lon("lis:step", "step"); lon("lis:line", "line"); lon("lis:end", "end");
const lisJob = (ch) => async (opts, handlers) => {
  const id = `l${Date.now().toString(36)}${(j++).toString(36)}`; lis.set(id, handlers || {});
  const r = await ipcRenderer.invoke(ch, id, opts || {});
  if (!r || !r.ok) lis.delete(id);
  return { ...(r || { ok: false }), id };
};
// The scheduler, the alert hub and scheduled config backups (scheduler.js, alerts.js, cfgbackup.js).
const schedL = new Set(), alertL = new Set(), cfgL = new Set();
ipcRenderer.on("sched:event", (_e, ev) => { for (const f of schedL) { try { f(ev); } catch (e) {} } });
ipcRenderer.on("alerts:event", (_e, ev) => { for (const f of alertL) { try { f(ev); } catch (e) {} } });
ipcRenderer.on("cfg:new", (_e, ev) => { for (const f of cfgL) { try { f(ev); } catch (e) {} } });

// Session recordings (recording.js): rec:end says one ended by itself (its largest size, a full disk).
const recL = new Map();   // recording id -> onEnd
ipcRenderer.on("rec:end", (_e, id, info) => { const f = recL.get(id); recL.delete(id); if (f) { try { f(info || {}); } catch (e) {} } });

let n = 0;
let aiNow = null;   // the AI answer being written, so Stop can end it
contextBridge.exposeInMainWorld("netconfigDesktop", {
  app: "netconfig",
  user: ipcRenderer.sendSync("app:user") || "",
  // Exit: the window closes through the app, so it asks first when something is still running (main.js).
  close: () => ipcRenderer.invoke("app:close"),
  store: {
    load: () => ipcRenderer.invoke("store:load"),
    save: (obj) => ipcRenderer.invoke("store:save", obj),
    // backup(local settings) answers { ok, name, records }; restore() answers { ok, records, local } once the data
    // file is replaced (the page then reloads), or { ok: false, message } when the file isn't a backup.
    backup: (local) => ipcRenderer.invoke("store:backup", local || {}),
    restore: (code) => ipcRenderer.invoke("store:restore", code || ""),
    // "Encrypt saved data" (datalock.js): lock("status" | "begin" | "on", last part | "off" | "unlock", code).
    lock: (what, v) => ipcRenderer.invoke("store:lock", what, v),
    openBackups: () => ipcRenderer.invoke("store:openBackups"),
  },
  // The licence (license.js): status() answers { kind: "new" | "trial" | "ended" | "licensed", ... }; trial(licensee)
  // starts the 39-day trial; activate(licensee, key) answers { ok, state } or { ok: false, message }; remove() takes
  // the key off this computer (and frees its seat); onChange(f) is called when a renewal changed it.
  license: {
    status: () => ipcRenderer.invoke("license:status"),
    trial: (name) => ipcRenderer.invoke("license:trial", String(name || "")),
    activate: (name, key) => ipcRenderer.invoke("license:activate", String(name || ""), String(key || "")),
    remove: () => ipcRenderer.invoke("license:remove"),
    // check() asks the Talio Licensing Portal now: { ok, status, at } or { ok: false, message }.
    check: () => ipcRenderer.invoke("license:check"),
    onChange: (f) => { const h = () => { try { f(); } catch (e) {} }; ipcRenderer.on("license:changed", h); return () => ipcRenderer.removeListener("license:changed", h); },
  },
  about: {
    info: () => ipcRenderer.invoke("app:info"),
    checkUpdates: () => ipcRenderer.invoke("app:updateCheck"),
    setAuto: (on) => ipcRenderer.invoke("app:updateAuto", !!on),
    onUpdate: (f) => { const h = (_e, s) => { try { f(s); } catch (e) {} }; ipcRenderer.on("app:update", h); return () => ipcRenderer.removeListener("app:update", h); },
  },
  // AI Config (ai.js): status() answers { on, provider, name, hint, hasKey, keys, model, ollamaUrl, ollamaModel, geminiModel,
  // openaiModel, geminiModels, openaiModels }; setKey(key or "", provider) stores or removes the API key of "claude" (the
  // default), "gemini" or "openai"; setProvider({ provider: "claude" | "gemini" | "openai" | "ollama", ollamaUrl,
  // ollamaModel, geminiModel, openaiModel });
  // ollamaModels(url) answers { ok, models } or { ok: false, message };
  // ask(prompt, onText(textSoFar)) answers { ok, text } or { ok: false, code, message }; stop() ends the answer.
  ai: {
    status: () => ipcRenderer.invoke("ai:status"),
    setKey: (k, provider) => ipcRenderer.invoke("ai:setKey", String(k || ""), provider ? String(provider) : "claude"),
    setProvider: (o) => ipcRenderer.invoke("ai:setProvider", o || {}),
    ollamaModels: (url) => ipcRenderer.invoke("ai:ollamaModels", String(url || "")),
    ask: async (prompt, onText) => {
      const id = `a${Date.now().toString(36)}${(n++).toString(36)}`;
      const h = (_e, rid, text) => { if (rid === id && onText) { try { onText(text); } catch (e) {} } };
      ipcRenderer.on("ai:text", h); aiNow = id;
      try { return await ipcRenderer.invoke("ai:ask", id, String(prompt || "")); } finally { ipcRenderer.removeListener("ai:text", h); if (aiNow === id) aiNow = null; }
    },
    // One short answer, { ok, text }; a new one stops the one before. Not touched by stop().
    quick: (prompt) => ipcRenderer.invoke("ai:quick", String(prompt || "")),
    stop: () => (aiNow ? ipcRenderer.invoke("ai:stop", aiNow) : Promise.resolve({ ok: true })),
  },
  // The local MCP server: status() answers { on, running, port, url, token, claudeCode, json, error }; set({ on, port });
  // newToken(); onPropose(job => …) gets each change an outside AI agent proposes (as a draft job to keep).
  mcp: {
    status: () => ipcRenderer.invoke("mcp:status"),
    set: (o) => ipcRenderer.invoke("mcp:set", o || {}),
    newToken: () => ipcRenderer.invoke("mcp:newToken"),
    onPropose: (f) => { onProposal = typeof f === "function" ? f : null; while (onProposal && proposals.length) { try { onProposal(proposals.shift()); } catch (e) {} } },
  },
  // Jobs that run by themselves (scheduler.js): list(kind) answers { ok, jobs, kinds }; save({ id, kind, name,
  // everyMinutes | dailyAt "HH:MM" + days, params, enabled, secrets: { name: value | null } }) answers { ok, job };
  // remove(id); runNow(id) answers the run { at, ok, summary, ms, log }; onEvent(f) hears started/finished/saved/removed.
  scheduler: {
    list: (kind) => ipcRenderer.invoke("sched:list", kind || ""),
    save: (o) => ipcRenderer.invoke("sched:save", o || {}),
    remove: (id) => ipcRenderer.invoke("sched:remove", String(id)),
    runNow: (id) => ipcRenderer.invoke("sched:runNow", String(id)),
    onEvent: (f) => { schedL.add(f); return () => schedL.delete(f); },
    // Keep running in the background (the tray) and start with the computer: get() / set({ keep, atLogin }).
    background: () => ipcRenderer.invoke("bg:get"),
    setBackground: (o) => ipcRenderer.invoke("bg:set", o || {}),
  },
  // The alert hub (alerts.js): notify({ source, severity: "info" | "warning" | "critical", title, body, key, link }) answers
  // { ok, sent, failed, skipped }; settings() answers { desktop, desktopMin, repeatMinutes, channels, types } (no secrets);
  // saveChannel({ id, type, name, enabled, min, sources, settings, secret }); test(id) sends a test alert to one channel.
  alerts: {
    notify: (o) => ipcRenderer.invoke("alerts:notify", o || {}),
    settings: () => ipcRenderer.invoke("alerts:settings"),
    saveChannel: (o) => ipcRenderer.invoke("alerts:saveChannel", o || {}),
    removeChannel: (id) => ipcRenderer.invoke("alerts:removeChannel", String(id)),
    general: (o) => ipcRenderer.invoke("alerts:general", o || {}),
    test: (id) => ipcRenderer.invoke("alerts:test", String(id)),
    history: (max) => ipcRenderer.invoke("alerts:history", max || 100),
    onAlert: (f) => { alertL.add(f); return () => alertL.delete(f); },
  },
  // Config versions read by a scheduled backup, waiting for the page to keep them: inbox() answers the list; ack(ids)
  // takes them out once kept; onNew(f) hears each new one as it is read.
  fips: { get: () => ipcRenderer.invoke("fips:get"), set: (v) => ipcRenderer.invoke("fips:set", !!v) },   // FIPS mode (fips.js)
  // ssh://, telnet:// and sftp:// links (links.js): take() gives the link that is waiting, once.
  links: { take: () => ipcRenderer.invoke("links:take"), on: (f) => { const h = () => f(); ipcRenderer.on("links:new", h); return () => ipcRenderer.removeListener("links:new", h); }, get: () => ipcRenderer.invoke("links:get"), set: (s, v) => ipcRenderer.invoke("links:set", s, !!v) },
  // The team folder (team.js). read() answers { ok, mine, others: [{ name, at, recs }], skipped, restored, kinds }.
  team: {
    status: () => ipcRenderer.invoke("team:status"), pick: () => ipcRenderer.invoke("team:pick"), start: (o) => ipcRenderer.invoke("team:start", o), leave: () => ipcRenderer.invoke("team:leave"), set: (o) => ipcRenderer.invoke("team:set", o),
    read: () => ipcRenderer.invoke("team:read"), write: (recs) => ipcRenderer.invoke("team:write", recs), done: () => ipcRenderer.invoke("team:done"),
    onChange: (f) => { const g = () => f(); ipcRenderer.on("team:changed", g); return () => ipcRenderer.removeListener("team:changed", g); },
  },
  cfgInbox: {
    list: () => ipcRenderer.invoke("cfg:inbox"),
    ack: (ids) => ipcRenderer.invoke("cfg:ack", ids || []),
    onNew: (f) => { cfgL.add(f); return () => cfgL.delete(f); },
    // Config history as a Git repository (cfggit.js): pickGit() chooses the folder; exportGit(folder, versions) adds
    // the versions not yet there as commits and answers { ok, added, total, head } or { ok: false, message }.
    pickGit: () => ipcRenderer.invoke("cfg:gitPick"),
    exportGit: (folder, versions) => ipcRenderer.invoke("cfg:gitExport", String(folder || ""), versions || []),
  },
  // Devices from NetBox or Nautobot (netbox.js): devices({ url, token, site, status }) answers { ok, rows } or { ok: false, message }.
  // compare() answers what NetBox has beside what NetConfig read; push() writes the chosen fields.
  netbox: { devices: (o) => ipcRenderer.invoke("nb:devices", o || {}), compare: (o) => ipcRenderer.invoke("nb:compare", o || {}), push: (o) => ipcRenderer.invoke("nb:push", o || {}) },
  // Company password vaults (extvault.js) and ticket systems (tickets.js). Their own secrets never come back to the page.
  extvault: { list: () => ipcRenderer.invoke("xv:list"), save: (o) => ipcRenderer.invoke("xv:save", o || {}), remove: (id) => ipcRenderer.invoke("xv:remove", String(id)), read: (ref) => ipcRenderer.invoke("xv:read", ref || {}), test: (ref) => ipcRenderer.invoke("xv:test", ref || {}) },
  tickets: { get: () => ipcRenderer.invoke("tick:cfg"), save: (o) => ipcRenderer.invoke("tick:cfgSave", o || null), create: (o) => ipcRenderer.invoke("tick:make", o || {}), comment: (t, text) => ipcRenderer.invoke("tick:comment", t, String(text || "")), state: (t) => ipcRenderer.invoke("tick:state", t), test: () => ipcRenderer.invoke("tick:test") },
  // The office server (office.js): its token and the devices' sign-ins never come to the page.
  office: Object.fromEntries(["get", "connect", "stop", "customers", "choose", "devices", "send", "run", "pull", "off", "open"].map((k) => [k, (a) => ipcRenderer.invoke(`office:${k}`, a)])),
  // NETCONF, RESTCONF and gNMI (devapi.js). onStep hears what a NETCONF change is doing, onLive the values of a gNMI live view.
  deviceApi: { ...Object.fromEntries(["ncCaps", "ncRead", "ncChange", "restconf", "gnCaps", "gnGet", "gnWatch"].map((k) => [k, (o) => ipcRenderer.invoke(`dapi:${k}`, o || {})])), gnStop: (id) => ipcRenderer.invoke("dapi:gnStop", { id }),
    onStep: (f) => { const h = (_e, t) => f(t); ipcRenderer.on("dapi:step", h); return () => ipcRenderer.removeListener("dapi:step", h); }, onLive: (f) => { const h = (_e, id, x) => f(id, x); ipcRenderer.on("dapi:gn", h); return () => ipcRenderer.removeListener("dapi:gn", h); } },
  // Batfish, on a computer of theirs (batfish.js): checks kept configs and a planned change without reaching a device.
  batfish: { run: (o) => ipcRenderer.invoke("bf:run", o || {}), stop: () => ipcRenderer.invoke("bf:stop"), onStep: (f) => { const h = (_e, t) => f(t); ipcRenderer.on("bf:step", h); return () => ipcRenderer.removeListener("bf:step", h); } },
  awake: (on) => ipcRenderer.invoke("awake:set", !!on),
  report: { pdf: (name, html) => ipcRenderer.invoke("report:pdf", String(name || ""), String(html || "")) },   // the audit report as a PDF (report.js)
  // Known security holes and end-of-support dates (vuln.js): status() is what is kept here; check(cpe, force) asks NVD about one
  // software version; eol(force) reads the end-of-support dates; setKey(key) keeps the person's own NVD key.
  vuln: { status: () => ipcRenderer.invoke("vuln:status"), check: (cpe, force) => ipcRenderer.invoke("vuln:check", String(cpe || ""), !!force),
    eol: (force) => ipcRenderer.invoke("vuln:eol", !!force), setKey: (k) => ipcRenderer.invoke("vuln:key", String(k || "")) },
  files: {
    // name, bytes (Uint8Array) -> { ok, name, path } or { ok: false } when the person cancelled
    save: (name, bytes) => ipcRenderer.invoke("file:save", name, bytes),
  },
  // VNC: open({ host, port, session }, onData(bytes), onClose()) answers { ok, id }; send(id, bytes); close(id).
  // Remote Desktop: open({ host, port, user, session }) starts this computer's RDP client; answers { ok, client } or { ok: false, message }.
  // Remote Desktop: open() starts this computer's own client; connect() is the one inside the app (screens/Rdp.tsx).
  rdp: {
    open: (o) => ipcRenderer.invoke("rdp:open", o),
    connect: async (opts, h) => { const id = `r${Date.now().toString(36)}${(n++).toString(36)}`; rdps.set(id, h); const r = await ipcRenderer.invoke("rdp:connect", id, opts); if (!r || !r.ok) rdps.delete(id); return r; },
    send: (id, bytes) => ipcRenderer.send("rdp:send", id, bytes),
    took: (id, size) => ipcRenderer.send("rdp:took", id, size),
    close: (id) => ipcRenderer.send("rdp:close", id),
    forget: (o) => ipcRenderer.invoke("rdp:forget", o),
  },
  vnc: {
    open: async (opts, onData, onClose) => { const id = `v${Date.now().toString(36)}${(n++).toString(36)}`; vncs.set(id, { onData, onClose });
      const r = await ipcRenderer.invoke("vnc:open", id, opts); if (!r || !r.ok) vncs.delete(id); return r; },
    send: (id, bytes) => ipcRenderer.invoke("vnc:send", id, Uint8Array.from(bytes)),
    close: (id) => ipcRenderer.invoke("vnc:close", id),
  },
  term: {
    // opts: { proto: "ssh" | "telnet", host, port, user, password, cols, rows, oldSsh, jump: { host, port, user, password },
    //         auth: "password" | "key" | "agent" | "fido" | "cert" | "pkcs11" | "kerberos", keyPath, passphrase,
    //         certPath (an OpenSSH certificate), pkcs11 (a smart card's library), delegate (pass the Kerberos ticket on) }.
    // Answers { ok, id } or { ok: false, code, host, message } (host: which key changed, the device or the jump host;
    // code "need_passphrase" / "bad_passphrase": ask for the key's passphrase). onEnd gets { message, lost } (lost: the link dropped).
    // onPrompt({ instructions, prompts: [{ prompt, echo }] }) answers a sign-in question (a one-time code): a list of answers, or null.
    // onNote(text or ""): something to say beside the terminal (Mosh: no answer for some seconds). opts.mosh: SSH goes on over Mosh.
    open: async (opts, onData, onEnd, onPrompt, onNote) => {
      const id = `t${Date.now().toString(36)}${(n++).toString(36)}`;
      open.set(id, { onData: (d) => { try { onData(d); } catch (e) {} }, onEnd: (i) => { try { onEnd(i); } catch (e) {} }, onPrompt, onNote });
      const r = await ipcRenderer.invoke("term:open", id, opts);
      if (!r || !r.ok) open.delete(id);
      return r;
    },
    write: (id, data) => ipcRenderer.invoke("term:write", id, String(data)),
    // binary(id, true): what the device sends comes to onData as a Uint8Array (file transfers); writeBin sends bytes.
    binary: (id, on) => ipcRenderer.invoke("term:binary", id, !!on),
    writeBin: (id, bytes) => ipcRenderer.invoke("term:writeBin", id, Uint8Array.from(bytes)),
    resize: (id, cols, rows) => ipcRenderer.invoke("term:resize", id, cols, rows),
    close: (id) => ipcRenderer.invoke("term:close", id),
    forgetHost: (host, port) => ipcRenderer.invoke("term:forget", host, port),
    // Choose a private key file: answers { ok, path, locked } (locked: it has a passphrase), { ok: false, message } or null.
    pickKey: () => ipcRenderer.invoke("term:pickKey"),
    // Choose an SSH certificate (kind "cert") or a PKCS#11 library (kind "pkcs11"): { ok, path }, { ok: false, message } or null.
    pickFile: (kind) => ipcRenderer.invoke("term:pickFile", kind === "pkcs11" ? "pkcs11" : "cert"),
    // The smart card library found on this computer { path }, and the Kerberos tickets { ok, principal, text, missing }.
    pkcs11: () => ipcRenderer.invoke("term:pkcs11"),
    kerberos: () => ipcRenderer.invoke("term:kerberos"),
    // Is an SSH agent running on this computer? { ok, path }
    agent: () => ipcRenderer.invoke("term:agent"),
    // A terminal on this computer: open({ proto: "local", shell, cwd, cols, rows }, …) answers { ok, id, mode, shell }
    // (mode "lines": type a line, Enter sends it). shells() answers { shells: [{ id, name, path }], home, platform }.
    shells: () => ipcRenderer.invoke("term:shells"),
    pickDir: () => ipcRenderer.invoke("term:pickDir"),
  },
  // The audit log: add({ kind, session, host, proto, text, via }); list({ q, from, to, session, limit }) newest first;
  // verify() answers { ok, count } or { ok: false, at, message }; export(q) saves a CSV with the Save dialog.
  audit: {
    add: (o) => ipcRenderer.invoke("audit:add", o),
    list: (q) => ipcRenderer.invoke("audit:list", q || {}),
    verify: () => ipcRenderer.invoke("audit:verify"),
    export: (q) => ipcRenderer.invoke("audit:export", q || {}),
    openFolder: () => ipcRenderer.invoke("audit:open"),
  },
  // The problem log (trouble.js): add({ level: "error" | "warning" | "info", area, text, detail }); step(text) says what is
  // being done, kept with the next problem; list({ q, level, limit }) answers { ok, rows } newest first; report() answers
  // { ok, text }; save() asks where to save it; clear() empties it.
  // text(on) turns the daily text files in the NetConfig Log folder on or off; openFolder() opens that folder.
  trouble: {
    add: (o) => ipcRenderer.send("trouble:add", o || {}), step: (t, kind, more) => ipcRenderer.send("trouble:step", String(t || ""), String(kind || ""), String(more || "")),
    list: (q) => ipcRenderer.invoke("trouble:list", q || {}), report: () => ipcRenderer.invoke("trouble:report"),
    save: () => ipcRenderer.invoke("trouble:save"), text: (on) => ipcRenderer.invoke("trouble:text", !!on), clear: () => ipcRenderer.invoke("trouble:clear"), openFolder: () => ipcRenderer.invoke("trouble:open"),
  },
  // Session recordings: start({ session, host, proto, cols, rows, hide: [passwords to take out] }, onEnd) answers { ok, id };
  // data, size, mark (a command that was sent) and hide add to it; stop(id). list() answers { ok, rows, days, canLock };
  // read(id) answers { ok, meta, events, check: { ok, message } }; days(n) deletes recordings older than n days (0: never).
  rec: {
    start: async (o, onEnd) => { const r = await ipcRenderer.invoke("rec:start", o || {}); if (r && r.ok) recL.set(r.id, onEnd || (() => {})); return r; },
    stop: (id) => ipcRenderer.invoke("rec:stop", id),
    data: (id, text) => ipcRenderer.send("rec:data", id, String(text)), size: (id, c, r) => ipcRenderer.send("rec:size", id, c, r),
    mark: (id, text, via) => ipcRenderer.send("rec:mark", id, String(text), String(via || "")), hide: (id, s) => ipcRenderer.send("rec:hide", id, String(s)),
    list: () => ipcRenderer.invoke("rec:list"), read: (id) => ipcRenderer.invoke("rec:read", id), remove: (id) => ipcRenderer.invoke("rec:remove", id),
    days: (d) => ipcRenderer.invoke("rec:days", d), export: (id, kind) => ipcRenderer.invoke("rec:export", id, kind),
  },
  // The SFTP file browser beside an SSH session: open(same sign-in as term.open) answers { ok, id, home }; list(id, dir)
  // answers { ok, path, items: [{ name, dir, link, size, mtime }] }; download and upload use the computer's dialogs.
  sftp: {
    open: (o) => ipcRenderer.invoke("sftp:open", `f${Date.now().toString(36)}${(n++).toString(36)}`, o),
    list: (id, dir) => ipcRenderer.invoke("sftp:list", id, dir),
    download: (id, file) => ipcRenderer.invoke("sftp:download", id, file),
    upload: (id, dir) => ipcRenderer.invoke("sftp:upload", id, dir),
    mkdir: (id, p) => ipcRenderer.invoke("sftp:mkdir", id, p),
    rename: (id, a, b) => ipcRenderer.invoke("sftp:rename", id, a, b),
    remove: (id, p, isDir) => ipcRenderer.invoke("sftp:remove", id, p, !!isDir),
    close: (id) => ipcRenderer.invoke("sftp:close", id),
    onEvent: (f) => { sftpL.add(f); return () => sftpL.delete(f); },
  },
  // SSH port-forwarding tunnels run by the app: start({ type: "L"|"R"|"D", lport, target, tport, host, port, user, password,
  // auth, keyPath, passphrase, oldSsh, jump }) answers { ok, id, ... } or { ok: false, code, message }.
  tunnels: {
    start: async (o) => ipcRenderer.invoke("tun:start", `u${Date.now().toString(36)}${(n++).toString(36)}`, o),
    stop: (id) => ipcRenderer.invoke("tun:stop", id),
    list: () => ipcRenderer.invoke("tun:list"),
    onEvent: (f) => { tunL.add(f); return () => tunL.delete(f); },
  },
  // DNS lookup, WHOIS, mail server test, blacklist, certificate, this computer and the uptime monitor (lookups.js).
  look: {
    dns: (o) => ipcRenderer.invoke("look:dns", o), dnsServers: () => ipcRenderer.invoke("look:dnsServers"),
    rdap: (o) => ipcRenderer.invoke("look:rdap", o), blacklist: (o) => ipcRenderer.invoke("look:blacklist", o), tls: (o) => ipcRenderer.invoke("look:tls", o),
    // smtp(opts, onLine) answers { ok, tls, tlsVersion, trusted, auth, sent, ext, message }; smtpStop(id) ends it.
    smtp: async (o, onLine) => { const id = `m${Date.now().toString(36)}${(j++).toString(36)}`; smtpL.set(id, onLine || (() => {}));
      try { return { ...(await ipcRenderer.invoke("look:smtp", id, o || {})), id }; } finally { smtpL.delete(id); } },
    smtpStop: (id) => ipcRenderer.invoke("look:smtpStop", id),
    thisPc: () => ipcRenderer.invoke("look:thisPc"), probe: (o) => ipcRenderer.invoke("look:probe", o), snmp: (o) => ipcRenderer.invoke("look:snmp", o),
  },
  // SNMP v1, v2c and v3 (snmp.js). target: { host, port, version: "1" | "2c" | "3", community, timeout, retries,
  // v3: { user, level, authProto, authPass, privProto, privPass, context } }. Each answers { ok, rows | tables } or
  // { ok: false, message }; a row is { oid, type, value, hex? }.
  snmp: {
    get: (t, oids) => ipcRenderer.invoke("snmp:get", t, oids), next: (t, oids) => ipcRenderer.invoke("snmp:next", t, oids),
    bulk: (t, oids, nonRep, maxRep) => ipcRenderer.invoke("snmp:bulk", t, oids, nonRep, maxRep),
    set: (t, items) => ipcRenderer.invoke("snmp:set", t, items), table: (t, roots) => ipcRenderer.invoke("snmp:table", t, roots),
    // walk(target, root, { rows(list), end({ ok, count, ms, limited, stopped, message }) }) answers { ok, id }; stop(id) ends it.
    walk: async (t, root, h) => { const id = `w${Date.now().toString(36)}${(j++).toString(36)}`; snmpW.set(id, h || {});
      const r = await ipcRenderer.invoke("snmp:walk", id, t, root); if (!r || !r.ok) snmpW.delete(id); return { ...(r || { ok: false }), id }; },
    stop: (id) => ipcRenderer.invoke("snmp:stop", id),
    traps: { start: (o) => ipcRenderer.invoke("snmp:trapStart", o), stop: () => ipcRenderer.invoke("snmp:trapStop"), status: () => ipcRenderer.invoke("snmp:trapStatus"), send: (o) => ipcRenderer.invoke("snmp:sendTrap", o),
      onTrap: (f) => { trapL.add(f); return () => trapL.delete(f); } },
  },
  // Switch port finder, network jack test and its DHCP check (listener.js).
  //   ifaces() answers { ok, platform, ifaces: [{ name, mac, ip, mask, wifi }] } (wired first)
  //   neighbours({ iface, seconds }, { found(n), line, end({ count, why }) }) answers { ok, id, live, seconds }; n is
  //     { proto: "LLDP" | "CDP", name, portId, portDesc, vlan, voiceVlan, mgmt, desc, platform, caps, poe, from, at, first }
  //   jack({ iface, targets, dnsName, expectDhcp }, { step({ k, state, ... }), end }) runs Link, DHCP, Gateway, DNS, Targets
  //   dhcp({ iface, expect, seconds }) answers { ok, servers: [{ server, ip, router, dns, ms }], rogue: [server], firstMs }
  //   watch({ iface, allowed, dhcpMinutes }, { found({ kind, level, text, ... }), end }) watches for rogue DHCP and IP conflicts
  //   stop(id) ends a listen, a jack test or a watch
  listen: {
    ifaces: () => ipcRenderer.invoke("lis:ifaces"),
    neighbours: lisJob("lis:neighbours"), jack: lisJob("lis:jack"), watch: lisJob("lis:watch"),
    dhcp: (o) => ipcRenderer.invoke("lis:dhcp", o || {}),
    stop: (id) => ipcRenderer.invoke("lis:stop", id),
    // Quick capture: capture({ iface, filter, seconds }, { end({ ok, file, size, seconds, summary, message }) }) answers
    // { ok, id, file }; stop(id) ends it early; show(file) opens its folder.
    capture: lisJob("lis:capStart"), show: (f) => ipcRenderer.invoke("lis:capShow", f),
  },
  // Diagnostics and servers, part two (diag.js): MTR, TLS grade, the SFTP/SCP/HTTP file server, syslog rules and the
  // uptime monitor's status page. mtr(opts, onEvent) and tlsGrade(opts, onStep) answer { ok, id, ... }; stop(id) ends one.
  diag: {
    mtr: async (o, onEvent) => { const id = `d${Date.now().toString(36)}${(j++).toString(36)}`; diagL.set(id, onEvent || (() => {})); const r = await ipcRenderer.invoke("diag:mtr", id, o || {}); if (!r || !r.ok) diagL.delete(id); return { ...(r || { ok: false }), id }; },
    tlsGrade: async (o, onStep) => { const id = `d${Date.now().toString(36)}${(j++).toString(36)}`; diagL.set(id, onStep || (() => {})); try { return { ...(await ipcRenderer.invoke("diag:tlsGrade", id, o || {})), id }; } finally { diagL.delete(id); } },
    stop: (id) => { diagL.delete(id); return ipcRenderer.invoke("diag:stop", id); },
    files: {
      start: (o) => ipcRenderer.invoke("diag:fsStart", o), stop: () => ipcRenderer.invoke("diag:fsStop"), status: () => ipcRenderer.invoke("diag:fsStatus"),
      onEvent: (f) => { fsL.add(f); return () => fsL.delete(f); },
    },
    syslogConfig: (o) => ipcRenderer.invoke("diag:syslogConfig", o),
    status: { start: (o) => ipcRenderer.invoke("diag:statusStart", o), stop: () => ipcRenderer.invoke("diag:statusStop"), update: (s) => ipcRenderer.invoke("diag:statusUpdate", s), state: () => ipcRenderer.invoke("diag:statusState") },
    // notify({ source, severity, title, body, key, repeatMinutes }): through the alert hub (alerts.js) when it is there.
    notify: (o) => ipcRenderer.invoke("diag:notify", o),
  },
  // Toolkit (toolkit.js): packet sender and listener, HTTP / REST tester, iperf3 server and the flow collector.
  tk: {
    send: (o) => ipcRenderer.invoke("tk:send", o),
    listen: async (o, onEvent) => { const id = `l${Date.now().toString(36)}${(j++).toString(36)}`; tkL.set(id, onEvent || (() => {})); const r = await ipcRenderer.invoke("tk:listen", id, o || {}); if (!r || !r.ok) tkL.delete(id); return { ...(r || { ok: false }), id }; },
    unlisten: (id) => { tkL.delete(id); return ipcRenderer.invoke("tk:unlisten", id); },
    http: (o) => ipcRenderer.invoke("tk:http", o),
    iperf: { start: (o) => ipcRenderer.invoke("tk:iperfStart", o), stop: () => ipcRenderer.invoke("tk:iperfStop"), status: () => ipcRenderer.invoke("tk:iperfStatus"), onEvent: (f) => { tkIperf.add(f); return () => tkIperf.delete(f); } },
    flow: { start: (o) => ipcRenderer.invoke("tk:flowStart", o), stop: () => ipcRenderer.invoke("tk:flowStop"), summary: (o) => ipcRenderer.invoke("tk:flowSummary", o), onEvent: (f) => { tkFlow.add(f); return () => tkFlow.delete(f); } },
  },
  net: {
    interfaces: () => ipcRenderer.invoke("net:interfaces"),
    // Wake-on-LAN: wol({ mac, ip, broadcast, port, password }) answers { ok, sent: ["192.168.1.255:9", ...] } or { ok: false, message }.
    wol: (o) => ipcRenderer.invoke("net:wol", o || {}),
    // each of these: (opts, { line, port, host, progress, end }) answers { ok, id } or { ok: false, message }
    ping: job("net:ping"), trace: job("net:trace"), ports: job("net:ports"), scan: job("net:scan"),
    stop: (id) => ipcRenderer.invoke("net:stop", id),
    // IP Scanner rescans on a schedule (ipwatch.js): the runs kept for a job, newest first, and whether the scheduler is there.
    watch: { history: (id) => ipcRenderer.invoke("ipwatch:history", id), available: () => ipcRenderer.invoke("ipwatch:available") },
    tftp: {
      start: (o) => ipcRenderer.invoke("net:tftpStart", o), stop: () => ipcRenderer.invoke("net:tftpStop"),
      status: () => ipcRenderer.invoke("net:tftpStatus"), files: () => ipcRenderer.invoke("net:tftpFiles"),
      pickFolder: (title) => ipcRenderer.invoke("net:pickFolder", title),
      onEvent: (f) => { listeners.tftp.add(f); return () => listeners.tftp.delete(f); },
    },
    // DHCP, DNS and SNTP servers (like Tftpd64's)
    services: {
      status: () => ipcRenderer.invoke("net:svcStatus"),
      sntpStart: (o) => ipcRenderer.invoke("net:sntpStart", o), sntpStop: () => ipcRenderer.invoke("net:sntpStop"),
      dnsStart: (o) => ipcRenderer.invoke("net:dnsStart", o), dnsStop: () => ipcRenderer.invoke("net:dnsStop"),
      dhcpStart: (o) => ipcRenderer.invoke("net:dhcpStart", o), dhcpStop: () => ipcRenderer.invoke("net:dhcpStop"),
      onEvent: (f) => { listeners.svc.add(f); return () => listeners.svc.delete(f); },
    },
    // WiFi analyzer: scan() answers { ok, os, text, connected }; speed({ host, port, seconds, streams }) answers
    // { ok, down, up, pings } (iperf3 -J output each way) or { ok: false, code: "noiperf", message }; pickIperf() chooses iperf3.
    wifi: {
      scan: () => ipcRenderer.invoke("net:wifiScan"),
      // link(): the access point joined now, as the computer's own text { ok, os, text } (the page reads it).
      link: () => ipcRenderer.invoke("net:wifiLink"),
      // beacons(): every access point's raw beacon elements { ok, os, list: [{ bssid, rssi, freq, ie | ie64 }] } or { ok, os, text } (wpa_cli).
      beacons: () => ipcRenderer.invoke("net:wifiBeacons"),
      // ble({ seconds }): the Bluetooth LE devices heard { ok, list: [{ id, name, rssi, n, mfr (hex), services, tx }] } (survey.js).
      ble: (o) => ipcRenderer.invoke("net:bleScan", o || {}),
      // gps: NMEA text from a phone app: start({ host, port }) answers { ok }; onEvent hears { text } and { end: why }.
      gps: { start: (o) => ipcRenderer.invoke("net:gpsStart", o || {}), stop: () => ipcRenderer.invoke("net:gpsStop"), onEvent: (f) => { gpsL.add(f); return () => gpsL.delete(f); } },
      // capture: start({ iface, monitor }) answers { ok, file }; stop() answers { ok, file, size, seconds }.
      capture: { start: (o) => ipcRenderer.invoke("net:captureStart", o), stop: () => ipcRenderer.invoke("net:captureStop"), show: (f) => ipcRenderer.invoke("net:showFile", f) },
      speed: (o) => ipcRenderer.invoke("net:speed", o),
      pickIperf: () => ipcRenderer.invoke("net:pickIperf"),
      // whoami() answers { ok, ip, isp, city, country, colo } (the internet provider, public IP and nearest Cloudflare city).
      whoami: () => ipcRenderer.invoke("net:whoami"),
    },
    syslog: {
      start: (o) => ipcRenderer.invoke("net:syslogStart", o), stop: () => ipcRenderer.invoke("net:syslogStop"),
      status: () => ipcRenderer.invoke("net:syslogStatus"),
      onEvent: (f) => { listeners.syslog.add(f); return () => listeners.syslog.delete(f); },
    },
  },
});
