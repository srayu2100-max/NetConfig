// DHCP provisioning presets (owner, 20 Dec 2026, market report item 17: "option 43 hex builder, 66/150, 67/PXE by arch,
// ZTP URLs, reservations": the main reason engineers run a DHCP server on a laptop). Each preset turns a few plain
// answers into the exact option bytes the device expects; the DHCP server (electron/nettools.js) sends them as hex, and
// only to devices whose vendor class (option 60) matches when the preset says so.

export type Extra = { code: number; hex: string; vc?: string; label?: string };
const isIp = (s: string) => /^(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)$/.test(String(s || "").trim());
export const ipList = (s: string) => String(s || "").split(/[\s,;]+/).map((x) => x.trim()).filter(isIp);
const h2 = (n: number) => n.toString(16).padStart(2, "0");
export const ipHex = (ips: string[]) => ips.map((ip) => ip.split(".").map((x) => h2(+x)).join("")).join("");
export const strHex = (s: string) => [...new TextEncoder().encode(String(s || ""))].map(h2).join("");
export const tlv = (type: number, hex: string) => h2(type) + h2(hex.length / 2) + hex;
export const spaced = (hex: string) => (String(hex).replace(/[^0-9a-f]/gi, "").match(/../g) || []).join(" ").toLowerCase();
export const hexToText = (hex: string) => { try { return new TextDecoder().decode(new Uint8Array((String(hex).replace(/[^0-9a-f]/gi, "").match(/../g) || []).map((x) => parseInt(x, 16)))); } catch (e) { return ""; } };

// [id, name, what the person types, the option(s) it makes]
export type Field = { k: string; label: string; ph: string; ip?: boolean };
export type Preset = { id: string; group: string; name: string; note: string; fields: Field[]; build: (v: Record<string, string>) => Extra[] | string };
const need = (v: Record<string, string>, k: string, what: string) => { const ips = ipList(v[k]); return ips.length ? ips : `Type ${what}.`; };
export const PRESETS: Preset[] = [
  { id: "cisco-wlc", group: "Wireless access points", name: "Cisco AP → WLC (option 43)", note: "Type 0xF1, then the controllers' management addresses. Only for vendor class \"Cisco AP\".",
    fields: [{ k: "ips", label: "Controller addresses", ph: "10.10.0.10, 10.10.0.11", ip: true }],
    build: (v) => { const ips = need(v, "ips", "the controller addresses"); return typeof ips === "string" ? ips : [{ code: 43, hex: tlv(0xf1, ipHex(ips)), vc: "Cisco AP", label: `Cisco WLC ${ips.join(", ")}` }]; } },
  { id: "aruba", group: "Wireless access points", name: "Aruba AP → controller / conductor", note: "Option 43 is the controller's address as text; Aruba APs send vendor class \"ArubaAP\".",
    fields: [{ k: "ips", label: "Controller address", ph: "10.10.0.20", ip: true }],
    build: (v) => { const ips = need(v, "ips", "the controller address"); return typeof ips === "string" ? ips : [{ code: 43, hex: strHex(ips.join(",")), vc: "ArubaAP", label: `Aruba controller ${ips.join(", ")}` }]; } },
  { id: "ruckus", group: "Wireless access points", name: "Ruckus AP → SmartZone / ZoneDirector", note: "Sub-option 6 for SmartZone (vSZ, SZ), 3 for ZoneDirector; vendor class \"Ruckus CPE\".",
    fields: [{ k: "ips", label: "Controller addresses", ph: "10.10.0.30", ip: true }, { k: "kind", label: "SZ or ZD", ph: "SZ" }],
    build: (v) => { const ips = need(v, "ips", "the controller addresses"); if (typeof ips === "string") return ips; const zd = /^zd/i.test(v.kind || "");
      return [{ code: 43, hex: tlv(zd ? 3 : 6, strHex(ips.join(","))), vc: "Ruckus CPE", label: `Ruckus ${zd ? "ZoneDirector" : "SmartZone"} ${ips.join(", ")}` }]; } },
  { id: "unifi", group: "Wireless access points", name: "UniFi device → Network controller", note: "Sub-option 1, length 4, the controller's address; vendor class \"ubnt\".",
    fields: [{ k: "ips", label: "Controller address", ph: "10.10.0.40", ip: true }],
    build: (v) => { const ips = need(v, "ips", "the controller address"); return typeof ips === "string" ? ips : [{ code: 43, hex: tlv(1, ipHex(ips.slice(0, 1))), vc: "ubnt", label: `UniFi controller ${ips[0]}` }]; } },
  { id: "capwap", group: "Wireless access points", name: "CAPWAP AC (option 138): FortiAP, others", note: "RFC 5417: a list of access controller addresses. FortiAP, Huawei and other CAPWAP APs read it.",
    fields: [{ k: "ips", label: "Controller addresses", ph: "10.10.0.50", ip: true }],
    build: (v) => { const ips = need(v, "ips", "the controller addresses"); return typeof ips === "string" ? ips : [{ code: 138, hex: ipHex(ips), label: `CAPWAP AC ${ips.join(", ")}` }]; } },
  { id: "cisco-phone", group: "IP phones", name: "Cisco IP phones → TFTP (option 150)", note: "The CUCM / TFTP servers' addresses, as Cisco phones expect.",
    fields: [{ k: "ips", label: "TFTP server addresses", ph: "10.20.0.5, 10.20.0.6", ip: true }],
    build: (v) => { const ips = need(v, "ips", "the TFTP server addresses"); return typeof ips === "string" ? ips : [{ code: 150, hex: ipHex(ips), label: `TFTP ${ips.join(", ")}` }]; } },
  { id: "prov-url", group: "IP phones", name: "Provisioning server URL (option 66): Yealink, Grandstream, Snom", note: "Most SIP phones read option 66 as a server or full URL.",
    fields: [{ k: "url", label: "Server or URL", ph: "http://10.20.0.8/provision/" }],
    build: (v) => !String(v.url || "").trim() ? "Type the provisioning server or URL." : [{ code: 66, hex: strHex(v.url.trim()), label: `Provisioning ${v.url.trim()}` }] },
  { id: "poly", group: "IP phones", name: "Poly / Polycom (option 160)", note: "Poly phones look for option 160 first, then 66.",
    fields: [{ k: "url", label: "Provisioning URL", ph: "https://prov.hotel.lan/poly" }],
    build: (v) => !String(v.url || "").trim() ? "Type the provisioning URL." : [{ code: 160, hex: strHex(v.url.trim()), label: `Poly ${v.url.trim()}` }] },
  { id: "avaya", group: "IP phones", name: "Avaya 96x1 / J100 (option 242)", note: "MCIPADD is the call server; HTTPSRVR the file server.",
    fields: [{ k: "call", label: "Call server", ph: "10.20.0.20", ip: true }, { k: "http", label: "File server", ph: "10.20.0.21", ip: true }],
    build: (v) => { const c = ipList(v.call); if (!c.length) return "Type the call server's address."; const f = ipList(v.http);
      return [{ code: 242, hex: strHex(`MCIPADD=${c.join(",")},MCPORT=1719${f.length ? `,HTTPSRVR=${f[0]}` : ""}`), label: `Avaya ${c.join(", ")}` }]; } },
  { id: "cisco-pnp", group: "Zero-touch switches and routers", name: "Cisco Plug and Play (option 43)", note: "Points new Catalyst switches and ISR routers at a PnP server (DNA Center, Catalyst Center). Vendor class \"ciscopnp\".",
    fields: [{ k: "ip", label: "PnP server", ph: "10.30.0.10", ip: true }, { k: "port", label: "Port", ph: "80" }, { k: "https", label: "HTTPS? (yes/no)", ph: "no" }],
    build: (v) => { const ip = ipList(v.ip)[0]; if (!ip) return "Type the PnP server's address."; const tls = /^y/i.test(v.https || ""), port = +(v.port || (tls ? 443 : 80));
      return [{ code: 43, hex: strHex(`5A1N;B2;K${tls ? 5 : 4};I${ip};J${port}`), vc: "ciscopnp", label: `Cisco PnP ${ip}:${port}` }]; } },
  { id: "ztp-script", group: "Zero-touch switches and routers", name: "ZTP script URL (option 67): Cisco IOS XE, Arista EOS, Aruba CX", note: "The device downloads and runs this script or config at first boot.",
    fields: [{ k: "url", label: "Script or config URL", ph: "http://10.30.0.5/ztp.py" }, { k: "vc", label: "Only for vendor class (optional)", ph: "Arista" }],
    build: (v) => !/^(https?|tftp):\/\//i.test(String(v.url || "").trim()) ? "Type a URL starting with http://, https:// or tftp://." : [{ code: 67, hex: strHex(v.url.trim()), vc: (v.vc || "").trim(), label: `ZTP ${v.url.trim()}` }] },
  { id: "juniper-ztp", group: "Zero-touch switches and routers", name: "Juniper ZTP (option 43 sub-options)", note: "0: image file, 1: config file, 3: how to fetch (http or tftp). The file server goes in option 150 (and 66).",
    fields: [{ k: "image", label: "Junos image file", ph: "junos-arm-32-23.4R2.tgz" }, { k: "config", label: "Config file", ph: "ex2300.conf" }, { k: "mode", label: "http or tftp", ph: "http" }, { k: "server", label: "File server", ph: "10.30.0.5", ip: true }],
    build: (v) => { const srv = ipList(v.server); if (!v.image && !v.config) return "Type the image or the config file."; if (!srv.length) return "Type the file server's address.";
      const sub = (v.image ? tlv(0, strHex(v.image.trim())) : "") + (v.config ? tlv(1, strHex(v.config.trim())) : "") + tlv(3, strHex(/^t/i.test(v.mode || "") ? "tftp" : "http"));
      return [{ code: 43, hex: sub, vc: "Juniper", label: `Juniper ZTP ${v.image || v.config}` }, { code: 150, hex: ipHex(srv), vc: "Juniper", label: `Juniper file server ${srv[0]}` }]; } },
];
// PXE boot files by client architecture (option 93, RFC 4578 / IANA "Processor Architecture Types").
export const ARCH: [string, string, string][] = [["0", "BIOS (legacy PC)", "undionly.kpxe"], ["6", "UEFI 32-bit", "ipxe32.efi"], ["7", "UEFI x64", "ipxe.efi"], ["9", "UEFI x64 (some firmware)", "ipxe.efi"], ["10", "UEFI ARM 32-bit", ""], ["11", "UEFI ARM 64-bit", "ipxe-arm64.efi"], ["16", "UEFI HTTP boot x64", ""]];
// A custom option: a list of addresses, text, a number or raw hex.
export function customHex(kind: string, value: string): string | null {
  const v = String(value || "").trim(); if (!v) return null;
  if (kind === "ip") { const l = ipList(v); return l.length ? ipHex(l) : null; }
  if (kind === "text") return strHex(v);
  if (kind === "u8") return /^\d+$/.test(v) && +v < 256 ? h2(+v) : null;
  if (kind === "u16") return /^\d+$/.test(v) && +v < 65536 ? h2(+v >> 8) + h2(+v & 255) : null;
  if (kind === "u32") return /^\d+$/.test(v) && +v < 2 ** 32 ? [24, 16, 8, 0].map((s) => h2((+v >>> s) & 255)).join("") : null;
  const x = v.replace(/^0x/i, "").replace(/[\s:.-]/g, ""); return /^[0-9a-f]+$/i.test(x) && x.length % 2 === 0 ? x.toLowerCase() : null;
}
export const normMac = (m: string) => { const h = String(m || "").toLowerCase().replace(/[^0-9a-f]/g, ""); return h.length === 12 ? (h.match(/../g) as string[]).join(":") : ""; };
