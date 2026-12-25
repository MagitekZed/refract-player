// The night drive's people, planned (world phase 7's third step, docs/DRIVE-WORLD-PLAN.md section 13): pure and
// tested (life.test.ts); people.ts draws them.
//   - Walkers on the pavements round the city grid's blocks near the road: each block's outline pushed out onto its
//     pavement, a loop, its walkers going round it each way (keeping right), a few stopping now and then (a window, a
//     phone). As many as the district's streets have: the strip's crowded, downtown busy, the highway's yards next to
//     none; the blocks on the road the most.
//   - Standing in the plazas and the market: a few knots of people.
//   - At the strip's crossings at grade: a knot on each kerb of the road either side of the cross street, waiting while
//     the road has green (the car passing them on its downbeat) and crossing the road when its cross traffic goes
//     (life-plan.ts's crossingAt), back and forth while the road stays red long enough.
import { frameAt, ROAD_HALF, type District, type Route } from "./route.ts";
import { inPoly, type GridPlan, type P } from "./grid-plan.ts";
import type { StreetDraw } from "./streets-plan.ts";
import type { LaneNet } from "./life-plan.ts";

/** Walkers a metre of a block's loop by its district, within PEOPLE_NEAR of the road (half that out to PEOPLE_OUT). */
export const WALKERS: Record<District, number> = { strip: 1 / 7, downtown: 1 / 10, waterfront: 1 / 14, ramp: 1 / 40, highway: 1 / 55, outskirts: 0, tunnel: 0 };
export const PEOPLE_NEAR = 60, PEOPLE_OUT = 170;
/** A loop's line out from the block's edge onto its pavement (m), and each way's walkers either side of it. */
const LOOP_OUT = 1.7, WAY_APART = 0.55;
/** A person's walking pace (m/s) and the road's crossing's length to walk (its kerbs, m out from its middle). */
export const PACE = [1.05, 1.6] as const, KERB = ROAD_HALF + 0.9;

export interface Loop {
  pts: P[]; cum: number[]; len: number;
  /** its middle, for finding the loops near the camera */
  x: number; z: number; r: number;
  district: District;
  /** its first walker in `walkers`, and how many */
  w0: number; wn: number;
}
/** A walker: its loop, where on it at time 0 (m), its pace (m/s, with the sign of its way round), out from the loop's
 *  line (m), and its pauses: every `cycle` s it stands for `stand` s (0: never). */
export interface Walker { loop: number; at: number; v: number; out: number; cycle: number; stand: number; seed: number }
/** Someone standing: in a plaza, the market. */
export interface Stander { x: number; z: number; face: number; seed: number }
/** A knot at a crossing at grade: its kerbs either side of the road, the road's crossing's index in the lanes, its
 *  people's places about its kerb (along the road, back from the kerb) and paces. */
export interface Knot { s: number; a: P; b: P; crossing: number; people: { along: number; back: number; pace: number; seed: number }[] }
export interface PeoplePlan {
  loops: Loop[]; walkers: Walker[]; standers: Stander[]; knots: Knot[];
  /** the loops and the standers by 100 m cells, for the ones near the camera */
  cells: Map<number, { loops: number[]; standers: number[]; knots: number[] }>;
  ms: number;
  stats: { loops: number; walkers: number; standers: number; knots: number; knotPeople: number };
}

export const CELL = 100;
export const cellKey = (x: number, z: number) => Math.floor(x / CELL) * 100003 + Math.floor(z / CELL);
const hash = (x: number) => { const v = Math.sin(x * 12.9898 + 78.233) * 43758.5453; return v - Math.floor(v); };

/** A loop's point `u` m round it, and the way it runs there. */
export function loopAt(l: Loop, u: number): { p: P; d: P } {
  u = ((u % l.len) + l.len) % l.len;
  const { pts, cum } = l;
  let lo = 0, hi = pts.length - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (cum[m] <= u) lo = m; else hi = m; }
  const a = pts[lo], b = pts[lo + 1], seg = cum[lo + 1] - cum[lo], f = seg > 1e-9 ? (u - cum[lo]) / seg : 0;
  const dx = b[0] - a[0], dz = b[1] - a[1], l2 = Math.hypot(dx, dz) || 1;
  return { p: [a[0] + dx * f, a[1] + dz * f], d: [dx / l2, dz / l2] };
}

/** A walker's place round its loop at time t (m), standing still through its pauses. */
export function walkedAt(w: Walker, t: number): { u: number; moving: boolean } {
  if (!w.cycle) return { u: w.at + w.v * t, moving: true };
  const walk = w.cycle - w.stand, k = Math.floor(t / w.cycle), f = t - k * w.cycle;
  const moved = k * walk + Math.min(f, walk);
  return { u: w.at + w.v * moved, moving: f < walk };
}

/** A block's outline pushed out by `d` (m): each corner along its two edges' outward normals (a sharp one held). */
function pushOut(pts: P[], d: number): P[] {
  const n = pts.length;
  const normals: P[] = [];
  for (let i = 0; i < n; i++) {
    const a = pts[i], b = pts[(i + 1) % n], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1;
    let nx = dz / l, nz = -dx / l;
    const mx = (a[0] + b[0]) / 2 + nx * 0.3, mz = (a[1] + b[1]) / 2 + nz * 0.3;
    if (inPoly(pts, mx, mz)) { nx = -nx; nz = -nz; }
    normals.push([nx, nz]);
  }
  return pts.map((p, i) => {
    const n1 = normals[(i + n - 1) % n], n2 = normals[i];
    let mx = n1[0] + n2[0], mz = n1[1] + n2[1];
    const ml = Math.hypot(mx, mz);
    if (ml < 1e-6) return [p[0] + n2[0] * d, p[1] + n2[1] * d] as P;
    mx /= ml; mz /= ml;
    const k = d / Math.max(0.35, mx * n2[0] + mz * n2[1]);
    return [p[0] + mx * k, p[1] + mz * k] as P;
  });
}

export function planPeople(r: Route, plan: GridPlan, draw: StreetDraw | null, net: LaneNet | null): PeoplePlan {
  const t0 = performance.now();
  const loops: Loop[] = [], walkers: Walker[] = [], standers: Stander[] = [], knots: Knot[] = [];
  const cells: PeoplePlan["cells"] = new Map();
  const cell = (x: number, z: number) => { const k = cellKey(x, z); let c = cells.get(k); if (!c) cells.set(k, (c = { loops: [], standers: [], knots: [] })); return c; };
  for (const b of plan.blocks) {
    if (b.kind === "tunnel" || b.kind === "infield" || b.pts.length < 3) continue;
    const near = Math.min(...b.sl.map((q) => Math.abs(q[1])));
    if (near > PEOPLE_OUT) continue;
    const dens = (WALKERS[b.district] ?? 0) * (near < PEOPLE_NEAR ? 1 : 0.5) * (b.kind === "port" ? 0.2 : 1);
    if (!dens) continue;
    const pts = pushOut(b.pts, LOOP_OUT);
    pts.push(pts[0]);
    const cum = [0];
    for (let k = 1; k < pts.length; k++) cum.push(cum[k - 1] + Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]));
    const len = cum[cum.length - 1];
    if (len < 20) continue;
    let x = 0, z = 0;
    for (const p of b.pts) { x += p[0]; z += p[1]; }
    x /= b.pts.length; z /= b.pts.length;
    const rad = Math.max(...b.pts.map((p) => Math.hypot(p[0] - x, p[1] - z))) + LOOP_OUT;
    const li = loops.length, w0 = walkers.length;
    const n = Math.round(len * dens);
    for (let k = 0; k < n; k++) {
      const h = (j: number) => hash(b.id * 131.7 + k * 17.31 + j * 3.71 + (r.seed % 7919) * 0.37);
      const way = h(1) < 0.5 ? 1 : -1;
      const pause = h(2) < 0.28;
      walkers.push({
        loop: li, at: h(3) * len, v: way * (PACE[0] + (PACE[1] - PACE[0]) * h(4)),
        // (each way keeping to its right of the loop's line: the loop runs round with the block on one side)
        out: way * WAY_APART + (h(5) - 0.5) * 0.4,
        cycle: pause ? 14 + h(6) * 22 : 0, stand: pause ? 3 + h(7) * 7 : 0, seed: Math.floor(h(8) * 1e6),
      });
    }
    loops.push({ pts, cum, len, x, z, r: rad, district: b.district, w0, wn: walkers.length - w0 });
    cell(x, z).loops.push(li);
    // the plazas' and the market's knots of people standing about
    if (b.kind === "plaza" || b.use === "plaza" || b.use === "market") {
      const m = Math.round(Math.min(18, b.area / 160) * (WALKERS[b.district] ? 1 : 0));
      let made = 0;
      for (let k = 0; k < m * 6 && made < m; k++) {
        const h = (j: number) => hash(b.id * 71.3 + k * 9.17 + j * 5.3 + (r.seed % 6007) * 0.41);
        const cx = x + (h(1) - 0.5) * rad * 1.4, cz = z + (h(2) - 0.5) * rad * 1.4;
        if (!inPoly(b.pts, cx, cz)) continue;
        // (two to four together, facing in)
        const many = 2 + Math.floor(h(3) * 3);
        for (let q = 0; q < many && made < m; q++, made++) {
          const a = (q / many) * Math.PI * 2 + h(4) * 6.28, rr = 0.55 + h(5 + q) * 0.3;
          const sx = cx + Math.cos(a) * rr, sz = cz + Math.sin(a) * rr;
          cell(sx, sz).standers.push(standers.length);
          standers.push({ x: sx, z: sz, face: Math.atan2(cx - sx, cz - sz), seed: Math.floor(h(9 + q) * 1e6) });
        }
      }
    }
  }
  // ---- the knots at the road's crossings at grade: either side of the cross street, on each kerb
  if (draw && net) {
    net.crossings.forEach((c, ci) => {
      if (!c.grade) return;
      const st = draw.streets.find((d) => d.road === "crossing" && Math.abs(d.s - c.s) < 3);
      const half = st ? st.half + st.walk * 0.5 : 6;
      for (const side of [-1, 1]) {
        const s = c.s + side * (half + 1.2);
        if (s < 0 || s > r.length) continue;
        const f = frameAt(r, s);
        const a: P = [f.x - f.rx * KERB, f.z - f.rz * KERB], b: P = [f.x + f.rx * KERB, f.z + f.rz * KERB];
        const people: Knot["people"] = [];
        const h = (j: number) => hash(ci * 53.1 + side * 7.7 + j * 2.9 + (r.seed % 5003) * 0.29);
        const n = 2 + Math.floor(h(1) * 5);
        for (let k = 0; k < n; k++) people.push({ along: (h(2 + k) - 0.5) * 2.4, back: h(10 + k) * 1.4, pace: PACE[0] + (PACE[1] - PACE[0]) * h(20 + k), seed: Math.floor(h(30 + k) * 1e6) });
        const ki = knots.length;
        knots.push({ s, a, b, crossing: ci, people });
        cell((a[0] + b[0]) / 2, (a[1] + b[1]) / 2).knots.push(ki);
      }
    });
  }
  return {
    loops, walkers, standers, knots, cells, ms: performance.now() - t0,
    stats: { loops: loops.length, walkers: walkers.length, standers: standers.length, knots: knots.length, knotPeople: knots.reduce((m, k) => m + k.people.length, 0) },
  };
}

/** A knot's person at time t: how far across the road from kerb a to kerb b (0 at a, 1 at b), and whether walking.
 *  They cross when the road's cross traffic goes (its light red for the road), one way then the other, a while
 *  between, starting only with time to reach the far kerb before it turns: `goes` the crossing's go windows. */
/** A crossing's go windows for the people waiting at it: between its stops (the road's green), from before the song
 *  to after it. */
export function goWindows(stop: [number, number][], duration: number): [number, number][] {
  const out: [number, number][] = [];
  let a = -60;
  for (const [s0, s1] of stop) { if (s0 > a) out.push([a, s0]); a = Math.max(a, s1); }
  out.push([a, duration + 60]);
  return out;
}

export function acrossAt(goes: [number, number][], pace: number, seed: number, t: number): { f: number; walking: boolean } {
  const walk = (2 * KERB) / pace, rest = 5 + (seed % 7);
  let side = 0;
  for (const [a, b] of goes) {
    if (a > t) break;
    // (in this window: crossings every walk + rest seconds while one fits)
    const start = a + 1 + (seed % 3) * 0.7;
    const n = Math.max(0, Math.floor((Math.min(b, t + walk + rest) - start + rest) / (walk + rest)));
    for (let k = 0; k < n; k++) {
      const s0 = start + k * (walk + rest);
      if (s0 + walk > b - 0.5) break;
      if (t < s0) return { f: side, walking: false };
      if (t < s0 + walk) { const g = (t - s0) / walk; return { f: side ? 1 - g : g, walking: true }; }
      side = 1 - side;
    }
  }
  return { f: side, walking: false };
}
