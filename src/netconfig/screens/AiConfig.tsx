// NetConfig › AI Config: one page for setting up a switch, router or firewall (owner, 24 Dec 2026: "Merge Setup guide and
// AI Config"). Choose a job: the AI (or NetConfig's own builder) writes the steps for one job (AiHelper.tsx). Setup guide:
// the whole first setup of a model, in order (Guide.tsx). Both work on the same device: choosing it in one chooses it in
// the other. Both stay loaded, so an answer or the ticked steps are still there after looking at the other.
import { useEffect, useState } from "react";
import { BookOpen, Sparkles } from "lucide-react";
import { P } from "../theme";
import { AiHelper } from "./AiHelper";
import { Guide } from "./Guide";

export type AiView = "job" | "guide";
// go: { v, n } opens a view from outside; n goes up each time, so the same view can be asked for again.
export function AiConfig({ go, guide, ai }: { go: { v: AiView; n: number }; guide: any; ai: any }) {
  const [view, setView] = useState<AiView>(go.v), [toAi, setToAi] = useState({ name: "", n: 0 }), [toGuide, setToGuide] = useState({ vendor: "", family: "", n: 0 });
  useEffect(() => { setView(go.v); }, [go.n]);
  const tell = (name: string) => setToAi(x => ({ name, n: x.n + 1 }));
  return <div id="ncfAiPage">
    <header className="px-4 pt-4 flex flex-wrap items-center gap-x-4 gap-y-2">
      <div className="min-w-0"><h1 className="text-[17px] font-bold text-slate-50">AI Config</h1><p className="text-[12.5px]" style={{ color: P.muted }}>Set up a switch, router or firewall, step by step.</p></div>
      <div role="group" aria-label="AI Config" className="ml-auto inline-flex rounded-lg p-0.5 gap-0.5" style={{ background: P.inp, border: `1px solid ${P.line}` }}>
        {([["job", "Choose a job", Sparkles], ["guide", "Setup guide", BookOpen]] as const).map(([k, l, I]) => <button key={k} type="button" data-aiview={k} aria-pressed={view === k} onClick={() => setView(k)}
          className="inline-flex items-center gap-1.5 h-8 px-3 rounded-md text-[12.5px] font-medium hover:text-white" style={{ background: view === k ? "#1f2a24" : undefined, color: view === k ? "#fff" : P.muted }}><I className="w-4 h-4" style={{ color: view === k ? P.accent : undefined }} />{l}</button>)}</div>
    </header>
    <div hidden={view !== "job"}><AiHelper {...ai} pick={toAi} onDevice={(d) => setToGuide(x => ({ vendor: d.vendor, family: d.family, n: x.n + 1 }))} onGuide={() => setView("guide")} /></div>
    <div hidden={view !== "guide"}><Guide {...guide} pick={toGuide} onModel={tell} onAsk={(name) => { tell(name); setView("job"); }} /></div>
  </div>;
}
