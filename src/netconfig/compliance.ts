// Compliance rules for saved configs (the plan's Phase 2, 6 Dec 2026): a small hardening check in the spirit of the
// CIS benchmarks and DISA STIGs for network devices (management over SSH only, encrypted passwords, logging, time,
// idle timeouts, no default SNMP communities, no plain web management). Each rule looks at the config text only, so it
// works on any kept backup without reaching the device. Your own rules: "must have" or "must not have" a line.
export type Result = "pass" | "fail" | "na";
export type Rule = { id: string; title: string; why: string; fix: string; sev: "high" | "medium" | "low"; vendors: string[]; test: (t: string) => Result };

const has = (t: string, re: RegExp) => re.test(t);
const pass = (ok: boolean): Result => ok ? "pass" : "fail";
const IOS = ["ios", "cbs"];

export const RULES: Rule[] = [
  // Cisco IOS / IOS-XE
  { id: "ios-ssh-v2", title: "SSH version 2 only", sev: "high", vendors: IOS, why: "SSH version 1 has known weaknesses.", fix: "ip ssh version 2",
    test: (t) => pass(has(t, /^ip ssh version 2\b/m) || /^ip ssh server algorithm/m.test(t)) },
  { id: "ios-no-telnet", title: "No Telnet to the device (VTY lines take SSH only)", sev: "high", vendors: IOS, why: "Telnet sends passwords in clear text.", fix: "line vty 0 15\n transport input ssh",
    test: (t) => { const vty = t.split(/^line vty/m).slice(1).map(b => b.split(/^\S/m)[0]); if (!vty.length) return "na"; return pass(vty.every(b => /transport input ssh\s*$/m.test(b) && !/telnet|transport input all/.test(b))); } },
  { id: "ios-enable-secret", title: "Enable secret, not enable password", sev: "high", vendors: IOS, why: "\"enable password\" is stored weakly; \"enable secret\" is hashed.", fix: "no enable password\nenable algorithm-type scrypt secret <password>",
    test: (t) => pass(has(t, /^enable secret /m) && !has(t, /^enable password /m)) },
  { id: "ios-pw-encryption", title: "Service password-encryption", sev: "medium", vendors: IOS, why: "Hides type-0 passwords in the config.", fix: "service password-encryption",
    test: (t) => pass(has(t, /^service password-encryption/m)) },
  { id: "ios-no-type0", title: "No user passwords in clear text", sev: "high", vendors: IOS, why: "\"username … password 0\" or \"password\" lines keep weak passwords.", fix: "username <name> privilege 15 algorithm-type scrypt secret <password>",
    test: (t) => pass(!has(t, /^username \S+( privilege \d+)? password (0 )?\S/m)) },
  { id: "ios-exec-timeout", title: "Idle sessions time out", sev: "medium", vendors: IOS, why: "\"exec-timeout 0 0\" leaves a console or SSH session open for ever.", fix: "line vty 0 15\n exec-timeout 10 0",
    test: (t) => pass(!has(t, /exec-timeout 0( 0)?\s*$/m)) },
  { id: "ios-no-http", title: "No plain HTTP management", sev: "medium", vendors: IOS, why: "The web interface over HTTP sends passwords in clear text.", fix: "no ip http server",
    test: (t) => pass(!has(t, /^ip http server/m)) },
  { id: "ios-aaa", title: "AAA is on", sev: "medium", vendors: IOS, why: "AAA gives per-user sign-in and accounting.", fix: "aaa new-model",
    test: (t) => pass(has(t, /^aaa new-model/m)) },
  { id: "ios-logging", title: "Logs go to a syslog server", sev: "medium", vendors: IOS, why: "Logs kept only on the device are lost on reboot.", fix: "logging host <syslog server>",
    test: (t) => pass(has(t, /^logging (host )?\d+\.\d+\.\d+\.\d+/m)) },
  { id: "ios-ntp", title: "Time from an NTP server", sev: "low", vendors: IOS, why: "Logs need the right time to be useful.", fix: "ntp server <server>",
    test: (t) => pass(has(t, /^ntp server /m)) },
  { id: "ios-banner", title: "Login banner", sev: "low", vendors: IOS, why: "A warning banner is required by most policies.", fix: "banner login ^Authorised access only^",
    test: (t) => pass(has(t, /^banner (login|motd)/m)) },
  { id: "ios-snmp", title: "No default SNMP community", sev: "high", vendors: [...IOS, "aoss", "comware", "huawei"], why: "\"public\" and \"private\" are the first names an attacker tries.", fix: "no snmp-server community public\nno snmp-server community private",
    test: (t) => pass(!has(t, /snmp(-server| community| sys-info)?.*community\s+(public|private)\b/im) && !has(t, /snmp-agent community \S+ (public|private)\b/im)) },
  // Aruba CX
  { id: "cx-ssh", title: "SSH server on, Telnet off", sev: "high", vendors: ["aruba"], why: "Telnet sends passwords in clear text.", fix: "ssh server vrf mgmt\nno telnet-server",
    test: (t) => pass(has(t, /^ssh server vrf/m) && !has(t, /^telnet-server/m)) },
  { id: "cx-logging", title: "Logs go to a syslog server", sev: "medium", vendors: ["aruba"], why: "Logs kept only on the switch are lost on reboot.", fix: "logging <server> vrf mgmt", test: (t) => pass(has(t, /^logging \d+\.\d+\.\d+\.\d+/m)) },
  { id: "cx-ntp", title: "Time from an NTP server", sev: "low", vendors: ["aruba"], why: "Logs need the right time.", fix: "ntp server <server>", test: (t) => pass(has(t, /^ntp server /m)) },
  // Aruba AOS-S (ProCurve)
  { id: "aoss-telnet", title: "Telnet off", sev: "high", vendors: ["aoss"], why: "Telnet sends passwords in clear text.", fix: "no telnet-server", test: (t) => pass(has(t, /^no telnet-server/m)) },
  { id: "aoss-web", title: "No plain HTTP management", sev: "medium", vendors: ["aoss"], why: "The web interface over HTTP sends passwords in clear text.", fix: "no web-management plaintext", test: (t) => pass(has(t, /^no web-management( plaintext)?/m) || has(t, /web-management ssl/m)) },
  // Juniper
  { id: "junos-telnet", title: "No Telnet service", sev: "high", vendors: ["junos"], why: "Telnet sends passwords in clear text.", fix: "delete system services telnet", test: (t) => pass(!has(t, /system services telnet/m) && !has(t, /^\s*telnet;/m)) },
  { id: "junos-root-ssh", title: "Root can't sign in over SSH", sev: "high", vendors: ["junos"], why: "Every admin should have their own account.", fix: "set system services ssh root-login deny", test: (t) => pass(has(t, /root-login deny/m)) },
  { id: "junos-syslog", title: "Logs go to a syslog server", sev: "medium", vendors: ["junos"], why: "Logs kept only on the device are lost.", fix: "set system syslog host <server> any notice", test: (t) => pass(has(t, /syslog host \S+/m) || has(t, /syslog \{[\s\S]*host /m)) },
  { id: "junos-ntp", title: "Time from an NTP server", sev: "low", vendors: ["junos"], why: "Logs need the right time.", fix: "set system ntp server <server>", test: (t) => pass(has(t, /ntp server \S+/m) || has(t, /ntp \{[\s\S]*server /m)) },
  // FortiGate
  { id: "forti-admin-https", title: "Admin access over HTTPS and SSH only", sev: "high", vendors: ["fortios"], why: "HTTP and Telnet admin send passwords in clear text.", fix: "config system interface\n edit <port>\n  set allowaccess ping https ssh",
    test: (t) => { const a = t.match(/set allowaccess .*/g); if (!a) return "na"; return pass(a.every(l => !/\b(http|telnet)\b/.test(l))); } },
  { id: "forti-timeout", title: "Admin sessions time out", sev: "medium", vendors: ["fortios"], why: "Long idle admin sessions can be taken over.", fix: "config system global\n set admintimeout 10",
    test: (t) => { const m = t.match(/set admintimeout (\d+)/); return pass(!m || +m[1] <= 15); } },
  // MikroTik
  { id: "mt-telnet", title: "Telnet, FTP and plain web off", sev: "high", vendors: ["mikrotik"], why: "These services send passwords in clear text.", fix: "/ip service disable telnet,ftp,www",
    test: (t) => { const sv = t.match(/\/ip service[\s\S]*?(?=^\/)/m); if (!sv) return "na"; return pass(["telnet", "ftp", "www"].every(s => new RegExp(`set ${s} disabled=yes`).test(sv[0]))); } },
];

// Your own rules, one per line: "must: <regex>" or "never: <regex>" (case-insensitive, a line of the config).
export function customRules(text: string): Rule[] {
  return String(text || "").split(/\r?\n/).map(l => l.trim()).filter(Boolean).flatMap((l, i) => {
    const m = l.match(/^(must|never)\s*:\s*(.+)$/i); if (!m) return [];
    let re: RegExp; try { re = new RegExp(m[2], "im"); } catch (e) { return []; }
    const must = m[1].toLowerCase() === "must";
    return [{ id: `custom-${i}`, title: `${must ? "Must have" : "Must not have"}: ${m[2]}`, sev: "medium", vendors: ["*"], why: "Your own rule.", fix: must ? m[2] : `remove the lines matching ${m[2]}`,
      test: (t: string) => pass(must ? re.test(t) : !re.test(t)) } as Rule];
  });
}

export function check(text: string, vendor: string, extra: Rule[] = []) {
  const rules = [...RULES.filter(r => r.vendors.includes(vendor)), ...extra];
  const rows = rules.map(r => { let res: Result = "na"; try { res = r.test(text); } catch (e) {} return { rule: r, res }; });
  const applicable = rows.filter(r => r.res !== "na"), passed = applicable.filter(r => r.res === "pass").length;
  return { rows, passed, total: applicable.length, score: applicable.length ? Math.round(100 * passed / applicable.length) : null };
}

// What changed between two versions: lines added and removed (ignoring order-free blank lines).
export function drift(a: string, b: string) {
  const A = new Set(String(a || "").split("\n").map(l => l.trimEnd()).filter(Boolean)), B = new Set(String(b || "").split("\n").map(l => l.trimEnd()).filter(Boolean));
  let added = 0, removed = 0; for (const l of B) if (!A.has(l)) added++; for (const l of A) if (!B.has(l)) removed++;
  return { added, removed };
}
