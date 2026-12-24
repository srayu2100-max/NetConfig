// Known answers for the DISA STIG pack, the evidence mappings and the audit report's HTML.
// Run: node scripts/test-stig.mjs
import { register } from "node:module";
register("data:text/javascript," + encodeURIComponent(`export async function resolve(s, c, next) { try { return await next(s, c); } catch (e) { if (/^\\.\\.?\\//.test(s) && !/\\.[a-z]+$/.test(s)) return next(s + ".ts", c); throw e; } }`));
const { STIG_RULES, parse, fits, judgeStig } = await import("../src/netconfig/nccm/stig.ts");
const { assess, reportCsv } = await import("../src/netconfig/nccm/frameworks.ts");
const { reportHtml, changesIn } = await import("../src/netconfig/nccm/report.ts");
let bad = 0; const ok = (c, m) => { console.log(`${c ? "✓" : "✗"} ${m}`); if (!c) bad++; };

const HARD = `version 17.12
service timestamps log datetime msec localtime
service password-encryption
hostname SW-HARD
logging userinfo
logging buffered 1000000 informational
enable secret 9 $9$abc
aaa new-model
aaa group server radius NAC
 server name R1
 server name R2
aaa authentication login default group NAC local
aaa common-criteria policy PASSWORD_POLICY
 min-length 15
 numeric-count 1
 upper-case 1
 lower-case 1
 special-case 1
 char-changes 8
login block-for 900 attempts 3 within 120
login on-failure log
login on-success log
ip dhcp snooping vlan 10
ip dhcp snooping
ip arp inspection vlan 10
vtp mode off
dot1x system-auth-control
spanning-tree mode rapid-pvst
spanning-tree loopguard default
udld enable
archive
 log config
  logging enable
username rescue privilege 15 common-criteria-policy PASSWORD_POLICY secret 9 $9$x
policy-map QOS
 class class-default
  bandwidth percent 25
interface Port-channel1
 switchport trunk native vlan 998
 switchport trunk allowed vlan 10,20
 switchport mode trunk
 switchport nonegotiate
interface GigabitEthernet0/0
 vrf forwarding Mgmt-vrf
 no ip address
interface GigabitEthernet1/0/1
 switchport access vlan 10
 switchport mode access
 switchport block unicast
 authentication port-control auto
 dot1x pae authenticator
 storm-control broadcast level 1.00
 spanning-tree bpduguard enable
 service-policy output QOS
 ip verify source
interface GigabitEthernet1/0/2
 switchport access vlan 999
 switchport mode access
 shutdown
interface GigabitEthernet1/0/24
 switchport trunk native vlan 998
 switchport trunk allowed vlan 10,20
 switchport mode trunk
 switchport nonegotiate
 channel-group 1 mode active
interface Vlan1
 no ip address
 shutdown
interface Vlan20
 ip address 10.0.20.2 255.255.255.0
 ip access-group IN in
ip access-list extended IN
 permit ip 10.0.0.0 0.255.255.255 any
 deny ip any any log-input
no ip http server
no ip http secure-server
ip ssh version 2
ip ssh server algorithm mac hmac-sha2-512 hmac-sha2-256
ip ssh server algorithm encryption aes256-ctr aes192-ctr
logging host 10.0.0.5
logging host 10.0.0.6
radius server R1
 address ipv4 10.0.0.7 auth-port 1812 acct-port 1813
radius server R2
 address ipv4 10.0.0.8 auth-port 1812 acct-port 1813
banner login ^C
You are accessing a U.S. Government (USG) Information System (IS)
^C
line con 0
 exec-timeout 5 0
line vty 0 4
 session-limit 2
 access-class MGMT in
 exec-timeout 5 0
 transport input ssh
line vty 5 15
 transport input none
ntp authentication-key 1 hmac-sha2-256 7 060506324F41
ntp authenticate
ntp trusted-key 1
ntp server 10.0.0.1 key 1
ntp server 10.0.0.2 key 1
event manager applet BACKUP authorization bypass
 event syslog pattern "%SYS-5-CONFIG_I"
 action 1 cli command "copy running-config scp://b@10.0.0.9/x"
end
`;
const SOFT = `version 17.9
service timestamps log uptime
service pad
hostname SW-SOFT
enable password cisco
username admin password 0 cisco
username old password 0 cisco
spanning-tree mode pvst
interface GigabitEthernet1/0/1
 switchport mode access
interface GigabitEthernet1/0/2
 switchport access vlan 1
 switchport mode access
 shutdown
interface GigabitEthernet1/0/24
 switchport mode trunk
interface Vlan1
 ip address 10.0.0.3 255.255.255.0
ip http server
ip http secure-server
ip ssh server algorithm mac hmac-sha1 hmac-sha2-256
snmp-server community public RO
logging host 10.0.0.5
line con 0
line vty 0 15
 exec-timeout 0 0
 transport input all
ntp server 10.0.0.1
`;
const run = (t) => { const c = parse(t); return Object.fromEntries(STIG_RULES.map(r => [r.id, judgeStig(r, c)])); };
ok(STIG_RULES.length === 64 && new Set(STIG_RULES.map(r => r.vuln)).size === 64, "64 requirements: 42 of NDM V3R6 and 22 of L2S V3R2, each once");
const H = run(HARD), S = run(SOFT), failed = Object.entries(H).filter(([, v]) => v.cell === "fail");
ok(!failed.length, `a hardened switch fails nothing ${JSON.stringify(failed)}`);
ok(["CISC-ND-000140", "CISC-ND-000980", "CISC-ND-001470", "CISC-L2-000130", "CISC-L2-000090"].every(k => H[k].cell === "manual"), "what a config can't prove is by hand, not a pass");
ok(H["CISC-ND-000380"].cell === "na" && H["CISC-ND-001130"].cell === "na", "no persistent log and no SNMP: does not apply");
const must = ["CISC-ND-000010", "CISC-ND-000090", "CISC-ND-000140", "CISC-ND-000150", "CISC-ND-000160", "CISC-ND-000280", "CISC-ND-000470", "CISC-ND-000490", "CISC-ND-000550", "CISC-ND-000620", "CISC-ND-000720", "CISC-ND-000980", "CISC-ND-001030", "CISC-ND-001130", "CISC-ND-001140", "CISC-ND-001150", "CISC-ND-001200", "CISC-ND-001210", "CISC-ND-001260", "CISC-ND-001370", "CISC-ND-001410", "CISC-ND-001450",
  "CISC-L2-000020", "CISC-L2-000100", "CISC-L2-000110", "CISC-L2-000120", "CISC-L2-000130", "CISC-L2-000140", "CISC-L2-000150", "CISC-L2-000160", "CISC-L2-000180", "CISC-L2-000200", "CISC-L2-000210", "CISC-L2-000220", "CISC-L2-000230", "CISC-L2-000240", "CISC-L2-000260", "CISC-L2-000270"];
ok(must.every(k => S[k].cell === "fail"), `a factory-like switch fails ${must.length} of them ${must.filter(k => S[k].cell !== "fail")}`);
ok(/hmac-sha1/.test(S["CISC-ND-001200"].lines[0]) && /line vty 0 15: exec-timeout 0 0/.test(S["CISC-ND-000720"].lines.join()) && /line con 0: 10 minutes by default/.test(S["CISC-ND-000720"].lines.join()), "a failure says what was found, and the 10-minute default counts");
ok(parse(HARD).ports.length === 4 && parse(HARD).access.length === 1 && parse(HARD).trunks.length === 2, "the management port and VLANs are not switch ports; a port that is off is not a user port");
const dflt = run(HARD.replace(" spanning-tree bpduguard enable\n", " spanning-tree portfast\n").replace("udld enable", "spanning-tree portfast bpduguard default"));
ok(dflt["CISC-L2-000100"].cell === "pass" && dflt["CISC-L2-000190"].cell === "manual", "BPDU Guard by default with PortFast counts");
ok(!fits("ios", HARD) && /own STIG/.test(fits("ios", "version 17.9\nhostname r\ninterface GigabitEthernet1\n ip address 1.1.1.1 255.0.0.0\n")) && /not IOS XE/.test(fits("ios", "version 15.2\ninterface Fa0/1\n switchport mode access")) && fits("junos", "x") && fits("ios", null), "only IOS XE switches are judged");

const now = new Date("2026-12-24T05:00:00Z"), devs = [{ id: "a", name: "SW-HARD", vendor: "ios", text: HARD, at: "2026-12-23T00:00:00Z" }, { id: "b", name: "SW-SOFT", vendor: "ios", text: SOFT, at: "2026-12-01T00:00:00Z" }, { id: "c", name: "MX", vendor: "junos", text: "system {}", at: null }];
const st = assess("stig", devs, "", now.getTime()), cells = st.rows.flatMap(r => r.cells);
ok(st.rows.length === 64 && st.total === cells.filter(c => c === "pass" || c === "fail").length && cells.includes("manual") && st.rows.every(r => r.cells[2] === "na"), "the score leaves out what is by hand; Junos does not apply");
ok(/"DISA STIG \(IOS XE switch\)","ND-000980","Room for logs on the device","SW-HARD","manual","the buffer is 1000000 bytes/.test(reportCsv("stig", devs, "", now.getTime())), "the CSV has the by-hand notes");
ok(assess("nis2", devs, "", now.getTime()).rows.find(r => r.control.id === "time").code === "3.2.6" && assess("hipaa", devs, "", now.getTime()).rows.find(r => r.control.id === "logging").code === "(b)" && assess("dora", devs, "", now.getTime()).rows.length === 9 && assess("soc2", devs, "", now.getTime()).rows.length === 8, "NIS2, HIPAA, DORA and SOC 2 points");

const V = [{ device: "a", at: "2026-10-01T00:00:00Z", text: "x\ny" }, { device: "a", at: "2026-12-20T00:00:00Z", text: "x\nsnmp-server community topsecret RO", by: "Scheduler" }, { device: "a", at: "2026-12-21T00:00:00Z", text: "x\nsnmp-server community topsecret RO\n" }];
ok(changesIn(V, Date.parse("2026-11-24")).length === 1, "a backup without a change is not a change");
const none = { state: "unknown", end: "", fixesEnd: "", from: "" };
const html = reportHtml({ org: "ໂຮງແຮມ <b>X</b>", by: "Me", now, days: 30, frameworkName: "STIG", about: "", devices: [{ id: "a", name: "SW-HARD", model: "C9300", software: "17.12", ip: "10.0.0.1", lastBackup: "2026-12-23T00:00:00Z", sw: { ...none, state: "ended", end: "2026-01-01" }, hw: none }], versions: V,
  audit: [{ at: "2026-12-22T00:00:00Z", user: "me", session: "SW", text: "username a password 0 hunter2" }, { at: "2026-01-22T00:00:00Z", user: "me", session: "SW", text: "too old" }], auditCheck: { ok: true, count: 7 }, comp: st, findings: [], holes: [], holesAt: "" });
ok(html.includes("ໂຮງແຮມ &lt;b&gt;X&lt;/b&gt;") && !/<script/i.test(html), "the report escapes what people typed and keeps other scripts");
ok(!/topsecret|hunter2|too old|060506324F41/.test(html) && /&lt;hidden&gt;/.test(html) && /7 entries, none changed/.test(html) && /ended 2026-01-01/.test(html) && /Not checked yet/.test(html), "secrets are hidden, old entries stay out, and an unchecked list says so");
console.log(bad ? `${bad} FAILED` : "OK"); process.exit(bad ? 1 : 0);
