// NETCONF over SSH (24 Dec 2026, RFC 6241 and 6242), for Junos, IOS XE and other devices. Reading, and a careful change:
// lock the candidate, load, validate, compare with running, and "commit confirmed", which the device undoes by itself
// unless NetConfig confirms it over a second, new connection. A device without a candidate store can only be read here.
const { dial } = require("./terminal.js");
const NS = "urn:ietf:params:xml:ns:netconf:base:1.0", CAP = "urn:ietf:params:netconf:capability:", END = "]]>]]>", MAX = 60e6;
const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const un = (t) => String(t).replace(/&(lt|gt|quot|apos|amp|#(\d+)|#x([0-9a-f]+));/gi, (m, n, d, x) => d ? String.fromCodePoint(+d) : x ? String.fromCodePoint(parseInt(x, 16)) : { lt: "<", gt: ">", quot: '"', apos: "'", amp: "&" }[n.toLowerCase()]);

// Well-formed XML, or what is wrong. A stray closing tag could end <config> early, so nothing unbalanced is ever sent.
function wrong(xml) {
  const t = String(xml || ""), open = []; if (!t.trim()) return "It is empty."; if (t.length > 2e6) return "It is too long."; if (/<!|]]>/.test(t.replace(/<!--[\s\S]*?-->/g, ""))) return "DOCTYPE and CDATA aren't allowed.";
  const s = t.replace(/<\?xml[^>]*\?>/, "").replace(/<!--[\s\S]*?-->/g, ""); let at = 0;
  for (const m of s.matchAll(/<(\/?)([A-Za-z_][\w.:-]*)((?:\s+[\w.:-]+\s*=\s*(?:"[^"<]*"|'[^'<]*'))*)\s*(\/?)>/g)) { const between = s.slice(at, m.index); if (/[<>]/.test(between) || /&(?!\w+;|#)/.test(between)) return `Something is wrong before <${m[1]}${m[2]}>.`; if (!open.length && between.trim()) return "There is text outside the elements."; at = m.index + m[0].length;
    if (m[1]) { const o = open.pop(); if (o !== m[2]) return o ? `<${o}> isn't closed before </${m[2]}>.` : `</${m[2]}> has no start.`; } else if (!m[4]) open.push(m[2]); }
  if (s.slice(at).trim() || !at) return "It isn't XML."; return open.length ? `<${open.pop()}> isn't closed.` : ""; }
const clean = (xml) => String(xml).replace(/<\?xml[^>]*\?>/, "").trim();
const inner = (xml, tag) => { const m = xml.match(new RegExp(`<(?:[\\w-]+:)?${tag}(?:\\s[^>]*)?>([\\s\\S]*)</(?:[\\w-]+:)?${tag}>`)); return m ? m[1].trim() : ""; };
// The errors in a reply (warnings don't stop anything).
function errors(xml) { return [...xml.matchAll(/<(?:[\w-]+:)?rpc-error[\s>][\s\S]*?<\/(?:[\w-]+:)?rpc-error>/g)].map((m) => m[0]).filter((e) => !/<(?:[\w-]+:)?error-severity>\s*warning/.test(e)).map((e) => un(inner(e, "error-message") || inner(e, "error-tag") || "error").trim() + (inner(e, "error-path") ? ` (at ${un(inner(e, "error-path")).trim()})` : "")); }

// One NETCONF session on an SSH client: rpc(xml) answers the reply or throws the device's own words.
function talk(client) {
  return new Promise((resolve, reject) => { client.subsys("netconf", (err, ch) => {
    if (err) return reject(new Error("The device has no NETCONF here. Turn it on (IOS XE: netconf-yang; Junos: set system services netconf ssh) and check the port, usually 830."));
    let buf = Buffer.alloc(0), chunked = false, id = 0, hello = null, dead = ""; const wait = new Map();
    const fail = (m) => { dead = dead || m; for (const w of wait.values()) { clearTimeout(w.t); w.no(new Error(m)); } wait.clear(); if (!hello) reject(new Error(m)); };
    const got = (msg) => {
      if (!hello) { const caps = [...msg.matchAll(/<(?:[\w-]+:)?capability>\s*([\s\S]*?)\s*<\//g)].map((m) => un(m[1])); hello = { caps, session: (msg.match(/session-id>\s*(\d+)/) || ["", ""])[1] }; chunked = caps.includes("urn:ietf:params:netconf:base:1.1"); clearTimeout(ht);
        ch.write(`<?xml version="1.0" encoding="UTF-8"?><hello xmlns="${NS}"><capabilities><capability>urn:ietf:params:netconf:base:1.0</capability>${chunked ? "<capability>urn:ietf:params:netconf:base:1.1</capability>" : ""}</capabilities></hello>${END}`); return resolve(api); }
      const m = msg.match(/<(?:[\w-]+:)?rpc-reply\b[^>]*\bmessage-id\s*=\s*["'](\d+)["']/), w = m && wait.get(+m[1]); if (!w) return; wait.delete(+m[1]); clearTimeout(w.t); const e = errors(msg); if (e.length) w.no(new Error(e.join("; ").slice(0, 1500))); else w.ok(msg); };
    const parts = []; let size = 0;
    ch.on("data", (d) => { buf = buf.length ? Buffer.concat([buf, d]) : d; if (buf.length + size > MAX) { fail("The answer is too long."); return ch.close(); }
      for (;;) {
        if (!chunked) { const i = buf.indexOf(END); if (i < 0) return; const m = buf.subarray(0, i).toString("utf8"); buf = buf.subarray(i + END.length); got(m); continue; }
        // Chunked framing: \n#<length>\n<bytes> … \n##\n
        const h = buf.subarray(0, 14).toString("latin1"), e = h.match(/^\s*\n##\n/), c = h.match(/^\s*\n#(\d{1,10})\n/);
        if (e) { buf = buf.subarray(e[0].length); const m = Buffer.concat(parts).toString("utf8"); parts.length = 0; size = 0; got(m); continue; }
        if (!c) { if (buf.length >= 14) { fail("The device's answer isn't framed as NETCONF."); ch.close(); } return; }
        const n = +c[1]; if (n > MAX) { fail("The answer is too long."); return ch.close(); } if (buf.length < c[0].length + n) return; parts.push(buf.subarray(c[0].length, c[0].length + n)); size += n; buf = buf.subarray(c[0].length + n); } });
    ch.stderr && ch.stderr.on("data", () => {}); ch.on("close", () => fail("The device closed the NETCONF session.")); ch.on("error", (e) => fail(e.message));
    const ht = setTimeout(() => { fail("The device didn't say hello in time."); ch.close(); }, 20000);
    const api = { caps: () => hello.caps, has: (c) => hello.caps.some((x) => x.startsWith(CAP + c)), close: () => { try { ch.close(); } catch (e) {} }, dead: () => dead,
      rpc: (xml, ms = 120000) => new Promise((ok, no) => { if (dead) return no(new Error(dead)); const n = ++id, msg = `<rpc xmlns="${NS}" message-id="${n}">${xml}</rpc>`;
        wait.set(n, { ok, no, t: setTimeout(() => { wait.delete(n); no(new Error("The device didn't answer in time.")); }, ms) }); ch.write(chunked ? `\n#${Buffer.byteLength(msg)}\n${msg}\n##\n` : msg + END); }) };
  }); }); }

const target = (o) => { const host = String(o.host || "").trim(), port = +o.port || 830; if (!/^[\w.:-]{1,255}$/.test(host) || host.startsWith("-")) throw new Error("Type the device's address."); if (!(port > 0 && port < 65536)) throw new Error("The port isn't right."); if (!o.user) throw new Error("Type the user name."); return { proto: "ssh", host, port, user: String(o.user), password: String(o.password || ""), auth: "password", oldSsh: true }; };
async function open(o) { const r = await dial(target(o), () => {}, () => {}); if (!r.ok) throw new Error(r.message); try { const s = await talk(r.client); return { ...s, end: () => { s.close(); r.endAll(); } }; } catch (e) { r.endAll(); throw e; } }
const using = async (o, fn) => { const s = await open(o); try { return await fn(s); } finally { s.end(); } };
const filterOf = (f) => { if (!f || !String(f).trim()) return ""; const w = wrong(f); if (w) throw new Error(`The filter: ${w}`); return `<filter type="subtree">${clean(f)}</filter>`; };

const caps = (o) => using(o, async (s) => ({ caps: s.caps(), safe: s.has("candidate"), confirmed: s.has("confirmed-commit") }));
const read = (o) => using(o, async (s) => { const f = filterOf(o.filter); return { xml: inner(await s.rpc(o.state ? `<get>${f}</get>` : `<get-config><source><running/></source>${f}</get-config>`), "data") }; });

// change({ config, minutes, dry }): the dry run stops after the comparison and throws the candidate away.
async function change(o, step = () => {}) {
  const w = wrong(o.config); if (w) throw new Error(`The change: ${w}`); const secs = Math.max(1, Math.min(60, Math.round(+o.minutes || 5))) * 60, f = filterOf(o.filter);
  const s = await open(o); let locked = false, loaded = false, ours = false; // Junos marks its stores with who committed and when; that isn't a difference.
  const cfg = async (x) => inner(await s.rpc(`<get-config><source><${x}/></source>${f}</get-config>`), "data").replace(/\s(?:xmlns:junos|junos:[\w-]+)="[^"]*"/g, "");
  try {
    if (!s.has("candidate")) throw new Error("This device has no candidate store, so a change can't be checked first. IOS XE: netconf-yang feature candidate-datastore. Or use Safe change.");
    if (!o.dry && !s.has("confirmed-commit")) throw new Error("This device can't undo a change by itself (no confirmed commit), so NetConfig doesn't send it here. Use Safe change.");
    step("Lock the candidate config"); await s.rpc("<lock><target><candidate/></target></lock>"); locked = true;
    const before = await cfg("running"), start = await cfg("candidate"); if (start !== before) throw new Error("The candidate already has changes by somebody else that aren't committed. Finish or discard them first.");
    step("Load the change"); loaded = true; await s.rpc(`<edit-config><target><candidate/></target><default-operation>merge</default-operation>${s.has("rollback-on-error") ? "<error-option>rollback-on-error</error-option>" : ""}<config>${clean(o.config)}</config></edit-config>`);
    if (s.has("validate")) { step("The device checks it"); await s.rpc("<validate><source><candidate/></source></validate>"); } const after = await cfg("candidate");
    if (o.dry) return { before, after };
    if (o.expect != null && o.expect !== after) throw new Error("The device's config is not the one of the dry run any more. Do the dry run again.");
    step(`Commit, with a way back after ${secs / 60} minutes`); await s.rpc(`<commit><confirmed/><confirm-timeout>${secs}</confirm-timeout></commit>`, 300000); ours = true; loaded = false;
    step("Sign in again to prove that the device still answers"); await using(o, async (n) => { await n.rpc("<get-config><source><running/></source><filter type=\"subtree\"/></get-config>"); });
    step("Confirm"); await s.rpc("<commit/>", 300000); ours = false; let saved = "";
    if (s.caps().some((c) => /cisco-ia/i.test(c))) { step("Save as the startup config"); try { await s.rpc('<save-config xmlns="http://cisco.com/yang/cisco-ia"/>'); } catch (e) { saved = `The change works, but saving it failed (${e.message}). Type write memory.`; } }
    else if (s.has("startup")) { step("Save as the startup config"); try { await s.rpc("<copy-config><target><startup/></target><source><running/></source></copy-config>"); } catch (e) { saved = `The change works, but saving it as the startup config failed (${e.message}).`; } }
    return { before, after, note: saved };
  } catch (e) {
    // Going back: a confirmed commit ends when it is cancelled or, at the latest, by the device's own timer.
    if (ours) { let done = false; try { await s.rpc("<cancel-commit/>"); done = true; } catch (x) {} e.message += done ? " The change is taken back." : ` The change wasn't confirmed, so the device takes it back by itself within ${secs / 60} minutes.`; } throw e;
  } finally { if (loaded) try { await s.rpc("<discard-changes/>"); } catch (e) {} if (locked) try { await s.rpc("<unlock><target><candidate/></target></unlock>"); } catch (e) {} s.end(); }
}
module.exports = { caps, read, change, _test: { wrong, errors, inner, esc } };
