// Where NetConfig's releases are: the repository its updates and its download page come from (updater.js).
// The installer build writes it beside the app, in app-update.yml. It can't be read from package.json there, because
// electron-builder leaves the "build" part out of the installed app: up to 1.0.31 unsigned Macs had no address to download
// an update from. package.json is for `npm start`.
const fs = require("fs");
const path = require("path");

function releases(resources = process.resourcesPath) {
  try {
    const yml = fs.readFileSync(path.join(resources, "app-update.yml"), "utf8");
    const of = (k) => (new RegExp(`^${k}:\\s*['"]?([\\w.-]+)['"]?\\s*$`, "m").exec(yml) || [])[1] || "";
    if (of("owner") && of("repo")) return { owner: of("owner"), repo: of("repo") };
  } catch (e) { /* not the installed app */ }
  const { build } = require("../package.json");
  const pub = [].concat((build && build.publish) || [])[0] || {};
  return { owner: pub.owner || "", repo: pub.repo || "" };
}

module.exports = { releases };
