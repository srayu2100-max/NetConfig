// About NetConfig: the version of this app and the open-source parts it is built with.
import { useState } from "react";
import { useLicense, licenseLine } from "../netconfig/screens/License";
import { P, btn } from "../netconfig/theme";

declare const __APP_VERSION__: string;
const A = { name: "NetConfig", line: "Network devices, sessions and configs.", suite: "Talio Enterprise Suite", founder: "Aitthiphol Kamolsatian",
  credits: [["React", "19", "MIT"], ["xterm.js (@xterm/xterm)", "6.0.0", "MIT"], ["@xterm/addon-fit", "0.11.0", "MIT"], ["jsdiff (diff)", "9.0.0", "BSD-3-Clause"], ["Lucide icons", "1.x", "ISC"],
    ["ssh2", "1.17", "MIT"], ["Electron", "45", "MIT"], ["IEEE MAC vendor list (oui-data)", "", "BSD-2-Clause"], ["iperf3 (ESnet), in the installers", "3.22", "BSD-3-Clause"], ["electron-updater", "6", "MIT"],
    ["noVNC", "1.7", "MPL-2.0"], ["IronRDP (Devolutions)", "0.9", "MIT or Apache-2.0"], ["jsPDF", "4", "MIT"], ["zmodem.js", "0.1", "Apache-2.0"], ["trzsz", "1.1", "MIT"], ["basic-ftp", "6", "MIT"], ["@noble/post-quantum", "0.7", "MIT"], ["node-pty", "1.1", "MIT"], ["Anthropic SDK", "1", "Apache-2.0"]] };

// The full texts (LICENSE.txt and THIRD-PARTY-NOTICES.txt, put beside the page by vite.config.mts).
function Texts() {
  const [t, setT] = useState<{ f: string; text: string } | null>(null);
  const show = async (f: string) => { if (t && t.f === f) return setT(null);
    try { const r = await fetch(f); if (!r.ok) throw new Error(); setT({ f, text: await r.text() }); } catch (e) { setT({ f, text: "The text can't be opened." }); } };
  return <><div className="flex flex-wrap gap-2 mt-3">{[["LICENSE.txt", "NetConfig licence"], ["THIRD-PARTY-NOTICES.txt", "Open-source licence texts"]].map(([f, l]) =>
    <button key={f} type="button" className={btn} data-about-text={f} aria-expanded={!!t && t.f === f} onClick={() => show(f)}>{l}</button>)}</div>
    {t && <pre id="aboutText" tabIndex={0} translate="no" className="mt-2 p-3 rounded text-[11px] whitespace-pre-wrap overflow-auto max-h-80 text-slate-300" style={{ background: P.inp }}>{t.text}</pre>}</>;
}

// Settings & Help › About (owner, 23 Dec 2026: "merge help and about to be the same"): About was a menu
// button and a window of its own.
export function About() {
  const lic = useLicense(), v = typeof __APP_VERSION__ === "string" ? __APP_VERSION__ : "";
  return <section className="rounded p-4 border border-slate-700" style={{ background: P.bg }} id="ncfAbout" aria-label="About NetConfig">
    <div className="flex items-center gap-4"><span className="w-14 h-14 shrink-0 rounded-xl grid place-items-center text-3xl font-bold" style={{ background: P.accent, color: "#08140d" }} aria-hidden="true">N</span>
      <div className="min-w-0"><h4 className="m-0 text-xl font-semibold text-slate-50" data-about-name>{A.name}</h4>
        <p className="m-0 text-slate-400"><span data-about-version>{v ? `Version ${v}` : ""}</span>{v ? " · " : ""}<span>{A.line}</span></p></div></div>
    <p className="text-slate-400 mt-3 mb-0" data-about-suite>Part of <span className="text-slate-200 font-semibold">{A.suite}</span> · Founder: <span className="text-slate-200">{A.founder}</span></p>
    <p className="text-emerald-300 mt-1 mb-0" id="aboutLicense">{licenseLine(lic)}</p>
    <p className="text-slate-500 mt-1 mb-0" data-about-copyright>© {new Date().getFullYear()} {A.founder}. <span>All rights reserved.</span></p>
    <Texts />
    <details className="mt-3" id="aboutCredits"><summary className="cursor-pointer text-slate-300">Credits: the open-source parts NetConfig is built with</summary>
      <table className="w-full mt-2" id="aboutCreditList"><thead><tr className="text-slate-400"><th>Part</th><th>Version</th><th>Licence</th></tr></thead>
        <tbody>{A.credits.map(([n, ver, l]) => <tr key={n}><td>{n}</td><td>{ver}</td><td>{l}</td></tr>)}</tbody></table></details>
  </section>;
}
