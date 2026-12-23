// Config versions read by a scheduled backup (electron/cfgbackup.js) are kept here with the others in
// netconfig/d/configs, then the job's retention is applied: only the newest `keep` versions of that device stay.
// The desktop app holds them in its inbox until this is done, so a version read while the window was closed isn't lost.
import { put, del } from "../suite/data";
import { allRecords } from "../lib/store";
import { desktop } from "../lib/desktop";
import { COL } from "./shared";

const configsOf = (device: string) => Object.entries(allRecords()).filter(([k, v]: any) => k.startsWith(`${COL.configs}/`) && v && v.device === device)
  .map(([k, v]: any) => ({ id: k.slice(COL.configs.length + 1), ...v })).sort((a, b) => String(b.at).localeCompare(String(a.at)));

export async function keepScheduled(recs: any[]) {
  const done: string[] = [];
  for (const r of recs || []) {
    if (!r || !r.id || !r.device) continue;
    const vs = configsOf(r.device);
    if (!vs.some((v) => v.id === r.id) && !(vs[0] && vs[0].hash === r.hash)) {
      const { id, keep, job, ...rec } = r; await put(COL.configs, id, rec, `NetConfig scheduled backup`);
    }
    const keepN = Math.max(2, +r.keep || 50), all = configsOf(r.device);
    for (const old of all.slice(keepN)) await del(COL.configs, old.id);
    done.push(r.id);
  }
  const D = desktop(); if (done.length && D && D.cfgInbox) await D.cfgInbox.ack(done).catch(() => {});
  return done.length;
}

// Takes what waits in the inbox now, and each new version as it comes. Answers the function that stops listening.
export function watchScheduled(onKept?: (n: number) => void) {
  const D = desktop(); if (!D || !D.cfgInbox) return () => {};
  let busy = Promise.resolve();
  const take = (recs) => { busy = busy.then(() => keepScheduled(recs)).then((n) => { if (n && onKept) onKept(n); }).catch(() => {}); };
  D.cfgInbox.list().then(take).catch(() => {});
  return D.cfgInbox.onNew((r) => take([r]));
}
