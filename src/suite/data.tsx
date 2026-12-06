// Reading a list of records live, and saving and deleting one, in NetConfig's local store (lib/store.ts).
import { useEffect, useState } from "react";
import { S } from "../lib/live";

export const STORE: Record<string, any[]> = {};
export function useCol(name) {
  const [rows, setRows] = useState<any[]>(STORE[name] || []);
  useEffect(() => { const un = S.db.collection(name).onSnapshot((s) => { STORE[name] = s.docs.map(d => ({ id: d.id, ...(d.data() || {}) })); setRows(STORE[name]); }); return () => un(); }, [name]);
  return rows;
}
export const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
// Who saved a record: the name of the person signed in to this computer (from the desktop app).
export const me = () => { try { const d = (window as any).netconfigDesktop; return (d && d.user) || "Me"; } catch (e) { return "Me"; } };
// A whole record is written with set; a change to part of one (patch) with update, so nothing else in it is lost.
export async function put(col, id, data, _what?, patch = false) {
  const at = new Date().toISOString(), ref = S.db.doc(`${col}/${id}`);
  if (patch) { try { await ref.update({ ...data, updatedAt: at, updatedBy: me() }); return; } catch (e) {} }
  await ref.set({ ...data, updatedAt: at, updatedBy: me() });
}
export async function del(col, id, _label?) { await S.db.doc(`${col}/${id}`).delete(); }
