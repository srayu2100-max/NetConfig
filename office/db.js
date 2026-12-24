// The office server's records (24 Dec 2026). office.db holds who may do what: users, rights, sign-ins, API tokens, customers,
// collectors and the audit log. Every customer has a folder and a database of its own, with a key of its own: configs and
// device passwords are kept in it encrypted (AES-256-GCM). Deleting a customer deletes the folder and the key.
const { DatabaseSync } = require("node:sqlite"), crypto = require("crypto"), fs = require("fs"), path = require("path");
const id = () => crypto.randomBytes(9).toString("base64url"), now = () => new Date().toISOString(), sha = (t) => crypto.createHash("sha256").update(String(t)).digest("hex");

function lock(key, about, text) { const iv = crypto.randomBytes(12), c = crypto.createCipheriv("aes-256-gcm", key, iv); c.setAAD(Buffer.from(about)); const b = Buffer.concat([c.update(String(text), "utf8"), c.final()]); return Buffer.concat([iv, c.getAuthTag(), b]); }
function unlock(key, about, b) { b = Buffer.from(b); const d = crypto.createDecipheriv("aes-256-gcm", key, b.subarray(0, 12), { authTagLength: 16 }); d.setAAD(Buffer.from(about)); d.setAuthTag(b.subarray(12, 28)); return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString("utf8"); }

// The master key: in a file only this program's user can read, or in the file OFFICE_KEY_FILE names (a Docker secret).
function masterKey(dir) { const f = process.env.OFFICE_KEY_FILE || path.join(dir, "master.key");
  if (!fs.existsSync(f)) { if (process.env.OFFICE_KEY_FILE) throw new Error(`The key file ${f} isn't there.`); if (fs.existsSync(path.join(dir, "office.db"))) throw new Error("master.key is missing. Without it the kept configs and passwords can't be read: put it back from your backup."); fs.writeFileSync(f, crypto.randomBytes(32).toString("hex") + "\n", { mode: 0o600, flag: "wx" }); }
  const k = Buffer.from(fs.readFileSync(f, "utf8").trim(), "hex"); if (k.length !== 32) throw new Error(`${f} must hold 64 hexadecimal digits.`); return k; }

const MAIN = `CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL UNIQUE COLLATE NOCASE, pass TEXT, iss TEXT, sub TEXT, owner INTEGER NOT NULL DEFAULT 0, off INTEGER NOT NULL DEFAULT 0, at TEXT NOT NULL, last TEXT);
CREATE UNIQUE INDEX IF NOT EXISTS users_sub ON users(iss, sub) WHERE sub IS NOT NULL;
CREATE TABLE IF NOT EXISTS customers(id TEXT PRIMARY KEY, name TEXT NOT NULL UNIQUE COLLATE NOCASE, key BLOB NOT NULL, sched TEXT NOT NULL, next TEXT, at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS rights(user TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, customer TEXT NOT NULL REFERENCES customers(id) ON DELETE CASCADE, role TEXT NOT NULL, via TEXT NOT NULL DEFAULT 'hand', PRIMARY KEY(user, customer, via));
CREATE TABLE IF NOT EXISTS sessions(hash TEXT PRIMARY KEY, user TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, ends INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS tokens(id TEXT PRIMARY KEY, hash TEXT NOT NULL UNIQUE, name TEXT NOT NULL, kind TEXT NOT NULL, user TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, customer TEXT REFERENCES customers(id) ON DELETE CASCADE, role TEXT, at TEXT NOT NULL, last TEXT, ends INTEGER);
CREATE TABLE IF NOT EXISTS collectors(id TEXT PRIMARY KEY, customer TEXT NOT NULL REFERENCES customers(id) ON DELETE CASCADE, name TEXT NOT NULL, hash TEXT, code TEXT, codeEnds INTEGER, at TEXT NOT NULL, last TEXT, version TEXT);
CREATE TABLE IF NOT EXISTS settings(k TEXT PRIMARY KEY, v BLOB);
CREATE TABLE IF NOT EXISTS audit(seq INTEGER PRIMARY KEY, at TEXT NOT NULL, who TEXT NOT NULL, customer TEXT NOT NULL, what TEXT NOT NULL, prev TEXT NOT NULL, hash TEXT NOT NULL);`;
const CUST = `CREATE TABLE IF NOT EXISTS devices(id TEXT PRIMARY KEY, name TEXT NOT NULL, host TEXT NOT NULL, port INTEGER, proto TEXT NOT NULL, vendor TEXT NOT NULL, user TEXT NOT NULL, secret BLOB, hostkey TEXT, collector TEXT, off INTEGER NOT NULL DEFAULT 0, at TEXT NOT NULL, lastOk TEXT, lastTry TEXT, lastError TEXT);
CREATE TABLE IF NOT EXISTS configs(seq INTEGER PRIMARY KEY AUTOINCREMENT, id TEXT NOT NULL UNIQUE, device TEXT NOT NULL REFERENCES devices(id) ON DELETE CASCADE, at TEXT NOT NULL, by TEXT NOT NULL, hash TEXT NOT NULL, lines INTEGER NOT NULL, text BLOB NOT NULL);
CREATE INDEX IF NOT EXISTS configs_dev ON configs(device, seq);
CREATE TABLE IF NOT EXISTS runs(id TEXT PRIMARY KEY, at TEXT NOT NULL, ended TEXT, why TEXT NOT NULL, results TEXT NOT NULL);`;
const SCHED = { on: true, dailyAt: "02:00", everyMinutes: 0, keep: 50, webhook: "", alertChange: true, alertFail: true };

function open(dir) {
  fs.mkdirSync(path.join(dir, "customers"), { recursive: true, mode: 0o700 }); const key = masterKey(dir), sql = (f, schema) => { const d = new DatabaseSync(f); d.exec("PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000; PRAGMA secure_delete=ON;"); d.exec(schema); try { fs.chmodSync(f, 0o600); } catch (e) {} return d; };
  const main = sql(path.join(dir, "office.db"), MAIN), cache = new Map(), st = new Map(), q = (t) => { let s = st.get(t); if (!s) st.set(t, s = main.prepare(t)); return s; };
  const D = { dir, id, now, sha, key, one: (t, ...a) => q(t).get(...a), all: (t, ...a) => q(t).all(...a), run: (t, ...a) => q(t).run(...a),
    // Several changes that must all happen or none.
    tx: (f) => { main.exec("BEGIN IMMEDIATE"); try { const r = f(); main.exec("COMMIT"); return r; } catch (e) { main.exec("ROLLBACK"); throw e; } },
    set: (k, v) => D.run("INSERT INTO settings VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v", k, lock(key, `set ${k}`, JSON.stringify(v))), get: (k, or = null) => { const r = D.one("SELECT v FROM settings WHERE k=?", k); return r ? JSON.parse(unlock(key, `set ${k}`, r.v)) : or; },
    // Each line carries the hash of the line before it, so one that is changed or taken out later is noticed.
    audit: (who, customer, what) => { const t = D.one("SELECT seq,hash FROM audit ORDER BY seq DESC LIMIT 1") || { seq: 0, hash: "" }, e = [t.seq + 1, now(), String(who).slice(0, 200), customer || "", String(what).replace(/[\x00-\x1f\x7f]/g, " ").slice(0, 1000)]; D.run("INSERT INTO audit VALUES(?,?,?,?,?,?,?)", ...e, t.hash, sha(t.hash + "\n" + JSON.stringify(e))); },
    auditOk: () => { let prev = "", n = 0; for (const r of main.prepare("SELECT * FROM audit ORDER BY seq").iterate()) { if (r.seq !== n + 1 || r.prev !== prev || r.hash !== sha(prev + "\n" + JSON.stringify([r.seq, r.at, r.who, r.customer, r.what]))) return { ok: false, at: r.seq, count: n }; prev = r.hash; n++; } return { ok: true, count: n }; },
    customer: (cid) => { if (cache.has(cid)) return cache.get(cid); const c = D.one("SELECT * FROM customers WHERE id=?", cid); if (!c) return null; const home = path.join(dir, "customers", cid); fs.mkdirSync(home, { recursive: true, mode: 0o700 });
      const ck = Buffer.from(unlock(key, `customer ${cid}`, c.key), "hex"), db = sql(path.join(home, "configs.db"), CUST), s2 = new Map(), p = (t) => { let s = s2.get(t); if (!s) s2.set(t, s = db.prepare(t)); return s; };
      const X = { id: cid, home, one: (t, ...a) => p(t).get(...a), all: (t, ...a) => p(t).all(...a), run: (t, ...a) => p(t).run(...a), seal: (about, text) => lock(ck, about, text), read: (about, b) => unlock(ck, about, b), close: () => db.close(), get sched() { return { ...SCHED, ...JSON.parse(D.one("SELECT sched FROM customers WHERE id=?", cid).sched) }; }, get name() { return D.one("SELECT name FROM customers WHERE id=?", cid).name; } }; cache.set(cid, X); return X; },
    addCustomer: (name) => { const cid = id().replace(/^-/, "x"); D.run("INSERT INTO customers VALUES(?,?,?,?,NULL,?)", cid, name, lock(key, `customer ${cid}`, crypto.randomBytes(32).toString("hex")), JSON.stringify(SCHED), now()); return cid; },
    dropCustomer: (cid) => { const X = D.customer(cid); if (!X) return; X.close(); cache.delete(cid); D.run("DELETE FROM customers WHERE id=?", cid); fs.rmSync(X.home, { recursive: true, force: true }); main.exec("PRAGMA wal_checkpoint(TRUNCATE)"); },
    close: () => { for (const x of cache.values()) x.close(); main.close(); } };
  return D;
}
module.exports = { open, SCHED, lock, unlock };
