// The local MCP server (electron/mcp.js): runs it on a free port with test data, and checks the token, the Origin and
// Host checks, the 2026-07-28 stateless protocol (server/discover, headers that must match the body, version errors),
// the older initialize handshake, each tool, that secrets never leave, and that propose_change only makes a draft.
const http = require("http");
const fs = require("fs");
const os = require("os");
const path = require("path");
const mcp = require("../electron/mcp");

let bad = 0;
const ok = (c, m) => { if (c) console.log("  ✓", m); else { bad++; console.log("  ✗", m); } };

const DATA = {
  "netconfig/d/devices/d1": { name: "SW-CORE-1", ip: "10.99.0.2", vendor: "ios", role: "Core switch", model: "C9300-48P" },
  "netconfig/d/devices/d2": { name: "FW-HQ", ip: "10.99.0.1", vendor: "fortios", role: "Firewall" },
  "netconfig/d/configs/c1": { device: "d1", at: "2026-12-01T10:00:00Z", lines: 4, text: "hostname SW-CORE-1\nenable secret 9 $9$oldsecret\nsnmp-server community TopSecret RO\nvlan 10\n" },
  "netconfig/d/configs/c2": { device: "d1", at: "2026-12-20T10:00:00Z", lines: 5, text: "hostname SW-CORE-1\nenable secret 9 $9$newsecret\nsnmp-server community TopSecret RO\nvlan 10\nvlan 50\n name CCTV\n" },
  "netconfig/d/facts/d1": { os: "Cisco IOS XE", version: "17.9.4a", model: "C9300-48P", serial: "FCW2233L0AB", sources: ["show version"] },
  "netconfig/d/aijobs/j1": { device: "d1", deviceName: "SW-CORE-1", title: "Add VLAN 50", status: "done", risk: "low", source: "ai", createdAt: "2026-12-20T09:00:00Z", commands: ["vlan 50"],
    dry: [{ cmd: "vlan 50", kind: "change", effect: "new", note: "Adds" }], dryAt: "2026-12-20T09:05:00Z", approvedBy: "max", output: "SW-CORE-1(config)# snmp-server community Hidden99 RO", history: [{ at: "2026-12-20T09:00:00Z", by: "max", what: "Drafted" }] },
  "netconfig/d/vlans/v1": { hotel: 1, vid: 20, name: "STAFF" },
  "netconfig/d/vlans/v2": { hotel: 1, vid: 30, name: "CCTV" },
  "netconfig/d/prefixes/p1": { hotel: 1, cidr: "10.20.0.0/24", vlan: 20, name: "Staff", gateway: "10.20.0.1" },
  "netconfig/d/prefixes/p2": { hotel: 1, cidr: "10.30.0.0/29", vlan: 30, name: "Cameras", gateway: "10.30.0.1" },
  "netconfig/d/ips/i1": { hotel: 1, ip: "10.20.0.10", name: "printer-2f", mac: "aa:bb:cc:00:00:01" },
  "netconfig/d/ips/i2": { hotel: 1, ip: "10.30.0.2", name: "cam-lobby" },
  "netconfig/d/ips/i3": { hotel: 1, ip: "10.30.0.3", name: "cam-door" },
};
const audit = [], proposed = [];
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ncmcp-"));

async function main() {
  // a free port
  const port = await new Promise((r) => { const s = http.createServer(); s.listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => r(p)); }); });
  fs.writeFileSync(path.join(dir, "mcp.json"), JSON.stringify({ on: true, port, token: "p:test-token-123" }));
  mcp._test.setOpts({ dir: () => dir, encrypt: (t) => "p:" + t, decrypt: (t) => t.replace(/^p:/, ""),
    ctx: { loadData: () => DATA, auditList: () => [{ seq: 1, at: "2026-12-20T10:00:00Z", user: "max", kind: "command", session: "SW-CORE-1", host: "10.99.0.2", text: "show vlan" }],
      audit: (x) => audit.push(x), propose: (j) => { proposed.push(j); return true; } } });
  const st = await mcp._test.apply();
  ok(st.running && st.url === `http://127.0.0.1:${port}/mcp`, "the server runs on 127.0.0.1");
  ok(/claude mcp add --transport http netconfig/.test(st.claudeCode) && /Bearer test-token-123/.test(st.claudeCode), "the Claude Code command carries the address and token");

  const post = (body, h = {}, p = "/mcp", method = "POST") => new Promise((res, rej) => {
    const data = body === undefined ? "" : JSON.stringify(body);
    const req = http.request({ host: "127.0.0.1", port, path: p, method, headers: { "content-type": "application/json", accept: "application/json, text/event-stream", authorization: "Bearer test-token-123", ...h } }, (r) => {
      let t = ""; r.on("data", (c) => (t += c)); r.on("end", () => { let j = null; try { j = JSON.parse(t); } catch (e) {} res({ status: r.statusCode, json: j }); }); });
    req.on("error", rej); req.end(data); });
  const V = "2026-07-28", meta = { "io.modelcontextprotocol/protocolVersion": V, "io.modelcontextprotocol/clientInfo": { name: "test-client", version: "1" }, "io.modelcontextprotocol/clientCapabilities": {} };
  const modern = (method, params = {}, extra = {}) => post({ jsonrpc: "2.0", id: 1, method, params: { ...params, _meta: meta } }, { "mcp-protocol-version": V, "mcp-method": method, ...(params.name ? { "mcp-name": params.name } : {}), ...extra });
  const call = async (name, args) => { const r = await modern("tools/call", { name, arguments: args }); return { ...r, body: r.json && r.json.result && r.json.result.content && r.json.result.content[0].text, res: r.json && r.json.result }; };

  console.log("Who may ask");
  ok((await post({ jsonrpc: "2.0", id: 1, method: "server/discover" }, { authorization: "" })).status === 401, "no token: 401");
  ok((await post({ jsonrpc: "2.0", id: 1, method: "server/discover" }, { authorization: "Bearer wrong" })).status === 401, "wrong token: 401");
  ok((await post({ jsonrpc: "2.0", id: 1, method: "server/discover" }, { origin: "https://evil.example" })).status === 403, "a web page's Origin: 403");
  ok((await post({ jsonrpc: "2.0", id: 1, method: "server/discover" }, { host: "evil.example:80" })).status === 403, "another Host (DNS rebinding): 403");
  ok((await post(undefined, {}, "/mcp", "GET")).status === 405, "GET: 405");
  ok((await post({}, {}, "/other")).status === 404, "another path: 404");
  ok(audit.some((a) => /refused/.test(a.text)), "a refused call is audited");

  console.log("2026-07-28");
  const d = await modern("server/discover");
  ok(d.status === 200 && d.json.result.resultType === "complete" && d.json.result.supportedVersions.includes(V) && d.json.result.capabilities.tools && d.json.result.ttlMs > 0, "server/discover");
  ok(d.json.result._meta["io.modelcontextprotocol/serverInfo"].name === "netconfig", "serverInfo in _meta");
  const tl = await modern("tools/list"); const names = tl.json.result.tools.map((t) => t.name);
  ok(names.join() === "list_devices,get_device,get_config,diff_configs,search_configs,list_jobs,get_job,get_ip_plan,read_audit_log,propose_change", "tools/list in a fixed order");
  ok(tl.json.result.tools.filter((t) => t.annotations.readOnlyHint).length === 9, "nine tools only read");
  const mm = await post({ jsonrpc: "2.0", id: 1, method: "tools/list", params: { _meta: meta } }, { "mcp-protocol-version": V, "mcp-method": "tools/call" });
  ok(mm.status === 400 && mm.json.error.code === -32020, "Mcp-Method that doesn't match: HeaderMismatch");
  const nm = await post({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "list_devices", arguments: {}, _meta: meta } }, { "mcp-protocol-version": V, "mcp-method": "tools/call" });
  ok(nm.status === 400 && nm.json.error.code === -32020, "tools/call without Mcp-Name: HeaderMismatch");
  const b64 = await post({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "list_devices", arguments: {}, _meta: meta } }, { "mcp-protocol-version": V, "mcp-method": "tools/call", "mcp-name": `=?base64?${Buffer.from("list_devices").toString("base64")}?=` });
  ok(b64.status === 200, "a Base64 Mcp-Name is decoded");
  const uv = await post({ jsonrpc: "2.0", id: 1, method: "tools/list", params: { _meta: { ...meta, "io.modelcontextprotocol/protocolVersion": "2099-01-01" } } }, { "mcp-protocol-version": "2099-01-01", "mcp-method": "tools/list" });
  ok(uv.status === 400 && uv.json.error.code === -32022 && uv.json.error.data.supported.includes(V), "an unknown version: UnsupportedProtocolVersion with the list");
  const nf = await modern("resources/list");
  ok(nf.status === 404 && nf.json.error.code === -32601, "an unknown method: 404, -32601");
  ok((await post({ jsonrpc: "2.0", method: "notifications/initialized" })).status === 202, "a notification: 202");

  console.log("Older clients (initialize)");
  const ini = await post({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "old", version: "1" } } });
  ok(ini.status === 200 && ini.json.result.protocolVersion === "2025-06-18" && ini.json.result.capabilities.tools && ini.json.result.serverInfo.name === "netconfig", "initialize answers the client's version");
  const ini2 = await post({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2024-01-01", capabilities: {} } });
  ok(ini2.json.result.protocolVersion === "2025-11-25", "an unknown old version gets 2025-11-25");
  const old = await post({ jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "list_devices", arguments: {} } }, { "mcp-protocol-version": "2025-11-25" });
  ok(old.status === 200 && !old.json.result.resultType && /SW-CORE-1/.test(old.json.result.content[0].text), "an older client's tools/call");
  ok((await post({ jsonrpc: "2.0", id: 3, method: "ping" }, { "mcp-protocol-version": "2025-11-25" })).json.result, "ping for older clients");

  console.log("Tools");
  let r = await call("list_devices", { query: "fw" }); ok(r.res.structuredContent.count === 1 && r.res.structuredContent.devices[0].name === "FW-HQ", "list_devices with a query");
  r = await call("get_device", { device: "10.99.0.2" }); ok(r.res.structuredContent.facts.serial === "FCW2233L0AB" && r.res.structuredContent.backups.length === 2 && r.res.structuredContent.jobs === 1, "get_device by IP: facts, backups, jobs");
  r = await call("get_config", { device: "SW-CORE-1" }); ok(/vlan 50/.test(r.body) && !/newsecret|TopSecret/.test(r.body) && /<hidden>/.test(r.body), "get_config: newest, secrets hidden");
  r = await call("get_config", { device: "SW-CORE-1", which: "previous" }); ok(!/vlan 50/.test(r.body) && !/oldsecret/.test(r.body), "get_config previous");
  r = await call("diff_configs", { device: "SW-CORE-1" }); ok(/\+ vlan 50/.test(r.body) && r.res.structuredContent.added === 3 && !/newsecret|oldsecret/.test(r.body), "diff_configs, secrets hidden");
  r = await call("search_configs", { pattern: "^vlan \\d+", regex: true }); ok(r.res.structuredContent.results[0].matches.length === 2, "search_configs with a regex");
  r = await call("search_configs", { pattern: "TopSecret" }); ok(r.res.structuredContent.devices === 0, "search_configs can't find a hidden secret");
  r = await call("list_jobs", { status: "done" }); ok(r.res.structuredContent.count === 1, "list_jobs");
  r = await call("get_job", { id: "j1" }); ok(r.res.structuredContent.dryRun.lines[0].effect === "new" && r.res.structuredContent.approvedBy === "max" && r.res.structuredContent.history.length === 1, "get_job: dry run, approver, history");
  ok(!/Hidden99/.test(r.body) && /<hidden>/.test(r.body), "get_job hides secrets in what the device answered");
  r = await call("get_job", { id: "nope" }); ok(r.res.isError && /list_jobs/.test(r.body), "an unknown job is a tool error");
  r = await call("get_ip_plan", {}); const sub = r.res.structuredContent.subnets; ok(r.res.structuredContent.vlans.length === 2 && sub.length === 2, "get_ip_plan: every VLAN and subnet");
  const stf = sub.find((x) => x.vlan === 20), cam = sub.find((x) => x.vlan === 30);
  ok(stf.free === 252 && stf.addresses[0].name === "printer-2f" && stf.vlanName === "STAFF", "a /24 with a gateway and one address has 252 free");
  ok(cam.free === 3 && cam.addresses.length === 2, "a /29 with a gateway and two cameras has 3 free");
  r = await call("get_ip_plan", { vlan: 30 }); ok(r.res.structuredContent.count === 1 && r.res.structuredContent.vlans[0].name === "CCTV", "get_ip_plan for one VLAN");
  r = await call("get_ip_plan", { query: "printer" }); ok(r.res.structuredContent.count === 1 && r.res.structuredContent.subnets[0].addresses.length === 1, "get_ip_plan with a query");
  r = await call("read_audit_log", { limit: 5 }); ok(r.res.structuredContent.entries[0].text === "show vlan", "read_audit_log");
  r = await call("get_device", { device: "nope" }); ok(r.res.isError && /No device matches/.test(r.body), "an unknown device is a tool error");
  r = await call("propose_change", { device: "SW-CORE-1", title: "Add VLAN 60", commands: ["conf t", "vlan 60", " name VOICE", "end"], rollback: ["conf t", "no vlan 60", "end"], risk: "low" });
  ok(r.res.structuredContent.status === "draft" && proposed.length === 1 && proposed[0].device === "d1" && proposed[0].commands.length === 4 && proposed[0].client === "test-client", "propose_change hands a draft to the app");
  ok(/nothing has been sent/.test(r.body), "and says nothing was sent");
  ok(audit.filter((a) => a.kind === "mcp" && a.via === "MCP").length >= 10, "every tool call is audited");

  console.log("Secrets: the server hides the same as grounding.ts");
  const src = (f) => fs.readFileSync(path.join(__dirname, "..", f), "utf8").match(/const SECRET_LINES[^=]*=\s*\[([\s\S]*?)\n\];/)[1].replace(/\s+/g, "");
  ok(src("electron/mcp.js") === src("src/netconfig/grounding.ts"), "the two lists of rules are the same");

  await mcp._test.stop();
  console.log(bad ? `FAIL: ${bad} checks failed` : "PASS: the local MCP server");
  process.exit(bad ? 1 : 0);
}
main().catch((e) => { console.error(e); process.exit(1); });
