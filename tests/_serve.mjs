// Serves the built app to the tests over http://127.0.0.1 (a file:// page can't fetch netconfig/oui.json, and newer
// Chromium refuses the clipboard there). The server doesn't keep the test running once it is done.
import http from "http"; import fs from "fs"; import path from "path";
const ROOT = path.resolve(import.meta.dirname, "..");
const TYPES = { ".html": "text/html", ".json": "application/json", ".js": "text/javascript", ".txt": "text/plain" };
const srv = http.createServer((q, r) => { const f = path.join(ROOT, decodeURIComponent(q.url.split("?")[0]));
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { "content-type": TYPES[path.extname(f)] || "application/octet-stream" }); fs.createReadStream(f).pipe(r); });
await new Promise((res) => srv.listen(0, "127.0.0.1", res)); srv.unref();
export const ORIGIN = `http://127.0.0.1:${srv.address().port}`;
export const APP = `${ORIGIN}/dist/index.html`;
