// NetConfig's records, kept on this computer only (owner, 5 Dec 2026: "No cloud, keep data on each PC").
// Every record is a document at "collection/id" (for example netconfig/d/sessions/abc123). In the desktop app the
// documents are saved in one file in the app's own folder (electron/main.js, store:load and store:save); opened as
// a plain page (the tests) they are kept in memory, or in localStorage when no test data is given.
type Doc = Record<string, any>;
const listeners = new Set<() => void>();
// A record put in or taken out straight from the map (the tests do, through window.__store) is shown at once too.
class Docs extends Map<string, Doc> {
  set(k: string, v: Doc) { super.set(k, v); if (listeners) setTimeout(() => { for (const f of [...listeners]) { try { f(); } catch (e) {} } }, 0); return this; }
}
const docs = new Docs();
const w: any = typeof window !== "undefined" ? window : {};
const bridge = () => (w.netconfigDesktop && w.netconfigDesktop.store) || null;
const LS = "netconfig.data.v1";
const testMode = !!w.__SEED;
const clone = (v) => (v === undefined ? v : JSON.parse(JSON.stringify(v)));

let saveTimer: any = null, frozen = false;
const persist = () => {
  if (testMode || frozen) return;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    const all = Object.fromEntries(docs);
    const b = bridge();
    if (b) b.save(all).catch(() => {});
    else { try { localStorage.setItem(LS, JSON.stringify(all)); } catch (e) {} }
  }, 150);
};
const changed = () => { persist(); for (const f of [...listeners]) { try { f(); } catch (e) {} } };

// Restore (Settings › Your data): nothing is saved while the backup replaces the data file, and the page reloads after.
export const holdSaving = (on: boolean) => { frozen = on; if (on) clearTimeout(saveTimer); };
// The settings kept in the page (language, terminal, servers), saved in a backup beside the records.
export const pageSettings = () => { const o: Record<string, string> = {}; try { for (const k of Object.keys(localStorage)) if (k.startsWith("netconfig.") && k !== LS) o[k] = localStorage.getItem(k) || ""; } catch (e) {} return o; };
export const putPageSettings = (o: Record<string, string>) => { try { for (const [k, v] of Object.entries(o || {})) if (k.startsWith("netconfig.") && k !== LS && typeof v === "string") localStorage.setItem(k, v); } catch (e) {} };

// Every record, and putting a whole set back (a restore when NetConfig is opened as a plain page, as in the tests).
export const allRecords = () => clone(Object.fromEntries(docs));
export function replaceAll(data: Record<string, Doc>) { docs.clear(); for (const [k, v] of Object.entries(data || {})) if (k.startsWith("netconfig/") && v && typeof v === "object") docs.set(k, clone(v)); changed(); }

// Loads the saved records before the app is drawn (src/main.tsx).
export async function loadStore() {
  let data: any = {};
  if (testMode) data = Object.fromEntries(Object.entries(w.__SEED || {}).filter(([k]) => k.startsWith("netconfig/")));
  else if (bridge()) { try { data = (await bridge().load()) || {}; } catch (e) { data = {}; } }
  else { try { data = JSON.parse(localStorage.getItem(LS) || "{}"); } catch (e) { data = {}; } }
  if (data["locked!"]) return "locked";   // encrypted, and the keychain didn't open it (electron/datalock.js)
  docs.clear();
  for (const [k, v] of Object.entries(data)) if (v && typeof v === "object") docs.set(k, v as Doc);
  if (testMode) w.__store = docs;   // the tests read what was saved
  return "";
}

const parentOf = (path) => path.slice(0, path.lastIndexOf("/"));
const snapOf = (path) => { const d = docs.get(path); return { id: path.slice(path.lastIndexOf("/") + 1), exists: !!d, data: () => clone(d) }; };
const listOf = (col) => ({ docs: [...docs.keys()].filter(k => parentOf(k) === col).map(snapOf) });

export const db = {
  doc: (path: string) => ({
    get: async () => snapOf(path),
    set: async (data: Doc) => { docs.set(path, clone(data)); changed(); },
    update: async (data: Doc) => { const d = docs.get(path); if (!d) throw Object.assign(new Error("No such record."), { code: "not_found" }); docs.set(path, { ...d, ...clone(data) }); changed(); },
    delete: async () => { if (docs.delete(path)) changed(); },
    onSnapshot: (cb, _err?) => { const f = () => cb(snapOf(path)); listeners.add(f); setTimeout(f, 0); return () => { listeners.delete(f); }; },
  }),
  collection: (col: string) => ({
    get: async () => listOf(col),
    onSnapshot: (cb, _err?) => { const f = () => cb(listOf(col)); listeners.add(f); setTimeout(f, 0); return () => { listeners.delete(f); }; },
  }),
};
