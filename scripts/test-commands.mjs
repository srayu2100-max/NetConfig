// Known answers for the commands NetConfig writes (src/netconfig/nc.ts and more.ts), used by AI Config and the Setup
// guide. They were checked through the Config builder's screen until it was removed (23 Dec 2026).
// Run: node scripts/test-commands.mjs
import { build } from "vite";
import path from "path";
const ROOT = path.resolve(import.meta.dirname, "..");
const r = await build({ root: ROOT, configFile: false, logLevel: "error", ssr: { noExternal: true }, build: { ssr: "src/netconfig/nc.ts", write: false, minify: false } });
const { generate, VENDORS, TASKS } = await import("data:text/javascript;base64," + Buffer.from(r.output[0].code).toString("base64"));
let bad = 0; const ok = (c, m) => { console.log(`${c ? "✓" : "✗"} ${m}`); if (!c) bad++; };
const base = { vlans: [{ id: 10, name: "Staff" }, { id: 20, name: "Guest" }], allowed: [], native: 1, vlan: "", port: "", network: "", gateway: "", dns: "8.8.8.8" };
const check = (vendor, task, re, what, o = {}) => { const t = String(generate(vendor, task, { ...base, ...o })); ok(re.test(t), re.test(t) ? what : `${what}: ${t.slice(0, 200)}`); };
ok(Object.keys(VENDORS).length >= 13 && ["AOS-S", "Comware", "Huawei"].every(n => Object.values(VENDORS).some(v => v.includes(n))), `${Object.keys(VENDORS).length} command families, including AOS-S, Comware and Huawei`);
check("ios", "trunk", /interface Gi1\/0\/48[\s\S]*switchport trunk allowed vlan 10,20/, "Cisco trunk: the port and the allowed VLANs", { port: "Gi1/0/48" });
check("mikrotik", "dhcp", /\/ip dhcp-server network add address=10\.10\.0\.0\/24 gateway=10\.10\.0\.1/, "MikroTik DHCP pool: the VLAN's subnet and gateway", { vlan: 10, network: "10.10.0.0/24", gateway: "10.10.0.1/24", router: "10.10.0.1" });
check("ios", "voice", /switchport voice vlan 40/, "Cisco voice VLAN: switchport voice vlan 40");
check("aruba", "lag", /interface lag 1[\s\S]*lacp mode active/, "Aruba CX LACP: interface lag 1 … lacp mode active");
check("huawei", "snoop", /dhcp snooping trusted/, "Huawei DHCP snooping with a trusted uplink");
check("junos", "ntp", /set system time-zone Asia\/Vientiane[\s\S]*commit and-quit/, "Junos NTP with the Laos time zone and commit");
check("aoss", "portsec", /port-security 1-24 learn-mode continuous address-limit 2/, "AOS-S port security limit 2");
check("mikrotik", "stp", /protocol-mode=rstp priority=0x1000/, "MikroTik root bridge priority 0x1000");
check("meraki", "route", /Static routes: 10\.50\.0\.0\/24 via 10\.99\.0\.1/, "Meraki static route steps");
for (const v of Object.keys(VENDORS)) { const none = Object.keys(TASKS).filter(t => !String(generate(v, t, { ...base }) || "").trim()); ok(!none.length, `${VENDORS[v]}: an answer for each of the ${Object.keys(TASKS).length} jobs${none.length ? `, but not ${none}` : ""}`); }
console.log(bad ? `\nFAIL ${bad}` : "\nOK"); process.exit(bad ? 1 : 0);
