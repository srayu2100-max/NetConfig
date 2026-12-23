// Safe change (NCCM plan, Phase 2): the commands a change is sent with, per vendor, so a device that stops answering
// goes back by itself. Where the device has its own timer it is used (Junos "commit confirmed", Cisco IOS-XE
// "configure terminal revert timer", which needs "archive path" set). Elsewhere NetConfig keeps the backup it took first
// and, if the check after the change fails while the session still answers, sends the lines that undo the change.
export type Plan = { vendor: string; timer: boolean; open: string[]; body: string[]; close: string[]; confirm: string[]; revertNow: string[]; save: string; check: string[]; note: string };

const CLI: Record<string, { open: string; close: string; save: string; check: string[] }> = {
  ios: { open: "configure terminal", close: "end", save: "write memory", check: ["show ip interface brief"] },
  cbs: { open: "configure terminal", close: "end", save: "write memory", check: ["show ip interface brief"] },
  aruba: { open: "configure terminal", close: "end", save: "write memory", check: ["show ip interface brief"] },
  aoss: { open: "configure terminal", close: "end", save: "write memory", check: ["show ip"] },
  comware: { open: "system-view", close: "return", save: "save force", check: ["display ip interface brief"] },
  huawei: { open: "system-view", close: "return", save: "save\ny", check: ["display ip interface brief"] },
  junos: { open: "configure", close: "", save: "", check: ["show interfaces terse"] },
  fortios: { open: "", close: "", save: "", check: ["get system interface physical"] },
  mikrotik: { open: "", close: "", save: "", check: ["/ip address print"] },
};
const strip = (lines: string[], v: string) => lines.map(l => l.replace(/\s+$/, "")).filter(l => l.trim() && !/^\s*(!|#)\s?/.test(l))
  .filter(l => !(CLI[v] && [CLI[v].open, CLI[v].close].includes(l.trim())) && !/^(configure( terminal)?|conf t|end|commit( and-quit)?|exit|system-view|return)$/i.test(l.trim()));

export function plan(vendor: string, change: string | string[], minutes = 5, check?: string[]): Plan {
  const v = CLI[vendor] ? vendor : "ios", c = CLI[v], body = strip(Array.isArray(change) ? change : String(change || "").split("\n"), v), m = Math.max(1, Math.min(120, Math.round(minutes || 5)));
  const chk = check && check.filter(x => x.trim()).length ? check.filter(x => x.trim()) : c.check;
  if (v === "junos") return { vendor: v, timer: true, open: ["configure"], body, close: [`commit confirmed ${m}`], confirm: ["commit and-quit"], revertNow: ["rollback 1", "commit and-quit"], save: "", check: chk,
    note: `Junos commits with "commit confirmed ${m}": if NetConfig doesn't confirm within ${m} minutes, the device rolls back by itself.` };
  if (v === "ios") return { vendor: v, timer: true, open: [`configure terminal revert timer ${m}`], body, close: ["end"], confirm: ["configure confirm"], revertNow: ["configure revert now"], save: c.save, check: chk,
    note: `IOS-XE starts a ${m}-minute revert timer ("archive path" must be set on the device): without "configure confirm" it goes back by itself.` };
  return { vendor: v, timer: false, open: c.open ? [c.open] : [], body, close: c.close ? [c.close] : [], confirm: [], revertNow: [], save: c.save, check: chk,
    note: "This device has no revert timer: NetConfig backs it up first and, if the check fails while the session still answers, sends the lines that undo the change." };
}

// Every line in the order it is sent, for the dry run.
export const script = (p: Plan) => [...p.open, ...p.body, ...p.close, "! check:", ...p.check.map(x => `!   ${x}`), "! if the check passes:", ...p.confirm, ...(p.save ? p.save.split("\n") : [])];

// The order devices are changed in: the canary alone, then the rest in groups of `batch`.
export function waves<T>(items: T[], canary: T | null, batch = 1): T[][] {
  const rest = items.filter(x => x !== canary), out: T[][] = canary != null && items.includes(canary) ? [[canary]] : [], n = Math.max(1, Math.floor(batch || 1));
  for (let i = 0; i < rest.length; i += n) out.push(rest.slice(i, i + n)); return out;
}
