// On a Mac: the app is called LinkCore, and still uses the data folder and the keychain entry of NetConfig, its name up
// to 1.0.34 (electron/identity.js), so saved passwords open after the update. The build runs it (.github/workflows/build.yml):
//   npx electron scripts/check-mac-keychain.cjs
require("../electron/identity");
const { app, safeStorage, Menu } = require("electron");
const path = require("path"), { spawnSync } = require("child_process");
let bad = 0;
const ok = (c, name) => { if (!c) bad++; console.log(`${c ? "ok  " : "FAIL"} ${name}`); };
setTimeout(() => { console.log("FAIL no answer in 60 seconds"); process.exit(1); }, 60000);
app.whenReady().then(() => {
  ok(app.getName() === "LinkCore", `the app's name is ${app.getName()}`);
  ok(path.basename(app.getPath("userData")) === "NetConfig", `the data folder is ${app.getPath("userData")}`);
  const m = Menu.getApplicationMenu(), labels = m ? m.items.flatMap((i) => (i.submenu ? i.submenu.items.map((x) => x.label) : [])) : [];
  ok(!labels.some((l) => /NetConfig/.test(l)), `the menu bar doesn't say NetConfig: ${labels.filter(Boolean).slice(0, 6).join(", ")}`);
  if (process.platform === "darwin") {
    ok(labels.includes("Quit LinkCore"), "the menu bar says Quit LinkCore");
    ok(safeStorage.decryptString(safeStorage.encryptString("secret")) === "secret", "the keychain locks and opens a password");
    const has = (s) => spawnSync("/usr/bin/security", ["find-generic-password", "-s", s]).status === 0;
    ok(has("NetConfig Safe Storage"), "the keychain entry is NetConfig Safe Storage");
    ok(!has("LinkCore Safe Storage"), "there is no second entry named LinkCore Safe Storage");
  }
  app.exit(bad ? 1 : 0);
});
