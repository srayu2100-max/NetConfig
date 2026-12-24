// The company systems NetConfig talks to, against stand-in servers on this computer: the password vaults, the ticket systems
// and writing back to NetBox. Run: node scripts/test-links-out.cjs
const http = require("http"), fs = require("fs"), os = require("os"), path = require("path"), M = require("module");
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "nc-out-")), load = M._load;
const electron = { app: { getPath: () => dir }, ipcMain: { handle: () => {} }, safeStorage: { isEncryptionAvailable: () => true, encryptString: (s) => Buffer.from([...Buffer.from(s)].map((b) => b ^ 90)), decryptString: (b) => Buffer.from([...b].map((x) => x ^ 90)).toString() } };
M._load = function (n, ...a) { return n === "electron" ? electron : load.call(this, n, ...a); };
const X = require("../electron/extvault"), T = require("../electron/tickets"), N = require("../electron/netbox"), { base } = require("../electron/ask");
let bad = 0; const ok = (c, m) => { console.log(`${c ? "✓" : "✗"} ${m}`); if (!c) bad++; };
const seen = []; let F = () => [404, {}];
const srv = http.createServer((q, r) => { let b = ""; q.on("data", (d) => (b += d)); q.on("end", () => { let body = b; try { body = JSON.parse(b); } catch (e) {} const x = { m: q.method, u: q.url, h: q.headers, b: body }; seen.push(x); const [s, j, h] = F(x); r.writeHead(s, { "content-type": "application/json", ...(h || {}) }); r.end(JSON.stringify(j)); }); });
const fails = async (p, re) => { try { await p; return false; } catch (e) { return re.test(e.message) || (console.log("   got:", e.message), false); } };
(async () => {
  await new Promise((r) => srv.listen(0, "127.0.0.1", r)); const U = `http://127.0.0.1:${srv.address().port}`;
  const throws = (f) => { try { f(); return false; } catch (e) { return true; } };
  ok(throws(() => base("http://vault.example.com")) && throws(() => base("https://u:p@x.example.com")) && base("https://x.example.com/a/") === "https://x.example.com/a", "a password never goes to a plain http address");

  // Over HTTPS, as every real server is (24 Dec 2026: this was missing, and an option Node refuses broke every HTTPS call).
  { const cp = require("child_process"), https = require("https"), k = path.join(dir, "k.pem"), c = path.join(dir, "ca.pem"); cp.execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", k, "-out", c, "-days", "9", "-subj", "/CN=localhost", "-addext", "subjectAltName=DNS:localhost"], { stdio: "ignore" });
    let hits = 0; const s = https.createServer({ key: fs.readFileSync(k), cert: fs.readFileSync(c) }, (q, r) => { hits++; r.end(JSON.stringify({ data: { data: { password: "tls" }, metadata: {} } })); }); await new Promise((r) => s.listen(0, "localhost", r)); const u = `https://localhost:${s.address().port}`;
    const a = X.save({ type: "hashicorp", name: "TLS", url: u, auth: "token", secret: "t", ca: c }), b = X.save({ type: "hashicorp", name: "TLS2", url: u, auth: "token", secret: "t" });
    ok(await X.read({ src: a.connection.id, path: "secret/x", field: "password" }) === "tls" && hits === 1, "HTTPS works with the company's own CA file"); ok(await fails(X.read({ src: b.connection.id, path: "secret/x", field: "password" }), /isn't trusted/) && hits === 1, "without it, an unknown certificate is refused before anything is sent"); s.close(); }

  // HashiCorp: a token, KV version 2 then version 1; a role that signs in once and is asked again only when its token ends.
  F = (x) => (x.u === "/v1/secret/data/net/core" && x.h["x-vault-token"] === "t0k" && x.h["x-vault-namespace"] === "ops" ? [200, { data: { data: { password: "s3cret!", user: "admin" }, metadata: {} } }] : x.u === "/v1/kv1/old" ? [200, { data: { password: "v1pw" } }] : x.u === "/v1/secret/data/no" || x.u === "/v1/secret/no" ? [403, {}] : [404, {}]);
  const h = X.save({ type: "hashicorp", name: "HQ Vault", url: U, namespace: "ops", auth: "token", secret: "t0k" }), H = h.connection;
  ok(h.ok && !JSON.stringify(h).includes("t0k") && !fs.readFileSync(path.join(dir, "vault-connections.json"), "utf8").includes("t0k"), "the vault's token is sealed and never goes back to the page");
  ok(await X.read({ src: H.id, path: "secret/net/core", field: "password" }) === "s3cret!" && await X.read({ src: H.id, path: "kv1/old", field: "password" }) === "v1pw", "HashiCorp: KV version 2 and version 1");
  ok(await fails(X.read({ src: H.id, path: "secret/net/core", field: "pw" }), /no field "pw".*password, user/) && await fails(X.read({ src: H.id, path: "secret/no", field: "x" }), /no right/) && await fails(X.read({ src: H.id, path: "secret/gone" }), /nothing at that path/) && await fails(X.read({ src: H.id, path: "secret/../sys/x" }), /isn't right/), "a wrong field, no right, no such path, and a path with .. each say what is wrong");
  ok(await X.resolve("plain") === "plain" && await X.resolve('ncref:{"src":"' + H.id + '","path":"secret/net/core","field":"password"}') === "s3cret!" && await fails(X.resolve('ncref:{"src":"gone","path":"a/b"}'), /was removed/), "a scheduled backup's reference is read when it runs");
  ok(!X.save({ id: H.id, type: "hashicorp", url: "https://evil.example.com", auth: "token" }).ok, "a kept token is not sent to a changed address");
  seen.length = 0; F = (x) => (x.u === "/v1/auth/approle/login" ? [200, { auth: { client_token: "abc", lease_duration: 3600 } }] : x.h["x-vault-token"] === "abc" ? [200, { data: { data: { password: "p" } } }] : [403, {}]);
  const A = X.save({ type: "hashicorp", url: U, auth: "approle", user: "role-1", secret: "sid" }).connection; await X.read({ src: A.id, path: "s/a" }); await X.read({ src: A.id, path: "s/b" });
  ok(seen.filter((x) => /login/.test(x.u)).length === 1 && seen[0].b.role_id === "role-1" && seen[0].b.secret_id === "sid", "a role signs in once for several passwords");
  // CyberArk, Azure, 1Password
  seen.length = 0; F = (x) => (/^\/AIMWebService\/api\/Accounts\?AppID=NetConfig&Safe=Net&Object=core-admin$/.test(x.u) ? [200, { Content: "cyb", UserName: "admin" }] : [404, {}]);
  const C = X.save({ type: "cyberark", url: U, appId: "NetConfig" }).connection; ok(await X.read({ src: C.id, path: "Net/core-admin", field: "password" }) === "cyb" && await X.read({ src: C.id, path: "Safe=Net;Object=core-admin", field: "UserName" }) === "admin", "CyberArk: by safe and object, or by its own query");
  X.LOGIN.azure = U; F = (x) => (x.u === "/contoso/oauth2/v2.0/token" && /client_secret=cs/.test(x.b) ? [200, { access_token: "az", expires_in: 3599 }] : x.u === "/secrets/core-sw?api-version=7.4" && x.h.authorization === "Bearer az" ? [200, { value: "azpw" }] : [404, {}]);
  const Z = X.save({ type: "azure", url: U, tenant: "contoso", clientId: "cid", secret: "cs" }).connection; ok(await X.read({ src: Z.id, path: "core-sw", field: "value" }) === "azpw" && !X.save({ type: "azure", url: "https://vault.example.com", tenant: "a", clientId: "b", secret: "c" }).ok, "Azure Key Vault: signs in, reads, and only talks to vault.azure.net");
  const V26 = "a".repeat(26), I26 = "b".repeat(26); F = (x) => (x.u === `/v1/vaults?filter=${encodeURIComponent('name eq "Network"')}` ? [200, [{ id: V26 }]] : x.u.startsWith(`/v1/vaults/${V26}/items?filter=`) ? [200, [{ id: I26 }]] : x.u === `/v1/vaults/${V26}/items/${I26}` ? [200, { fields: [{ id: "password", label: "password", value: "1pw" }] }] : [404, {}]);
  const O = X.save({ type: "onepassword", url: U, secret: "jwt" }).connection; ok(await X.read({ src: O.id, path: "Network/Core SW", field: "password" }) === "1pw", "1Password Connect: by the names of the vault and the item");
  F = () => [302, {}, { location: "http://127.0.0.1:1/steal" }]; ok(await fails(X.read({ src: O.id, path: "Network/x" }), /HTTP 302/), "a redirect is not followed");

  // tickets
  seen.length = 0; F = (x) => (x.m === "POST" && x.u === "/api/now/table/change_request?sysparm_fields=number,sys_id" ? [201, { result: { number: "CHG0030001", sys_id: "a".repeat(32) } }] : x.m === "PATCH" ? [200, { result: {} }] : /sysparm_display_value/.test(x.u) ? [200, { result: { state: "Implement" } }] : [404, {}]);
  ok(T.save({ kind: "servicenow", url: U, user: "nc", secret: "pw" }).ok && !JSON.stringify(T.view()).includes("sealed"), "the ticket system is set up, its password stays sealed");
  const t = await T.create({ title: "Close Telnet", text: "2 switches" }); await T.comment(t, "done"); const st = await T.state(t);
  ok(t.key === "CHG0030001" && t.url.includes("change_request.do%3Fsys_id%3D") && seen[0].h.authorization === "Basic " + Buffer.from("nc:pw").toString("base64") && seen[0].b.short_description === "Close Telnet" && seen[1].b.work_notes === "done" && st.state === "Implement", "ServiceNow: makes a change request, writes a work note, reads the state");
  seen.length = 0; F = (x) => (x.m === "POST" && x.u === "/rest/api/2/issue" ? (x.b.fields.issuetype.name === "Change" ? [400, { errors: { issuetype: "Specify a valid issue type" } }] : [201, { id: "1", key: "NET-7" }]) : x.u === "/rest/api/2/issue/NET-7/comment" ? [201, {}] : [404, {}]);
  T.save({ kind: "jira", url: U, project: "net", type: "Task", secret: "pat" }); const j = await T.create({ title: "Fix", text: "x" }); await T.comment(j, "ok");
  ok(j.key === "NET-7" && j.url === `${U}/browse/NET-7` && seen[0].h.authorization === "Bearer pat" && seen[0].b.fields.project.key === "NET" && seen[1].b.body === "ok", "Jira: makes an issue and comments on it");
  T.save({ kind: "jira", url: U, project: "NET", type: "Change", secret: "pat" }); ok(await fails(T.create({ title: "Fix" }), /valid issue type/) && await fails(T.comment(t, "x"), /isn't in the ticket system/), "Jira's own reason is shown; a ticket of another system is refused");

  // NetBox write-back
  const D = { 1: { id: 1, name: "core-sw-01", serial: "", primary_ip4: { address: "10.0.0.1/24" }, custom_fields: { sw_version: "17.6.1" } }, 2: { id: 2, name: "acc-1", serial: "FOC1", custom_fields: { sw_version: null } }, 3: { id: 3, name: "acc-1", serial: "", custom_fields: {} } }; seen.length = 0;
  F = (x) => { const m = x.u.match(/\/devices\/(\d+)\/$/); if (!m) return [200, { next: null, results: Object.values(D) }]; if (x.m === "PATCH") { Object.assign(D[m[1]], x.b.serial ? { serial: x.b.serial } : {}); Object.assign(D[m[1]].custom_fields, x.b.custom_fields || {}); } return [200, D[m[1]]]; };
  const c = await N.compare({ url: U, token: "x", fields: { version: "sw_version", backup: "last_backup" }, devices: [{ name: "Core-SW-01", ip: "10.0.0.1", serial: "FCW2", version: "17.9.4", backup: "2026-12-24" }, { name: "acc-1", serial: "FOC1", version: "15.2" }, { name: "new" }] });
  ok(c.rows.length === 2 && c.rows[0].to === "FCW2" && c.rows[1].from === "17.6.1" && c.missing.join() === "last_backup" && /2 devices/.test(c.out[0].why) && /not in NetBox/.test(c.out[1].why) && !seen.some((x) => x.m !== "GET"), "NetBox: compare shows the differences, the missing custom field and the devices left out, and writes nothing");
  D[1].custom_fields.sw_version = "17.9.5"; const p = await N.push({ url: U, token: "x", rows: c.rows });
  ok(p.done.length === 1 && D[1].serial === "FCW2" && D[1].custom_fields.sw_version === "17.9.5" && /changed in NetBox/.test(p.bad[0].why), "a value that changed there meanwhile is not overwritten");
  srv.close(); fs.rmSync(dir, { recursive: true, force: true }); console.log(bad ? `${bad} FAILED` : "OK"); process.exit(bad ? 1 : 0);
})().catch((e) => { console.log("✗", e); process.exit(1); });
