// The speed test servers, one list for the whole Wi-Fi and LAN tool (clean-up, 20 Dec 2026: the Room test and the
// Speed test each had their own list of "your servers"; now a server added in one is in the other too).
// An https:// (or http://) server is a web speed test (Cloudflare's, or your own server/speedtest-worker.js) and works in a browser
// too; the others are iperf3 servers (desktop app). Public iperf3 servers from github.com/R0GGER/public-iperf3-servers:
// each listens on a few ports, so when one port is busy with someone else's test the next one is tried.
export const CF = "https://speed.cloudflare.com";
export type Sv = { name: string; place: string; host: string; port?: string; ports?: [number, number]; mine?: boolean };
export const PUBLIC_SERVERS: Sv[] = [
  { name: "Cloudflare", place: "Nearest city, found by itself", host: CF },
  ...([["Leaseweb", "Singapore", "speedtest.sin1.sg.leaseweb.net", 5201, 5210], ["OVHcloud", "Singapore", "sgp.proof.ovh.net", 5201, 5210],
    ["Leaseweb", "Hong Kong", "speedtest.hkg12.hk.leaseweb.net", 5201, 5210], ["FDCservers", "Hong Kong", "lg-hkg.fdcservers.net", 5201, 5202],
    ["Leaseweb", "Tokyo, Japan", "speedtest.tyo11.jp.leaseweb.net", 5201, 5210], ["MyRepublic", "Indonesia", "speedtest.tangerang2.myrepublic.net.id", 9205, 9240],
    ["Realtel", "Delhi, India", "sp2.realtel.in", 5201, 5203], ["Leaseweb", "Sydney, Australia", "speedtest.syd12.au.leaseweb.net", 5201, 5210],
    ["OVHcloud", "Sydney, Australia", "syd.proof.ovh.net", 5201, 5210], ["Leaseweb", "Amsterdam, Netherlands", "speedtest.ams1.nl.leaseweb.net", 5201, 5210],
    ["Online.net", "Paris, France", "iperf.online.net", 5200, 5209]] as const).map(([name, place, host, a, b]) => ({ name, place, host, port: String(a), ports: [a, b] as [number, number] }))];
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
// The Room test kept its servers in NetConfig's settings (cfg.speedServers: { name, url }). They move into the one
// list once; returns the settings without them, or null when there was nothing to move.
export function moveOldServers(cfg) {
  const old = (cfg && cfg.speedServers) || []; if (!old.length) return null;
  const have = new Set(myServers().map(svKey)), add = old.filter(x => x && x.url).map(x => ({ name: x.name || x.url, place: "Your web speed test", host: String(x.url).replace(/\/+$/, ""), port: "", mine: true }))
    .filter(x => !have.has(svKey(x)));
  if (add.length) setMyServers([...myServers(), ...add]);
  const { speedServers, ...rest } = cfg; return rest;
}
