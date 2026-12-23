// Ed25519 keys for the tests. ssh2 1.17's generator drops a leading zero byte of the public key, so about 1 key in 256 is
// broken and the test that uses it fails for no reason of ours (it did in CI, 23 Dec 2026). A broken one is made again.
// Only the generator does this: NetConfig itself makes no keys, and reads such a key correctly.
const { utils } = require("ssh2");
exports.ed25519 = (o = {}) => { for (;;) { const k = utils.generateKeyPairSync("ed25519", o); if (!(utils.parseKey(k.private, o.passphrase) instanceof Error) && !(utils.parseKey(k.public) instanceof Error) && Buffer.from(k.public.split(" ")[1], "base64").length === 51) return k; } };
