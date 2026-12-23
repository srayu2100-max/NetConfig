// The coloured heat of one floor of a Floor heatmap project, drawn on a canvas at a low resolution (the page smooths
// it). The map and the 3D view both draw with it, so they always show the same.
import * as W from "./wifiscan";
export type HeatOpts = { mode: "survey" | "plan"; metric: W.Metric; ssid: string; ble: string; req?: W.Req; others: boolean; popts: W.PlanOpts };
// How far from a reading the map is coloured: 15 m, and 25 m on a site wider than 100 m (outdoors a signal changes slowly).
export const reachM = (f: W.Floor) => f.mPerPx && Math.max(f.w, f.h) * f.mPerPx > 100 ? 25 : 15;
export function paintHeat(c: HTMLCanvasElement, proj: W.Project, i: number, o: HeatOpts, cells = 160) {
  const f = proj.floors[i], step = Math.max(4, Math.round(Math.max(f.w, f.h) / cells)), cw = Math.max(1, Math.ceil(f.w / step)), ch = Math.max(1, Math.ceil(f.h / step));
  c.width = cw; c.height = ch; const g = c.getContext("2d")!, img = g.createImageData(cw, ch), half = step / 2;
  const dot = (x: number, y: number, v: number | null) => { if (v == null) return; const [r, gg, b] = W.colour(W.goodness(v, o.metric)), k = (y * cw + x) * 4; img.data[k] = r; img.data[k + 1] = gg; img.data[k + 2] = b; img.data[k + 3] = 150; };
  if (o.mode === "plan") { const any = proj.floors.some((x, k) => (k === i || o.others) && x.mPerPx && x.plan && x.plan.aps.length);
    if (f.mPerPx && any) for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) dot(x, y, W.valueAt(W.projectPoint(proj.floors, i, x * step + half, y * step + half, { ...o.popts, others: o.others }), o.metric, "", o.req)); }
  else { const pts = f.points.map(p => ({ x: p.x, y: p.y, v: W.valueAt(p, o.metric, o.ssid, o.req, o.ble) })).filter(p => p.v != null) as { x: number; y: number; v: number }[], radius = f.mPerPx ? reachM(f) / f.mPerPx : Math.max(f.w, f.h) * 0.25;
    if (pts.length) for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) dot(x, y, W.idw(pts, x * step + half, y * step + half, radius)); }
  g.putImageData(img, 0, 0);
}
