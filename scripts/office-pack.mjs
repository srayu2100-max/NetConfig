// Makes NetConfig-Office-<version>.tar.gz: the office server and collector with all they need, for any computer with Node.js 22.13
// or newer, or Docker. Nothing has to be downloaded after unpacking. Run: node scripts/office-pack.mjs [folder to put it in]
import fs from "fs"; import path from "path"; import { execFileSync } from "child_process";
const root = path.join(import.meta.dirname, ".."), version = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8")).version, out = path.resolve(process.argv[2] || path.join(root, "release")), name = `NetConfig-Office-${version}`, dir = path.join(out, name);
const FILES = ["ask", "audit", "cfgbackup", "datalock", "extvault", "fips", "localterm", "mcp", "mosh", "recmask", "sysssh", "terminal", "trouble"], MODULES = ["ssh2", "asn1", "safer-buffer", "bcrypt-pbkdf", "tweetnacl", "@noble/post-quantum", "@noble/ciphers", "@noble/curves", "@noble/hashes"];
fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(path.join(dir, "electron"), { recursive: true });
fs.cpSync(path.join(root, "office"), path.join(dir, "office"), { recursive: true, filter: (f) => !/(Dockerfile|compose\.yml|README\.md)$/.test(f) }); for (const f of ["Dockerfile", "compose.yml", "README.md"]) fs.copyFileSync(path.join(root, "office", f), path.join(dir, f));
for (const f of FILES) fs.copyFileSync(path.join(root, "electron", `${f}.js`), path.join(dir, "electron", `${f}.js`));
// ssh2 as patched for NetConfig (patches/). Its compiled parts are left out: they fit one kind of computer, and it works without them.
for (const m of MODULES) fs.cpSync(path.join(root, "node_modules", m), path.join(dir, "node_modules", m), { recursive: true, filter: (f) => !/\/(build|src|test|examples|\.github)(\/|$)|\.(node|map|d\.ts)$/.test(f.slice(path.join(root, "node_modules", m).length)) });
fs.copyFileSync(path.join(root, "LICENSE"), path.join(dir, "LICENSE"));   // the libraries' own licence files are in node_modules
fs.writeFileSync(path.join(dir, "package.json"), JSON.stringify({ name: "netconfig-office", version, private: true, license: "SEE LICENSE IN LICENSE", engines: { node: ">=22.13" }, scripts: { start: "node office/main.js serve" } }, null, 2));
execFileSync("tar", ["-czf", `${name}.tar.gz`, name], { cwd: out, env: { ...process.env, COPYFILE_DISABLE: "1" } }); fs.rmSync(dir, { recursive: true, force: true }); console.log(path.join(out, `${name}.tar.gz`), `${(fs.statSync(path.join(out, `${name}.tar.gz`)).size / 1e6).toFixed(1)} MB`);
