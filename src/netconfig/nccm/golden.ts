// Golden config and drift (NCCM plan, Phase 2): a template rendered with the device's values is the config the device
// should have. compareGolden() checks the device's newest backup against it, section by section: lines the template
// has that the device lacks are missing; lines inside a section the template defines that the template doesn't have
// are extra. Sections the template doesn't mention are left alone, so a template can cover only part of a config.
// The fix lines add what is missing and take out what is extra (no … / undo … / delete …).
import { blocks } from "../cfgtools";
import { quiet } from "./quiet";

const NEG: Record<string, string> = { ios: "no", cbs: "no", aruba: "no", aoss: "no", comware: "undo", huawei: "undo" };
const SKIP = /^(!.*|#.*|end|return|exit|\s*)$/i;
export type Drift = { missing: { section: string | null; line: string }[]; extra: { section: string; line: string }[]; allowed: number; fix: string[]; same: number; checked: number; message: string };

// allow: lines (regular expressions) that may differ and are not counted.
export function compareGolden(vendor: string, intended: string, running: string, allow: string[] = []): Drift {
  const v = vendor || "ios", okRe = allow.map(a => { try { return new RegExp(a, "i"); } catch (e) { return null; } }).filter(Boolean) as RegExp[];
  const allowed = (l: string) => okRe.some(re => re.test(l));
  const missing: Drift["missing"] = [], extra: Drift["extra"] = []; let checked = 0, skipped = 0;
  if (v === "junos") {
    const set = (t: string) => new Set(quiet(t).split("\n").map(l => l.trim()).filter(l => /^set /.test(l)));
    const I = set(intended), R = set(running);
    if (!I.size) return { missing, extra, allowed: 0, fix: [], same: 100, checked: 0, message: "Write the Junos golden config in set form (set system …)." };
    // A set line's "section" is everything up to its last word, so extra lines are only counted under paths the template uses.
    const paths = new Set([...I].map(l => l.split(" ").slice(0, -1).join(" ")));
    for (const l of I) { checked++; if (!R.has(l)) { if (allowed(l)) skipped++; else missing.push({ section: null, line: l }); } }
    for (const l of R) if (!I.has(l) && paths.has(l.split(" ").slice(0, -1).join(" "))) { if (allowed(l)) skipped++; else extra.push({ section: "", line: l }); }
    const fix = [...extra.map(x => `delete ${x.line.slice(4)}`), ...missing.map(x => x.line)];
    return { missing, extra, allowed: skipped, fix, same: checked ? Math.round(100 * (checked - missing.length) / (checked + extra.length)) : 100, checked, message: "" };
  }
  const I = blocks(quiet(intended)), R = blocks(quiet(running)), neg = NEG[v] || "no", fix: string[] = [];
  for (const [k, b] of I) { if (SKIP.test(b.line)) continue;
    const r = R.get(k); checked++;
    if (!r) { if (allowed(b.line)) { skipped++; continue; } missing.push({ section: null, line: b.line }); b.kids.forEach(kid => { checked++; missing.push({ section: b.line, line: kid }); }); fix.push(b.line, ...b.kids.map(x => ` ${x}`)); continue; }
    const add = b.kids.filter(x => !r.kids.includes(x)), drop = b.kids.length ? r.kids.filter(x => !b.kids.includes(x)) : [];
    checked += b.kids.length;
    const add2 = add.filter(x => allowed(x) ? (skipped++, false) : true), drop2 = drop.filter(x => allowed(x) ? (skipped++, false) : true);
    add2.forEach(x => missing.push({ section: b.line, line: x })); drop2.forEach(x => extra.push({ section: b.line, line: x }));
    if (add2.length || drop2.length) fix.push(b.line, ...drop2.map(x => ` ${x.startsWith(`${neg} `) ? x.slice(neg.length + 1) : `${neg} ${x}`}`), ...add2.map(x => ` ${x}`));
  }
  const bad = missing.length + extra.length;
  return { missing, extra, allowed: skipped, fix, same: checked ? Math.max(0, Math.round(100 * (checked - bad) / checked)) : 100, checked, message: "" };
}
