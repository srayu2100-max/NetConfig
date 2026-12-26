// Automatic updates on a Mac that isn't signed with an Apple Developer ID (updater.js uses it).
// Apple's own updater (Squirrel.Mac, which electron-updater uses) refuses to install an update unless the app is signed
// with a Developer ID, so an unsigned LinkCore does it itself, the way a person would by hand:
//   1. download the new version's -mac.zip from the GitHub release, and check it against the sha512 in latest-mac.yml;
//   2. unpack it (ditto) into LinkCore's own folder;
//   3. when LinkCore closes (Restart now, or quitting later), a small shell script waits for it to end, puts the new
//      LinkCore.app where the old one was, and opens it again if asked. If the swap fails the old app is put back.
// Up to 1.0.34 the app was NetConfig.app, and the update to LinkCore keeps that file name, because the old version
// installs it. The next update puts LinkCore.app beside where it was instead (placeFor).
// The result of the swap is written to a file, so the next start can say if it didn't work (updater.js).
// It is used only when LinkCore.app sits in a folder this user can write to (such as /Applications for an admin):
// not when it runs from the .dmg or from a quarantined copy that macOS moved aside ("App Translocation").
const { app, net } = require("electron");
const path = require("path");
const fs = require("fs");
const crypto = require("crypto");
const { execFile, spawn, spawnSync } = require("child_process");

const dir = () => path.join(app.getPath("userData"), "mac-update");
const resultFile = () => path.join(dir(), "result");
const bundle = () => path.resolve(process.execPath, "..", "..", "..");

let signed = null, pending = null, installing = false;

// True when the app carries a Developer ID signature: Apple's updater then works and this file isn't needed.
function developerIdSigned() {
  if (signed !== null) return signed;
  try {
    const r = spawnSync("/usr/bin/codesign", ["-dvv", bundle()], { encoding: "utf8", timeout: 10000 });
    signed = /Authority=Developer ID Application/.test(`${r.stderr || ""}${r.stdout || ""}`);
  } catch (e) { signed = false; }
  return signed;
}

// This file does the update when the app is a Mac app without a Developer ID.
function needed() { return process.platform === "darwin" && app.isPackaged && !developerIdSigned(); }

// Whether LinkCore.app can be replaced where it is.
function canReplace() {
  const b = bundle();
  if (!/\.app$/.test(b) || b.startsWith("/Volumes/") || b.includes("/AppTranslocation/")) return false;
  try { fs.accessSync(path.dirname(b), fs.constants.W_OK); fs.accessSync(b, fs.constants.W_OK); return true; } catch (e) { return false; }
}

const run = (cmd, args) => new Promise((ok, no) => execFile(cmd, args, { timeout: 10 * 60 * 1000 }, (e) => (e ? no(e) : ok())));

// The -mac.zip of the release, as latest-mac.yml names it.
function zipOf(info, owner, repo) {
  const f = [].concat((info && info.files) || []).find((x) => /\.zip$/i.test(x.url || "")) || (info && /\.zip$/i.test(info.path || "") ? { url: info.path, sha512: info.sha512 } : null);
  if (!f) return null;
  if (!/^https:\/\//.test(f.url) && !(owner && repo)) throw new Error("LinkCore doesn't know where its releases are");
  const url = /^https:\/\//.test(f.url) ? f.url : `https://github.com/${owner}/${repo}/releases/download/v${info.version}/${encodeURIComponent(f.url)}`;
  return { url, sha512: f.sha512 || "", size: f.size || 0 };
}

// Downloads and unpacks the new version. progress(percent) is called while it downloads. Resolves to the version.
async function download(info, owner, repo, progress) {
  if (pending && pending.version === info.version) return pending.version;
  if (!canReplace()) throw Object.assign(new Error("LinkCore.app can't be replaced where it is"), { code: "place" });
  const z = zipOf(info, owner, repo);
  if (!z) throw new Error("The release has no Mac .zip");
  const d = dir();
  fs.rmSync(d, { recursive: true, force: true });
  fs.mkdirSync(d, { recursive: true });
  const zip = path.join(d, "update.zip");
  const res = await net.fetch(z.url);
  if (!res.ok || !res.body) throw new Error(`Download failed (${res.status})`);
  const total = Number(res.headers.get("content-length")) || z.size || 0;
  const hash = crypto.createHash("sha512"), out = fs.createWriteStream(zip), reader = res.body.getReader();
  let got = 0, last = -1;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    const b = Buffer.from(value);
    hash.update(b); got += b.length;
    if (!out.write(b)) await new Promise((r) => out.once("drain", r));
    const p = total ? Math.floor((got / total) * 100) : 0;
    if (p !== last) { last = p; try { progress(p); } catch (e) {} }
  }
  await new Promise((ok, no) => out.end((e) => (e ? no(e) : ok())));
  if (z.sha512 && hash.digest("base64") !== z.sha512) throw new Error("The download doesn't match the release (sha512)");
  const unpacked = path.join(d, "new");
  await run("/usr/bin/ditto", ["-x", "-k", zip, unpacked]);
  fs.rmSync(zip, { force: true });
  const name = fs.readdirSync(unpacked).find((n) => /\.app$/.test(n));
  if (!name || !fs.existsSync(path.join(unpacked, name, "Contents", "MacOS"))) throw new Error("The download holds no LinkCore.app");
  const newApp = path.join(unpacked, name);
  try { await run("/usr/bin/xattr", ["-dr", "com.apple.quarantine", newApp]); } catch (e) { /* none to remove */ }
  pending = { version: info.version, app: newApp };
  return info.version;
}

// Where the new version goes: where the old one is, except that NetConfig.app becomes LinkCore.app in the same folder
// (unless there already is one, which is left alone).
function placeFor(old, fresh, exists = fs.existsSync) {
  const to = path.join(path.dirname(old), path.basename(fresh));
  return path.basename(old) === "NetConfig.app" && !exists(to) ? to : old;
}

const SCRIPT = `#!/bin/sh
# $1 LinkCore's process id, $2 the installed LinkCore.app, $3 the new one, $4 "open" to start it again, $5 result file,
# $6 where the new one goes
pid="$1"; old="$2"; new="$3"; again="$4"; out="$5"; to="$6"
i=0; while kill -0 "$pid" 2>/dev/null && [ $i -lt 240 ]; do sleep 0.5; i=$((i+1)); done
rm -rf "$old.old-update"
if mv "$old" "$old.old-update"; then
  if mv "$new" "$to"; then rm -rf "$old.old-update"; echo ok > "$out"
  else mv "$old.old-update" "$old"; to="$old"; echo failed > "$out"; fi
else to="$old"; echo failed > "$out"; fi
if [ "$again" = open ]; then open "$to"; fi
`;

// Starts the swap; it happens once LinkCore has closed. again: open LinkCore afterwards.
function install(again) {
  if (!pending || installing) return false;
  installing = true;
  const sh = path.join(dir(), "install.sh");
  fs.writeFileSync(sh, SCRIPT, { mode: 0o755 });
  try { fs.rmSync(resultFile(), { force: true }); } catch (e) {}
  const p = spawn("/bin/sh", [sh, String(process.pid), bundle(), pending.app, again ? "open" : "", resultFile(), placeFor(bundle(), pending.app)], { detached: true, stdio: "ignore" });
  p.unref();
  return true;
}

// At start: how the last swap went ("ok", "failed" or ""), and the leftover files are removed.
function lastResult() {
  if (process.platform !== "darwin") return "";
  let r = "";
  try { r = fs.readFileSync(resultFile(), "utf8").trim(); } catch (e) { return ""; }
  try { fs.rmSync(dir(), { recursive: true, force: true }); } catch (e) {}
  return r;
}

const ready = () => (pending ? pending.version : "");

module.exports = { placeFor, SCRIPT, zipOf, needed, canReplace, download, install, lastResult, ready };
