// NetConfig's own licence and those of the parts inside it: the texts go with the app and with the office server, every
// part has one, and no part has a licence that a paid, closed app can't use. Needs `npm run build` first.
import fs from "fs"; import path from "path"; import { shipped } from "./notices.mjs";
const ROOT = path.join(import.meta.dirname, ".."), read = (f) => fs.readFileSync(path.join(ROOT, f), "utf8");
let bad = 0; const say = (ok, m, more = "") => { if (!ok) bad++; console.log(`  ${ok ? "✓" : "✗"} ${m}${ok ? "" : ` ${more}`}`); };
const own = read("LICENSE"), pkg = JSON.parse(read("package.json"));
say(/All rights reserved/.test(own) && !/Permission is hereby granted/.test(own) && pkg.license === "SEE LICENSE IN LICENSE", "NetConfig has its own licence, not MIT");
say(read("dist/LICENSE.txt") === own, "the licence goes with the app");
const n = read("dist/THIRD-PARTY-NOTICES.txt");
for (const p of ["react", "react-dom", "@xterm/xterm", "lucide-react", "diff", "jspdf", "ssh2", "@novnc/novnc", "@devolutions/iron-remote-desktop-rdp", "zmodem.js", "trzsz", "electron-updater"])
  say(new RegExp(`^${p.replace(/[/.]/g, "\\$&")} \\d`, "m").test(n), `the notices have ${p}`);
const list = shipped(), names = new Set(list.map((x) => x.name));
say(Object.keys(pkg.dependencies).every((d) => names.has(d)), "every library of the desktop app is in the list");
const copyleft = [...n.matchAll(/^(\S+ \d\S*)\n(.*) · http/gm)].filter((m) => /\b(A?GPL|LGPL|SSPL|BUSL)\b|GPL-/.test(m[2]) && !/ OR /.test(m[2]));
say(!copyleft.length, "none asks for NetConfig's own source to be given away (GPL and the like)", copyleft.map((m) => m[1]).join(", "));
console.log(bad ? `${bad} failed` : "PASS"); process.exit(bad ? 1 : 0);
