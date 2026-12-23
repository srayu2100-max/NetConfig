// Settings › Your data and Updates (1.0): import and export the sessions, back up everything NetConfig holds into one file, restore it on this or
// another computer, open the folder of copies NetConfig keeps by itself, and the app's version and automatic updates.
// In the desktop app the computer's own Save and Open dialogs are used (electron/main.js store:backup and
// store:restore); opened as a plain page (the tests) the file is downloaded and opened with the page's file picker.
import { useEffect, useRef, useState } from "react";
import { FileInput, FileOutput, DatabaseBackup, ArchiveRestore, FolderOpen, RefreshCw } from "lucide-react";
import { desktop } from "../../lib/desktop";
import { downloads } from "../../lib/files";
import { allRecords, replaceAll, holdSaving, pageSettings, putPageSettings } from "../../lib/store";
import { btn } from "../theme";

const KIND = "netconfig-backup";
const day = () => new Date().toISOString().slice(0, 10);

// Back up all data: answers a line to show.
export async function backupAll(): Promise<string> {
  const d = desktop();
  if (d && d.store && d.store.backup) {
    const r = await d.store.backup(pageSettings());
    return r && r.ok ? `Backed up ${r.records} records to ${r.name}.` : "";
  }
  const data = allRecords(), file = { kind: KIND, v: 1, made: new Date().toISOString(), records: Object.keys(data).length, data, local: pageSettings() };
  const name = await downloads.save({ filename: `NetConfig backup ${day()}.json`, data: new Blob([JSON.stringify(file)], { type: "application/json" }) });
  return name ? `Backed up ${file.records} records to ${name}.` : "";
}

export const canRestore = () => { const d = desktop(); return !!(d && d.store && d.store.restore); };

// Restore from a backup, in the desktop app: the app asks for the file and to confirm, replaces the data, then the
// window reloads with it. Answers a line to show, or "" when the person cancelled.
export async function restoreAll(): Promise<string> {
  const d = desktop();
  if (!(d && d.store && d.store.restore)) return "";
  holdSaving(true);
  const r = await d.store.restore();
  if (!r || !r.ok) { holdSaving(false); return r && r.message ? r.message : ""; }
  putPageSettings(r.local || {});
  setTimeout(() => location.reload(), 50);
  return `Restored ${r.records} records. NetConfig is reloading.`;
}

// The same, opened as a plain page: the file chosen with the page's own file picker.
export async function restoreFromText(text: string): Promise<string> {
  let f: any; try { f = JSON.parse(text); } catch (e) { return "That file isn't a NetConfig backup."; }
  const data = f && f.kind === KIND ? f.data : f;
  if (!data || typeof data !== "object" || Array.isArray(data) || !Object.keys(data).every(k => k.startsWith("netconfig/"))) return "That file isn't a NetConfig backup.";
  if (!confirm(`Replace all of NetConfig's data with this backup (${Object.keys(data).length} records)?`)) return "";
  replaceAll(data); putPageSettings((f && f.local) || {});
  return `Restored ${Object.keys(data).length} records.`;
}

export function DataAndUpdates({ onImport, onExport }: { onImport: () => void; onExport: () => Promise<string> }) {
  const d = desktop(), [note, setNote] = useState(""), [info, setInfo] = useState<any>(null), pick = useRef<HTMLInputElement>(null);
  useEffect(() => { if (!d || !d.about) return; let on = true;
    d.about.info().then((i) => { if (on) setInfo(i); });
    const off = d.about.onUpdate((u) => setInfo((x) => ({ ...(x || {}), update: u })));
    return () => { on = false; off && off(); }; }, []);
  const say = (p: Promise<string>) => p.then((t) => { if (t) setNote(t); }).catch((e) => setNote((e && e.message) || "That didn't work."));
  const u = info && info.update, upd = !u ? "" : u.state === "checking" ? "Looking for a new version…" : u.state === "downloading" ? `Downloading version ${u.version}${u.percent ? ` (${u.percent} %)` : ""}…`
    : u.state === "ready" ? `Version ${u.version} is ready: it is installed when NetConfig restarts.` : u.state === "none" ? "This is the newest version." : u.state === "error" ? "The last check for updates didn't work." : "";
  return <div className="space-y-3" id="ncfData">
    <div className="space-y-2 pt-3 border-t border-slate-700"><b className="text-slate-200">Your data</b>
      <p className="text-slate-400">One backup file holds every session, device, IP plan, config backup, Wi-Fi test and setting. The vault stays encrypted with its master password.</p>
      <div className="flex flex-wrap gap-2">
        <button type="button" className={btn} id="ncfBackup" onClick={() => say(backupAll())}><DatabaseBackup className="w-4 h-4" />Back up all data</button>
        <button type="button" className={btn} id="ncfRestore" onClick={() => (d && d.store && d.store.restore ? say(restoreAll()) : pick.current && pick.current.click())}><ArchiveRestore className="w-4 h-4" />Restore from backup</button>
        {d && d.store && d.store.openBackups && <button type="button" className={btn} id="ncfBackupsDir" onClick={() => d.store.openBackups()}><FolderOpen className="w-4 h-4" />Open the copies folder</button>}
        <input ref={pick} type="file" accept=".json,application/json" className="hidden" id="ncfRestoreFile" onChange={(e) => { const f = e.target.files && e.target.files[0]; e.target.value = ""; if (f) say(f.text().then(restoreFromText)); }} /></div>
      <p className="text-slate-400">Or only the saved sessions: import them from PuTTY, MobaXterm, SecureCRT or a CSV file, or export them without their passwords.</p>
      <div className="flex flex-wrap gap-2">
        <button type="button" className={btn} id="ncfImport" onClick={onImport}><FileInput className="w-4 h-4" />Import sessions</button>
        <button type="button" className={btn} id="ncfExport" onClick={() => say(onExport())}><FileOutput className="w-4 h-4" />Export sessions</button></div>
      {d && d.trouble && <><p className="text-slate-400">Each day's clicks and problems are text files in the NetConfig Log folder.</p>
        <button type="button" className={btn} id="ncfLogDir" onClick={() => say(d.trouble.openFolder().then((r) => (r && !r.ok && r.message) || ""))}><FolderOpen className="w-4 h-4" />Open the NetConfig Log folder</button></>}
      {d && <p className="text-slate-500">NetConfig also keeps a copy of its data by itself each day (the newest 14) and one before each restore, in the copies folder.</p>}
      {note && <p className="text-emerald-300" id="ncfDataNote">{note}</p>}</div>
    {info && info.version && <div className="space-y-2 pt-3 border-t border-slate-700" id="ncfUpdates"><b className="text-slate-200">Updates</b>
      <p className="text-slate-400">NetConfig version {info.version}. {info.store ? "" : upd}</p>
      {info.store ? <p className="text-slate-400" id="ncfUpdStore">This copy came from the Microsoft Store, which installs new versions by itself.</p> : <>
      <label className="flex items-center gap-2"><input type="checkbox" id="ncfUpdAuto" checked={info.auto !== false} onChange={(e) => { const on = e.target.checked; setInfo((x) => ({ ...x, auto: on })); d.about.setAuto(on); }} /><span>Update by itself: look for a new version every 10 minutes, and restart into it when no session is running</span></label>
      <button type="button" className={btn} id="ncfUpdCheck" onClick={() => d.about.checkUpdates()}><RefreshCw className="w-4 h-4" />Check for updates now</button></>}</div>}
  </div>;
}
