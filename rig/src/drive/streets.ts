// The night drive's city grid, drawn: its streets (docs/DRIVE-GRID-PLAN.md section 5, the grid plan's phase G2). The
// grid's plan (grid-plan.ts) gives each street as a middle line and each block as an outline; here they become ground:
//   - each street cut at its junctions into links, each link a carriageway with its kerbs lit and a pavement either
//     side, an avenue a raised median down its middle;
//   - at each junction a patch of plain carriageway where the streets cross, and a pavement corner between each two
//     streets leaving it, its kerb cut across the corner;
//   - the markings in a shader, from each link's own coordinates: the middle dashed, doubled or none, an avenue's lanes,
//     at a junction a crossing (none, a zebra, a ladder, two lines or a painted band, as phase 5's crossroads) and a
//     stop line; the lamps' pools of light on the ground worked out there too, from where the link's lamps stand;
//   - each block's ground: paving, a park's, a plaza's, the port's;
//   - the lamps along the links (their poles and heads city.ts's, as the road's), and signals at an avenue's junctions.
//
// The road itself, its pavements and the street under a high deck stay city.ts's and ground.ts's: a cross street that
// meets the road starts at the road's pavement (12 m out), with a crossing there on the street districts, as phase 5's.
// A joined exit's street (freeway-plan.ts) is drawn here from where it is full width to where it meets its cross street.
import { BufferGeometry, Float32BufferAttribute, Group, Mesh, ShapeUtils, Vector2, DoubleSide } from "three";
import { MeshBasicNodeMaterial } from "three/webgpu";
import { Fn, attribute, vec3, float, fract, floor, step, smoothstep, abs, max, min, mix, clamp, positionWorld, cameraPosition, length, fwidth, mx_noise_float, mod, exp2 } from "three/tsl";
import { roadDistance, type Route } from "./route.ts";
import type { GridPlan, P, StreetKind, BlockKind } from "./grid-plan.ts";
import { along, hash, norm, rot, LAMP_ARM, LAMP_OUT, POOL_R, type DStreet, type StreetDraw, type Signal } from "./streets-plan.ts";
export { planStreetDraw, type StreetDraw } from "./streets-plan.ts";
import { bassWave, blastGround, hitOf, type CityUniforms } from "./city.ts";
import { NOT_IN_WATER } from "./ground.ts";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

/** Heights (m): the carriageway on the ground (over the ground's plane with a depth bias, as ground.ts's floor), the
 *  pavements, corners and blocks at the kerb's height, a canal's water below the ground. */
const ROAD_Y = 0.02, WALK_Y = 0.15, CANAL_Y = -0.45;

/** Each drawn street's kind as the shader reads it. */
const KIND_CODE: Record<StreetKind | "exit", number> = { local: 0, avenue: 1, alley: 2, frontage: 3, bank: 4, exit: 5, road: 6, park: 7, rail: 8, canal: 9 };
const BLOCK_CODE: Record<BlockKind, number> = { built: 0, super: 1, plaza: 2, wedge: 3, tunnel: 4, landmark: 5, park: 6, port: 7, infield: 8 };
const USE_CODE: Record<string, number> = { park: 1, plaza: 2, railyard: 3, campus: 4, market: 5, yard: 6, depot: 7, tower: 2, stadium: 2 };

// ---------------------------------------------------------------------------------------------------------------------
// the ground: one material for the carriageways, the pavements, the junctions, the corners and the blocks

/** What a vertex is, as the shader reads it (gA.w). */
const PART = { road: 0, walk: 1, median: 2, box: 3, corner: 4, block: 5, face: 6, park: 7, rail: 8, canal: 9 } as const;

class GroundSoup {
  pos: number[] = []; a: number[] = []; b: number[] = []; c: number[] = []; l: number[] = []; idx: number[] = [];
  /** a vertex: its place, (u, length, v, part), (half, walk, ends, style), (lamp's first, spacing, mode, kind), lamp's
   *  colour */
  v(x: number, y: number, z: number, A: number[], B: number[], C: number[], Lc: number[]): number {
    this.pos.push(x, y, z); this.a.push(...A); this.b.push(...B); this.c.push(...C); this.l.push(...Lc);
    return this.pos.length / 3 - 1;
  }
  tri(i: number, j: number, k: number) { this.idx.push(i, j, k); }
  quad(i: number, j: number, k: number, m: number) { this.idx.push(i, j, k, i, k, m); }
  get empty() { return this.idx.length === 0; }
  geometry(far: (x: number, z: number) => number): BufferGeometry {
    const g = new BufferGeometry();
    g.setAttribute("position", new Float32BufferAttribute(this.pos, 3));
    g.setAttribute("gA", new Float32BufferAttribute(this.a, 4));
    g.setAttribute("gB", new Float32BufferAttribute(this.b, 4));
    g.setAttribute("gC", new Float32BufferAttribute(this.c, 4));
    g.setAttribute("gL", new Float32BufferAttribute(this.l, 3));
    // (how far from the road: the bass's wave)
    const away = new Float32Array(this.pos.length / 3);
    for (let i = 0; i < away.length; i++) away[i] = far(this.pos[i * 3], this.pos[i * 3 + 2]);
    g.setAttribute("gFar", new Float32BufferAttribute(away, 1));
    g.setIndex(this.idx);
    g.computeBoundingSphere();
    return g;
  }
}

/** The ground's cells (m): one mesh a cell, culled by its bounding sphere. (800, not 400: a draw a cell in each pass is
 *  what the grid cost, not its triangles; 2026-12-18) */
export const GROUND_CELL = 800;
const cellOf = (x: number, z: number) => `${Math.floor(x / GROUND_CELL)},${Math.floor(z / GROUND_CELL)}`;

export interface StreetsBuilt {
  group: Group;
  /** the lamps (city.ts draws them, as the road's), each with its colour */
  lamps: { x: number; z: number; ox: number; oz: number; col: string; far: number }[];
  signals: Signal[];
  stats: { streets: number; junctions: number; links: number; lamps: number; signals: number; meshes: number; triangles: number; ms: number; planMs: number };
}

/** The streets' and blocks' ground, from the plan and its drawing; `colourOf(s)` the section's colours by the road's place.
 *  In steps (pace.ts: inBreaths). */
export function* buildStreets(r: Route, plan: GridPlan, draw: StreetDraw, U: CityUniforms, look: { neon: boolean }, colourOf: (s: number) => { primary: string; secondary: string; accent: string }): Generator<void, StreetsBuilt, void> {
  const t0 = performance.now();
  const soups = new Map<string, GroundSoup>();
  const soupAt = (x: number, z: number) => { const k = cellOf(x, z); let s = soups.get(k); if (!s) soups.set(k, (s = new GroundSoup())); return s; };
  const lampCol = new Map<number, number[]>();
  const lampHex = new Map<number, string>();
  const warm = "#ffb062", cool = "#d6ecff";
  const hexOf = (st: DStreet): string => {
    const c = colourOf(Math.max(0, Math.min(r.length, st.s)));
    // (an avenue's in the section's own colour, as the road's in the synth; the side streets sodium or white)
    return st.kind === "avenue" ? c.secondary : st.kind === "frontage" ? cool : st.kind === "exit" ? warm : hash(st.id * 3.7 + 1) < 0.6 ? warm : cool;
  };
  const rgb = (hex: string): number[] => { const v = parseInt(hex.slice(1), 16); return [((v >> 16) & 255) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255].map((c) => c * c); };
  draw.streets.forEach((st, i) => { const h = hexOf(st); lampHex.set(i, h); lampCol.set(i, rgb(h)); });

  // ---- the links
  let tris = 0;
  for (const ln of draw.links) {
    yield;
    const st = draw.streets[ln.street];
    const L = ln.b - ln.a;
    const mid = along(st, (ln.a + ln.b) / 2).p;
    const S = soupAt(mid[0], mid[1]);
    const kind = KIND_CODE[st.kind];
    const endA = ln.ja >= 0 ? (draw.junctions[ln.ja].signals ? 1 : 2) : ln.ja === -2 ? 1 : 0;
    const endB = ln.jb >= 0 ? (draw.junctions[ln.jb].signals ? 1 : 2) : 0;
    // (an alley: no crossings; a junction with an alley only: none either)
    const plainA = st.kind === "alley" || (ln.ja >= 0 && draw.junctions[ln.ja].streets.every((j) => j === ln.street || draw.streets[j].kind === "alley"));
    const plainB = st.kind === "alley" || (ln.jb >= 0 && draw.junctions[ln.jb].streets.every((j) => j === ln.street || draw.streets[j].kind === "alley"));
    const ends = (plainA ? 0 : endA) + 4 * (plainB ? 0 : endB);
    // (gB: its half, the lamps it leaves out, what its ends meet, its hash)
    const B = [st.half, ln.lampSkip, ends, ln.style];
    const C = [ln.lampU, ln.lampEvery, ln.lampMode, kind];
    const Lc = lampCol.get(ln.street)!;
    // the link's points: its ends and the street's points between
    const us = [ln.a];
    for (let k = 0; k < st.cum.length; k++) if (st.cum[k] > ln.a + 0.05 && st.cum[k] < ln.b - 0.05) us.push(st.cum[k]);
    us.push(ln.b);
    // (each point's right, square to the line through its neighbours, so the joins meet on the street's turn)
    const P_: P[] = us.map((u) => along(st, u).p);
    const R_: P[] = P_.map((_, k) => { const a = P_[Math.max(0, k - 1)], b = P_[Math.min(P_.length - 1, k + 1)]; return rot(norm(b[0] - a[0], b[1] - a[1])); });
    const special = st.kind === "park" || st.kind === "rail" || st.kind === "canal";
    const band = (v0: number, v1: number, y0: number, y1: number, part: number) => {
      let prev: [number, number] | null = null;
      for (let k = 0; k < us.length; k++) {
        const u = us[k] - ln.a, [x, z] = P_[k], [rx, rz] = R_[k];
        const i0 = S.v(x + rx * v0, y0, z + rz * v0, [u, L, v0, part], B, C, Lc), i1 = S.v(x + rx * v1, y1, z + rz * v1, [u, L, v1, part], B, C, Lc);
        if (prev) { S.quad(prev[0], i0, i1, prev[1]); tris += 2; }
        prev = [i0, i1];
      }
    };
    if (special) {
      const part = st.kind === "park" ? PART.park : st.kind === "rail" ? PART.rail : PART.canal;
      const y = st.kind === "canal" ? CANAL_Y : st.kind === "rail" ? 0.35 : WALK_Y;
      band(-st.half, st.half, y, y, part);
      if (st.kind !== "park") for (const sd of [-1, 1]) band(sd * st.half, sd * st.half, sd < 0 ? y : WALK_Y, sd < 0 ? WALK_Y : y, PART.face);
      if (st.walk > 0.5) for (const sd of [-1, 1]) band(sd * st.half, sd * (st.half + st.walk), WALK_Y, WALK_Y, PART.walk);
      continue;
    }
    const med = st.kind === "avenue" ? 1.2 : 0;
    if (med) {
      band(-st.half, -med, ROAD_Y, ROAD_Y, PART.road);
      band(med, st.half, ROAD_Y, ROAD_Y, PART.road);
    } else band(-st.half, st.half, ROAD_Y, ROAD_Y, PART.road);
    for (const sd of [-1, 1]) {
      // the kerb's face, then the pavement (its kerb lit in the shader)
      band(sd * st.half, sd * st.half, sd < 0 ? WALK_Y : ROAD_Y, sd < 0 ? ROAD_Y : WALK_Y, PART.face);
      if (st.walk > 0.05) band(sd * st.half, sd * (st.half + st.walk), WALK_Y, WALK_Y, PART.walk);
    }
    if (med && L > 14) {
      // the median: raised, stopping short of the crossings at its ends
      const m0 = ln.a + (ln.ja === -1 ? 0 : 9), m1 = ln.b - (ln.jb === -1 ? 0 : 9);
      if (m1 > m0 + 2) {
        const keep = us.slice(), keepP = P_.slice(), keepR = R_.slice();
        us.length = 0; P_.length = 0; R_.length = 0;
        const mu = [m0, ...keep.filter((u) => u > m0 + 0.05 && u < m1 - 0.05), m1];
        for (const u of mu) { const { p, t } = along(st, u); us.push(u); P_.push(p); R_.push(rot(t)); }
        band(-med, med, WALK_Y, WALK_Y, PART.median);
        for (const sd of [-1, 1]) band(sd * med, sd * med, sd < 0 ? ROAD_Y : WALK_Y, sd < 0 ? WALK_Y : ROAD_Y, PART.face);
        // (its ends' faces)
        for (const [k, u] of [[0, m0], [mu.length - 1, m1]] as const) {
          const [x, z] = P_[k], [rx, rz] = R_[k], uu = u - ln.a;
          const q = [S.v(x - rx * med, ROAD_Y, z - rz * med, [uu, L, -med, PART.face], B, C, Lc), S.v(x + rx * med, ROAD_Y, z + rz * med, [uu, L, med, PART.face], B, C, Lc), S.v(x + rx * med, WALK_Y, z + rz * med, [uu, L, med, PART.face], B, C, Lc), S.v(x - rx * med, WALK_Y, z - rz * med, [uu, L, -med, PART.face], B, C, Lc)];
          S.quad(q[0], q[1], q[2], q[3]); tris += 2;
        }
        us.length = 0; P_.length = 0; R_.length = 0;
        us.push(...keep); P_.push(...keepP); R_.push(...keepR);
      }
    }
  }

  // ---- the junctions: the patch of carriageway, the corners, the kerb's face along each corner's chord
  const none = [0, 0, 0, 0], noLamp = [0, 0, 0, 0], black = [0, 0, 0];
  for (const J of draw.junctions) {
    yield;
    const S = soupAt(J.x, J.z);
    if (J.box.length >= 3) {
      const first = S.v(J.box[0][0], ROAD_Y, J.box[0][1], [0, 0, 0, PART.box], none, noLamp, black);
      for (let k = 1; k < J.box.length; k++) S.v(J.box[k][0], ROAD_Y, J.box[k][1], [0, 0, 0, PART.box], none, noLamp, black);
      for (let k = 1; k + 1 < J.box.length; k++) { S.tri(first, first + k, first + k + 1); tris++; }
    }
    for (const c of J.corners) {
      const contour = c.pts.map((q) => new Vector2(q[0], q[1]));
      const faces = ShapeUtils.triangulateShape(contour, []);
      const base = c.pts.map((q, k) => S.v(q[0], WALK_Y, q[1], [0, 0, c.d[k], PART.corner], none, noLamp, black));
      for (const [a, b, d] of faces) { S.tri(base[a], base[b], base[d]); tris++; }
      const Ka = c.pts[0], Kb = c.pts[c.pts.length - 1];
      const q = [S.v(Ka[0], ROAD_Y, Ka[1], [0, 0, 0, PART.face], none, noLamp, black), S.v(Kb[0], ROAD_Y, Kb[1], [0, 0, 0, PART.face], none, noLamp, black), S.v(Kb[0], WALK_Y, Kb[1], [0, 0, 0, PART.face], none, noLamp, black), S.v(Ka[0], WALK_Y, Ka[1], [0, 0, 0, PART.face], none, noLamp, black)];
      S.quad(q[0], q[1], q[2], q[3]); tris += 2;
    }
  }

  // ---- the blocks' ground (a tunnel's block is today's tunnel's own; an alley's strip cut out of its block)
  for (const bk of plan.blocks) {
    yield;
    if (bk.kind === "tunnel" || bk.pts.length < 3) continue;
    let polys: P[][] = [bk.pts];
    if (bk.alley !== null) {
      const al = plan.streets[bk.alley];
      if (al && al.pts.length >= 2) {
        const a = al.pts[0], b = al.pts[al.pts.length - 1], t = norm(b[0] - a[0], b[1] - a[1]), n: P = [-t[1], t[0]];
        const h = al.half;
        polys = [clip(bk.pts, n, a, h), clip(bk.pts, [-n[0], -n[1]], a, h)].filter((q) => q.length >= 3);
      }
    }
    const use = USE_CODE[bk.use ?? ""] ?? 0;
    const B = [hash(bk.id * 0.731 + r.seed % 991), use, 0, 0];
    const C = [0, 0, 0, BLOCK_CODE[bk.kind]];
    for (const poly of polys) {
      let cx = 0, cz = 0;
      for (const q of poly) { cx += q[0]; cz += q[1]; }
      const S = soupAt(cx / poly.length, cz / poly.length);
      const contour = poly.map((q) => new Vector2(q[0], q[1]));
      let faces: number[][];
      try { faces = ShapeUtils.triangulateShape(contour, []); } catch { continue; }
      const base = poly.map((q) => S.v(q[0], WALK_Y, q[1], [0, 0, 0, PART.block], B, C, black));
      for (const [a, b, d] of faces) { S.tri(base[a], base[b], base[d]); tris++; }
    }
  }

  // ---- the meshes
  const mat = groundMaterial(U, look);
  const group = new Group();
  group.name = "grid:streets";
  const far = roadDistance(r);
  for (const [k, S] of soups) {
    yield;
    if (S.empty) continue;
    const m = new Mesh(S.geometry(far), mat);
    m.name = `grid:ground:${k}`;
    // (drawn after the buildings, as the floor: what stands on it hides most of it)
    m.renderOrder = 1;
    m.layers.set(NOT_IN_WATER);
    group.add(m);
  }
  const lamps = draw.lamps.map((l) => ({ x: l.x, z: l.z, ox: l.ox, oz: l.oz, col: lampHex.get(l.street)!, far: far(l.x, l.z) }));
  return {
    group, lamps, signals: draw.signals,
    stats: { streets: draw.streets.length, junctions: draw.junctions.length, links: draw.links.length, lamps: lamps.length, signals: draw.signals.length, meshes: group.children.length, triangles: tris, ms: performance.now() - t0, planMs: draw.ms },
  };
}

/** A polygon cut to the side of a line (through `a`, `n` its normal) at least `h` from it, the side `n` points to. */
function clip(poly: P[], n: P, a: P, h: number): P[] {
  const out: P[] = [];
  const d = (q: P) => (q[0] - a[0]) * n[0] + (q[1] - a[1]) * n[1] - h;
  for (let k = 0; k < poly.length; k++) {
    const p = poly[k], q = poly[(k + 1) % poly.length], dp = d(p), dq = d(q);
    if (dp >= 0) out.push(p);
    if ((dp >= 0) !== (dq >= 0)) { const t = dp / (dp - dq); out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]); }
  }
  return out;
}

function groundMaterial(U: CityUniforms, look: { neon: boolean }): MeshBasicNodeMaterial {
  const m = new MeshBasicNodeMaterial({ side: DoubleSide });
  // (over the ground's plane with a depth bias, as the floor: ground.ts's header)
  m.polygonOffset = true; m.polygonOffsetFactor = -1; m.polygonOffsetUnits = -2;
  const gA = attribute("gA", "vec4") as N, gB = attribute("gB", "vec4") as N, gC = attribute("gC", "vec4") as N, gL = attribute("gL", "vec3") as N;
  m.colorNode = Fn(() => {
    const u = gA.x, L = gA.y, v = gA.z, part = gA.w;
    const half = gB.x, ends = gB.z, st = gB.w;
    const kind = gC.w;
    const p = positionWorld as N;
    const av = abs(v);
    const camG = length(p.xz.sub(cameraPosition.xz));
    const is = (k: number) => step(k - 0.5, part).mul(step(part, k + 0.5));
    const isRoad = is(PART.road), isWalk = is(PART.walk), isMedian = is(PART.median), isBox = is(PART.box), isCorner = is(PART.corner), isBlock = is(PART.block);
    const isPark = is(PART.park), isRail = is(PART.rail), isCanal = is(PART.canal);
    const isKind = (k: number) => step(k - 0.5, kind).mul(step(kind, k + 0.5));
    // a line `w` wide either side of `c` along x, at least most of a pixel (as the road's and the floor's)
    const lineAt = (x: N, c: N | number, w: number) => {
      const aa = fwidth(x).mul(1.2).add(0.004);
      return clamp(float(1).sub(abs(x.sub(c)).sub(max(float(w), fwidth(x).mul(0.4))).div(aa)), 0, 1);
    };
    // ---- a link's markings: which end is nearer, and what is there (0 nothing, 1 a crossing and a stop line, 2 a
    // crossing alone: a junction without signals)
    const toEnd = L.sub(u), atStart = step(u, toEnd), dEnd = min(u, toEnd);
    const endKind = mix(floor(ends.div(4)), mod(ends, 4), atStart);
    const hasEnd = step(0.5, endKind);
    // the crossing: its style by the link's and the end's own hash (phase 5's mix)
    const sx = fract(st.mul(17.3).add(atStart.mul(0.37)));
    const st2 = fract(st.mul(41.9).add(atStart.mul(0.61)));
    const b0 = float(0.6), b1 = b0.add(mix(float(3), float(4.2), step(0.5, fract(st2.mul(3.7)))));
    const inBand = step(b0, dEnd).mul(step(dEnd, b1)).mul(step(av, half.sub(0.3)));
    const period = mix(float(1.1), float(1.7), step(0.5, fract(st2.mul(5.3))));
    const bars = step(0.5, fract(v.div(period))).mul(inBand);
    const edges = max(lineAt(dEnd, b0, 0.12), lineAt(dEnd, b1, 0.12)).mul(step(av, half.sub(0.3)));
    const isNone = step(sx, 0.2), isZebra = step(0.2, sx).mul(step(sx, 0.48)), isLadder = step(0.48, sx).mul(step(sx, 0.66));
    const isLines = step(0.66, sx).mul(step(sx, 0.86)), isPaint = step(0.86, sx);
    const zebra = bars.mul(isZebra.add(isLadder.mul(0.8))).add(edges.mul(isLadder.add(isLines).add(isPaint).mul(1.4))).mul(hasEnd);
    const paint = inBand.mul(isPaint).mul(hasEnd);
    // (the stop line across the lane coming in, on its right: v < 0 coming to the link's start, v > 0 to its end; with
    // a signal's crossing, and some others)
    const stopHere = step(endKind, 1.5).mul(hasEnd).max(step(fract(st2.mul(11.7)), 0.35).mul(hasEnd));
    const inLane = mix(step(0, v), step(v, 0), atStart).mul(step(av, half.sub(0.3)));
    const stop = lineAt(dEnd, b1.add(0.8), 0.18).mul(inLane).mul(stopHere);
    // the middle: an avenue's lanes either side of its median; another street's middle dashed, doubled or none
    const clearOf = step(b1.add(2.5), dEnd).max(float(1).sub(hasEnd).mul(step(2, dEnd)));
    const midKind = fract(st.mul(7.31));
    const dashed = lineAt(v, 0, 0.06).mul(step(0.5, fract(u.div(6)))).mul(step(midKind, 0.55));
    const doubled = max(lineAt(v, 0.22, 0.05), lineAt(v, -0.22, 0.05)).mul(step(0.55, midKind)).mul(step(midKind, 0.85));
    const lanes = lineAt(av, half.add(1.2).mul(0.5), 0.06).mul(step(0.45, fract(u.div(9))));
    const isAvenue = isKind(1), isAlley = isKind(2);
    const middle = mix(dashed.add(doubled), lanes, isAvenue).mul(float(1).sub(isAlley)).mul(clearOf);
    // ---- the lamps' pools: from where the link's lamps stand (alternate sides, or in pairs), each head over the
    // street's edge
    const lu0 = gC.x, every = gC.y, mode = gC.z;
    const kk = clamp(floor(u.sub(lu0).div(max(every, 1)).add(0.5)), 0, 1e4);
    const lampU = lu0.add(kk.mul(every));
    const valid = step(0.5, abs(mode)).mul(step(lampU, L.sub(lu0).add(0.5)));
    const headV = half.sub(LAMP_ARM - LAMP_OUT);
    const alt = mode.mul(float(1).sub(mod(kk, 2).mul(2)));
    const poolAt = (sd: N) => {
      const du = u.sub(lampU), dv = v.sub(sd.mul(headV));
      return clamp(float(1).sub(du.mul(du).add(dv.mul(dv)).div(POOL_R * POOL_R)), 0, 1).pow(2.2);
    };
    const paired = step(1.5, mode);
    // (a lamp the plan left out, its bit in the link's mask: alternate, the k-th; in pairs, 2k right and 2k + 1 left)
    const skipBit = (b: N) => mod(floor(gB.y.div(exp2(b))), 2).mul(step(b, 23.5));
    const lit = (b: N) => float(1).sub(skipBit(b));
    const pool = mix(poolAt(alt).mul(lit(kk)), poolAt(float(1)).mul(lit(kk.mul(2))).add(poolAt(float(-1)).mul(lit(kk.mul(2).add(1)))), paired).mul(valid);
    const poolK = look.neon ? 0.045 : 0.06;
    // (the bass's wave runs out from the road over the lamps' light and the kerbs: music.ts)
    const wave = look.neon ? bassWave(U, attribute("gFar", "float") as N) : float(0);
    const pools = gL.mul(pool.mul(poolK).mul(U.lampGain).mul(wave.mul(4.5).add(look.neon ? 0.8 : 1))).mul(isRoad.add(isWalk).add(isMedian));
    // ---- the kerbs: lit along the pavement's inner edge, the median's, and the corner's chord
    const kerbWalk = lineAt(av, half.add(0.08), 0.07).mul(isWalk);
    const kerbMed = lineAt(av, float(1.2 - 0.08), 0.06).mul(isMedian);
    const kerbCorner = lineAt(v, 0.08, 0.07).mul(isCorner);
    const kerbs = kerbWalk.add(kerbMed).add(kerbCorner);
    // ---- the blocks: paving, a park's, a plaza's tiles, a yard's or the port's concrete, an infield's dirt
    const use = gB.y;
    const isUse = (k: number) => step(k - 0.5, use).mul(step(use, k + 0.5));
    const parkish = isKind(6).add(isUse(1)).min(1).mul(isBlock).add(isPark);
    const plazaish = isKind(2).add(isKind(5)).add(isUse(2)).min(1).mul(isBlock).mul(float(1).sub(parkish));
    const yardish = isKind(7).add(isUse(3)).add(isUse(6)).add(isUse(7)).min(1).mul(isBlock).mul(float(1).sub(parkish)).mul(float(1).sub(plazaish));
    const dirt = isKind(8).mul(isBlock);
    const tiles = max(lineAt(fract(p.x.div(4)), 0.5, 0.02), lineAt(fract(p.z.div(4)), 0.5, 0.02)).mul(smoothstep(6, 2, fwidth(p.x).add(fwidth(p.z)).mul(40))).mul(plazaish);
    // ---- the colours
    const asphalt = vec3(0.003, 0.003, 0.005), paving = vec3(0.006, 0.005, 0.009);
    const grain = (mx_noise_float(p.xz.mul(0.07)) as N).mul(0.25).add(1);
    const blockTint = float(0.85).add(gB.x.mul(0.3)).mul(isBlock).add(float(1).sub(isBlock));
    let base: N = mix(paving, asphalt, isRoad.add(isBox).min(1)).mul(blockTint);
    base = mix(base, vec3(0.002, 0.0065, 0.005), parkish);
    base = mix(base, vec3(0.009, 0.008, 0.012), plazaish);
    base = mix(base, vec3(0.008, 0.008, 0.009), yardish);
    base = mix(base, vec3(0.005, 0.0035, 0.003), dirt);
    base = mix(base, vec3(0.006, 0.005, 0.006), isRail);
    base = mix(base, vec3(0.001, 0.002, 0.005), isCanal);
    base = base.mul(grain).mul(look.neon ? 1 : 0.4);
    const rails = max(lineAt(av, 1.5, 0.05), lineAt(av, 3.0, 0.05)).add(max(lineAt(av, 5.5, 0.05), lineAt(av, 7.0, 0.05))).mul(isRail);
    const parkPath = lineAt(av, 0, 1.1).mul(isPark);
    const canalEdge = lineAt(av, half.sub(0.25), 0.08).mul(isCanal);
    const fade = float(1).sub(smoothstep(250, 900, camG));
    const hit = hitOf(U, p);
    const marks = isRoad.mul(1);
    const lines = U.primary.mul(kerbs.mul(wave.mul(2.2).add(0.35)).add(canalEdge.mul(0.3)))
      .add(U.accent.mul(middle.mul(0.3).mul(marks)))
      .add(vec3(0.85, 0.85, 0.95).mul(zebra.mul(0.12).add(stop.mul(0.2)).mul(marks).add(rails.mul(0.06))))
      .add(U.accent.mul(paint.mul(0.05).mul(marks)))
      .add(U.accent.mul(tiles.mul(0.02)))
      .add(vec3(0.02, 0.03, 0.025).mul(parkPath))
      .mul(fade).mul(hit);
    const glow = U.horizon.mul(0.3).mul(smoothstep(250, 900, camG));
    return base.add(lines).add(pools).add(glow).add(blastGround(U, p, !look.neon).mul(look.neon ? 1 : 1.1));
  })();
  return m;
}
