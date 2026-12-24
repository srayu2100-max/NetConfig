// Known security holes and end-of-support dates (owner, 24 Dec 2026, from the NCM tools report). The page works out which
// software and version each device runs (src/netconfig/nccm/vuln.ts); this file asks the public lists and keeps the answers:
//   NVD (nvd.nist.gov)       the CVEs of one exact version, by its CPE name ("cpe:2.3:o:cisco:ios_xe:17.9.4:…")
//   CISA KEV (cisa.gov)      which of them attackers are known to use
//   endoflife.date           when each release stops getting updates
// Only a software name and version leave this computer: no device name, address, serial number or config. Nothing is
// asked until the person presses Check now. NVD allows 5 questions in 30 seconds, or 50 with the person's own free key.
// "virtualMatchString" is not used: it answers for every version of the product, whatever version is asked for.
const { app, ipcMain, safeStorage } = require("electron");
const fs = require("fs"), path = require("path");
const BASE = { nvd: "https://services.nvd.nist.gov/rest/json/cves/2.0", kev: "https://www.cisa.gov/sites/default/files/feeds/known_exploited_vulnerabilities.json", eol: "https://endoflife.date/api/v1/products" };
const FILE = () => path.join(app.getPath("userData"), "vuln-cache.json"), KEYFILE = () => path.join(app.getPath("userData"), "nvd-key.bin");
const DAY = 864e5, WAIT = { key: 700, none: 6200, retry: 10000 };
// What may be asked: only these products, so nothing else can be put in the address.
const CPE = /^cpe:2\.3:o:(cisco:(ios|ios_xe|nx-os)|juniper:(junos|junos_os_evolved)|fortinet:fortios|hpe:arubaos-cx|mikrotik:routeros):[a-z0-9._\\()-]{1,60}:[a-z0-9.*_-]{1,30}(:\*){6}$/;
const EOL = ["cisco-ios-xe", "fortios", "routeros"];

let mem = null;
function cache() {
  if (mem) return mem;
  try { mem = JSON.parse(fs.readFileSync(FILE(), "utf8")); } catch (e) { mem = null; }
  if (!mem || typeof mem !== "object") mem = {};
  for (const k of ["cves", "eol"]) if (!mem[k] || typeof mem[k] !== "object") mem[k] = {};
  return mem;
}
function save() {
  const c = cache(); for (const [k, v] of Object.entries(c.cves)) if (!(Date.now() - new Date(v.at).getTime() < 120 * DAY)) delete c.cves[k];
  try { fs.writeFileSync(FILE() + ".tmp", JSON.stringify(c)); fs.renameSync(FILE() + ".tmp", FILE()); } catch (e) {}
}
const young = (x, ms) => !!x && Date.now() - new Date(x.at).getTime() < ms;

// The person's own NVD key, sealed by the keychain; the page only gets its last four characters.
let nvdKey;
function key() { if (nvdKey !== undefined) return nvdKey; try { const raw = fs.readFileSync(KEYFILE()); nvdKey = safeStorage.isEncryptionAvailable() ? safeStorage.decryptString(raw) : raw.toString("utf8"); } catch (e) { nvdKey = ""; } return nvdKey; }
function setKey(k) {
  k = String(k || "").trim();
  if (k && !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(k)) return { ok: false, message: "That doesn't look like an NVD API key (like 1a2b3c4d-1234-1234-1234-1a2b3c4d5e6f)." };
  try { if (!k) fs.rmSync(KEYFILE(), { force: true }); else fs.writeFileSync(KEYFILE(), safeStorage.isEncryptionAvailable() ? safeStorage.encryptString(k) : Buffer.from(k, "utf8"), { mode: 0o600 }); }
  catch (e) { return { ok: false, message: `The key couldn't be saved: ${e.message}` }; }
  nvdKey = k; return { ok: true, keyHint: k ? `…${k.slice(-4)}` : "" };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function getJson(url, headers = {}, ms = 60000) {
  const ac = new AbortController(), t = setTimeout(() => ac.abort(), ms);
  try {
    const r = await fetch(url, { headers: { Accept: "application/json", "User-Agent": "NetConfig", ...headers }, signal: ac.signal });
    if (!r.ok) { const e = new Error(`HTTP ${r.status}`); e.status = r.status; throw e; }
    return await r.json();
  } finally { clearTimeout(t); }
}
const why = (e, who) => (e.name === "AbortError" ? `${who} didn't answer in time.` : e.status === 403 || e.status === 429 ? `${who} is limiting questions right now. Wait a minute, then check again.`
  : e.status ? `${who} answered HTTP ${e.status}.` : `${who} couldn't be reached: ${e.message}`);

// One question to NVD at a time, spaced as its rules ask, and asked again twice when it is busy.
let line = Promise.resolve(), lastAsk = 0;
function askNvd(cpe) {
  const run = async () => {
    for (let n = 0; ; n++) {
      const k = key(), wait = lastAsk + (k ? WAIT.key : WAIT.none) - Date.now(); if (wait > 0) await sleep(wait);
      lastAsk = Date.now();
      try { return await getJson(`${BASE.nvd}?cpeName=${encodeURIComponent(cpe)}&resultsPerPage=2000`, k ? { apiKey: k } : {}); }
      catch (e) { if (n >= 2 || ![403, 429, 500, 502, 503, 504].includes(e.status)) throw e; await sleep(WAIT.retry * (n + 1)); }
    }
  };
  const p = line.then(run); line = p.catch(() => {}); return p;
}

// One NVD record with only what the page shows. The score is the newest CVSS version's, NVD's own before the vendor's.
function slim(c) {
  const m = c.metrics || {}, list = m.cvssMetricV40 || m.cvssMetricV31 || m.cvssMetricV30 || m.cvssMetricV2 || [];
  const best = list.find((x) => x.type === "Primary") || list[0], d = (best && best.cvssData) || {};
  const refs = c.references || [], ref = refs.find((r) => (r.tags || []).includes("Vendor Advisory") && /^https?:/i.test(r.url)) || null;
  // Some CVEs only count on certain hardware: NVD then joins the software AND a list of models.
  const conf = c.configurations || [], hwOf = (x) => (x.nodes || []).flatMap((n) => n.cpeMatch || []).filter((y) => /^cpe:2\.3:h:/.test(y.criteria)).map((y) => y.criteria.split(":")[4].replace(/\\/g, "").replace(/_/g, " "));
  const hw = conf.length && conf.every((x) => hwOf(x).length) ? [...new Set(conf.flatMap(hwOf))] : [];
  return { id: String(c.id), score: typeof d.baseScore === "number" ? d.baseScore : null, sev: String(d.baseSeverity || (best && best.baseSeverity) || "").toLowerCase(), vector: d.vectorString || "",
    text: String(((c.descriptions || []).find((x) => x.lang === "en") || {}).value || "").replace(/\s+/g, " ").trim().slice(0, 1200),
    published: String(c.published || "").slice(0, 10), advisory: ref ? ref.url : "", hw: hw.slice(0, 40), hwMore: Math.max(0, hw.length - 40),
    kev: c.cisaExploitAdd ? { added: c.cisaExploitAdd, due: c.cisaActionDue || "", ransom: false } : null };
}

async function kevList(force) {
  const c = cache(); if (!force && young(c.kev, DAY)) return c.kev;
  const j = await getJson(BASE.kev); if (!j || !Array.isArray(j.vulnerabilities)) throw new Error("the list was not readable");
  c.kev = { at: new Date().toISOString(), ids: Object.fromEntries(j.vulnerabilities.map((v) => [v.cveID, { added: v.dateAdded || "", due: v.dueDate || "", ransom: v.knownRansomwareCampaignUse === "Known" }])) };
  save(); return c.kev;
}
const withKev = (x, kev) => ({ at: x.at, items: x.items.map((i) => ({ ...i, kev: (kev && kev.ids[i.id]) || i.kev })) });

// The CVEs of one version. An answer is good for a day; force asks again.
async function check(cpe, force) {
  cpe = String(cpe || "").toLowerCase(); if (!CPE.test(cpe)) return { ok: false, message: "That software isn't covered." };
  const c = cache(), notes = [];
  if (force || !young(c.cves[cpe], DAY)) {
    try {
      const j = await askNvd(cpe); if (!j || !Array.isArray(j.vulnerabilities)) throw new Error("the answer was not readable");
      if (j.totalResults > j.vulnerabilities.length) throw new Error("the answer was not complete");
      c.cves[cpe] = { at: new Date().toISOString(), items: j.vulnerabilities.map((v) => slim(v.cve)).filter((x) => /^CVE-/.test(x.id)) }; save();
    } catch (e) { return { ok: false, message: why(e, "NVD"), old: c.cves[cpe] ? withKev(c.cves[cpe], c.kev) : null }; }
  }
  try { await kevList(false); } catch (e) { notes.push(why(e, "CISA's list of attacked holes")); }
  return { ok: true, ...withKev(c.cves[cpe], c.kev), note: notes.join(" ") };
}

async function eol(force) {
  const c = cache(), bad = [];
  await Promise.all(EOL.map(async (p) => {
    if (!force && young(c.eol[p], 7 * DAY)) return;
    try { const j = await getJson(`${BASE.eol}/${p}`, {}, 30000), r = j && j.result && j.result.releases; if (!Array.isArray(r)) throw new Error("the answer was not readable");
      c.eol[p] = { at: new Date().toISOString(), releases: r.map((x) => ({ name: String(x.name), fixesEnd: x.eoasFrom || "", end: x.eolFrom || "", ended: !!x.isEol, latest: (x.latest && x.latest.name) || "" })) };
    } catch (e) { bad.push(why(e, "endoflife.date")); }
  }));
  save(); return { ok: !bad.length, message: bad[0] || "", eol: c.eol };
}

// What is kept here, without asking anyone.
const status = () => { const c = cache(); return { ok: true, keyHint: key() ? `…${key().slice(-4)}` : "", cves: Object.fromEntries(Object.entries(c.cves).map(([k, v]) => [k, withKev(v, c.kev)])), eol: c.eol, kevAt: c.kev ? c.kev.at : "" }; };

function register(isApp) {
  const from = (e) => { try { return isApp(e.senderFrame ? e.senderFrame.url : e.sender.getURL()); } catch (x) { return false; } };
  const on = (ch, f) => ipcMain.handle(ch, (e, ...a) => (from(e) ? f(...a) : { ok: false }));
  on("vuln:status", status); on("vuln:check", (cpe, force) => check(cpe, !!force)); on("vuln:eol", (force) => eol(!!force)); on("vuln:key", setKey);
}
module.exports = { register, check, eol, status, setKey, slim, BASE, WAIT, _forget: () => { mem = null; nvdKey = undefined; } };
