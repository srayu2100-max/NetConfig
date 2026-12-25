// "How this page works" (owner, 24 Dec 2026: "very good and clear to user to use the app"): what a page is for, in one
// sentence, and the three steps to use it. The button stays in the page's title; the box opens by itself the first time
// on pages that start with a form, until Got it.
import { useState } from "react";
import { CircleHelp } from "lucide-react";
import { P, btn } from "./theme";

const HELP: Record<string, { what: string; steps: string[] }> = {
  devices: { what: "This is the list of the equipment you look after. The other pages work from it.",
    steps: ["Press Add device and type its name and IP address.", "Press Connect in its row and sign in.", "Press Back up to save a copy of its settings."] },
  backups: { what: "This page saves copies of the settings inside your switches, routers and firewalls. A backup only reads the device; it changes nothing on it.",
    steps: ["Press Back up a device, choose it and press Back up now.", "Do it again after a change: What changed shows every new and removed line.", "If a change breaks something, choose an older copy and press Roll back to this."] },
  wifi: { what: "This page tests how good the Wi-Fi or the cable is in one place, and makes a report you can send.",
    steps: ["Stand in the place you want to test and type its name in Location.", "Press Test everything and wait for the speed, websites and video.", "Press Save result, go to the next place, then export the report."] },
  servers: { what: "This page lets switches and phones copy files from this computer, for example new firmware.",
    steps: ["Choose the folder that has the file.", "Press Start.", "Copy the command at the bottom and run it on the device. Press Stop when it is done."] },
};
const SEEN = "netconfig.helpSeen";
const seen = (): string[] => { try { const v = JSON.parse(localStorage.getItem(SEEN) || "[]"); return Array.isArray(v) ? v : []; } catch (e) { return []; } };

// Answers [the button for the title, the box under it].
export function usePageHelp(k = "", auto = false) {
  const h = HELP[k], [open, setOpen] = useState(() => !!h && auto && !seen().includes(k));
  const shut = () => { setOpen(false); const s = seen(); if (!s.includes(k)) try { localStorage.setItem(SEEN, JSON.stringify([...s, k])); } catch (e) {} };
  if (!h) return [null, null];
  return [<button key="b" type="button" data-pagehelp={k} aria-expanded={open} className={btn} onClick={() => open ? shut() : setOpen(true)}><CircleHelp className="w-4 h-4" />How this page works</button>,
    open && <section key="p" data-pagehelpbox={k} aria-label="How this page works" className="mx-6 mb-4 rounded-xl border p-4 text-[13px] max-w-[860px]" style={{ background: "#14201a", borderColor: "#2fb36d55", color: P.text }}>
      <p className="m-0">{h.what}</p>
      <ol className="my-3 space-y-1.5 p-0 list-none">{h.steps.map((s, i) => <li key={s} className="flex gap-2.5"><span aria-hidden="true" className="w-5 h-5 shrink-0 rounded-full grid place-items-center text-[11px] font-bold" style={{ background: "#173322", color: P.accent }}>{i + 1}</span><span>{s}</span></li>)}</ol>
      <button type="button" className={btn} data-pagehelpok={k} onClick={shut}>Got it</button></section>];
}
