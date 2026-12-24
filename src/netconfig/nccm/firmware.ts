// Guided firmware upgrade (24 Dec 2026) for Cisco Catalyst 9200, 9300 and 9500 switches in install mode, IOS XE 16.12 or later.
// Two parts, so the outage is only the restart: prepare() checks the switch, copies the file, compares its hash with the one from
// Cisco's download page and unpacks it; switchOver() activates it, waits for the switch, compares it with before and commits.
// The switch's own timer ("auto-abort-timer") goes back to the old software if nobody commits. That needs a switch that starts:
// one that doesn't start needs the console cable, and the page says so. What is staged is read from the switch each time,
// so closing NetConfig half way loses nothing.
// Commands: Cisco's upgrade guides for the 9300 (doc 222280) and the 9000 family (doc 216231).

export type State = "ok" | "fail" | "run";
export type Io = { run: (cmd: string, o?: RunOpts) => Promise<string>; alive: () => boolean; reconnect: () => void; drop: () => void; sleep: (ms: number) => Promise<void> };
export type RunOpts = { done?: RegExp; max?: number; answers?: [RegExp, string][] };
export type Job = { file: string; from: string; hash: string; clean: boolean; downgrade: boolean; minutes: number };
export type Hooks = { step: (name: string, state: State, text: string) => void; backup: () => Promise<string>; stopped: () => boolean };
export type Snap = { ports: string[]; neighbours: string[]; routes: number; ready: number };
export type Result = { ok: boolean; why: string; decide?: boolean; diff?: string[] };

const GB = 1e9, gb = (n: number) => `${(n / GB).toFixed(1)} GB`;
export const norm = (v: string) => { const m = String(v || "").match(/^(\d+)\.(\d+)\.(\d+)([a-z]*)/i); return m ? `${+m[1]}.${+m[2]}.${+m[3]}${m[4].toLowerCase()}` : ""; };
export function newer(a: string, b: string): number { const p = (v: string) => { const m = norm(v).match(/^(\d+)\.(\d+)\.(\d+)([a-z]*)$/); return m ? [+m[1], +m[2], +m[3], m[4]] : [0, 0, 0, ""]; }, x = p(a), y = p(b);
  for (let i = 0; i < 4; i++) if (x[i] !== y[i]) return x[i] > y[i] ? 1 : -1; return 0; }

// The file's name says the family and the version.
export function parseFile(name: string): { family: "cat9k" | "cat9k_lite"; version: string } | null {
  const m = String(name || "").trim().match(/^(cat9k(?:_lite)?)_iosxe(?:_npe)?\.(\d+\.\d+\.\d+[a-z]*)\.SPA\.bin$/i); return m ? { family: m[1].toLowerCase() as "cat9k", version: m[2] } : null; }
export const familyOf = (model: string) => /^C9200/i.test(model) ? "cat9k_lite" : /^C9[35]00/i.test(model) ? "cat9k" : "";

// What is wrong with the form, or "".
export function checkJob(j: Job, copy = true): string {
  if (!parseFile(j.file)) return "Type the file name as Cisco gives it, like cat9k_iosxe.17.12.04.SPA.bin.";
  if (copy && !/^([0-9a-f]{32}|[0-9a-f]{128})$/i.test(j.hash.trim())) return "Copy the SHA512 (or MD5) of the file from Cisco's download page.";
  const f = j.from.trim(); if (f && !/^(https?|tftp):\/\/[^\s@?]+$/i.test(f) && !/^usbflash\d:[^\s@?]*$/i.test(f)) return "The place of the file is http://, https:// or tftp:// without a user or password, or usbflash0:. Leave it empty if the file is on the switch.";
  if (!(j.minutes >= 30 && j.minutes <= 1200)) return "The switch's timer can be 30 to 1200 minutes."; return ""; }

export type Member = { n: number; model: string; version: string; mode: string };
export const members = (showVersion: string): Member[] => [...showVersion.matchAll(/^\*?\s+(\d+)\s+\d+\s+(C9\S+)\s+(\S+)\s+(\S+)\s+(INSTALL|BUNDLE)\s*$/gm)].map(m => ({ n: +m[1], model: m[2], version: m[3], mode: m[5] }));
export type Summary = { images: { st: string; version: string }[]; timer: string };
export const summary = (t: string): Summary => ({ images: [...t.matchAll(/^\s*IMG\s+([IUCD])\s+(\S+)/gm)].map(m => ({ st: m[1], version: m[2] })), timer: (t.match(/time before rollback\s*-\s*([\d:]+)/i) || ["", ""])[1] });
export const waiting = (s: Summary) => !!s.timer || s.images.some(i => i.st === "U");
export const staged = (s: Summary, v: string) => s.images.some(i => i.st === "I" && norm(i.version) === norm(v));
export const freeBytes = (dir: string) => { const m = dir.match(/\((\d+) bytes free\)/); return m ? +m[1] : null; };
export const fileSize = (dir: string, file: string) => { const l = dir.split("\n").find(x => x.trim().toLowerCase().endsWith(file.toLowerCase()) && /-rw/.test(x)), m = l && l.match(/-rw\S*\s+(\d+)/); return m ? +m[1] : null; };
export function bootProblem(t: string): string { const next = /next reload/i.test(t) ? t.slice(t.search(/next reload/i)) : t, all = [...next.matchAll(/BOOT variable\s*=\s*(\S*)/gi)].map(m => m[1]);
  if (!all.length) return "The boot setting couldn't be read (show boot system).";
  if (all.some(x => !/^(flash|bootflash):\/?packages\.conf;?$/i.test(x))) return `The switch isn't set to start from flash:packages.conf (${all.join(", ") || "empty"}). Set it first: no boot system, then boot system flash:packages.conf, then write memory.`;
  if (/Manual Boot\s*=\s*yes/i.test(t)) return "Manual boot is on, so the switch would stop at its boot prompt. Turn it off first: no boot manual, then write memory."; return ""; }
export const ready = (showSwitch: string) => { const r = [...showSwitch.matchAll(/^\*?\s*(\d+)\s+(Active|Standby|Member)\s+\S+\s+\d+\s+(?:V\S+\s+)?(.+?)\s*$/gm)]; return { ready: r.filter(m => m[3] === "Ready").length, all: r.length }; };

const PORT = "(?:Gig|Ten|Two|Fiv|For|Hun|Twe|App|Fas)\\w*\\s*\\d[\\d/]*";
export function cdp(t: string): string[] { const out: string[] = []; let name = "", on = false;
  for (const l of t.split("\n")) { if (/^Device ID/i.test(l)) { on = true; continue; } if (!on || !l.trim() || /^Total/i.test(l)) continue;
    const m = l.match(new RegExp(`^(\\S*)\\s+(${PORT})\\s+\\d+\\s`)); if (m) { out.push(`${m[1] || name} on ${m[2].replace(/\s+/g, "")}`); name = ""; } else if (/^\S+\s*$/.test(l)) name = l.trim(); } return [...new Set(out)].sort(); }
export function lldp(t: string): string[] { const out: string[] = []; let on = false;
  for (const l of t.split("\n")) { if (/^Device ID/i.test(l)) { on = true; continue; } if (!on || !l.trim() || /^Total/i.test(l)) continue; const m = l.match(/^(.{1,20}?)\s*((?:Gi|Te|Tw|Fi|Fo|Hu|Twe|Ap|Fa)\d[\d/]*)\s+\d+/); if (m) out.push(`${m[1].trim() || "unnamed"} on ${m[2]}`); } return [...new Set(out)].sort(); }
export const ports = (t: string) => t.split("\n").filter(l => /^\S+\d\s.*\sconnected\s/.test(l)).map(l => l.split(/\s+/)[0]);
export const routes = (t: string) => { const m = t.match(/^Total\s+(\d+)\s+(\d+)/m); return m ? +m[1] + +m[2] : 0; };
export async function snapshot(io: Io): Promise<Snap> {
  return { ports: ports(await io.run("show interfaces status")), neighbours: [...cdp(await io.run("show cdp neighbors")), ...lldp(await io.run("show lldp neighbors"))], routes: routes(await io.run("show ip route summary")), ready: ready(await io.run("show switch")).ready }; }
export function compare(a: Snap, b: Snap): string[] { const out: string[] = [], gone = a.ports.filter(x => !b.ports.includes(x)), nb = a.neighbours.filter(x => !b.neighbours.includes(x));
  if (b.ready < a.ready) out.push(`${a.ready - b.ready} stack member${a.ready - b.ready === 1 ? " is" : "s are"} not ready`);
  if (gone.length) out.push(`${gone.length} port${gone.length === 1 ? "" : "s"} not connected any more: ${gone.slice(0, 12).join(", ")}${gone.length > 12 ? " …" : ""}`);
  if (nb.length) out.push(`${nb.length} neighbour${nb.length === 1 ? "" : "s"} missing: ${nb.slice(0, 8).join(", ")}${nb.length > 8 ? " …" : ""}`);
  if (b.routes < a.routes) out.push(`${b.routes} routes, before ${a.routes}`); return out; }

// A refusal starts with %; a log line does too (%LINK-3-UPDOWN) and isn't one.
const NO = "^\\s*%(?![A-Z0-9_]+-\\d-)", REFUSED = new RegExp(`${NO}|Invalid input|Incomplete command`, "m"), until = (x: string) => new RegExp(`${x}|${NO}`, "im");
const why = (t: string) => (t.split("\n").find(l => /FAILED/.test(l) || REFUSED.test(l) || /\bError\b/i.test(l)) || "").trim().slice(0, 200);
const YES: [RegExp, string][] = [[/do you want to proceed\?\s*\[y\/n\]\s*$/i, "y"], [/configuration has been modified[\s\S]*\[y\/n(\/q)?\]\s*$/i, "y"]];

export type Look = { model: string; version: string; members: Member[]; sum: Summary };
// Reads the switch; every reason not to go on is in plain words.
export async function look(io: Io): Promise<Look | { why: string }> {
  if (!io.alive()) return { why: "Not connected. Open its session first." };
  await io.run("terminal length 0"); const p = await io.run("show privilege"); if (!/level is 15/i.test(p)) return { why: "The session isn't in enable mode (level 15). Type enable in its tab first." };
  const v = await io.run("show version"), ms = members(v); if (!ms.length || !/IOS.?XE/i.test(v)) return { why: "This isn't a Catalyst 9000 switch with IOS XE, so the guide doesn't cover it." };
  return { model: ms[0].model, version: ms[0].version, members: ms, sum: summary(await io.run("show install summary", { max: 60000 })) }; }

function fits(l: Look, j: Job): string { const f = parseFile(j.file)!, fam = l.members.map(m => familyOf(m.model));
  if (fam.some(x => !x)) return `${l.model} isn't covered. The guide does Catalyst 9200, 9300 and 9500; a chassis with two supervisors is done by hand.`;
  if (fam.some(x => x !== f.family)) return `This file is for ${f.family === "cat9k" ? "Catalyst 9300 and 9500" : "Catalyst 9200"}, and the switch is a ${l.model}.`;
  if (l.members.some(m => m.mode !== "INSTALL")) return "The switch runs in bundle mode. Change it to install mode by hand first.";
  if (new Set(l.members.map(m => norm(m.version))).size > 1) return "The members of the stack run different versions. Make them the same first.";
  if (newer(l.version, "16.12.0") < 0) return `The guide needs IOS XE 16.12 or later, and the switch runs ${l.version}.`;
  if (waiting(l.sum)) return "An upgrade is already waiting for a decision on this switch. Press Read the switches, then Keep or Go back.";
  if (newer(f.version, l.version) === 0) return `The switch already runs ${l.version}.`;
  if (newer(f.version, l.version) < 0 && !j.downgrade) return `${f.version} is older than what runs now (${l.version}). Tick "Allow an older version" if you mean it.`; return ""; }

export async function prepare(io: Io, j: Job, h: Hooks): Promise<Result> {
  let name = "Read the switch"; const f = parseFile(j.file)!, file = j.file.trim();
  const S = (n: string, s: State, t: string) => { name = n; h.step(n, s, t); }, no = (w: string): Result => { h.step(name, "fail", w); return { ok: false, why: w }; };
  S("Read the switch", "run", "Model, version and mode…"); const l = await look(io); if ("why" in l) return no(l.why);
  const bad = fits(l, j); if (bad) return no(bad); const stack = l.members.length > 1;
  const sw = ready(await io.run("show switch")); if (sw.all && sw.ready < l.members.length) return no(`Only ${sw.ready} of ${l.members.length} stack members are ready.`);
  const boot = bootProblem(await io.run("show boot system")); if (boot) return no(boot);
  S("Read the switch", "ok", `${l.model}${stack ? `, stack of ${l.members.length}` : ""}, ${l.version}, install mode, starts from packages.conf.`);
  S("Back up the config", "run", "Reading it…"); const b = await h.backup(); if (b) return no(b); S("Back up the config", "ok", "Kept in Config backups.");
  if (staged(l.sum, f.version)) { S("Unpack", "ok", `${f.version} is already unpacked on the switch.`); return { ok: true, why: "" }; }
  if (h.stopped()) { S("Stopped", "fail", "Stopped. Nothing was changed."); return { ok: false, why: "Stopped." }; }
  const free = async (min: number): Promise<string> => { for (const m of l.members) { const at = stack ? `flash-${m.n}:` : "flash:", n = freeBytes(await io.run(`dir ${at} | include bytes free`)); if (n == null) return `The free space of ${at} couldn't be read.`; if (n < min) return `${at} has ${gb(n)} free, and ${gb(min)} is needed.`; } return ""; };
  let size = fileSize(await io.run(`dir flash:${file}`), file);
  S("Free space", "run", "Reading the flash…"); const need = size == null ? 1.5 * GB : size * 1.1; let short = await free(need);
  if (short && j.clean) { S("Free space", "run", "Removing software files that aren't in use…");
    if (size != null) return no(`${short} The upgrade file is already there, so the clean-up would remove it too. Make space by hand.`);
    const r = await io.run("install remove inactive", { done: /(SUCCESS|FAILED): install_remove|nothing to|No extra package/i, max: 600000, answers: [[/remove the above files\?\s*\[y\/n\]\s*$/i, "y"], ...YES] }); if (/FAILED/.test(r)) return no(`The clean-up failed: ${why(r)}`); short = await free(need); }
  if (short) return no(`${short}${j.clean ? "" : " Tick \"Remove software files that aren't in use\", or make space by hand."}`); S("Free space", "ok", `More than ${gb(need)} free${stack ? " on every member" : ""}.`);
  if (size == null) { if (!j.from.trim()) return no(`${file} isn't in the switch's flash. Type where to copy it from.`);
    S("Copy the file", "run", `From ${j.from.trim()}. This can take many minutes.`); const src = j.from.trim().replace(/([^/:])$/, "$1/") + file;
    const r = await io.run(`copy ${src} flash:${file}`, { done: until("bytes copied in|\\(Timed out\\)|No such file|I/O error"), max: 3600000, answers: [[/Destination filename \[[^\]]*\]\?\s*$/i, ""], [/over ?write\?\s*\[confirm\]\s*$/i, "n"]] });
    if (!/bytes copied in/i.test(r)) return no(`The copy failed${why(r) ? `: ${why(r)}` : ". Check the address and that the switch can reach it."}`);
    size = fileSize(await io.run(`dir flash:${file}`), file); if (!size) return no("The copied file isn't in the flash."); S("Copy the file", "ok", `${gb(size)} copied.`); }
  const hash = j.hash.trim().toLowerCase(), kind = hash.length === 32 ? "md5" : "sha512";
  S("Check the file", "run", `The switch calculates the ${kind.toUpperCase()}…`); const vr = await io.run(`verify /${kind} flash:${file}`, { done: until(`=\\s*[0-9a-f]{${hash.length}}`), max: 1200000 }), got = (vr.match(new RegExp(`=\\s*([0-9a-f]{${hash.length}})`, "i")) || ["", ""])[1].toLowerCase();
  if (!got) return no(`The switch couldn't calculate it${why(vr) ? `: ${why(vr)}` : ""}.`); if (got !== hash) return no("The file is not the one on Cisco's page: the hash is different. Don't use it; delete it from the flash and copy it again.");
  S("Check the file", "ok", `The ${kind.toUpperCase()} is the same as the one you typed.`); if (h.stopped()) return no("Stopped before unpacking.");
  S("Unpack", "run", "The switch unpacks the file. It keeps working."); const sp = await free(size * 1.1); if (sp) return no(sp);
  const ad = await io.run(`install add file flash:${file}`, { done: until("(SUCCESS|FAILED): install_add"), max: 2400000, answers: YES }); if (!/SUCCESS: install_add/i.test(ad)) return no(`Unpacking failed${why(ad) ? `: ${why(ad)}` : ""}. The old software still runs.`);
  if (!staged(summary(await io.run("show install summary", { max: 60000 })), f.version)) return no("The switch doesn't list the new version as ready."); S("Unpack", "ok", `${f.version} is ready. Nothing changes until you switch over.`);
  return { ok: true, why: "" }; }

export const commit = async (io: Io): Promise<string> => { const r = await io.run("install commit", { done: until("(SUCCESS|FAILED): install_commit"), max: 900000, answers: YES }); if (!/SUCCESS: install_commit/i.test(r)) return `The switch didn't commit${why(r) ? `: ${why(r)}` : ""}.`; const s = summary(await io.run("show install summary", { max: 60000 })); return waiting(s) ? "The switch still says that the upgrade is waiting." : ""; };
export const goBack = async (io: Io): Promise<string> => { const r = await io.run("install abort", { done: until("(SUCCESS|FAILED): install_abort"), max: 1800000, answers: YES }); return REFUSED.test(r) || /FAILED/.test(r) ? `The switch refused to go back: ${why(r)}` : ""; };

// Waits for the switch after its restart: the session must have dropped, and the switch answer again in enable mode. A dead
// connection can look open for a long time (Telnet), so a switch that is silent twice counts as gone.
async function back(io: Io, h: Hooks, name: string, ms: number): Promise<string> { let t = 0, quiet = 0;
  while (io.alive() && t < 900000) { await io.sleep(10000); t += 10000; if (!io.alive()) break; quiet = /level is/i.test(await io.run("show privilege", { max: 10000 })) ? 0 : quiet + 1; if (quiet >= 2 && io.alive()) { io.drop(); break; } }
  if (io.alive() && quiet < 2) return "The switch didn't restart in 15 minutes.";
  let n = 0; for (t = 0; t < ms; t += 20000) { h.step(name, "run", `Restarting. Trying to connect again (${Math.floor(t / 60000)} min)…`); if (!io.alive()) { io.reconnect(); n++; } await io.sleep(20000);
    if (io.alive()) { await io.run("terminal length 0", { max: 15000 }); if (/level is 15/i.test(await io.run("show privilege", { max: 15000 }))) return ""; h.step(name, "run", "It answers. If its tab asks for something, such as enable, type it there."); } }
  return `No answer after ${Math.round(ms / 60000)} minutes and ${n} tries.`; }

export async function switchOver(io: Io, j: Job, h: Hooks): Promise<Result> {
  let name = "Read the switch"; const f = parseFile(j.file)!; const S = (n: string, s: State, t: string) => { name = n; h.step(n, s, t); }, no = (w: string, x = {}): Result => { h.step(name, "fail", w); return { ok: false, why: w, ...x }; };
  S("Read the switch", "run", "…"); const l = await look(io); if ("why" in l) return no(l.why); const bad = fits(l, j); if (bad) return no(bad);
  if (!staged(l.sum, f.version)) return no(`${f.version} isn't ready on this switch. Do "Check and copy" first.`); const boot = bootProblem(await io.run("show boot system")); if (boot) return no(boot);
  S("Read the switch", "ok", `${l.version} runs, ${f.version} is ready.`);
  S("Save and back up", "run", "…"); if (!/\[OK\]/.test(await io.run("write memory", { max: 60000 }))) return no("The switch didn't save its config."); const b = await h.backup(); if (b) return no(b); S("Save and back up", "ok", "The config is saved on the switch and in Config backups.");
  S("Before", "run", "Ports, neighbours and routes…"); const a = await snapshot(io); S("Before", "ok", `${a.ports.length} ports connected, ${a.neighbours.length} neighbours, ${a.routes} routes.`);
  if (h.stopped()) return no("Stopped before the restart. Nothing was changed.");
  S("Switch over", "run", `Activating ${f.version}. The switch restarts by itself.`);
  const r = await io.run(`install activate auto-abort-timer ${j.minutes}`, { done: until("(SUCCESS|FAILED): install_activate"), max: 1800000, answers: YES });
  if (REFUSED.test(r) || /FAILED/.test(r)) return no(`The switch refused: ${why(r)}. The old software still runs.`);
  const gone = await back(io, h, "Switch over", 2700000); if (gone) return no(`${gone} If it started, its own timer takes it back to ${l.version} about ${j.minutes} minutes after the switch-over. If it didn't start, use the console cable.`);
  const v = members(await io.run("show version")); if (v.some(m => norm(m.version) !== norm(f.version)) || !v.length) return no(`The switch is back with ${v.map(m => m.version).join(", ") || "an unknown version"}, not ${f.version}.`);
  if (!waiting(summary(await io.run("show install summary", { max: 60000 })))) return no(`${f.version} runs, but the switch shows no timer, so it can't go back by itself. Look at it by hand.`);
  S("Switch over", "ok", `${f.version} runs${l.members.length > 1 ? ` on ${v.length} of ${l.members.length} members` : ""}.`);
  S("Compare with before", "run", "Waiting for ports, neighbours and routes…"); let diff: string[] = [];
  for (let t = 0; t <= 600000; t += 30000) { diff = compare(a, await snapshot(io)); if (!diff.length || h.stopped()) break; h.step("Compare with before", "run", `Not all back yet: ${diff.join("; ")}`); await io.sleep(30000); }
  if (diff.length) return no(`Not the same as before: ${diff.join("; ")}.`, { decide: true, diff }); S("Compare with before", "ok", "Every port, neighbour and route is back.");
  S("Keep the new version", "run", "install commit…"); const c = await commit(io); if (c) return no(c, { decide: true }); S("Keep the new version", "ok", `${f.version} is kept. The timer is off.`); return { ok: true, why: "" }; }

// The session tab as an Io. Reads what arrives itself, since a long copy can be more than the tab's log keeps.
const PROMPT = /(^|\n)[A-Za-z0-9][\w.\-/]*[#>]\s*$/;
export function sessionIo(get: () => any, via = "firmware upgrade", sleep = (ms: number) => new Promise<void>(r => setTimeout(r, ms))): Io {
  return { sleep, alive: () => { const c = get(); return !!(c && c.live && c.live()); }, reconnect: () => { const c = get(); if (c && !c.live()) (c.again || c.connect)(); }, drop: () => { const c = get(); if (c && c.drop) c.drop(); },
    run: async (cmd, o = {}) => { const c = get(); if (!c || !c.live()) return ""; let buf = "", at = Date.now(), from = 0; const off = c.tap((d: string) => { buf += d; at = Date.now(); }), max = o.max || 30000, t0 = Date.now();
      const text = () => buf.replace(/\x1b\[[0-9;?]*[A-Za-z]/g, "").replace(/\r/g, "");
      try { c.write(cmd, via);
        while (Date.now() - t0 < max && c.live()) { await sleep(150); const t = text(), tail = t.slice(from), quiet = Date.now() - at;
          if (/--\s?More\s?--\s*$/.test(t.slice(-40))) { c.raw(" "); await sleep(200); continue; }
          const a = (o.answers || []).find(([re]) => re.test(tail)); if (a && quiet > 250) { from = t.length; c.write(a[1], via); continue; }
          const body = t.slice(t.indexOf("\n") + 1); if (t.indexOf("\n") < 0) continue;
          if (o.done ? o.done.test(body) && quiet > 1000 : (PROMPT.test(t) && quiet > 400) || (quiet > 8000 && /(^|\n)[A-Za-z0-9][\w.\-/]*#/.test(body))) break; }
      } finally { off && off(); }
      const t = text(), i = t.indexOf("\n"); return (i < 0 ? "" : t.slice(i + 1)).replace(PROMPT, "$1"); } }; }
