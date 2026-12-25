// The title of a page of the menu (owner, 24 Dec 2026: "make it organized and clean"): Devices, Config backups, AI Config,
// Settings & Help and the Vault each had their own size and place. The same look as a tool's header (tools/Hub.tsx).
import type { ReactNode } from "react";
import { P } from "./theme";
import { usePageHelp } from "./PageHelp";

export const PageHead = ({ I, title, desc, help = "", auto = false, children }: { I: any; title: string; desc: string; help?: string; auto?: boolean; children?: ReactNode }) => { const [ask, box] = usePageHelp(help, auto); return <>
  <div data-pagehead className="flex flex-wrap items-center gap-x-4 gap-y-3 px-6 pt-5 pb-4">
    <span className="w-11 h-11 shrink-0 rounded-xl grid place-items-center" style={{ background: "#173322", border: "1px solid #2fb36d55" }}><I className="w-5 h-5" style={{ color: P.accent }} /></span>
    <div className="flex-1 min-w-[220px]"><h1 className="m-0 text-[22px] leading-tight font-bold text-white">{title}</h1><p className="m-0 mt-0.5 text-[13px]" style={{ color: P.muted }}>{desc}</p></div>
    {(children || ask) && <div className="flex flex-wrap items-center gap-2">{children}{ask}</div>}</div>{box}</>; };
