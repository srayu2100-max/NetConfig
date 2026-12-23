// Config history as a Git repository (roadmap #26, 21 Dec 2026), like Oxidized: every kept config version becomes a
// commit in a folder the person chooses, one file per device, with the time it was kept and who kept it. The folder
// is a normal Git repository: `git log -p "Core-SW-01.cfg"` shows each change, and it can be pushed to GitLab, GitHub
// or Gitea with the person's own git. NetConfig writes the Git objects itself (loose objects, zlib), so the computer
// doesn't need git installed.
//
// It only writes into an empty folder or one it made before (.git/netconfig-export.json), never into someone
// else's repository. Each export adds only the versions not yet written, oldest first.
const { ipcMain, dialog, BrowserWindow, app } = require("electron");
const fs = require("fs");
const path = require("path");
const zlib = require("zlib");
const crypto = require("crypto");

const BRANCH = "main";
const safe = (s) => String(s || "device").replace(/[\\/:*?"<>|\u0000-\u001f]+/g, "_").replace(/^\.+/, "_").trim().slice(0, 100) || "device";
function writeObject(git, type, body) {
  const data = Buffer.concat([Buffer.from(`${type} ${body.length}\0`), body]), sha = crypto.createHash("sha1").update(data).digest("hex");
  const dir = path.join(git, "objects", sha.slice(0, 2)), file = path.join(dir, sha.slice(2));
  if (!fs.existsSync(file)) { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(file, zlib.deflateSync(data)); }
  return sha;
}
// A flat tree: one entry per file, sorted by name as Git wants.
function writeTree(git, files) {
  const parts = Object.keys(files).sort().map((name) => Buffer.concat([Buffer.from(`100644 ${name}\0`), Buffer.from(files[name], "hex")]));
  return writeObject(git, "tree", Buffer.concat(parts));
}
// The index (.git/index, version 2), so `git status` in the folder says the files are as committed.
function writeIndex(folder, git, files) {
  const names = Object.keys(files).sort(), parts = [];
  const head = Buffer.alloc(12); head.write("DIRC", 0); head.writeUInt32BE(2, 4); head.writeUInt32BE(names.length, 8); parts.push(head);
  for (const name of names) {
    let st; try { st = fs.statSync(path.join(folder, name)); } catch (e) { st = null; }
    const nb = Buffer.from(name, "utf8"), len = 62 + nb.length, pad = 8 - (len % 8), e = Buffer.alloc(len + pad);
    const u = (v, at) => e.writeUInt32BE(Math.max(0, Math.floor(v || 0)) >>> 0, at);
    if (st) { u(st.ctimeMs / 1000, 0); u((st.ctimeMs % 1000) * 1e6, 4); u(st.mtimeMs / 1000, 8); u((st.mtimeMs % 1000) * 1e6, 12); u(st.dev % 2 ** 32, 16); u(st.ino % 2 ** 32, 20); u(st.uid, 28); u(st.gid, 32); u(st.size, 36); }
    u(0o100644, 24); Buffer.from(files[name], "hex").copy(e, 40); e.writeUInt16BE(Math.min(0xfff, nb.length), 60); nb.copy(e, 62);
    parts.push(e);
  }
  const body = Buffer.concat(parts);
  fs.writeFileSync(path.join(git, "index"), Buffer.concat([body, crypto.createHash("sha1").update(body).digest()]));
}
const when = (iso) => { const t = Date.parse(iso) || Date.now(); return `${Math.floor(t / 1000)} +0000`; };
const person = (by) => `${String(by || "NetConfig").replace(/[<>\n]/g, "").slice(0, 80)} <netconfig@localhost>`;

function open(folder) {
  const git = path.join(folder, ".git"), stateFile = path.join(git, "netconfig-export.json");
  if (fs.existsSync(git)) {
    if (!fs.existsSync(stateFile)) throw new Error("That folder already holds a Git repository NetConfig didn't make. Choose an empty folder, or one NetConfig exported to before.");
    return { git, stateFile, state: JSON.parse(fs.readFileSync(stateFile, "utf8")) };
  }
  const extra = fs.existsSync(folder) ? fs.readdirSync(folder).filter((f) => !f.startsWith(".")) : [];
  if (extra.length) throw new Error("Choose an empty folder for the config history (this one has files in it).");
  for (const d of ["objects", "refs/heads", "refs/tags"]) fs.mkdirSync(path.join(git, d), { recursive: true });
  fs.writeFileSync(path.join(git, "HEAD"), `ref: refs/heads/${BRANCH}\n`);
  fs.writeFileSync(path.join(git, "config"), "[core]\n\trepositoryformatversion = 0\n\tfilemode = false\n\tbare = false\n");
  fs.writeFileSync(path.join(git, "description"), "NetConfig config history\n");
  return { git, stateFile, state: { exported: [], files: {}, head: "" } };
}

// versions: [{ id, device, name, site, at, by, text }]. Answers { ok, added, total, folder, head }.
function exportVersions(folder, versions) {
  folder = path.resolve(String(folder || "")); if (!folder || folder === path.parse(folder).root) throw new Error("Choose a folder for the config history.");
  fs.mkdirSync(folder, { recursive: true });
  const R = open(folder), done = new Set(R.state.exported), names = R.state.names || {};
  const todo = (Array.isArray(versions) ? versions : []).filter((v) => v && v.id && v.device && typeof v.text === "string" && !done.has(v.id)).sort((a, b) => String(a.at).localeCompare(String(b.at)));
  // Each device keeps the same file name, even if two devices share a name (the second gets its ID added).
  const fileOf = (v) => { if (names[v.device]) return names[v.device]; let n = `${safe(v.site ? `${v.site} - ${v.name}` : v.name)}.cfg`;
    if (Object.values(names).includes(n)) n = `${safe(v.name)} (${safe(v.device).slice(0, 8)}).cfg`; names[v.device] = n; return n; };
  let head = R.state.head || "";
  if (!R.state.files["README.md"]) {
    const readme = "# Config history\n\nEach file is one device's configuration, as kept by NetConfig (Config backups and scheduled backups).\nEach commit is one version: `git log -p <device>.cfg` shows what changed and when.\n";
    fs.writeFileSync(path.join(folder, "README.md"), readme); R.state.files["README.md"] = writeObject(R.git, "blob", Buffer.from(readme));
  }
  for (const v of todo) {
    const file = fileOf(v), body = Buffer.from(v.text.endsWith("\n") ? v.text : v.text + "\n", "utf8");
    const first = !R.state.files[file];
    R.state.files[file] = writeObject(R.git, "blob", body);
    fs.writeFileSync(path.join(folder, file), body);
    const tree = writeTree(R.git, R.state.files), who = person(v.by), t = when(v.at);
    const msg = `${v.name}: ${first ? "first version" : "config changed"}\n\nKept ${v.at} by ${String(v.by || "NetConfig").replace(/\n/g, " ")}.\nNetConfig version ID ${v.id}\n`;
    head = writeObject(R.git, "commit", Buffer.from(`tree ${tree}\n${head ? `parent ${head}\n` : ""}author ${who} ${t}\ncommitter ${who} ${t}\n\n${msg}`));
    R.state.exported.push(v.id);
  }
  if (head) { fs.writeFileSync(path.join(R.git, "refs", "heads", BRANCH), head + "\n"); writeIndex(folder, R.git, R.state.files); }
  R.state.head = head; R.state.names = names;
  fs.writeFileSync(R.stateFile, JSON.stringify(R.state));
  return { ok: true, added: todo.length, total: R.state.exported.length, folder, head };
}

function register(isApp) {
  const fromApp = (e) => { try { return isApp(e.senderFrame ? e.senderFrame.url : e.sender.getURL()); } catch (x) { return false; } };
  ipcMain.handle("cfg:gitPick", async (e) => {
    if (!fromApp(e)) return { ok: false };
    const r = await dialog.showOpenDialog(BrowserWindow.fromWebContents(e.sender), { title: "Choose a folder for the config history (Git)", defaultPath: app.getPath("documents"), properties: ["openDirectory", "createDirectory"] });
    return r.canceled || !r.filePaths[0] ? { ok: false } : { ok: true, folder: r.filePaths[0] };
  });
  ipcMain.handle("cfg:gitExport", async (e, folder, versions) => { if (!fromApp(e)) return { ok: false }; try { return exportVersions(folder, versions); } catch (x) { return { ok: false, message: x.message }; } });
}

module.exports = { register, exportVersions };
