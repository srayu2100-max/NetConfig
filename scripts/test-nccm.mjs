// Known answers for the NCCM building blocks: hiding secrets, the weak-crypto scan, quieter diffs and templates.
// Run: node scripts/test-nccm.mjs (Node 22.18 or newer reads the .ts files as they are).
// The modules import each other without ".ts" (as Vite does), so a small resolve hook adds it for Node.
import { register } from "node:module";
register("data:text/javascript," + encodeURIComponent(`export async function resolve(s, c, next) { try { return await next(s, c); } catch (e) { if (/^\\.\\.?\\//.test(s) && !/\\.[a-z]+$/.test(s)) return next(s + ".ts", c); throw e; } }`));
const { hideSecrets, weakCrypto, waived, HIDDEN } = await import("../src/netconfig/nccm/secrets.ts");
const { quiet, sameConfig, changes } = await import("../src/netconfig/nccm/quiet.ts");
const { render, fieldsOf, checkValues, guessType } = await import("../src/netconfig/nccm/template.ts");
const { assess, judge, CONTROLS, reportCsv } = await import("../src/netconfig/nccm/frameworks.ts");
const { compareGolden } = await import("../src/netconfig/nccm/golden.ts");
const { plan, script, waves } = await import("../src/netconfig/nccm/safe.ts");
let bad = 0; const ok = (c, m) => { console.log(`${c ? "✓" : "✗"} ${m}`); if (!c) bad++; };

// ---------- hiding secrets ----------
const ios = `hostname core1
enable secret 9 $9$abcDEFghi$0123456789abcdefghijklmnopqrstuvwxyzABCDE
enable password 7 0822455D0A16
username admin privilege 15 secret 9 $9$xyz$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA
username bob password 0 cisco123
snmp-server community s3cr3tRO RO
snmp-server user mon GRP v3 auth sha AuthPass1 priv aes 128 PrivPass1
tacacs-server key 7 1234ABCD
crypto isakmp key MyPsk123 address 0.0.0.0
interface Gi1/0/1
 ip ospf message-digest-key 1 md5 7 0011223344
router bgp 65001
 neighbor 10.0.0.2 password 7 08701E1D5D
line vty 0 4
 password 7 045802150C2E
 transport input ssh telnet
ntp clock-period 36028797
-----BEGIN RSA PRIVATE KEY-----
MIIEowIBAAKCAQEA
-----END RSA PRIVATE KEY-----`;
const h = hideSecrets(ios);
for (const s of ["0822455D0A16", "cisco123", "s3cr3tRO", "AuthPass1", "PrivPass1", "1234ABCD", "MyPsk123", "0011223344", "08701E1D5D", "045802150C2E", "MIIEowIBAAKCAQEA", "$9$abcDEF", "$9$xyz"])
  ok(!h.text.includes(s), `IOS: "${s}" is hidden`);
ok(h.text.includes("hostname core1") && h.text.includes("snmp-server community <hidden> RO") && h.text.includes("crypto isakmp key <hidden> address 0.0.0.0"), "IOS: the rest of each line stays");
ok(h.count === 13, `IOS: 13 secrets counted (got ${h.count})`);
ok(hideSecrets(h.text).count === 0, "hiding twice hides nothing more");

const junos = `set system root-authentication encrypted-password "$6$abc$def"
set system login user ops authentication encrypted-password "$1$salt$hash"
set snmp community public authorization read-only
set protocols ospf area 0 interface ge-0/0/0 authentication md5 1 key "$9$secretjunos"
system {
    root-authentication {
        encrypted-password "$6$curly$hash"; ## SECRET-DATA
    }
}`;
const hj = hideSecrets(junos).text;
for (const s of ["$6$abc$def", "$1$salt$hash", "public", "$9$secretjunos", "$6$curly$hash"]) ok(!hj.includes(s), `Junos: "${s}" is hidden`);
const forti = `config system admin
    edit "admin"
        set password ENC SH2nlSm9QL9tapcHPXIqAXvX7vBJuuqu22hpa0JX0sBuKIo
    next
end
config vpn ipsec phase1-interface
    edit "toHQ"
        set psksecret ENC 4o2Kjb7Pq
    next
end`;
const hf = hideSecrets(forti).text; ok(!hf.includes("SH2nlSm9") && !hf.includes("4o2Kjb7Pq") && hf.includes("set password <hidden>"), "FortiOS: passwords and PSKs hidden");
const mt = `/user add name=ops password=Hunter2 group=full
/interface wireless security-profiles add name=p1 wpa2-pre-shared-key=WifiKey123`;
const hm = hideSecrets(mt).text; ok(!hm.includes("Hunter2") && !hm.includes("WifiKey123") && hm.includes("group=full"), "MikroTik: password= and Wi-Fi keys hidden, other values stay");
const aruba = `password manager user-name admin sha1 "5baa61e4c9b93f3f0682250b6cf8331b7ee68fd8"
snmp-server community "public" operator`;
const ha = hideSecrets(aruba).text; ok(!ha.includes("5baa61e4") && !ha.includes('"public"') && ha.includes("password manager user-name admin sha1"), "Aruba AOS-S: manager hash and community hidden");
const huawei = `local-user admin password irreversible-cipher $1c$abcdefg$
snmp-agent community read cipher %^%#xyz%^%#`;
const hh = hideSecrets(huawei).text; ok(!hh.includes("$1c$abcdefg$") && !hh.includes("%^%#xyz") && hh.includes("irreversible-cipher <hidden>"), "Huawei: local-user cipher and community hidden");
ok(hideSecrets("interface Gi1/0/1\n description key server uplink\n switchport mode trunk").count === 0, "plain lines that mention \"key\" are left alone");

// ---------- weak-crypto scan ----------
const f = weakCrypto(ios), ids = new Set(f.map(x => x.id));
for (const id of ["cisco-type7", "cisco-enable-password", "cisco-clear-password", "snmp-v1v2c", "telnet-vty", "private-key"]) ok(ids.has(id), `IOS scan finds ${id}`);
ok(!ids.has("cisco-type5") && !ids.has("ssh-v1"), "IOS scan raises nothing that is not there");
ok(f.every(x => !/0822455D0A16|cisco123|s3cr3tRO/.test(x.text)), "findings show the line with its secret hidden");
ok(f[0].sev === "high" && f.find(x => x.id === "telnet-vty").line === 16, "high first, with the right line number");
ok(f.filter(x => x.id === "cisco-type7").length === 4, "every type 7 line is listed (enable, tacacs, bgp, vty)");
const weak2 = weakCrypto(`enable secret 5 $1$mERr$hx5rVt7rPNoS4wqbXKX7m0\nip ssh version 1\nip ssh server algorithm encryption aes128-cbc 3des-cbc\nsnmp-server group G v3 noauth`);
for (const id of ["cisco-type5", "ssh-v1", "ssh-weak-algorithms", "snmp-v3-noauth"]) ok(weak2.some(x => x.id === id), `scan finds ${id}`);
const jf = new Set(weakCrypto(junos).map(x => x.id)); ok(jf.has("junos-md5") && jf.has("junos-type9") && jf.has("snmp-v1v2c"), "Junos scan finds MD5, $9$ and the community");
ok(weakCrypto(mt).some(x => x.id === "mikrotik-clear"), "MikroTik scan finds a clear-text password");
ok(weakCrypto("hostname a\nenable algorithm-type scrypt secret 9 $9$x$y\nusername a privilege 15 secret 9 $9$x$y\nline vty 0 4\n transport input ssh\nip ssh version 2").length === 0, "a clean config has no findings");
const w = [{ device: "d1", id: "telnet-vty", control: "VTY ACL 10 allows only the NOC subnet", until: "2099-01-01" }, { device: "d1", id: "snmp-v1v2c", control: "old", until: "2020-01-01" }];
ok(!!waived(f.find(x => x.id === "telnet-vty"), "d1", w) && !waived(f.find(x => x.id === "snmp-v1v2c"), "d1", w) && !waived(f.find(x => x.id === "telnet-vty"), "d2", w), "a waiver counts for its device until its date");

// ---------- quieter diffs ----------
const v1 = `Building configuration...\r\n\r\nCurrent configuration : 4021 bytes\r\n!\r\n! Last configuration change at 10:01:02 UTC Mon Dec 21 2026 by admin\r\n! NVRAM config last updated at 10:01:05 UTC Mon Dec 21 2026 by admin\r\nhostname core1\r\nntp clock-period 36028797\r\nvlan 10\r\n name Staff\r\nend\r\n`;
const v2 = `Building configuration...\n\nCurrent configuration : 4033 bytes\n!\n! Last configuration change at 22:15:40 UTC Tue Dec 22 2026 by ops\nhostname core1   \nntp clock-period 36028811\nvlan 10\n name Staff\nend`;
ok(sameConfig(v1, v2), "IOS: change time, size, clock drift, CR and trailing spaces are not changes");
ok(!sameConfig(v1, v2.replace("name Staff", "name Office")), "a real change still shows");
const c = changes(v1, v2.replace(" name Staff", " name Office").replace("vlan 10", "vlan 10\nvlan 20\n name Guest"));
ok(c.added.join("|") === "vlan 20| name Guest| name Office" || c.added.join("|") === " name Office|vlan 20| name Guest", `changes lists the added lines (${c.added.join("|")})`);
ok(c.removed.join("|") === " name Staff", "changes lists the removed line");
ok(sameConfig("# 2026-12-21 10:00:00 by RouterOS 7.16\n# software id = ABCD\n/system identity set name=r1", "# 2026-12-22 11:11:11 by RouterOS 7.16\n# software id = ABCD\n/system identity set name=r1"), "MikroTik: the export date is not a change");
ok(sameConfig("## Last commit: 2026-12-21 10:00:00 UTC by ops\nversion 23.4R1;\nsystem { host-name r1; }", "## Last commit: 2026-12-22 09:00:00 UTC by admin\nversion 23.4R1;\nsystem { host-name r1; }"), "Junos: the last commit line is not a change");
ok(sameConfig("#config-version=FGT60F-7.4.4-FW-build2662-240514:opmode=0:vdom=0\n#conf_file_ver=1111\n#buildno=2662\nconfig system global", "#config-version=FGT60F-7.4.4-FW-build2662-240514:opmode=0:vdom=0\n#conf_file_ver=2222\n#buildno=2662\nconfig system global"), "FortiOS: the file version counter is not a change");
ok(quiet(v1).startsWith("!\nhostname core1"), "quiet keeps the config itself");
const big = Array.from({ length: 20000 }, (_, i) => `interface Gi1/0/${i}\n description port ${i}`).join("\n");
const t0 = Date.now(), cb = changes(big, big.replace("description port 777\n", "description uplink\n")); ok(cb.added.length === 1 && cb.removed.length === 1 && Date.now() - t0 < 2000, `a 40 000-line config with one change compares fast (${Date.now() - t0} ms)`);

// ---------- templates ----------
const tpl = `{# vlan: vlan, mgmt_ip: ip, uplink: interface #}
hostname {{ hostname | upper }}
vlan {{ vlan }}
 name {{ vlan_name | default("Staff") }}
{% if voice_vlan %}
vlan {{ voice_vlan }}
 name Voice
{% endif %}
{% for p in access_ports %}
interface {{ p }}
 switchport access vlan {{ vlan }}
{% if voice_vlan %}
 switchport voice vlan {{ voice_vlan }}
{% endif %}
{% endfor %}
interface {{ uplink }}
 switchport trunk allowed vlan {{ vlan }}{% if voice_vlan %},{{ voice_vlan }}{% endif %}
{% if role == "core" %}
spanning-tree vlan {{ vlan }} root primary
{% elif role == "dist" %}
spanning-tree vlan {{ vlan }} priority 8192
{% else %}
spanning-tree portfast default
{% endif %}`;
const r1 = render(tpl, { hostname: "sw1", vlan: 10, access_ports: "Gi1/0/1, Gi1/0/2", uplink: "Gi1/0/48", role: "access", mgmt_ip: "10.0.0.5" });
ok(r1.error === null && r1.missing.length === 0, "renders without error or missing values");
ok(r1.text === `hostname SW1
vlan 10
 name Staff
interface Gi1/0/1
 switchport access vlan 10
interface Gi1/0/2
 switchport access vlan 10
interface Gi1/0/48
 switchport trunk allowed vlan 10
spanning-tree portfast default\n`, "if/else, loops, filters and default give the right lines, with no blank lines from tags");
const r2 = render(tpl, { hostname: "sw2", vlan: 10, voice_vlan: 20, access_ports: ["Gi1/0/1"], uplink: "Gi1/0/48", role: "core" });
ok(r2.text.includes("vlan 20\n name Voice") && r2.text.includes("switchport voice vlan 20") && r2.text.includes("allowed vlan 10,20") && r2.text.includes("root primary") && !r2.text.includes("portfast"), "the voice VLAN and core parts turn on");
ok(render(tpl, { hostname: "s", vlan: 10, access_ports: "", uplink: "Gi1/0/48", role: "dist" }).text.includes("priority 8192"), "elif is taken");
const fl = fieldsOf(tpl); ok(fl.map(x => x.name).join(",") === "vlan,mgmt_ip,uplink,hostname,vlan_name,voice_vlan,access_ports,role", `fields in order (${fl.map(x => x.name).join(",")})`);
ok(fl.find(x => x.name === "vlan").type === "vlan" && fl.find(x => x.name === "access_ports").type === "interface" && fl.find(x => x.name === "voice_vlan").type === "vlan", "field kinds from the note and from the names");
const errs = checkValues(tpl, { hostname: "sw 1", vlan: "5000", uplink: "Gi1/0/48", mgmt_ip: "10.0.0.300", role: "core", access_ports: "Gi1/0/1" });
ok(errs.some(e => e.startsWith("vlan should be a VLAN number")) && errs.some(e => e.startsWith("mgmt_ip should be")) && errs.some(e => e.startsWith("hostname should be")), `wrong values are caught (${errs.length})`);
ok(!errs.some(e => /voice_vlan|vlan_name/.test(e)), "a field only used in an if, or with a default, may be empty");
ok(checkValues(tpl, { hostname: "sw1", vlan: "10", uplink: "Gi1/0/48", mgmt_ip: "10.0.0.5", role: "core", access_ports: "Gi1/0/1" }).length === 0, "good values pass");
ok(render("vlan {vlan}\n name {name}", { vlan: 30, name: "Lab" }).text === "vlan 30\n name Lab", "old {field} templates from Run on many still work");
ok(render("{% for v in vlans %}vlan {{ v }}\n{% endfor %}", { vlans: "10,20-22" }).text === "vlan 10\nvlan 20\nvlan 21\nvlan 22\n", "a VLAN range in a list expands");
ok(render("{% for i in range(1, 4) %}{{ i }}{% if not loop.last %},{% endif %}{% endfor %}", {}).text === "1,2,3", "range() and loop.last");
ok(render("{% if site in \"bkk,cnx\" and not lab %}x{% endif %}", { site: "cnx" }).text === "x" && render("{% if site not in \"bkk,cnx\" %}x{% endif %}", { site: "vte" }).text === "x", "in, not in, and, not");
ok(render("{% if a %}x", {}).error?.includes("endif") && render("{% foo %}", {}).error?.includes("Unknown tag"), "a broken template says what is wrong");
ok(render("ip {{ ip }}", {}).missing.join() === "ip" && render("ip {{ ip }}", {}).text === "ip {{ ip }}", "a missing value stays visible and is listed");
ok(guessType("mgmt_gateway") === "ip" && guessType("trunk_vlans") === "vlans" && guessType("uplink_port") === "interface" && guessType("subnet") === "cidr" && guessType("site") === "text", "kinds guessed from field names");
ok(render("router bgp 65001\n neighbor {{ peer }} remote-as {{ asn }}\nsystem {\n    host-name r1;\n}", { peer: "10.0.0.2", asn: 65002 }).text.endsWith("system {\n    host-name r1;\n}"), "Junos braces in the text are left alone");

// ---------- compliance packs ----------
const now = Date.parse("2026-12-23T12:00:00Z");
const goodIos = `hostname ok1
service password-encryption
enable secret 9 $9$x$y
username a privilege 15 secret 9 $9$x$y
aaa new-model
ip ssh version 2
no ip http server
logging host 10.0.0.10
ntp server 10.0.0.1
banner login ^C Authorised use only ^C
line vty 0 15
 exec-timeout 10 0
 transport input ssh`;
const devs = [{ id: "1", name: "EDGE", vendor: "ios", text: ios, at: "2026-12-23T07:00:00Z" }, { id: "2", name: "OK1", vendor: "ios", text: goodIos, at: "2026-12-01T00:00:00Z" }, { id: "3", name: "NEW", vendor: "ios", text: null, at: null }];
const cis = assess("cis", devs, "", now);
const row = (id) => cis.rows.find(r => r.control.id === id);
ok(row("secure-mgmt").cells.join() === "fail,pass,na" && row("secure-mgmt").code === "4.6", "CIS 4.6: Telnet on EDGE fails, OK1 passes, no config does not apply");
ok(row("passwords").cells[0] === "fail" && row("passwords").failing[0].lines.some(l => /line 3/.test(l)), "CIS 5.2 fails on type 7 passwords with the line number");
ok(row("config-managed").cells.join() === "pass,fail,fail", "CIS 4.1: a backup older than 7 days or none at all fails");
ok(row("snmp-transit").cells.join() === "fail,pass,na", "SNMP v2c community fails the encrypted-management control");
ok(!cis.rows.some(r => r.control.id === "banner") && assess("nist", devs, "", now).rows.some(r => r.code === "AC-8"), "the banner check maps to NIST AC-8 only");
ok(cis.score > 0 && cis.score < 100 && cis.total === cis.rows.flatMap(r => r.cells).filter(c => c !== "na").length, `a CIS score is worked out (${cis.score}%)`);
ok(assess("pci", devs, "", now).rows.find(r => r.control.id === "secure-mgmt").code === "2.2.7" && assess("iso", devs, "", now).rows.find(r => r.control.id === "logging").code === "A.8.15", "one check, mapped to PCI DSS and ISO numbers too");
const own = assess("own", devs, "must: ^ip domain[- ]name\nnever: ^snmp-server community \\S+ RW", now);
ok(own.rows.length === 2 && own.rows[0].cells.join() === "fail,fail,na" && own.rows[1].cells.join() === "pass,pass,na", "your own rules make their own framework");
ok(CONTROLS.every(c => c.backup || c.rules.length || c.weak.length), "every control has at least one check");
const csv = reportCsv("cis", devs, "", now); ok(csv.split("\n").length === 1 + cis.rows.length * 3 && /"4.6","Management over SSH only","EDGE","fail"/.test(csv), "the CSV report has a line per control and device");

// ---------- golden config ----------
const gold = render(`service password-encryption
ip ssh version 2
logging host {{ syslog }}
ntp server {{ ntp }}
line vty 0 15
 exec-timeout 10 0
 transport input ssh`, { syslog: "10.20.0.10", ntp: "10.20.0.1" }).text;
const run = `hostname SW-CORE-1
service password-encryption
ip ssh version 2
logging host 10.20.0.10
interface Gi1/0/1
 description uplink
line vty 0 15
 transport input ssh telnet
 password 7 0822455D0A16`;
const g = compareGolden("ios", gold, run);
ok(g.missing.map(x => x.line).join("|") === "ntp server 10.20.0.1|exec-timeout 10 0|transport input ssh", `missing lines found (${g.missing.map(x => x.line).join("|")})`);
ok(g.extra.map(x => x.line).join("|") === "transport input ssh telnet|password 7 0822455D0A16", "extra lines inside a section the template defines are found");
ok(!g.extra.some(x => /description|hostname/.test(x.line)), "sections the template doesn't mention are left alone");
ok(g.fix.join("\n") === "ntp server 10.20.0.1\nline vty 0 15\n no transport input ssh telnet\n no password 7 0822455D0A16\n exec-timeout 10 0\n transport input ssh", "fix lines add what is missing and take out what is extra");
const g2 = compareGolden("ios", gold, run, ["^password 7"]); ok(g2.extra.length === 1 && g2.allowed === 1, "an allowed line is not counted");
ok(compareGolden("ios", gold, gold + "\nhostname x").fix.length === 0 && compareGolden("ios", gold, gold).same === 100, "a device that matches is 100% the same");
ok(g.same < 100 && g.same > 0, `a score between 0 and 100 (${g.same}%)`);
const jg = compareGolden("junos", "set system ntp server 10.0.0.1\nset system services ssh root-login deny", "set system ntp server 10.0.0.9\nset system services ssh root-login deny\nset system host-name r1");
ok(jg.missing.length === 1 && jg.extra.length === 1 && jg.fix.join("|") === "delete system ntp server 10.0.0.9|set system ntp server 10.0.0.1", "Junos set-form golden config: delete the extra, set the missing");
ok(compareGolden("comware", "interface Vlan-interface1\n ip address 10.0.0.2 24", "interface Vlan-interface1\n ip address 10.0.0.3 24").fix.join("|") === "interface Vlan-interface1| undo ip address 10.0.0.3 24| ip address 10.0.0.2 24", "Comware uses undo");

// ---------- safe change ----------
const pi = plan("ios", "conf t\nline vty 0 15\n transport input ssh\nend", 5);
ok(pi.timer && pi.open[0] === "configure terminal revert timer 5" && pi.body.join("|") === "line vty 0 15| transport input ssh" && pi.confirm[0] === "configure confirm" && pi.revertNow[0] === "configure revert now", "IOS-XE: revert timer, the change without conf t/end, configure confirm");
const pj = plan("junos", "set system services ssh\ncommit", 3);
ok(pj.timer && pj.close[0] === "commit confirmed 3" && pj.confirm[0] === "commit and-quit" && pj.body.length === 1, "Junos: commit confirmed with the minutes, then commit");
const pa = plan("aruba", "interface 1/1/1\n description x", 5); ok(!pa.timer && pa.open[0] === "configure terminal" && pa.revertNow.length === 0 && /no revert timer/.test(pa.note), "Aruba CX has no timer: NetConfig's own undo");
ok(script(pi).join("\n").includes("! if the check passes:\nconfigure confirm\nwrite memory"), "the dry run shows the check and the confirm");
ok(plan("ios", "x", 999).open[0].endsWith(" 120") && plan("ios", "x", 0).open[0].endsWith(" 5"), "the timer stays between 1 and 120 minutes");
ok(plan("ios", "x", 5, ["ping 10.0.0.1"]).check.join() === "ping 10.0.0.1", "your own check commands");
ok(JSON.stringify(waves(["a", "b", "c", "d"], "b", 2)) === '[["b"],["a","c"],["d"]]' && JSON.stringify(waves(["a", "b"], null, 1)) === '[["a"],["b"]]', "the canary goes alone first, then the rest in groups");

console.log(bad ? `\n${bad} failed` : "\nAll NCCM checks passed"); process.exit(bad ? 1 : 0);
