#!/usr/bin/env node
// Makes NetConfig licence keys for Talio Enterprise (electron/license.js and src/lib/license.ts check them).
//
//   node scripts/license-make.cjs --new-keys talio-license-private.pem
//       makes a new signing key pair: the private key goes in that file (keep it safe and out of git); the public key
//       is printed, for PUBLIC_KEY in electron/license.js, src/lib/license.ts and server/license-worker.mjs. Only
//       needed once: a new pair makes every key already sent out stop working.
//
//   node scripts/license-make.cjs --private talio-license-private.pem --licensee "Acme Hotels Co., Ltd." \
//        [--email it@acme.example] [--seats 10] [--days 365 | --expires 2027-12-31] [--edition Enterprise] \
//        [--server https://talio-license.<account>.workers.dev] [--id TE-0001]
//       prints the key to send to the licensee. With --server, the key must be activated online (server/
//       license-worker.mjs) and can be used on at most --seats computers at a time. Without it, the key works offline
//       on any number of computers.
const crypto = require("crypto");
const fs = require("fs");

const a = process.argv.slice(2), opt = {};
for (let i = 0; i < a.length; i++) if (a[i].startsWith("--")) { const k = a[i].slice(2); opt[k] = a[i + 1] && !a[i + 1].startsWith("--") ? a[++i] : true; }
const die = (m) => { console.error(m); process.exit(1); };

if (opt["new-keys"]) {
  const file = String(opt["new-keys"]);
  if (fs.existsSync(file)) die(`${file} is already there. Pick another name; a new pair makes every key already sent out stop working.`);
  const { publicKey, privateKey } = crypto.generateKeyPairSync("ed25519");
  fs.writeFileSync(file, privateKey.export({ type: "pkcs8", format: "pem" }), { mode: 0o600 });
  console.log(`Private key saved in ${file}. Keep it safe; never put it in git.\nPublic key (PUBLIC_KEY): ${publicKey.export({ format: "jwk" }).x}`);
  process.exit(0);
}

if (!opt.private || !opt.licensee) die("Needs --private <file.pem> and --licensee \"Name\". See the top of this file.");
const priv = crypto.createPrivateKey(fs.readFileSync(String(opt.private), "utf8"));
const day = (t) => new Date(t).toISOString().slice(0, 10);
if (opt.expires && !/^\d{4}-\d{2}-\d{2}$/.test(opt.expires)) die("--expires is a date: 2027-12-31");
if (opt.server && !/^https:\/\//.test(opt.server)) die("--server is the https address of the licence server.");
const info = {
  v: 1, product: "NetConfig", issuer: "Talio Enterprise", licensee: String(opt.licensee).trim(),
  ...(opt.email ? { email: String(opt.email) } : {}),
  edition: String(opt.edition || "Enterprise"),
  seats: Math.max(1, parseInt(opt.seats, 10) || 1),
  issued: day(Date.now()),
  ...(opt.expires ? { expires: opt.expires } : opt.days ? { expires: day(Date.now() + (parseInt(opt.days, 10) || 365) * 86400000) } : {}),
  ...(opt.server ? { server: String(opt.server).replace(/\/+$/, "") } : {}),
  id: String(opt.id || "TE-" + crypto.randomBytes(6).toString("hex").toUpperCase()),
};
const det = Buffer.from(JSON.stringify(info)).toString("base64url");
const key = `NCL1.${det}.${crypto.sign(null, Buffer.from(det), priv).toString("base64url")}`;
console.error(JSON.stringify(info, null, 2));
console.log(key);
