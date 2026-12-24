// Compliance packs (NCCM plan, Phase 2): each check runs once on a device's newest kept config and counts for every
// framework it maps to: CIS Controls v8.1, NIST SP 800-53 Rev. 5, PCI DSS 4.0.1, ISO/IEC 27001:2022 Annex A, and (24 Dec 2026)
// HIPAA, SOC 2, NIS2 and DORA. Those four don't say how to set a device, so the checks are evidence for a point in them, no more.
// The DISA STIG pack (stig.ts) has its own rules, one for each requirement.
// The mapping is a guide for an audit, not a certification: an auditor decides what evidence a control needs.
import { RULES, customRules, type Rule } from "../compliance";
import { weakCrypto } from "./secrets";
import { STIG_RULES, STIG, parse, fits, judgeStig } from "./stig";

export type FrameworkId = "cis" | "nist" | "pci" | "iso" | "stig" | "hipaa" | "soc2" | "nis2" | "dora" | "own";
const LAW = "This law or standard doesn't say how to set a network device. The checks are evidence you can show for these points. They don't make you compliant.";
export const FRAMEWORKS: { id: FrameworkId; name: string; about?: string }[] = [
  { id: "cis", name: "CIS Controls v8.1" }, { id: "nist", name: "NIST SP 800-53 Rev. 5" }, { id: "pci", name: "PCI DSS 4.0.1" },
  { id: "iso", name: "ISO/IEC 27001:2022" }, { id: "stig", name: "DISA STIG (IOS XE switch)", about: `${STIG}, all requirements. "By hand" means that a person has to look: it is never counted as a pass.` },
  { id: "hipaa", name: "HIPAA (45 CFR 164.312)", about: LAW }, { id: "soc2", name: "SOC 2 (2017 criteria)", about: LAW }, { id: "nis2", name: "NIS2 (EU 2024/2690)", about: LAW }, { id: "dora", name: "DORA (EU 2024/1774)", about: LAW }, { id: "own", name: "Your own rules" }];

// A control: what is checked, where it maps, and which rule ids (compliance.ts) and weak-crypto ids (secrets.ts) decide it.
export type Control = { id: string; title: string; checks: string; map: Partial<Record<FrameworkId, string>>; rules: string[]; weak: string[]; backup?: boolean };
export const CONTROLS: Control[] = [
  { id: "config-managed", title: "Configurations are kept and tracked", checks: "A backup from the last 7 days", backup: true, rules: [], weak: [],
    map: { cis: "4.1", nist: "CM-2", pci: "1.2.2", iso: "A.8.9", soc2: "CC8.1", nis2: "6.3", dora: "Art. 13" } },
  { id: "secure-mgmt", title: "Management over SSH only", checks: "SSH version 2; no Telnet; no plain HTTP", rules: ["ios-ssh-v2", "ios-no-telnet", "ios-no-http", "cx-ssh", "aoss-telnet", "aoss-web", "junos-telnet", "forti-admin-https", "mt-telnet"],
    weak: ["telnet-vty", "telnet-service", "ssh-v1", "ssh-weak-algorithms"], map: { cis: "4.6", nist: "AC-17", pci: "2.2.7", iso: "A.8.20", hipaa: "(e)(1)", soc2: "CC6.7", nis2: "11.4.2", dora: "Art. 13" } },
  { id: "passwords", title: "Passwords stored safely", checks: "No clear-text, type 7 or MD5 passwords; enable secret", rules: ["ios-enable-secret", "ios-pw-encryption", "ios-no-type0"],
    weak: ["cisco-type7", "cisco-type5", "cisco-enable-password", "cisco-clear-password", "junos-md5", "junos-type9", "mikrotik-clear", "private-key"], map: { cis: "5.2", nist: "IA-5", pci: "8.3.2", iso: "A.5.17", hipaa: "(d)", soc2: "CC6.1", nis2: "11.6", dora: "Art. 21" } },
  { id: "default-accounts", title: "No default accounts or communities", checks: "No public/private SNMP community; root can't sign in over SSH", rules: ["ios-snmp", "junos-root-ssh"], weak: [],
    map: { cis: "4.7", nist: "CM-6", pci: "2.2.2", iso: "A.8.9", hipaa: "(a)(1)", soc2: "CC6.1", nis2: "6.3.2", dora: "Art. 13" } },
  { id: "snmp-transit", title: "Management traffic encrypted", checks: "SNMPv3 with privacy, not v1/v2c", rules: [], weak: ["snmp-v1v2c", "snmp-v3-noauth"],
    map: { cis: "3.10", nist: "SC-8", pci: "2.2.7", iso: "A.8.20", hipaa: "(e)(1)", soc2: "CC6.7", nis2: "9", dora: "Art. 6" } },
  { id: "central-auth", title: "Central sign-in (AAA)", checks: "AAA with TACACS+ or RADIUS", rules: ["ios-aaa"], weak: [], map: { cis: "6.7", nist: "AC-2", pci: "8.2.1", iso: "A.5.15", hipaa: "(a)(2)(i)", soc2: "CC6.1", nis2: "11.5", dora: "Art. 21" } },
  { id: "session-lock", title: "Idle sessions time out", checks: "exec-timeout or admin timeout set", rules: ["ios-exec-timeout", "forti-timeout"], weak: [], map: { cis: "4.3", nist: "AC-12", pci: "8.2.8", iso: "A.8.5", hipaa: "(a)(2)(iii)", soc2: "CC6.1", nis2: "11.6.2", dora: "Art. 13" } },
  { id: "logging", title: "Logs sent to a log server", checks: "A syslog server is set", rules: ["ios-logging", "cx-logging", "junos-syslog"], weak: [], map: { cis: "8.2", nist: "AU-2", pci: "10.2.1", iso: "A.8.15", hipaa: "(b)", soc2: "CC7.2", nis2: "3.2", dora: "Art. 12" } },
  { id: "time", title: "Time from an NTP server", checks: "An NTP server is set", rules: ["ios-ntp", "cx-ntp", "junos-ntp"], weak: [], map: { cis: "8.4", nist: "AU-8", pci: "10.6.1", iso: "A.8.17", nis2: "3.2.6", dora: "Art. 12" } },
  { id: "banner", title: "Login banner", checks: "A banner is shown before sign-in", rules: ["ios-banner"], weak: [], map: { nist: "AC-8" } },
];

export type Cell = "pass" | "fail" | "na" | "manual";
export type DeviceRow = { id: string; name: string; vendor: string; text: string | null; at: string | null };
export type ControlResult = { control: Control; code: string; cells: Cell[]; failing: { device: string; lines: string[]; fix: string[] }[]; manual?: { device: string; lines: string[] }[] };

const isNew = (at: string | null, now: number) => !!at && now - new Date(at).getTime() <= 7 * 864e5;
// One control on one device: pass, fail (with the failing rules' or findings' lines and fixes) or does not apply.
export function judge(c: Control, d: DeviceRow, now = Date.now()): { cell: Cell; lines: string[]; fix: string[] } {
  if (c.backup) return { cell: isNew(d.at, now) ? "pass" : "fail", lines: d.at ? [`newest backup ${new Date(d.at).toISOString().slice(0, 10)}`] : ["no backup kept"], fix: ["Schedule backups (Config backups › Schedule backups)"] };
  if (!d.text) return { cell: "na", lines: [], fix: [] };
  let applies = false; const lines: string[] = [], fix: string[] = [];
  for (const r of RULES.filter(r => c.rules.includes(r.id) && r.vendors.includes(d.vendor))) { let res = "na"; try { res = r.test(d.text); } catch (e) {}
    if (res === "na") continue; applies = true; if (res === "fail") { lines.push(r.title); fix.push(...r.fix.split("\n")); } }
  const found = weakCrypto(d.text).filter(f => c.weak.includes(f.id));
  if (c.weak.length) applies = true;
  for (const f of found) { lines.push(`line ${f.line}: ${f.text}`); if (!fix.includes(f.fix)) fix.push(f.fix); }
  if (!applies) return { cell: "na", lines: [], fix: [] };
  return { cell: lines.length ? "fail" : "pass", lines, fix: [...new Set(fix)] };
}

// The framework's rows (controls that map to it, or your own rules), each with a cell per device.
export function assess(framework: FrameworkId, devices: DeviceRow[], own = "", now = Date.now()): { rows: ControlResult[]; score: number | null; passed: number; total: number } {
  let rows: ControlResult[];
  if (framework === "own") {
    const rules: Rule[] = customRules(own);
    rows = rules.map(r => ({ control: { id: r.id, title: r.title, checks: r.why, map: {}, rules: [], weak: [] }, code: "own", cells: [], failing: [] }));
    rows.forEach((row, i) => { const r = rules[i]; row.cells = devices.map(d => { if (!d.text) return "na"; const res = r.test(d.text) as Cell; if (res === "fail") row.failing.push({ device: d.name, lines: [r.title], fix: [r.fix] }); return res; }); });
  } else if (framework === "stig") {
    const cfgs = devices.map(d => d.text && !fits(d.vendor, d.text) ? parse(d.text) : null);
    rows = STIG_RULES.map(r => { const failing: ControlResult["failing"] = [], manual: ControlResult["manual"] = [];
      const cells = devices.map((d, i): Cell => { const c = cfgs[i]; if (!c) return "na"; const v = judgeStig(r, c);
        if (v.cell === "fail") failing.push({ device: d.name, lines: v.lines, fix: r.fix.split("\n") }); else if (v.cell === "manual") manual.push({ device: d.name, lines: v.lines }); return v.cell; });
      return { control: { id: r.id, title: r.title, checks: `${r.checks} · CAT ${"I".repeat(r.cat)} · ${r.vuln}`, map: { stig: r.id }, rules: [], weak: [] }, code: r.id.replace("CISC-", ""), cells, failing, manual }; });
  } else rows = CONTROLS.filter(c => c.map[framework]).map(c => { const failing: ControlResult["failing"] = [];
    const cells = devices.map(d => { const j = judge(c, d, now); if (j.cell === "fail") failing.push({ device: d.name, lines: j.lines, fix: j.fix }); return j.cell; });
    return { control: c, code: c.map[framework] as string, cells, failing }; });
  const all = rows.flatMap(r => r.cells).filter(x => x === "pass" || x === "fail"), passed = all.filter(x => x === "pass").length;
  return { rows, score: all.length ? Math.round(100 * passed / all.length) : null, passed, total: all.length };
}

const esc = (s: unknown) => String(s ?? "").replace(/"/g, '""');
// The report as CSV: one line per control and device.
export function reportCsv(framework: FrameworkId, devices: DeviceRow[], own = "", now = Date.now()): string {
  const a = assess(framework, devices, own, now), out = ["framework,control,title,device,result,detail"], fw = (FRAMEWORKS.find(f => f.id === framework) || { name: framework }).name;
  for (const r of a.rows) r.cells.forEach((cell, i) => { const f = [...r.failing, ...(r.manual || [])].find(x => x.device === devices[i].name);
    out.push([fw, r.code, r.control.title, devices[i].name, cell, f ? f.lines.join("; ") : ""].map(v => `"${esc(v)}"`).join(",")); });
  return out.join("\n");
}
