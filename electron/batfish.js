// Offline checks with Batfish (24 Dec 2026, batfish.org): the person runs Batfish on a computer of theirs (docker run -p 9996:9996
// batfish/batfish) and NetConfig sends it the kept configs, with the secrets already hidden by the page. It answers what is wrong in
// them, and what traffic a planned change would stop or open, before anything reaches a device. Everything sent is deleted after.
const { ipcMain } = require("electron"); const zlib = require("zlib"), crypto = require("crypto"); const { ask, base, why } = require("./ask.js");
const KEY = "0".repeat(32), sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// A small zip file: one folder "snapshot" with configs/<device>.cfg.
function zip(files) { const parts = [], dir = []; let at = 0; for (const [name, text] of files) { const n = Buffer.from(name), raw = Buffer.from(text), z = zlib.deflateRawSync(raw), h = Buffer.alloc(26); h.writeUInt16LE(20, 0); h.writeUInt16LE(0x800, 2); h.writeUInt16LE(8, 4); h.writeUInt16LE(0x21, 8); h.writeUInt32LE(zlib.crc32(raw), 10); h.writeUInt32LE(z.length, 14); h.writeUInt32LE(raw.length, 18); h.writeUInt16LE(n.length, 22);
    const l = Buffer.concat([Buffer.from("PK\x03\x04", "latin1"), h, n, z]), t = Buffer.alloc(14); t.writeUInt32LE(at, 10); dir.push(Buffer.concat([Buffer.from("PK\x01\x02\x14\x00", "latin1"), h, t, n])); parts.push(l); at += l.length; }
  const d = Buffer.concat(dir), e = Buffer.alloc(18); e.writeUInt16LE(files.length, 4); e.writeUInt16LE(files.length, 6); e.writeUInt32LE(d.length, 8); e.writeUInt32LE(at, 12); return Buffer.concat([...parts, d, Buffer.from("PK\x05\x06", "latin1"), e]); }

async function run(o, step = () => {}, stopped = () => false) {
  const url = base(o.url, { http: true }), who = "Batfish", net = `netconfig-${crypto.randomBytes(5).toString("hex")}`, at = `/v2/networks/${net}`;
  const devs = (o.devices || []).filter((d) => d && d.text).slice(0, 500); if (!devs.length) throw new Error("There is no kept config to check. Back up the devices first.");
  const call = async (method, p, body, headers) => { if (stopped()) throw new Error("Stopped."); let r; try { r = await ask({ method, url: url + p, body, headers: { "X-Batfish-Apikey": o.key || KEY, "X-Batfish-Version": "2026.1.1", ...headers }, ms: 300000, max: 80e6 }); } catch (e) { throw new Error(e.code === "ECONNREFUSED" ? `Nothing answers at ${url}. Is Batfish running? docker run -p 9996:9996 batfish/batfish` : why(e, who)); }
    if (r.status < 200 || r.status > 299) throw new Error(`Batfish said ${r.status}. ${String(r.text || "").slice(0, 300)}`); return r.json; };
  const work = async (params, snap) => { const id = crypto.randomUUID(); await call("POST", `${at}/work`, { containerName: net, id, requestParams: { ...params, testrig: snap }, testrigName: snap });
    for (let ms = 150, t = 0; t < 1800000; t += ms, ms = Math.min(2000, ms * 1.4)) { const s = (await call("GET", `${at}/work/${id}`) || {}).workstatuscode; if (s === "TERMINATEDNORMALLY") return; if (/^TERMINATED|ERROR$|FAILURE$/.test(s)) { let log = ""; try { const r = await ask({ url: `${url}${at}/snapshots/${snap}/worklog/${id}`, headers: { "X-Batfish-Apikey": o.key || KEY } }); log = String(r.text || "").trim().split("\n").slice(-2).join(" ").slice(0, 300); } catch (e) {} throw new Error(`Batfish couldn't finish. ${log}`); } await sleep(ms); } throw new Error("Batfish took longer than 30 minutes."); };
  step("Ask Batfish what it can check"); const tpl = {}; for (const v of Object.values(await call("GET", "/v2/question_templates?verbose=true") || {})) { let q = v; if (typeof v === "string") { try { q = JSON.parse(v); } catch (e) { continue; } } if (q && q.instance) tpl[q.instance.instanceName.toLowerCase()] = q; }
  const question = async (name, vars, snap, ref) => { const t = tpl[name.toLowerCase()]; if (!t) return null; const q = JSON.parse(JSON.stringify(t)), id = `q-${crypto.randomBytes(4).toString("hex")}`; q.instance.instanceName = id; if (ref) q.differential = true; for (const [k, v] of Object.entries(vars || {})) q.instance.variables[k].value = v;
    await call("PUT", `${at}/questions/${id}`, q); await work({ answer: "", questionname: id, ...(ref ? { deltatestrig: ref, differential: "" } : {}) }, snap);
    const a = await call("GET", `${at}/questions/${id}/answer?snapshot=${snap}${ref ? `&referenceSnapshot=${ref}` : ""}`), e = (a && a.answerElements && a.answerElements[0]) || {}; if (a && a.status === "FAILURE") throw new Error(`Batfish: ${JSON.stringify(e.answer || a.summary || "failed").slice(0, 300)}`); return e.rows || []; };
  const load = async (snap, list) => { await call("POST", `${at}/snapshots/${snap}`, zip(list.map((d, i) => [`snapshot/configs/${String(d.name).replace(/[^\w.-]/g, "_") || "device"}-${i}.cfg`, d.text])), { "Content-Type": "application/octet-stream" }); await work({ si: "", sv: "", initinfo: "" }, snap); };
  let made = false; const out = { checks: {}, diff: null, trace: null };
  try {
    await call("POST", `/v2/networks?name=${net}`); made = true; step(`Read ${devs.length} config${devs.length === 1 ? "" : "s"}`); await load("now", devs);
    for (const [k, vars] of [["fileParseStatus"], ["parseWarning", { aggregateDuplicates: false }], ["undefinedReferences"], ["bgpSessionCompatibility"], ["ospfSessionCompatibility"], ["ipOwners", { duplicatesOnly: true }], ["unusedStructures"]]) { step(`Check: ${k}`); try { out.checks[k] = await question(k, vars, "now"); } catch (e) { if (stopped()) throw e; out.checks[k] = { error: e.message }; } }
    if (o.trace && o.trace.from && o.trace.to) { step("Follow the path"); out.trace = await question("traceroute", { startLocation: String(o.trace.from), headers: { dstIps: String(o.trace.to) } }, "now"); }
    if (o.change) { const i = devs.findIndex((d) => d.id === o.change.id); if (i < 0) throw new Error("The device of the change isn't in the list."); step("Read the changed config"); await load("after", devs.map((d, j) => j === i ? { ...d, text: o.change.text } : d));
      out.after = { fileParseStatus: await question("fileParseStatus", {}, "after"), parseWarning: await question("parseWarning", { aggregateDuplicates: false }, "after"), undefinedReferences: await question("undefinedReferences", {}, "after") };
      step("Compare all traffic, before and after"); out.diff = await question("differentialReachability", {}, "after", "now"); step("Compare the routes"); out.routes = await question("routes", {}, "after", "now"); }
    return out;
  } finally { if (made) { try { await ask({ method: "DELETE", url: `${url}${at}`, headers: { "X-Batfish-Apikey": o.key || KEY } }); } catch (e) { out.left = true; } } }
}
const runs = new Set();
function register(isApp) { const h = (ch, fn) => ipcMain.handle(ch, async (e, o) => { let ok = false; try { ok = isApp(e.senderFrame.url); } catch (x) {} if (!ok) return { ok: false, message: "not allowed" }; try { return { ok: true, ...(await fn(o || {}, e.sender)) }; } catch (x) { return { ok: false, message: x.message }; } });
  h("bf:run", async (o, wc) => { if (runs.has(wc.id)) throw new Error("A check is already running."); runs.add(wc.id); try { return await run(o, (t) => { if (!wc.isDestroyed()) wc.send("bf:step", t); }, () => wc.isDestroyed() || !runs.has(wc.id)); } finally { runs.delete(wc.id); } }); h("bf:stop", async (_o, wc) => { runs.delete(wc.id); return {}; }); }
module.exports = { register, run, _test: { zip } };
