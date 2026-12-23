// Device facts and AI grounding (src/netconfig/facts.ts, grounding.ts): parsing show version / show inventory and
// friends, hiding secrets, the dry run against a saved config, sorting commands by risk, and reading an AI plan.
// The two files are plain TypeScript; Node runs them with its type stripping, from a copy in a temporary folder.
import { mkdtempSync, readFileSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import { pathToFileURL } from "url";
import { execFileSync } from "child_process";

const SRC = join(import.meta.dirname, "..", "src", "netconfig");
// Run again under --experimental-strip-types when this Node needs the flag.
if (!process.env.__NC_STRIP && !process.features?.typescript) {
  try { execFileSync(process.execPath, ["--experimental-strip-types", "--no-warnings", import.meta.filename], { stdio: "inherit", env: { ...process.env, __NC_STRIP: "1" } }); process.exit(0); }
  catch (e) { process.exit(e.status || 1); }
}
const dir = mkdtempSync(join(tmpdir(), "ncfacts-"));
for (const f of ["facts.ts", "grounding.ts"]) writeFileSync(join(dir, f), readFileSync(join(SRC, f), "utf8").replace(/from "\.\/facts"/g, 'from "./facts.ts"'));
const F = await import(pathToFileURL(join(dir, "facts.ts")).href);
const G = await import(pathToFileURL(join(dir, "grounding.ts")).href);

let bad = 0;
const ok = (c, m) => { if (c) console.log("  ✓", m); else { bad++; console.log("  ✗", m); } };
const eq = (a, b, m) => ok(a === b, `${m}${a === b ? "" : ` (got ${JSON.stringify(a)}, want ${JSON.stringify(b)})`}`);

console.log("Cisco IOS XE: show version + show inventory");
const ios = F.parseFacts(`Cisco IOS XE Software, Version 17.09.04a
Cisco IOS Software [Cupertino], Catalyst L3 Switch Software (CAT9K_IOSXE), Version 17.9.4a, RELEASE SOFTWARE (fc3)
SW-CORE-1 uptime is 12 weeks, 3 days, 4 hours, 2 minutes
System image file is "flash:packages.conf"
Model Number                       : C9300-48P
System Serial Number               : FCW2233L0AB

NAME: "c93xx Stack", DESCR: "c93xx Stack"
PID: C9300-48P         , VID: V02  , SN: FCW2233L0AB

NAME: "Switch 1", DESCR: "C9300-48P"
PID: C9300-48P         , VID: V02  , SN: FCW2233L0AB

NAME: "TenGigabitEthernet1/1/1", DESCR: "SFP-10GBase-LR"
PID: SFP-10G-LR          , VID: V02  , SN: FNS21110ABC
`);
eq(ios.vendor, "ios", "vendor"); eq(ios.os, "Cisco IOS XE", "os"); eq(ios.version, "17.09.04a", "version"); eq(ios.model, "C9300-48P", "model");
eq(ios.serial, "FCW2233L0AB", "serial"); eq(ios.hostname, "SW-CORE-1", "hostname"); eq(ios.modules.length, 3, "three modules");
ok(ios.sources.includes("show version") && ios.sources.includes("show inventory"), "both sources");

console.log("Junos: show version + show chassis hardware");
const jn = F.parseFacts(`Hostname: edge-srx
Model: srx340
Junos: 22.4R3-S2.11

Hardware inventory:
Item             Version  Part number  Serial number     Description
Chassis                                CY1234AB0001      SRX340
Routing Engine 0 REV 0x10 650-065041   CY1234AB0002      RE-SRX340
`);
eq(jn.vendor, "junos", "vendor"); eq(jn.version, "22.4R3-S2.11", "version"); eq(jn.model, "srx340", "model"); eq(jn.serial, "CY1234AB0001", "chassis serial"); eq(jn.hostname, "edge-srx", "hostname");

console.log("FortiOS: get system status");
const fg = F.parseFacts(`Version: FortiGate-60F v7.4.5,build2702,240925 (GA.M)
Serial-Number: FGT60FTK2209ABCD
Hostname: FW-HQ
`);
eq(fg.vendor, "fortios", "vendor"); eq(fg.model, "FortiGate-60F", "model"); ok(/^v7\.4\.5/.test(fg.version), "version v7.4.5"); eq(fg.serial, "FGT60FTK2209ABCD", "serial"); eq(fg.hostname, "FW-HQ", "hostname");

console.log("MikroTik: /system resource print");
const mt = F.parseFacts(`                   uptime: 3w2d4h
                  version: 7.16.1 (stable)
               board-name: CCR2004-1G-12S+2XS
            serial-number: HE1234567AB
`);
eq(mt.vendor, "mikrotik", "vendor"); eq(mt.version, "7.16.1", "version"); eq(mt.model, "CCR2004-1G-12S+2XS", "model"); eq(mt.serial, "HE1234567AB", "serial");

console.log("Huawei: display version");
const hw = F.parseFacts(`Huawei Versatile Routing Platform Software
VRP (R) software, Version 5.170 (S5735 V200R021C10SPC600)
Copyright (C) 2000-2022 HUAWEI TECH Co., Ltd.
HUAWEI S5735-L48T4S-A Routing Switch uptime is 0 week, 2 days, 3 hours, 5 minutes
`);
eq(hw.vendor, "huawei", "vendor"); ok(hw.version.startsWith("5.170"), "version"); eq(hw.model, "S5735-L48T4S-A", "model");

console.log("SNMP sysDescr, merge, text");
const sn = F.factsFromSnmp("Cisco IOS Software, C2960X Software (C2960X-UNIVERSALK9-M), Version 15.2(7)E8, RELEASE SOFTWARE (fc2)", "SW-LOBBY");
eq(sn.vendor, "ios", "vendor from sysDescr"); eq(sn.version, "15.2(7)E8", "version from sysDescr"); eq(sn.hostname, "SW-LOBBY", "sysName"); ok(sn.sources[0] === "snmp", "source snmp");
const mg = F.mergeFacts(sn, { serial: "FOC1", sources: ["show version"] });
eq(mg.serial, "FOC1", "merge keeps the later serial"); eq(mg.version, "15.2(7)E8", "merge keeps the earlier version"); ok(mg.sources.length === 2, "merge keeps both sources");
ok(/Software: Cisco IOS 15\.2\(7\)E8/.test(F.factsText(mg)) && /Serial: FOC1/.test(F.factsText(mg)), "facts as text");
eq(F.detectVendor("SW1(config)#"), "", "a bare prompt says no vendor"); eq(F.detectVendor("[admin@MikroTik] > "), "mikrotik", "MikroTik prompt");

console.log("Secrets are hidden");
const cfg = `hostname SW1
enable secret 9 $9$abcdefg
username admin privilege 15 secret 9 $9$zzzz
snmp-server community S3cr3tRO RO
tacacs-server key 7 0822455D0A16
interface Vlan10
 ip address 10.0.10.1 255.255.255.0
line vty 0 15
 password 7 045802150C2E
 transport input ssh
`;
const m = G.maskSecrets(cfg);
ok(!/\$9\$abcdefg|\$9\$zzzz|S3cr3tRO|0822455D0A16|045802150C2E/.test(m), "no secret is left");
ok(/ip address 10\.0\.10\.1 255\.255\.255\.0/.test(m) && /hostname SW1/.test(m), "the rest is kept");
ok(!/wpa-pre-shared-key=hunter2/.test(G.maskSecrets("/interface wireless security-profiles set default wpa-pre-shared-key=hunter2")), "RouterOS key hidden");
ok(!/supersecret/.test(G.maskSecrets(' set password ENC supersecret')), "FortiOS password hidden");

console.log("What changed, and the dry run");
const d = G.lineDiff(cfg, cfg.replace(" transport input ssh", " transport input ssh telnet") + "ntp server 10.0.0.5\n");
ok(d.added.includes("ntp server 10.0.0.5") && d.removed.includes(" transport input ssh"), "added and removed lines");
const p = G.predict(cfg, ["conf t", "interface Vlan10", " ip address 10.0.10.1 255.255.255.0", "ntp server 10.0.0.5", "no ip http server", "no snmp-server community S3cr3tRO RO", "show run", "reload"], "ios");
eq(p[0].effect, "context", "conf t is a mode"); eq(p[2].effect, "present", "a line already there"); eq(p[3].effect, "new", "a new line");
eq(p[4].effect, "nothing-to-remove", "no … for a missing line"); eq(p[5].effect, "removes", "no … for a line that is there"); eq(p[6].effect, "reads", "show reads"); eq(p[7].kind, "risky", "reload is risky");

console.log("Kinds of command");
for (const c of ["show ip int brief", "display version", "/interface print", "get system status", "ping 8.8.8.8"]) eq(G.kindOf(c), "read", c);
for (const c of ["vlan 20", "ip route 0.0.0.0 0.0.0.0 10.0.0.1", "set interfaces ge-0/0/1 description uplink", "/ip address add address=10.0.0.1/24 interface=ether2"]) ok(G.changes(c), `${c} changes`);
for (const c of ["write erase", "reload in 5", "request system reboot", "/system reset-configuration", "no vlan 20", "shutdown", "execute factoryreset", "switchport trunk allowed vlan 10", "/ip address remove 0"]) eq(G.kindOf(c), "risky", c);
eq(G.kindOf("switchport trunk allowed vlan add 30"), "change", "allowed vlan add is a change, not risky");
ok(G.inConfigMode("SW1(config-if)#"), "Cisco config mode"); ok(G.inConfigMode("[edit interfaces]\nadmin@srx#"), "Junos edit mode"); ok(!G.inConfigMode("SW1#"), "not in config mode");

console.log("Reading an AI plan");
const plan = G.parsePlan(`## Summary
Adds VLAN 30 for cameras.
## Commands
\`\`\`
conf t
vlan 30
 name CCTV
end
\`\`\`
## Verify
\`\`\`
show vlan brief
\`\`\`
## Rollback
\`\`\`
conf t
no vlan 30
end
\`\`\`
## Risk
Low: a new VLAN changes nothing else.`);
eq(plan.commands.length, 4, "four commands"); eq(plan.verify[0], "show vlan brief", "verify"); eq(plan.rollback[1], "no vlan 30", "rollback"); eq(plan.risk, "low", "risk"); ok(/VLAN 30/.test(plan.summary), "summary");
eq(G.riskOf(plan), "low", "low stays low"); eq(G.riskOf({ ...plan, commands: [...plan.commands, "reload"] }), "high", "a reload makes it high");
const gt = G.groundingText({ name: "SW1", vendor: "ios", facts: ios, config: cfg, previous: cfg.replace("ntp", "x") });
ok(/C9300-48P/.test(gt) && /<config>/.test(gt) && !/S3cr3tRO/.test(gt), "grounding has facts and config, no secret");

console.log("How risky a config change was (diffRisk)");
{ const r0 = G.diffRisk([" description old"], [" description new", "banner motd ^Hi^"]); eq(r0.level, "low", "descriptions and banners are low"); eq(r0.flags.length, 0, "and flag nothing");
  const r1 = G.diffRisk([], ["vlan 50", " name CCTV", "interface Gi1/0/48", " switchport trunk allowed vlan add 50"]); eq(r1.level, "medium", "a new VLAN on a trunk is medium"); eq(r1.flags.length, 2, "two lines flagged");
  const r2 = G.diffRisk(["username admin privilege 15 secret 9 x", " ip access-group MGMT in", "ip route 0.0.0.0 0.0.0.0 10.0.0.1"], [" shutdown", " permit ip any any"]);
  eq(r2.level, "high", "removing sign-in, an ACL and a route, a shutdown and permit any any is high");
  eq(r2.flags.map(f => f.sign + f.why.split(" ")[0]).join(","), "-Takes,-Takes,-Takes,+Turns,+Opens", "each line flagged with its reason");
  ok(r2.flags.every(f => f.level === "high"), "all of them high");
  const r3 = G.diffRisk(["set system login user ops class super-user"], ["set interfaces ge-0/0/1 unit 0 family inet address 10.1.1.1/24"]); eq(r3.level, "high", "Junos set lines are read too");
  eq(r3.flags[1].level, "medium", "a Junos address change is medium"); }

console.log(bad ? `FAIL: ${bad} checks failed` : "PASS: device facts and grounding");
process.exit(bad ? 1 : 0);
