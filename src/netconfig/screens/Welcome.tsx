import { desktopTerm } from "../../lib/desktop";
import { Cable, SquareTerminal, ArrowRight, TriangleAlert, CircleCheck, Zap, TerminalSquare, KeyRound, History, Toolbox, FileInput } from "lucide-react";
import { TOOLS, ToolTile, toolColor, TOOL_CSS } from "../tools/Hub";
import { P, PROTO } from "../shared";
import { FirstSteps } from "./FirstSteps";

export function Welcome({ sessions, devices, configs, vault, cfg, launch, openTool, openTab, onSerial, onNew, onImport, onTerminal, first }) {
  const last = (id) => configs.filter(c => c.device === id).sort((a, b) => String(b.at).localeCompare(String(a.at)))[0];
  const stale = devices.filter(d => { const l = last(d.id); return !l || (Date.now() - new Date(l.at).getTime()) > 7 * 864e5; }).length;
  const recent = [...sessions].sort((a, b) => String(b.updatedAt || "").localeCompare(String(a.updatedAt || ""))).slice(0, 6);
  const card = "nct-card text-left rounded-2xl p-5 flex flex-col gap-2.5 border";
  const looks = [stale ? [false, <>{stale} device{stale === 1 ? " has" : "s have"} no config backup this week. <button type="button" className="underline text-[#7cc4ff]" onClick={() => openTab("backups", "Config backups", History, P.muted)}>Back them up</button></>] : devices.length ? [true, "Every device has a config backup this week."] : null,
    !vault ? [false, <>Passwords are not protected yet. <button type="button" className="underline text-[#7cc4ff]" onClick={() => openTab("vault", "Vault", KeyRound, P.muted)}>Set a master password</button></>] : [true, `${Object.keys(vault.items || {}).length} passwords in the encrypted Vault.`],
    [true, "Everything you save stays on this computer. No account, no cloud."]].filter(Boolean) as any[];
  return <div className="min-h-full p-8 lg:px-10" style={{ background: P.bg }} id="ncfHome"><style>{TOOL_CSS}</style>
    <div className="max-w-[1180px] flex flex-col gap-7">
      <FirstSteps devices={devices} configs={configs} vault={vault} {...first} />
      <div><h1 className="m-0 text-[26px] font-bold text-white">What do you want to do?</h1><p className="mt-1.5 text-[14px]" style={{ color: P.muted }}>Pick one to start.</p></div>
      <div className="grid gap-4" style={{ gridTemplateColumns: "repeat(auto-fit,minmax(205px,1fr))" }}>
        <button type="button" data-home="serial" onClick={onSerial} className={card} style={{ background: P.panel, borderColor: P.line, ["--c40" as any]: "#4ade8066" }}><ToolTile k="" I={Cable} c="#4ade80" size={48} /><strong className="text-[16px] text-white">Plug in a console cable</strong>
          <span className="text-[13px] leading-relaxed" style={{ color: P.muted }}>For a new or reset switch. {desktopTerm() ? `It opens at ${cfg.baud} baud.` : "Needs Chrome or Edge on a computer."}</span><span className="mt-auto text-[13px] font-semibold flex items-center gap-1" style={{ color: "#5fd897" }}>Open the console <ArrowRight className="w-3.5 h-3.5" /></span></button>
        <button type="button" data-home="new" onClick={onNew} className={card} style={{ background: P.panel, borderColor: P.line, ["--c40" as any]: "#7cc4ff66" }}><ToolTile k="" I={TerminalSquare} c="#7cc4ff" size={48} /><strong className="text-[16px] text-white">Connect over the network</strong>
          <span className="text-[13px] leading-relaxed" style={{ color: P.muted }}>SSH or Telnet to a device that already has an IP address.</span><span className="mt-auto text-[13px] font-semibold flex items-center gap-1 text-[#7cc4ff]">New session <ArrowRight className="w-3.5 h-3.5" /></span></button>
        <button type="button" data-home="import" onClick={onImport} className={card} style={{ background: P.panel, borderColor: P.line, ["--c40" as any]: "#c7a6ff66" }}><ToolTile k="" I={FileInput} c="#c7a6ff" size={48} /><strong className="text-[16px] text-white">Bring your sessions</strong>
          <span className="text-[13px] leading-relaxed" style={{ color: P.muted }}>Import from PuTTY, MobaXterm, SecureCRT or a CSV file.</span><span className="mt-auto text-[13px] font-semibold flex items-center gap-1 text-[#c7a6ff]">Import sessions <ArrowRight className="w-3.5 h-3.5" /></span></button>
        {/* A terminal on this computer, with Ask AI (owner, 20 Dec 2026: "add opend terminal card on home also"). */}
        <button type="button" data-home="terminal" onClick={onTerminal} className={card} style={{ background: P.panel, borderColor: P.line, ["--c40" as any]: "#22d3ee66" }}><ToolTile k="" I={SquareTerminal} c="#22d3ee" size={48} /><strong className="text-[16px] text-white">Open a terminal</strong>
          <span className="text-[13px] leading-relaxed" style={{ color: P.muted }}>{desktopTerm() ? "PowerShell, Command Prompt, zsh or bash on this computer, with Ask AI to explain and fix commands." : "A terminal on this computer, with Ask AI. Needs the NetConfig desktop app."}</span><span className="mt-auto text-[13px] font-semibold flex items-center gap-1 text-[#22d3ee]">Open the terminal <ArrowRight className="w-3.5 h-3.5" /></span></button>
      </div>
      {/* Quick tools (owner, 20 Dec 2026: Home "look messy"): six icon cards in a row, in their Tools colours, under the start cards. */}
      <section aria-label="Quick tools"><div className="flex items-center justify-between mb-2.5"><h2 className="m-0 flex items-center gap-2 text-[12px] font-semibold uppercase tracking-[.08em]" style={{ color: "#9aa3ad" }}><Zap className="w-3.5 h-3.5 text-amber-400" />Quick tools</h2>
        <button type="button" data-home="tools" onClick={() => openTab("tools", "Tools", Toolbox, P.muted)} className="text-[12.5px] font-semibold inline-flex items-center gap-1" style={{ color: "#5fd897" }}>All {TOOLS.length} tools <ArrowRight className="w-3.5 h-3.5" /></button></div>
        <div className="grid gap-3" style={{ gridTemplateColumns: "repeat(auto-fill,minmax(150px,1fr))" }}>{[["check", "Ping", "Is it up?"], ["ipscan", "IP scanner", "Who is on the LAN"], ["subnet", "Subnet calculator", "Masks and ranges"], ["tftp", "TFTP server", "Firmware and backups"], ["wifian", "Wi-Fi analyzer", "Channels and signal"], ["wifi", "Speed test", "Wi-Fi and LAN speed"]].map(([k, l, d]) =>
          <button key={k} type="button" data-quick={k} onClick={() => openTool(k)} className="nct-card text-left rounded-[14px] border p-3.5 flex flex-col items-start gap-1" style={{ background: P.panel, borderColor: "#2a2e34", ["--c" as any]: toolColor(k), ["--c40" as any]: toolColor(k) + "66" }}>
            <span className="mb-1.5"><ToolTile k={k} /></span><span className="font-semibold text-[13.5px] text-slate-50">{l}</span><span className="text-[12px]" style={{ color: "#8a919b" }}>{d}</span></button>)}</div></section>
      <div className="flex flex-wrap gap-5 items-start">
        <section className="rounded-xl border flex-[2_1_480px] min-w-0" style={{ background: P.panel, borderColor: P.line }} aria-label="Recent sessions">
          <h2 className="m-0 px-5 py-3.5 text-[15px] font-semibold text-white">Sessions</h2>
          {!recent.length && <p className="px-5 pb-5 text-[13px]" style={{ color: P.muted }}>No saved sessions yet. Connect to a device or import your sessions, and they show up here.</p>}
          {recent.map(x => { const [pl, I] = PROTO[x.proto] || PROTO.ssh; return <div key={x.id} className="flex items-center gap-3.5 px-5 py-3 border-t" style={{ borderColor: P.line }}>
            <I className="w-4 h-4 shrink-0" style={{ color: P.muted }} /><div className="flex-1 min-w-0"><div className="font-semibold text-[14px] text-white truncate">{x.name}</div><div className="mono text-[12px] truncate" style={{ color: P.muted }}>{x.proto === "serial" ? `${x.port || "console"} · ${x.baud || 9600}` : `${x.user ? `${x.user}@` : ""}${x.host || ""}`}</div></div>
            <span className="text-[12px] w-20" style={{ color: P.muted }}>{pl}</span><button type="button" data-connect={x.name} onClick={() => launch(x)} className="nc2-btn h-8 px-3 rounded-lg text-[13px]">Connect</button></div>; })}
        </section>
        <div className="flex-[1_1_280px] min-w-0 flex flex-col gap-5">
          <section className="rounded-xl border p-5 flex flex-col gap-3" style={{ background: P.panel, borderColor: P.line }} aria-label="Needs a look"><h2 className="m-0 text-[15px] font-semibold text-white">Needs a look</h2>
            {looks.map(([ok, t], i) => <div key={i} className="flex gap-2.5 text-[13px] leading-relaxed">{ok ? <CircleCheck className="w-4 h-4 shrink-0 mt-0.5 text-emerald-400" /> : <TriangleAlert className="w-4 h-4 shrink-0 mt-0.5 text-amber-400" />}<span style={{ color: ok ? P.muted : P.text }}>{t}</span></div>)}</section>
        </div>
      </div>
    </div></div>;
}
