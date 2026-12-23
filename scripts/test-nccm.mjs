// Known answers for the NCCM building blocks: hiding secrets, the weak-crypto scan, quieter diffs and templates.
// Run: node scripts/test-nccm.mjs (Node 22.18 or newer reads the .ts files as they are).
import { hideSecrets, weakCrypto, waived, HIDDEN } from "../src/netconfig/nccm/secrets.ts";
import { quiet, sameConfig, changes } from "../src/netconfig/nccm/quiet.ts";
import { render, fieldsOf, checkValues, guessType } from "../src/netconfig/nccm/template.ts";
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

console.log(bad ? `\n${bad} failed` : "\nAll NCCM checks passed"); process.exit(bad ? 1 : 0);
