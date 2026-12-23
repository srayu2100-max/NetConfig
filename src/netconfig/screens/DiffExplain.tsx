// Explain a config change (the market report: "let the AI explain a diff and judge its risk"). Under Backups › What
// changed: a first risk read of the + and - lines made here, without the AI (grounding.ts diffRisk), then, on request,
// the AI's explanation, grounded in the device's facts and the two versions, with secrets hidden.
import { useEffect, useState } from "react";
import { Sparkles, Square, ShieldAlert, CircleAlert } from "lucide-react";
import { useCol } from "../../suite/data";
import { aiReady, aiWhyNot, aiName, askAi, stopAi } from "../../lib/ai";
import { factsText } from "../facts";
import { lineDiff, maskSecrets, diffRisk } from "../grounding";
import { factsFor } from "./AiJobs";
import { COL, P, btn } from "../shared";

const LV: Record<string, [string, string, string]> = { low: ["Low", "#14532d", "#bbf7d0"], medium: ["Medium", "#713f12", "#fde68a"], high: ["High", "#7f1d1d", "#fecaca"] };
export const aiRisk = (t: string) => { const m = /#+\s*Risk[^\n]*\n+\s*\**\s*(low|medium|high)\b/i.exec(String(t || "")); return m ? m[1].toLowerCase() : ""; };

export function DiffExplain({ device, from, to, configs = [] }: { device: any; from: any; to: any; configs?: any[] }) {
  const facts = useCol(COL.facts), [ans, setAns] = useState(""), [busy, setBusy] = useState(false), [err, setErr] = useState("");
  useEffect(() => { setAns(""); setErr(""); }, [from && from.id, to && to.id]);
  if (!device || !from || !to) return null;
  const d = lineDiff(from.text, to.text, 150), r = diffRisk(d.removed, d.added), [lbl, bg, fg] = LV[r.level];
  const explain = async () => {
    if (!aiReady()) { setErr(aiWhyNot()); return; }
    setBusy(true); setAns(""); setErr("");
    const ft = factsText(factsFor(facts, configs, device));
    const local = r.flags.length ? r.flags.slice(0, 20).map(f => `${f.sign} ${maskSecrets(f.line)}  (${f.level}: ${f.why})`).join("\n") : "none";
    try {
      await askAi(`A network engineer wants to understand a change to the running config of one device.

Device: ${device.name}${device.vendor ? ` (CLI family: ${device.vendor})` : ""}
${ft ? `Facts read from the device:\n${ft}` : "Facts: none read yet."}

From the backup of ${String(from.at).slice(0, 16).replace("T", " ")} to the backup of ${String(to.at).slice(0, 16).replace("T", " ")}, ${d.removed.length} lines were removed (-) and ${d.added.length} added (+). Passwords and keys are shown as <hidden>.
<diff>
${maskSecrets(d.text)}
</diff>

Lines NetConfig's own rules flagged:
${local}

Answer in plain words for someone who will act on it, in exactly these sections:
## What changed
One short bullet per change, grouped (for example "VLAN 50 added and allowed on Gi1/0/48").
## Effect
What users and traffic will notice.
## Risk
The first word is low, medium or high; then why, naming the lines that matter.
## Check after
The show commands that prove the device is healthy after this change, one per line, for this software version.`, (t) => setAns(t));
    } catch (e: any) { setErr((e && e.message) || `${aiName()} couldn't answer.`); }
    finally { setBusy(false); }
  };
  const ar = aiRisk(ans);
  return <div className="space-y-2 text-xs" id="ncfDiffRisk" data-risk={r.level}>
    <div className="flex flex-wrap items-center gap-2">
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded font-semibold" style={{ background: bg, color: fg }}><ShieldAlert className="w-3.5 h-3.5" />Risk: {lbl}</span>
      <span style={{ color: P.muted }}>{r.flags.length ? `${r.flags.length} line${r.flags.length === 1 ? "" : "s"} to look at` : "No line touches sign-in, access control, routing or switching."}</span>
      {!busy ? <button type="button" id="ncfDiffExplain" className={`${btn} ml-auto`} onClick={explain}><Sparkles className="w-4 h-4" />Explain with AI</button>
        : <button type="button" className={`${btn} ml-auto`} onClick={() => stopAi()}><Square className="w-4 h-4" />Stop</button>}
    </div>
    {!!r.flags.length && <ul className="space-y-0.5" id="ncfDiffFlags">{r.flags.slice(0, 12).map((f, i) => <li key={i} data-flag={f.level} className="flex gap-2 items-baseline">
      <span className="px-1 rounded text-[10px] shrink-0" style={{ background: LV[f.level][1], color: LV[f.level][2] }}>{f.level}</span>
      <code className="font-mono" style={{ color: f.sign === "+" ? "#86efac" : "#fca5a5" }}>{f.sign} {maskSecrets(f.line).trim()}</code><span style={{ color: P.muted }}>{f.why}</span></li>)}
      {r.flags.length > 12 && <li style={{ color: P.muted }}>… and {r.flags.length - 12} more.</li>}</ul>}
    {err && <p className="flex gap-1.5 items-start" style={{ color: "#fcd34d" }}><CircleAlert className="w-3.5 h-3.5 shrink-0" />{err}</p>}
    {(ans || busy) && <div className="rounded-md p-2 space-y-1" style={{ background: P.inp, border: `1px solid ${P.line}` }}>
      <div className="flex items-center gap-2"><b>{aiName()}</b>{ar && <span data-airisk={ar} className="px-1.5 rounded text-[10px] font-semibold" style={{ background: LV[ar][1], color: LV[ar][2] }}>says {ar}</span>}{busy && <span style={{ color: P.muted }}>writing…</span>}</div>
      <pre id="ncfDiffAnswer" className="whitespace-pre-wrap font-sans text-xs leading-relaxed">{ans}</pre></div>}
  </div>;
}
