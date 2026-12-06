// Screen language, second part (24 Nov 2026): text that a page writes itself, outside the shared parts.
// One watcher reads the text on the screen and, when a language other than English is chosen, swaps each phrase that
// has a translation. The English text is kept beside the node, so choosing English puts everything back.
// Not touched: what a person types (inputs, editors), drawings, code, and anything inside data-notx.
// Text with no translation stays in English.
import { getLang } from "../lib/i18n";
import { PH, pick } from "./phrases";
const kept = new WeakMap<Node, { en: string; out: string }>();
const ATTRS = ["placeholder", "title", "aria-label"];
const SKIP = "script,style,textarea,code,pre,svg,[contenteditable],[data-notx],.notx";
let dict: any = null, busy = false, on = false;
// The business suite (owner, 25 Nov 2026): hotel words become business words, in every language, after the translation.
// Company names are kept as they are, so a company named with the word "Hotel" keeps its name.
let biz = false, names: string[] = [];
const BIZ: Record<string, [RegExp, string][]> = {
  en: [[/\bHOTELS\b/g, "COMPANIES"], [/\bHOTEL\b/g, "COMPANY"], [/\bHotels\b/g, "Companies"], [/\bhotels\b/g, "companies"], [/\bHotel\b/g, "Company"], [/\bhotel\b/g, "company"],
    [/\bProperties\b/g, "Companies"], [/\bproperties\b/g, "companies"], [/\bProperty\b/g, "Company"], [/\bproperty\b/g, "company"], [/\bGuests\b/g, "Customers"], [/\bguests\b/g, "customers"], [/\bGuest\b/g, "Customer"], [/\bguest\b/g, "customer"]],
  la: [[/ໂຮງແຮມ/g, "ບໍລິສັດ"], [/ແຂກ/g, "ລູກຄ້າ"]],
  th: [[/โรงแรม/g, "บริษัท"], [/แขก/g, "ลูกค้า"]],
  fr: [[/\b[Uu]n hôtel\b/g, "une entreprise"], [/\b[Cc]et hôtel\b/g, "cette entreprise"], [/\bHôtels\b/g, "Entreprises"], [/\bhôtels\b/g, "entreprises"], [/\bHôtel\b/g, "Entreprise"], [/\bhôtel\b/g, "entreprise"]],
  zh: [[/酒店/g, "公司"], [/宾客/g, "客户"], [/客人/g, "客户"]],
};
export function bizWords(s: string, l = getLang()) { const rules = [...(BIZ[l] || []), ...(l !== "en" ? BIZ.en : [])]; if (!s) return s;
  const keep: string[] = []; let t = s;
  for (const n of names) if (n && t.includes(n)) t = t.split(n).join("\u0001" + (keep.push(n) - 1) + "\u0002");
  for (const [re, to] of rules) t = t.replace(re, to);
  return t.replace(/\u0001(\d+)\u0002/g, (_, i) => keep[+i]); }
export function setBiz(b: boolean, list: string[] = []) { const nl = list.filter(Boolean).slice().sort((a, b2) => b2.length - a.length);
  if (b === biz && nl.join("|") === names.join("|")) return; biz = b; names = nl; if (typeof document !== "undefined" && mo) all(); }
const NUM = /\d[\d,.:/-]*\d|\d/g;
function one(s: string) {
  let v = pick(dict, s); if (v) return v; let m;
  if ((m = /^(.+?)(\s*\(\d[\d,. /]*\))$/.exec(s)) && (v = dict[m[1]])) return v + m[2];          // "Collections (3)"
  if ((m = /^(.+?)(\s*[:…*]|\.\.\.)$/.exec(s)) && (v = dict[m[1]])) return v + m[2];              // "Name:", "Loading…"
  if ((m = /^([*•·+]\s*)(.+)$/.exec(s)) && (v = dict[m[2]])) return m[1] + v;                       // "* Type", "+ New item"
  if ((m = /^(Close|Offer|Open) (.+)$/.exec(s)) && dict[m[1]] && (v = dict[m[2]])) return dict[m[1]] + " " + v;
  if (NUM.test(s)) { NUM.lastIndex = 0; const ns = s.match(NUM) || []; v = dict[s.replace(NUM, "#")]; if (v) { let i = 0; return v.replace(/#/g, () => ns[i++] ?? ""); } }
  return "";
}
const miss = (s: string) => { const w = (window as any).__txMiss; if (w && /^[\x20-\x7E…–—’“”·•›]+$/.test(s) && /[A-Za-z]{2}/.test(s)) w.add(s.replace(NUM, "#")); };
// A page line such as "Talio PMS · Talio Hotel 1: every guest staying now." — the names stay, the sentence is looked up.
function find(s: string) {
  let v = one(s); if (v) return v;
  const cut = s.indexOf(": "); let head = s, tail = "", hit = false;
  if (cut > 0 && /( · | › )/.test(s.slice(0, cut))) { head = s.slice(0, cut); tail = s.slice(cut + 2); }
  if (tail === "" && !/ · /.test(s)) { miss(s); return ""; }
  const segs = head.split(" · ").map(x => { const t = one(x); if (t) { hit = true; return t; } if (!/^Talio |›/.test(x)) miss(x); return x; });
  let tl = tail; if (tail) { const t = one(tail); if (t) { hit = true; tl = t; } else miss(tail); }
  return hit ? segs.join(" · ") + (tail ? ": " + tl : "") : "";
}
// The language picker keeps its English heading, so a person who chose a language they cannot read still finds it.
const KEEP = new Set(["Select System Language"]);
let nobiz = false;   // set while turning text inside [data-nobiz]: hotel words that must stay (Hotel or business, Hotel only)
// Outside the business suite, a page part marked data-biz (a business company's own page in Security, owner 26 Nov 2026)
// still gets the business words; data-nobiz inside it keeps the hotel words.
let scoped = 0;
export function bizScope(d: number) { scoped = Math.max(0, scoped + d); if (typeof document !== "undefined" && mo) all(); }
const noBizAt = (el: Element | null) => { const c = !!(el && el.closest); if (biz) return !!(c && el.closest("[data-nobiz]")); return !(c && el.closest("[data-biz]") && !el.closest("[data-nobiz]")); };
// Dates on the screen (owner, 1 Dec 2026: short dates were still in English on Thai screens): month and weekday names in
// "1 Dec 2026", "1 December", "Dec 1, 2026", "Tue, 1 Dec" are shown in the chosen language. Digits and the year stay as
// they are (the year is not changed to another calendar). Only the screen changes: files and exports keep English dates.
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"], MONL = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const WD = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"], WDL = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const DT: Record<string, { m: string[]; ml: string[]; w: string[]; wl: string[] }> = {
  th: { m: ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."], ml: ["มกราคม", "กุมภาพันธ์", "มีนาคม", "เมษายน", "พฤษภาคม", "มิถุนายน", "กรกฎาคม", "สิงหาคม", "กันยายน", "ตุลาคม", "พฤศจิกายน", "ธันวาคม"],
    w: ["อา.", "จ.", "อ.", "พ.", "พฤ.", "ศ.", "ส."], wl: ["วันอาทิตย์", "วันจันทร์", "วันอังคาร", "วันพุธ", "วันพฤหัสบดี", "วันศุกร์", "วันเสาร์"] },
  // Lao: the full month and day names (short forms are not used the same way everywhere).
  la: { m: ["ມັງກອນ", "ກຸມພາ", "ມີນາ", "ເມສາ", "ພຶດສະພາ", "ມິຖຸນາ", "ກໍລະກົດ", "ສິງຫາ", "ກັນຍາ", "ຕຸລາ", "ພະຈິກ", "ທັນວາ"], ml: ["ມັງກອນ", "ກຸມພາ", "ມີນາ", "ເມສາ", "ພຶດສະພາ", "ມິຖຸນາ", "ກໍລະກົດ", "ສິງຫາ", "ກັນຍາ", "ຕຸລາ", "ພະຈິກ", "ທັນວາ"],
    w: ["ວັນອາທິດ", "ວັນຈັນ", "ວັນອັງຄານ", "ວັນພຸດ", "ວັນພະຫັດ", "ວັນສຸກ", "ວັນເສົາ"], wl: ["ວັນອາທິດ", "ວັນຈັນ", "ວັນອັງຄານ", "ວັນພຸດ", "ວັນພະຫັດ", "ວັນສຸກ", "ວັນເສົາ"] },
  fr: { m: ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."], ml: ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"],
    w: ["dim.", "lun.", "mar.", "mer.", "jeu.", "ven.", "sam."], wl: ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"] },
  zh: { m: [], ml: [], w: ["周日", "周一", "周二", "周三", "周四", "周五", "周六"], wl: ["星期日", "星期一", "星期二", "星期三", "星期四", "星期五", "星期六"] },
};
const MRE = `(${MONL.join("|")}|${MON.join("|")})`, WRE = `(?:(${WDL.join("|")}|${WD.join("|")}),? )?`;
const DMY = new RegExp(`\\b${WRE}(\\d{1,2}) ${MRE}\\.?(?: (\\d{4}))?\\b`, "g"), MDY = new RegExp(`\\b${WRE}${MRE} (\\d{1,2}),? (\\d{4})\\b`, "g");
export function dateWords(s: string, l = getLang()) { const L = DT[l]; if (!L || !/\d/.test(s)) return s;
  const mi = (m: string) => { const i = MONL.indexOf(m); return i >= 0 ? [i, true] as const : [MON.indexOf(m), false] as const; };
  const wd = (w: string | undefined) => { if (!w) return ""; const i = WDL.indexOf(w); return i >= 0 ? L.wl[i] : L.w[WD.indexOf(w)]; };
  const out = (w: string | undefined, d: string, m: string, y: string | undefined) => { const [i, long] = mi(m);
    if (l === "zh") return `${y ? `${y}年` : ""}${i + 1}月${+d}日${w ? ` ${wd(w)}` : ""}`;
    return `${w ? `${wd(w)} ` : ""}${+d} ${long ? L.ml[i] : L.m[i]}${y ? ` ${y}` : ""}`; };
  return s.replace(DMY, (_, w, d, m, y) => out(w, d, m, y)).replace(MDY, (_, w, m, d, y) => out(w, d, m, y)); }
function turn(s: string) { const core = s.trim(); if (KEEP.has(core)) return ""; if (!core || core.length > 600) return "";
  if (!/[A-Za-z]{2}/.test(core)) { if (nobiz) return ""; const w = bizWords(core); return w !== core ? s.replace(core, () => w) : ""; }   // already in the language (tx)
  let v = getLang() === "en" ? "" : find(core); if (getLang() !== "en") { const d = dateWords(v || core); if (d !== (v || core)) v = d; } if (!nobiz) { const w = bizWords(v || core); if (w !== core) v = w; } return v ? s.replace(core, () => v) : ""; }
// React writes "{n} page{s}" as three pieces of text; they are read as one line.
let seen = new Set<Node>();
function group(p: Element) { if (seen.has(p)) return true; const ns = p.childNodes; if (ns.length < 2 || ns.length > 6) return false;
  const en: string[] = []; for (let i = 0; i < ns.length; i++) { const n = ns[i]; if (n.nodeType !== 3) return false; const k = kept.get(n), cur = n.nodeValue || ""; en.push(k && cur === k.out ? k.en : cur); }
  const all = en.join(""); if (all.length > 200) return false; seen.add(p);
  nobiz = noBizAt(p); const out = dict ? turn(all) : ""; nobiz = false;
  if (!out || out === all) { let was = false; for (let i = 0; i < ns.length; i++) { const k = kept.get(ns[i]); if (k && (k as any).g) { was = true; if (ns[i].nodeValue !== en[i]) ns[i].nodeValue = en[i]; kept.delete(ns[i]); } } seen.delete(p); return was && !dict; }
  for (let i = 0; i < ns.length; i++) { const o = i ? "" : out; kept.set(ns[i], { en: en[i], out: o, g: 1 } as any); if (ns[i].nodeValue !== o) ns[i].nodeValue = o; }
  return true; }
function text(n: Node) { const p = n.parentElement; if (p && p.childNodes.length > 1 && !(dict && p.closest(SKIP)) && group(p)) return; nobiz = noBizAt(p); try { textIn(n, p); } finally { nobiz = false; } }
function textIn(n: Node, p: Element | null) {
  const k = kept.get(n), cur = n.nodeValue || "";
  if (k && cur === k.out) { if (!dict) { n.nodeValue = k.en; kept.delete(n); return; } const again = turn(k.en); if (again && again !== cur) { k.out = again; n.nodeValue = again; } else if (!again) { n.nodeValue = k.en; kept.delete(n); } return; }
  if (k) kept.delete(n); if (!dict) return;
  if (!p || p.closest(SKIP)) return;
  const out = turn(cur); if (out && out !== cur) { kept.set(n, { en: cur, out }); n.nodeValue = out; } }
function attrs(e: Element) { nobiz = noBizAt(e); try { attrsIn(e); } finally { nobiz = false; } }
function attrsIn(e: Element) { for (const a of ATTRS) { const cur = e.getAttribute(a); if (cur == null) continue; const key = "data-tx-" + a, en = e.getAttribute(key);
  if (en != null) { if (!dict) { e.setAttribute(a, en); e.removeAttribute(key); continue; } const again = turn(en); if (again && cur !== again && cur === (e as any)["__tx" + a]) { e.setAttribute(a, again); (e as any)["__tx" + a] = again; continue; } if (cur === (e as any)["__tx" + a]) continue; e.removeAttribute(key); }
  if (!dict || e.closest("[data-notx],.notx")) continue;
  const out = turn(cur); if (out && out !== cur) { e.setAttribute(key, cur); (e as any)["__tx" + a] = out; e.setAttribute(a, out); } } }
function walk(root: Node) { if (root.nodeType === 3) return text(root); if (root.nodeType !== 1) return;
  const el = root as Element; if (el.matches && el.matches(SKIP)) return; attrs(el);
  const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, { acceptNode: (n: any) => n.nodeType === 1 && n.matches(SKIP) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT });
  let n; while ((n = w.nextNode())) { if (n.nodeType === 3) text(n); else attrs(n as Element); } }
const run = (f: () => void) => { if (busy) return; busy = true; seen = new Set(); try { f(); } catch (e) {} busy = false; };
let mo: MutationObserver | null = null;
const watch = () => mo && mo.observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRS });
function all() { const l = getLang(); const b = biz || scoped > 0; dict = l === "en" ? (b ? {} : null) : PH[l] || (b ? {} : null); if (!dict && !on) return; on = true;
  if (mo) mo.disconnect(); run(() => walk(document.body)); watch(); if (!dict) on = false; }
export function startDomTx() { if (typeof window === "undefined" || typeof MutationObserver === "undefined" || mo) return;
  mo = new MutationObserver((list) => { if (!dict) return; mo.disconnect();
    run(() => { for (const m of list) { if (m.type === "childList") m.addedNodes.forEach(walk); else if (m.type === "characterData") text(m.target); else attrs(m.target as Element); } }); watch(); });
  const go = () => { all(); }; if (document.body) go(); else document.addEventListener("DOMContentLoaded", go);
  window.addEventListener("netconfig:lang", all); }
