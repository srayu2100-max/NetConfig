// The Ask AI button (owner, 24 Dec 2026: "make it floating and can move location"): it floats over every page and opens
// the Ask AI chat about NetConfig (AppHelper.tsx). Its look is the owner's own design (transition-transform, not -all, so it doesn't lag behind the
// pointer). Drag it anywhere, or move it with the arrow keys; the place is kept on this computer as the distance from
// the right and bottom edges, so it stays on screen when the window is made smaller.
import { useEffect, useRef, useState } from "react";

const KEY = "netconfig.askfloat", START = { right: 24, bottom: 56 }, GAP = 8;
export const askPlace = () => { try { const v = JSON.parse(localStorage.getItem(KEY) || "null"); if (v && Number.isFinite(v.right) && Number.isFinite(v.bottom)) return v; } catch (e) {} return START; };
export function AskFloat({ onOpen }: { onOpen: () => void }) {
  const [at, setAt] = useState<typeof START>(askPlace), box = useRef<HTMLButtonElement>(null), moved = useRef(false);
  const keep = (p: typeof START) => { const r = box.current!.getBoundingClientRect(), fit = (v: number, max: number) => Math.round(Math.max(GAP, Math.min(max - GAP, v)));
    return { right: fit(p.right, window.innerWidth - r.width), bottom: fit(p.bottom, window.innerHeight - r.height) }; };
  const save = (p: typeof START) => { try { localStorage.setItem(KEY, JSON.stringify(p)); } catch (e) {} };
  useEffect(() => { const f = () => setAt(p => keep(p)); f(); window.addEventListener("resize", f); return () => window.removeEventListener("resize", f); }, []);
  return <button ref={box} type="button" id="ncfAskFloat" title="Ask how to use NetConfig. Drag to move it." style={{ ...at, touchAction: "none" }}
    className="fixed z-[45] cursor-grab active:cursor-grabbing inline-flex items-center gap-2 px-6 py-3 rounded-full text-white text-sm font-semibold bg-gradient-to-r from-indigo-600 via-violet-600 to-pink-500 shadow-lg hover:-translate-y-0.5 transition-transform"
    onClick={() => { if (moved.current) { moved.current = false; return; } onOpen(); }}
    onKeyDown={(e) => { moved.current = false; const d = { ArrowLeft: [16, 0], ArrowRight: [-16, 0], ArrowUp: [0, 16], ArrowDown: [0, -16] }[e.key]; if (!d) return; e.preventDefault(); const p = keep({ right: at.right + d[0], bottom: at.bottom + d[1] }); setAt(p); save(p); }}
    onPointerDown={(e) => { if (e.button !== 0) return; const g = e.currentTarget, x = e.clientX, y = e.clientY, from = at; let p = from; moved.current = false; g.setPointerCapture(e.pointerId);
      const move = (ev: PointerEvent) => { const dx = ev.clientX - x, dy = ev.clientY - y; if (!moved.current && Math.hypot(dx, dy) < 5) return; moved.current = true; p = keep({ right: from.right - dx, bottom: from.bottom - dy }); setAt(p); };
      const up = () => { g.removeEventListener("pointermove", move); g.removeEventListener("pointerup", up); g.removeEventListener("pointercancel", up); if (moved.current) save(p); };
      g.addEventListener("pointermove", move); g.addEventListener("pointerup", up); g.addEventListener("pointercancel", up); }}>
    <span>✨</span><span>Ask AI</span></button>;
}
