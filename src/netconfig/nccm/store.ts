// What the NCCM tabs keep on this computer: workarounds for security findings, golden configs and which device uses
// which, and the log of safe changes. Kept in the app's local storage like the other Config backups settings.
import type { Waiver } from "./secrets";
import type { Mark } from "./vuln";
export type Golden = { id: string; name: string; vendor: string; text: string; allow: string[] };
export type GoldenUse = Record<string, { golden: string; values: Record<string, string> }>;
const K = { waivers: "netconfig.nccm.waivers", golden: "netconfig.nccm.golden", use: "netconfig.nccm.goldenUse", framework: "netconfig.nccm.framework", marks: "netconfig.nccm.cveMarks", dates: "netconfig.nccm.supportDates" };
const read = <T,>(k: string, d: T): T => { try { const v = JSON.parse(localStorage.getItem(k) || "null"); return v == null ? d : v; } catch (e) { return d; } };
const write = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
export const waivers = (): Waiver[] => read(K.waivers, []);
export const setWaivers = (v: Waiver[]) => write(K.waivers, v);
export const STARTER: Golden = { id: "starter-ios-access", name: "Access switch · Cisco IOS-XE", vendor: "ios", allow: [], text: `{# syslog: ip, ntp: ip #}
service password-encryption
ip ssh version 2
logging host {{ syslog }}
ntp server {{ ntp }}
line vty 0 15
 exec-timeout 10 0
 transport input ssh` };
export const goldens = (): Golden[] => read(K.golden, [STARTER]);
export const setGoldens = (v: Golden[]) => write(K.golden, v);
export const goldenUse = (): GoldenUse => read(K.use, {});
export const setGoldenUse = (v: GoldenUse) => write(K.use, v);
export const framework = (): string => read(K.framework, "cis");
export const setFramework = (v: string) => write(K.framework, v);
// What was decided about each known hole, and the person's own end-of-support dates for hardware (one a line).
export const marks = (): Mark[] => read(K.marks, []);
export const setMarks = (v: Mark[]) => write(K.marks, v);
export const supportDates = (): string => read(K.dates, "");
export const setSupportDates = (v: string) => write(K.dates, v);
