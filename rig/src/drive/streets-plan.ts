// The night drive's city grid, drawn (docs/DRIVE-GRID-PLAN.md section 5, the grid plan's phase G2): the plan of the
// drawing, pure and tested (streets.test.ts), the map page's too (drive-map.ts); streets.ts builds the ground from it.
// Each drawn street is cut at its junctions into links; at each junction a patch of carriageway where the streets cross
// and a pavement corner between each two streets leaving it; the lamps along the links and signals at an avenue's
// junctions.
import { frameAt, sectionAt, ROAD_HALF, type Route } from "./route.ts";
import { FAMILY, FAMILY_OF, type GridPlan, type GridWorld, type P, type StreetKind } from "./grid-plan.ts";

/** The road's pavement's outer edge (city.ts's surfaces): a cross street meeting the road starts here. */
export const ROAD_EDGE = 12;
/** A joined exit's street is drawn here from this many of its points past its landing (freeway.ts draws the rest, as
 *  it widens: freeway.ts's streetHalf), at freeway.ts's STREET_HALF. */
export const EXIT_FROM = 5, EXIT_STREET_HALF = 5;
/** Raw crossings this close together (m) are one junction. */
const CLUSTER = 10;
/** Two junctions along a street closer than this (m) whose cuts overlap are one; farther apart, each is cut short. */
const MERGE_GAP = 24;
/** A street's end this near another's middle line (m) meets it. */
const END_TOL = 3;
/** The lamps: how far apart along a link (m), how far from its ends at least, out from the kerb onto the pavement, and
 *  their heads (city.ts's pole: its arm 2.85 m back over the street, the head 8.85 m up). */
const LAMP_EVERY: Partial<Record<StreetKind | "exit", number>> = { local: 34, bank: 34, frontage: 34, exit: 34, avenue: 38 };
export const LAMP_END = 8, LAMP_OUT = 0.7, LAMP_ARM = 2.85;
/** A lamp's pool on the ground (m), as the road's (city.ts: a 13 m quad on the street). */
export const POOL_R = 6.5;

// ---------------------------------------------------------------------------------------------------------------------
// the plan: junctions, links, corners, lamps and signals (pure, tested: streets.test.ts)

export interface DStreet {
  /** the plan's street, or -1 - n for the world's exit n */
  id: number; kind: StreetKind | "exit"; half: number; walk: number;
  /** its middle line in the world, and the length along it to each point */
  pts: P[]; cum: number[];
  /** where it starts at the road: a crossing there (the street districts) or not (beside the highway's frontage) */
  road: "crossing" | "plain" | null;
  /** the road's place by its start (its section's colours) */
  s: number;
}
export interface Arm {
  street: number;
  /** out from the junction along the street, and the cut across it where its link starts */
  dir: P; cut: P; u: number;
  half: number; walk: number;
}
export interface Junction {
  x: number; z: number;
  streets: number[]; arms: Arm[];
  /** the carriageway where the streets cross: a convex outline */
  box: P[];
  /** the pavement corners between each two arms: each outline, and each point's distance from its kerb (the chord
   *  across the corner, from one arm's kerb to the next's) */
  corners: { pts: P[]; d: number[] }[];
  /** an avenue meets another street here (signals) */
  signals: boolean;
}
export interface Link {
  street: number;
  /** its stretch of the street (m along it) */
  a: number; b: number;
  /** what each end meets: a junction (its index), the road (-2: a crossing, -3: none) or nothing (-1) */
  ja: number; jb: number;
  /** its lamps: the first's place along it (m from a), their spacing, and how they stand: alternate sides starting
   *  right (1) or left (-1), in pairs (2), none (0) */
  lampU: number; lampEvery: number; lampMode: number; lampN: number;
  /** the lamps left out (another street in their way): a bit each, k for the k-th, or in pairs 2k right, 2k + 1 left */
  lampSkip: number;
  /** a hash of where it is, for its markings' variety */
  style: number;
}
export interface Lamp { x: number; z: number; ox: number; oz: number; street: number; link: number }
export interface Signal { x: number; z: number; rot: number; go: boolean; junction: number }
export interface StreetDraw {
  streets: DStreet[]; junctions: Junction[]; links: Link[]; lamps: Lamp[]; signals: Signal[];
  ms: number;
}

export const hash = (x: number) => { const v = Math.sin(x * 12.9898 + 78.233) * 43758.5453; return v - Math.floor(v); };
export const norm = (x: number, z: number): P => { const l = Math.hypot(x, z) || 1; return [x / l, z / l]; };
/** 90 degrees from d, the way the angle atan2(z, x) grows: a street's right, looking along it (as the road's frame's,
 *  route.ts: heading 0 runs to -z, its right +x). */
export const rot = (d: P): P => [-d[1], d[0]];

/** A point `u` m along a street, and the way it runs there. */
export function along(st: DStreet, u: number): { p: P; t: P } {
  const { pts, cum } = st;
  const n = pts.length;
  if (u <= 0) return { p: [pts[0][0] + (pts[1][0] - pts[0][0]) * (u / Math.max(1e-6, cum[1])), pts[0][1] + (pts[1][1] - pts[0][1]) * (u / Math.max(1e-6, cum[1]))], t: norm(pts[1][0] - pts[0][0], pts[1][1] - pts[0][1]) };
  let lo = 0, hi = n - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (cum[m] <= u) lo = m; else hi = m; }
  const k = Math.min(lo, n - 2), seg = cum[k + 1] - cum[k], f = seg > 1e-9 ? (u - cum[k]) / seg : 0;
  return { p: [pts[k][0] + (pts[k + 1][0] - pts[k][0]) * f, pts[k][1] + (pts[k + 1][1] - pts[k][1]) * f], t: norm(pts[k + 1][0] - pts[k][0], pts[k + 1][1] - pts[k][1]) };
}

function streetOf(id: number, kind: DStreet["kind"], half: number, walk: number, pts: P[], road: DStreet["road"], s: number): DStreet | null {
  // (points closer than 5 cm dropped: a zero-length piece has no way)
  const q: P[] = [];
  for (const p of pts) if (!q.length || Math.hypot(p[0] - q[q.length - 1][0], p[1] - q[q.length - 1][1]) > 0.05) q.push(p);
  if (q.length < 2) return null;
  const cum = [0];
  for (let k = 1; k < q.length; k++) cum.push(cum[k - 1] + Math.hypot(q[k][0] - q[k - 1][0], q[k][1] - q[k - 1][1]));
  return { id, kind, half, walk, pts: q, cum, road, s };
}

/** The drawn streets: the plan's (not the road itself, which the road's surfaces draw), a cross street that meets the
 *  road starting at the road's pavement, and each joined exit's street from where it is full width to its cross
 *  street. */
export function drawnStreets(r: Route, plan: GridPlan, world: GridWorld): DStreet[] {
  const out: DStreet[] = [];
  const toWorld = (s: number, lat: number): P => { const f = frameAt(r, s); return [f.x + f.rx * lat, f.z + f.rz * lat]; };
  for (const st of plan.streets) {
    if (st.kind === "road") continue;
    let sl = st.sl, pts = st.pts, road: DStreet["road"] = null;
    // a cross street from the road's middle (under its deck, across it at grade) or from beside it (an embankment): from
    // the road's pavement's edge
    if (st.axis === "across" && Math.abs(sl[0][1]) < ROAD_EDGE - 0.01) {
      const k = sl.findIndex((q) => Math.abs(q[1]) >= ROAD_EDGE);
      if (k < 0) continue;
      const s0 = sl[0][0], sign = Math.sign(sl[k][1]) || st.side || 1;
      sl = [[s0, sign * ROAD_EDGE], ...sl.slice(k)];
      if (Math.abs(sl[1]?.[1] ?? 0) - ROAD_EDGE < 0.05) sl = [sl[0], ...sl.slice(2)];
      pts = sl.map(([s, lat]) => toWorld(s, lat));
      const d = sectionAt(r, Math.max(0, Math.min(r.length, s0))).district, fam = FAMILY_OF[d];
      road = st.meets && st.meets !== "ends" && fam && FAMILY[fam].front === "road" ? "crossing" : "plain";
    }
    const ds = streetOf(st.id, st.kind, st.half, st.walk, pts, road, sl[0][0]);
    if (ds) out.push(ds);
  }
  for (const j of plan.joins) {
    const e = world.exits[j.exit];
    if (!e) continue;
    const k0 = e.street + EXIT_FROM;
    const cs = plan.streets[j.street];
    if (!cs || k0 + 1 >= e.pts.length) continue;
    const tc = norm(cs.pts[cs.pts.length - 1][0] - cs.pts[0][0], cs.pts[cs.pts.length - 1][1] - cs.pts[0][1]);
    const toLine = (q: P) => (q[0] - cs.pts[0][0]) * -tc[1] + (q[1] - cs.pts[0][1]) * tc[0];
    const clear = cs.half + 3;
    // (round its turn while it runs at 45 degrees or more to its cross street and keeps clear of its carriageway; then
    // on to the cross street's line at 60 degrees: it meets the cross street at a junction, not turning onto it
    // alongside)
    const pts: P[] = [[e.pts[k0].x, e.pts[k0].z]];
    if (Math.abs(toLine(pts[0])) < clear) continue;
    let prev: P | null = null;
    for (let k = k0 + 1; k < e.pts.length; k++) {
      const a = e.pts[k - 1], b = e.pts[k], t = norm(b.x - a.x, b.z - a.z);
      if (Math.abs(t[0] * tc[0] + t[1] * tc[1]) >= Math.SQRT1_2 || Math.abs(toLine([b.x, b.z])) < clear) break;
      pts.push([b.x, b.z]); prev = t;
    }
    const o = pts[pts.length - 1], side = toLine(o);
    const ww = prev ?? norm(e.pts[k0 + 1].x - e.pts[k0].x, e.pts[k0 + 1].z - e.pts[k0].z);
    const along1 = Math.sign(ww[0] * tc[0] + ww[1] * tc[1]) || 1;
    const toward: P = [tc[1] * Math.sign(side), -tc[0] * Math.sign(side)];
    const w = norm(toward[0] * Math.sin(Math.PI / 3) + tc[0] * along1 * 0.5, toward[1] * Math.sin(Math.PI / 3) + tc[1] * along1 * 0.5);
    const d = Math.abs(side) / Math.sin(Math.PI / 3);
    pts.push([o[0] + w[0] * d, o[1] + w[1] * d]);
    const ds = streetOf(-1 - j.exit, "exit", EXIT_STREET_HALF, 3.5, pts, null, e.pts[k0].s);
    if (ds) out.push(ds);
  }
  return out;
}

interface Raw { x: number; z: number; hits: [number, number][] }

/** Where the drawn streets cross and meet, the links between, the corners, the lamps and the signals. */
export function planStreetDraw(r: Route, plan: GridPlan, world: GridWorld): StreetDraw {
  const t0 = performance.now();
  const streets = drawnStreets(r, plan, world);
  const CELL = 32;
  const key = (i: number, j: number) => i * 100003 + j;
  // ---- the streets' pieces in cells
  const index = () => {
  const cells = new Map<number, [number, number][]>();
  streets.forEach((st, i) => {
    for (let k = 0; k + 1 < st.pts.length; k++) {
      const [ax, az] = st.pts[k], [bx, bz] = st.pts[k + 1];
      const x0 = Math.floor((Math.min(ax, bx) - 4) / CELL), x1 = Math.floor((Math.max(ax, bx) + 4) / CELL);
      const z0 = Math.floor((Math.min(az, bz) - 4) / CELL), z1 = Math.floor((Math.max(az, bz) + 4) / CELL);
      // (a long piece: only the cells along it, not its whole box)
      for (let cx = x0; cx <= x1; cx++) for (let cz = z0; cz <= z1; cz++) {
        if (x1 - x0 > 1 && z1 - z0 > 1) {
          const mx = (cx + 0.5) * CELL, mz = (cz + 0.5) * CELL;
          const ex = bx - ax, ez = bz - az, l2 = ex * ex + ez * ez, u = Math.max(0, Math.min(1, ((mx - ax) * ex + (mz - az) * ez) / l2));
          if (Math.hypot(ax + ex * u - mx, az + ez * u - mz) > CELL * 0.75 + 4) continue;
        }
        const kk = key(cx, cz);
        let c = cells.get(kk);
        if (!c) cells.set(kk, (c = []));
        c.push([i, k]);
      }
    }
  });
  return cells;
  };
  /** The nearest point on street j's middle line to (x, z) among the pieces in its cells: the point and its distance. */
  const nearestOn = (cells: Map<number, [number, number][]>, j: number, x: number, z: number): { q: P; d: number; u: number } | null => {
    let best: { q: P; d: number; u: number } | null = null;
    const gx = Math.floor(x / CELL), gz = Math.floor(z / CELL);
    for (let a = gx - 1; a <= gx + 1; a++) for (let b = gz - 1; b <= gz + 1; b++) for (const [i, m] of cells.get(key(a, b)) ?? []) {
      if (i !== j) continue;
      const B = streets[j], [cx, cz] = B.pts[m], [dx, dz] = B.pts[m + 1], fx = dx - cx, fz = dz - cz, l2 = fx * fx + fz * fz;
      const s = l2 > 1e-9 ? Math.max(0, Math.min(1, ((x - cx) * fx + (z - cz) * fz) / l2)) : 0;
      const q: P = [cx + fx * s, cz + fz * s], d = Math.hypot(q[0] - x, q[1] - z);
      if (!best || d < best.d) best = { q, d, u: B.cum[m] + Math.sqrt(l2) * s };
    }
    return best;
  };
  // ---- a street's end a little short of another (at its pavement, where a planner's street stops at a bank street or
  // a block's edge): on to that street's middle line, so that it meets it at a junction, not at its kerb (an alley's
  // ends stay at the blocks' edges: it crosses the pavement as a driveway)
  {
    const cells = index();
    streets.forEach((A, i) => {
      // (an exit's street begins where freeway.ts's leaves off and ends on its cross street already)
      if (A.kind === "alley" || A.kind === "exit") return;
      for (const end of [0, 1]) {
        if (!end && A.road) continue;
        const n = A.pts.length, E = end ? A.pts[n - 1] : A.pts[0], F = end ? A.pts[n - 2] : A.pts[1];
        const out = norm(E[0] - F[0], E[1] - F[1]);
        const cand = new Set<number>();
        const gx = Math.floor(E[0] / CELL), gz = Math.floor(E[1] / CELL);
        for (let a = gx - 1; a <= gx + 1; a++) for (let b = gz - 1; b <= gz + 1; b++) for (const [j] of cells.get(key(a, b)) ?? []) if (j !== i && streets[j].kind !== "alley") cand.add(j);
        let best: { q: P; d: number } | null = null;
        for (const j of cand) {
          const hit = nearestOn(cells, j, E[0], E[1]);
          if (!hit || hit.d <= END_TOL || hit.d > streets[j].half + streets[j].walk + 1.5) continue;
          const to = norm(hit.q[0] - E[0], hit.q[1] - E[1]);
          if (to[0] * out[0] + to[1] * out[1] < 0.5) continue;
          if (!best || hit.d < best.d) best = hit;
        }
        if (!best) continue;
        const pts = end ? [...A.pts, best.q] : [best.q, ...A.pts];
        A.pts = pts;
        A.cum = [0];
        for (let k = 1; k < pts.length; k++) A.cum.push(A.cum[k - 1] + Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]));
      }
    });
  }
  const cells = index();
  // ---- the raw crossings: two streets' pieces crossing, a street's end on another's middle line
  const raws: Raw[] = [];
  const seen = new Set<string>();
  const addRaw = (x: number, z: number, i: number, ui: number, j: number, uj: number) => {
    const k = i < j ? `${i}:${j}:${Math.round(x)}:${Math.round(z)}` : `${j}:${i}:${Math.round(x)}:${Math.round(z)}`;
    if (seen.has(k)) return;
    seen.add(k);
    raws.push({ x, z, hits: [[i, ui], [j, uj]] });
  };
  for (const list of cells.values()) {
    for (let p = 0; p < list.length; p++) for (let q = p + 1; q < list.length; q++) {
      const [i, k] = list[p], [j, m] = list[q];
      if (i === j) continue;
      const A = streets[i], B = streets[j];
      const [ax, az] = A.pts[k], [bx, bz] = A.pts[k + 1], [cx, cz] = B.pts[m], [dx, dz] = B.pts[m + 1];
      const ex = bx - ax, ez = bz - az, fx = dx - cx, fz = dz - cz;
      const den = ex * fz - ez * fx;
      if (Math.abs(den) < 1e-9) continue;
      const t = ((cx - ax) * fz - (cz - az) * fx) / den, s = ((cx - ax) * ez - (cz - az) * ex) / den;
      const la = Math.hypot(ex, ez), lb = Math.hypot(fx, fz);
      if (t < -0.01 / la || t > 1 + 0.01 / la || s < -0.01 / lb || s > 1 + 0.01 / lb) continue;
      addRaw(ax + ex * t, az + ez * t, i, A.cum[k] + la * t, j, B.cum[m] + lb * s);
    }
  }
  // (an end near another street's middle line, short of it or past it)
  streets.forEach((A, i) => {
    for (const end of [0, 1]) {
      const E = end ? A.pts[A.pts.length - 1] : A.pts[0], uE = end ? A.cum[A.cum.length - 1] : 0;
      const kk = key(Math.floor(E[0] / CELL), Math.floor(E[1] / CELL));
      for (const [j, m] of cells.get(kk) ?? []) {
        if (j === i) continue;
        const B = streets[j], [cx, cz] = B.pts[m], [dx, dz] = B.pts[m + 1], fx = dx - cx, fz = dz - cz, l2 = fx * fx + fz * fz;
        const s = l2 > 1e-9 ? Math.max(0, Math.min(1, ((E[0] - cx) * fx + (E[1] - cz) * fz) / l2)) : 0;
        const qx = cx + fx * s, qz = cz + fz * s;
        if (Math.hypot(qx - E[0], qz - E[1]) > END_TOL) continue;
        addRaw(qx, qz, i, uE, j, B.cum[m] + Math.sqrt(l2) * s);
      }
    }
  });
  // ---- the junctions: the raw crossings clustered, then merged where their cuts along a street would overlap
  const parent = raws.map((_, k) => k);
  const findP = (k: number): number => { while (parent[k] !== k) { parent[k] = parent[parent[k]]; k = parent[k]; } return k; };
  const union = (a: number, b: number) => { const x = findP(a), y = findP(b); if (x !== y) parent[y] = x; };
  {
    const grid = new Map<number, number[]>();
    raws.forEach((rw, k) => {
      const gx = Math.floor(rw.x / CLUSTER), gz = Math.floor(rw.z / CLUSTER);
      for (let a = gx - 1; a <= gx + 1; a++) for (let b = gz - 1; b <= gz + 1; b++) for (const o of grid.get(key(a, b)) ?? []) if (Math.hypot(raws[o].x - rw.x, raws[o].z - rw.z) < CLUSTER) union(o, k);
      const kk = key(gx, gz);
      let c = grid.get(kk);
      if (!c) grid.set(kk, (c = []));
      c.push(k);
    });
  }
  type Cl = { raws: number[]; x: number; z: number; on: Map<number, [number, number]>; cut: Map<number, number> };
  const build = (): Cl[] => {
    const groups = new Map<number, number[]>();
    raws.forEach((_, k) => { const p = findP(k); let g = groups.get(p); if (!g) groups.set(p, (g = [])); g.push(k); });
    const out: Cl[] = [];
    for (const g of groups.values()) {
      const on = new Map<number, [number, number]>();
      let x = 0, z = 0;
      for (const k of g) {
        x += raws[k].x; z += raws[k].z;
        for (const [i, u] of raws[k].hits) { const o = on.get(i); on.set(i, o ? [Math.min(o[0], u), Math.max(o[1], u)] : [u, u]); }
      }
      out.push({ raws: g, x: x / g.length, z: z / g.length, on, cut: new Map() });
    }
    // each street's cut: as far along it as the others' carriageways reach, at their angle to it
    for (const c of out) {
      for (const [i, [u0, u1]] of c.on) {
        const ti = along(streets[i], (u0 + u1) / 2).t;
        let cut = 0;
        for (const [j, [v0, v1]] of c.on) {
          if (j === i) continue;
          const tj = along(streets[j], (v0 + v1) / 2).t;
          const sin = Math.max(0.25, Math.abs(ti[0] * tj[1] - ti[1] * tj[0])), cos = Math.abs(ti[0] * tj[0] + ti[1] * tj[1]);
          cut = Math.max(cut, streets[j].half / sin + (streets[i].half * cos) / sin + 0.3);
        }
        c.cut.set(i, cut);
      }
    }
    return out;
  };
  let cls = build();
  for (let pass = 0; pass < 6; pass++) {
    // (two junctions along a street closer than their cuts: one, where they are close; where they are not (a slight
    // angle's long cut), each cut back to the middle between them, so that one does not swallow the next and the next)
    const byStreet = new Map<number, number[]>();
    cls.forEach((c, k) => { for (const i of c.on.keys()) { let l = byStreet.get(i); if (!l) byStreet.set(i, (l = [])); l.push(k); } });
    let merged = false;
    for (const [i, ks] of byStreet) {
      ks.sort((a, b) => cls[a].on.get(i)![0] - cls[b].on.get(i)![0]);
      for (let k = 0; k + 1 < ks.length; k++) {
        const A = cls[ks[k]], B = cls[ks[k + 1]];
        const a1 = A.on.get(i)![1], b0 = B.on.get(i)![0];
        if (a1 + A.cut.get(i)! + 1 <= b0 - B.cut.get(i)!) continue;
        if (b0 - a1 < MERGE_GAP) { union(A.raws[0], B.raws[0]); merged = true; continue; }
        const mid = (b0 - a1) / 2 - 0.5;
        A.cut.set(i, Math.min(A.cut.get(i)!, mid)); B.cut.set(i, Math.min(B.cut.get(i)!, mid));
      }
    }
    if (!merged) break;
    cls = build();
  }
  // ---- the junctions (two streets or more), each street's cut at each
  const jOf = new Map<Cl, number>();
  const cuts: { j: number; u0: number; u1: number }[][] = streets.map(() => []);
  for (const c of cls) {
    if (c.on.size < 2) continue;
    const ji = jOf.size;
    jOf.set(c, ji);
    for (const [i, [u0, u1]] of c.on) { const cut = c.cut.get(i)!; cuts[i].push({ j: ji, u0: u0 - cut, u1: u1 + cut }); }
  }
  const junctions: Junction[] = [...jOf.keys()].map((c) => ({ x: c.x, z: c.z, streets: [...c.on.keys()], arms: [], box: [], corners: [], signals: false }));
  // ---- the links: each street between its junctions' cuts; each link's end at a junction that junction's arm
  const links: Link[] = [];
  streets.forEach((st, i) => {
    const L = st.cum[st.cum.length - 1];
    const cs = cuts[i].sort((a, b) => a.u0 - b.u0);
    let a = 0, ja = st.road === "crossing" ? -2 : st.road === "plain" ? -3 : -1;
    const ends: { a: number; b: number; ja: number; jb: number }[] = [];
    for (const c of cs) {
      if (c.u0 > a + 1) ends.push({ a, b: Math.min(c.u0, L), ja, jb: c.j });
      a = Math.max(a, c.u1); ja = c.j;
    }
    if (L > a + 1) ends.push({ a, b: L, ja, jb: -1 });
    for (const e of ends) {
      const mid = along(st, (e.a + e.b) / 2).p;
      links.push({ street: i, a: e.a, b: e.b, ja: e.ja, jb: e.jb, lampU: 0, lampEvery: 0, lampMode: 0, lampN: 0, lampSkip: 0, style: hash(mid[0] * 0.0137 + mid[1] * 0.0291 + r.seed % 997) });
      if (e.ja >= 0) { const { p, t } = along(st, e.a); junctions[e.ja].arms.push({ street: i, dir: t, cut: p, u: e.a, half: st.half, walk: st.walk }); }
      if (e.jb >= 0) { const { p, t } = along(st, e.b); junctions[e.jb].arms.push({ street: i, dir: [-t[0], -t[1]], cut: p, u: e.b, half: st.half, walk: st.walk }); }
    }
  });
  // ---- each junction's patch of carriageway and its corners
  for (const J of junctions) {
    const arms = J.arms;
    arms.sort((a, b) => Math.atan2(a.dir[1], a.dir[0]) - Math.atan2(b.dir[1], b.dir[0]));
    // the patch: the hull of every arm's cut across its carriageway (and the crossing's middle, for an arm alone)
    J.box = hull([[J.x, J.z], ...arms.flatMap((a) => { const n = rot(a.dir); return [[a.cut[0] + n[0] * a.half, a.cut[1] + n[1] * a.half], [a.cut[0] - n[0] * a.half, a.cut[1] - n[1] * a.half]] as P[]; })]);
    for (let k = 0; k < arms.length && arms.length > 1; k++) {
      const A = arms[k], B = arms[(k + 1) % arms.length];
      let gap = Math.atan2(B.dir[1], B.dir[0]) - Math.atan2(A.dir[1], A.dir[0]);
      if (gap <= 0) gap += Math.PI * 2;
      if (gap > (200 / 180) * Math.PI) continue;
      const na = rot(A.dir), nb = rot(B.dir);
      const Ka: P = [A.cut[0] + na[0] * A.half, A.cut[1] + na[1] * A.half], Oa: P = [Ka[0] + na[0] * A.walk, Ka[1] + na[1] * A.walk];
      const Kb: P = [B.cut[0] - nb[0] * B.half, B.cut[1] - nb[1] * B.half], Ob: P = [Kb[0] - nb[0] * B.walk, Kb[1] - nb[1] * B.walk];
      if (A.walk < 0.5 && B.walk < 0.5) continue;
      const pts: P[] = [Ka, Oa];
      // (the outer corner where the two pavements' outer edges meet, if they do ahead of both cuts)
      const den = A.dir[0] * B.dir[1] - A.dir[1] * B.dir[0];
      if (Math.abs(den) > 0.05) {
        const t = ((Ob[0] - Oa[0]) * B.dir[1] - (Ob[1] - Oa[1]) * B.dir[0]) / den, s2 = ((Ob[0] - Oa[0]) * A.dir[1] - (Ob[1] - Oa[1]) * A.dir[0]) / den;
        if (t > 0 && s2 > 0 && t < 40 && s2 < 40) pts.push([Oa[0] + A.dir[0] * t, Oa[1] + A.dir[1] * t]);
      }
      pts.push(Ob, Kb);
      // (each point's distance in from the kerb's chord, Ka to Kb)
      const cx = Kb[0] - Ka[0], cz = Kb[1] - Ka[1], cl = Math.hypot(cx, cz);
      if (cl < 0.05) continue;
      const nx = cz / cl, nz = -cx / cl;
      const d = pts.map((q) => (q[0] - Ka[0]) * nx + (q[1] - Ka[1]) * nz);
      const sign = d.reduce((x, y) => x + y, 0) >= 0 ? 1 : -1;
      J.corners.push({ pts, d: d.map((x) => Math.max(0, x * sign)) });
    }
    J.signals = J.streets.some((i) => streets[i].kind === "avenue") && J.streets.filter((i) => streets[i].kind !== "alley").length >= 2 && arms.length >= 3;
  }
  // ---- the lamps: along each link with pavements, clear of its ends and of every other street (an alley's mouth too)
  const clearOfOthers = (x: number, z: number, own: number, pad: number) => {
    const gx = Math.floor(x / CELL), gz = Math.floor(z / CELL);
    for (let a = gx - 1; a <= gx + 1; a++) for (let b = gz - 1; b <= gz + 1; b++) for (const [j, m] of cells.get(key(a, b)) ?? []) {
      if (j === own) continue;
      const B = streets[j], [cx, cz] = B.pts[m], [dx, dz] = B.pts[m + 1], fx = dx - cx, fz = dz - cz, l2 = fx * fx + fz * fz;
      const s2 = l2 > 1e-9 ? Math.max(0, Math.min(1, ((x - cx) * fx + (z - cz) * fz) / l2)) : 0;
      if (Math.hypot(cx + fx * s2 - x, cz + fz * s2 - z) < B.half + pad) return false;
    }
    return true;
  };
  // (and of the road and its pavements: its middle line's points in 40 m cells)
  const roadCells = new Map<number, number[]>();
  for (let k = 0; k + 1 < r.x.length; k++) { const kk = key(Math.floor(r.x[k] / 40), Math.floor(r.z[k] / 40)); let c = roadCells.get(kk); if (!c) roadCells.set(kk, (c = [])); c.push(k); }
  const offRoad = (x: number, z: number, d: number) => {
    const gx = Math.floor(x / 40), gz = Math.floor(z / 40);
    for (let a = gx - 1; a <= gx + 1; a++) for (let b = gz - 1; b <= gz + 1; b++) for (const k of roadCells.get(key(a, b)) ?? []) {
      const ax = r.x[k], az = r.z[k], ex = r.x[k + 1] - ax, ez = r.z[k + 1] - az, l2 = ex * ex + ez * ez;
      const u = l2 > 1e-12 ? Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / l2)) : 0;
      if (Math.hypot(ax + ex * u - x, az + ez * u - z) < d) return false;
    }
    return true;
  };
  const lamps: Lamp[] = [];
  links.forEach((ln, li) => {
    const st = streets[ln.street], len = ln.b - ln.a;
    const every = LAMP_EVERY[st.kind] ?? 0;
    if (!every || st.walk < 2 || len <= 2 * LAMP_END) return;
    ln.lampN = Math.floor((len - 2 * LAMP_END) / every) + 1;
    ln.lampU = (len - (ln.lampN - 1) * every) / 2;
    ln.lampEvery = every;
    ln.lampMode = st.kind === "avenue" ? 2 : hash(ln.street * 7.31 + ln.a * 0.013) < 0.5 ? 1 : -1;
    for (let k = 0; k < ln.lampN; k++) {
      const { p, t } = along(st, ln.a + ln.lampU + k * every);
      const n = rot(t);
      const sides = ln.lampMode === 2 ? [1, -1] : [ln.lampMode * (k % 2 ? -1 : 1)];
      for (const sd of sides) {
        const o = st.half + LAMP_OUT, x = p[0] + n[0] * sd * o, z = p[1] + n[1] * sd * o;
        // (one where another street runs, an alley's mouth too: left out, and its pool with it (the link's `lampSkip`,
        // a bit a lamp, as streets.ts's shader reads them: in pairs, the right's then the left's))
        if (!clearOfOthers(x, z, ln.street, 1.0) || !offRoad(x, z, ROAD_EDGE + 0.5)) {
          const bit = ln.lampMode === 2 ? 2 * k + (sd > 0 ? 0 : 1) : k;
          if (bit < 24) ln.lampSkip += 2 ** bit;
          continue;
        }
        lamps.push({ x, z, ox: n[0] * sd, oz: n[1] * sd, street: ln.street, link: li });
      }
    }
  });
  // ---- the signals: at an avenue's junction, a post on each arm's corner, its arm over the street coming in, the
  // streets one way green, the other red
  const signals: Signal[] = [];
  junctions.forEach((J, ji) => {
    if (!J.signals) return;
    const axis = J.arms[0].dir;
    for (const A of J.arms) {
      if (streets[A.street].kind === "alley" || A.walk < 2) continue;
      const n = rot(A.dir), o = A.half + 0.9;
      const x = A.cut[0] + n[0] * o + A.dir[0] * 1.2, z = A.cut[1] + n[1] * o + A.dir[1] * 1.2;
      if (!clearOfOthers(x, z, A.street, 0.5) || !offRoad(x, z, ROAD_EDGE + 0.5)) continue;
      // (the piece's +x out over the pavement, its arm (-x) over the street, its lamps (-z) toward the traffic coming in)
      signals.push({ x, z, rot: Math.atan2(-A.dir[0], -A.dir[1]), go: Math.abs(A.dir[0] * axis[0] + A.dir[1] * axis[1]) > 0.7, junction: ji });
    }
  });
  return { streets, junctions, links, lamps, signals, ms: performance.now() - t0 };
}

/** The convex hull of points (counter-clockwise in x, z as atan2(z, x) grows). */
export function hull(pts: P[]): P[] {
  const p = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (p.length < 3) return p;
  const cr = (o: P, a: P, b: P) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo: P[] = [], up: P[] = [];
  for (const q of p) { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], q) <= 1e-9) lo.pop(); lo.push(q); }
  for (let k = p.length - 1; k >= 0; k--) { const q = p[k]; while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], q) <= 1e-9) up.pop(); up.push(q); }
  return [...lo.slice(0, -1), ...up.slice(0, -1)];
}

// ---------------------------------------------------------------------------------------------------------------------
// the road's own posts, out of the side streets (the owner, 2026-12-19: "when there are cross streets, we should make
// sure that they don't have street lights in the middle of them"). The road's lamps stand on its beats, its gates and
// signals on its downbeats, and its cross streets leave it at those same downbeats: so every street at the road's own
// level had a pair of lamps, and most a gate's legs, in the middle of its mouth.

/** How far a post keeps from a side street's kerb (m), and how near two pairs of the road's lamps may stand. */
export const POST_PAD = 0.8, LAMP_LEAST = 8;
/** How far from the road's middle its lamps' posts stand on the street, its gates' legs and its signals. */
export const LAMP_LAT = ROAD_HALF + 1.6, GATE_LAT = ROAD_HALF + 2.4, SIGNAL_LAT = 10.6;
/** Where the road is at the street's own level: its posts stand on the pavement (on a deck, on its barriers, the
 *  streets passing under). */
export const atGrade = (r: Route, s: number): boolean => frameAt(r, s).y <= 1.2 && sectionAt(r, s).district !== "tunnel";

/** Whether something standing beside the road, `lat` from its middle at s, is in the carriageway of a street that meets
 *  it there (a street's drawing starts at the pavement's outer edge: its mouth runs on from there to the road). */
export type InMouth = (s: number, lat: number, pad?: number) => boolean;
export function roadMouths(r: Route, streets: DStreet[]): InMouth {
  const CELL = 40, cells = new Map<string, { x: number; z: number; d: P; half: number }[]>();
  for (const st of streets) {
    if (!st.road) continue;
    const [x, z] = st.pts[0], d = norm(st.pts[1][0] - x, st.pts[1][1] - z);
    const key = `${Math.floor(x / CELL)},${Math.floor(z / CELL)}`;
    let c = cells.get(key);
    if (!c) cells.set(key, (c = []));
    c.push({ x, z, d, half: st.half });
  }
  return (s, lat, pad = POST_PAD) => {
    const f = frameAt(r, s), x = f.x + f.rx * lat, z = f.z + f.rz * lat, gx = Math.floor(x / CELL), gz = Math.floor(z / CELL);
    for (let a = gx - 1; a <= gx + 1; a++) for (let b = gz - 1; b <= gz + 1; b++) for (const m of cells.get(`${a},${b}`) ?? []) {
      const px = x - m.x, pz = z - m.z, out = px * m.d[0] + pz * m.d[1];
      if (out > -ROAD_EDGE && out < 6 && Math.abs(px * m.d[1] - pz * m.d[0]) < m.half + pad) return true;
    }
    return false;
  };
}

/** The places near s along the road where posts at all of `lats` are clear of the side streets: s itself, or the corner
 *  on each side of the street, the nearer first (`way`: only before it, -1, or after it, 1). */
export function clearPlaces(inMouth: InMouth, s: number, lats: number[], way: -1 | 0 | 1 = 0): number[] {
  const ok = (at: number) => lats.every((l) => !inMouth(at, l));
  if (ok(s)) return [s];
  const out: number[] = [];
  for (const w of way ? [way] : [-1, 1]) for (let d = 0.5; d <= 24; d += 0.5) if (ok(s + w * d)) { out.push(s + w * d); break; }
  return out.sort((a, b) => Math.abs(a - s) - Math.abs(b - s));
}

/** Where each of the road's lamps (in pairs, one a side) stands along it: on its beat; where that is a side street's
 *  mouth, on the street's nearer corner; NaN where neither corner is LAMP_LEAST from the lamps before and after. */
export function standLamps(r: Route, inMouth: InMouth): number[] {
  const at: number[] = [];
  let last = -Infinity;
  r.lamps.forEach((l, i) => {
    const places = atGrade(r, l.s) ? clearPlaces(inMouth, l.s, [-LAMP_LAT, LAMP_LAT]) : [l.s];
    const next = r.lamps[i + 1]?.s ?? Infinity;
    const s = places.length && places[0] === l.s ? l.s : places.find((p) => p - last >= LAMP_LEAST && next - p >= LAMP_LEAST) ?? NaN;
    at.push(s);
    if (Number.isFinite(s)) last = s;
  });
  return at;
}
