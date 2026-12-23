// Topology map from LLDP / CDP neighbour data (market report, Nice 44). The neighbour tables come from the devices'
// own "show cdp neighbors detail", "show lldp neighbors detail", Aruba / HPE "show lldp info remote-device detail" and
// Huawei / H3C "display lldp neighbor", read over the connected console or SSH sessions or pasted, plus what this
// computer heard itself (Switch port finder). Switch-port history by MAC is the SNMP tools' job, not this map's.

export type Link = { a: string; aPort: string; b: string; bPort: string; via: "CDP" | "LLDP" | "heard" };
export type NodeInfo = { name: string; ip?: string; platform?: string; caps?: string; me?: boolean; read?: boolean };   // read: its own neighbour table was read
export type Topo = { nodes: Record<string, NodeInfo>; links: Link[] };

const clean = (t: string) => String(t || "").replace(/\x1b\[[0-9;?]*[A-Za-z]/g, "").replace(/\r/g, "");
// A device's name, as one name for every way it shows up: "SW-Lobby.hotel.local" and "SW-Lobby" are one device;
// "SEP001122334455" stays as is.
export const short = (n: string) => String(n || "").trim().replace(/\(.*\)$/, "").replace(/\.[a-z][\w-]*(\.[a-z][\w-]*)+$/i, "").trim();
// Interface names in one short form, so "GigabitEthernet1/0/1" and "Gi1/0/1" match.
export const ifShort = (p: string) => String(p || "").trim()
  .replace(/^GigabitEthernet/i, "Gi").replace(/^FastEthernet/i, "Fa").replace(/^TenGigabitEthernet/i, "Te").replace(/^TwentyFiveGigE/i, "Twe")
  .replace(/^FortyGigabitEthernet/i, "Fo").replace(/^HundredGigE/i, "Hu").replace(/^Ethernet/i, "Eth").replace(/^Port-channel/i, "Po");

// The device's own name, from its prompt (SW1#, <SW1>, [SW1], SW1(config)#, user@SW1>).
export function promptName(text: string): string {
  const lines = clean(text).split("\n").map(l => l.trim()).filter(Boolean);
  for (let i = lines.length - 1; i >= 0; i--) {
    const l = lines[i]; let m = l.match(/^(?:\S+@)?([A-Za-z0-9][\w.-]*)(?:\([^)]*\))?[#>]\s*(?:\S.*)?$/) || l.match(/^[<[]~?([A-Za-z0-9][\w.-]*)[>\]]\s*(?:\S.*)?$/);
    if (m && !/^(Device|Port|Local|System|Chassis|Capability)/.test(m[1])) return m[1];
  }
  return "";
}

// Every neighbour in a block of CLI output: { local port, neighbour name, its port, ip, platform }.
export function parseNeighbours(text: string): { lport: string; name: string; port: string; ip: string; platform: string; caps: string; via: "CDP" | "LLDP" }[] {
  const t = clean(text), out = [];
  // Cisco CDP detail: blocks start with "Device ID:"
  for (const b of t.split(/^-{5,}\s*$/m).flatMap(x => x.split(/(?=^Device ID\s*:)/m))) {
    const id = (b.match(/^Device ID\s*:\s*(.+)$/m) || [])[1]; if (!id) continue;
    const intf = b.match(/^Interface\s*:\s*([^,\n]+),\s*Port ID \(outgoing port\)\s*:\s*(.+)$/m);
    out.push({ via: "CDP", name: id.trim(), lport: intf ? intf[1].trim() : "", port: intf ? intf[2].trim() : "", ip: ((b.match(/IP(?:v4)? address\s*:\s*([\d.]+)/i) || [])[1]) || "",
      platform: ((b.match(/^Platform\s*:\s*([^,\n]+)/m) || [])[1] || "").trim(), caps: ((b.match(/Capabilities\s*:\s*(.+)$/m) || [])[1] || "").trim() });
  }
  // Cisco / Arista LLDP detail: "Local Intf:" ... "System Name:"
  for (const b of t.split(/(?=^\s*Local Intf\s*:)/m)) {
    const li = (b.match(/^\s*Local Intf\s*:\s*(\S+)/m) || [])[1]; if (!li) continue;
    out.push({ via: "LLDP", lport: li, name: ((b.match(/^\s*System Name\s*:\s*(.+)$/m) || [])[1] || (b.match(/^\s*Chassis id\s*:\s*(.+)$/m) || [])[1] || "").trim(),
      port: ((b.match(/^\s*Port id\s*:\s*(.+)$/mi) || [])[1] || "").trim(), ip: ((b.match(/(?:IP|IPv4)\s*:\s*([\d.]+)/) || [])[1]) || "",
      platform: ((b.match(/^\s*System Description\s*:\s*\n?\s*(.+)$/m) || [])[1] || "").trim().slice(0, 80), caps: ((b.match(/^\s*Enabled Capabilities\s*:\s*(.+)$/m) || [])[1] || "").trim() });
  }
  // Aruba / HPE ProCurve: "Local Port : 1" ... "SysName : X"
  for (const b of t.split(/(?=^\s*Local Port\s*:)/m)) {
    const lp = (b.match(/^\s*Local Port\s*:\s*(\S+)/m) || [])[1]; if (!lp) continue;
    out.push({ via: "LLDP", lport: lp, name: ((b.match(/^\s*SysName\s*:\s*(.+)$/m) || [])[1] || (b.match(/^\s*ChassisId\s*:\s*(.+)$/m) || [])[1] || "").trim(),
      port: ((b.match(/^\s*PortDescr\s*:\s*(.+)$/m) || [])[1] || (b.match(/^\s*PortId\s*:\s*(.+)$/m) || [])[1] || "").trim(), ip: ((b.match(/^\s*Address\s*:\s*([\d.]+)/m) || [])[1]) || "",
      platform: ((b.match(/^\s*System Descr\s*:\s*(.+)$/m) || [])[1] || "").trim().slice(0, 80), caps: ((b.match(/^\s*System Capabilities Enabled\s*:\s*(.+)$/m) || [])[1] || "").trim() });
  }
  // Huawei / H3C: "<Port> has 1 neighbor(s)" or "LLDP neighbor-information of port 5[GigabitEthernet1/0/5]" ... "System name :"
  for (const b of t.split(/(?=^\S+ has \d+ neighbou?r\(s\)|^LLDP neighbor-information of port)/m)) {
    const lp = (b.match(/^(\S+) has \d+ neighbou?r/m) || [])[1] || (b.match(/^LLDP neighbor-information of port \d+\[([^\]]+)\]/m) || [])[1]; if (!lp) continue;
    out.push({ via: "LLDP", lport: lp, name: ((b.match(/^\s*System name\s*:\s*(.+)$/mi) || [])[1] || "").trim(), port: ((b.match(/^\s*Port ID\s*:\s*(.+)$/mi) || [])[1] || "").trim(),
      ip: ((b.match(/Management address\s*:\s*([\d.]+)/i) || [])[1]) || "", platform: ((b.match(/^\s*System description\s*:\s*(.+)$/mi) || [])[1] || "").trim().slice(0, 80), caps: ((b.match(/System capabilities enabled\s*:\s*(.+)$/mi) || [])[1] || "").trim() });
  }
  return out.filter(n => n.name);
}

// Adds one device's neighbours to the map. A link seen from both ends (A says B, B says A) is one link.
export function addDevice(t: Topo, device: string, text: string, ip = ""): number {
  const me = short(device || promptName(text)); if (!me) return 0;
  t.nodes[me] = { ...(t.nodes[me] || {}), name: me, read: true, ...(ip ? { ip } : {}) };
  let n = 0;
  for (const nb of parseNeighbours(text)) {
    const other = short(nb.name); if (!other || other === me) continue;
    t.nodes[other] = { ...(t.nodes[other] || { name: other }), ...(nb.ip && !(t.nodes[other] || {}).ip ? { ip: nb.ip } : {}), ...(nb.platform && !(t.nodes[other] || {}).platform ? { platform: nb.platform } : {}), ...(nb.caps && !(t.nodes[other] || {}).caps ? { caps: nb.caps } : {}) };
    addLink(t, { a: me, aPort: ifShort(nb.lport), b: other, bPort: ifShort(nb.port), via: nb.via }); n++;
  }
  return n;
}
export function addLink(t: Topo, l: Link) {
  const same = t.links.find(x => (x.a === l.a && x.b === l.b && (x.aPort === l.aPort || !x.aPort || !l.aPort)) || (x.a === l.b && x.b === l.a && (x.aPort === l.bPort || !x.aPort || !l.bPort)));
  if (same) { if (same.a === l.a) { same.aPort = same.aPort || l.aPort; same.bPort = same.bPort || l.bPort; } else { same.aPort = same.aPort || l.bPort; same.bPort = same.bPort || l.aPort; } return; }
  t.links.push(l);
}

// Where each device goes: the most connected device at the top, then each layer of neighbours below it.
export function layout(t: Topo, width = 1000, rowH = 140): Record<string, { x: number; y: number }> {
  const names = Object.keys(t.nodes), deg: Record<string, number> = {}, adj: Record<string, string[]> = {};
  for (const n of names) { deg[n] = 0; adj[n] = []; }
  for (const l of t.links) { if (!adj[l.a] || !adj[l.b]) continue; deg[l.a]++; deg[l.b]++; adj[l.a].push(l.b); adj[l.b].push(l.a); }
  const level: Record<string, number> = {}, rows: string[][] = [];
  const order = [...names].sort((x, y) => (t.nodes[x].me ? 1 : 0) - (t.nodes[y].me ? 1 : 0) || deg[y] - deg[x] || x.localeCompare(y));
  for (const root of order) { if (root in level) continue; const base = rows.length; const q = [root]; level[root] = base;
    while (q.length) { const n = q.shift(); const lv = level[n]; (rows[lv] = rows[lv] || []).push(n);
      for (const m of adj[n].sort((x, y) => deg[y] - deg[x])) if (!(m in level)) { level[m] = lv + 1; q.push(m); } } }
  const pos: Record<string, { x: number; y: number }> = {};
  rows.forEach((r, i) => r.forEach((n, j) => { pos[n] = { x: Math.round(((j + 1) * width) / (r.length + 1)), y: 60 + i * rowH }; }));
  return pos;
}
