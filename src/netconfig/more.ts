// @ts-nocheck
// More config builder tasks (owner, 17 Nov 2026): voice VLAN, link aggregation, spanning tree root, time (NTP), logging
// and SNMP, DHCP snooping, port security, a static route and a config backup — for every command family NetConfig
// writes, and the steps in the app for the app-managed ones. Each follows the vendor's documented command line;
// where a family can't do a task (or it's done elsewhere), the output says so instead of guessing.
export const MORE_TASKS = { voice: "Voice VLAN for IP phones", lag: "Link aggregation (LACP) uplink", stp: "Spanning tree: make this the root", ntp: "Time (NTP) and time zone", log: "Logging (syslog) and SNMP",
  snoop: "DHCP snooping (stop rogue DHCP)", portsec: "Port security (MAC limit)", route: "Static route", backup: "Back up the config (TFTP)" };
export const MORE_NEED = { voice: ["port", "vlan", "voiceVlan"], lag: ["port", "port2", "allowed"], stp: ["priority"], ntp: ["ntp"], log: ["syslog", "community"], snoop: ["port"], portsec: ["port", "maxMac"], route: ["network", "nexthop"], backup: ["tftp", "hostname"] };
export const MORE_LABELS = { voiceVlan: ["Voice VLAN", "e.g. 40"], port2: ["Second uplink port", ""], priority: ["Bridge priority", "4096 (lower wins)"], ntp: ["NTP server", "pool.ntp.org or 10.99.0.5"], syslog: ["Syslog server", "10.99.0.5"],
  community: ["SNMP community (read-only)", "a long secret word"], maxMac: ["Most devices per port", "2"], nexthop: ["Next hop (gateway)", "10.99.0.1"] };

export function more(vendor, task, o, h) {
  const { v, vid, vn, nm, allowed, port, subnet, intIp, ipInt } = h;
  const vv = Number(o.voiceVlan) || 40, p2 = o.port2 || "", pri = Number(o.priority) || 4096, ntp = o.ntp || "pool.ntp.org", sys = o.syslog || "10.99.0.5", com = o.community || "<community>", mx = Number(o.maxMac) || 2;
  const net = subnet(o.network || "10.50.0.0/24"), nh = o.nexthop || "10.99.0.1", tftp = o.tftp || "10.99.0.5", host = o.hostname || "SW1", al = allowed.join(","), alS = allowed.join(" ");
  const mult = Math.max(0, Math.min(15, Math.round(pri / 4096)));
  const L = [];
  if (vendor === "ios") {
    if (task === "voice") L.push(`vlan ${vv}`, ` name VOICE`, `interface ${port || "GigabitEthernet1/0/1"}`, ` switchport mode access`, ` switchport access vlan ${vid}`, ` switchport voice vlan ${vv}`, ` spanning-tree portfast`);
    if (task === "lag") L.push(`interface range ${port || "GigabitEthernet1/0/47"} , ${p2 || "GigabitEthernet1/0/48"}`, ` channel-group 1 mode active`, `interface Port-channel1`, ` description Uplink LACP`, ` switchport mode trunk`, ` switchport trunk allowed vlan ${al}`);
    if (task === "stp") L.push(`spanning-tree mode rapid-pvst`, `spanning-tree vlan 1-4094 priority ${mult * 4096}`);
    if (task === "ntp") L.push(`clock timezone ICT 7 0`, `ntp server ${ntp}`);
    if (task === "log") L.push(`logging host ${sys}`, `logging trap informational`, `service timestamps log datetime msec localtime`, `snmp-server community ${com} RO`, `snmp-server location ${host}`);
    if (task === "snoop") L.push(`ip dhcp snooping`, `ip dhcp snooping vlan ${al}`, `no ip dhcp snooping information option`, `interface ${port || "GigabitEthernet1/0/48"}`, ` ip dhcp snooping trust`, `! The uplink to the real DHCP server (firewall) is trusted; any other port that answers DHCP is blocked.`);
    if (task === "portsec") L.push(`interface ${port || "GigabitEthernet1/0/1"}`, ` switchport mode access`, ` switchport port-security`, ` switchport port-security maximum ${mx}`, ` switchport port-security mac-address sticky`, ` switchport port-security violation restrict`);
    if (task === "route") L.push(`ip route ${net.network} ${net.mask} ${nh}`);
    if (task === "backup") L.push(`copy running-config tftp://${tftp}/${host}-confg`);
  } else if (vendor === "cbs") {
    if (task === "voice") L.push(`! Catalyst 1300 / CBS350: easiest on the web page — VLAN Management › Voice VLAN: Voice VLAN ID ${vv}, then Auto Voice VLAN or Telephony OUI on port ${port || "GE1"}.`);
    if (task === "lag") L.push(`interface range ${port || "GigabitEthernet1/0/27"}-${(p2 || "28").replace(/.*\//, "")}`, ` channel-group 1 mode auto`, `exit`, `interface Port-Channel1`, ` switchport mode trunk`, ` switchport trunk allowed vlan add ${al}`, `exit`, `! "mode auto" is LACP on these switches.`);
    if (task === "stp") L.push(`spanning-tree mode rstp`, `spanning-tree priority ${mult * 4096}`);
    if (task === "ntp") L.push(`clock timezone ICT +7`, `clock source sntp`, `sntp unicast client enable`, `sntp server ${ntp} poll`);
    if (task === "log") L.push(`logging host ${sys}`, `snmp-server server`, `snmp-server community ${com} ro`, `snmp-server location ${host}`);
    if (task === "snoop") L.push(`ip dhcp snooping`, `ip dhcp snooping vlan ${allowed[0] || vid}`, `interface ${port || "GigabitEthernet1/0/28"}`, ` ip dhcp snooping trust`, `exit`);
    if (task === "portsec") L.push(`! Web page: Security › Port Security › port ${port || "GE1"}: Interface Status Lock, Learning Mode Limited Dynamic Lock, Max No. of Addresses ${mx}, Action Discard.`);
    if (task === "route") L.push(`ip route ${net.network} ${net.mask} ${nh}`);
    if (task === "backup") L.push(`copy running-config tftp://${tftp}/${host}.cfg`);
  } else if (vendor === "aruba") {
    if (task === "voice") L.push(`vlan ${vv}`, `    name VOICE`, `    voice`, `interface ${port || "1/1/1"}`, `    no routing`, `    vlan trunk native ${vid}`, `    vlan trunk allowed ${vid},${vv}`, `! Phones learn the voice VLAN ${vv} by LLDP-MED; the PC behind the phone stays in VLAN ${vid}.`);
    if (task === "lag") L.push(`interface lag 1`, `    no shutdown`, `    no routing`, `    vlan trunk native 1`, `    vlan trunk allowed ${al}`, `    lacp mode active`, `interface ${port || "1/1/51"}`, `    no shutdown`, `    lag 1`, `interface ${p2 || "1/1/52"}`, `    no shutdown`, `    lag 1`);
    if (task === "stp") L.push(`spanning-tree mode mstp`, `spanning-tree priority ${mult}`, `spanning-tree`, `! AOS-CX priority is a step: ${mult} × 4096 = ${mult * 4096}.`);
    if (task === "ntp") L.push(`clock timezone asia/vientiane`, `ntp server ${ntp} iburst`, `ntp enable`);
    if (task === "log") L.push(`logging ${sys} severity info`, `snmp-server vrf default`, `snmp-server community ${com}`, `snmp-server system-location ${host}`);
    if (task === "snoop") L.push(`dhcpv4-snooping`, `vlan ${al}`, `    dhcpv4-snooping`, `interface ${port || "1/1/52"}`, `    dhcpv4-snooping trust`);
    if (task === "portsec") L.push(`port-access port-security enable`, `interface ${port || "1/1/1"}`, `    port-access port-security`, `        enable`, `        client-limit ${mx}`);
    if (task === "route") L.push(`ip route ${net.cidr} ${nh}`);
    if (task === "backup") L.push(`copy running-config tftp://${tftp}/${host}.cfg cli`);
  } else if (vendor === "aoss") {
    const ports = port || "1-24", up = port || "49-50";
    if (task === "voice") L.push(`vlan ${vv}`, `   name "VOICE"`, `   voice`, `   tagged ${ports}`, `   exit`, `vlan ${vid} untagged ${ports}`);
    if (task === "lag") L.push(`trunk ${port || "49"}-${(p2 || "50").replace(/\D/g, "") || "50"} trk1 lacp`, ...allowed.map(a => `vlan ${a} tagged trk1`), `! On AOS-S a "trunk" is a link aggregation: trk1 now carries the VLANs.`);
    if (task === "stp") L.push(`spanning-tree`, `spanning-tree priority ${mult}`, `! AOS-S priority is a step: ${mult} × 4096 = ${mult * 4096}.`);
    if (task === "ntp") L.push(`time timezone 420`, `timesync ntp`, `ntp unicast`, `ntp server ${ntp} iburst`, `ntp enable`);
    if (task === "log") L.push(`logging ${sys}`, `logging severity info`, `snmp-server community "${com}" operator`, `snmp-server location "${host}"`);
    if (task === "snoop") L.push(`dhcp-snooping`, `dhcp-snooping vlan ${alS}`, `dhcp-snooping trust ${port || "49-52"}`);
    if (task === "portsec") L.push(`port-security ${ports} learn-mode continuous address-limit ${mx} action send-alarm`);
    if (task === "route") L.push(`ip route ${net.network} ${net.mask} ${nh}`);
    if (task === "backup") L.push(`copy running-config tftp ${tftp} ${host}.cfg`);
  } else if (vendor === "comware" || vendor === "huawei") {
    const hw = vendor === "huawei", ifn = port || (hw ? "GigabitEthernet0/0/1" : "GigabitEthernet1/0/1"), up = port || (hw ? "XGigabitEthernet0/0/1" : "Ten-GigabitEthernet1/0/25"), up2 = p2 || (hw ? "XGigabitEthernet0/0/2" : "Ten-GigabitEthernet1/0/26");
    L.push("system-view");
    if (task === "voice") L.push(hw ? `vlan batch ${vv}` : `vlan ${vv}`, ...(hw ? [] : [" quit"]), `interface ${ifn}`, ` port link-type hybrid`, ...(hw ? [` port hybrid pvid vlan ${vid}`, ` port hybrid untagged vlan ${vid}`, ` port hybrid tagged vlan ${vv}`] : [` port hybrid vlan ${vid} untagged`, ` port hybrid vlan ${vv} tagged`, ` port hybrid pvid vlan ${vid}`]), ` quit`, `# Phones are told the voice VLAN by LLDP-MED or DHCP option; the PC behind the phone stays in VLAN ${vid}.`);
    if (task === "lag") L.push(...(hw ? [`interface Eth-Trunk1`, ` mode lacp`, ` port link-type trunk`, ` port trunk allow-pass vlan ${alS}`, ` quit`, `interface ${up}`, ` eth-trunk 1`, ` quit`, `interface ${up2}`, ` eth-trunk 1`, ` quit`, `# Older VRP: "mode lacp-static" instead of "mode lacp".`]
      : [`interface Bridge-Aggregation1`, ` link-aggregation mode dynamic`, ` port link-type trunk`, ` port trunk permit vlan ${alS}`, ` quit`, `interface ${up}`, ` port link-aggregation group 1`, ` quit`, `interface ${up2}`, ` port link-aggregation group 1`, ` quit`]));
    if (task === "stp") L.push(`stp mode rstp`, `stp priority ${mult * 4096}`, hw ? `stp enable` : `stp global enable`);
    if (task === "ntp") L.push(`clock timezone ICT add 07:00:00`, ...(hw ? [`ntp-service unicast-server ${ntp}`] : [`ntp-service enable`, `ntp-service unicast-server ${ntp}`, `clock protocol ntp`]));
    if (task === "log") L.push(`info-center loghost ${sys}`, `snmp-agent`, hw ? `snmp-agent sys-info version v2c` : `snmp-agent sys-info version v2c`, hw ? `snmp-agent community read cipher ${com}` : `snmp-agent community read ${com}`, `snmp-agent sys-info location ${host}`);
    if (task === "snoop") L.push(...(hw ? [`dhcp enable`, `dhcp snooping enable`, `vlan ${allowed[0] || vid}`, ` dhcp snooping enable`, ` quit`, `interface ${up}`, ` dhcp snooping trusted`, ` quit`] : [`dhcp snooping enable`, `interface ${up}`, ` dhcp snooping trust`, ` quit`]));
    if (task === "portsec") L.push(...(hw ? [`interface ${ifn}`, ` port-security enable`, ` port-security max-mac-num ${mx}`, ` port-security protect-action restrict`, ` quit`] : [`port-security enable`, `interface ${ifn}`, ` port-security max-mac-count ${mx}`, ` port-security port-mode autolearn`, ` port-security intrusion-mode blockmac`, ` quit`]));
    if (task === "route") L.push(`ip route-static ${net.network} ${hw ? net.mask : net.prefix} ${nh}`);
    if (task === "backup") L.splice(0, 1, `save`, ...(hw ? [`tftp ${tftp} put vrpcfg.zip ${host}.zip`] : [`tftp ${tftp} put startup.cfg ${host}.cfg`]));
  } else if (vendor === "junos") {
    const ifn = port || "ge-0/0/1", u1 = port || "ge-0/0/46", u2 = p2 || "ge-0/0/47", vname = nm(vn);
    if (task === "voice") L.push(`set vlans VOICE vlan-id ${vv}`, `set interfaces ${ifn} unit 0 family ethernet-switching interface-mode access`, `set interfaces ${ifn} unit 0 family ethernet-switching vlan members ${vname}`, `set switch-options voip interface ${ifn}.0 vlan VOICE`, `set switch-options voip interface ${ifn}.0 forwarding-class expedited-forwarding`);
    if (task === "lag") L.push(`set chassis aggregated-devices ethernet device-count 1`, `set interfaces ${u1} ether-options 802.3ad ae0`, `set interfaces ${u2} ether-options 802.3ad ae0`, `set interfaces ae0 aggregated-ether-options lacp active`, `set interfaces ae0 unit 0 family ethernet-switching interface-mode trunk`, `set interfaces ae0 unit 0 family ethernet-switching vlan members [ ${allowed.map(a => nm((v.find(x => x.id === a) || {}).name || `VLAN${a}`)).join(" ")} ]`);
    if (task === "stp") L.push(`set protocols rstp bridge-priority ${mult * 4}k`);
    if (task === "ntp") L.push(`set system time-zone Asia/Vientiane`, `set system ntp server ${ntp}`);
    if (task === "log") L.push(`set system syslog host ${sys} any info`, `set snmp community ${com} authorization read-only`, `set snmp location ${host}`);
    if (task === "snoop") L.push(`set vlans ${vname} forwarding-options dhcp-security`, `set vlans ${vname} forwarding-options dhcp-security group UPLINK overrides trusted`, `set vlans ${vname} forwarding-options dhcp-security group UPLINK interface ${port || "ge-0/0/47"}.0`);
    if (task === "portsec") L.push(`set switch-options interface ${ifn}.0 interface-mac-limit ${mx}`, `set switch-options interface ${ifn}.0 interface-mac-limit packet-action drop`);
    if (task === "route") L.push(`set routing-options static route ${net.cidr} next-hop ${nh}`);
    if (task === "backup") L.push(`file copy /config/juniper.conf.gz ftp://${tftp}/${host}.conf.gz`, `# Junos copies by FTP, SCP or HTTP rather than TFTP.`);
    if (L.length && task !== "backup") L.push(`commit and-quit`);
  } else if (vendor === "mikrotik") {
    const ifn = port || "ether2", u1 = port || "sfp-sfpplus1", u2 = p2 || "sfp-sfpplus2";
    if (task === "voice") L.push(`/interface bridge vlan add bridge=bridge1 vlan-ids=${vv} tagged=bridge1,${ifn}`, `/interface bridge port set [find interface=${ifn}] pvid=${vid}`, `# The PC behind the phone is untagged in VLAN ${vid}; the phone tags its own traffic ${vv} (tell it by LLDP or DHCP option).`);
    if (task === "lag") L.push(`/interface bonding add name=bond1 mode=802.3ad slaves=${u1},${u2} transmit-hash-policy=layer-2-and-3`, `/interface bridge port add bridge=bridge1 interface=bond1 frame-types=admit-only-vlan-tagged`, ...allowed.map(a => `/interface bridge vlan set [find vlan-ids=${a}] tagged=bridge1,bond1`));
    if (task === "stp") L.push(`/interface bridge set bridge1 protocol-mode=rstp priority=0x${(mult * 4096).toString(16)}`);
    if (task === "ntp") L.push(`/system clock set time-zone-name=Asia/Vientiane`, `/system ntp client set enabled=yes servers=${ntp}`);
    if (task === "log") L.push(`/system logging action add name=remote target=remote remote=${sys}`, `/system logging add topics=info action=remote`, `/snmp community set [find default=yes] name=${com}`, `/snmp set enabled=yes location=${host}`);
    if (task === "snoop") L.push(`/interface bridge set bridge1 dhcp-snooping=yes`, `/interface bridge port set [find interface=${port || "sfp-sfpplus1"}] trusted=yes`);
    if (task === "portsec") L.push(`# RouterOS has no simple per-port MAC limit. Lock a port to known devices instead:`, `/interface bridge port set [find interface=${ifn}] learn=no unknown-unicast-flood=no`, `/interface bridge host add bridge=bridge1 interface=${ifn} mac-address=<device MAC>`);
    if (task === "route") L.push(`/ip route add dst-address=${net.cidr} gateway=${nh}`);
    if (task === "backup") L.push(`/export file=${host}`, `/system backup save name=${host}`, `/tool fetch upload=yes mode=ftp address=${tftp} src-path=${host}.rsc dst-path=${host}.rsc user=<user> password=<password>`);
  } else if (vendor === "fortios") {
    if (task === "lag") L.push(`config system interface`, `    edit "lag1"`, `        set vdom "root"`, `        set type aggregate`, `        set member "${port || "port1"}" "${p2 || "port2"}"`, `        set lacp-mode active`, `    next`, `end`);
    if (task === "ntp") L.push(`config system ntp`, `    set ntpsync enable`, `    set type custom`, `    config ntpserver`, `        edit 1`, `            set server "${ntp}"`, `        next`, `    end`, `end`, `config system global`, `    set timezone ?`, `# pick the (GMT+7:00) Bangkok, Hanoi, Jakarta entry from the list`, `end`);
    if (task === "log") L.push(`config log syslogd setting`, `    set status enable`, `    set server "${sys}"`, `end`, `config system snmp sysinfo`, `    set status enable`, `    set location "${host}"`, `end`, `config system snmp community`, `    edit 1`, `        set name "${com}"`, `    next`, `end`);
    if (task === "route") L.push(`config router static`, `    edit 0`, `        set dst ${net.network} ${net.mask}`, `        set gateway ${nh}`, `        set device "${port || "port1"}"`, `    next`, `end`);
    if (task === "backup") L.push(`execute backup config tftp ${host}.conf ${tftp}`);
    if (["voice", "stp", "snoop", "portsec"].includes(task)) L.push(`# On Fortinet this is set for the FortiSwitch ports, from the FortiGate:`, `# WiFi & Switch Controller › FortiSwitch Ports (VLANs, voice VLAN, port security) and FortiSwitch VLANs › DHCP snooping; spanning tree is on the switch settings.`);
  } else if (vendor === "unifi" || vendor === "meraki" || vendor === "instanton" || vendor === "omada") {
    const W = {
      unifi: { voice: `Devices › the switch › Port Manager › port ${port || "1"}: Native VLAN ${vn}, Voice VLAN the network with ID ${vv}.`, lag: `Devices › the switch › Port Manager › select ports ${port || "the two uplinks"} › Aggregate.`, stp: `Devices › the switch › Settings › Services: STP RSTP, Priority ${pri}.`, ntp: `Settings › System: Time zone Asia/Vientiane; UniFi devices take time from the console.`, log: `Settings › CyberSecure / System › Remote logging (SIEM / syslog server ${sys}); Settings › System › SNMP.`, snoop: `Settings › Networks › ${vn}: DHCP Guard on, with the gateway's address as the trusted server.`, portsec: `Devices › the switch › Port Manager › port ${port || "1"}: Port Isolation / MAC Address Filtering (allowed devices).`, route: `Settings › Routing › Static Routes › Create: ${net.cidr} via ${nh}.`, backup: `Settings › Control Plane / System › Backups: Download, or turn on cloud backups.` },
      meraki: { voice: `Switching › Switch ports › port ${port || "1"} › Edit: Type Access, VLAN ${vid}, Voice VLAN ${vv}.`, lag: `Switching › Switch ports › tick ${port || "the two uplinks"} › Aggregate.`, stp: `Switching › Switch settings › STP configuration: Bridge priority ${pri} for this switch.`, ntp: `Network-wide › General: Time zone (GMT+7) Vientiane; Meraki sets the time itself.`, log: `Network-wide › General › Reporting: Syslog server ${sys}; Organization › Settings › SNMP.`, snoop: `Switching › DHCP servers & ARP: block DHCP servers that aren't allowed.`, portsec: `Switching › Switch ports › port ${port || "1"} › Edit: Access policy Sticky MAC allow list, limit ${mx}.`, route: `Security & SD-WAN › Addressing & VLANs › Static routes: ${net.cidr} via ${nh}.`, backup: `Meraki keeps the configuration in the dashboard; Organization › Configuration templates can copy it.` },
      instanton: { voice: `Networks › Add wired network: Voice, VLAN ${vv}, Voice network on; tag it on port ${port || "1"}.`, lag: `Inventory › the switch › Link aggregation: add ports ${port || "the two uplinks"} (LACP).`, stp: `Instant On switches run spanning tree (RSTP) automatically.`, ntp: `Site › Settings: time zone; the switches take time from the cloud.`, log: `Instant On has no syslog or SNMP for these models: use the app's alerts.`, snoop: `Instant On blocks rogue DHCP for its networks automatically when Network security is on.`, portsec: `Inventory › the switch › Port security: limit MAC addresses on port ${port || "1"} to ${mx}.`, route: `Instant On switches don't route: add the route on the gateway or firewall.`, backup: `The configuration is kept in the Instant On cloud.` },
      omada: { voice: `Settings › Wired Networks › LAN › create Voice VLAN ${vv}; Devices › the switch › Ports › ${port || "1"}: Profile with ${vn} untagged and Voice tagged (Voice VLAN under Settings › Services).`, lag: `Devices › the switch › Ports › select ${port || "the two uplinks"} › LAG: LACP Active.`, stp: `Devices › the switch › Config › Services › Loopback Control / STP: RSTP, Priority ${pri}.`, ntp: `Settings › Site: Time zone (UTC+07:00) Bangkok, Hanoi, Jakarta; NTP server ${ntp}.`, log: `Settings › Services › Remote logging: syslog ${sys}; Settings › Services › SNMP.`, snoop: `Settings › Network Security › DHCP Server Detection / DHCP L2 Relay: trust only the gateway port.`, portsec: `Devices › the switch › Ports › ${port || "1"} › Port Security: Max learned MAC ${mx}.`, route: `Settings › Transmission › Routing › Static Route: ${net.cidr} via ${nh}.`, backup: `Settings › Maintenance › Backup & Restore: Export.` },
    }[vendor];
    if (W[task]) L.push(`1. ${W[task]}`);
  }
  return L;
}
