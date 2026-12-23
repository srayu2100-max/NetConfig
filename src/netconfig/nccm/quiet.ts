// Quieter config diffs (NCCM plan, Phase 1): lines a device rewrites by itself on every "show running-config" (the
// time of the last change, the config size, the NTP clock drift, the ASA checksum, a MikroTik export's date) are not
// changes. quiet() drops them and tidies line ends, so two backups with no real change compare equal.
const NOISE: RegExp[] = [
  /^! Last configuration change at .*/,           // Cisco IOS / IOS-XE
  /^! NVRAM config last updated at .*/,
  /^! No configuration change since last restart.*/,
  /^Building configuration\.\.\.\s*$/,
  /^Current configuration ?: ?\d+ bytes\s*$/,
  /^ntp clock-period \d+\s*$/,
  /^!Time: .*/,                                   // NX-OS
  /^!Running configuration last done at: .*/,
  /^Cryptochecksum:\s*[0-9a-f]+\s*$/i,             // ASA
  /^: Saved\s*$/,
  /^: Written by .* at .*/,
  /^## Last (?:commit|changed): .*/,              // Junos
  /^#conf_file_ver=.*/,                           // FortiOS
  /^#buildno=.*/,
  /^# \w{3}\/\d{2}\/\d{4} \d{2}:\d{2}:\d{2} by RouterOS .*/, // MikroTik /export (RouterOS 6)
  /^# \d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2} by RouterOS .*/,   // MikroTik /export (RouterOS 7)
  /^; .* Configuration Editor; Created on release .*/,       // Aruba AOS-S header
  /^!Version ArubaOS-CX .*/,
  /^Last configuration change: .*/,
];

export const isNoise = (line: string) => NOISE.some(re => re.test(line));

// The config without device-written noise, without trailing spaces and CR, and without blank lines at either end.
export function quiet(text: string): string {
  const L = String(text || "").replace(/\r/g, "").split("\n").map(l => l.replace(/\s+$/, "")).filter(l => !isNoise(l));
  while (L.length && !L[0].trim()) L.shift(); while (L.length && !L[L.length - 1].trim()) L.pop();
  return L.join("\n");
}

// True when the two configs differ only by noise.
export const sameConfig = (a: string, b: string) => quiet(a) === quiet(b);

// Lines added and removed between two versions, ignoring noise. Order kept, so a moved line counts as removed and added.
export function changes(a: string, b: string): { added: string[]; removed: string[] } {
  const A = quiet(a).split("\n"), B = quiet(b).split("\n"), n = A.length, m = B.length;
  // Longest common subsequence, with the common start and end cut off first so big configs with a small change are cheap.
  let s = 0; while (s < n && s < m && A[s] === B[s]) s++;
  let e = 0; while (e < n - s && e < m - s && A[n - 1 - e] === B[m - 1 - e]) e++;
  const a2 = A.slice(s, n - e), b2 = B.slice(s, m - e), added: string[] = [], removed: string[] = [];
  if (a2.length * b2.length > 4e6) { const bs = new Set(b2), as = new Set(a2); // too big for a table: fall back to sets
    return { added: b2.filter(l => !as.has(l) && l.trim()), removed: a2.filter(l => !bs.has(l) && l.trim()) }; }
  const T = Array.from({ length: a2.length + 1 }, () => new Uint32Array(b2.length + 1));
  for (let i = a2.length - 1; i >= 0; i--) for (let j = b2.length - 1; j >= 0; j--)
    T[i][j] = a2[i] === b2[j] ? T[i + 1][j + 1] + 1 : Math.max(T[i + 1][j], T[i][j + 1]);
  let i = 0, j = 0;
  while (i < a2.length && j < b2.length) { if (a2[i] === b2[j]) { i++; j++; } else if (T[i + 1][j] >= T[i][j + 1]) removed.push(a2[i++]); else added.push(b2[j++]); }
  while (i < a2.length) removed.push(a2[i++]); while (j < b2.length) added.push(b2[j++]);
  return { added: added.filter(l => l.trim()), removed: removed.filter(l => l.trim()) };
}
