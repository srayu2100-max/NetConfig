// Which connected sessions a command goes to (the market report's Nice 31, SecureCRT's command window): this one, the ones
// on screen, a workspace, a saved group, the broadcast sessions or all. Used by the broadcast bar, Snippets and Scripts.
import { useState } from "react";
import { Save, Trash2 } from "lucide-react";
import { useCol, newId, put, del } from "../suite/data";
import { P, btnSm as btn } from "./theme";

export const GROUPS = "netconfig/d/sendgroups";
type Live = [string, any][];
// ctx: cur (the open tab), screen (the tabs shown, two when split), chosen (the broadcast's), wsOf(tab key: the names of its workspaces), groups.
export function targetKeys(to: string, live: Live, ctx: any): string[] {
  const keys = live.map(([k]) => k);
  if (to === "all") return keys;
  if (to === "none") return [];
  if (to === "group") return keys.filter((k) => ctx.chosen.has(k));
  if (to === "screen") return keys.filter((k) => ctx.screen.includes(k));
  if (to.startsWith("f:")) return keys.filter((k) => ctx.wsOf(k).includes(to.slice(2)));
  if (to.startsWith("g:")) { const g = (ctx.groups || []).find((x) => x.id === to.slice(2)); return keys.filter((k) => !!g && (g.keys || []).includes(k)); }
  return keys.filter((k) => k === ctx.cur);
}
export const useGroups = () => ((useCol(GROUPS) || []) as any[]).slice().sort((a, b) => String(a.name).localeCompare(String(b.name)));
const spacesOf = (live: Live, ctx: any) => [...new Set<string>(live.flatMap(([k]) => ctx.wsOf(k)))].sort();
// The workspaces and saved groups, for a <select>; each says how many of its sessions are connected.
export const TargetOptions = ({ live, ctx }: { live: Live; ctx: any }) => { const n = (to) => targetKeys(to, live, ctx).length, F = spacesOf(live, ctx); return <>
  {F.length > 0 && <optgroup label="Workspace">{F.map((f) => <option key={f} value={`f:${f}`}>{f} ({n(`f:${f}`)})</option>)}</optgroup>}
  {ctx.groups.length > 0 && <optgroup label="Saved group">{ctx.groups.map((g) => <option key={g.id} value={`g:${g.id}`}>{g.name} ({n(`g:${g.id}`)} connected)</option>)}</optgroup>}</>; };

// Quick choices beside a list of tick boxes: all, none, on screen, a workspace or a saved group; Save group keeps the ticked ones.
export function QuickPick({ live, ctx, keys, setKeys, setNote }: { live: Live; ctx: any; keys: Set<string>; setKeys: (k: Set<string>) => void; setNote: (t: string) => void }) {
  const [name, setName] = useState<string | null>(null), [sure, setSure] = useState(false);
  const pick = (to) => { const k = targetKeys(to, live, ctx); setKeys(new Set(k)); if (!k.length && to !== "none") setNote("None of those sessions is connected."); };
  // Only a saved session can be in a group: a quick connection has nothing to find it by next time.
  const ticked = live.map(([k]) => k).filter((k) => keys.has(k)), saved = ticked.filter(ctx.isSaved), same = ctx.groups.find((g) => saved.length > 0 && saved.length === ticked.length && targetKeys(`g:${g.id}`, live, ctx).join() === ticked.join());
  const save = async () => { const n = (name || "").trim().slice(0, 40); if (!n) return; const old = ctx.groups.find((g) => g.name.toLowerCase() === n.toLowerCase());
    await put(GROUPS, old ? old.id : newId(), { name: n, keys: saved }, `NetConfig session group ${n}`); setName(null); setNote(`Group ${n} ${old ? "changed" : "saved"}: ${saved.length} session${saved.length === 1 ? "" : "s"}${ticked.length - saved.length ? `. ${ticked.length - saved.length} left out, not a saved session` : ""}.`); };
  return <span className="inline-flex flex-wrap items-center gap-1" data-quickpick>
    {[["all", "All"], ["none", "None"], ["screen", "On screen"]].map(([k, l]) => <button key={k} type="button" data-pick={k} className={btn} onClick={() => pick(k)}>{l}</button>)}
    {(spacesOf(live, ctx).length > 0 || ctx.groups.length > 0) && <select aria-label="Choose a workspace or group" className="nc2-in h-6 rounded px-1 text-[11px]" value="" onChange={(e) => e.target.value && pick(e.target.value)}><option value="">Workspace or group…</option><TargetOptions live={live} ctx={ctx} /></select>}
    {name === null ? saved.length > 0 && !same && <button type="button" data-groupnew className={btn} title="Keep the ticked sessions as a group" onClick={() => setName("")}><Save className="w-3 h-3" />Save group</button>
      : <form className="inline-flex gap-1" onSubmit={(e) => { e.preventDefault(); save(); }}><input autoFocus aria-label="Group name" className="nc2-in h-6 w-28 rounded px-1.5 text-[11px]" placeholder="Floor switches" value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); setName(null); } }} /><button type="submit" data-groupsave className={btn} disabled={!name.trim()}>Save</button></form>}
    {same && <button type="button" data-groupdel className={btn} onBlur={() => setSure(false)} onClick={async () => { if (!sure) return setSure(true); setSure(false); await del(GROUPS, same.id, `NetConfig session group ${same.name}`); setNote(`Group ${same.name} deleted. Its sessions are still there.`); }} style={{ color: sure ? "#fca5a5" : P.muted }}><Trash2 className="w-3 h-3" />{sure ? `Delete group ${same.name}?` : same.name}</button>}
  </span>;
}
