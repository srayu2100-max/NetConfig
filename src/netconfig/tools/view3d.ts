// The 3D view's geometry (Survey3D.tsx): the floors of a project in metres, one above the other, seen from a direction.
// Seen without perspective, so each floor's plan is only turned and squashed, which a canvas can draw as a picture.
// Pure functions, checked by scripts/test-survey3.mjs.
import type { Floor } from "./wifiscan";
import { FLOOR_H } from "./wifiscan";
export type Cam = { yaw: number; pitch: number; zoom: number };   // degrees; pitch 90 looks straight down, 0 from the side
export type Slab = { i: number; x0: number; y0: number; w: number; h: number; z: number; height: number; mPerPx: number; scaled: boolean };
// Each floor with a plan: where it is in metres, and how high. A floor with no scale is shown 30 m wide.
export function slabs(floors: Floor[], spread = 1): Slab[] {
  let z = 0; const out: Slab[] = [];
  floors.forEach((f, i) => { const height = f.height || FLOOR_H; if (f.image && f.w) { const m = f.mPerPx || 30 / Math.max(f.w, f.h); out.push({ i, x0: f.dx || 0, y0: f.dy || 0, w: f.w * m, h: f.h * m, z: z * spread, height, mPerPx: m, scaled: !!f.mPerPx }); } z += height; });
  return out;
}
export type View = { pt: (x: number, y: number, z: number) => [number, number]; depth: (x: number, y: number) => number; plane: (s: Slab, k: number) => [number, number, number, number, number, number]; scale: number };
// Fits everything into a w × h picture; top: the height above the highest floor to leave room for.
export function view(list: Slab[], cam: Cam, w: number, h: number, top = FLOOR_H): View {
  const t = cam.yaw * Math.PI / 180, p = cam.pitch * Math.PI / 180, ct = Math.cos(t), st = Math.sin(t), sp = Math.sin(p), cp = Math.cos(p);
  const raw = (x: number, y: number, z: number): [number, number] => [x * ct - y * st, (x * st + y * ct) * sp - z * cp];
  // The middle and the size don't depend on the turn, so the picture doesn't jump or change size while it is turned.
  const x0 = Math.min(...list.map(s => s.x0)), y0 = Math.min(...list.map(s => s.y0)), x1 = Math.max(...list.map(s => s.x0 + s.w)), y1 = Math.max(...list.map(s => s.y0 + s.h)), zt = Math.max(...list.map(s => s.z)) + top;
  const c = raw((x0 + x1) / 2, (y0 + y1) / 2, zt / 2), across = Math.max(1, Math.hypot(x1 - x0, y1 - y0)), k = cam.zoom * 0.94 * Math.min(w / across, h / Math.max(1, across * sp + zt * cp));
  const pt = (x: number, y: number, z: number): [number, number] => { const q = raw(x, y, z); return [w / 2 + (q[0] - c[0]) * k, h / 2 + (q[1] - c[1]) * k]; };
  return { pt, scale: k, depth: (x, y) => x * st + y * ct,
    // The canvas transform that lays a picture with k metres per pixel on a floor.
    plane: (s, m) => { const o = pt(s.x0, s.y0, s.z); return [ct * k * m, st * sp * k * m, -st * k * m, ct * sp * k * m, o[0], o[1]]; } };
}
