// @ts-nocheck
// NetConfig (owner, 16 Nov 2026): the helpers behind Secure Office › NetConfig — subnet maths, a VLSM planner,
// switch/router config generators for the vendors hotels use, the encrypted password vault, MAC vendor lookup and
// config diffs. Written for Talio. The generated commands follow each vendor's documented CLI; check them against
// the firmware on your devices before pasting.
import { S } from "../lib/live";
import { diffLines } from "diff";
import { ipInt, intIp } from "../netcraft/net";

// ---------- subnets ----------
const mask = (p) => (p <= 0 ? 0 : (0xFFFFFFFF << (32 - p)) >>> 0);
export const maskOf = (p) => intIp(mask(p));
export const prefixOf = (m) => { const n = ipInt(m); if (n == null) return null; const b = n.toString(2).padStart(32, "0"); return /^1*0*$/.test(b) ? b.indexOf("0") < 0 ? 32 : b.indexOf("0") : null; };
export function parseCidr(s) {
  const m = String(s || "").trim().match(/^(\d+\.\d+\.\d+\.\d+)\s*(?:\/\s*(\d{1,2})|\s+(\d+\.\d+\.\d+\.\d+))?$/); if (!m) return null;
  const ip = ipInt(m[1]); if (ip == null) return null; const p = m[2] != null ? +m[2] : m[3] ? prefixOf(m[3]) : 24; if (p == null || p < 0 || p > 32) return null; return { ip, prefix: p };
}
export function subnet(s) {
  const c = parseCidr(s); if (!c) return null;
  const net = (c.ip & mask(c.prefix)) >>> 0, size = 2 ** (32 - c.prefix), bc = (net + size - 1) >>> 0;
  const hosts = c.prefix >= 31 ? size : size - 2, first = c.prefix >= 31 ? net : net + 1, last = c.prefix >= 31 ? bc : bc - 1;
  const o = net >>> 24, priv = o === 10 || (o === 172 && ((net >>> 16) & 255) >= 16 && ((net >>> 16) & 255) <= 31) || (o === 192 && ((net >>> 16) & 255) === 168);
  return { address: intIp(c.ip), prefix: c.prefix, network: intIp(net), broadcast: intIp(bc), mask: maskOf(c.prefix), wildcard: intIp((~mask(c.prefix)) >>> 0), first: intIp(first), last: intIp(last), hosts, size,
    kind: priv ? "Private (RFC 1918)" : o === 127 ? "Loopback" : o === 169 && ((net >>> 16) & 255) === 254 ? "Link-local" : o >= 224 && o < 240 ? "Multicast" : "Public", cidr: `${intIp(net)}/${c.prefix}`, netInt: net, bcInt: bc };
}
export const contains = (cidr, ip) => { const s = subnet(cidr), n = ipInt(ip); return !!(s && n != null && n >= s.netInt && n <= s.bcInt); };
// VLSM: the largest networks first, each on its own boundary.
export function vlsm(base, needs) {
  const b = subnet(base); if (!b) return { err: "Type the network to split, like 10.0.0.0/16." };
  let at = b.netInt; const out = [];
  for (const n of [...needs].filter(x => x.hosts > 0).sort((x, y) => y.hosts - x.hosts)) {
    let p = 32; while (p > 0 && 2 ** (32 - p) - 2 < n.hosts) p--; const size = 2 ** (32 - p);
    at = Math.ceil(at / size) * size; if (at + size - 1 > b.bcInt) return { err: `${n.name} (${n.hosts} hosts) doesn't fit in ${b.cidr}.`, out };
    out.push({ ...n, ...subnet(`${intIp(at)}/${p}`) }); at += size;
  }
  return { out, used: at - b.netInt, total: b.size };
}
export function nextFree(cidr, used) { const s = subnet(cidr); if (!s) return null; const set = new Set(used.map(ipInt)); for (let n = ipInt(s.first) + 0; n <= ipInt(s.last); n++) if (!set.has(n)) return intIp(n); return null; }

// ---------- config generators ----------
export const VENDORS = { ios: "Cisco IOS / IOS-XE", aruba: "Aruba CX (AOS-CX)", mikrotik: "MikroTik RouterOS 7", fortios: "Fortinet FortiGate (FortiOS)", junos: "Juniper EX (Junos ELS)", unifi: "Ubiquiti UniFi (Network app)" };
export const TASKS = { vlans: "Create VLANs", trunk: "Trunk port (uplink)", access: "Access port (device)", svi: "VLAN interface and gateway", dhcp: "DHCP pool", upgrade: "Firmware upgrade from TFTP", harden: "Management hardening" };
const csv = (a) => a.join(",");
export function generate(vendor, task, o) {
  const v = o.vlans || [], vid = Number(o.vlan) || (v[0] && v[0].id) || 10, vn = (v.find(x => x.id === vid) || {}).name || `VLAN${vid}`, nm = (s) => String(s || "").replace(/[^A-Za-z0-9_-]+/g, "_").toUpperCase() || `VLAN${vid}`;
  const allowed = (o.allowed && o.allowed.length ? o.allowed : v.map(x => x.id)), native = Number(o.native) || 1, port = o.port || "", gw = subnet(o.gateway || "");
  const pool = subnet(o.network || ""), dns = o.dns || "8.8.8.8", start = o.start || (pool ? intIp(pool.netInt + 100) : ""), end = o.end || (pool ? intIp(Math.min(pool.bcInt - 1, pool.netInt + 199)) : "");
  const router = o.router || (pool ? pool.first : "");
  const L = [];
  if (vendor === "ios") {
    if (task === "vlans") for (const x of v) L.push(`vlan ${x.id}`, ` name ${nm(x.name)}`);
    if (task === "trunk") L.push(`interface ${port || "GigabitEthernet1/0/48"}`, ` description Uplink`, ` switchport mode trunk`, ` switchport trunk native vlan ${native}`, ` switchport trunk allowed vlan ${csv(allowed)}`, ` no shutdown`);
    if (task === "access") L.push(`interface ${port || "GigabitEthernet1/0/1"}`, ` description ${vn}`, ` switchport mode access`, ` switchport access vlan ${vid}`, ` spanning-tree portfast`, ` spanning-tree bpduguard enable`, ` no shutdown`);
    if (task === "svi") L.push(`ip routing`, `interface Vlan${vid}`, ` description ${vn}`, ` ip address ${gw ? `${gw.address} ${gw.mask}` : "10.10.0.1 255.255.255.0"}`, ` no shutdown`);
    if (task === "dhcp" && pool) L.push(`ip dhcp excluded-address ${pool.first} ${intIp(ipInt(start) - 1)}`, `ip dhcp pool ${nm(vn)}`, ` network ${pool.network} ${pool.mask}`, ` default-router ${router}`, ` dns-server ${dns}`, ` lease 1`);
    if (task === "upgrade") L.push(`copy tftp://${o.tftp || "10.99.0.5"}/${o.file || "image.bin"} flash:`, `! IOS-XE (install mode):`, `install add file flash:${o.file || "image.bin"} activate commit`, `! Classic IOS: boot system flash:${o.file || "image.bin"} then write memory and reload`);
    if (task === "harden") L.push(`hostname ${o.hostname || "SW1"}`, `ip domain-name ${o.domain || "hotel.local"}`, `crypto key generate rsa modulus 2048`, `ip ssh version 2`, `username ${o.user || "netadmin"} privilege 15 secret <password>`, `line vty 0 15`, ` transport input ssh`, ` login local`, `no ip http server`, `no ip http secure-server`, `service password-encryption`, `banner motd ^Authorized access only^`);
  } else if (vendor === "aruba") {
    if (task === "vlans") for (const x of v) L.push(`vlan ${x.id}`, `    name ${nm(x.name)}`);
    if (task === "trunk") L.push(`interface ${port || "1/1/48"}`, `    no shutdown`, `    no routing`, `    vlan trunk native ${native}`, `    vlan trunk allowed ${csv(allowed)}`);
    if (task === "access") L.push(`interface ${port || "1/1/1"}`, `    no shutdown`, `    no routing`, `    vlan access ${vid}`, `    spanning-tree port-type admin-edge`, `    spanning-tree bpdu-guard`);
    if (task === "svi") L.push(`interface vlan ${vid}`, `    description ${vn}`, `    ip address ${gw ? `${gw.address}/${gw.prefix}` : "10.10.0.1/24"}`);
    if (task === "dhcp" && pool) L.push(`dhcp-server vrf default`, `    pool ${nm(vn)}`, `        range ${start} ${end}`, `        default-router ${router}`, `        dns-server ${dns}`, `        lease 1:00:00`, `        exit`, `    enable`);
    if (task === "upgrade") L.push(`copy tftp://${o.tftp || "10.99.0.5"}/${o.file || "image.swi"} secondary`, `boot system secondary`);
    if (task === "harden") L.push(`hostname ${o.hostname || "SW1"}`, `ssh server vrf default`, `user ${o.user || "netadmin"} group administrators password plaintext <password>`, `no https-server vrf default`, `banner motd !Authorized access only!`);
  } else if (vendor === "mikrotik") {
    if (task === "vlans") { L.push(`/interface bridge add name=bridge1 vlan-filtering=no`); for (const x of v) L.push(`/interface bridge vlan add bridge=bridge1 vlan-ids=${x.id} tagged=bridge1`); }
    if (task === "trunk") { L.push(`/interface bridge port add bridge=bridge1 interface=${port || "ether1"} frame-types=admit-only-vlan-tagged`); for (const a of allowed) L.push(`/interface bridge vlan set [find vlan-ids=${a}] tagged=bridge1,${port || "ether1"}`); L.push(`# after every port is set: /interface bridge set bridge1 vlan-filtering=yes`); }
    if (task === "access") L.push(`/interface bridge port add bridge=bridge1 interface=${port || "ether2"} pvid=${vid} frame-types=admit-only-untagged-and-priority-tagged`, `/interface bridge vlan set [find vlan-ids=${vid}] untagged=${port || "ether2"}`, `# after every port is set: /interface bridge set bridge1 vlan-filtering=yes`);
    if (task === "svi") L.push(`/interface vlan add interface=bridge1 name=vlan${vid} vlan-id=${vid}`, `/ip address add address=${gw ? `${gw.address}/${gw.prefix}` : "10.10.0.1/24"} interface=vlan${vid}`);
    if (task === "dhcp" && pool) L.push(`/ip pool add name=pool${vid} ranges=${start}-${end}`, `/ip dhcp-server add name=dhcp${vid} interface=vlan${vid} address-pool=pool${vid} lease-time=1h`, `/ip dhcp-server network add address=${pool.cidr} gateway=${router} dns-server=${dns}`);
    if (task === "upgrade") L.push(`/tool fetch mode=tftp address=${o.tftp || "10.99.0.5"} src-path=${o.file || "routeros.npk"} dst-path=${o.file || "routeros.npk"}`, `/system reboot`);
    if (task === "harden") L.push(`/system identity set name=${o.hostname || "RTR1"}`, `/user add name=${o.user || "netadmin"} group=full password=<password>`, `/user disable admin`, `/ip service disable telnet,ftp,www,api,api-ssl`, `/ip service set ssh port=22`, `/tool mac-server set allowed-interface-list=none`, `/ip neighbor discovery-settings set discover-interface-list=none`);
  } else if (vendor === "fortios") {
    if (task === "vlans" || task === "svi") { L.push(`config system interface`); for (const x of (task === "svi" ? v.filter(y => y.id === vid) : v)) L.push(`    edit "vlan${x.id}"`, `        set vdom "root"`, `        set interface "${port || "internal"}"`, `        set vlanid ${x.id}`, ...(task === "svi" ? [`        set ip ${gw ? `${gw.address} ${gw.mask}` : "10.10.0.1 255.255.255.0"}`] : []), `        set allowaccess ping`, `        set alias "${nm(x.name)}"`, `    next`); L.push(`end`); }
    if (task === "trunk" || task === "access") L.push(`# FortiGate ports aren't trunks or access ports: each VLAN is an interface on the physical port (Create VLANs),`, `# and an untagged device uses the physical interface itself.`);
    if (task === "dhcp" && pool) L.push(`config system dhcp server`, `    edit 0`, `        set interface "vlan${vid}"`, `        set default-gateway ${router}`, `        set netmask ${pool.mask}`, `        set dns-server1 ${dns}`, `        config ip-range`, `            edit 1`, `                set start-ip ${start}`, `                set end-ip ${end}`, `            next`, `        end`, `    next`, `end`);
    if (task === "upgrade") L.push(`execute restore image tftp ${o.file || "image.out"} ${o.tftp || "10.99.0.5"}`);
    if (task === "harden") L.push(`config system global`, `    set hostname "${o.hostname || "FW1"}"`, `    set admin-https-redirect enable`, `    set admin-ssh-grace-time 60`, `end`, `config system admin`, `    edit "${o.user || "netadmin"}"`, `        set accprofile "super_admin"`, `        set password <password>`, `        set trusthost1 10.99.0.0 255.255.255.0`, `    next`, `end`);
  } else if (vendor === "junos") {
    if (task === "vlans") for (const x of v) L.push(`set vlans ${nm(x.name)} vlan-id ${x.id}`);
    if (task === "trunk") L.push(`set interfaces ${port || "ge-0/0/47"} unit 0 family ethernet-switching interface-mode trunk`, `set interfaces ${port || "ge-0/0/47"} unit 0 family ethernet-switching vlan members [ ${allowed.map(a => nm((v.find(x => x.id === a) || {}).name || `VLAN${a}`)).join(" ")} ]`, `set interfaces ${port || "ge-0/0/47"} native-vlan-id ${native}`);
    if (task === "access") L.push(`set interfaces ${port || "ge-0/0/1"} unit 0 family ethernet-switching interface-mode access`, `set interfaces ${port || "ge-0/0/1"} unit 0 family ethernet-switching vlan members ${nm(vn)}`, `set protocols rstp interface ${port || "ge-0/0/1"} edge`);
    if (task === "svi") L.push(`set interfaces irb unit ${vid} family inet address ${gw ? `${gw.address}/${gw.prefix}` : "10.10.0.1/24"}`, `set vlans ${nm(vn)} l3-interface irb.${vid}`);
    if (task === "dhcp" && pool) L.push(`set access address-assignment pool ${nm(vn)} family inet network ${pool.cidr}`, `set access address-assignment pool ${nm(vn)} family inet range R1 low ${start} high ${end}`, `set access address-assignment pool ${nm(vn)} family inet dhcp-attributes router ${router} name-server ${dns}`, `set system services dhcp-local-server group ${nm(vn)} interface irb.${vid}`);
    if (task === "upgrade") L.push(`request system software add ftp://${o.tftp || "10.99.0.5"}/${o.file || "jinstall.tgz"} reboot`, `# Junos fetches by FTP, HTTP or SCP rather than TFTP.`);
    if (task === "harden") L.push(`set system host-name ${o.hostname || "SW1"}`, `set system services ssh protocol-version v2`, `set system services ssh root-login deny`, `delete system services telnet`, `set system login user ${o.user || "netadmin"} class super-user authentication plain-text-password`, `set system login message "Authorized access only"`);
  } else if (vendor === "unifi") {
    const steps = { vlans: v.map(x => `Settings › Networks › New Virtual Network: name ${x.name}, VLAN ID ${x.id}.`), trunk: [`Devices › the switch › Port Manager › port ${port || "uplink"}: Native VLAN / Network ${native === 1 ? "Default" : `VLAN ${native}`}, Tagged VLAN Management: Custom, allow ${csv(allowed)}.`],
      access: [`Devices › the switch › Port Manager › port ${port || "1"}: Native VLAN / Network ${vn} (${vid}), Tagged VLAN Management: Block All.`], svi: [`Settings › Networks › ${vn}: Gateway IP/Subnet ${gw ? `${gw.address}/${gw.prefix}` : "10.10.0.1/24"} (the UniFi gateway routes between networks).`],
      dhcp: [`Settings › Networks › ${vn} › DHCP: DHCP Server on, range ${start} – ${end}, DNS ${dns}.`], upgrade: [`Devices › the device › Settings › Manage › Custom Upgrade: paste the firmware URL, or use Upgrade when UniFi offers it.`],
      harden: [`Settings › System › Advanced: Device SSH Authentication on, with a strong password or SSH key; Settings › Admins: one account per person, two-step login.`] };
    L.push(...(steps[task] || []).map((x, i) => `${i + 1}. ${x}`));
  }
  if (!L.length) L.push(task === "dhcp" ? "Type the network for the pool (like 10.10.0.0/24)." : "Nothing to make for this choice.");
  return L.join("\n");
}

// ---------- MAC vendor (IEEE registry, from the BSD-2 oui-data package; published as netconfig/oui.json) ----------
let OUI = null;
export async function macVendor(mac) {
  const hex = String(mac || "").toUpperCase().replace(/[^0-9A-F]/g, ""); if (hex.length < 6) return { err: "Type at least the first 6 hex digits, like 00:1A:2B." };
  if (!OUI) { const r = await fetch("netconfig/oui.json"); if (!r.ok) throw new Error("The vendor list isn't available."); OUI = await r.json(); }
  const local = (parseInt(hex.slice(0, 2), 16) & 2) === 2;
  return { prefix: hex.slice(0, 6).replace(/(..)(?=.)/g, "$1:"), vendor: OUI[hex.slice(0, 6)] || (local ? "Locally administered (randomised, e.g. a phone's private Wi-Fi address)" : "Not in the IEEE registry") };
}

// ---------- config diff ----------
export const diff = (a, b) => diffLines(String(a || ""), String(b || ""));
export const hash = async (s) => { const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)); return [...new Uint8Array(d)].map(x => x.toString(16).padStart(2, "0")).join(""); };
// Lines that change on every pull (clock, uptime) are left out before comparing.
export const clean = (s) => String(s || "").split(/\r?\n/).filter(l => !/^(! Last configuration change|! NVRAM config last updated|ntp clock-period|Current configuration :|.*uptime is |#\s*\d{4}-\d\d-\d\d \d\d:\d\d:\d\d by RouterOS)/i.test(l.trim())).join("\n").trim();

// ---------- the vault: device passwords encrypted with a master password, in the admin's own private records ----------
const enc = new TextEncoder(), dec = new TextDecoder();
const b64 = (u8) => btoa(String.fromCharCode(...u8)), un64 = (s) => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const ITER = 600000;
async function keyFrom(pass, salt) { const base = await crypto.subtle.importKey("raw", enc.encode(pass), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey({ name: "PBKDF2", salt, iterations: ITER, hash: "SHA-256" }, base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]); }
export async function seal(key, text) { const iv = crypto.getRandomValues(new Uint8Array(12)); const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, enc.encode(text))); return { iv: b64(iv), ct: b64(ct) }; }
export async function open(key, box) { return dec.decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: un64(box.iv) }, key, un64(box.ct))); }
const vaultDoc = async () => { if (!S.db || !S.user) throw new Error("The vault needs you to be signed in to Claude."); const u = await S.user.id(); return S.db.doc(`data/users/${u}/ncvault`); };
export async function vaultLoad() { const d = await (await vaultDoc()).get(); return d && d.exists ? d.data() : null; }
export async function vaultCreate(pass) { if (String(pass).length < 10) throw new Error("Use a master password of at least 10 characters."); const salt = crypto.getRandomValues(new Uint8Array(16)), key = await keyFrom(pass, salt);
  const v = { salt: b64(salt), iter: ITER, check: await seal(key, "talio-netconfig"), items: {} }; await (await vaultDoc()).set(v); return { key, v }; }
export async function vaultUnlock(v, pass) { const key = await keyFrom(pass, un64(v.salt)); try { if ((await open(key, v.check)) !== "talio-netconfig") throw 0; } catch (e) { throw new Error("That master password isn't right."); } return key; }
export async function vaultPut(key, v, id, item) { const box = await seal(key, item.secret); const items = { ...(v.items || {}), [id]: { label: item.label, user: item.user, kind: item.kind || "password", ...box } }; const nv = { ...v, items }; await (await vaultDoc()).set(nv); return nv; }
export async function vaultDel(v, id) { const items = { ...(v.items || {}) }; delete items[id]; const nv = { ...v, items }; await (await vaultDoc()).set(nv); return nv; }
