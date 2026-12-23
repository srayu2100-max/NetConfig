// The topology map's readers (src/netconfig/tools/topology.ts): CDP and LLDP neighbour tables as Cisco, Aruba / HPE
// and Huawei print them, joined into one map. Run: node scripts/test-topology.mjs (Node 22.18 or newer reads the .ts file).
import { parseNeighbours, promptName, addDevice, addLink, layout, short, ifShort } from "../src/netconfig/tools/topology.ts";
let bad = 0; const ok = (c, m) => { console.log(`${c ? "  ✓" : "  ✗"} ${m}`); if (!c) bad++; };

const cdp = `CORE1#show cdp neighbors detail
-------------------------
Device ID: SW-Lobby.hotel.local
Entry address(es):
  IP address: 10.10.0.3
Platform: cisco WS-C2960-24TT-L,  Capabilities: Switch IGMP
Interface: GigabitEthernet1/0/1,  Port ID (outgoing port): GigabitEthernet0/1
Holdtime : 140 sec
-------------------------
Device ID: SEP001122334455
Entry address(es):
  IP address: 10.30.0.21
Platform: Cisco IP Phone 8841,  Capabilities: Host Phone
Interface: GigabitEthernet1/0/7,  Port ID (outgoing port): Port 1
CORE1#`;
let n = parseNeighbours(cdp);
ok(n.length === 2 && n[0].name === "SW-Lobby.hotel.local" && n[0].lport === "GigabitEthernet1/0/1" && n[0].port === "GigabitEthernet0/1" && n[0].ip === "10.10.0.3" && /2960/.test(n[0].platform), "Cisco CDP detail: device, both ports, IP, model");
ok(promptName(cdp) === "CORE1", "the device's own name from its prompt");

const lldp = `SW-Lobby#show lldp neighbors detail
------------------------------------------------
Local Intf: Gi0/1
Chassis id: 00aa.bb00.0001
Port id: Gi1/0/1
Port Description: GigabitEthernet1/0/1
System Name: CORE1.hotel.local

System Description:
Cisco IOS Software, C9300

Enabled Capabilities: B,R
Management Addresses:
    IP: 10.10.0.1
------------------------------------------------
Local Intf: Gi0/24
Chassis id: 7483.c2aa.0001
Port id: 7483.c2aa.0001
System Name: AP-Floor1

Enabled Capabilities: W
Management Addresses:
    IP: 10.10.0.40
SW-Lobby#`;
n = parseNeighbours(lldp);
ok(n.length === 2 && n[0].lport === "Gi0/1" && n[0].name === "CORE1.hotel.local" && n[0].port === "Gi1/0/1" && n[0].ip === "10.10.0.1" && n[1].name === "AP-Floor1", "Cisco LLDP detail: local port, neighbour, its port, address");

const aruba = `  LLDP Remote Device Information Detail

  Local Port   : 49
  ChassisType  : mac-address
  ChassisId    : 00 aa bb 00 00 01
  PortType     : local
  PortId       : 28
  SysName      : CORE1
  System Descr : Cisco IOS Software
  PortDescr    : GigabitEthernet1/0/2

  System Capabilities Enabled  : bridge, router
  Remote Management Address
     Type    : ipv4
     Address : 10.10.0.1
SW-Pool# `;
n = parseNeighbours(aruba);
ok(n.length === 1 && n[0].lport === "49" && n[0].name === "CORE1" && n[0].port === "GigabitEthernet1/0/2" && n[0].ip === "10.10.0.1", "Aruba / HPE remote-device detail");
ok(promptName(aruba) === "SW-Pool", "Aruba prompt");

const huawei = `<SW-Spa>display lldp neighbor
GigabitEthernet0/0/24 has 1 neighbor(s):

Neighbor index :1
Chassis type   :MAC address
Chassis ID     :00aa-bb00-0001
Port ID type   :Interface name
Port ID        :GigabitEthernet1/0/3
System name    :CORE1
System description :Cisco IOS Software
Management address : 10.10.0.1
<SW-Spa>`;
n = parseNeighbours(huawei);
ok(n.length === 1 && n[0].lport === "GigabitEthernet0/0/24" && n[0].name === "CORE1" && n[0].port === "GigabitEthernet1/0/3", "Huawei display lldp neighbor");
ok(promptName(huawei) === "SW-Spa", "Huawei prompt <SW-Spa>");

ok(short("SW-Lobby.hotel.local") === "SW-Lobby" && short("SEP001122334455") === "SEP001122334455" && short("10.0.0.1") === "10.0.0.1", "names: the domain comes off, an address stays");
ok(ifShort("GigabitEthernet1/0/1") === "Gi1/0/1" && ifShort("TenGigabitEthernet1/1/1") === "Te1/1/1", "interface names in short form");

// one map from four devices: the CORE1 - SW-Lobby link is seen from both ends and counted once
const t = { nodes: {}, links: [] };
addDevice(t, "", cdp); addDevice(t, "", lldp); addDevice(t, "", aruba); addDevice(t, "", huawei);
const coreLobby = t.links.filter(l => [l.a, l.b].sort().join() === "CORE1,SW-Lobby");
ok(coreLobby.length === 1 && ((coreLobby[0].a === "CORE1" && coreLobby[0].aPort === "Gi1/0/1" && coreLobby[0].bPort === "Gi0/1") || (coreLobby[0].a === "SW-Lobby" && coreLobby[0].aPort === "Gi0/1" && coreLobby[0].bPort === "Gi1/0/1")), "a link seen from both ends is one link, with both ports");
ok(Object.keys(t.nodes).sort().join() === "AP-Floor1,CORE1,SEP001122334455,SW-Lobby,SW-Pool,SW-Spa" && t.links.length === 5, "6 devices and 5 links");
ok(t.nodes["SW-Lobby"].ip === "10.10.0.3" && t.nodes["CORE1"].ip === "10.10.0.1", "addresses kept from what neighbours said");
addLink(t, { a: "My laptop", aPort: "eth0", b: "SW-Lobby", bPort: "Gi0/5", via: "heard" }); t.nodes["My laptop"] = { name: "My laptop", me: true };
const pos = layout(t, 1000);
ok(pos.CORE1.y < pos["SW-Lobby"].y && pos["SW-Lobby"].y < pos["AP-Floor1"].y && Object.keys(pos).length === 7, "layout: the core on top, each layer of neighbours below");
console.log(bad ? `\n${bad} check(s) failed` : "\nAll topology checks passed"); process.exit(bad ? 1 : 0);
