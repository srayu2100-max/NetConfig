// XML and JSON as people read them, for the Device APIs tool (24 Dec 2026).
export function pretty(xml: string): string { const out: string[] = []; let d = 0; const parts = String(xml || "").replace(/>\s+</g, "><").trim().match(/<[^>]+>|[^<]+/g) || [];
  for (let i = 0; i < parts.length; i++) { const p = parts[i], pad = "  ".repeat(Math.max(0, d));
    if (/^<\//.test(p)) { d--; out.push("  ".repeat(Math.max(0, d)) + p); }
    else if (/^<[^!?]/.test(p) && !/\/>$/.test(p)) { if (parts[i + 1] && !/^</.test(parts[i + 1]) && /^<\//.test(parts[i + 2] || "")) { out.push(pad + p + parts[i + 1] + parts[i + 2]); i += 2; } else if (/^<\//.test(parts[i + 1] || "")) { out.push(pad + p + parts[i + 1]); i++; } else { out.push(pad + p); d++; } }
    else out.push(pad + p); } return out.join("\n"); }
// Values of elements and fields that hold a secret, for the audit log.
const SECRET = "[\\w.:-]*(?:password|passwd|secret|community|psk|private-key|auth-key|priv-key|shared-key|key-string|md5|sha)[\\w.-]*";
export const hideValues = (t: string) => String(t || "").replace(new RegExp(`(<(${SECRET})(?:\\s[^>]*)?>)[^<]+(</)`, "gi"), "$1<hidden>$3").replace(new RegExp(`("${SECRET}"\\s*:\\s*)"[^"]*"`, "gi"), '$1"<hidden>"');
// The changed lines with three lines around them, from diff()'s parts.
export type DLine = { k: "+" | "-" | " " | "…"; t: string };
export function around(parts: { value: string; added?: boolean; removed?: boolean }[], n = 3): DLine[] { const all: DLine[] = parts.flatMap(p => p.value.replace(/\n$/, "").split("\n").map(t => ({ k: p.added ? "+" : p.removed ? "-" : " ", t }) as DLine)), keep = new Set<number>();
  all.forEach((l, i) => { if (l.k !== " ") for (let j = i - n; j <= i + n; j++) keep.add(j); }); const out: DLine[] = []; let gap = false; all.forEach((l, i) => { if (keep.has(i)) { out.push(l); gap = false; } else if (!gap) { out.push({ k: "…", t: "" }); gap = true; } }); return out; }
