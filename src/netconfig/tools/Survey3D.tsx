// Floor heatmap › 3D (23 Dec 2026): every floor of the project above the next, each with its heat, walls, readings and
// access points, to turn with the mouse or the arrow keys. It shows what the map shows: same measure, network and mode.
import { useEffect, useMemo, useRef, useState } from "react";
import { Camera, RotateCcw } from "lucide-react";
import * as W from "./wifiscan";
import { paintHeat, type HeatOpts } from "./heat";
import { slabs, view, type Cam } from "./view3d";
import { P, btn } from "../theme";

const START: Cam = { yaw: -30, pitch: 35, zoom: 1 };
export function Survey3D({ proj, heat, save }: { proj: W.Project; heat: HeatOpts; save: (c: HTMLCanvasElement) => void }) {
  const cv = useRef<HTMLCanvasElement>(null), box = useRef<HTMLDivElement>(null), [cam, setCam] = useState<Cam>(START), [spread, setSpread] = useState(3), [only, setOnly] = useState(false), [size, setSize] = useState({ w: 900, h: 560 });
  const drag = useRef<{ x: number; y: number; cam: Cam } | null>(null), [imgs, setImgs] = useState<Record<string, HTMLImageElement>>({});
  useEffect(() => { const el = box.current; if (!el) return; const o = new ResizeObserver(() => { const w = Math.round(el.clientWidth); if (w > 50) setSize({ w, h: Math.round(Math.max(420, Math.min(720, w * 0.62))) }); }); o.observe(el); return () => o.disconnect(); }, []);
  // The plans as pictures. Kept by their data, so a floor that didn't change isn't read again.
  useEffect(() => { let off = false; for (const f of proj.floors) if (f.image && !imgs[f.image]) { const im = new Image(); im.onload = () => { if (!off) setImgs(x => ({ ...x, [f.image]: im })); }; im.src = f.image; } return () => { off = true; }; }, [proj]);
  const shown = useMemo(() => slabs(proj.floors, spread).filter(s => !only || s.i === proj.cur), [proj, spread, only]);
  // The heat is worked out when the survey changes, not while the view is turned.
  const heats = useMemo(() => Object.fromEntries(shown.map(s => { const c = document.createElement("canvas"); paintHeat(c, proj, s.i, heat, heat.mode === "plan" && shown.length > 2 ? 70 : 100); return [s.i, c]; })), [proj, only, heat.mode, heat.metric, heat.ssid, heat.ble, heat.req, heat.others]);
  useEffect(() => { const c = cv.current; if (!c || !shown.length) return; const r = Math.min(2, window.devicePixelRatio || 1); c.width = size.w * r; c.height = size.h * r; const g = c.getContext("2d")!; draw(g, r); }, [shown, heats, cam, size, imgs]);

  function draw(g: CanvasRenderingContext2D, r: number) {
    const v = view(shown, cam, size.w, size.h), base = () => g.setTransform(r, 0, 0, r, 0, 0); base(); g.fillStyle = "#0b0d0f"; g.fillRect(0, 0, size.w, size.h);
    const poly = (ps: [number, number][], fill: string, line = "") => { g.beginPath(); ps.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); g.closePath(); g.fillStyle = fill; g.fill(); if (line) { g.strokeStyle = line; g.lineWidth = 1; g.stroke(); } };
    const tag = (text: string, x: number, y: number, bg: string) => { g.font = "bold 11px sans-serif"; g.textAlign = "center"; g.textBaseline = "middle"; const w = g.measureText(text).width + 10; g.fillStyle = bg; g.fillRect(x - w / 2, y - 8, w, 16); g.fillStyle = "#fff"; g.fillText(text, x, y); };
    for (const s of shown) { const f = proj.floors[s.i], m = s.mPerPx, X = (x: number) => s.x0 + x * m, Y = (y: number) => s.y0 + y * m, z = s.z;
      const corners = [[s.x0, s.y0], [s.x0 + s.w, s.y0], [s.x0 + s.w, s.y0 + s.h], [s.x0, s.y0 + s.h]].map(([x, y]) => v.pt(x, y, z));
      g.globalAlpha = 0.92; poly(corners, "#F1F5F9"); g.globalAlpha = 1;
      const lay = (im: CanvasImageSource, iw: number, ih: number, w: number, h: number, a: number) => { g.save(); const [p, q, t, u, e, d] = v.plane(s, 1); g.setTransform(p * r, q * r, t * r, u * r, e * r, d * r); g.globalAlpha = a; g.imageSmoothingEnabled = true; g.imageSmoothingQuality = "high"; g.drawImage(im, 0, 0, iw, ih, 0, 0, w, h); g.restore(); };
      const im = imgs[f.image]; if (im) lay(im, im.naturalWidth, im.naturalHeight, s.w, s.h, 0.95);
      const hc = heats[s.i]; if (hc) lay(hc, hc.width, hc.height, s.w, s.h, 1);
      poly(corners, "rgba(0,0,0,0)", s.i === proj.cur ? "#38BDF8" : "#64748B");
      // What stands on the floor, farthest first.
      const high = Math.min(s.height * Math.max(1, spread) * 0.8, 2.6), big = Math.max(s.w, s.h), col = Math.max(2.4, big * 0.06), things: { d: number; f: () => void }[] = [];
      if (heat.mode === "plan" && f.plan) for (const w of f.plan.walls) { const a: [number, number] = [X(w.a.x), Y(w.a.y)], b: [number, number] = [X(w.b.x), Y(w.b.y)], loss = W.materialOf(w.kind, proj.mats).db[1];
        things.push({ d: v.depth((a[0] + b[0]) / 2, (a[1] + b[1]) / 2), f: () => poly([v.pt(a[0], a[1], z), v.pt(b[0], b[1], z), v.pt(b[0], b[1], z + high), v.pt(a[0], a[1], z + high)], loss >= 10 ? "rgba(30,41,59,0.62)" : "rgba(148,163,184,0.45)", "#334155") }); }
      if (heat.mode === "plan" && f.plan) for (const a of f.plan.aps) { const x = X(a.x), y = Y(a.y); things.push({ d: v.depth(x, y), f: () => { const lo = v.pt(x, y, z), up = v.pt(x, y, z + high); g.strokeStyle = "#1E3A8A"; g.lineWidth = 2; g.beginPath(); g.moveTo(...lo); g.lineTo(...up); g.stroke();
        if (W.antennaOf(a.antenna, proj.ants).hpbw < 360) { const t = (a.azimuth || 0) * Math.PI / 180, L = big / 14, e = v.pt(x + L * Math.sin(t), y - L * Math.cos(t), z + high); g.strokeStyle = "#60A5FA"; g.setLineDash([5, 3]); g.beginPath(); g.moveTo(...up); g.lineTo(...e); g.stroke(); g.setLineDash([]); }
        tag(a.name, up[0], up[1] - 6, "#1E3A8A"); } }); }
      // A reading stands as a column: the better the value, the higher and greener.
      if (heat.mode === "survey") f.points.forEach((p, i) => { const x = X(p.x), y = Y(p.y), val = W.valueAt(p, heat.metric, heat.ssid, heat.req, heat.ble), good = val == null ? 0 : W.goodness(val, heat.metric), rgb = val == null ? [148, 163, 184] : W.colour(good);
        things.push({ d: v.depth(x, y), f: () => { const lo = v.pt(x, y, z), up = v.pt(x, y, z + col * (0.12 + good * 0.88)); g.lineCap = "round"; g.strokeStyle = "#0f172a"; g.lineWidth = 9; g.beginPath(); g.moveTo(...lo); g.lineTo(...up); g.stroke(); g.strokeStyle = `rgb(${rgb})`; g.lineWidth = 6; g.beginPath(); g.moveTo(...lo); g.lineTo(...up); g.stroke(); g.lineCap = "butt"; tag(String(i + 1), up[0], up[1] - 9, "#0f172a"); } }); });
      things.sort((a, b) => a.d - b.d).forEach(t => t.f());
      const left = corners.reduce((a, b) => b[0] < a[0] ? b : a); g.font = "bold 12px sans-serif"; const nw = g.measureText(f.name).width / 2 + 6; tag(f.name, Math.max(nw, left[0]), left[1] + 14, s.i === proj.cur ? "#0369A1" : "#334155"); }
  }
  const turn = (dy: number, dp: number) => setCam(c => ({ ...c, yaw: (c.yaw + dy) % 360, pitch: Math.max(5, Math.min(90, c.pitch + dp)) }));
  const key = (e) => { const k = { ArrowLeft: [-10, 0], ArrowRight: [10, 0], ArrowUp: [0, 5], ArrowDown: [0, -5] }[e.key as string]; if (k) { e.preventDefault(); turn(k[0], k[1]); } };
  const zoom = (f: number) => setCam(c => ({ ...c, zoom: Math.max(0.4, Math.min(6, c.zoom * f)) }));
  const wheel = useRef(zoom); wheel.current = zoom;
  useEffect(() => { const c = cv.current; if (!c) return; const h = (e: WheelEvent) => { e.preventDefault(); wheel.current(Math.exp(-e.deltaY / 500)); }; c.addEventListener("wheel", h, { passive: false }); return () => c.removeEventListener("wheel", h); }, [!shown.length]);
  const noScale = shown.some(s => !s.scaled);
  return <div className="space-y-2" id="ncfSurvey3d" ref={box}>
    {!shown.length ? <div className="rounded border border-dashed border-slate-600 h-80 grid place-items-center text-slate-400">No floor plan yet, so there is nothing to show in 3D.</div> : <>
      <div className="flex flex-wrap items-center gap-1.5">
        <button type="button" className={btn} data-cam="corner" onClick={() => setCam(START)}><RotateCcw className="w-3.5 h-3.5" />From the corner</button>
        <button type="button" className={btn} data-cam="top" onClick={() => setCam(c => ({ ...c, yaw: 0, pitch: 90 }))}>From above</button>
        <button type="button" className={btn} data-cam="side" onClick={() => setCam(c => ({ ...c, yaw: 0, pitch: 8 }))}>From the side</button>
        <button type="button" className={btn} aria-label="Zoom out" onClick={() => zoom(1 / 1.25)}>−</button><button type="button" className={btn} aria-label="Zoom in" onClick={() => zoom(1.25)}>+</button>
        {proj.floors.length > 1 && <><label className="flex items-center gap-1.5 text-slate-300 ml-2">Space between floors<input type="range" id="ncf3dSpread" min="1" max="5" step="0.25" value={spread} onChange={(e) => setSpread(+e.target.value)} className="w-28" /></label>
          <label className="flex items-center gap-1.5 text-slate-300"><input type="checkbox" id="ncf3dOnly" checked={only} onChange={(e) => setOnly(e.target.checked)} />Only {proj.floors[proj.cur].name}</label></>}
        <span className="flex-1" /><button type="button" className={btn} id="ncf3dSave" onClick={() => cv.current && save(cv.current)}><Camera className="w-3.5 h-3.5" />Save picture</button></div>
      <canvas ref={cv} id="ncf3dCanvas" tabIndex={0} role="img" aria-label={`3D view of ${shown.length} floor${shown.length === 1 ? "" : "s"}. Arrow keys turn it.`} data-yaw={Math.round(cam.yaw)} data-pitch={Math.round(cam.pitch)} className="w-full rounded border border-slate-700 select-none" style={{ height: size.h, background: P.term, cursor: "grab", touchAction: "none" }} onKeyDown={key}
        onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); drag.current = { x: e.clientX, y: e.clientY, cam }; }} onPointerUp={() => { drag.current = null; }} onPointerCancel={() => { drag.current = null; }}
        onPointerMove={(e) => { const d = drag.current; if (d) setCam({ ...d.cam, zoom: cam.zoom, yaw: d.cam.yaw - (e.clientX - d.x) * 0.4, pitch: Math.max(5, Math.min(90, d.cam.pitch + (e.clientY - d.y) * 0.3)) }); }} />
      <p className="text-slate-400">Drag to turn, scroll to zoom. {heat.mode === "survey" ? "Each column is a reading: taller and greener is better." : "Walls stand on the plan; the darker ones stop more signal."}{noScale ? " A floor with no scale is drawn 30 m wide: set its scale on the map." : ""}</p></>}
  </div>;
}
