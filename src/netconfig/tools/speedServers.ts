// The speed test servers, one list for the whole Wi-Fi and LAN tool (clean-up, 20 Dec 2026: the Room test and the
// Speed test each had their own list of "your servers"; now a server added in one is in the other too).
// An https:// (or http://) server is a web speed test (Cloudflare's, or your own server/speedtest-worker.js) and works in a browser
// too; the others are iperf3 servers (desktop app). Public iperf3 servers from github.com/R0GGER/public-iperf3-servers:
// each listens on a few ports, so when one port is busy with someone else's test the next one is tried.
// Around the world (owner, 20 Dec 2026: "test server seem to have all server around the world, make the dropdown can
// typing searching"): the web servers and the iperf3 servers of speedServerList.ts, each with its city, country and
// continent, so the lists can be searched by typing and grouped by continent (ServerPicker.tsx).
import { WEB, IPERF3, COUNTRY } from "./speedServerList";
import { desktop } from "../../lib/desktop";
const lookups = () => { const d = desktop(); return d && d.look ? d.look : null; };
export const CF = "https://speed.cloudflare.com";
// paths: a LibreSpeed server's download, upload and ping paths (Cloudflare's and your own server/speedtest-worker.js
// answer /__down and /__up instead).
export type Sv = { name: string; place: string; host: string; port?: string; ports?: [number, number]; mine?: boolean; cc?: string; city?: string; region?: string; paths?: [string, string, string] };
export const REGIONS = ["Asia", "Europe", "North America", "South America", "Africa", "Oceania"];
const placeIn = (city: string, cc: string) => { const c = COUNTRY[cc] || cc; return !city || city === c ? c : `${city}, ${c}`; };
export const PUBLIC_SERVERS: Sv[] = [
  { name: "Cloudflare", place: "Nearest city, found by itself", host: CF },
  ...WEB.map(([name, city, cc, region, host, dl, ul, ping]) => ({ name, place: placeIn(city, cc), host, cc, city, region, paths: [dl, ul, ping] as [string, string, string] })),
  ...IPERF3.map(([name, city, cc, region, host, a, b]) => ({ name: name || "iperf3 server", place: placeIn(city, cc), host, port: String(a), ports: [a, b] as [number, number], cc, city, region }))];
// The paths of a public LibreSpeed server, by its address; null for Cloudflare's kind (/__down, /__up).
export const webPaths = (url: string) => { const u = String(url || "").replace(/\/+$/, "").toLowerCase(), x = PUBLIC_SERVERS.find(y => y.paths && y.host.toLowerCase() === u); return x ? x.paths : null; };
// The flag of a country code (two letters), as an emoji.
export const flag = (cc?: string) => cc && /^[A-Z]{2}$/.test(cc) ? String.fromCodePoint(...[...cc].map(c => 0x1F1A5 + c.charCodeAt(0))) : "";
// Typing to search: every word typed must be in the company, the city, the country, its code, the continent or the address.
export const svText = (x: Sv) => [x.name, x.place, x.city, x.cc, x.cc && COUNTRY[x.cc], x.region, x.host].filter(Boolean).join(" ").toLowerCase();
export const svMatch = (x: Sv, q: string) => { const t = svText(x); return String(q || "").toLowerCase().split(/\s+/).filter(Boolean).every(w => t.includes(w)); };

// ---------- ping each server once, to sort them and to show the nearest ----------
// A web server: the quickest of 3 small requests. An iperf3 server (desktop app): the quickest of 2 connections to its
// port. Kept for this session (key: svKey); pingAll again measures again. Answers null when the server didn't answer.
const PINGS = new Map<string, number | null>(), PEVT = "nc:svping";
export const pingOf = (x: Sv) => PINGS.has(svKey(x)) ? PINGS.get(svKey(x)) : undefined;
export const onPings = (f: () => void) => { window.addEventListener(PEVT, f); return () => window.removeEventListener(PEVT, f); };
export const canPing = (x: Sv) => isWeb(x.host) || !!lookups();
async function pingOne(x: Sv): Promise<number | null> {
  let best: number | null = null;
  if (isWeb(x.host)) { const base = x.host.replace(/\/+$/, ""), u = x.paths ? `${base}/${x.paths[2]}?cors=true` : `${base}/__down?bytes=0`;
    for (let i = 0; i < 3; i++) { const t = performance.now(); try { const r = await fetch(`${u}${u.includes("?") ? "&" : "?"}t=${Date.now()}${i}`, { cache: "no-store", signal: AbortSignal.timeout(4000) }); await r.arrayBuffer().catch(() => {}); if (!r.ok) break; const ms = performance.now() - t; if (best == null || ms < best) best = ms; } catch (e) { break; } } }
  else { const L = lookups(); if (!L) return null;
    for (let i = 0; i < 2; i++) { try { const r = await L.probe({ kind: "tcp", host: x.host, port: +(x.port || 5201) }); if (!r || !r.ok || r.ms == null) break; if (best == null || r.ms < best) best = r.ms; } catch (e) { break; } } }
  return best == null ? null : Math.round(best);
}
let pinging: Promise<void> | null = null;
export function pingAll(list: Sv[], again = false) {
  if (pinging && !again) return pinging;
  const todo = list.filter(x => canPing(x) && (again || !PINGS.has(svKey(x)))); let i = 0;
  const one = async () => { while (i < todo.length) { const x = todo[i++]; PINGS.set(svKey(x), await pingOne(x)); try { window.dispatchEvent(new Event(PEVT)); } catch (e) {} } };
  pinging = Promise.all(Array.from({ length: 8 }, one)).then(() => { pinging = null; }); return pinging;
}
export const isWeb = (host) => /^https?:\/\//i.test(String(host || ""));
export const svKey = (x: Sv) => isWeb(x.host) ? x.host.toLowerCase() : `${x.host}:${x.port || 5201}`;

// Where the Wi-Fi tool keeps its own settings; "mine" in it is the servers you added.
export const KEEP = "netconfig.wifi";
const raw = () => { try { return JSON.parse(localStorage.getItem(KEEP) || "{}") || {}; } catch (e) { return {}; } };
const EVT = "nc:speedsv";
export const myServers = (): Sv[] => (raw().mine || []).map(x => ({ ...x, mine: true }));
export const setMyServers = (list: Sv[]) => { try { localStorage.setItem(KEEP, JSON.stringify({ ...raw(), mine: list })); } catch (e) {} try { window.dispatchEvent(new Event(EVT)); } catch (e) {} };
export const onMyServers = (f: () => void) => { window.addEventListener(EVT, f); return () => window.removeEventListener(EVT, f); };
export const addMyServer = (x: Sv) => setMyServers([...myServers().filter(y => svKey(y) !== svKey(x)), { ...x, mine: true }]);
export const removeMyServer = (x: Sv) => setMyServers(myServers().filter(y => svKey(y) !== svKey(x)));
// The server the Floor heatmap's speed test uses (sv: an svKey, or "auto"): the one chosen in the Room test's Test
// server (its key: "auto", a web address, or iperf3://host:port), since the Speed only mode is gone.
export const setChosenSv = (k: string) => { const sv = !k || k === "auto" ? "auto" : k.startsWith("iperf3://") ? k.slice(9) : k.toLowerCase(); try { localStorage.setItem(KEEP, JSON.stringify({ ...raw(), sv })); } catch (e) {} };
// The Room test kept its servers in NetConfig's settings (cfg.speedServers: { name, url }). They move into the one
// list once; returns the settings without them, or null when there was nothing to move.
export function moveOldServers(cfg) {
  const old = (cfg && cfg.speedServers) || []; if (!old.length) return null;
  const have = new Set(myServers().map(svKey)), add = old.filter(x => x && x.url).map(x => ({ name: x.name || x.url, place: "Your web speed test", host: String(x.url).replace(/\/+$/, ""), port: "", mine: true }))
    .filter(x => !have.has(svKey(x)));
  if (add.length) setMyServers([...myServers(), ...add]);
  const { speedServers, ...rest } = cfg; return rest;
}
