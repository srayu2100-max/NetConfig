// NetConfig's shared state for the standalone desktop app. S holds what the screens read (the local database,
// downloads), and bump() asks the app to draw again. Nothing here signs in or talks to a server.
import { db } from "./store";
import { downloads } from "./files";

export const S: any = {
  db, downloads, user: null,
  // NetConfig works on one network: every record is saved with site 0 in its "hotel" field (the field name is kept
  // so older data and exports still load).
  adminScope: 0, HOTELS: [], netconfig: true,
};

const subs = new Set<() => void>();
export const onBump = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
export const bump = () => { for (const f of subs) { try { f(); } catch (e) {} } };
