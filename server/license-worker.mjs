// Talio Enterprise licence activation server for NetConfig (electron/license.js), for your own Cloudflare account
// (free plan is enough). It counts the computers each licence key is used on, so one key can't be shared past its
// seats, and signs a short activation for each computer (30 days; NetConfig renews it by itself when online).
//
// Deploy (once):
//   1. Cloudflare dashboard › Storage › KV › Create a namespace, named "netconfig-licenses".
//   2. Workers & Pages › Create › Worker, name it (for example "talio-license"), paste this file, Deploy.
//   3. The Worker › Settings › Bindings › Add › KV namespace: variable name LICENSES, the namespace from step 1.
//   4. The Worker › Settings › Variables and secrets › Add › Secret: name LICENSE_PRIVATE_KEY, the whole text of
//      talio-license-private.pem (the same private key that signs the licence keys).
//   5. Make keys with --server https://talio-license.<your-account>.workers.dev (scripts/license-make.cjs).
//
//   POST /activate    { key, machine, name }  → { ok, activation } or { ok: false, message }
//   POST /deactivate  { key, machine }        → { ok }   (frees the seat, from Settings › Licence › Remove)
// LICENSE_PUBLIC_KEY (a variable) is only needed if you made a new key pair: its public key.
//   GET  /status?id=  needs header "authorization: Bearer <ADMIN_TOKEN secret>": the computers on a key
// Kept per key: the computers' ids (a hash, not the computer's name or address), their name as typed by the
// computer, and when each was first and last seen.
const PUBLIC_KEY = "ioZ2QBHA7aJz4I3AX9XEir2a6ZM706T0mPp_m6a9oUA";   // Talio Enterprise's licence public key
const DAYS = 30, DAY = 86400000;
const H = { "Content-Type": "application/json", "Cache-Control": "no-store" };
const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: H });
const b64u = (s) => { s = s.replace(/-/g, "+").replace(/_/g, "/"); while (s.length % 4) s += "="; return Uint8Array.from(atob(s), c => c.charCodeAt(0)); };
const tob64u = (u) => btoa(String.fromCharCode(...new Uint8Array(u))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const enc = new TextEncoder();

let pubKey, privKey;
const pub = async (env) => pubKey || (pubKey = await crypto.subtle.importKey("raw", b64u((env && env.LICENSE_PUBLIC_KEY) || PUBLIC_KEY), { name: "Ed25519" }, false, ["verify"]));
const priv = async (env) => privKey || (privKey = await crypto.subtle.importKey("pkcs8",
  Uint8Array.from(atob(String(env.LICENSE_PRIVATE_KEY || "").replace(/-----[^-]+-----/g, "").replace(/\s+/g, "")), c => c.charCodeAt(0)), { name: "Ed25519" }, false, ["sign"]));

async function readKey(key, env) {
  const parts = String(key || "").replace(/\s+/g, "").split(".");
  if (parts.length !== 3 || parts[0] !== "NCL1") return null;
  let ok = false; try { ok = await crypto.subtle.verify({ name: "Ed25519" }, await pub(env), b64u(parts[2]), enc.encode(parts[1])); } catch (e) {}
  if (!ok) return null;
  try { const info = JSON.parse(new TextDecoder().decode(b64u(parts[1]))); return info && info.product === "NetConfig" && info.id ? info : null; } catch (e) { return null; }
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (url.pathname === "/status" && req.method === "GET") {
      if (!env.ADMIN_TOKEN || req.headers.get("authorization") !== `Bearer ${env.ADMIN_TOKEN}`) return json({ ok: false }, 403);
      return json({ ok: true, id: url.searchParams.get("id"), machines: JSON.parse((await env.LICENSES.get("act:" + url.searchParams.get("id"))) || "{}") });
    }
    if (req.method !== "POST") return json({ ok: false, message: "Not found." }, 404);
    let body; try { body = await req.json(); } catch (e) { return json({ ok: false, message: "Bad request." }, 400); }
    const info = await readKey(body.key, env), machine = String(body.machine || "");
    if (!info) return json({ ok: false, message: "That licence key isn't valid." }, 400);
    if (!/^[a-f0-9]{64}$/.test(machine)) return json({ ok: false, message: "Bad request." }, 400);
    if (info.revoked || (await env.LICENSES.get("revoked:" + info.id))) return json({ ok: false, code: "revoked", message: "That licence key was withdrawn by Talio Enterprise." }, 403);
    const slot = "act:" + info.id, list = JSON.parse((await env.LICENSES.get(slot)) || "{}"), now = Date.now();

    if (url.pathname === "/deactivate") { delete list[machine]; await env.LICENSES.put(slot, JSON.stringify(list)); return json({ ok: true }); }
    if (url.pathname !== "/activate") return json({ ok: false, message: "Not found." }, 404);
    if (info.expires && now > Date.parse(info.expires + "T23:59:59Z")) return json({ ok: false, message: `That licence ended on ${info.expires}.` }, 403);
    const seats = Math.max(1, +info.seats || 1);
    if (!list[machine] && Object.keys(list).length >= seats)
      return json({ ok: false, code: "seats", message: `This key is already used on ${seats} ${seats === 1 ? "computer" : "computers"}, all its seats. Remove it from one of them (Settings › Licence), or ask Talio Enterprise for more seats.` }, 409);
    list[machine] = { first: (list[machine] && list[machine].first) || now, last: now, name: String(body.name || "").slice(0, 80) };
    await env.LICENSES.put(slot, JSON.stringify(list));
    const act = tob64u(enc.encode(JSON.stringify({ t: "act", id: info.id, m: machine, at: now, until: now + DAYS * DAY })));
    const sig = tob64u(await crypto.subtle.sign({ name: "Ed25519" }, await priv(env), enc.encode(act)));
    return json({ ok: true, activation: `NCA1.${act}.${sig}` });
  },
};
