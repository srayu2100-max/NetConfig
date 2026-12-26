// The installed app must know which repository its updates come from (electron/releases.js), and ask there for the file.
//   node scripts/test-releases.cjs                       with a stand-in for the installed app's files
//   node scripts/test-releases.cjs <app.asar> <repo>     the built app's own files (.github/workflows/build.yml)
const fs = require("fs"), os = require("os"), path = require("path");
let bad = 0;
const is = (name, got, want) => { const ok = got === want; if (!ok) bad++; console.log(`${ok ? "ok  " : "FAIL"} ${name}: ${got}${ok ? "" : ` (expected ${want})`}`); };

const [asar, repo] = process.argv.slice(2);
if (asar) {
  const { releases } = require(path.resolve(asar, "electron", "releases.js"));
  const r = releases(path.dirname(path.resolve(asar)));
  is("the built app updates from", `${r.owner}/${r.repo}`, `${require("../package.json").build.publish[0].owner}/${repo}`);
} else {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "ncrel-"));
  // As installed: package.json without "build", and app-update.yml in the resources folder.
  fs.mkdirSync(path.join(root, "app", "electron"), { recursive: true });
  fs.copyFileSync(path.join(__dirname, "..", "electron", "releases.js"), path.join(root, "app", "electron", "releases.js"));
  fs.writeFileSync(path.join(root, "app", "package.json"), JSON.stringify({ name: "netconfig", version: "1.0.0" }));
  const { releases } = require(path.join(root, "app", "electron", "releases.js"));
  is("no address anywhere", JSON.stringify(releases(root)), '{"owner":"","repo":""}');
  fs.writeFileSync(path.join(root, "app-update.yml"), "owner: someone\nrepo: NetConfig-Downloads\nprovider: github\nreleaseType: release\nupdaterCacheDirName: netconfig-updater\n");
  const r = releases(root);
  is("installed app", `${r.owner}/${r.repo}`, "someone/NetConfig-Downloads");

  // The address the unsigned Mac update downloads from (macupdate.js, with Electron stood in for).
  const Module = require("module"), load = Module._load;
  Module._load = (n, ...a) => (n === "electron" ? { app: {}, net: {} } : load(n, ...a));
  const { zipOf, placeFor, SCRIPT } = require("../electron/macupdate");
  Module._load = load;
  const info = { version: "1.2.3", files: [{ url: "LinkCore-1.2.3-mac.zip", sha512: "x" }] };
  is("update file", zipOf(info, r.owner, r.repo).url, "https://github.com/someone/NetConfig-Downloads/releases/download/v1.2.3/LinkCore-1.2.3-mac.zip");
  let said = "";
  try { zipOf(info, "", ""); } catch (e) { said = e.message; }
  is("no address is said plainly", said, "LinkCore doesn't know where its releases are");
  // The swap itself: NetConfig.app becomes LinkCore.app, and any other name stays.
  is("NetConfig.app becomes", placeFor("/Applications/NetConfig.app", "/x/new/LinkCore.app", () => false), "/Applications/LinkCore.app");
  is("with a LinkCore.app there already", placeFor("/Applications/NetConfig.app", "/x/new/LinkCore.app", () => true), "/Applications/NetConfig.app");
  is("LinkCore.app stays", placeFor("/Applications/LinkCore.app", "/x/new/LinkCore.app", () => true), "/Applications/LinkCore.app");
  const apps = path.join(root, "Applications"), old = path.join(apps, "NetConfig.app"), to = path.join(apps, "LinkCore.app"), sh = path.join(root, "install.sh"), out = path.join(root, "result");
  fs.writeFileSync(sh, SCRIPT);
  const swap = (fresh) => { fs.rmSync(apps, { recursive: true, force: true }); fs.mkdirSync(old, { recursive: true }); fs.writeFileSync(path.join(old, "v"), "old"); if (fresh) { fs.mkdirSync(fresh); fs.writeFileSync(path.join(fresh, "v"), "new"); }
    require("child_process").spawnSync("/bin/sh", [sh, "999999999", old, fresh || path.join(root, "none"), "", out, to]); return `${fs.readFileSync(out, "utf8").trim()}: ${fs.readdirSync(apps).map((n) => `${n} ${fs.readFileSync(path.join(apps, n, "v"), "utf8")}`).join(", ")}`; };
  is("the swap", swap(path.join(root, "LinkCore.app")), "ok: LinkCore.app new");
  is("a swap that fails puts the old one back", swap(""), "failed: NetConfig.app old");
  const dev = require("../electron/releases").releases(path.join(root, "nowhere"));
  is("npm start", `${dev.owner}/${dev.repo}`, ["owner", "repo"].map((k) => require("../package.json").build.publish[0][k]).join("/"));
  fs.rmSync(root, { recursive: true, force: true });
}
process.exit(bad ? 1 : 0);
