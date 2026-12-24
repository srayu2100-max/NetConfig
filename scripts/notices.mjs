// The licence texts of the open-source parts inside NetConfig. Their licences ask that these texts go with every copy.
// vite.config.mts calls it on each build with the files that went into the page, so the list follows the libraries that
// are really used, and puts the result in dist/THIRD-PARTY-NOTICES.txt (Settings & Help › About shows it).
import fs from "fs"; import path from "path";
const ROOT = path.join(import.meta.dirname, "..");
const LICENCE_FILE = /^(licen[cs]e|copying|unlicense|notice|third[-_]party[-_]notices)([-_.].*)?$/i;
const MIT = `Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.`;

// The package folder a bundled file is in: "/x/node_modules/@a/b/c.js" → "/x/node_modules/@a/b".
const folderOf = (id) => { const m = /^(.*[\\/]node_modules[\\/](?:@[^\\/]+[\\/])?[^\\/]+)[\\/]/.exec(id.replace(/^\0+/, "").split("?")[0]); return m && m[1]; };

// Every package that goes to the customer: the desktop app's own (package-lock.json, without the development ones) and
// those in the page. Answers [{ name, version, licence, home, text }], by name.
export function shipped(ids = []) {
  const lock = JSON.parse(fs.readFileSync(path.join(ROOT, "package-lock.json"), "utf8")).packages;
  const dirs = new Set(Object.keys(lock).filter((k) => k && !lock[k].dev).map((k) => path.join(ROOT, k)));
  for (const id of ids) { const d = folderOf(id); if (d) dirs.add(d); }
  const out = new Map();
  for (const d of dirs) {
    if (!fs.existsSync(path.join(d, "package.json"))) continue;   // an optional part that isn't for this computer
    const p = JSON.parse(fs.readFileSync(path.join(d, "package.json"), "utf8")); if (!p.name || !p.version) continue;
    const licence = typeof p.license === "string" ? p.license : p.license?.type || (p.licenses || []).map((x) => x.type).join(" OR ");
    const by = typeof p.author === "string" ? p.author : p.author?.name || "";
    const home = String(p.repository?.url || p.repository || p.homepage || `https://www.npmjs.com/package/${p.name}`).replace(/^git\+/, "").replace(/\.git$/, "")
      .replace(/^(?:git@github\.com:|(?:ssh|git):\/\/(?:git@)?github\.com\/|http:\/\/github\.com\/|github:)/, "https://github.com/").replace(/^(?=[\w.-]+\/[\w.-]+$)/, "https://github.com/");
    let text = fs.readdirSync(d).filter((f) => LICENCE_FILE.test(f) && fs.statSync(path.join(d, f)).isFile()).sort().map((f) => fs.readFileSync(path.join(d, f), "utf8").trim()).join("\n\n");
    // A few packages name the MIT licence without a file of their own.
    if (!text && /\bMIT\b/.test(licence)) text = `MIT License${by ? `\n\nAuthor: ${by}` : ""}\n\n${MIT}`;
    out.set(`${p.name}@${p.version}`, { name: p.name, version: p.version, licence, home, text });
  }
  return [...out.values()].sort((a, b) => a.name.localeCompare(b.name, "en"));
}

export function notices(ids = []) {
  const list = shipped(ids), without = list.filter((x) => !x.text).map((x) => x.name);
  if (without.length) throw new Error(`No licence text for ${without.join(", ")}: add it in scripts/notices.mjs before NetConfig is given to customers.`);
  const line = "=".repeat(80), part = (title, about, text) => `${line}\n${title}\n${about}\n${line}\n\n${text}\n`;
  return [`NetConfig contains the open-source parts below. They belong to their authors and keep their own licences.
The source of each part is at the address given with it. ssh2 is changed for NetConfig; the others are unchanged.
Electron and Chromium: their licence texts are inside the app, in Contents/Resources (LICENSE.electron.txt and
LICENSES.chromium.html). iperf3 (ESnet, BSD-3-Clause): Contents/Resources/iperf3/LICENSE-iperf3.txt.
`, part("IEEE MAC vendor list (oui-data)", "BSD-2-Clause · https://github.com/silverwind/oui-data", fs.readFileSync(path.join(ROOT, "public/netconfig/oui-LICENSE.txt"), "utf8").trim()),
    ...list.map((x) => part(`${x.name} ${x.version}`, `${x.licence || "see the text"} · ${x.home}`, x.text))].join("\n");
}
