// NetConfig's local MCP server (the market report's engine E5 and Must 5, 21 Dec 2026): outside AI agents (Claude
// Code, Claude Desktop, Cursor, VS Code and others) can read NetConfig's devices, device facts, config backups and
// their differences, the change jobs and the audit log, and can propose a change. They can never send anything to a
// device: a proposed change arrives in AI change jobs as a draft, which a person must dry-run and approve in NetConfig.
//
// It is off until it is turned on in Settings › AI › Local MCP server. Then it listens on this computer only
// (http://127.0.0.1:<port>/mcp, Streamable HTTP), needs the token shown there (Authorization: Bearer …), refuses
// requests from web pages (the Origin and Host checks against DNS rebinding), hides passwords and keys in every
// config it hands out, and writes each tool call in the audit log.
//
// Protocol: MCP 2026-07-28 (stateless: server/discover, the version in each request's _meta, Mcp-Method and Mcp-Name
// headers, resultType on results) and, for clients that still start with initialize, 2025-11-25, 2025-06-18 and
// 2025-03-26. Answers are single JSON objects; nothing here needs a stream.
const http = require("http");
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");

const NAME = "netconfig", VERSION = () => { try { return process.versions.electron ? require("electron").app.getVersion() : require("../package.json").version; } catch (e) { return "1.0.0"; } };
const MODERN = ["2026-07-28"], LEGACY = ["2025-11-25", "2025-06-18", "2025-03-26"], SUPPORTED = [...MODERN, ...LEGACY];
const DEFAULT_PORT = 47811;
const INSTRUCTIONS = "NetConfig keeps network devices, their facts (model, software, serial), config backups and an audit log on this computer. Read with list_devices, get_device, get_config, diff_configs, search_configs and get_ip_plan. To change a device, call propose_change: it becomes a draft job that a person dry-runs and approves in NetConfig; follow it with get_job. Nothing here sends commands to a device. Passwords and keys in configs are shown as <hidden>.";

// ---- secrets out: the same rules as src/netconfig/grounding.ts (maskSecrets); scripts/test-mcp.cjs checks both agree ----
const SECRET_LINES = [
  [/^(\s*(?:enable )?(?:secret|password)\s+(?:\d+\s+)?)\S+/gim, "$1<hidden>"],
  [/^(\s*username\s+\S+.*?\b(?:secret|password)\s+(?:\d+\s+)?)\S+/gim, "$1<hidden>"],
  [/^(\s*snmp-server community\s+)\S+/gim, "$1<hidden>"],
  [/^(\s*snmp-server (?:user|host)\s+.*?\b(?:auth|priv)\s+\S+\s+)\S+/gim, "$1<hidden>"],
  [/\b((?:pre-shared-key|key-string|authentication-key|md5|ascii-text|encrypted-password|secret|psk|passphrase|password|auth-key|priv-key|community)\s+(?:\d\s+)?)("[^"]*"|\S+)/gi, "$1<hidden>"],
  [/^(\s*(?:tacacs|radius)-server (?:host .*?)?key\s+(?:\d\s+)?)\S+/gim, "$1<hidden>"],
  [/^(\s*key\s+(?:\d\s+)?)\S+$/gim, "$1<hidden>"],
  [/^(\s*set (?:password|passwd|psksecret|secret|key|auth-pwd|priv-pwd|community)\s+)\S+(.*)$/gim, "$1<hidden>"],
  [/\b(password|secret|psk|community|wpa-pre-shared-key|wpa2-pre-shared-key|authentication-password|encryption-password)=("[^"]*"|\S+)/gi, "$1=<hidden>"],
  [/(-----BEGIN [A-Z ]*PRIVATE KEY-----)[\s\S]*?(-----END [A-Z ]*PRIVATE KEY-----)/g, "$1 <hidden> $2"],
];
const mask = (t) => { t = String(t || ""); for (const [re, to] of SECRET_LINES) t = t.replace(re, to); return t; };

// ---- NetConfig's records, as the page saved them ----
const COL = { devices: "netconfig/d/devices", configs: "netconfig/d/configs", facts: "netconfig/d/facts", jobs: "netconfig/d/aijobs", vlans: "netconfig/d/vlans", prefixes: "netconfig/d/prefixes", ips: "netconfig/d/ips" };
const rows = (data, col) => Object.entries(data || {}).filter(([k]) => k.slice(0, k.lastIndexOf("/")) === col).map(([k, v]) => ({ id: k.slice(k.lastIndexOf("/") + 1), ...v }));
const newest = (a, b) => String(b.at).localeCompare(String(a.at));
function findDevice(data, q) {
  const all = rows(data, COL.devices), s = String(q || "").trim().toLowerCase(); if (!s) return null;
  return all.find((d) => d.id === q) || all.find((d) => String(d.name || "").toLowerCase() === s) || all.find((d) => String(d.ip || "") === s) || all.find((d) => String(d.name || "").toLowerCase().includes(s)) || null;
}
const devOut = (d) => ({ id: d.id, name: d.name, ip: d.ip || "", role: d.role || "", vendor: d.vendor || "", model: d.model || "", serial: d.serial || "", firmware: d.firmware || "", location: d.location || "" });
function lineDiff(a, b, max = 400) {
  const A = String(a || "").split(/\r?\n/).filter((l) => l.trim()), B = String(b || "").split(/\r?\n/).filter((l) => l.trim());
  const count = (L) => { const m = new Map(); for (const l of L) m.set(l, (m.get(l) || 0) + 1); return m; };
  const cb = count(B), ca = count(A);
  const removed = A.filter((l) => { const n = cb.get(l) || 0; if (n > 0) { cb.set(l, n - 1); return false; } return true; });
  const added = B.filter((l) => { const n = ca.get(l) || 0; if (n > 0) { ca.set(l, n - 1); return false; } return true; });
  return { added: added.length, removed: removed.length, text: [...removed.slice(0, max).map((l) => `- ${l}`), ...added.slice(0, max).map((l) => `+ ${l}`)].join("\n") };
}

// ---- the tools ----
const str = (description) => ({ type: "string", description });
const arr = (description) => ({ type: "array", items: { type: "string" }, description });
const RO = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };
const TOOLS = [
  { name: "list_devices", title: "List devices", description: "The network devices kept in NetConfig: name, management IP, role, CLI family (vendor), model, serial and software version.",
    inputSchema: { type: "object", properties: { query: str("Only devices whose name, IP, model or role contains this text.") } }, annotations: RO },
  { name: "get_device", title: "Device and its facts", description: "One device with its facts read from the device itself (OS, version, model, serial, modules), its config backups (times only) and its change jobs.",
    inputSchema: { type: "object", properties: { device: str("The device's name, IP address or id.") }, required: ["device"] }, annotations: RO },
  { name: "get_config", title: "Config backup", description: "A saved running config of a device, with passwords, keys and communities shown as <hidden>.",
    inputSchema: { type: "object", properties: { device: str("The device's name, IP address or id."), which: { type: "string", enum: ["latest", "previous"], description: "latest (default) or the one before it." } }, required: ["device"] }, annotations: RO },
  { name: "diff_configs", title: "What changed", description: "The lines removed (-) and added (+) between a device's two newest config backups, secrets hidden.",
    inputSchema: { type: "object", properties: { device: str("The device's name, IP address or id.") }, required: ["device"] }, annotations: RO },
  { name: "search_configs", title: "Search configs", description: "Search the newest config backup of every device for a text or a regular expression; answers the matching lines per device, secrets hidden.",
    inputSchema: { type: "object", properties: { pattern: str("The text to find, or a regular expression when regex is true."), regex: { type: "boolean", description: "Treat pattern as a regular expression (case-insensitive)." } }, required: ["pattern"] }, annotations: RO },
  { name: "list_jobs", title: "Change jobs", description: "The change jobs in NetConfig (draft, dry run done, approved, done, failed, rejected), newest first.",
    inputSchema: { type: "object", properties: { device: str("Only this device's jobs (name, IP or id)."), status: { type: "string", enum: ["draft", "dryrun", "approved", "running", "done", "failed", "rejected"] } } }, annotations: RO },
  { name: "get_job", title: "One change job", description: "One change job in full: its commands, checks and rollback, the dry run's line-by-line result against the saved config, who approved it, what the device answered when it was sent, and every step taken. Use it to follow a change you proposed.",
    inputSchema: { type: "object", properties: { id: str("The job's id, as propose_change or list_jobs gave it.") }, required: ["id"] }, annotations: RO },
  { name: "get_ip_plan", title: "IP plan", description: "NetConfig's IP plan: VLANs, subnets (with gateway and IPv6 prefix) and the addresses kept in each, with the free addresses counted. Use it to find a free address or check a VLAN before proposing a change.",
    inputSchema: { type: "object", properties: { vlan: { type: "integer", description: "Only this VLAN id." }, query: str("Only subnets or addresses whose name, IP or MAC contains this text.") } }, annotations: RO },
  { name: "read_audit_log", title: "Audit log", description: "The newest entries of NetConfig's tamper-evident audit log: who connected to or sent what to which device, and when.",
    inputSchema: { type: "object", properties: { query: str("Only entries containing this text."), limit: { type: "integer", minimum: 1, maximum: 200, description: "How many (default 50)." } } }, annotations: RO },
  { name: "propose_change", title: "Propose a change", description: "Propose a config change for one device. It becomes a DRAFT job in NetConfig › AI change jobs; a person must run its dry run against the saved config and approve it before anything is sent. This tool never sends anything to a device.",
    inputSchema: { type: "object", properties: { device: str("The device's name, IP address or id."), title: str("A short title, e.g. Add VLAN 50 for cameras."), summary: str("What the change does and why, in one or two sentences."),
      commands: arr("The device commands, one per item, in order (enter and leave config mode and save as the device needs)."), verify: arr("Show commands that prove it worked."), rollback: arr("Commands that undo the change."),
      risk: { type: "string", enum: ["low", "medium", "high"] } }, required: ["device", "title", "commands"] },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false } },
];

const text = (o) => ({ content: [{ type: "text", text: typeof o === "string" ? o : JSON.stringify(o, null, 2) }], ...(typeof o === "string" ? {} : { structuredContent: o }) });
const fail = (m) => ({ content: [{ type: "text", text: m }], isError: true });

function callTool(name, a, ctx) {
  a = a && typeof a === "object" ? a : {};
  const data = ctx.loadData() || {};
  const need = () => { const d = findDevice(data, a.device); if (!d) throw { tool: `No device matches "${a.device || ""}". Call list_devices to see them.` }; return d; };
  const cfgs = (d) => rows(data, COL.configs).filter((c) => c.device === d.id).sort(newest);
  if (name === "list_devices") { const q = String(a.query || "").toLowerCase();
    const list = rows(data, COL.devices).filter((d) => !q || `${d.name} ${d.ip} ${d.model} ${d.role} ${d.vendor}`.toLowerCase().includes(q)).map(devOut).sort((x, y) => String(x.name).localeCompare(String(y.name)));
    return text({ devices: list, count: list.length }); }
  if (name === "get_device") { const d = need(), f = rows(data, COL.facts).find((x) => x.id === d.id) || null, cs = cfgs(d);
    return text({ device: devOut(d), facts: f ? { os: f.os, version: f.version, model: f.model, serial: f.serial, hostname: f.hostname, uptime: f.uptime, image: f.image, modules: (f.modules || []).slice(0, 100), readFrom: f.sources || [], at: f.at || f.updatedAt } : null,
      backups: cs.slice(0, 20).map((c) => ({ at: c.at, by: c.by, lines: c.lines })), jobs: rows(data, COL.jobs).filter((j) => j.device === d.id).length }); }
  if (name === "get_config") { const d = need(), cs = cfgs(d), c = a.which === "previous" ? cs[1] : cs[0];
    if (!c) return fail(`${d.name} has no ${a.which === "previous" ? "earlier " : ""}config backup in NetConfig.`);
    return text({ device: d.name, at: c.at, lines: c.lines, config: mask(c.text) }); }
  if (name === "diff_configs") { const d = need(), cs = cfgs(d); if (cs.length < 2) return fail(`${d.name} needs two config backups to compare; it has ${cs.length}.`);
    const df = lineDiff(cs[1].text, cs[0].text); return text({ device: d.name, from: cs[1].at, to: cs[0].at, added: df.added, removed: df.removed, diff: mask(df.text) }); }
  if (name === "search_configs") { const p = String(a.pattern || ""); if (!p) return fail("Give a pattern.");
    let re; try { re = a.regex ? new RegExp(p, "i") : null; } catch (e) { return fail(`That isn't a regular expression: ${e.message}`); }
    const out = [];
    for (const d of rows(data, COL.devices)) { const c = cfgs(d)[0]; if (!c) continue;
      const hits = mask(c.text).split(/\r?\n/).map((l, i) => [i + 1, l]).filter(([, l]) => re ? re.test(l) : l.toLowerCase().includes(p.toLowerCase())).slice(0, 50);
      if (hits.length) out.push({ device: d.name, at: c.at, matches: hits.map(([n, l]) => ({ line: n, text: l })) }); }
    return text({ pattern: p, devices: out.length, results: out }); }
  if (name === "list_jobs") { const d = a.device ? need() : null;
    const js = rows(data, COL.jobs).filter((j) => (!d || j.device === d.id) && (!a.status || j.status === a.status)).sort((x, y) => String(y.createdAt).localeCompare(String(x.createdAt))).slice(0, 100)
      .map((j) => ({ id: j.id, device: j.deviceName, title: j.title, status: j.status, risk: j.risk, source: j.source, created: j.createdAt, approvedBy: j.approvedBy || "", commands: j.commands || [] }));
    return text({ jobs: js, count: js.length }); }
  if (name === "get_job") { const j = rows(data, COL.jobs).find((x) => x.id === String(a.id || "").trim()); if (!j) return fail(`No change job has the id "${a.id || ""}". Call list_jobs to see them.`);
    return text({ id: j.id, device: j.deviceName, title: j.title, status: j.status, risk: j.risk, source: j.source, summary: j.summary || "", request: j.request || "", commands: j.commands || [], verify: j.verify || [], rollback: j.rollback || [],
      dryRun: j.dry ? { at: j.dryAt || "", lines: j.dry.map((x) => ({ command: x.cmd, effect: x.effect, note: x.note || "" })) } : null,
      approvedBy: j.approvedBy || "", approvedAt: j.approvedAt || "", secondApprover: j.secondBy || "", sentAt: j.ranAt || "", output: j.output ? mask(String(j.output)).slice(-8000) : "",
      history: (j.history || []).map((h) => ({ at: h.at, by: h.by, what: h.what })), created: j.createdAt }); }
  if (name === "get_ip_plan") { const q = String(a.query || "").toLowerCase(), want = a.vlan == null || a.vlan === "" ? null : Number(a.vlan);
    const ip4 = (s) => { const m = /^(\d+)\.(\d+)\.(\d+)\.(\d+)$/.exec(String(s || "").trim()); return m && m.slice(1).every((x) => +x < 256) ? ((+m[1] << 24) >>> 0) + (+m[2] << 16) + (+m[3] << 8) + +m[4] : null; };
    const net = (c) => { const m = /^([\d.]+)\/(\d+)$/.exec(String(c || "").trim()); const b = m && ip4(m[1]), n = m ? +m[2] : -1; if (b == null || n < 0 || n > 32) return null; const size = 2 ** (32 - n), lo = Math.floor(b / size) * size; return { lo, hi: lo + size - 1, usable: n >= 31 ? size : size - 2 }; };
    const ips = rows(data, COL.ips), vlans = rows(data, COL.vlans), out = [];
    for (const p of rows(data, COL.prefixes)) { if (want != null && Number(p.vlan) !== want) continue; const n = net(p.cidr);
      const inside = ips.filter((i) => { const v = ip4(i.ip); return n && v != null && v >= n.lo && v <= n.hi; });
      const hit = !q || `${p.cidr} ${p.name || ""}`.toLowerCase().includes(q); const ipsOut = inside.filter((i) => hit || `${i.ip} ${i.name || ""} ${i.mac || ""}`.toLowerCase().includes(q));
      if (!hit && !ipsOut.length) continue; const v = vlans.find((x) => Number(x.vid) === Number(p.vlan));
      out.push({ cidr: p.cidr, name: p.name || "", vlan: p.vlan ?? null, vlanName: v ? v.name || "" : "", gateway: p.gateway || "", ipv6: p.ipv6 || "", site: p.hotel ?? null,
        used: inside.length + (p.gateway ? 1 : 0), free: n ? Math.max(0, n.usable - inside.length - (p.gateway && !inside.some((i) => i.ip === p.gateway) ? 1 : 0)) : null,
        addresses: ipsOut.slice(0, 500).map((i) => ({ ip: i.ip, name: i.name || "", mac: i.mac || "" })) }); }
    return text({ vlans: vlans.filter((v) => want == null || Number(v.vid) === want).map((v) => ({ vlan: v.vid, name: v.name || "", site: v.hotel ?? null })).sort((x, y) => x.vlan - y.vlan), subnets: out, count: out.length }); }
  if (name === "read_audit_log") { const lim = Math.max(1, Math.min(200, Number(a.limit) || 50));
    return text({ entries: ctx.auditList({ q: a.query || "", limit: lim }).map((e) => ({ seq: e.seq, at: e.at, user: e.user, kind: e.kind, session: e.session, device: e.host, text: e.text, via: e.via || "" })) }); }
  if (name === "propose_change") { const d = need(), lines = (v) => (Array.isArray(v) ? v : typeof v === "string" ? v.split(/\r?\n/) : []).map((x) => String(x).replace(/\s+$/, "")).filter((x) => x.trim()).slice(0, 500);
    const cmds = lines(a.commands); if (!cmds.length) return fail("Give the commands, one per item.");
    const job = { id: crypto.randomBytes(6).toString("hex"), device: d.id, deviceName: d.name, title: String(a.title || "Proposed change").slice(0, 120), request: String(a.title || "").slice(0, 500), summary: String(a.summary || "").slice(0, 4000),
      commands: cmds, verify: lines(a.verify), rollback: lines(a.rollback), risk: ["low", "medium", "high"].includes(a.risk) ? a.risk : "medium", client: ctx.client || "" };
    if (!ctx.propose(job)) return fail("NetConfig's window isn't open, so the job can't be added. Open NetConfig and try again.");
    return text({ job: job.id, status: "draft", device: d.name, message: "The change is a draft job in NetConfig › AI change jobs. A person must run its dry run and approve it there; nothing has been sent to the device." }); }
  return null;
}

// ---- the HTTP side ----
const b64 = (v) => { const m = /^=\?base64\?(.*)\?=$/.exec(String(v || "")); return m ? Buffer.from(m[1], "base64").toString("utf8") : v; };
const localHost = (h, port) => { const s = String(h || "").toLowerCase(); return [`127.0.0.1:${port}`, `localhost:${port}`, `[::1]:${port}`].includes(s); };
const okOrigin = (o) => { if (!o) return true; try { const u = new URL(o); return /^https?:$/.test(u.protocol) && ["127.0.0.1", "localhost", "[::1]"].includes(u.hostname); } catch (e) { return false; } };
const same = (a, b) => { const x = Buffer.from(String(a || "")), y = Buffer.from(String(b || "")); return x.length === y.length && crypto.timingSafeEqual(x, y); };

function makeHandler(ctx) {
  return (req, res) => {
    const send = (status, body, extra = {}) => { const s = body === undefined ? "" : JSON.stringify(body); res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store", ...extra }); res.end(s); };
    const err = (status, id, code, message, data) => send(status, { jsonrpc: "2.0", id: id === undefined ? null : id, error: { code, message, ...(data ? { data } : {}) } });
    const port = ctx.port();
    if (!localHost(req.headers.host, port) || !okOrigin(req.headers.origin)) return err(403, null, -32600, "Forbidden: NetConfig's MCP server only answers this computer.");
    const url = (req.url || "").split("?")[0];
    if (url !== "/mcp") return send(404, { error: "Not found. The MCP endpoint is /mcp." });
    if (req.method !== "POST") return send(405, { error: "Use POST." }, { allow: "POST" });
    const auth = String(req.headers.authorization || ""), tok = auth.replace(/^Bearer\s+/i, "");
    if (!/^Bearer\s+/i.test(auth) || !same(tok, ctx.token())) { ctx.audit({ kind: "mcp", session: "MCP server", text: "refused: wrong or missing token" }); return err(401, null, -32001, "Unauthorized: send the token from NetConfig › Settings › AI › Local MCP server as Authorization: Bearer <token>.", undefined); }
    let body = "", big = false;
    req.on("data", (c) => { body += c; if (body.length > 1e6) { big = true; req.destroy(); } });
    req.on("end", () => {
      if (big) return;
      let m; try { m = JSON.parse(body); } catch (e) { return err(400, null, -32700, "Parse error"); }
      if (Array.isArray(m) || !m || m.jsonrpc !== "2.0" || typeof m.method !== "string") return err(400, m && m.id, -32600, "Invalid request: one JSON-RPC 2.0 request per POST.");
      const isNote = m.id === undefined || m.id === null;
      if (isNote) { res.writeHead(202); return res.end(); }
      const params = m.params && typeof m.params === "object" ? m.params : {}, meta = params._meta || {};
      const hv = req.headers["mcp-protocol-version"], bv = meta["io.modelcontextprotocol/protocolVersion"];
      const client = (meta["io.modelcontextprotocol/clientInfo"] && meta["io.modelcontextprotocol/clientInfo"].name) || String(req.headers["user-agent"] || "").slice(0, 60);
      const modern = !!bv || MODERN.includes(hv);
      // Modern requests: the version, method and name headers must match the body.
      if (modern) {
        const v = bv || hv;
        if (!SUPPORTED.includes(v) || LEGACY.includes(v) && !!bv) return err(400, m.id, -32022, `Unsupported protocol version ${v}.`, { supported: SUPPORTED, requested: v });
        if (!hv || hv !== v) return err(400, m.id, -32020, `Header mismatch: MCP-Protocol-Version ${hv ? `'${hv}'` : "is missing"}, the body says '${v}'.`);
        if (req.headers["mcp-method"] !== m.method) return err(400, m.id, -32020, `Header mismatch: Mcp-Method ${req.headers["mcp-method"] ? `'${req.headers["mcp-method"]}'` : "is missing"}, the body says '${m.method}'.`);
        if (m.method === "tools/call" && b64(req.headers["mcp-name"]) !== params.name) return err(400, m.id, -32020, `Header mismatch: Mcp-Name ${req.headers["mcp-name"] ? `'${req.headers["mcp-name"]}'` : "is missing"}, the body says '${params.name}'.`);
      } else if (hv && !SUPPORTED.includes(hv)) return err(400, m.id, -32600, `Unsupported protocol version ${hv}.`, { supported: SUPPORTED, requested: hv });
      const serverInfo = { name: NAME, title: "NetConfig", version: VERSION() };
      const ok = (result) => send(200, { jsonrpc: "2.0", id: m.id, result: modern ? { resultType: "complete", ...result, _meta: { ...(result._meta || {}), "io.modelcontextprotocol/serverInfo": serverInfo } } : result });
      const notFound = () => modern ? err(404, m.id, -32601, `Method not found: ${m.method}`) : err(200, m.id, -32601, `Method not found: ${m.method}`);
      switch (m.method) {
        case "server/discover": return ok({ supportedVersions: SUPPORTED, capabilities: { tools: {} }, instructions: INSTRUCTIONS, ttlMs: 3600000, cacheScope: "private" });
        case "initialize": { if (modern) return notFound(); const want = params.protocolVersion; ctx.audit({ kind: "mcp", session: "MCP server", text: `connected: ${(params.clientInfo && params.clientInfo.name) || client || "a client"}` });
          return ok({ protocolVersion: SUPPORTED.includes(want) && !MODERN.includes(want) ? want : LEGACY[0], capabilities: { tools: {} }, serverInfo, instructions: INSTRUCTIONS }); }
        case "ping": return modern ? notFound() : ok({});
        case "tools/list": return ok({ tools: TOOLS, ...(modern ? { ttlMs: 3600000, cacheScope: "private" } : {}) });
        case "tools/call": {
          const t = TOOLS.find((x) => x.name === params.name); if (!t) return err(modern ? 400 : 200, m.id, -32602, `Unknown tool: ${params.name}`);
          let r; try { r = callTool(t.name, params.arguments, { ...ctx, client }); } catch (e) { r = e && e.tool ? fail(e.tool) : fail(`NetConfig couldn't do that: ${(e && e.message) || e}`); }
          ctx.audit({ kind: "mcp", session: "MCP server", host: (params.arguments && params.arguments.device) || "", text: `${t.name}${r.isError ? " (error)" : ""}${client ? ` · ${client}` : ""}`.slice(0, 400), via: "MCP" });
          return ok(r); }
        default: return notFound();
      }
    });
  };
}

// ---- settings and the server's life ----
let server = null, conf = null, opts = null;
const FILE = () => path.join(opts.dir(), "mcp.json");
function readConf() {
  if (conf) return conf;
  let c = {}; try { c = JSON.parse(fs.readFileSync(FILE(), "utf8")); } catch (e) {}
  let token = ""; try { token = c.token ? opts.decrypt(c.token) : ""; } catch (e) {}
  conf = { on: !!c.on, port: Number(c.port) >= 1024 && Number(c.port) <= 65535 ? Number(c.port) : DEFAULT_PORT, token: token || crypto.randomBytes(24).toString("base64url") };
  if (!token) writeConf();
  return conf;
}
function writeConf() { fs.mkdirSync(path.dirname(FILE()), { recursive: true }); fs.writeFileSync(FILE(), JSON.stringify({ on: conf.on, port: conf.port, token: opts.encrypt(conf.token) }), { mode: 0o600 }); }
const url = () => `http://127.0.0.1:${readConf().port}/mcp`;
function status() { const c = readConf(); return { on: c.on, running: !!(server && server.listening), port: c.port, url: url(), token: c.token, error: lastError,
  claudeCode: `claude mcp add --transport http netconfig ${url()} --header "Authorization: Bearer ${c.token}"`,
  json: JSON.stringify({ mcpServers: { netconfig: { type: "http", url: url(), headers: { Authorization: `Bearer ${c.token}` } } } }, null, 2) }; }
let lastError = "";
function stop() { return new Promise((r) => { if (!server) return r(); const s = server; server = null; s.close(() => r()); s.closeAllConnections && s.closeAllConnections(); }); }
function start() {
  return new Promise((r) => { const c = readConf(); lastError = "";
    const s = http.createServer(makeHandler({ ...opts.ctx, port: () => readConf().port, token: () => readConf().token }));
    s.on("error", (e) => { lastError = e.code === "EADDRINUSE" ? `Port ${c.port} is in use by another program. Choose another port.` : e.message; server = null; r(); });
    s.listen(c.port, "127.0.0.1", () => { server = s; r(); }); });
}
async function apply() { await stop(); if (readConf().on) await start(); return status(); }

// o: { dir(), encrypt(s), decrypt(s), ctx: { loadData(), auditList(q), audit(entry), propose(job) } }; fromApp checks the page.
function register(fromApp, o) {
  const { ipcMain } = require("electron"); opts = o;
  ipcMain.handle("mcp:status", (e) => (fromApp(e) ? status() : { on: false }));
  ipcMain.handle("mcp:set", async (e, x) => { if (!fromApp(e)) return { ok: false }; x = x || {}; const c = readConf();
    if (x.port !== undefined) { const p = Number(x.port); if (!(p >= 1024 && p <= 65535)) return { ok: false, message: "Choose a port from 1024 to 65535." }; c.port = p; }
    if (x.on !== undefined) c.on = !!x.on; writeConf(); const s = await apply();
    o.ctx.audit({ kind: "mcp", session: "MCP server", text: s.running ? `turned on at ${s.url}` : c.on ? `couldn't start: ${s.error}` : "turned off" });
    return { ok: !c.on || s.running, ...s, message: s.error || undefined }; });
  ipcMain.handle("mcp:newToken", async (e) => { if (!fromApp(e)) return { ok: false }; readConf().token = crypto.randomBytes(24).toString("base64url"); writeConf(); o.ctx.audit({ kind: "mcp", session: "MCP server", text: "new token: the old one no longer works" }); return { ok: true, ...status() }; });
  if (readConf().on) start();
}

module.exports = { register, stop, _test: { makeHandler, callTool, mask, TOOLS, SUPPORTED, lineDiff, setOpts: (o) => { opts = o; conf = null; }, start, stop, status, apply } };
