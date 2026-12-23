// Runs the built app's Bluetooth scan (electron/survey.js) on a Mac and checks that it answers. A build machine has no
// Bluetooth, so an answer such as "no Bluetooth LE" or "not allowed" passes; a script that fails or never answers doesn't.
// Use: ELECTRON_RUN_AS_NODE=1 NetConfig.app/Contents/MacOS/NetConfig scripts/check-mac-bluetooth.cjs …/app.asar
const path = require("path");
const S = require(path.join(path.resolve(process.argv[2] || path.join(__dirname, "..")), "electron", "survey.js"));
S.bleScan({ seconds: 3 }).then((r) => { console.log("Bluetooth scan:", JSON.stringify(r).slice(0, 600)); const ok = r.ok || typeof r.state === "number"; console.log(ok ? "the Bluetooth scan answers" : "the Bluetooth scan FAILED"); process.exit(ok ? 0 : 1); });
