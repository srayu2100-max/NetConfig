// Bluetooth Low Energy for the Floor heatmap (23 Dec 2026): what the desktop app heard at a spot (electron/survey.js
// › bleScan, through macOS CoreBluetooth), read into names and beacons. macOS never tells an app a device's Bluetooth
// address; it gives an id of its own that stays the same on this Mac for a device that keeps its address. Beacons,
// sensors and door locks do. Phones and watches change theirs every quarter of an hour or so.
// Pure functions, checked by scripts/test-survey3.mjs.
export type BleRaw = { id: string; name?: string; rssi: number; n?: number; mfr?: string; services?: string[]; tx?: number | null };
export type Ble = { key: string; name: string; maker: string; kind: string; dbm: number };
// Bluetooth SIG company numbers seen most in buildings.
const MAKERS: Record<number, string> = { 0x0006: "Microsoft", 0x004c: "Apple", 0x0059: "Nordic Semiconductor", 0x0075: "Samsung", 0x0087: "Garmin", 0x009e: "Bose", 0x00e0: "Google", 0x012d: "Sony", 0x015d: "Estimote", 0x0499: "Ruuvi" };
const KINDS: Record<string, string> = { FEAA: "Eddystone beacon", "1812": "Keyboard, mouse or remote", "180D": "Heart rate sensor", "181A": "Environment sensor", FCD2: "BTHome sensor" };
const short = (u: string) => { const s = String(u || "").toUpperCase(), m = s.match(/^0000([0-9A-F]{4})-0000-1000-8000-00805F9B34FB$/); return m ? m[1] : s; };
export function readBle(r: BleRaw): Ble {
  const h = String(r.mfr || "").toLowerCase().replace(/[^0-9a-f]/g, ""), co = h.length >= 4 ? parseInt(h.slice(2, 4) + h.slice(0, 2), 16) : -1, maker = MAKERS[co] || "";
  // iBeacon: Apple's number, 02 15, the UUID (16 bytes), major, minor, power at 1 m.
  if (h.startsWith("4c000215") && h.length >= 50) { const u = h.slice(8, 40), uuid = `${u.slice(0, 8)}-${u.slice(8, 12)}-${u.slice(12, 16)}-${u.slice(16, 20)}-${u.slice(20)}`.toUpperCase(), major = parseInt(h.slice(40, 44), 16), minor = parseInt(h.slice(44, 48), 16);
    return { key: `ib:${uuid}:${major}:${minor}`, name: r.name || `iBeacon ${major} / ${minor}`, maker: "", kind: "iBeacon", dbm: Math.round(r.rssi) }; }
  const kind = (r.services || []).map(s => KINDS[short(s)]).find(Boolean) || "";
  return { key: r.id, name: r.name || (kind || (maker ? `${maker} device` : "Unnamed device")) + ` ${String(r.id).replace(/[^0-9a-z]/gi, "").slice(-4).toUpperCase()}`, maker, kind, dbm: Math.round(r.rssi) };
}
// Everything heard, strongest first; the same beacon heard twice is kept once.
export function readBleList(list: BleRaw[]): Ble[] {
  const m = new Map<string, Ble>(); for (const r of list || []) { if (!r || !r.id || !(r.rssi < 0) || r.rssi < -127) continue; const b = readBle(r), o = m.get(b.key); if (!o || b.dbm > o.dbm) m.set(b.key, b); }
  return [...m.values()].sort((a, b) => b.dbm - a.dbm);
}
// Every device in a survey with the number of readings that heard it: the ones heard at the most spots first.
export function bleSeen(points: { ble?: Ble[] }[]) {
  const m = new Map<string, { b: Ble; n: number }>(); for (const p of points) for (const b of p.ble || []) { const o = m.get(b.key); if (o) { o.n++; if (b.dbm > o.b.dbm) o.b = b; } else m.set(b.key, { b, n: 1 }); }
  return [...m.values()].sort((a, b) => b.n - a.n || b.b.dbm - a.b.dbm);
}
