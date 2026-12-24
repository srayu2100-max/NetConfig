// The AI Copilot button (owner, 24 Dec 2026: "make it floating and can move location"): it floats over every page and opens
// AI Config. Drag it anywhere, or move it with the arrow keys; the place is kept on this computer as the distance from the
// right and bottom edges, so it stays on screen when the window is made smaller.
import { useEffect, useRef, useState } from "react";

const KEY = "netconfig.copilot", START = { right: 24, bottom: 56 }, GAP = 8;
const load = () => { try { const v = JSON.parse(localStorage.getItem(KEY) || "null"); if (v && Number.isFinite(v.right) && Number.isFinite(v.bottom)) return v; } catch (e) {} return START; };
export function Copilot({ onOpen }: { onOpen: () => void }) {
  const [at, setAt] = useState<typeof START>(load), box = useRef<HTMLButtonElement>(null), moved = useRef(false);
  const keep = (p: typeof START) => { const r = box.current!.getBoundingClientRect(), fit = (v: number, max: number) => Math.round(Math.max(GAP, Math.min(max - GAP, v)));
    return { right: fit(p.right, window.innerWidth - r.width), bottom: fit(p.bottom, window.innerHeight - r.height) }; };
  const save = (p: typeof START) => { try { localStorage.setItem(KEY, JSON.stringify(p)); } catch (e) {} };
  useEffect(() => { const f = () => setAt(p => keep(p)); f(); window.addEventListener("resize", f); return () => window.removeEventListener("resize", f); }, []);
  return <button ref={box} type="button" id="ncfCopilot" title="Open AI Config. Drag to move it." style={{ ...at, touchAction: "none" }}
    className="fixed z-[45] cursor-grab active:cursor-grabbing inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-cyan-950/40 backdrop-blur border border-cyan-400/60 text-cyan-200 text-sm font-semibold shadow-[0_0_15px_rgba(34,211,238,0.35)] hover:shadow-[0_0_25px_rgba(34,211,238,0.6)] transition-shadow"
    onClick={() => { if (moved.current) { moved.current = false; return; } onOpen(); }}
    onKeyDown={(e) => { moved.current = false; const d = { ArrowLeft: [16, 0], ArrowRight: [-16, 0], ArrowUp: [0, 16], ArrowDown: [0, -16] }[e.key]; if (!d) return; e.preventDefault(); const p = keep({ right: at.right + d[0], bottom: at.bottom + d[1] }); setAt(p); save(p); }}
    onPointerDown={(e) => { if (e.button !== 0) return; const g = e.currentTarget, x = e.clientX, y = e.clientY, from = at; let p = from; moved.current = false; g.setPointerCapture(e.pointerId);
      const move = (ev: PointerEvent) => { const dx = ev.clientX - x, dy = ev.clientY - y; if (!moved.current && Math.hypot(dx, dy) < 5) return; moved.current = true; p = keep({ right: from.right - dx, bottom: from.bottom - dy }); setAt(p); };
      const up = () => { g.removeEventListener("pointermove", move); g.removeEventListener("pointerup", up); g.removeEventListener("pointercancel", up); if (moved.current) save(p); };
      g.addEventListener("pointermove", move); g.addEventListener("pointerup", up); g.addEventListener("pointercancel", up); }}>
    <span>🤖</span><span>AI Copilot</span></button>;
}
