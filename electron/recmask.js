// Hides passwords and keys in what a session recording keeps (recording.js), before anything is written to disk.
//
// A terminal sends text in small pieces, often one letter at a time, with colours and cursor moves in between, so a
// secret is rarely in one piece. The text is therefore held back until its line is complete. The line is then laid out
// the way the terminal shows it (backspace, carriage return, colours and cursor moves followed), the secrets are found
// in that, and every character that drew them is taken out, also ones typed and rubbed out again. The first is replaced
// by [hidden], so the length of the secret isn't kept either. The pieces keep their times, so the replay still runs as
// it did.
//
// Two kinds are found: the exact passwords NetConfig used for this session (hide()), wherever they show, and what
// follows the words devices use for secrets (enable secret, snmp-server community, set psksecret, password=…).
// It can't know every secret there is, so the recording is encrypted as well.
const HIDDEN = "[hidden]";
const AT = "(?:^|[#>$%\\]:]\\s*)\\s*(?:no |set |do )?";   // the start of a line, or just after a prompt
const NUM = "(?:\\s+(?:\\d{1,3}|level \\d+|encrypted|plaintext|ciphertext|cipher|irreversible-cipher|simple|hash|sha1|sha256|sha512|md5|ENC|ascii|hex|ascii-text|hexadecimal|algorithm-type \\S+))*";
const VAL = "(\"[^\"]*\"|'[^']*'|[^\\s;]+)";
const PATTERNS = [
  `${AT}enable\\s+(?:secret|password)${NUM}\\s+${VAL}`,
  `\\b(?:username|user|local-user)\\s+\\S+.*?\\b(?:secret|password)${NUM}\\s+${VAL}`,
  `${AT}(?:password|passwd|secret|psksecret|secondary-secret|auth-pwd|priv-pwd|sae-password|passphrase|key-string)${NUM}\\s+${VAL}`,
  `${AT}key${NUM}\\s+${VAL}\\s*$`,
  `\\bsnmp-(?:server|agent)\\s+community(?:\\s+(?:read|write))?${NUM}\\s+${VAL}`,
  `\\bsnmp\\s+community\\s+${VAL}`,
  `\\bsnmp-server\\s+user\\s+.*?\\bauth\\s+\\S+(?:\\s+\\d+)?\\s+${VAL}`,
  `\\bsnmp-server\\s+user\\s+.*?\\bpriv\\s+(?:(?:aes|des|3des|\\d+)\\s+)*${VAL}`,
  `\\b(?:tacacs|radius)(?:-server)?\\b.*?\\bkey${NUM}\\s+${VAL}`,
  `\\bcrypto\\s+isakmp\\s+key${NUM}\\s+${VAL}`,
  `\\b(?:pre-shared-key|authentication-key|encrypted-password|plain-text-password-value|wpa-psk|psk)(?:\\s+(?:local|remote))?${NUM}\\s+${VAL}`,
  `\\bmessage-digest-key\\s+\\d+\\s+md5${NUM}\\s+${VAL}`,
  `\\bneighbor\\s+\\S+\\s+password${NUM}\\s+${VAL}`,
  `\\bppp\\s+(?:chap|pap)\\s+.*?\\bpassword${NUM}\\s+${VAL}`,
  `\\b(?:standby|vrrp)\\s+\\d+\\s+authentication${NUM}\\s+(?:key-string\\s+)?${VAL}`,
  // name=value and --name value: MikroTik, shells, web tools
  `(?:^|[\\s;&?"'_-])(?:[a-z0-9]+[_-])*(?:password|passwd|secret|token|passphrase|api[_-]?key|access[_-]?key|authentication-key|wpa2?-pre-shared-key|pre-shared-key)\\s*=\\s*${VAL}`,
  `--(?:password|passwd|token|secret|api-key)\\s+${VAL}`,
  `\\bauthorization:\\s*(?:basic|bearer)\\s+${VAL}`,
  `\\b[a-z][a-z0-9+.-]*://[^\\s:/@]+:([^\\s@/]+)@`,
].map((p) => new RegExp(p, "gid"));

// Where the secrets are in a line as shown: [from, to) pairs.
function find(text, secrets) {
  const out = [];
  for (const s of secrets) for (let i = text.indexOf(s); i >= 0; i = text.indexOf(s, i + s.length)) out.push([i, i + s.length]);
  for (const re of PATTERNS) { re.lastIndex = 0; let m; while ((m = re.exec(text))) { if (m.indices[1]) out.push(m.indices[1]); if (m.index === re.lastIndex) re.lastIndex++; } }
  return out;
}

class Masker {
  constructor(secrets = []) { this.secrets = new Set(); this.held = []; this.len = 0; this.pem = false; for (const s of secrets) this.hide(s); }
  // A password NetConfig used: hidden wherever it shows. Shorter than 4 characters would blank out half the screen.
  hide(s) { for (const l of String(s == null ? "" : s).split(/\r?\n/)) if (l.length >= 4) this.secrets.add(l); }

  // Takes a piece [time, text]; answers the pieces that are ready to keep.
  push(t, text) {
    text = String(text); const cut = text.lastIndexOf("\n") + 1, out = [];
    if (cut) { this.held.push([t, text.slice(0, cut)]); out.push(...this.flush()); }
    if (cut < text.length) { this.held.push([t, text.slice(cut)]); this.len += text.length - cut; }
    if (this.len > 32768) out.push(...this.flush());   // a full-screen program that sends no new lines
    return out;
  }
  flush() {
    const ev = this.held; this.held = []; this.len = 0; if (!ev.length) return [];
    const raw = ev.map((e) => e[1]).join(""), gone = new Uint8Array(raw.length);   // 1: taken out, 2: [hidden] goes here
    let at = 0; while (at < raw.length) { let end = raw.indexOf("\n", at); end = end < 0 ? raw.length : end + 1; this._line(raw, at, end, gone); at = end; }
    let p = 0; const out = [];
    for (const [t, s] of ev) { let r = "", from = p; const stop = p + s.length;
      for (; p < stop; p++) if (gone[p]) { r += raw.slice(from, p) + (gone[p] === 2 ? HIDDEN : ""); from = p + 1; }
      r += raw.slice(from, stop); if (r) out.push([t, r]); }
    return out;
  }
  // One line of text, not from a terminal (a command's words): the same rules.
  text(s) { const keep = [this.held, this.len, this.pem]; this.held = []; this.pem = false; this.held.push([0, String(s)]); const r = this.flush().map((e) => e[1]).join(""); [this.held, this.len, this.pem] = keep; return r; }

  _line(raw, from, end, gone) {
    let cells = [], cur = 0, i = from;
    const put = (ch, idx) => { while (cells.length < cur) cells.push({ ch: " ", at: [] }); const c = cells[cur] || (cells[cur] = { ch: " ", at: [] }); c.ch = ch; c.at.push(idx); cur++; };
    const drop = (list) => { const idx = list.flatMap((c) => c.at).sort((a, b) => a - b); if (!idx.length) return; for (const x of idx) if (!gone[x]) gone[x] = 1; gone[idx[0]] = 2; };
    const done = () => { const text = cells.map((c) => c.ch).join("");
      if (/-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----/.test(text)) this.pem = true;
      else if (/-----END [A-Z0-9 ]*PRIVATE KEY-----/.test(text)) this.pem = false;
      else if (this.pem) { if (text.trim()) drop(cells); }
      else { const merged = []; for (const r of find(text, this.secrets).sort((a, b) => a[0] - b[0])) { const l = merged[merged.length - 1]; if (l && r[0] <= l[1]) l[1] = Math.max(l[1], r[1]); else merged.push([...r]); }
        for (const [a, b] of merged) drop(cells.slice(a, b)); }
      cells = []; cur = 0; };
    while (i < end) {
      const ch = raw[i];
      if (ch === "\x1b") {
        const rest = raw.slice(i, Math.min(end, i + 256)); let m;
        if ((m = /^\x1b\[([0-9;?<=>]*)[ -/]*([@-~])/.exec(rest))) { const n = Math.max(1, parseInt(m[1], 10) || 1);
          if (m[2] === "D") cur = Math.max(0, cur - n); else if (m[2] === "C") cur = Math.min(cur + n, 4096); else if (m[2] === "G") cur = Math.min(n - 1, 4096);
          else if ("ABEFHfd".includes(m[2])) done();   // the cursor went to another line
          i += m[0].length; continue; }
        if ((m = /^\x1b[\]P_^][^\x07\x1b]*(?:\x07|\x1b\\)/.exec(rest))) { i += m[0].length; continue; }
        i += Math.min(2, end - i); continue;
      }
      if (ch === "\b") { cur = Math.max(0, cur - 1); if (cells[cur]) cells[cur].at.push(i); }   // a rub-out goes with the letter it rubs out
      else if (ch === "\r") cur = 0;
      else if (ch === "\t") put(" ", i);
      else if (ch >= " " && ch !== "\x7f") put(ch, i);
      i++;
    }
    done();
  }
}

module.exports = { Masker, HIDDEN };
