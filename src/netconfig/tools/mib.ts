// The MIB tree NetConfig names SNMP objects with (SNMP tools, market report Must #8: "MIB browser, walker, trap
// receiver, live interface and CPU graphs"). It holds the objects engineers read most (system, interfaces, IP, bridge
// and VLAN tables, LLDP, ENTITY, HOST-RESOURCES, and the CPU and memory objects of Cisco, Juniper, Huawei, Fortinet and
// Net-SNMP), and any MIB file loaded in the MIB browser, read here by a small SMI parser and kept on this computer.
// It works in the web page too: the tree needs no network.

export type MibNode = { oid: string; name: string; module: string; kind?: "node" | "table" | "entry" | "column" | "scalar" | "notification" | "group";
  syntax?: string; access?: string; status?: string; desc?: string; enums?: Record<string, string>; index?: string[]; units?: string; objects?: string[] };

const ENUM_STATUS = { 1: "up", 2: "down", 3: "testing", 4: "unknown", 5: "dormant", 6: "notPresent", 7: "lowerLayerDown" };
const ENUM_IFTYPE = { 1: "other", 6: "ethernetCsmacd", 23: "ppp", 24: "softwareLoopback", 53: "propVirtual", 71: "ieee80211", 117: "gigabitEthernet", 131: "tunnel", 135: "l2vlan", 136: "l3ipvlan", 161: "ieee8023adLag", 209: "bridge" };
const ENUM_TRUTH = { 1: "true", 2: "false" };
const ENUM_FDB = { 1: "other", 2: "invalid", 3: "learned", 4: "self", 5: "mgmt" };
const ENUM_ENTCLASS = { 1: "other", 2: "unknown", 3: "chassis", 4: "backplane", 5: "container", 6: "powerSupply", 7: "fan", 8: "sensor", 9: "module", 10: "port", 11: "stack", 12: "cpu" };

// [name, oid, kind, syntax, access, description, enums?]. Modules are the groups below.
type Row = [string, string, MibNode["kind"], string?, string?, string?, Record<string, string>?];
const RO = "read-only", RW = "read-write", NA = "not-accessible", NF = "accessible-for-notify";
const BASE: Record<string, Row[]> = {
  "SNMPv2-SMI": [["iso", "1", "node"], ["org", "1.3", "node"], ["dod", "1.3.6", "node"], ["internet", "1.3.6.1", "node"], ["directory", "1.3.6.1.1", "node"], ["mgmt", "1.3.6.1.2", "node"],
    ["mib-2", "1.3.6.1.2.1", "node"], ["transmission", "1.3.6.1.2.1.10", "node"], ["experimental", "1.3.6.1.3", "node"], ["private", "1.3.6.1.4", "node"], ["enterprises", "1.3.6.1.4.1", "node"],
    ["security", "1.3.6.1.5", "node"], ["snmpV2", "1.3.6.1.6", "node"], ["snmpDomains", "1.3.6.1.6.1", "node"], ["snmpProxys", "1.3.6.1.6.2", "node"], ["snmpModules", "1.3.6.1.6.3", "node"],
    ["std", "1.0", "node"], ["iso8802", "1.0.8802", "node"], ["ieee802dot1", "1.0.8802.1", "node"], ["ieee802dot1mibs", "1.0.8802.1.1", "node"]],
  "SNMPv2-MIB": [["system", "1.3.6.1.2.1.1", "node", "", "", "The device's name, description, uptime, contact and location."],
    ["sysDescr", "1.3.6.1.2.1.1.1", "scalar", "DisplayString", RO, "A description of the device: usually the maker, model and software version."],
    ["sysObjectID", "1.3.6.1.2.1.1.2", "scalar", "OBJECT IDENTIFIER", RO, "The maker's identifier for this kind of device (under enterprises.<maker number>)."],
    ["sysUpTime", "1.3.6.1.2.1.1.3", "scalar", "TimeTicks", RO, "How long the SNMP agent has run, in hundredths of a second."],
    ["sysContact", "1.3.6.1.2.1.1.4", "scalar", "DisplayString", RW, "Who looks after the device."],
    ["sysName", "1.3.6.1.2.1.1.5", "scalar", "DisplayString", RW, "The device's name, usually its host name."],
    ["sysLocation", "1.3.6.1.2.1.1.6", "scalar", "DisplayString", RW, "Where the device is."],
    ["sysServices", "1.3.6.1.2.1.1.7", "scalar", "INTEGER (0..127)", RO, "The layers the device works at, as bits (2 = bridge, 4 = router, 64 = applications)."],
    ["snmp", "1.3.6.1.2.1.11", "node", "", "", "The SNMP agent's own counters."],
    ["snmpInPkts", "1.3.6.1.2.1.11.1", "scalar", "Counter32", RO, "SNMP messages the agent received."],
    ["snmpInBadCommunityNames", "1.3.6.1.2.1.11.4", "scalar", "Counter32", RO, "Messages with a community the agent doesn't know."],
    ["snmpEnableAuthenTraps", "1.3.6.1.2.1.11.30", "scalar", "INTEGER", RW, "Whether the agent sends authenticationFailure traps.", { 1: "enabled", 2: "disabled" }],
    ["snmpMIB", "1.3.6.1.6.3.1", "node"], ["snmpMIBObjects", "1.3.6.1.6.3.1.1", "node"], ["snmpTrap", "1.3.6.1.6.3.1.1.4", "node"],
    ["snmpTrapOID", "1.3.6.1.6.3.1.1.4.1", "scalar", "OBJECT IDENTIFIER", NF, "Which notification a v2 trap or inform is."],
    ["snmpTrapEnterprise", "1.3.6.1.6.3.1.1.4.3", "scalar", "OBJECT IDENTIFIER", NF, "The enterprise of a v1 trap that was turned into a v2 trap."],
    ["snmpTraps", "1.3.6.1.6.3.1.1.5", "node", "", "", "The generic traps."],
    ["coldStart", "1.3.6.1.6.3.1.1.5.1", "notification", "", "", "The device started (or restarted with its configuration possibly changed)."],
    ["warmStart", "1.3.6.1.6.3.1.1.5.2", "notification", "", "", "The device restarted with its configuration unchanged."],
    ["authenticationFailure", "1.3.6.1.6.3.1.1.5.5", "notification", "", "", "Someone used a wrong community or v3 user."],
    ["snmpFrameworkMIB", "1.3.6.1.6.3.10", "node"], ["snmpEngine", "1.3.6.1.6.3.10.2.1", "node"],
    ["snmpEngineID", "1.3.6.1.6.3.10.2.1.1", "scalar", "SnmpEngineID", RO, "The agent's v3 engine ID."], ["snmpEngineBoots", "1.3.6.1.6.3.10.2.1.2", "scalar", "INTEGER", RO, "How many times the agent started."],
    ["snmpEngineTime", "1.3.6.1.6.3.10.2.1.3", "scalar", "INTEGER", RO, "Seconds since the agent last started."],
    ["snmpUsmMIB", "1.3.6.1.6.3.15", "node"], ["usmStats", "1.3.6.1.6.3.15.1.1", "node", "", "", "v3 errors the agent counted."],
    ["usmStatsUnknownUserNames", "1.3.6.1.6.3.15.1.1.3", "scalar", "Counter32", RO, "v3 requests from a user the agent doesn't know."],
    ["usmStatsWrongDigests", "1.3.6.1.6.3.15.1.1.5", "scalar", "Counter32", RO, "v3 requests with a wrong signature (wrong authentication password)."],
    ["usmStatsDecryptionErrors", "1.3.6.1.6.3.15.1.1.6", "scalar", "Counter32", RO, "v3 requests the agent couldn't decrypt (wrong privacy password)."]],
  "IF-MIB": [["interfaces", "1.3.6.1.2.1.2", "node", "", "", "The device's ports and other interfaces."],
    ["ifNumber", "1.3.6.1.2.1.2.1", "scalar", "Integer32", RO, "How many interfaces there are."],
    ["ifTable", "1.3.6.1.2.1.2.2", "table", "", NA, "One row per interface."], ["ifEntry", "1.3.6.1.2.1.2.2.1", "entry", "", NA, "One interface, by ifIndex."],
    ["ifIndex", "1.3.6.1.2.1.2.2.1.1", "column", "InterfaceIndex", RO, "The interface's number in these tables."],
    ["ifDescr", "1.3.6.1.2.1.2.2.1.2", "column", "DisplayString", RO, "The interface's description, often its full name (GigabitEthernet1/0/1)."],
    ["ifType", "1.3.6.1.2.1.2.2.1.3", "column", "IANAifType", RO, "The kind of interface.", ENUM_IFTYPE],
    ["ifMtu", "1.3.6.1.2.1.2.2.1.4", "column", "Integer32", RO, "The largest packet, in bytes."],
    ["ifSpeed", "1.3.6.1.2.1.2.2.1.5", "column", "Gauge32", RO, "The speed in bits per second (tops out at 4.29 Gb/s; see ifHighSpeed)."],
    ["ifPhysAddress", "1.3.6.1.2.1.2.2.1.6", "column", "PhysAddress", RO, "The MAC address."],
    ["ifAdminStatus", "1.3.6.1.2.1.2.2.1.7", "column", "INTEGER", RW, "Whether the port is turned on (shutdown is down).", { 1: "up", 2: "down", 3: "testing" }],
    ["ifOperStatus", "1.3.6.1.2.1.2.2.1.8", "column", "INTEGER", RO, "Whether the link is up.", ENUM_STATUS],
    ["ifLastChange", "1.3.6.1.2.1.2.2.1.9", "column", "TimeTicks", RO, "sysUpTime when the link last changed."],
    ["ifInOctets", "1.3.6.1.2.1.2.2.1.10", "column", "Counter32", RO, "Bytes received (wraps quickly on fast links; see ifHCInOctets)."],
    ["ifInUcastPkts", "1.3.6.1.2.1.2.2.1.11", "column", "Counter32", RO, "Unicast packets received."],
    ["ifInNUcastPkts", "1.3.6.1.2.1.2.2.1.12", "column", "Counter32", RO, "Multicast and broadcast packets received (old; see ifInMulticastPkts)."],
    ["ifInDiscards", "1.3.6.1.2.1.2.2.1.13", "column", "Counter32", RO, "Received packets thrown away with no error (often buffers full)."],
    ["ifInErrors", "1.3.6.1.2.1.2.2.1.14", "column", "Counter32", RO, "Received packets with errors (CRC, runts): a cable or duplex problem."],
    ["ifInUnknownProtos", "1.3.6.1.2.1.2.2.1.15", "column", "Counter32", RO, "Received packets of a protocol the device doesn't know."],
    ["ifOutOctets", "1.3.6.1.2.1.2.2.1.16", "column", "Counter32", RO, "Bytes sent (wraps quickly on fast links; see ifHCOutOctets)."],
    ["ifOutUcastPkts", "1.3.6.1.2.1.2.2.1.17", "column", "Counter32", RO, "Unicast packets sent."],
    ["ifOutNUcastPkts", "1.3.6.1.2.1.2.2.1.18", "column", "Counter32", RO, "Multicast and broadcast packets sent (old; see ifOutMulticastPkts)."],
    ["ifOutDiscards", "1.3.6.1.2.1.2.2.1.19", "column", "Counter32", RO, "Packets to send thrown away (often a congested port)."],
    ["ifOutErrors", "1.3.6.1.2.1.2.2.1.20", "column", "Counter32", RO, "Packets that couldn't be sent because of errors."],
    ["ifOutQLen", "1.3.6.1.2.1.2.2.1.21", "column", "Gauge32", RO, "Packets waiting to be sent (old)."], ["ifSpecific", "1.3.6.1.2.1.2.2.1.22", "column", "OBJECT IDENTIFIER", RO, "Old; usually 0.0."],
    ["ifMIB", "1.3.6.1.2.1.31", "node"], ["ifMIBObjects", "1.3.6.1.2.1.31.1", "node"],
    ["ifXTable", "1.3.6.1.2.1.31.1.1", "table", "", NA, "More about each interface: short name, alias and 64-bit counters."], ["ifXEntry", "1.3.6.1.2.1.31.1.1.1", "entry", "", NA, "One interface, by ifIndex."],
    ["ifName", "1.3.6.1.2.1.31.1.1.1.1", "column", "DisplayString", RO, "The interface's short name (Gi1/0/1)."],
    ["ifInMulticastPkts", "1.3.6.1.2.1.31.1.1.1.2", "column", "Counter32", RO, "Multicast packets received."], ["ifInBroadcastPkts", "1.3.6.1.2.1.31.1.1.1.3", "column", "Counter32", RO, "Broadcast packets received."],
    ["ifOutMulticastPkts", "1.3.6.1.2.1.31.1.1.1.4", "column", "Counter32", RO, "Multicast packets sent."], ["ifOutBroadcastPkts", "1.3.6.1.2.1.31.1.1.1.5", "column", "Counter32", RO, "Broadcast packets sent."],
    ["ifHCInOctets", "1.3.6.1.2.1.31.1.1.1.6", "column", "Counter64", RO, "Bytes received, 64-bit (needs v2c or v3)."],
    ["ifHCInUcastPkts", "1.3.6.1.2.1.31.1.1.1.7", "column", "Counter64", RO, "Unicast packets received, 64-bit."],
    ["ifHCOutOctets", "1.3.6.1.2.1.31.1.1.1.10", "column", "Counter64", RO, "Bytes sent, 64-bit (needs v2c or v3)."],
    ["ifHCOutUcastPkts", "1.3.6.1.2.1.31.1.1.1.11", "column", "Counter64", RO, "Unicast packets sent, 64-bit."],
    ["ifLinkUpDownTrapEnable", "1.3.6.1.2.1.31.1.1.1.14", "column", "INTEGER", RW, "Whether the port sends linkUp and linkDown traps.", { 1: "enabled", 2: "disabled" }],
    ["ifHighSpeed", "1.3.6.1.2.1.31.1.1.1.15", "column", "Gauge32", RO, "The speed in Mb/s."],
    ["ifPromiscuousMode", "1.3.6.1.2.1.31.1.1.1.16", "column", "TruthValue", RW, "Whether the port takes every frame.", ENUM_TRUTH],
    ["ifConnectorPresent", "1.3.6.1.2.1.31.1.1.1.17", "column", "TruthValue", RO, "Whether it is a physical port.", ENUM_TRUTH],
    ["ifAlias", "1.3.6.1.2.1.31.1.1.1.18", "column", "DisplayString", RW, "The port's description, as typed in its configuration."],
    ["ifCounterDiscontinuityTime", "1.3.6.1.2.1.31.1.1.1.19", "column", "TimeStamp", RO, "When the counters last restarted."],
    ["linkDown", "1.3.6.1.6.3.1.1.5.3", "notification", "", "", "A port went down. The trap carries ifIndex, ifAdminStatus and ifOperStatus."],
    ["linkUp", "1.3.6.1.6.3.1.1.5.4", "notification", "", "", "A port came up. The trap carries ifIndex, ifAdminStatus and ifOperStatus."]],
  "IP-MIB": [["ip", "1.3.6.1.2.1.4", "node", "", "", "IP addresses, routes and the ARP table."],
    ["ipForwarding", "1.3.6.1.2.1.4.1", "scalar", "INTEGER", RW, "Whether the device routes.", { 1: "forwarding", 2: "notForwarding" }],
    ["ipDefaultTTL", "1.3.6.1.2.1.4.2", "scalar", "Integer32", RW, "The TTL the device puts on its own packets."],
    ["ipAddrTable", "1.3.6.1.2.1.4.20", "table", "", NA, "The device's own IPv4 addresses."], ["ipAddrEntry", "1.3.6.1.2.1.4.20.1", "entry", "", NA, "One address."],
    ["ipAdEntAddr", "1.3.6.1.2.1.4.20.1.1", "column", "IpAddress", RO, "The address."], ["ipAdEntIfIndex", "1.3.6.1.2.1.4.20.1.2", "column", "Integer32", RO, "The interface (ifIndex) it is on."],
    ["ipAdEntNetMask", "1.3.6.1.2.1.4.20.1.3", "column", "IpAddress", RO, "Its mask."],
    ["ipRouteTable", "1.3.6.1.2.1.4.21", "table", "", NA, "The routing table (old form)."], ["ipRouteEntry", "1.3.6.1.2.1.4.21.1", "entry", "", NA, "One route."],
    ["ipRouteDest", "1.3.6.1.2.1.4.21.1.1", "column", "IpAddress", RO, "The destination."], ["ipRouteNextHop", "1.3.6.1.2.1.4.21.1.7", "column", "IpAddress", RO, "The next hop."],
    ["ipRouteMask", "1.3.6.1.2.1.4.21.1.11", "column", "IpAddress", RO, "The destination's mask."],
    ["ipNetToMediaTable", "1.3.6.1.2.1.4.22", "table", "", NA, "The ARP table: IP address to MAC address."], ["ipNetToMediaEntry", "1.3.6.1.2.1.4.22.1", "entry", "", NA, "One ARP entry, by ifIndex and IP."],
    ["ipNetToMediaIfIndex", "1.3.6.1.2.1.4.22.1.1", "column", "Integer32", RO, "The interface."], ["ipNetToMediaPhysAddress", "1.3.6.1.2.1.4.22.1.2", "column", "PhysAddress", RO, "The MAC address."],
    ["ipNetToMediaNetAddress", "1.3.6.1.2.1.4.22.1.3", "column", "IpAddress", RO, "The IP address."], ["ipNetToMediaType", "1.3.6.1.2.1.4.22.1.4", "column", "INTEGER", RO, "How the entry was learned.", { 1: "other", 2: "invalid", 3: "dynamic", 4: "static" }],
    ["icmp", "1.3.6.1.2.1.5", "node"], ["tcp", "1.3.6.1.2.1.6", "node"], ["udp", "1.3.6.1.2.1.7", "node"]],
  "HOST-RESOURCES-MIB": [["host", "1.3.6.1.2.1.25", "node", "", "", "Servers, printers and many switches: CPU, memory, disks and software."],
    ["hrSystem", "1.3.6.1.2.1.25.1", "node"], ["hrSystemUptime", "1.3.6.1.2.1.25.1.1", "scalar", "TimeTicks", RO, "How long the computer has run (not just the agent)."],
    ["hrSystemProcesses", "1.3.6.1.2.1.25.1.6", "scalar", "Gauge32", RO, "Processes running now."],
    ["hrStorage", "1.3.6.1.2.1.25.2", "node"], ["hrStorageTypes", "1.3.6.1.2.1.25.2.1", "node"], ["hrStorageRam", "1.3.6.1.2.1.25.2.1.2", "node", "", "", "Storage type: memory (RAM)."],
    ["hrStorageVirtualMemory", "1.3.6.1.2.1.25.2.1.3", "node"], ["hrStorageFixedDisk", "1.3.6.1.2.1.25.2.1.4", "node"],
    ["hrMemorySize", "1.3.6.1.2.1.25.2.2", "scalar", "KBytes", RO, "Memory, in KB."],
    ["hrStorageTable", "1.3.6.1.2.1.25.2.3", "table", "", NA, "Memory and disks."], ["hrStorageEntry", "1.3.6.1.2.1.25.2.3.1", "entry", "", NA, "One memory or disk."],
    ["hrStorageIndex", "1.3.6.1.2.1.25.2.3.1.1", "column", "Integer32", RO, ""], ["hrStorageType", "1.3.6.1.2.1.25.2.3.1.2", "column", "OBJECT IDENTIFIER", RO, "Memory, disk, and so on."],
    ["hrStorageDescr", "1.3.6.1.2.1.25.2.3.1.3", "column", "DisplayString", RO, "Its name."], ["hrStorageAllocationUnits", "1.3.6.1.2.1.25.2.3.1.4", "column", "Integer32", RO, "Bytes per unit."],
    ["hrStorageSize", "1.3.6.1.2.1.25.2.3.1.5", "column", "Integer32", RO, "Size, in units."], ["hrStorageUsed", "1.3.6.1.2.1.25.2.3.1.6", "column", "Integer32", RO, "Used, in units."],
    ["hrDevice", "1.3.6.1.2.1.25.3", "node"], ["hrProcessorTable", "1.3.6.1.2.1.25.3.3", "table", "", NA, "One row per processor."], ["hrProcessorEntry", "1.3.6.1.2.1.25.3.3.1", "entry", "", NA, ""],
    ["hrProcessorFrwID", "1.3.6.1.2.1.25.3.3.1.1", "column", "ProductID", RO, ""], ["hrProcessorLoad", "1.3.6.1.2.1.25.3.3.1.2", "column", "Integer32 (0..100)", RO, "The processor's load over the last minute, in percent."],
    ["hrSWRun", "1.3.6.1.2.1.25.4", "node"], ["hrSWRunName", "1.3.6.1.2.1.25.4.2.1.2", "column", "DisplayString", RO, "The name of a running program."]],
  "BRIDGE-MIB": [["dot1dBridge", "1.3.6.1.2.1.17", "node", "", "", "Switching: the MAC address table and spanning tree."],
    ["dot1dBaseBridgeAddress", "1.3.6.1.2.1.17.1.1", "scalar", "MacAddress", RO, "The switch's own MAC address."], ["dot1dBaseNumPorts", "1.3.6.1.2.1.17.1.2", "scalar", "Integer32", RO, "Bridge ports."],
    ["dot1dBasePortTable", "1.3.6.1.2.1.17.1.4", "table", "", NA, "Bridge port to ifIndex."], ["dot1dBasePortEntry", "1.3.6.1.2.1.17.1.4.1", "entry", "", NA, ""],
    ["dot1dBasePort", "1.3.6.1.2.1.17.1.4.1.1", "column", "Integer32", RO, "The bridge port number."], ["dot1dBasePortIfIndex", "1.3.6.1.2.1.17.1.4.1.2", "column", "InterfaceIndex", RO, "Its ifIndex."],
    ["dot1dStp", "1.3.6.1.2.1.17.2", "node", "", "", "Spanning tree."], ["dot1dStpDesignatedRoot", "1.3.6.1.2.1.17.2.5", "scalar", "BridgeId", RO, "The root bridge."],
    ["dot1dStpTopChanges", "1.3.6.1.2.1.17.2.4", "scalar", "Counter32", RO, "Topology changes: many means something is flapping."],
    ["dot1dTpFdbTable", "1.3.6.1.2.1.17.4.3", "table", "", NA, "The MAC address table (no VLAN)."], ["dot1dTpFdbEntry", "1.3.6.1.2.1.17.4.3.1", "entry", "", NA, "One MAC, indexed by the MAC itself."],
    ["dot1dTpFdbAddress", "1.3.6.1.2.1.17.4.3.1.1", "column", "MacAddress", RO, "The MAC address."], ["dot1dTpFdbPort", "1.3.6.1.2.1.17.4.3.1.2", "column", "Integer32", RO, "The bridge port it was seen on."],
    ["dot1dTpFdbStatus", "1.3.6.1.2.1.17.4.3.1.3", "column", "INTEGER", RO, "How the entry got there.", ENUM_FDB],
    ["qBridgeMIB", "1.3.6.1.2.1.17.7", "node", "", "", "VLANs."], ["dot1qTpFdbTable", "1.3.6.1.2.1.17.7.1.2.2", "table", "", NA, "The MAC address table with VLANs."],
    ["dot1qTpFdbEntry", "1.3.6.1.2.1.17.7.1.2.2.1", "entry", "", NA, "One MAC, by VLAN (FDB id) and MAC."], ["dot1qTpFdbPort", "1.3.6.1.2.1.17.7.1.2.2.1.2", "column", "Integer32", RO, "The bridge port."],
    ["dot1qTpFdbStatus", "1.3.6.1.2.1.17.7.1.2.2.1.3", "column", "INTEGER", RO, "How the entry got there.", ENUM_FDB],
    ["dot1qVlanStaticTable", "1.3.6.1.2.1.17.7.1.4.3", "table", "", NA, "The VLANs set up on the switch."], ["dot1qVlanStaticEntry", "1.3.6.1.2.1.17.7.1.4.3.1", "entry", "", NA, ""],
    ["dot1qVlanStaticName", "1.3.6.1.2.1.17.7.1.4.3.1.1", "column", "SnmpAdminString", RW, "The VLAN's name."],
    ["dot1qPvid", "1.3.6.1.2.1.17.7.1.4.5.1.1", "column", "VlanIndex", RW, "A port's untagged (native) VLAN."]],
  "ENTITY-MIB": [["entityMIB", "1.3.6.1.2.1.47", "node", "", "", "The hardware: chassis, modules, power supplies, fans, with serial numbers."],
    ["entPhysicalTable", "1.3.6.1.2.1.47.1.1.1", "table", "", NA, "One row per piece of hardware."], ["entPhysicalEntry", "1.3.6.1.2.1.47.1.1.1.1", "entry", "", NA, ""],
    ["entPhysicalDescr", "1.3.6.1.2.1.47.1.1.1.1.2", "column", "SnmpAdminString", RO, "What it is."], ["entPhysicalContainedIn", "1.3.6.1.2.1.47.1.1.1.1.4", "column", "Integer32", RO, "What it sits in."],
    ["entPhysicalClass", "1.3.6.1.2.1.47.1.1.1.1.5", "column", "PhysicalClass", RO, "The kind of hardware.", ENUM_ENTCLASS], ["entPhysicalName", "1.3.6.1.2.1.47.1.1.1.1.7", "column", "SnmpAdminString", RO, "Its name."],
    ["entPhysicalHardwareRev", "1.3.6.1.2.1.47.1.1.1.1.8", "column", "SnmpAdminString", RO, "Hardware version."], ["entPhysicalFirmwareRev", "1.3.6.1.2.1.47.1.1.1.1.9", "column", "SnmpAdminString", RO, "Firmware version."],
    ["entPhysicalSoftwareRev", "1.3.6.1.2.1.47.1.1.1.1.10", "column", "SnmpAdminString", RO, "Software version."], ["entPhysicalSerialNum", "1.3.6.1.2.1.47.1.1.1.1.11", "column", "SnmpAdminString", RW, "Serial number."],
    ["entPhysicalMfgName", "1.3.6.1.2.1.47.1.1.1.1.12", "column", "SnmpAdminString", RO, "The maker."], ["entPhysicalModelName", "1.3.6.1.2.1.47.1.1.1.1.13", "column", "SnmpAdminString", RO, "The model (part number)."]],
  "LLDP-MIB": [["lldpMIB", "1.0.8802.1.1.2", "node", "", "", "LLDP: what is plugged into each port."], ["lldpObjects", "1.0.8802.1.1.2.1", "node"],
    ["lldpLocSysName", "1.0.8802.1.1.2.1.3.3", "scalar", "SnmpAdminString", RO, "The name this device gives in LLDP."],
    ["lldpRemTable", "1.0.8802.1.1.2.1.4.1", "table", "", NA, "The neighbours: one row per device heard on a port."], ["lldpRemEntry", "1.0.8802.1.1.2.1.4.1.1", "entry", "", NA, "By time mark, local port and index."],
    ["lldpRemChassisId", "1.0.8802.1.1.2.1.4.1.1.5", "column", "LldpChassisId", RO, "The neighbour's ID, usually its MAC."], ["lldpRemPortId", "1.0.8802.1.1.2.1.4.1.1.7", "column", "LldpPortId", RO, "The neighbour's port."],
    ["lldpRemPortDesc", "1.0.8802.1.1.2.1.4.1.1.8", "column", "SnmpAdminString", RO, "The neighbour's port description."], ["lldpRemSysName", "1.0.8802.1.1.2.1.4.1.1.9", "column", "SnmpAdminString", RO, "The neighbour's name."],
    ["lldpRemSysDesc", "1.0.8802.1.1.2.1.4.1.1.10", "column", "SnmpAdminString", RO, "The neighbour's description."]],
  "UCD-SNMP-MIB": [["ucdavis", "1.3.6.1.4.1.2021", "node", "", "", "Net-SNMP agents (Linux servers, many firewalls and appliances)."],
    ["memory", "1.3.6.1.4.1.2021.4", "node"], ["memTotalReal", "1.3.6.1.4.1.2021.4.5", "scalar", "Integer32", RO, "Memory, in KB."], ["memAvailReal", "1.3.6.1.4.1.2021.4.6", "scalar", "Integer32", RO, "Free memory, in KB."],
    ["memBuffer", "1.3.6.1.4.1.2021.4.14", "scalar", "Integer32", RO, "Buffers, in KB."], ["memCached", "1.3.6.1.4.1.2021.4.15", "scalar", "Integer32", RO, "Cache, in KB."],
    ["laTable", "1.3.6.1.4.1.2021.10", "table", "", NA, "Load averages."], ["laLoad", "1.3.6.1.4.1.2021.10.1.3", "column", "DisplayString", RO, "The 1, 5 and 15 minute load average."],
    ["systemStats", "1.3.6.1.4.1.2021.11", "node"], ["ssCpuUser", "1.3.6.1.4.1.2021.11.9", "scalar", "Integer32", RO, "CPU used by programs, percent."],
    ["ssCpuSystem", "1.3.6.1.4.1.2021.11.10", "scalar", "Integer32", RO, "CPU used by the system, percent."], ["ssCpuIdle", "1.3.6.1.4.1.2021.11.11", "scalar", "Integer32", RO, "CPU idle, percent."],
    ["ssCpuRawIdle", "1.3.6.1.4.1.2021.11.53", "scalar", "Counter32", RO, "CPU idle ticks."]],
  "CISCO": [["cisco", "1.3.6.1.4.1.9", "node", "", "", "Cisco."], ["ciscoMgmt", "1.3.6.1.4.1.9.9", "node"],
    ["cpmCPUTotalTable", "1.3.6.1.4.1.9.9.109.1.1.1", "table", "", NA, "CPU load of each CPU (CISCO-PROCESS-MIB)."], ["cpmCPUTotalEntry", "1.3.6.1.4.1.9.9.109.1.1.1.1", "entry", "", NA, ""],
    ["cpmCPUTotal5secRev", "1.3.6.1.4.1.9.9.109.1.1.1.1.6", "column", "Gauge32 (0..100)", RO, "CPU load over 5 seconds, percent."],
    ["cpmCPUTotal1minRev", "1.3.6.1.4.1.9.9.109.1.1.1.1.7", "column", "Gauge32 (0..100)", RO, "CPU load over 1 minute, percent."],
    ["cpmCPUTotal5minRev", "1.3.6.1.4.1.9.9.109.1.1.1.1.8", "column", "Gauge32 (0..100)", RO, "CPU load over 5 minutes, percent."],
    ["ciscoMemoryPoolTable", "1.3.6.1.4.1.9.9.48.1.1", "table", "", NA, "Memory pools (CISCO-MEMORY-POOL-MIB)."], ["ciscoMemoryPoolName", "1.3.6.1.4.1.9.9.48.1.1.1.2", "column", "DisplayString", RO, "The pool (Processor, I/O)."],
    ["ciscoMemoryPoolUsed", "1.3.6.1.4.1.9.9.48.1.1.1.5", "column", "Gauge32", RO, "Bytes used."], ["ciscoMemoryPoolFree", "1.3.6.1.4.1.9.9.48.1.1.1.6", "column", "Gauge32", RO, "Bytes free."],
    ["ciscoConfigManEvent", "1.3.6.1.4.1.9.9.43.2.0.1", "notification", "", "", "The configuration changed (CISCO-CONFIG-MAN-MIB)."],
    ["ciscoEnvMonTemperatureStatusValue", "1.3.6.1.4.1.9.9.13.1.3.1.3", "column", "Gauge32", RO, "Temperature, °C."]],
  "VENDORS": [["juniperMIB", "1.3.6.1.4.1.2636", "node", "", "", "Juniper."], ["jnxOperatingDescr", "1.3.6.1.4.1.2636.3.1.13.1.5", "column", "DisplayString", RO, "The component (Routing Engine, FPC)."],
    ["jnxOperatingCPU", "1.3.6.1.4.1.2636.3.1.13.1.8", "column", "Gauge32", RO, "CPU load of the component, percent."], ["jnxOperatingBuffer", "1.3.6.1.4.1.2636.3.1.13.1.11", "column", "Gauge32", RO, "Memory used by the component, percent."],
    ["huawei", "1.3.6.1.4.1.2011", "node", "", "", "Huawei."], ["hwEntityCpuUsage", "1.3.6.1.4.1.2011.5.25.31.1.1.1.1.5", "column", "Integer32", RO, "CPU load of each board, percent."],
    ["hwEntityMemUsage", "1.3.6.1.4.1.2011.5.25.31.1.1.1.1.7", "column", "Integer32", RO, "Memory used by each board, percent."],
    ["fortinet", "1.3.6.1.4.1.12356", "node", "", "", "Fortinet."], ["fgSysCpuUsage", "1.3.6.1.4.1.12356.101.4.1.3", "scalar", "Gauge32", RO, "FortiGate CPU load, percent."],
    ["fgSysMemUsage", "1.3.6.1.4.1.12356.101.4.1.4", "scalar", "Gauge32", RO, "FortiGate memory used, percent."], ["fgSysSesCount", "1.3.6.1.4.1.12356.101.4.1.8", "scalar", "Gauge32", RO, "Sessions open now."],
    ["hp", "1.3.6.1.4.1.11", "node", "", "", "HP / HPE (ProCurve, Aruba switches)."], ["hpSwitchCpuStat", "1.3.6.1.4.1.11.2.14.11.5.1.9.6.1", "scalar", "Integer32", RO, "Switch CPU load, percent."],
    ["mikrotik", "1.3.6.1.4.1.14988", "node", "", "", "MikroTik."], ["mtxrSystem", "1.3.6.1.4.1.14988.1.1.3", "node"],
    ["ubnt", "1.3.6.1.4.1.41112", "node", "", "", "Ubiquiti."], ["arubaMIB", "1.3.6.1.4.1.14823", "node", "", "", "Aruba."], ["ruckus", "1.3.6.1.4.1.25053", "node", "", "", "Ruckus."],
    ["netSnmp", "1.3.6.1.4.1.8072", "node", "", "", "Net-SNMP."], ["paloAltoNetworks", "1.3.6.1.4.1.25461", "node", "", "", "Palo Alto Networks."],
    ["sonicwall", "1.3.6.1.4.1.8741", "node", "", "", "SonicWall."], ["tplink", "1.3.6.1.4.1.11863", "node", "", "", "TP-Link."], ["dlink", "1.3.6.1.4.1.171", "node", "", "", "D-Link."],
    ["extremeNetworks", "1.3.6.1.4.1.1916", "node", "", "", "Extreme Networks."], ["dell", "1.3.6.1.4.1.674", "node", "", "", "Dell."], ["microsoft", "1.3.6.1.4.1.311", "node", "", "", "Microsoft."]],
};
// The maker of a sysObjectID, by enterprise number.
export const ENTERPRISES: Record<string, string> = { 9: "Cisco", 11: "HP / HPE", 43: "3Com", 171: "D-Link", 311: "Microsoft", 674: "Dell", 1916: "Extreme", 2011: "Huawei", 2021: "Net-SNMP (UCD)", 2636: "Juniper",
  4526: "Netgear", 6486: "Alcatel-Lucent", 8072: "Net-SNMP", 8741: "SonicWall", 11863: "TP-Link", 12356: "Fortinet", 14823: "Aruba", 14988: "MikroTik", 25053: "Ruckus", 25461: "Palo Alto Networks",
  25506: "H3C", 30065: "Arista", 41112: "Ubiquiti", 47196: "Cambium", 3375: "F5", 6876: "VMware", 10002: "Frogfoot / Ubiquiti", 9303: "Blue Coat", 5951: "Netscaler", 2620: "Check Point", 6527: "Nokia (Alcatel-Lucent)", 1991: "Brocade / Foundry" };

// ======================================================================================================================
// The tree: every node by OID, with its children, and names to OIDs.
// ======================================================================================================================
const nodes = new Map<string, MibNode>(), byName = new Map<string, MibNode[]>(), kidsOf = new Map<string, string[]>();
const LOADED_KEY = "netconfig.mibs";
export type LoadedMib = { module: string; file: string; nodes: MibNode[]; at: number };
let loaded: LoadedMib[] = [], version = 0;
export const mibVersion = () => version;
const parentOid = (oid: string) => oid.includes(".") ? oid.slice(0, oid.lastIndexOf(".")) : "";
const cmp = (a: string, b: string) => { const x = a.split(".").map(Number), y = b.split(".").map(Number); for (let i = 0; i < Math.min(x.length, y.length); i++) if (x[i] !== y[i]) return x[i] - y[i]; return x.length - y.length; };
export const cmpOid = cmp;
function put(n: MibNode) {
  const old = nodes.get(n.oid);
  if (old && old.module !== "(loaded)" && n.module === "(implied)") return;
  nodes.set(n.oid, old ? { ...old, ...Object.fromEntries(Object.entries(n).filter(([, v]) => v !== undefined && v !== "")) } as MibNode : n);
  const list = byName.get(n.name) || []; if (!list.some((x) => x.oid === n.oid)) list.push(nodes.get(n.oid)!); else list.splice(list.findIndex((x) => x.oid === n.oid), 1, nodes.get(n.oid)!); byName.set(n.name, list);
  // every OID's parents exist, so the tree has no gaps
  let o = n.oid;
  for (;;) { const p = parentOid(o); if (!p) break; const k = kidsOf.get(p) || []; if (!k.includes(o)) { k.push(o); k.sort(cmp); kidsOf.set(p, k); }
    if (!nodes.has(p)) nodes.set(p, { oid: p, name: p.split(".").pop()!, module: "(implied)", kind: "node" }); o = p; }
  if (!kidsOf.has("") ) kidsOf.set("", []); const roots = kidsOf.get("")!; const r = n.oid.split(".")[0]; if (!roots.includes(r)) { roots.push(r); roots.sort(cmp); }
}
function rebuild() {
  nodes.clear(); byName.clear(); kidsOf.clear();
  for (const [mod, rows] of Object.entries(BASE)) for (const [name, oid, kind, syntax, access, desc, enums] of rows) put({ oid, name, module: mod, kind, syntax, access, desc, enums });
  for (const m of loaded) for (const n of m.nodes) put({ ...n });
  version++;
}
(function init() { try { loaded = JSON.parse(localStorage.getItem(LOADED_KEY) || "[]"); } catch (e) { loaded = []; } rebuild(); })();

export const node = (oid: string) => nodes.get(oid.replace(/^\./, "")) || null;
export const children = (oid: string) => (kidsOf.get(oid) || []).map((k) => nodes.get(k)!).filter(Boolean);
export const roots = () => children("");
export const loadedMibs = () => loaded.map((m) => ({ module: m.module, file: m.file, count: m.nodes.length, at: m.at }));
export const nodeCount = () => nodes.size;
// The nearest named node over an OID, and what is left (the index): 1.3.6.1.2.1.2.2.1.2.3 is ifDescr and "3".
export function lookup(oid: string): { node: MibNode | null; suffix: string } {
  const o = String(oid || "").replace(/^\./, ""); let cur = o;
  while (cur) { const n = nodes.get(cur); if (n && n.module !== "(implied)") return { node: n, suffix: o === cur ? "" : o.slice(cur.length + 1) }; cur = parentOid(cur); }
  return { node: null, suffix: o };
}
// ifDescr.3, sysName.0, or the OID itself when nothing names it.
export function nameOf(oid: string, withModule = false): string {
  const { node: n, suffix } = lookup(oid); if (!n) return oid;
  return `${withModule ? `${n.module}::` : ""}${n.name}${suffix ? `.${suffix}` : ""}`;
}
// A name, IF-MIB::ifDescr, ifDescr.3 or an OID to an OID.
export function resolve(q: string): string | null {
  let s = String(q || "").trim().replace(/^\./, ""); if (!s) return null;
  if (/^\d+(\.\d+)*$/.test(s)) return s;
  let mod = ""; const mm = s.match(/^([A-Za-z][\w-]*)::(.+)$/); if (mm) { mod = mm[1]; s = mm[2]; }
  const m = s.match(/^([A-Za-z][\w-]*)((?:\.\d+)*)$/); if (!m) return null;
  const list = byName.get(m[1]) || []; const n = (mod && list.find((x) => x.module === mod)) || list[0]; if (!n) return null;
  return n.oid + m[2];
}
export function search(q: string, max = 60): MibNode[] {
  const w = String(q || "").trim().toLowerCase(); if (!w) return [];
  const out: MibNode[] = [];
  for (const n of nodes.values()) { if (n.module === "(implied)") continue; const hay = `${n.name} ${n.oid} ${n.module} ${n.desc || ""}`.toLowerCase();
    if (w.split(/\s+/).every((p) => hay.includes(p))) out.push(n); }
  const rank = (n: MibNode) => (n.name.toLowerCase() === w ? 0 : n.name.toLowerCase().startsWith(w) ? 1 : n.oid === w ? 0 : 2);
  return out.sort((a, b) => rank(a) - rank(b) || cmp(a.oid, b.oid)).slice(0, max);
}
// The path from the top to a node, for the breadcrumb and to open the tree there.
export const pathTo = (oid: string) => { const p: string[] = []; let o = oid; while (o) { p.unshift(o); o = parentOid(o); } return p; };

// ======================================================================================================================
// Values in words
// ======================================================================================================================
export const fmtTicks = (t: number) => { const s = Math.floor(t / 100), d = Math.floor(s / 86400), h = Math.floor(s / 3600) % 24, m = Math.floor(s / 60) % 60, x = s % 60;
  return `${d ? `${d}d ` : ""}${h}h ${String(m).padStart(2, "0")}m ${String(x).padStart(2, "0")}s`; };
export type Vb = { oid: string; type: string; value: any; hex?: string; text?: boolean };
// The value as people read it: up(1), 12d 4h 03m, a name for an OID, the maker of a sysObjectID.
export function fmtValue(v: Vb): string {
  if (v.value == null) return v.type === "NoSuchObject" ? "(no such object)" : v.type === "NoSuchInstance" ? "(no such instance)" : v.type === "EndOfMibView" ? "(end of the MIB)" : "";
  const n = lookup(v.oid).node;
  if (n && n.enums && (v.type === "Integer" || /^(Gauge|Counter)/.test(v.type)) && n.enums[String(v.value)]) return `${n.enums[String(v.value)]}(${v.value})`;
  if (v.type === "TimeTicks") return `${fmtTicks(+v.value)} (${v.value})`;
  if (v.type === "OID") { const nm = nameOf(String(v.value)); const ent = String(v.value).match(/^1\.3\.6\.1\.4\.1\.(\d+)/); return nm !== v.value ? `${nm} (${v.value})` : ent && ENTERPRISES[ent[1]] ? `${v.value} (${ENTERPRISES[ent[1]]})` : String(v.value); }
  if (v.type === "OctetString" && !v.text && v.hex) return v.hex.length === 17 ? v.hex : v.hex.replace(/:/g, " ");
  return String(v.value);
}
// The SET type that fits a node's syntax.
export function setTypeOf(n: MibNode | null): string {
  const s = String((n && n.syntax) || "").toLowerCase();
  if (/ipaddress/.test(s)) return "IpAddress"; if (/object identifier|autonomoustype|variablepointer/.test(s)) return "OID"; if (/timeticks|timestamp/.test(s)) return "TimeTicks";
  if (/gauge|unsigned/.test(s)) return "Gauge32"; if (/counter64/.test(s)) return "Counter64"; if (/counter/.test(s)) return "Counter32";
  if (/integer|truthvalue|rowstatus|enabled|status/.test(s) || (n && n.enums)) return "Integer";
  if (/physaddress|macaddress|bits/.test(s)) return "Hex"; return "OctetString";
}

// ======================================================================================================================
// Reading MIB files (SMIv1 and SMIv2): OBJECT IDENTIFIER, OBJECT-TYPE, MODULE-IDENTITY, OBJECT-IDENTITY,
// NOTIFICATION-TYPE, TRAP-TYPE and the group and compliance macros. Enough to name objects and show their syntax,
// access and description, which is what a MIB browser needs.
// ======================================================================================================================
type Def = { name: string; parent: string; sub: number[]; module: string; kind: MibNode["kind"]; syntax?: string; access?: string; status?: string; desc?: string; enums?: Record<string, string>; index?: string[]; units?: string; objects?: string[] };
const MACROS = new Set(["OBJECT-TYPE", "MODULE-IDENTITY", "OBJECT-IDENTITY", "NOTIFICATION-TYPE", "TRAP-TYPE", "OBJECT-GROUP", "NOTIFICATION-GROUP", "MODULE-COMPLIANCE", "AGENT-CAPABILITIES"]);
const CLAUSES = new Set(["SYNTAX", "MAX-ACCESS", "ACCESS", "MIN-ACCESS", "STATUS", "DESCRIPTION", "REFERENCE", "INDEX", "AUGMENTS", "DEFVAL", "UNITS", "OBJECTS", "ENTERPRISE", "VARIABLES",
  "LAST-UPDATED", "ORGANIZATION", "CONTACT-INFO", "REVISION", "NOTIFICATIONS", "MODULE", "MANDATORY-GROUPS", "GROUP", "OBJECT", "WRITE-SYNTAX", "PRODUCT-RELEASE", "SUPPORTS", "INCLUDES", "VARIATION", "DISPLAY-HINT", "CREATION-REQUIRES"]);
function tokenize(src: string): string[] {
  const t: string[] = []; let i = 0; const n = src.length;
  while (i < n) {
    const c = src[i];
    if (/\s/.test(c)) { i++; continue; }
    if (c === "-" && src[i + 1] === "-") { // a comment ends at the line's end or at the next --
      i += 2; while (i < n && src[i] !== "\n" && !(src[i] === "-" && src[i + 1] === "-")) i++; if (src[i] === "-") i += 2; continue; }
    if (c === '"') { let j = i + 1; while (j < n && src[j] !== '"') j++; t.push(src.slice(i, j + 1)); i = j + 1; continue; }
    if (src.startsWith("::=", i)) { t.push("::="); i += 3; continue; }
    if (src.startsWith("..", i)) { t.push(".."); i += 2; continue; }
    if ("{}(),;|".includes(c)) { t.push(c); i++; continue; }
    if (c === "'") { let j = i + 1; while (j < n && src[j] !== "'") j++; j++; while (j < n && /[A-Za-z]/.test(src[j])) j++; t.push(src.slice(i, j)); i = j; continue; }
    let j = i; while (j < n && !/[\s{}(),;|"]/.test(src[j]) && !src.startsWith("::=", j) && !(src[j] === "-" && src[j + 1] === "-") && !src.startsWith("..", j)) j++;
    if (j === i) j++; t.push(src.slice(i, j)); i = j;
  }
  return t;
}
const unq = (s: string) => s.replace(/^"|"$/g, "").replace(/\s*\n\s*/g, " ").trim();
// { iso org(3) dod(6) 1 } or { ifEntry 2 } to a parent name and numbers.
function oidValue(t: string[], i: number): { parent: string; sub: number[]; end: number } | null {
  if (t[i] !== "{") return null; let j = i + 1; const parts: string[] = [];
  while (j < t.length && t[j] !== "}") { parts.push(t[j]); j++; }
  let parent = "", sub: number[] = [];
  for (let k = 0; k < parts.length; k++) {
    const p = parts[k];
    if (/^\d+$/.test(p)) sub.push(+p);
    else if (parts[k + 1] === "(" && /^\d+$/.test(parts[k + 2] || "")) { if (k === 0) { parent = ""; sub.push(+parts[k + 2]); } else sub.push(+parts[k + 2]); k += 3; }
    else if (k === 0) parent = p;
  }
  // { iso(1) org(3) … } starts at the top: parent "" and the numbers are the whole OID
  return { parent, sub, end: j };
}
export function parseMib(src: string): { module: string; defs: Def[]; imports: string[] } {
  const t = tokenize(src); const defs: Def[] = [];
  const mi = t.indexOf("DEFINITIONS"), module = mi > 0 ? t[mi - 1] : "";
  const imports: string[] = []; const ii = t.indexOf("IMPORTS"); if (ii >= 0) { for (let k = ii + 1; k < t.length && t[k] !== ";"; k++) if (t[k] === "FROM") imports.push(t[k + 1]); }
  for (let i = 0; i < t.length - 2; i++) {
    const name = t[i]; if (!/^[a-z][\w-]*$/.test(name)) continue;
    const isOid = t[i + 1] === "OBJECT" && t[i + 2] === "IDENTIFIER" && t[i + 3] === "::=", macro = MACROS.has(t[i + 1]) ? t[i + 1] : "";
    if (!isOid && !macro) continue;
    if (isOid) { const v = oidValue(t, i + 4); if (v) { defs.push({ name, parent: v.parent, sub: v.sub, module, kind: "node" }); i = v.end; } continue; }
    // the clauses up to ::=
    let j = i + 2; const cl: Record<string, string[]> = {}; let cur = "";
    while (j < t.length && t[j] !== "::=") { if (CLAUSES.has(t[j]) && !(cur === "SYNTAX" && t[j] === "OBJECT")) { cur = t[j]; cl[cur] = cl[cur] || []; } else if (cur) cl[cur].push(t[j]); j++; if (j - i > 4000) break; }
    if (t[j] !== "::=") continue;
    const d: Def = { name, parent: "", sub: [], module, kind: macro === "OBJECT-TYPE" ? "scalar" : macro === "NOTIFICATION-TYPE" || macro === "TRAP-TYPE" ? "notification" : /GROUP|COMPLIANCE|CAPABILITIES/.test(macro) ? "group" : "node" };
    if (macro === "TRAP-TYPE") { const ent = (cl.ENTERPRISE || [])[0], num = t[j + 1]; if (!ent || !/^\d+$/.test(num)) continue; d.parent = ent; d.sub = [0, +num]; i = j + 1; }
    else { const v = oidValue(t, j + 1); if (!v) continue; d.parent = v.parent; d.sub = v.sub; i = v.end; }
    if (cl.SYNTAX) {
      const s = cl.SYNTAX; d.syntax = s.join(" ").replace(/\s*([(){},|])\s*/g, "$1").replace(/,/g, ", ").replace(/\{/g, " {").replace(/\(/g, " (").replace(/\s+/g, " ").replace(/(\w) \((-?\d+)\)/g, "$1($2)").trim();
      if (s[0] === "SEQUENCE" && s[1] === "OF") d.kind = "table";
      const b = s.indexOf("{"); if (s[0] === "INTEGER" && b === 1 || (b > 0 && /^(INTEGER|BITS)$/.test(s[0]))) { const e: Record<string, string> = {};
        for (let k = b + 1; k < s.length - 3; k++) if (/^[a-z][\w-]*$/i.test(s[k]) && s[k + 1] === "(" && /^-?\d+$/.test(s[k + 2])) e[s[k + 2]] = s[k]; if (Object.keys(e).length) d.enums = e; }
      if (/^[A-Z]\w*Entry$/.test(s[0]) && s.length === 1) d.kind = "entry";
    }
    if (cl["MAX-ACCESS"] || cl.ACCESS) d.access = (cl["MAX-ACCESS"] || cl.ACCESS)[0];
    if (cl.STATUS) d.status = cl.STATUS[0];
    if (cl.DESCRIPTION && cl.DESCRIPTION[0]) d.desc = unq(cl.DESCRIPTION[0]).slice(0, 4000);
    if (cl.UNITS && cl.UNITS[0]) d.units = unq(cl.UNITS[0]);
    if (cl.INDEX) { d.index = cl.INDEX.filter((x) => /^[a-zA-Z][\w-]*$/.test(x) && x !== "IMPLIED"); }
    if (cl.AUGMENTS) d.index = cl.AUGMENTS.filter((x) => /^[a-zA-Z][\w-]*$/.test(x));
    const objs = cl.OBJECTS || cl.VARIABLES || cl.NOTIFICATIONS; if (objs) d.objects = objs.filter((x) => /^[a-zA-Z][\w-]*$/.test(x));
    defs.push(d);
  }
  // A row's columns: an entry is a SEQUENCE type whose rows are its children
  for (const d of defs) if (d.kind === "scalar" && d.syntax && /^[A-Z]\w*$/.test(d.syntax) && defs.some((x) => x.kind === "table" && x.syntax === `SEQUENCE OF ${d.syntax}`)) d.kind = "entry";
  for (const d of defs) { const p = defs.find((x) => x.name === d.parent); if (d.kind === "scalar" && p && p.kind === "entry") d.kind = "column"; }
  return { module, defs, imports };
}
// Loads MIB files: each definition is named by its parent, which may be in another file, the built-in tree, or a file
// loaded before. Returns what was loaded and what still waits for another MIB.
export function loadMibs(files: { name: string; text: string }[]): { modules: { module: string; file: string; count: number }[]; missing: string[]; errors: string[] } {
  const parsed = files.map((f) => { try { return { f, p: parseMib(f.text) }; } catch (e) { return { f, p: null, err: (e as Error).message }; } });
  const errors = parsed.filter((x) => !x.p || !x.p.module).map((x) => `${x.f.name}: not a MIB module`);
  const known = new Map<string, string>(); for (const n of nodes.values()) if (n.module !== "(implied)" && !known.has(n.name)) known.set(n.name, n.oid);
  let pending = parsed.filter((x) => x.p && x.p.module).flatMap((x) => x.p!.defs.map((d) => ({ d, file: x.f.name })));
  const done: { d: Def; oid: string; file: string }[] = [];
  for (let pass = 0; pass < 50 && pending.length; pass++) {
    const next: typeof pending = [];
    for (const it of pending) { const base = it.d.parent === "" ? "" : known.get(it.d.parent); if (base === undefined) { next.push(it); continue; }
      const oid = [base, ...it.d.sub].filter((x) => x !== "").join("."); if (!oid) continue; known.set(it.d.name, oid); done.push({ d: it.d, oid, file: it.file }); }
    if (next.length === pending.length) { pending = next; break; } pending = next;
  }
  const byMod = new Map<string, LoadedMib>();
  for (const { d, oid, file } of done) { const m = byMod.get(d.module) || { module: d.module, file, nodes: [], at: Date.now() };
    m.nodes.push({ oid, name: d.name, module: d.module, kind: d.kind, syntax: d.syntax, access: d.access, status: d.status, desc: d.desc, enums: d.enums, index: d.index, units: d.units, objects: d.objects }); byMod.set(d.module, m); }
  for (const m of byMod.values()) { loaded = loaded.filter((x) => x.module !== m.module); loaded.push(m); }
  save(); rebuild();
  const missing = [...new Set(pending.map((x) => x.d.parent))].slice(0, 20);
  return { modules: [...byMod.values()].map((m) => ({ module: m.module, file: m.file, count: m.nodes.length })), missing, errors };
}
function save() {
  try { localStorage.setItem(LOADED_KEY, JSON.stringify(loaded)); }
  catch (e) { // too big for the page's storage: keep them without their descriptions
    try { localStorage.setItem(LOADED_KEY, JSON.stringify(loaded.map((m) => ({ ...m, nodes: m.nodes.map(({ desc, ...n }) => n) })))); } catch (e2) { /* kept until NetConfig closes */ } }
}
export function unloadMib(module: string) { loaded = loaded.filter((m) => m.module !== module); save(); rebuild(); }
export const _mibTest = { tokenize, parseMib, oidValue, BASE };
