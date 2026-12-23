// Team folder (23 Dec 2026): sessions, snippets, scripts, devices and the IP plan shared between a team's computers through
// a folder they all reach (a file share, iCloud Drive, OneDrive, Dropbox…). There is no server and no account.
//
// Each computer writes only its own file, so a cloud drive never has two versions of one file to choose from:
//   netconfig-team.json        the team's id, the salt and a check that the passphrase is right
//   members/<id>.nct           what that computer knows, encrypted: every shared record with when it last changed
// The page merges them, newest change first (src/netconfig/teammerge.ts). The key is made from the team's passphrase
// (PBKDF2-HMAC-SHA256, 600,000 rounds) and the files are AES-256-GCM, tied to the team and to the member's file name, so
// one can't be changed or passed off as another. The passphrase isn't kept; the key is, sealed by the computer's keychain.
// Vault passwords are never in it: the page takes them, key files and logon actions out before anything comes here.
const { app, ipcMain, dialog, safeStorage, BrowserWindow } = require("electron"), fs = require("fs"), path = require("path"), crypto = require("crypto"), zlib = require("zlib");
const { promisify } = require("util"), pbkdf2 = promisify(crypto.pbkdf2), gzip = promisify(zlib.gzip), gunzip = promisify(zlib.gunzip);
const audit = (text) => { try { require("./audit")._test.add({ session: "", host: "", proto: "", kind: "change", text }); } catch (e) {} };
const ROUNDS = 600000, MAX = 64e6, HEAD = "netconfig-team.json", MAGIC = Buffer.from("NCT1");
const FILE = () => path.join(app.getPath("userData"), "team.json");
const canSeal = () => { try { return safeStorage.isEncryptionAvailable(); } catch (e) { return false; } };
const seal = (b) => canSeal() ? "e:" + safeStorage.encryptString(b.toString("base64")).toString("base64") : "p:" + b.toString("base64");
const unseal = (s) => { const b = Buffer.from(s.slice(2), "base64"); return s.startsWith("e:") ? Buffer.from(safeStorage.decryptString(b), "base64") : b; };
const conf = () => { try { const c = JSON.parse(fs.readFileSync(FILE(), "utf8")); return c && c.folder && c.key ? c : null; } catch (e) { return null; } };
const keep = (c) => { fs.mkdirSync(path.dirname(FILE()), { recursive: true }); const t = `${FILE()}.tmp`; fs.writeFileSync(t, JSON.stringify(c), { mode: 0o600 }); fs.renameSync(t, FILE()); };

const lock = (key, about, plain) => { const iv = crypto.randomBytes(12), c = crypto.createCipheriv("aes-256-gcm", key, iv); c.setAAD(Buffer.from(about)); const body = Buffer.concat([c.update(plain), c.final()]); return Buffer.concat([MAGIC, iv, c.getAuthTag(), body]); };
const unlock = (key, about, b) => { if (b.length < 32 || !b.subarray(0, 4).equals(MAGIC)) throw new Error("not a team file"); const d = crypto.createDecipheriv("aes-256-gcm", key, b.subarray(4, 16), { authTagLength: 16 }); d.setAAD(Buffer.from(about)); d.setAuthTag(b.subarray(16, 32)); return Buffer.concat([d.update(b.subarray(32)), d.final()]); };
async function write(file, data) { const t = path.join(path.dirname(file), `.${path.basename(file)}.${process.pid}.tmp`); try { await fs.promises.writeFile(t, data); await fs.promises.rename(t, file); } catch (e) { fs.promises.unlink(t).catch(() => {}); throw e; } }
const say = (e) => e && (e.code === "ENOENT" || e.code === "ENOTDIR") ? "The team folder can't be reached. Is the drive connected?" : e && (e.code === "EACCES" || e.code === "EPERM" || e.code === "EROFS") ? "NetConfig isn't allowed to write in the team folder." : e && e.code === "ENOSPC" ? "The team folder is full." : (e && e.message) || "The team folder couldn't be used.";
const isName = (f) => /^[a-f0-9]{16}\.nct$/.test(f);

async function header(folder) { let t; try { t = await fs.promises.readFile(path.join(folder, HEAD), "utf8"); } catch (e) { if (e.code === "ENOENT") return null; throw e; }
  let h; try { h = JSON.parse(t); } catch (e) { h = null; }
  if (!h || h.kind !== "netconfig-team" || h.v !== 1 || !/^[a-f0-9]{32}$/.test(h.team) || !/^[a-f0-9]{32}$/.test(h.salt) || !(h.rounds >= ROUNDS && h.rounds <= 1e7)) throw new Error("The team file in that folder can't be read. It may be damaged, or made by a newer NetConfig.");
  return h; }
const keyOf = (pass, h) => pbkdf2(Buffer.from(String(pass).normalize("NFKC"), "utf8"), Buffer.from(h.salt, "hex"), h.rounds, 32, "sha256");

async function start(o) {
  const folder = String(o.folder || ""), pass = String(o.pass || ""), name = String(o.name || "").trim().slice(0, 60) || "Me";
  if (!folder || !path.isAbsolute(folder)) return { ok: false, message: "Choose the team folder." };
  try {
    await fs.promises.access(folder); let h = await header(folder), key; const made = !h;
    if (h) { key = await keyOf(pass, h); try { unlock(key, `${h.team} check`, Buffer.from(String(h.check || ""), "base64")); } catch (e) { return { ok: false, message: "That isn't this team's passphrase." }; } }
    else {
      if (pass.length < 12) return { ok: false, message: "Use at least 12 characters: anyone who has the folder can try to guess the passphrase." };
      h = { kind: "netconfig-team", v: 1, team: crypto.randomBytes(16).toString("hex"), salt: crypto.randomBytes(16).toString("hex"), rounds: ROUNDS }; key = await keyOf(pass, h);
      h.check = lock(key, `${h.team} check`, Buffer.from("ok")).toString("base64");
      try { await fs.promises.writeFile(path.join(folder, HEAD), JSON.stringify(h, null, 2), { flag: "wx" }); } catch (e) { if (e.code === "EEXIST") return { ok: false, message: "Someone just made a team in that folder. Try again to join it." }; throw e; }
    }
    await fs.promises.mkdir(path.join(folder, "members"), { recursive: true });
    keep({ folder, team: h.team, key: seal(key), id: crypto.randomBytes(8).toString("hex"), name, kinds: Array.isArray(o.kinds) ? o.kinds.map(String) : [] }); watch();
    audit(`${made ? "Made" : "Joined"} the team folder ${folder}`); return { ok: true, made };
  } catch (e) { return { ok: false, message: say(e) }; }
}
// Every member's records. A file that can't be opened (still downloading, or damaged) is left out and counted.
async function read() {
  const c = conf(); if (!c) return { ok: false, off: true };
  try {
    const key = unseal(c.key), dir = path.join(c.folder, "members"), h = await header(c.folder); if (!h) return { ok: false, message: "The team folder can't be reached, or the team in it was removed." }; if (h.team !== c.team) return { ok: false, message: "Another team is in that folder now. Leave this team and join again." };
    const out = { ok: true, mine: null, others: [], skipped: 0, restored: !!c.restored, name: c.name, kinds: c.kinds };
    for (const f of (await fs.promises.readdir(dir)).filter(isName)) { const id = f.slice(0, 16); try {
      const p = path.join(dir, f); if ((await fs.promises.stat(p)).size > MAX) throw new Error("too big");
      const m = JSON.parse((await gunzip(unlock(key, `${c.team} ${id}`, await fs.promises.readFile(p)), { maxOutputLength: 4 * MAX })).toString("utf8")); if (!m || typeof m.recs !== "object" || !m.recs) throw new Error("empty");
      if (id === c.id) out.mine = m.recs; else out.others.push({ name: String(m.name || "").slice(0, 60), at: +m.at || 0, recs: m.recs }); } catch (e) { out.skipped++; } }
    return out;
  } catch (e) { return { ok: false, message: say(e) }; }
}
async function save(recs) {
  const c = conf(); if (!c || !recs || typeof recs !== "object") return { ok: false };
  try { const data = lock(unseal(c.key), `${c.team} ${c.id}`, await gzip(Buffer.from(JSON.stringify({ name: c.name, at: Date.now(), recs }))));
    if (data.length > MAX) return { ok: false, message: "That is too much to share through a team folder." };
    quietUntil = Date.now() + 1500; await write(path.join(c.folder, "members", `${c.id}.nct`), data); return { ok: true }; } catch (e) { return { ok: false, message: say(e) }; }
}
const done = () => { const c = conf(); if (c && c.restored) { delete c.restored; keep(c); } };
// After a backup is restored here, older records must not overwrite the team's newer ones (main.js calls this).
const afterRestore = () => { const c = conf(); if (c) keep({ ...c, restored: true }); };

let watcher = null, timer = null, quietUntil = 0;
function watch() { try { watcher && watcher.close(); } catch (e) {} watcher = null; const c = conf(); if (!c) return;
  // A change on some network drives isn't reported, so the page also looks every minute.
  try { watcher = fs.watch(path.join(c.folder, "members"), (_e, f) => { if (f && !isName(String(f))) return; if (f === `${c.id}.nct` && Date.now() < quietUntil) return; clearTimeout(timer); timer = setTimeout(() => { for (const w of BrowserWindow.getAllWindows()) if (!w.isDestroyed()) w.webContents.send("team:changed"); }, 800); }); watcher.on("error", () => { try { watcher.close(); } catch (e) {} watcher = null; }); } catch (e) {} }

function register(isApp) {
  const on = (ch, f) => ipcMain.handle(ch, (e, ...a) => { let ok = false; try { ok = isApp(e.senderFrame.url); } catch (x) {} return ok ? f(e, ...a) : { ok: false, message: "not allowed" }; });
  on("team:status", () => { const c = conf(); return { ok: true, on: !!c, ...(c ? { folder: c.folder, name: c.name, kinds: c.kinds, sealed: c.key.startsWith("e:") } : {}) }; });
  on("team:pick", async (e) => { const r = await dialog.showOpenDialog(BrowserWindow.fromWebContents(e.sender), { title: "Choose the team folder", buttonLabel: "Use this folder", properties: ["openDirectory", "createDirectory"] }); if (r.canceled || !r.filePaths[0]) return { ok: false };
    try { return { ok: true, folder: r.filePaths[0], exists: !!(await header(r.filePaths[0])) }; } catch (x) { return { ok: false, message: say(x) }; } });
  on("team:start", (_e, o) => start(o || {})); on("team:read", read); on("team:write", (_e, r) => save(r)); on("team:done", done);
  on("team:set", (_e, o) => { const c = conf(); if (!c || !o) return { ok: false }; if (Array.isArray(o.kinds)) c.kinds = o.kinds.map(String); keep(c); return { ok: true }; });
  on("team:leave", async () => { const c = conf(); if (!c) return { ok: true }; try { fs.unlinkSync(FILE()); } catch (e) {} watch(); audit(`Left the team folder ${c.folder}`);
    // The others have already merged what is in it, so this computer's file isn't needed any more.
    try { await fs.promises.unlink(path.join(c.folder, "members", `${c.id}.nct`)); } catch (e) {} return { ok: true }; });
  watch();
}
module.exports = { register, afterRestore, _test: { start, read, save, conf, lock, unlock, done } };
