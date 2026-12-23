// Config versions read by a scheduled backup (electron/cfgbackup.js) are kept here with the others in
// netconfig/d/configs, then the job's retention is applied: only the newest `keep` versions of that device stay.
// The desktop app holds them in its inbox until this is done, so a version read while the window was closed isn't lost.
import { put, del } from "../suite/data";
import { allRecords } from "../lib/store";
import { desktop } from "../lib/desktop";
import { COL, hotelName } from "./shared";

// Config history as a Git repository (electron/cfggit.js): the folder and whether each kept version goes there by itself.
export const GIT_KEY = "netconfig.gitHistory";
export const gitPrefs = (): { folder: string; auto: boolean } => { try { const v = JSON.parse(localStorage.getItem(GIT_KEY) || "{}"); return { folder: String(v.folder || ""), auto: !!v.auto }; } catch (e) { return { folder: "", auto: false }; } };
export const setGitPrefs = (v) => { try { localStorage.setItem(GIT_KEY, JSON.stringify(v)); } catch (e) {} };
// Writes every version not yet in the folder. Answers the desktop app's answer, or null when there is no folder.
export async function gitSync(force = false) {
  const D = desktop(), g = gitPrefs(); if (!D || !D.cfgInbox || !D.cfgInbox.exportGit || !g.folder || (!force && !g.auto)) return null;
  const all = allRecords(), devs = {};
  for (const [k, v] of Object.entries(all) as any) if (k.startsWith(`${COL.devices}/`)) devs[k.slice(COL.devices.length + 1)] = v;
  const versions = Object.entries(all).filter(([k]) => k.startsWith(`${COL.configs}/`)).map(([k, v]: any) => { const d = devs[v.device];
    return { id: k.slice(COL.configs.length + 1), device: v.device, name: d ? d.name : "removed device", site: d && hotelName(d.hotel) !== "My network" ? hotelName(d.hotel) : "", at: v.at, by: v.by || "", text: String(v.text || "") }; });
  return D.cfgInbox.exportGit(g.folder, versions);
}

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
  if (done.length) await gitSync().catch(() => null);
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
