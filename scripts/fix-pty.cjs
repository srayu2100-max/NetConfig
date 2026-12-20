// node-pty's ready-made Mac builds come without the "can run" bit on spawn-helper (posix_spawnp failed): set it,
// so the installer carries it as a program (npm install runs this, package.json postinstall).
const fs = require("fs"), path = require("path");
for (const a of ["darwin-arm64", "darwin-x64"]) {
  const f = path.join(__dirname, "..", "node_modules", "node-pty", "prebuilds", a, "spawn-helper");
  try { fs.chmodSync(f, 0o755); } catch (e) {}
}
