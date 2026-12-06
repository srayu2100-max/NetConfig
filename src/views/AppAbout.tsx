// About NetConfig: the version of this app and the open-source parts it is built with.
import { useState } from "react";
import { createPortal } from "react-dom";
import { Info, X, HelpCircle, TerminalSquare } from "lucide-react";

declare const __APP_VERSION__: string;
const A = { name: "NetConfig", bg: "#0F766E", line: "Network devices, sessions and configs.",
  credits: [["React", "19", "MIT"], ["xterm.js (@xterm/xterm)", "6.0.0", "MIT"], ["@xterm/addon-fit", "0.11.0", "MIT"], ["jsdiff (diff)", "9.0.0", "BSD-3-Clause"], ["Lucide icons", "1.x", "ISC"],
    ["ssh2", "1.17", "MIT"], ["Electron", "45", "MIT"], ["IEEE MAC vendor list (oui-data)", "", "BSD-2-Clause"]] };

export function AboutButton({ className = "", style }: { app?: string; style?: any; className?: string }) {
  const [open, setOpen] = useState(false);
  return <><button type="button" data-about="netcfg" onClick={() => setOpen(true)} aria-label="About NetConfig" title="About"
    className={`inline-flex items-center gap-1.5 h-8 px-2 rounded-lg text-xs font-semibold ${className}`} style={style}><Info className="w-4 h-4" />About</button>
    {open && createPortal(<AppAbout onClose={() => setOpen(false)} />, document.body)}</>;
}

export function AppAbout({ onClose }: { onClose: () => void }) {
  const [credits, setCredits] = useState(false), v = typeof __APP_VERSION__ === "string" ? __APP_VERSION__ : "";
  return <div className="shell fixed inset-0 z-[90] grid place-items-center bg-slate-900/50 p-4" role="dialog" aria-modal="true" aria-label="About NetConfig" id="appAbout" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
    <div className="w-full max-w-2xl max-h-[90vh] overflow-auto rounded-2xl bg-white text-slate-900 shadow-2xl p-8 sm:p-12 relative">
      <button type="button" onClick={onClose} aria-label="Close" className="absolute top-4 right-4 w-9 h-9 grid place-items-center rounded-lg text-slate-500 hover:bg-slate-100"><X className="w-5 h-5" /></button>
      {!credits ? <>
        <h2 className="text-4xl font-light m-0">About</h2>
        <div className="flex items-center gap-4 mt-8"><span className="w-[70px] h-[70px] rounded-xl grid place-items-center text-white shrink-0" style={{ background: A.bg }}><TerminalSquare className="w-9 h-9" /></span>
          <span className="text-4xl font-light" data-about-name>{A.name}</span></div>
        <p className="text-lg text-slate-500 mt-4 mb-1" data-about-version>{v ? `Version ${v}` : ""}</p>
        <p className="text-lg text-slate-500 m-0">{A.line}</p>
        <button type="button" id="aboutCredits" onClick={() => setCredits(true)} className="mt-10 w-44 h-40 rounded-md border-2 border-slate-200 hover:bg-slate-50 grid place-items-center content-center gap-3"><HelpCircle className="w-12 h-12 text-slate-800" strokeWidth={1.6} /><span className="text-lg">Credits</span></button>
      </> : <>
        <h2 className="text-4xl font-light m-0">Credits</h2>
        <p className="text-lg text-slate-500 mt-4">NetConfig is built with these open-source parts:</p>
        <table className="w-full text-sm mt-4" id="aboutCreditList"><thead><tr className="text-left text-slate-500"><th className="py-2 pr-3 font-semibold">Part</th><th className="py-2 pr-3 font-semibold">Version</th><th className="py-2 font-semibold">Licence</th></tr></thead>
          <tbody>{A.credits.map(([n, ver, lic]) => <tr key={n} className="border-t border-slate-100"><td className="py-2 pr-3">{n}</td><td className="py-2 pr-3">{ver}</td><td className="py-2">{lic}</td></tr>)}</tbody></table>
        <button type="button" onClick={() => setCredits(false)} className="mt-8 h-10 px-4 rounded-lg border border-slate-300 font-semibold">Back to About</button>
      </>}
    </div></div>;
}
