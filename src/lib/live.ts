// NetConfig's shared state for the standalone desktop app. S holds what the screens read (the local database,
// downloads), and bump() asks the app to draw again. Nothing here signs in or talks to a server.
import { db } from "./store";
import { downloads } from "./files";

export const S: any = {
  db, downloads, user: null, sample: null,
  // NetConfig works on one network: every record is saved with hotel 0 (kept so older exports still import).
  adminScope: 0, HOTELS: [], netconfig: true,
};
// Tests stand in for an AI with window.__SAMPLE; the desktop app has no AI (no paid service).
try { const w: any = window; if (typeof w.__SAMPLE === "function") S.sample = w.__SAMPLE; } catch (e) {}

const subs = new Set<() => void>();
export const onBump = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
export const bump = () => { for (const f of subs) { try { f(); } catch (e) {} } };
