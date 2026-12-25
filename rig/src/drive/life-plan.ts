// The night drive's traffic on the city grid's streets, planned (world phase 7, docs/DRIVE-WORLD-PLAN.md section 13):
// pure and tested (life.test.ts); life.ts drives the cars on it.
//   - The lanes: each link of each drawn street (streets-plan.ts) a segment each way, keeping right: an avenue two
//     lanes each way either side of its median, another street one. Alleys, parks, rail lines and canals carry none.
//   - Their ends: a junction (straight on, or turning right or left: never back the way it came), the road (a cross
//     street meeting it at grade or under its deck goes on across it to its other side's street), the grid's edge (the
//     car leaves, far out in the haze) or a dead end (never driven into: a segment is alive if it leads somewhere).
//   - The signals: at an avenue's junctions (streets-plan.ts's), a cycle of CYCLE_T seconds, each junction its own
//     offset; its two ways (the junction's first arm's axis and the rest) green in turn. The cars and the signals' lamps
//     (city.ts's lampMaterial) read the same clock (lightAt).
//   - The road's crossings at grade: the cross traffic stops for the drive's car (red from STOP_BEFORE seconds before it
//     crosses on its downbeat to STOP_AFTER after) and for the road's other cars passing (route.ts's meetings and
//     overtakes), and flows across the road the rest of the time.
import { sAt, sectionAt, tAt, type District, type Route } from "./route.ts";
import { along, rot, type StreetDraw } from "./streets-plan.ts";
import { GRID_REACH, type GridPlan, type P, type StreetKind } from "./grid-plan.ts";

/** A signal's cycle (s): each way green, then amber, then all red, then the other way's turn. */
export const CYCLE = { green: 11, amber: 2.5, allRed: 1 } as const;
export const CYCLE_T = 2 * (CYCLE.green + CYCLE.amber + CYCLE.allRed);
/** The road's crossing at grade: its cross traffic stopped from this long before the drive's car crosses to this long
 *  after (s); its first AMBER seconds amber (a car too near the line to stop goes on). The road's own light (the
 *  lamps city.ts draws on its signals) green from ROAD_GREEN before. */
export const STOP_BEFORE = 6, STOP_AFTER = 4, ROAD_GREEN = 2, AMBER = 2.5;
/** And for another of the road's cars passing (s before and after), when the drive's car is within PASS_NEAR m of the
 *  crossing: nearer, the two would be seen to meet. (Every car on the road passes every crossing some time: stopped for
 *  all of them within 650 m, Get Lucky's cross traffic stood still for 18 s about each of the car's crossings, and the
 *  light turning for the car came on traffic stopped long before.) */
const PASS_STOP = [1.4, 0.8] as const, PASS_NEAR = 180;

/** Each street kind's lanes (m right of its middle line, a lane each), speed limit (m/s) and how much it pulls the
 *  traffic at a junction. None on the rest. */
const KIND_LANES: Partial<Record<StreetKind | "exit", { offs: number[]; v0: number; pull: number }>> = {
  avenue: { offs: [3.15, 7.05], v0: 15, pull: 1.6 },
  local: { offs: [2.25], v0: 11, pull: 1 },
  frontage: { offs: [2.25], v0: 13.5, pull: 1.1 },
  bank: { offs: [2.25], v0: 12, pull: 0.9 },
  exit: { offs: [2.5], v0: 12, pull: 0.6 },
};
/** Cars a metre of lane by the street's district, near the camera (the strip and downtown busy, the highway's yards
 *  quiet). */
export const DENSITY: Record<District, number> = { strip: 1 / 38, downtown: 1 / 42, waterfront: 1 / 70, ramp: 1 / 80, highway: 1 / 95, outskirts: 0, tunnel: 0 };
/** Where a car going straight on, turning right and turning left is chosen (before each way's pull). */
const TURN_W = { straight: 0.55, right: 0.26, left: 0.19 };
/** A segment's stop line: its cars' middles this far before its end (m; the crossing's stripes and the stop line
 *  streets.ts paints are 4.4 to 5.6 m in). */
export const STOP_AT = 7.6;

export type SegEnd =
  | { kind: "junction"; j: number; axis: 0 | 1; signal: boolean }
  | { kind: "cross"; crossing: number }
  | { kind: "leave" }
  | { kind: "dead" };
export interface Seg {
  street: number; link: number; dir: 1 | -1;
  /** along the street, the car's way: from u0 to u1 (u1 < u0 going back along it) */
  u0: number; u1: number; len: number;
  /** its lanes, m right of the street's middle line looking the car's way (the outer last) */
  offs: number[];
  v0: number; density: number; pull: number;
  end: SegEnd;
  next: { seg: number; turn: -1 | 0 | 1; w: number }[];
  /** it leads somewhere (to the grid's edge or the road's other side, through junctions): cars drive into it */
  alive: boolean;
  district: District;
}
export interface Crossing {
  /** where on the road, the time the drive's car crosses it, and whether at grade (lights) or under its deck */
  s: number; t: number; grade: boolean;
  /** when its cross traffic is stopped: [from, to) each, in time order, merged */
  stop: [number, number][];
}
/** A piece of a segment (m along it, at most PIECE long), where the cars around the camera are counted and placed. */
export interface Piece { seg: number; a: number; b: number; x: number; z: number }
export interface LaneNet {
  segs: Seg[]; crossings: Crossing[]; pieces: Piece[];
  /** each junction's signals' offset in the cycle (s), NaN without signals */
  offset: number[];
  ms: number;
  stats: { segs: number; alive: number; lanesKm: number; crossings: number; grade: number; signals: number };
}

export const PIECE = 40;
const hash = (x: number) => { const v = Math.sin(x * 12.9898 + 78.233) * 43758.5453; return v - Math.floor(v); };

/** The light a way of a junction shows at time t: 2 green, 1 amber, 0 red. (city.ts's lampMaterial the same.) */
export function lightAt(offset: number, axis: 0 | 1, t: number): 0 | 1 | 2 {
  let p = (((t + offset) % CYCLE_T) + CYCLE_T) % CYCLE_T;
  if (axis) p = (p + CYCLE_T / 2) % CYCLE_T;
  return p < CYCLE.green ? 2 : p < CYCLE.green + CYCLE.amber ? 1 : 0;
}
/** A crossing's cross traffic at time t: 2 go, 1 amber (its stop's first AMBER seconds), 0 stopped. */
export function crossingAt(c: Crossing, t: number): 0 | 1 | 2 {
  for (const [a, b] of c.stop) {
    if (t < a) return 2;
    if (t < b) return t < a + AMBER ? 1 : 0;
  }
  return 2;
}

/** A point of a segment's lane: its place and the way the car faces, `s` m along it. */
export function laneAt(draw: StreetDraw, g: Seg, lane: number, s: number): { p: P; d: P } {
  const st = draw.streets[g.street];
  const { p, t } = along(st, g.u0 + g.dir * s);
  const n = rot(t), o = g.offs[Math.min(lane, g.offs.length - 1)] * g.dir;
  return { p: [p[0] + n[0] * o, p[1] + n[1] * o], d: [t[0] * g.dir, t[1] * g.dir] };
}

/** The lanes of the grid's streets, their ends and the ways on from each, the signals' offsets and the road's
 *  crossings' stops. */
export function planLanes(r: Route, plan: GridPlan, draw: StreetDraw): LaneNet {
  const t0 = performance.now();
  const segs: Seg[] = [];
  const reach = plan.streets.reduce((m, st) => Math.max(m, ...st.sl.map((q) => Math.abs(q[1]))), 0) || GRID_REACH;
  const leaveAt = Math.min(reach, GRID_REACH) * 0.72;
  // (where a street's end lies across from the road: the plan's own street's, its first or last point)
  const latAt = (street: number, end: 0 | 1): number => {
    const d = draw.streets[street];
    if (d.id < 0) return 0;
    const sl = plan.streets[d.id].sl;
    return Math.abs(end ? sl[sl.length - 1][1] : sl[0][1]);
  };
  const districtOf = (street: number): District => {
    const d = draw.streets[street];
    if (d.id < 0) return sectionAt(r, Math.max(0, Math.min(r.length, d.s))).district;
    const sl = plan.streets[d.id].sl, m = sl[Math.floor(sl.length / 2)];
    return sectionAt(r, Math.max(0, Math.min(r.length, m[0]))).district;
  };
  // ---- the segments: each link each way
  const segOf = new Map<string, number>(); // `${link}:${dir}`
  draw.links.forEach((ln, li) => {
    const st = draw.streets[ln.street];
    const k = KIND_LANES[st.kind];
    if (!k || ln.b - ln.a < 6) return;
    const district = districtOf(ln.street);
    for (const dir of [1, -1] as const) {
      const u0 = dir > 0 ? ln.a : ln.b, u1 = dir > 0 ? ln.b : ln.a;
      const endJ = dir > 0 ? ln.jb : ln.ja;
      let end: SegEnd;
      if (endJ >= 0) end = { kind: "junction", j: endJ, axis: 0, signal: draw.junctions[endJ].signals };
      else if (endJ === -2) end = { kind: "dead" }; // (a crossing: set below, with its pair)
      else if (endJ === -1 && st.id >= 0 && latAt(ln.street, dir > 0 ? 1 : 0) >= leaveAt) end = { kind: "leave" };
      else end = { kind: "dead" };
      segOf.set(`${li}:${dir}`, segs.length);
      segs.push({ street: ln.street, link: li, dir, u0, u1, len: Math.abs(u1 - u0), offs: k.offs, v0: k.v0, density: DENSITY[district] ?? 0, pull: k.pull, end, next: [], alive: false, district });
    }
  });
  // ---- the signals' offsets, and each way's axis at its junction (as streets-plan.ts's signals: the first arm's)
  const offset = draw.junctions.map((J, ji) => (J.signals ? hash(ji * 3.17 + (r.seed % 9973) * 0.013) * CYCLE_T : NaN));
  // ---- the ways on at each junction: from each segment coming in to each going out but its own link back
  const into = new Map<number, number[]>(), outOf = new Map<number, number[]>();
  segs.forEach((g, i) => {
    const ln = draw.links[g.link];
    const startJ = g.dir > 0 ? ln.ja : ln.jb;
    if (g.end.kind === "junction") { let l = into.get(g.end.j); if (!l) into.set(g.end.j, (l = [])); l.push(i); }
    if (startJ >= 0) { let l = outOf.get(startJ); if (!l) outOf.set(startJ, (l = [])); l.push(i); }
  });
  const dirAt = (g: Seg, s: number): P => {
    const { t } = along(draw.streets[g.street], g.u0 + g.dir * s);
    return [t[0] * g.dir, t[1] * g.dir];
  };
  for (const [j, ins] of into) {
    const J = draw.junctions[j];
    const axis = J.arms[0]?.dir ?? [1, 0];
    for (const i of ins) {
      const g = segs[i];
      const din = dirAt(g, g.len);
      if (g.end.kind === "junction") g.end.axis = Math.abs(din[0] * axis[0] + din[1] * axis[1]) > 0.7 ? 0 : 1;
      const rin = rot(din);
      for (const o of outOf.get(j) ?? []) {
        const h = segs[o];
        if (h.link === g.link) continue;
        const dout = dirAt(h, 0);
        const ahead = dout[0] * din[0] + dout[1] * din[1], right = dout[0] * rin[0] + dout[1] * rin[1];
        if (ahead < -0.5) continue;
        const turn: -1 | 0 | 1 = ahead > 0.7 ? 0 : right > 0 ? 1 : -1;
        g.next.push({ seg: o, turn, w: (turn === 0 ? TURN_W.straight : turn > 0 ? TURN_W.right : TURN_W.left) * h.pull });
      }
    }
  }
  // ---- the road's crossings: a cross street from the road's middle (draw's `road` "crossing") and its twin on the
  // road's other side at the same place; at grade (lights) or under the deck
  const crossings: Crossing[] = [];
  const roadEnds: { seg: number; out: number; s: number; side: number; grade: boolean }[] = [];
  draw.streets.forEach((st, i) => {
    if (st.road !== "crossing" || st.id < 0) return;
    const ln = draw.links.findIndex((l) => l.street === i && l.ja === -2);
    if (ln < 0) return;
    const inSeg = segOf.get(`${ln}:-1`), outSeg = segOf.get(`${ln}:1`);
    if (inSeg === undefined || outSeg === undefined) return;
    const P0 = plan.streets[st.id];
    roadEnds.push({ seg: inSeg, out: outSeg, s: st.s, side: Math.sign(P0.sl[P0.sl.length - 1][1]) || P0.side || 1, grade: P0.meets === "grade" });
  });
  const passes: number[] = [];
  for (const m of r.meetings) passes.push(m.t, sAt(r, m.t), -m.speed);
  for (const o of r.overtakes) passes.push(o.t, sAt(r, o.t), o.speed);
  for (const a of roadEnds) {
    const b = roadEnds.find((x) => x !== a && x.side !== a.side && Math.abs(x.s - a.s) < 3);
    if (!b) continue;
    let ci = crossings.findIndex((c) => Math.abs(c.s - (a.s + b.s) / 2) < 3);
    if (ci < 0) {
      const s = (a.s + b.s) / 2, t = tAt(r, Math.max(0, Math.min(r.length, s)));
      const win: [number, number][] = [];
      if (a.grade || b.grade) {
        win.push([t - STOP_BEFORE, t + STOP_AFTER]);
        for (let k = 0; k < passes.length; k += 3) {
          const [pt, ps, pv] = [passes[k], passes[k + 1], passes[k + 2]];
          const tc = pt + (s - ps) / pv;
          if (Number.isFinite(tc) && tc > -30 && tc < r.duration + 30 && Math.abs(sAt(r, Math.max(0, Math.min(r.duration, tc))) - s) < PASS_NEAR) win.push([tc - PASS_STOP[0] - AMBER, tc + PASS_STOP[1]]);
        }
      }
      win.sort((x, y) => x[0] - y[0]);
      const stop: [number, number][] = [];
      for (const w of win) { const l = stop[stop.length - 1]; if (l && w[0] <= l[1] + 1.5) l[1] = Math.max(l[1], w[1]); else stop.push([w[0], w[1]]); }
      ci = crossings.push({ s, t, grade: a.grade || b.grade, stop }) - 1;
    }
    segs[a.seg].end = { kind: "cross", crossing: ci };
    segs[a.seg].next = [{ seg: b.out, turn: 0, w: 1 }];
  }
  // ---- alive: leads to the grid's edge or across the road, through junctions (from the ends back, to a standstill)
  for (const g of segs) g.alive = g.end.kind === "leave" || g.end.kind === "cross";
  for (let changed = true; changed;) {
    changed = false;
    for (const g of segs) {
      if (g.alive || g.end.kind !== "junction") continue;
      if (g.next.some((n) => segs[n.seg].alive)) { g.alive = true; changed = true; }
    }
  }
  // (and a crossing's way on alive or not: its way across leads on only if the far side's does)
  for (const g of segs) {
    g.next = g.next.filter((n) => segs[n.seg].alive);
    if (g.end.kind !== "leave" && !g.next.length) g.alive = false;
  }
  for (let changed = true; changed;) {
    changed = false;
    for (const g of segs) {
      const keep = g.next.filter((n) => segs[n.seg].alive);
      if (keep.length !== g.next.length) { g.next = keep; changed = true; }
      if (g.alive && g.end.kind !== "leave" && !g.next.length) { g.alive = false; changed = true; }
    }
  }
  // ---- the pieces: each alive segment cut into pieces of PIECE m at most, each its middle in the world
  const pieces: Piece[] = [];
  segs.forEach((g, i) => {
    if (!g.alive || !g.density) return;
    const n = Math.max(1, Math.ceil(g.len / PIECE));
    for (let k = 0; k < n; k++) {
      const a = (g.len * k) / n, b = (g.len * (k + 1)) / n;
      const { p } = laneAt(draw, g, 0, (a + b) / 2);
      pieces.push({ seg: i, a, b, x: p[0], z: p[1] });
    }
  });
  const alive = segs.filter((g) => g.alive);
  return {
    segs, crossings, pieces, offset, ms: performance.now() - t0,
    stats: { segs: segs.length, alive: alive.length, lanesKm: alive.reduce((m, g) => m + g.len * g.offs.length, 0) / 1000, crossings: crossings.length, grade: crossings.filter((c) => c.grade).length, signals: offset.filter((o) => !Number.isNaN(o)).length },
  };
}
