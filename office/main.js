#!/usr/bin/env node
// The NetConfig office server (24 Dec 2026): backs up devices day and night, for one company or for many customers kept apart, with
// company sign-in, rights, collectors in networks it can't reach, and an API. It runs on a computer of the company, not in a cloud.
//   node office/main.js serve [--data dir] [--port 8443] [--host name] [--cert file --key file] [--behind-proxy]
//   node office/main.js collect …      (collect.js)
const http = require("http"), https = require("https"), fs = require("fs"), path = require("path"), crypto = require("crypto");
const [maj, min] = process.versions.node.split(".").map(Number); if (maj < 22 || (maj === 22 && min < 13)) { console.error("NetConfig office server needs Node.js 22.13 or newer."); process.exit(1); }
const PAGE = path.join(__dirname, "page"), FILES = { "/": ["index.html", "text/html; charset=utf-8"], "/app.js": ["app.js", "text/javascript; charset=utf-8"], "/style.css": ["style.css", "text/css; charset=utf-8"] };
const args = (v) => { const o = {}; for (let i = 0; i < v.length; i++) if (v[i].startsWith("--")) { const [k, x] = v[i].slice(2).split(/=(.*)/s); o[k] = x !== undefined ? x : v[i + 1] && !v[i + 1].startsWith("--") ? v[++i] : true; } return o; };

// Answers { server, url, print, setup, close }. opt.reader and opt.wait are for the tests.
async function serve(opt) {
  const D = require("./db.js").open(opt.dir), A = require("./auth.js")(D), W = require("./work.js")(D, opt), api = require("./api.js")(D, A, W), proxy = !!opt.proxy, tls = proxy ? null : opt.cert ? { cert: fs.readFileSync(opt.cert), key: fs.readFileSync(opt.key) } : require("./cert.js").own(opt.dir, opt.host), print = tls ? new crypto.X509Certificate(tls.cert).fingerprint256 : "";
  // Until there is an owner, whoever has the code from this program's own output can become one.
  let setup = D.one("SELECT 1 FROM users WHERE owner=1") ? "" : A.fresh().slice(0, 20), setupBusy = false;
  const SAFE = { "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer", "X-Frame-Options": "DENY", "Content-Security-Policy": "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self' data:; form-action 'self'; base-uri 'none'; frame-ancestors 'none'", "Strict-Transport-Security": "max-age=31536000", "Cache-Control": "no-store" }, cookie = (k, v, age) => `__Host-${k}=${v}; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=${age}`;
  const origin = (q) => `https://${q.headers.host || ""}`, cookies = (q) => Object.fromEntries(String(q.headers.cookie || "").split(/;\s*/).map((c) => c.split(/=(.*)/s).slice(0, 2)));
  const body = (q, max) => new Promise((res, rej) => { const p = []; let n = 0; q.on("data", (d) => { n += d.length; if (n > max) { rej(A.err(413, "That is too long.")); q.pause(); } else p.push(d); }); q.on("error", rej); q.on("end", () => { if (!n) return res({}); try { const o = JSON.parse(Buffer.concat(p).toString("utf8")); if (!o || typeof o !== "object" || Array.isArray(o)) throw 0; res(o); } catch (e) { rej(A.err(400, "That isn't a JSON object.")); } }); });
  // One address may only ask so much without being signed in.
  const seen = new Map(), slowDown = (ip) => { const t = Math.floor(Date.now() / 60000), s = seen.get(ip); if (seen.size > 5000) seen.clear(); if (!s || s.t !== t) return void seen.set(ip, { t, n: 1 }); if (++s.n > 60) throw A.err(429, "Too many tries. Wait a minute."); };
  const on = async (q, s) => {
    const send = (st, o, h = {}) => { const b = Buffer.isBuffer(o) ? o : Buffer.from(JSON.stringify(o)); s.writeHead(st, { "Content-Type": "application/json; charset=utf-8", ...SAFE, ...h, "Content-Length": b.length }); s.end(b); };
    try { const u = new URL(q.url, "https://x"), p = u.pathname, Q = Object.fromEntries(u.searchParams), ip = proxy ? String(q.headers["x-forwarded-for"] || q.socket.remoteAddress).split(",").pop().trim() : q.socket.remoteAddress, post = q.method === "POST";
      if (q.method === "GET" && FILES[p]) return send(200, fs.readFileSync(path.join(PAGE, FILES[p][0])), { "Content-Type": FILES[p][1] });
      if (p === "/health") return send(200, { ok: true });
      const json = async (max = 1e6) => { if (!/^application\/json\b/.test(q.headers["content-type"] || "") && q.headers["content-length"] !== "0" && (q.headers["content-length"] || q.headers["transfer-encoding"])) throw A.err(415, "Send JSON."); return body(q, max); }, ck = cookies(q), bearer = (String(q.headers.authorization || "").match(/^Bearer (.+)$/) || [])[1];
      // ---- collectors ----
      if (p.startsWith("/collector/") && post) { if (p === "/collector/enrol") { slowDown(ip); const b = await json(), c = D.one("SELECT * FROM collectors WHERE code=? AND codeEnds>?", D.sha(b.code || ""), Date.now()); if (!c) throw A.err(401, "That code is wrong, used or too old."); const t = `ncc_${A.fresh()}`; D.run("UPDATE collectors SET hash=?,code=NULL,codeEnds=NULL,last=?,version=? WHERE id=?", D.sha(t), D.now(), String(b.version || "").slice(0, 20), c.id); D.audit(`collector ${c.name}`, c.customer, `Started on ${String(b.host || "?").slice(0, 80)} (${ip})`); return send(200, { token: t, name: c.name }); }
        const c = bearer && D.one("SELECT * FROM collectors WHERE hash=?", D.sha(bearer)); if (!c) throw A.err(401, "Unknown collector."); D.run("UPDATE collectors SET last=? WHERE id=?", D.now(), c.id);
        if (p === "/collector/poll") { await json(); const work = await W.poll(c.id, (z) => s.on("close", z), opt.pollMs); if (s.destroyed) return; return send(200, { work }); } if (p === "/collector/result") { const b = await json(8e6); return send(200, { ok: W.answer(c.id, String(b.job), b) }); } throw A.err(404, "There is nothing at that address."); }
      // ---- signing in ----
      const me = bearer ? A.byToken(bearer) : A.bySession(ck["__Host-nco"]);
      if (bearer && !me) throw A.err(401, "That token isn't known or has ended.");
      // A page of another site can't use someone's cookie: every change needs this page's own header and address.
      if (!bearer && q.method !== "GET" && !p.startsWith("/link/") && (q.headers["x-netconfig"] !== "1" || (q.headers.origin && q.headers.origin !== origin(q)))) throw A.err(403, "This must come from the server's own page.");
      if (p === "/auth/info" && q.method === "GET") { const o = A.oidc(); return send(200, { setup: !!setup, company: o ? o.name : "", print, signedIn: !!me, version: api.VERSION }); }
      if (p === "/auth/setup" && post) { slowDown(ip); const b = await json(); if (!setup || setupBusy || D.sha(b.code || "") !== D.sha(setup)) throw A.err(403, "That isn't the code the server printed when it started."); setupBusy = true; let id; try { id = await A.addUser({ name: b.name, email: b.email, password: b.password || " ", owner: true }); } finally { setupBusy = false; } setup = ""; D.audit(b.email, "", "Became the first owner of this server"); return send(200, { ok: true }, { "Set-Cookie": cookie("nco", A.start(id), 43200) }); }
      if (p === "/auth/login" && post) { slowDown(ip); const b = await json(); return send(200, { ok: true }, { "Set-Cookie": cookie("nco", await A.login(b.email, b.password, ip), 43200) }); }
      if (p === "/auth/logout" && post) { if (ck["__Host-nco"]) A.stop(ck["__Host-nco"]); return send(200, { ok: true }, { "Set-Cookie": cookie("nco", "", 0) }); }
      if (p === "/auth/company" && q.method === "GET") { slowDown(ip); const r = await A.oidcStart(`${origin(q)}/auth/back`); return send(302, {}, { Location: r.url, "Set-Cookie": cookie("bind", r.bind, 600) }); }
      if (p === "/auth/back" && q.method === "GET") { try { if (Q.error) throw A.err(401, `The company sign-in said: ${String(Q.error_description || Q.error).slice(0, 200)}`); const t = await A.oidcEnd(String(Q.state || ""), String(Q.code || ""), ck["__Host-bind"]); return send(302, {}, { Location: "/", "Set-Cookie": [cookie("nco", t, 43200), cookie("bind", "", 0)] }); } catch (e) { return send(302, {}, { Location: `/#error=${encodeURIComponent(e.status ? e.message : "The company sign-in didn't work.")}`, "Set-Cookie": cookie("bind", "", 0) }); } }
      if (p === "/link/start" && post) { slowDown(ip); return send(200, A.linkStart((await json()).name)); }
      if (p === "/link/poll" && post) return send(200, A.linkPoll(String((await json()).secret || "")));
      if (p === "/auth/link") { if (!me || me.token) throw A.err(401, "Sign in first."); if (q.method === "GET") { const l = A.linkSee(Q.code); if (!l) throw A.err(404, "That code is wrong or too old."); return send(200, { name: l.name }); } if (post) { slowDown(ip); const name = A.linkOk((await json()).code, me.user.id); D.audit(me.name, "", `Connected NetConfig on ${name}`); return send(200, { ok: true, name }); } }
      if (p === "/api/v1/openapi.json" && q.method === "GET") return send(200, api.openapi());
      if (p.startsWith("/api/v1/")) return send(200, await api.call({ m: q.method, path: decodeURIComponent(p.slice(7)), q: Q, b: q.method === "GET" || q.method === "DELETE" ? {} : await json(), me }));
      throw A.err(404, "There is nothing at that address.");
    } catch (e) { if (s.headersSent || s.destroyed) return; if (!e.status) console.error(`${new Date().toISOString()} ${q.method} ${String(q.url).split("?")[0]}: ${e.stack || e}`); send(e.status || 500, { message: e.status ? e.message : "Something went wrong on the server. Its log says what." }, e.status === 413 ? { Connection: "close" } : {}); } };
  const server = tls ? https.createServer({ ...tls, minVersion: "TLSv1.2" }, on) : http.createServer(on); server.requestTimeout = 60000; server.headersTimeout = 20000; await new Promise((ok, no) => { server.once("error", no); server.listen(opt.port ?? 8443, proxy ? opt.bind || "127.0.0.1" : opt.bind || undefined, ok); }); W.start();
  return { server, D, A, W, print, setup, port: server.address().port, close: () => { W.stop(); server.closeAllConnections(); server.close(); D.close(); } };
}

async function main() { const cmd = process.argv[2], a = args(process.argv.slice(3)), dir = path.resolve(a.data || process.env.OFFICE_DATA || path.join(process.cwd(), "netconfig-office-data"));
  if (cmd === "collect") return void (await require("./collect.js").collect({ dir, server: a.server, code: a.code, print: a.print }));
  if (cmd !== "serve") { console.log("Use: main.js serve   or   main.js collect --server … --code …"); process.exit(cmd ? 1 : 0); }
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 }); const proxy = !!(a["behind-proxy"] || process.env.OFFICE_BEHIND_PROXY), S = await serve({ dir, port: +(a.port || process.env.OFFICE_PORT || 8443), host: a.host || process.env.OFFICE_HOST, cert: a.cert || process.env.OFFICE_CERT, key: a.key || process.env.OFFICE_KEY, proxy, bind: a.bind || process.env.OFFICE_BIND });
  console.log(`NetConfig office server is running: ${proxy ? `http on port ${S.port}, behind your proxy` : `https://${a.host || process.env.OFFICE_HOST || "localhost"}:${S.port}`}\nData: ${dir}`); if (S.print) console.log(`Certificate fingerprint (SHA-256): ${S.print}`); if (S.setup) console.log(`\nFirst start. Open the page and use this code to become its owner: ${S.setup}\n`);
  for (const g of ["SIGINT", "SIGTERM"]) process.on(g, () => { S.close(); process.exit(0); }); }
if (require.main === module) { const w = process.emitWarning; process.emitWarning = (m, ...r) => /SQLite is an experimental/.test(String((m && m.message) || m)) ? undefined : w.call(process, m, ...r); main().catch((e) => { console.error(e.message); process.exit(1); }); }
module.exports = { serve };
