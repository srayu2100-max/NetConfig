// The team folder in the page: reads every member's file through electron/team.js, merges (teammerge.ts), applies what is
// new here and writes this computer's own file.
import { useCallback, useEffect, useRef, useState } from "react";
import { desktop } from "../lib/desktop";
import { allRecords } from "../lib/store";
import { S } from "../lib/live";
import { KINDS, merge, same } from "./teammerge";

export type TeamState = { on: boolean; folder?: string; name?: string; kinds: string[]; sealed?: boolean; last: number; err: string; held: number; members: { name: string; at: number }[]; skipped: number };
const bridge = () => { const d = desktop(); return (d && d.team) || null; };
// Runs while the app is open: at the start, after a change here, when the folder changes, and every minute.
export function useTeam(setNote: (t: string) => void) {
  const [st, setSt] = useState<TeamState>({ on: false, kinds: [], last: 0, err: "", held: 0, members: [], skipped: 0 }), busy = useRef<Promise<void> | null>(null), again = useRef(false), onR = useRef(false);
  const once = async (o: { allowGone?: boolean; back?: boolean }) => {
    const T = bridge(); if (!T || !onR.current) return; const r = await T.read();
    if (!r || !r.ok) { setSt((x) => ({ ...x, err: (r && r.message) || "The team folder couldn't be read." })); return; }
    // From here to the last change nothing waits, so an edit made meanwhile can't be lost.
    const m = merge({ local: allRecords(), mine: r.mine, others: r.others.map((x) => x.recs), kinds: r.kinds, restored: r.restored || o.back, allowGone: o.allowGone, now: Date.now() });
    const seen = { members: r.others.map((x) => ({ name: x.name, at: x.at })), skipped: r.skipped };
    if (m.held.length) { setSt((x) => ({ ...x, ...seen, err: "", held: m.held.length })); return; }
    const ch = Object.entries(m.apply); for (const [p, d] of ch) d ? S.db.doc(p).set(d) : S.db.doc(p).delete();
    if (!r.mine || !same(r.mine, m.out)) { const w = await T.write(m.out); if (!w || !w.ok) { setSt((x) => ({ ...x, ...seen, err: (w && w.message) || "The team folder couldn't be written." })); return; } }
    if (r.restored) await T.done();
    if (m.retargeted.length) setNote(`Someone in the team changed the address of ${m.retargeted.slice(0, 3).join(", ")}${m.retargeted.length > 3 ? ` and ${m.retargeted.length - 3} more` : ""}. Check it, then choose the password from your vault again.`);
    else if (ch.length) setNote(`${ch.length} record${ch.length === 1 ? "" : "s"} updated from the team folder.`);
    setSt((x) => ({ ...x, ...seen, err: "", held: 0, last: Date.now() })); };
  const sync = useCallback((o: { allowGone?: boolean; back?: boolean } = {}): Promise<void> => { if (busy.current) { if (o.allowGone || o.back) return busy.current.then(() => sync(o)); again.current = true; return busy.current; }
    busy.current = once(o).catch((e) => setSt((x) => ({ ...x, err: (e && e.message) || "The team folder couldn't be used." }))).then(() => { busy.current = null; if (again.current) { again.current = false; return sync(); } }); return busy.current; }, []);
  const reload = useCallback(async () => { const T = bridge(); if (!T) return; const s = await T.status(); onR.current = !!(s && s.on); setSt((x) => ({ ...x, last: 0, err: "", held: 0, members: [], ...s, on: onR.current, kinds: (s && s.kinds) || [] })); if (onR.current) await sync(); }, []);
  useEffect(() => { const T = bridge(); if (!T) return; reload(); let t: any = null; const soon = () => { if (!onR.current) return; clearTimeout(t); t = setTimeout(() => sync(), 3000); };
    const cols = KINDS.flatMap(([, , c]) => c).map((c) => S.db.collection(`netconfig/d/${c}`).onSnapshot(soon)), off = T.onChange(() => sync()), iv = setInterval(() => onR.current && sync(), 60000);
    return () => { clearTimeout(t); clearInterval(iv); cols.forEach((f) => f()); off && off(); }; }, []);
  return { st, sync, reload };
}
