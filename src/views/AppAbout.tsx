// About NetConfig: the version of this app and the open-source parts it is built with.
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Info, X, HelpCircle } from "lucide-react";
import { useLicense, licenseLine } from "../netconfig/screens/License";

declare const __APP_VERSION__: string;
const A = { name: "NetConfig", line: "Network devices, sessions and configs.", suite: "Talio Enterprise Suite", founder: "Aitthiphol Kamolsatian",
  credits: [["React", "19", "MIT"], ["xterm.js (@xterm/xterm)", "6.0.0", "MIT"], ["@xterm/addon-fit", "0.11.0", "MIT"], ["jsdiff (diff)", "9.0.0", "BSD-3-Clause"], ["Lucide icons", "1.x", "ISC"],
    ["ssh2", "1.17", "MIT"], ["Electron", "45", "MIT"], ["IEEE MAC vendor list (oui-data)", "", "BSD-2-Clause"], ["iperf3 (ESnet), in the installers", "3.22", "BSD-3-Clause"], ["electron-updater", "6", "MIT"]] };

export function AboutButton({ className = "", style }: { app?: string; style?: any; className?: string }) {
  const [open, setOpen] = useState(false);
  return <><button type="button" data-about="netcfg" onClick={() => setOpen(true)} aria-label="About NetConfig" title="About"
    className={`inline-flex items-center gap-1.5 h-8 px-2 rounded-lg text-xs font-semibold ${className}`} style={style}><Info className="w-4 h-4" />About</button>
    {open && createPortal(<AppAbout onClose={() => setOpen(false)} />, document.body)}</>;
}

export function AppAbout({ onClose }: { onClose: () => void }) {
  const lic = useLicense();
  const [credits, setCredits] = useState(false), v = typeof __APP_VERSION__ === "string" ? __APP_VERSION__ : "";
  useEffect(() => { const k = (e) => { if (e.key === "Escape") onClose(); }; document.addEventListener("keydown", k); return () => document.removeEventListener("keydown", k); }, []);
  return <div className="shell fixed inset-0 z-[90] grid place-items-center bg-black/60 p-4" role="dialog" aria-modal="true" aria-label="About NetConfig" id="appAbout" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
    <div className="w-full max-w-2xl max-h-[90vh] overflow-auto rounded-2xl text-slate-100 shadow-2xl p-8 sm:p-12 relative" style={{ background: "#16191c", border: "1px solid #2c3036" }}>
      <button type="button" onClick={onClose} aria-label="Close" className="absolute top-4 right-4 w-9 h-9 grid place-items-center rounded-lg text-slate-400 hover:bg-white/10"><X className="w-5 h-5" /></button>
      {!credits ? <>
        <h2 className="text-4xl font-light m-0">About</h2>
        <div className="flex items-center gap-4 mt-8"><span className="w-[70px] h-[70px] shrink-0 rounded-2xl grid place-items-center text-4xl font-bold" style={{ background: "#2fb36d", color: "#08140d" }} aria-hidden="true">N</span>
          <span className="text-4xl font-light" data-about-name>{A.name}</span></div>
        <p className="text-lg text-slate-400 mt-4 mb-1" data-about-version>{v ? `Version ${v}` : ""}</p>
        <p className="text-lg text-slate-400 m-0">{A.line}</p>
        <p className="text-sm text-slate-400 mt-6 mb-0" data-about-suite>Part of <span className="text-slate-200 font-semibold">{A.suite}</span> · Founder: <span className="text-slate-200">{A.founder}</span></p>
        <p className="text-sm text-emerald-300 mt-3 mb-0" id="aboutLicense">{licenseLine(lic)}</p>
        <p className="text-xs text-slate-500 mt-1 mb-0" data-about-copyright>© {new Date().getFullYear()} {A.founder}</p>
        <button type="button" id="aboutCredits" onClick={() => setCredits(true)} className="mt-10 w-44 h-40 rounded-md border-2 border-slate-700 hover:bg-white/5 grid place-items-center content-center gap-3"><HelpCircle className="w-12 h-12 text-slate-200" strokeWidth={1.6} /><span className="text-lg">Credits</span></button>
      </> : <>
        <h2 className="text-4xl font-light m-0">Credits</h2>
        <p className="text-lg text-slate-400 mt-4">NetConfig is built with these open-source parts:</p>
        <table className="w-full text-sm mt-4" id="aboutCreditList"><thead><tr className="text-left text-slate-400"><th className="py-2 pr-3 font-semibold">Part</th><th className="py-2 pr-3 font-semibold">Version</th><th className="py-2 font-semibold">Licence</th></tr></thead>
          <tbody>{A.credits.map(([n, ver, lic]) => <tr key={n} className="border-t border-slate-800"><td className="py-2 pr-3">{n}</td><td className="py-2 pr-3">{ver}</td><td className="py-2">{lic}</td></tr>)}</tbody></table>
        <button type="button" onClick={() => setCredits(false)} className="mt-8 h-10 px-4 rounded-lg border border-slate-600 font-semibold">Back to About</button>
      </>}
    </div></div>;
}
