// "Encrypt saved data" (Settings › Your data; owner, 24 Dec 2026: "can you make resovel and make it better", on the list
// that said saved configs are not encrypted). Off until turned on. When on, the data file, the daily copies, new scheduled
// configs still waiting for the page, and Back up all data are encrypted with AES-256-GCM.
//   - One random data key. Every file carries it at its top, locked twice: by the computer's keychain (so NetConfig opens
//     without asking) and by a recovery code (PBKDF2-SHA256), for another computer or a lost keychain.
//   - It is a switch, not always on: an app that isn't signed by Apple looks like a new app to the keychain after every
//     update, so macOS can ask for the Mac's password again.
//   - If the keychain says no, nothing is opened as empty and nothing is saved over: the page asks for the code (main.js).
// A locked file: MAGIC, one line of JSON (the two locked keys), then 12 bytes IV, 16 bytes tag and the text encrypted.
// The first line is part of what the tag covers, so a changed file doesn't open.
const crypto = require("crypto"), fs = require("fs"), path = require("path");
const { safeStorage } = require("electron");

const MAGIC = Buffer.from("NCLOCK1\n"), ROUNDS = 600000, ABC = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
let now = null;        // { head, key } while encryption is on
let old = null;        // the key just turned off, still needed to read what isn't written again yet
let stuck = false;     // the data file is locked and couldn't be opened yet: nothing may be written
let pending = null;    // the code shown, before the person has typed its last part

class Locked extends Error { constructor(m) { super(m || "The file is locked."); this.code = "LOCKED"; } }
const hasKeychain = () => { try { return safeStorage.isEncryptionAvailable(); } catch (e) { return false; } };
const isLocked = (b) => Buffer.isBuffer(b) && b.length > MAGIC.length && b.subarray(0, MAGIC.length).equals(MAGIC);
const enc = (key, about, plain) => { const iv = crypto.randomBytes(12), c = crypto.createCipheriv("aes-256-gcm", key, iv); c.setAAD(about); const body = Buffer.concat([c.update(plain), c.final()]); return Buffer.concat([iv, c.getAuthTag(), body]); };
const dec = (key, about, b) => { const d = crypto.createDecipheriv("aes-256-gcm", key, b.subarray(0, 12), { authTagLength: 16 }); d.setAAD(about); d.setAuthTag(b.subarray(12, 28)); return Buffer.concat([d.update(b.subarray(28)), d.final()]); };

// 25 letters and digits (125 bits), without I, L, O and U; those typed by mistake are read as what they look like.
const newCode = () => { let s = ""; for (const x of crypto.randomBytes(25)) s += ABC[x & 31]; return s.match(/.{5}/g).join("-"); };
const cleanCode = (s) => String(s || "").toUpperCase().replace(/[IL]/g, "1").replace(/O/g, "0").replace(/[^0-9A-Z]/g, "");
const codeKey = (code, salt) => crypto.pbkdf2Sync(cleanCode(code), salt, ROUNDS, 32, "sha256");

function makeHead(key, code) {
  const salt = crypto.randomBytes(16);
  return { v: 1, id: crypto.randomBytes(8).toString("hex"), chain: safeStorage.encryptString(key.toString("base64")).toString("base64"), salt: salt.toString("base64"), code: enc(codeKey(code, salt), Buffer.from("code"), key).toString("base64") };
}
const lockWith = (k, text) => { const line = Buffer.from(JSON.stringify(k.head) + "\n"); return Buffer.concat([MAGIC, line, enc(k.key, line, Buffer.from(text, "utf8"))]); };

// Opens a file's bytes: { text, head, key }. Throws Locked when neither the keychain nor the code opens it, and another
// error when the file itself is damaged.
function open(b, code) {
  if (!isLocked(b)) return { text: b.toString("utf8"), head: null, key: null };
  const end = b.indexOf(10, MAGIC.length); if (end < 0) throw new Error("The file is damaged.");
  const line = b.subarray(MAGIC.length, end + 1); let head; try { head = JSON.parse(line.toString("utf8")); } catch (e) { throw new Error("The file is damaged."); }
  let key = null;
  if (code) { try { key = dec(codeKey(code, Buffer.from(head.salt, "base64")), Buffer.from("code"), Buffer.from(head.code, "base64")); } catch (e) { throw new Locked("That recovery code doesn't open this file."); } }
  else if (now && now.head.id === head.id) key = now.key;
  else if (old && old.head.id === head.id) key = old.key;
  else { try { key = Buffer.from(safeStorage.decryptString(Buffer.from(head.chain, "base64")), "base64"); } catch (e) { throw new Locked(); } if (key.length !== 32) throw new Locked(); }
  let text; try { text = dec(key, line, b.subarray(end + 1)).toString("utf8"); } catch (e) { throw new Error("The file is damaged."); }
  return { text, head, key };
}

// What is written: encrypted while encryption is on, else as it is.
const seal = (text) => { if (stuck) throw new Locked("NetConfig's data is locked. Open NetConfig and type the recovery code."); return now ? lockWith(now, text) : Buffer.from(text, "utf8"); };
const on = () => !!now, isStuck = () => stuck, setStuck = () => { stuck = true; now = null; };
// Follows the data file that was opened: an encrypted one turns encryption on. Reading never turns it off, and nothing
// changes while it is being turned off, so a job that reads at that moment can't undo it.
const follow = (o) => { stuck = false; if (o.head && !old && !(now && now.head.id === o.head.id)) now = { head: o.head, key: o.key }; };
// After the code was used: the same key, locked for this computer's keychain too. The recovery code stays the same.
const adopt = (o) => { stuck = false; now = { key: o.key, head: hasKeychain() ? { ...o.head, chain: safeStorage.encryptString(o.key.toString("base64")).toString("base64") } : o.head }; };

function begin() { if (now || stuck) return { ok: false, message: "Encryption is already on." }; if (!hasKeychain()) return { ok: false, message: "This computer has no keychain, so NetConfig can't encrypt its data." }; pending = newCode(); return { ok: true, code: pending }; }
// The last five letters of the code are typed back, so it was really written down.
function confirm(last) {
  if (!pending) return { ok: false, message: "Start again." };
  if (cleanCode(last) !== pending.slice(-5)) return { ok: false, message: "That isn't the last part of the code." };
  const key = crypto.randomBytes(32), was = now; now = { key, head: makeHead(key, pending) }; pending = null; return { ok: true, undo: () => { now = was; } };
}

// Turning it off: from here files are written plain, while the key stays at hand to read them. undo turns it on again.
function pause() { old = now; now = null; return { undo: () => { now = old; old = null; }, done: () => { old = null; } }; }

// Writes each file again as it should be now (encrypted, or plain after turning it off). A file that doesn't open is left.
async function sweep(files) {
  let left = 0;
  for (const f of files) {
    try {
      const b = await fs.promises.readFile(f), o = open(b); if (now ? (o.head && o.head.id === now.head.id) : !o.head) continue;
      const tmp = `${f}.tmp`; await fs.promises.writeFile(tmp, seal(o.text), { mode: 0o600 }); await fs.promises.rename(tmp, f);
    } catch (e) { if (e.code !== "ENOENT") left++; }
  }
  return left;
}
const listCopies = async (dir) => { try { return (await fs.promises.readdir(dir)).filter((f) => /\.json$/.test(f)).map((f) => path.join(dir, f)); } catch (e) { return []; } };

module.exports = { open, seal, on, isStuck, setStuck, follow, adopt, begin, confirm, pause, sweep, listCopies, isLocked, hasKeychain, Locked };
