// Settings and Help on one page (owner, 24 Dec 2026: "merge Help & setting together"): the list on the left chooses what is
// shown on the right. One menu button instead of two windows.
import { PageHead } from "../PageHead";
import { Bot, CircleHelp, Database, Info, Languages, Server, Settings, ShieldCheck, TerminalSquare, Ticket, Users } from "lucide-react";
import { P } from "../theme";
import { desktop } from "../../lib/desktop";
import { About } from "../../views/AppAbout";
import { AiKeySettings } from "./AiHelper";
import { DataAndUpdates } from "./DataBox";
import { LicenseSettings } from "./License";
import { McpSettings } from "./McpSettings";
import { HighlightSettings } from "./Highlight";
import { TicketSettings } from "./Tickets";
import { TeamSettings } from "./Team";
import { OfficeSettings } from "./Office";
import { FipsSettings, GeneralSettings, Help, LinkSettings, SuggestSettings, TerminalSettings } from "./Settings";

export type SettingsPart = "general" | "terminal" | "ai" | "security" | "tickets" | "team" | "office" | "data" | "help" | "about";
export function SettingsPage({ part, setPart, cfg, saveCfg, onImport, onExport, team, onProblems }: { part: SettingsPart; setPart: (p: SettingsPart) => void; [k: string]: any }) {
  const D = desktop() as any, box = { cfg, saveCfg };
  const parts = ([["general", "General", Languages, <><GeneralSettings {...box} /><LicenseSettings /></>], ["terminal", "Terminal", TerminalSquare, <><TerminalSettings {...box} /><SuggestSettings {...box} /><HighlightSettings {...box} /></>],
    ["ai", "AI", Bot, <><AiKeySettings /><McpSettings /></>], D && (D.fips || D.links) && ["security", "Security and links", ShieldCheck, <><FipsSettings /><LinkSettings /></>], D && D.tickets && ["tickets", "Tickets", Ticket, <TicketSettings />], team && ["team", "Team folder", Users, <TeamSettings team={team} />], D && D.office && ["office", "Office server", Server, <OfficeSettings />],
    ["data", "Your data", Database, <DataAndUpdates onImport={onImport} onExport={onExport} />], "-",
    ["help", "Help", CircleHelp, <Help onProblems={onProblems} />], ["about", "About", Info, <About />]] as any[]).filter(Boolean);
  // Security and links is only there in the desktop app; without it, or without a team folder, General is shown.
  const now = parts.find((x) => x !== "-" && x[0] === part) || parts[0];
  return <div id="ncfSettingsPage"><PageHead I={Settings} title="Settings & Help" desc="Choose a part on the left. Changes are kept on this computer." />
    <div className="flex gap-6 items-start px-6 pb-6">
      <nav aria-label="Settings & Help" className="w-48 shrink-0 space-y-0.5 sticky top-0">{parts.map((x, i) => x === "-" ? <hr key={i} className="!my-2" style={{ borderColor: P.line }} /> : (([k, l, I]) => <button key={k} type="button" data-setpart={k} aria-pressed={now[0] === k} onClick={() => setPart(k)}
        className="nc2-nav w-full h-9 px-3 rounded-lg flex items-center gap-2.5 text-left text-[13px]" style={{ background: now[0] === k ? "#1f2a24" : undefined, color: now[0] === k ? "#fff" : P.muted }}><I className="w-4 h-4 shrink-0" style={{ color: now[0] === k ? P.accent : undefined }} />{l}</button>)(x))}</nav>
      <div className="flex-1 min-w-0 max-w-2xl rounded-xl p-5 text-[13px] text-slate-300" style={{ background: P.panel, border: `1px solid ${P.line}` }}><section key={now[0]} aria-label={now[1]} className="space-y-4">{now[3]}</section></div></div></div>;
}
