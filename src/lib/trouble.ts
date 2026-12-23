// The page's side of the problem log (electron/trouble.js): its errors, and every click, page and choice. What is typed
// is never passed on, only the name of the box it was typed in. A terminal and a remote screen are left out: what is
// sent to a device is in the audit log, with its passwords hidden.
import { desktop } from "./desktop";
const T = () => { const d = desktop(); return d && d.trouble ? d.trouble : null; };
export const problem = (area: string, e: any, detail = "") => { try { const t = T(); if (t) t.add({ level: "error", area, text: (e && e.message) || String(e), detail: `${(e && e.stack) || ""}${detail}` }); } catch (x) {} };
export const step = (text: string, kind = "NOTE", more = "") => { try { const t = T(); if (t) t.step(text, kind, more); } catch (x) {} };

const short = (s: any) => String(s || "").replace(/\s+/g, " ").trim().slice(0, 80);
const OUT = ".xterm, canvas, [data-nolog]";
// What a control is called: its label for screen readers, its title, the label beside it, or its own words.
function nameOf(el: any): string {
  const lab = el.getAttribute("aria-label") || el.title; if (lab) return short(lab);
  if (/^(INPUT|SELECT|TEXTAREA)$/.test(el.tagName)) { const l = el.labels && el.labels[0], s = l && [...l.querySelectorAll("span")].map((x: any) => x.textContent).find(Boolean);
    return short(s || (l && [...l.childNodes].filter((n: any) => n.nodeType === 3).map((n: any) => n.textContent).join(" ")) || el.placeholder || el.id || el.type); }
  return short(el.innerText || el.textContent) || short(el.id);
}
// Where it is in the page, for a developer: <button#ncfSave data-rib=ai> in #ncfEdit, tab "s:abc", at 120,300.
const attrs = (el: any) => `<${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ""}${[...el.attributes].filter((a: any) => /^data-/.test(a.name) && a.value).slice(0, 3).map((a: any) => ` ${a.name}=${short(a.value)}`).join("")}>`;
const where = (el: any, e?: MouseEvent) => { const up = el.parentElement && el.parentElement.closest("[id]"), tab = document.querySelector("[data-tabk][aria-selected=true]");
  return `${attrs(el)}${up ? ` in #${up.id}` : ""}${tab ? `, tab ${tab.getAttribute("data-tabk")}` : ""}${e ? `, at ${Math.round(e.clientX)},${Math.round(e.clientY)} of ${innerWidth}x${innerHeight}` : ""}`; };
const KIND: Record<string, string> = { A: "Link", SELECT: "List", TEXTAREA: "Box", INPUT: "Box", SUMMARY: "Section" };
const kindOf = (el: any) => el.getAttribute("role") === "tab" ? "Tab" : el.tagName === "INPUT" && /checkbox|radio/.test(el.type) ? "Tick box" : KIND[el.tagName] || "Button";
const DOES = "button, a, input, select, textarea, summary, [role=button], [role=tab], [role=option], [role=menuitem], [role=separator]";

let on = false;
export function watchPage() {
  if (on) return; on = true;
  window.addEventListener("error", (e) => { if (e.error || e.message) problem("NetConfig page", e.error || e.message, e.error ? "" : `${e.filename}:${e.lineno}`); });
  window.addEventListener("unhandledrejection", (e) => problem("NetConfig page", e.reason));
  // Seen on the way down, so a click is written before what it starts, and also when a button stops it going further.
  document.addEventListener("click", (e) => { try {
    const at = e.target as any; if (!at || !at.closest || !e.isTrusted || at.closest(OUT)) return;
    const el = at.closest(DOES); if (el) return step(`${kindOf(el)} "${nameOf(el)}"`, "CLICK", where(el, e));
    if (at.closest("label")) return;   // the box it belongs to gets a click of its own
    const box = at.closest("[id]"); step(`On the page${box ? `, in ${box.id}` : ""}`, "CLICK", where(at, e));   // not its words: they can be a device's output
  } catch (x) {} }, true);
  document.addEventListener("change", (e) => { try {
    const el = e.target as any; if (!el || !el.closest || el.closest(OUT)) return; const n = nameOf(el);
    if (el.tagName === "SELECT") step(`"${n}" set to "${short(el.selectedOptions[0] && el.selectedOptions[0].text)}"`, "CHANGE", where(el));
    else if (/checkbox|radio/.test(el.type)) step(`"${n}" turned ${el.checked ? "on" : "off"}`, "CHANGE", where(el));
    else step(`Typed in "${n}" (${el.value.length} characters, not kept)`, "CHANGE", where(el));
  } catch (x) {} }, true);
  document.addEventListener("keydown", (e) => { try {
    const el = e.target as any; if (e.repeat || (el && el.closest && el.closest(OUT))) return;
    const cmd = (e.ctrlKey || e.metaKey) && e.key.length === 1, one = /^(Enter|Escape|F\d+)$/.test(e.key); if (!cmd && !one) return;
    step(`${cmd ? `${e.metaKey ? "Cmd" : "Ctrl"} ${e.key.toUpperCase()}` : e.key}${el && el.matches && el.matches(DOES) ? ` in "${nameOf(el)}"` : ""}`, "KEY");
  } catch (x) {} }, true);
}
