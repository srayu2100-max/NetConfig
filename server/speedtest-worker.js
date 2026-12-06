// NetConfig's Wi-Fi and LAN test server (src/netconfig/WifiTest.tsx), for your own Cloudflare account (free plan).
// Deploy: Cloudflare dashboard › Workers & Pages › Create › Worker, paste this file, Deploy; then put its address
// (https://<name>.<your-account>.workers.dev) in NetConfig › Tools › Wi-Fi and LAN test › Test server.
//   GET  /__down?bytes=N   N bytes of zeros (at most 100 MB) for the download and video tests
//   POST /__up             reads what is sent and says how many bytes arrived, for the upload test
//   GET  /__ping           an empty answer, for latency
// It keeps nothing and logs nothing.
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET, POST, HEAD, OPTIONS", "Access-Control-Allow-Headers": "content-type", "Cache-Control": "no-store" };
const CHUNK = new Uint8Array(65536);
export default {
  async fetch(req) {
    const url = new URL(req.url);
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
    if (url.pathname === "/__ping") return new Response("", { headers: CORS });
    if (url.pathname === "/__down") {
      let left = Math.max(0, Math.min(100e6, parseInt(url.searchParams.get("bytes") || "25000000", 10) || 0));
      const body = new ReadableStream({ pull(c) { if (left <= 0) return c.close(); const n = Math.min(left, CHUNK.length); c.enqueue(n === CHUNK.length ? CHUNK : CHUNK.subarray(0, n)); left -= n; } });
      return new Response(body, { headers: { ...CORS, "Content-Type": "application/octet-stream", "Content-Length": String(left) } });
    }
    if (url.pathname === "/__up" && req.method === "POST") {
      let n = 0; const r = req.body ? req.body.getReader() : null;
      if (r) for (;;) { const { value, done } = await r.read(); if (done) break; n += value.length; }
      return new Response(JSON.stringify({ bytes: n }), { headers: { ...CORS, "Content-Type": "application/json" } });
    }
    return new Response("NetConfig test server", { headers: CORS });
  },
};
