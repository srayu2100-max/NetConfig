// A collector (24 Dec 2026): a small program in a customer's network. It asks the office server for work over HTTPS and never
// lets anything in, so no port has to be opened. It keeps no passwords and no configs: they come with the work and go back.
//   node office/main.js collect --server https://office.example.com:8443 --code … --print …   the first time
//   node office/main.js collect                                                              after that
const fs = require("fs"), path = require("path"), os = require("os"), { ask, base, why } = require("../electron/ask.js"), read = require("./read.js"), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// The server's certificate: a trusted one, or the very one whose fingerprint was given.
const pin = (print) => (fp, trusted) => (print ? fp === print : trusted) ? "" : `The server shows another certificate (${fp}).${print ? "" : " Add --print with the fingerprint the server's page shows."}`;
const clean = (p) => { const h = String(p || "").replace(/[^0-9a-f]/gi, "").toUpperCase(); if (!h) return ""; if (h.length !== 64) throw new Error("--print is a SHA-256 fingerprint of 64 digits."); return h.match(/../g).join(":"); };
async function collect({ dir, server, code, print, log = console.log, once = false, reader = read, stopped = () => false }) {
  const file = path.join(dir, "collector.json"); let me = null; try { me = JSON.parse(fs.readFileSync(file, "utf8")); } catch (e) {}
  const say = async (c, p, body, ms = 60000) => { let r; try { r = await ask({ method: "POST", url: `${c.server}/collector/${p}`, headers: c.token ? { Authorization: `Bearer ${c.token}` } : {}, body, ms, max: 50e6, ...(c.server.startsWith("https:") ? { pin: pin(c.print) } : {}) }); } catch (e) { throw new Error(why(e, "The office server")); } if (r.status !== 200) throw Object.assign(new Error((r.json && r.json.message) || `The office server answered ${r.status}.`), { status: r.status }); return r.json; };
  if (code) { const c = { server: base(server), print: clean(print) }, r = await say(c, "enrol", { code, version: require("../package.json").version, host: os.hostname() }); me = { ...c, token: r.token, name: r.name }; fs.mkdirSync(dir, { recursive: true, mode: 0o700 }); fs.writeFileSync(file, JSON.stringify(me), { mode: 0o600 }); log(`This is now the collector "${r.name}".`); }
  if (!me) throw new Error("Start it the first time with --server and --code, as the server's page shows.");
  log(`Collector "${me.name}", working for ${me.server}`); let slow = 0, going = 0;
  do { try { const { work } = await say(me, "poll", { version: require("../package.json").version }); slow = 0; const all = work.map(async (w) => { going++; let r; try { r = await reader(w.t, w.sec || {}); } catch (e) { r = { ok: false, message: e.message }; } log(`${w.t.name}: ${r.ok ? "read" : r.message}`); for (let i = 0; i < 4; i++) { try { await say(me, "result", { job: w.job, ...r }, 120000); break; } catch (e) { if (e.status) break; await sleep(2000 * (i + 1)); } } going--; }); if (once) await Promise.all(all); }
    catch (e) { if (e.status === 401) throw new Error("The server doesn't know this collector any more. Add it again there."); log(e.message); slow = Math.min(60, slow ? slow * 2 : 5); if (!once) await sleep(slow * 1000); } } while (!once && !stopped()); return going;
}
module.exports = { collect, clean };
