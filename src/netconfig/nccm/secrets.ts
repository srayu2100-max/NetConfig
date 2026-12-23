// Secrets in saved configs (NCCM plan, Phase 1): hide them before a config is shown, compared, exported or sent to the
// AI, and find the weak ones (Cisco type 7 and type 5, "enable password", SNMP v1/v2c communities, Telnet, SSH v1 and
// old ciphers, Junos $9$ and MD5 hashes, MikroTik passwords in clear) for the security list. Text only, so it works on
// any kept backup without reaching the device.
export const HIDDEN = "<hidden>";

// Each pattern keeps group 1 (what comes before the secret) and replaces group 2 (the secret). Multiline, one line each.
const LINE_SECRETS: RegExp[] = [
  // Cisco IOS, IOS-XE, NX-OS, ASA, CBS
  /^(\s*enable (?:secret|password)(?: level \d+)?(?: \d+)? )(\S+)/gm,
  /^(\s*username \S+.*?\b(?:secret|password)(?: \d+)? )(\S+)/gm,
  /^(\s*password(?: \d+)? )(?!(?:manager|operator|cipher|irreversible-cipher|simple|hash)\b)(\S+)/gm,
  /^(\s*snmp-server community )(\S+)/gm,
  /^(\s*snmp-server user \S+ \S+ v3 auth \S+ )(\S+)/gm,
  /^(\s*snmp-server user .*? priv (?:\S+ )?(?:\d+ )?)(\S+)/gm,
  /^(\s*(?:tacacs-server|radius-server) key(?: \d+)? )(\S+)/gm,
  /^(\s*(?:server-private \S+ )?key(?: \d+)? )(\S+)$/gm,
  /^(\s*key-string(?: \d+)? )(\S+)/gm,
  /^(\s*crypto isakmp key(?: \d+)? )(\S+)/gm,
  /^(\s*pre-shared-key(?: (?:local|remote))?(?: \d+)? )(\S+)/gm,
  /^(\s*ip ospf authentication-key(?: \d+)? )(\S+)/gm,
  /^(\s*ip ospf message-digest-key \d+ md5(?: \d+)? )(\S+)/gm,
  /^(\s*neighbor \S+ password(?: \d+)? )(\S+)/gm,
  /^(\s*ppp (?:chap|pap) (?:password|sent-username \S+ password)(?: \d+)? )(\S+)/gm,
  /^(\s*wpa-psk (?:ascii|hex)(?: \d+)? )(\S+)/gm,
  /^(\s*standby \d+ authentication(?: md5 key-string)?(?: \d+)? )(\S+)/gm,
  // Aruba / HPE (AOS-S, AOS-CX)
  /^(\s*password (?:manager|operator)(?: user-name \S+)?(?: (?:sha1|plaintext))? )(\S+)/gm,
  /^(\s*user \S+ group \S+ password (?:ciphertext|plaintext) )(\S+)/gm,
  /^(\s*snmp-server community )("[^"]*"|\S+)/gm,
  // Huawei / H3C
  /^(\s*(?:local-user \S+ )?password (?:cipher|irreversible-cipher|simple|hash) )(\S+)/gm,
  /^(\s*snmp-agent community (?:read|write)(?: cipher)? )(\S+)/gm,
  // Junos (set and curly-brace styles)
  /((?:encrypted-password|authentication-key|secret|key|pre-shared-key (?:ascii-text|hexadecimal)) )("[^"]*"|[^\s;"]+)(?=;|\s*##|\s*$)/gm,
  /^(\s*set snmp community )(\S+)/gm,
  /^(\s*community )(\S+)( \{)$/gm,
  // FortiOS
  /^(\s*set (?:password|passwd|psksecret|secondary-secret|secret|key|auth-pwd|priv-pwd|sae-password|passphrase) )((?:ENC )?\S+)/gm,
  // MikroTik
  /(\b(?:password|authentication-key|wpa-pre-shared-key|wpa2-pre-shared-key|secret|passphrase)=)("[^"]*"|\S+)/gm,
];
const PEM = /-----BEGIN ([A-Z0-9 ]*PRIVATE KEY)-----[\s\S]*?-----END \1-----/g;

// The config with every secret replaced by <hidden>, and how many were hidden.
export function hideSecrets(text: string): { text: string; count: number } {
  let count = 0, t = String(text || "");
  t = t.replace(PEM, (m, kind) => { if (m.includes(`\n${HIDDEN}\n`)) return m; count++; return `-----BEGIN ${kind}-----\n${HIDDEN}\n-----END ${kind}-----`; });
  for (const re of LINE_SECRETS) t = t.replace(re, (m: string, ...a: unknown[]) => {
    const [pre, secret, post = ""] = a.slice(0, -2) as string[];
    if (!secret || secret === HIDDEN || secret === `"${HIDDEN}"`) return m; count++; return `${pre}${HIDDEN}${post || ""}`; });
  return { text: t, count };
}

export type Finding = { id: string; sev: "high" | "medium" | "low"; title: string; why: string; fix: string; line: number; text: string };
type Check = { id: string; sev: Finding["sev"]; title: string; why: string; fix: string; re: RegExp; skip?: RegExp };

const CHECKS: Check[] = [
  { id: "cisco-type7", sev: "high", title: "Cisco type 7 password", re: /\b(?:password|key|key-string) 7 \S+/,
    why: "Type 7 is a reversible encoding, not a hash: anyone with the config can read the password.",
    fix: "Use a secret with type 8 or 9, e.g. \"username <name> algorithm-type scrypt secret <password>\"." },
  { id: "cisco-type5", sev: "medium", title: "Cisco type 5 (MD5) secret", re: /\bsecret 5 \$1\$/,
    why: "MD5 hashes are fast to crack.", fix: "Set the secret again with \"algorithm-type scrypt\" (type 9) or \"sha256\" (type 8)." },
  { id: "cisco-enable-password", sev: "high", title: "\"enable password\" instead of \"enable secret\"", re: /^\s*enable password\b/,
    why: "\"enable password\" is stored in clear text or as type 7.", fix: "no enable password\nenable algorithm-type scrypt secret <password>" },
  { id: "cisco-clear-password", sev: "high", title: "Password in clear text", re: /^\s*(?:username \S+.*?\bpassword|password)(?: 0)? (?![0-9] )\S+/,
    skip: /\bpassword (?:5|7|8|9) |password (?:manager|operator)|password (?:cipher|irreversible-cipher|hash)/,
    why: "A type 0 password can be read by anyone who sees the config.", fix: "Use \"secret\" with type 8 or 9, and \"service password-encryption\" for the rest." },
  { id: "snmp-v1v2c", sev: "medium", title: "SNMP v1/v2c community", re: /^\s*(?:snmp-server community|snmp-agent community|set snmp community|community \S+ \{)/,
    why: "Community strings cross the network in clear text and have no user or encryption.",
    fix: "Move to SNMPv3 with auth and priv (SHA and AES), then remove the community." },
  { id: "snmp-v3-noauth", sev: "medium", title: "SNMPv3 without auth or privacy", re: /^\s*snmp-server group \S+ v3 (?:noauth|auth)\b/,
    why: "SNMPv3 is only private with \"priv\".", fix: "snmp-server group <group> v3 priv" },
  { id: "telnet-vty", sev: "high", title: "Telnet allowed on VTY lines", re: /^\s*transport input (?:.*\btelnet\b|all)/,
    why: "Telnet sends the password in clear text.", fix: "line vty 0 15\n transport input ssh" },
  { id: "telnet-service", sev: "high", title: "Telnet service on", re: /^\s*(?:set system services telnet|telnet server enable|telnet-server|set admin-telnet enable|\/ip service set telnet disabled=no)/,
    why: "Telnet sends the password in clear text.", fix: "Turn Telnet off and use SSH." },
  { id: "ssh-v1", sev: "high", title: "SSH version 1 allowed", re: /^\s*(?:ip ssh version 1\b|set system services ssh protocol-version v1)/,
    why: "SSH version 1 has known weaknesses.", fix: "ip ssh version 2" },
  { id: "ssh-weak-algorithms", sev: "medium", title: "Old SSH ciphers, MACs or key exchange", re: /^\s*(?:ip ssh server algorithm|ssh server|set system services ssh|ciphers|macs|key-exchange).*\b(?:3des-cbc|aes\d+-cbc|hmac-md5|hmac-sha1\b|diffie-hellman-group1-sha1|diffie-hellman-group-exchange-sha1)/,
    why: "CBC ciphers, MD5 and SHA-1 MACs and DH group 1 are deprecated.", fix: "Allow only aes-gcm or aes-ctr ciphers, hmac-sha2 MACs and curve25519, ecdh or group14-sha256 and newer key exchange." },
  { id: "junos-type9", sev: "medium", title: "Junos $9$ secret (reversible)", re: /\b(?:secret|key|authentication-key|pre-shared-key ascii-text) "?\$9\$/,
    why: "$9$ strings decode back to the secret, like Cisco type 7.", fix: "Use keys only where needed and keep configs with $9$ secrets out of shared places." },
  { id: "junos-md5", sev: "medium", title: "Junos MD5 password hash", re: /\bencrypted-password "?\$1\$/,
    why: "MD5 hashes are fast to crack.", fix: "Set the password again; Junos then stores it as SHA-512 ($6$)." },
  { id: "mikrotik-clear", sev: "high", title: "Password in clear text (MikroTik export)", re: /\b(?:password|wpa2?-pre-shared-key|secret)=(?!""|\s|$)\S/,
    why: "\"/export show-sensitive\" puts passwords in the file as clear text.", fix: "Back up with plain \"/export\" (sensitive values hidden), or keep the file encrypted." },
  { id: "private-key", sev: "high", title: "Private key in the config", re: /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----/,
    why: "Anyone with the config has the key.", fix: "Keep keys out of saved configs, or keep the backup encrypted." },
];

// Every weak secret or clear-text login found, with its line number (1 is the first line), most severe first.
export function weakCrypto(text: string): Finding[] {
  const out: Finding[] = [], lines = String(text || "").split(/\r?\n/);
  lines.forEach((l, i) => { for (const c of CHECKS) if (c.re.test(l) && !(c.skip && c.skip.test(l)))
    out.push({ id: c.id, sev: c.sev, title: c.title, why: c.why, fix: c.fix, line: i + 1, text: hideSecrets(l).text.trim() }); });
  const rank = { high: 0, medium: 1, low: 2 };
  return out.sort((a, b) => rank[a.sev] - rank[b.sev] || a.line - b.line);
}

// A note kept beside a finding you can't fix yet: the workaround in place and the date it will be fixed.
export type Waiver = { device: string; id: string; control: string; until: string; by?: string; at?: string };
export const waived = (f: Finding, device: string, list: Waiver[] = [], now = new Date()) =>
  list.find(w => w.device === device && w.id === f.id && (!w.until || new Date(w.until) >= new Date(now.toDateString()))) || null;
