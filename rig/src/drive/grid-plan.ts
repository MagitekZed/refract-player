// The night drive's city grid, planned (docs/DRIVE-GRID-PLAN.md, phase G1): a city laid out round the road, not a
// corridor along it. The owner, 2026-12-18: "the main path should still follow the curve like the highway, i just mean
// building an actual city layout around it, not just a facsimile". The road stays as the song sets it; round it:
//   - streets laid in the road's own frame (s along it, lat across it), bending with it: parallel streets at set
//     distances out, cross streets square to it; an avenue every third or fourth cross street and as the first parallel
//     street behind the front blocks (and every fourth after it), local streets between, alleys through the big blocks;
//   - on the street districts a cross street at each downbeat's lamp (the crossroads city.ts and ground.ts leave), on
//     the highway one every 100 to 160 m; on a bend's inside one ends where two come within the district's least
//     (40 m downtown), on its outside a new one starts where two are too far apart (140 m downtown); the inside of a
//     bend stops at 0.7 of its radius, a park, a plaza or a rail yard in the wedge;
//   - blocks by district (the plan's table) out to GRID_REACH each side; none in the outskirts (the owner's answer);
//   - lots along each block's edges facing their streets, the corners their own;
//   - not graph paper: now and then a diagonal avenue, a superblock, a band offset (T-junctions); the lot a street
//     ends at marked as its vista;
//   - what joins it: the exits' streets run on as its cross streets, the crossing decks carry its avenues, the landmarks
//     take whole blocks, the water cuts the blocks at its banks (a street along each; the river's a straight course
//     of its own, its banks straight lines in the world), a tunnel's block is one solid
//     block across the road; and where two stretches of the road come within reach of each other (or the two arms of a
//     broad bend), an avenue on the line halfway between them, their cities cut along it either side, their streets
//     running on to meet it.
// Plain data and functions (grid-plan.test.ts), drawn from above by the map page (drive-map.ts); nothing in 3D yet
// (the phases G2 and G3).
import { frameAt, frameOf, turnAt, headingAt, sectionAt, stream, ROAD_HALF, type Route, type District, type Frame } from "./route.ts";
import { inOneGo } from "../pace.ts";
import { planCrossings, planGantries, planExits, crossingPath, deckUnder, type Crossing, type Exit } from "./freeway-plan.ts";
import { planLandmarks, planBridge, planRiver, inRiver, riverTU, riverXZ, type Landmarks, type KeepOut } from "./landmarks-plan.ts";
import { planWater, kOf, type Water } from "./ground.ts";
import { planShore } from "./shore.ts";
import { hashKey } from "../../../planner/src/library/rng.ts";

export type P = [number, number];

/** How far out the grid reaches each side of the road (m): past the haze (about 500 m), for the high shots (the owner,
 *  2026-12-18: "lets try farther and see if it looks and runs okay"); the fallback, to the haze, if it doesn't. */
export const GRID_REACH = 800, GRID_REACH_FALLBACK = 450;
/** The stretch of road the grid is laid along (m): from before the song's start (as the floor's) to past its end. */
export const GRID_S0 = -400, GRID_TAIL = 300;
/** The inside of a bend stops at this share of its radius (as ground.ts's bendLimit). */
export const BEND_SHARE = 0.7;
/** Where two stretches of the road come within reach of each other, each one's city stops this far (m) short of the
 *  line halfway between them. */
export const CITY_SEAM = 14;
/** The frontage street's middle beside the highway's deck (m; ground.ts's frontage road). */
export const FRONTAGE = 21;

// ---------------------------------------------------------------------------------------------------------------------
// the districts' grids and the streets

export type Family = "downtown" | "strip" | "waterfront" | "highway";
/** The grid a district lays: a ramp the highway's, a tunnel the district's beside it, the outskirts none (open land, as
 *  now: the owner's answer to the plan's question 2). */
export const FAMILY_OF: Record<District, Family | null> = { downtown: "downtown", strip: "strip", waterfront: "waterfront", highway: "highway", ramp: "highway", tunnel: null, outskirts: null };

export interface FamilyPlan {
  /** a block's length along the road and its depth out from it (m), the plan's table */
  along: [number, number]; deep: [number, number];
  /** a lot's frontage and depth (m) */
  lotW: [number, number]; lotD: [number, number];
  /** the street the front blocks face: the road itself (its deck, the street under it) or a frontage street beside it */
  front: "road" | "frontage";
  /** on a bend: a cross street ends where two come within `end` m of each other, a new one starts where two are more
   *  than `start` m apart (downtown the plan's 40 and 140; the others in proportion to their blocks) */
  end: number; start: number;
  /** a superblock's chance at a block, and what it becomes */
  superblock: number; uses: string[];
  /** a diagonal avenue's chance on a side of a stretch long enough */
  diagonal: number;
  /** what fills a bend's wedge, and how often */
  wedge: [string, number][];
}
export const FAMILY: Record<Family, FamilyPlan> = {
  downtown: { along: [70, 90], deep: [60, 80], lotW: [22, 40], lotD: [26, 36], front: "road", end: 40, start: 140, superblock: 0.035, uses: ["park", "plaza", "campus"], diagonal: 0.4, wedge: [["park", 0.55], ["plaza", 0.3], ["railyard", 0.15]] },
  strip: { along: [45, 60], deep: [40, 50], lotW: [8, 16], lotD: [16, 22], front: "road", end: 30, start: 95, superblock: 0.02, uses: ["market", "park"], diagonal: 0.3, wedge: [["park", 0.5], ["plaza", 0.4], ["railyard", 0.1]] },
  waterfront: { along: [80, 110], deep: [55, 65], lotW: [20, 38], lotD: [24, 30], front: "road", end: 44, start: 170, superblock: 0.03, uses: ["park", "market"], diagonal: 0.3, wedge: [["park", 0.6], ["plaza", 0.2], ["railyard", 0.2]] },
  highway: { along: [100, 160], deep: [80, 120], lotW: [30, 60], lotD: [34, 50], front: "frontage", end: 55, start: 245, superblock: 0.025, uses: ["yard", "depot", "park"], diagonal: 0.15, wedge: [["railyard", 0.5], ["park", 0.35], ["plaza", 0.15]] },
};

export type StreetKind = "road" | "frontage" | "avenue" | "local" | "alley" | "bank" | "park" | "rail" | "canal";
/** Each kind's half width (its carriageway: an avenue four lanes and a median) and its pavement beyond (m): a block's
 *  edge stands half + walk from the street's middle. The road's to 12.5 m, the front row's today; the frontage street's
 *  to 30 m, the highway's front row's. A seam between districts is now and then a park strip, a rail line on its
 *  embankment or a canal. */
export const STREET: Record<StreetKind, { half: number; walk: number }> = {
  road: { half: ROAD_HALF, walk: 5 }, frontage: { half: 4.5, walk: 4 }, avenue: { half: 9, walk: 5 }, local: { half: 4.5, walk: 3.5 },
  alley: { half: 2.5, walk: 0 }, bank: { half: 4.5, walk: 4 }, park: { half: 22, walk: 0 }, rail: { half: 9, walk: 3 }, canal: { half: 12, walk: 4 },
};
/** Why a street is where it is, where that is more than the grid's rhythm ("halfway": on the line halfway between two
 *  stretches of the road whose cities meet). */
export type StreetRole = "seam" | "edge" | "exit" | "deck" | "diagonal" | "portal" | "bank" | "halfway";
/** How a cross street meets the road: under its deck, across it at grade (the strip's crossroads, with signals), or
 *  ending at an embankment too low to pass under. */
export type Meets = "under" | "grade" | "ends";

export interface Street {
  id: number; kind: StreetKind; role: StreetRole | null;
  half: number; walk: number;
  /** the side of the road it is on (0: the road itself, or across it) */
  side: -1 | 0 | 1;
  /** along the road, square across it, or neither (a diagonal, an alley along a deep block) */
  axis: "along" | "across" | "free";
  /** its middle line in the road's frame (s, lat) and in the world (x, z) */
  sl: P[]; pts: P[];
  /** a cross street that starts at the road: how it meets it */
  meets: Meets | null;
}

export type BlockKind = "built" | "super" | "plaza" | "wedge" | "tunnel" | "landmark" | "park" | "port" | "infield";
export interface Block {
  id: number; side: -1 | 0 | 1;
  /** the road's district beside it (a tunnel's block "tunnel") and the grid it was laid in */
  district: District; family: Family | null;
  kind: BlockKind;
  /** what a special block holds: a superblock's park, campus or yard, a wedge's park, plaza or rail yard, a landmark's
   *  tower or stadium */
  use: string | null;
  /** its band out from the road (0 the front blocks) */
  band: number;
  /** its outline in the road's frame (s, lat) and in the world (x, z, its long edges followed in steps) */
  sl: P[]; pts: P[];
  /** the street each edge of `sl` faces (index into streets; -1 none) */
  edges: number[];
  area: number;
  /** the alley through it, if one */
  alley: number | null;
  /** its lots: [first, end) in the plan's lots */
  lots: [number, number];
}
export interface Lot {
  block: number;
  /** the street its front faces */
  street: number;
  /** a corner lot (two streets), and the lot a street ends at (the view down that street stops on it) */
  corner: boolean; vista: boolean;
  /** its frontage and depth (m) */
  w: number; d: number;
  /** its corners: the front's two first, then the back's (s, lat) and (x, z) */
  sl: P[]; pts: P[];
}
export interface GridRun { a: number; b: number; family: Family }
export interface GridStats {
  streets: Partial<Record<StreetKind, number>>; km: Partial<Record<StreetKind, number>>;
  blocks: Partial<Record<BlockKind, number>>; lots: number; corners: number; vistas: number;
  diagonals: number; superblocks: number; offsets: number; wedges: number; joined: number; exits: number;
}
export interface GridPlan {
  reach: number; runs: GridRun[];
  streets: Street[]; blocks: Block[]; lots: Lot[];
  /** each exit (index into the world's exits) whose street runs on as one of the grid's: that street */
  joins: { exit: number; street: number }[];
  /** how far out each side may go (m), every `step` m from `s0`: the least of the reach, a bend's inside (`bend`) and
   *  another stretch's city (left, then right) */
  limits: { s0: number; step: number; reach: [Float32Array, Float32Array]; bend: [Float32Array, Float32Array] };
  /** the planning's time (ms) */
  ms: number;
  stats: GridStats;
}

/** What the grid joins, planned before it as buildCity plans them (city.ts): the crossing decks, the exits (clear of the
 *  bridge's river), the landmarks (clear of both), the water and its shore's port. */
export interface GridWorld { crossings: Crossing[]; exits: Exit[]; landmarks: Landmarks; water: Water; keep: KeepOut[] }
export function planWorld(r: Route): GridWorld {
  const crossings = planCrossings(r);
  const exits = planExits(r, planGantries(r), planRiver(r, planBridge(r)));
  const avoid: P[] = [...crossings.flatMap((c) => crossingPath(r, c)), ...exits.flatMap((e) => e.pts.map((q) => [q.x, q.z] as P))];
  const landmarks = planLandmarks(r, avoid);
  const water = planWater(r, landmarks.bridge);
  const keep = planShore(r, water).keep;
  return { crossings, exits, landmarks, water, keep };
}

// ---------------------------------------------------------------------------------------------------------------------
// geometry: polygons in a plane (convex, counter-clockwise)

const lerp = (a: number, b: number, f: number) => a + (b - a) * f;
const between = (rnd: () => number, [lo, hi]: [number, number]) => lo + (hi - lo) * rnd();
const cross2 = (ax: number, ay: number, bx: number, by: number) => ax * by - ay * bx;

export function area(poly: P[]): number {
  let a = 0;
  for (let i = 0; i < poly.length; i++) { const p = poly[i], q = poly[(i + 1) % poly.length]; a += p[0] * q[1] - q[0] * p[1]; }
  return a / 2;
}
/** Whether a point is inside a convex counter-clockwise polygon (`tol` m outside still counts). */
export function inConvex(poly: P[], x: number, y: number, tol = 0): boolean {
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i], q = poly[(i + 1) % poly.length];
    const ex = q[0] - p[0], ey = q[1] - p[1], l = Math.hypot(ex, ey);
    if (l < 1e-9) continue;
    if (cross2(ex, ey, x - p[0], y - p[1]) / l < -tol) return false;
  }
  return true;
}
/** Whether a point is inside any polygon (even-odd). */
/** The distance from a point to a polyline. */
function toPolyline(pts: P[], x: number, y: number): number {
  let d = Infinity;
  for (let i = 0; i + 1 < pts.length; i++) {
    const [ax, ay] = pts[i], [bx, by] = pts[i + 1], ex = bx - ax, ey = by - ay, l2 = ex * ex + ey * ey;
    const u = l2 > 1e-12 ? Math.max(0, Math.min(1, ((x - ax) * ex + (y - ay) * ey) / l2)) : 0;
    d = Math.min(d, Math.hypot(ax + ex * u - x, ay + ey * u - y));
  }
  return d;
}
/** Whether a point is within `d` of a polygon's outline. */
function nearOutline(poly: P[], x: number, y: number, d: number): boolean {
  for (let i = 0; i < poly.length; i++) {
    const [ax, ay] = poly[i], [bx, by] = poly[(i + 1) % poly.length], ex = bx - ax, ey = by - ay, l2 = ex * ex + ey * ey;
    const u = l2 > 1e-12 ? Math.max(0, Math.min(1, ((x - ax) * ex + (y - ay) * ey) / l2)) : 0;
    if (Math.hypot(ax + ex * u - x, ay + ey * u - y) < d) return true;
  }
  return false;
}
export function inPoly(poly: P[], x: number, y: number): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
/** Whether a point is within `tol` of a polygon's outline. */
function nearEdge(poly: P[], x: number, y: number, tol: number): boolean {
  for (let i = 0; i < poly.length; i++) {
    const [ax, ay] = poly[i], [bx, by] = poly[(i + 1) % poly.length], ex = bx - ax, ey = by - ay;
    const u = Math.max(0, Math.min(1, ((x - ax) * ex + (y - ay) * ey) / (ex * ex + ey * ey || 1)));
    if (Math.hypot(ax + ex * u - x, ay + ey * u - y) <= tol) return true;
  }
  return false;
}
/** The distance from a point to a polyline. */
function distToLine(pts: P[], x: number, z: number): number {
  let d = Infinity;
  for (let i = 0; i + 1 < pts.length; i++) {
    const [ax, az] = pts[i], [bx, bz] = pts[i + 1], ex = bx - ax, ez = bz - az;
    const u = Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez || 1)));
    d = Math.min(d, Math.hypot(ax + ex * u - x, az + ez * u - z));
  }
  return d;
}
/** The point of a chain nearest (x, z). */
function nearestOn(pts: P[], x: number, z: number): P {
  let d = Infinity, best: P = pts[0];
  for (let i = 0; i + 1 < pts.length; i++) {
    const [ax, az] = pts[i], [bx, bz] = pts[i + 1], ex = bx - ax, ez = bz - az;
    const u = Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez || 1)));
    const px = ax + ex * u, pz = az + ez * u, dd = Math.hypot(px - x, pz - z);
    if (dd < d) { d = dd; best = [px, pz]; }
  }
  return best;
}
/** The points of a chain kept within `tol` of it (Douglas-Peucker): their indices, its ends among them. */
function keepOf(pts: P[], tol: number): number[] {
  const keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  const walk = (i: number, j: number) => {
    if (j - i < 2) return;
    const [ax, ay] = pts[i], [bx, by] = pts[j], ex = bx - ax, ey = by - ay, l = Math.hypot(ex, ey) || 1;
    let worst = -1, at = -1;
    for (let k = i + 1; k < j; k++) { const d = Math.abs(cross2(ex, ey, pts[k][0] - ax, pts[k][1] - ay)) / l; if (d > worst) { worst = d; at = k; } }
    if (worst > tol) { keep[at] = 1; walk(i, at); walk(at, j); }
  };
  walk(0, pts.length - 1);
  return [...keep.keys()].filter((k) => keep[k]);
}
/** A polygon's runs of edges with the same tag each thinned to within `tol` (m, in the metres `scale` gives its first
 *  coordinate): its corners where the tag changes kept. */
function thinRuns<T>(poly: P[], tags: T[], scale: number, tol: number): { poly: P[]; tags: T[] } {
  const n = poly.length;
  let start = -1;
  for (let k = 0; k < n; k++) if (tags[(k + n - 1) % n] !== tags[k]) { start = k; break; }
  if (start < 0 || n <= 3) return { poly, tags };
  const op: P[] = [], ot: T[] = [];
  let k = start, seen = 0;
  while (seen < n) {
    const tag = tags[k], chain: P[] = [poly[k]];
    let j = k;
    while (seen < n && tags[j] === tag) { j = (j + 1) % n; chain.push(poly[j]); seen++; }
    const keep = keepOf(chain.map(([x, y]) => [x * scale, y] as P), tol);
    for (let q = 0; q + 1 < keep.length; q++) { op.push(chain[keep[q]]); ot.push(tag); }
    k = j;
  }
  return { poly: op, tags: ot };
}
/** Whether two convex polygons overlap by more than `tol` (m): no edge's normal separates them by more than -tol. */
export function overlaps(a: P[], b: P[], tol = 0): boolean {
  for (const poly of [a, b]) {
    for (let i = 0; i < poly.length; i++) {
      const p = poly[i], q = poly[(i + 1) % poly.length];
      let nx = -(q[1] - p[1]), ny = q[0] - p[0];
      const l = Math.hypot(nx, ny);
      if (l < 1e-9) continue;
      nx /= l; ny /= l;
      let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
      for (const v of a) { const d = v[0] * nx + v[1] * ny; a0 = Math.min(a0, d); a1 = Math.max(a1, d); }
      for (const v of b) { const d = v[0] * nx + v[1] * ny; b0 = Math.min(b0, d); b1 = Math.max(b1, d); }
      if (a1 - b0 <= tol || b1 - a0 <= tol) return false;
    }
  }
  return true;
}
/** A convex polygon's least width: across its narrowest way. */
function minWidth(poly: P[]): number {
  let best = Infinity;
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i], q = poly[(i + 1) % poly.length];
    const ex = q[0] - p[0], ey = q[1] - p[1], l = Math.hypot(ex, ey);
    if (l < 1e-6) continue;
    let w = 0;
    for (const v of poly) w = Math.max(w, cross2(ex, ey, v[0] - p[0], v[1] - p[1]) / l);
    best = Math.min(best, w);
  }
  return best;
}
/** A convex polygon cut by a line: the part where nx x + ny y <= c, its edges' tags kept and the cut's edge tagged `tag`. */
function clipHalf<T>(poly: P[], tags: T[], nx: number, ny: number, c: number, tag: T): { poly: P[]; tags: T[] } {
  const op: P[] = [], ot: T[] = [];
  const n = poly.length;
  for (let i = 0; i < n; i++) {
    const a = poly[i], b = poly[(i + 1) % n];
    const da = a[0] * nx + a[1] * ny - c, db = b[0] * nx + b[1] * ny - c;
    const ina = da <= 0, inb = db <= 0;
    if (ina) { op.push(a); ot.push(tags[i]); }
    if (ina !== inb) {
      const f = da / (da - db);
      op.push([lerp(a[0], b[0], f), lerp(a[1], b[1], f)]);
      ot.push(ina ? tag : tags[i]);
    }
  }
  return { poly: op, tags: ot };
}
/** A convex polygon cut by a curve: the part where fn <= 0 (a smooth function of the point, its zero found on each
 *  edge it crosses), its edges' tags kept and the cut's edge tagged `tag`. */
function clipFn<T>(poly: P[], tags: T[], fn: (p: P) => number, tag: T): { poly: P[]; tags: T[] } {
  const op: P[] = [], ot: T[] = [];
  const n = poly.length, v = poly.map(fn);
  for (let i = 0; i < n; i++) {
    const a = poly[i], b = poly[(i + 1) % n], da = v[i], db = v[(i + 1) % n];
    const ina = da <= 0, inb = db <= 0;
    if (ina) { op.push(a); ot.push(tags[i]); }
    if (ina !== inb) {
      let lo = 0, hi = 1;
      for (let k = 0; k < 40 && hi - lo > 1e-5; k++) {
        const m = (lo + hi) / 2;
        if ((fn([lerp(a[0], b[0], m), lerp(a[1], b[1], m)]) <= 0) === ina) lo = m; else hi = m;
      }
      const f = (lo + hi) / 2;
      op.push([lerp(a[0], b[0], f), lerp(a[1], b[1], f)]);
      ot.push(ina ? tag : tags[i]);
    }
  }
  return { poly: op, tags: ot };
}

// ---------------------------------------------------------------------------------------------------------------------
// the plan's working parts

interface Cross { s: number; kind: StreetKind; role: StreetRole | null; rank: number }
interface Piece { lo: number; hi: number; alive: boolean; band: number; street: number }
interface Line { kind: StreetKind; role: StreetRole | null; side: -1 | 0 | 1; axis: "along" | "across" | "free"; at: number; pieces: Piece[]; sl: P[] | null; meets: Meets | null; cross: Cross | null }
interface Tag { line: Line; at: number }
interface Band { m0: number; m1: number; inner: Line; innerC: number; outer: Line | null; outerC: number; outerKind: StreetKind; cross: Cross[] }
interface SideX { side: -1 | 1; bands: Band[]; across: Map<Cross, Line>; front: Line; frontC: number; e0: number }
interface Run { a: number; b: number; family: Family; fp: FamilyPlan; base: Cross[]; road: Line | null; sides: SideX[]; key: string }
interface Raw { side: -1 | 1; run: Run; band: number; ca: Cross; cb: Cross; poly: P[]; tags: (Tag | null)[]; kind: BlockKind; use: string | null; dead: boolean; plain: boolean }

const RANK_FORCED = 3, RANK_AVENUE = 2, RANK_LOCAL = 1;
/** The river's bank street's middle this far (m) from its water, and the blocks beside it this far: a metre of quay, the
 *  street and its pavement. */
const RIVER_BANK = 1 + STREET.bank.half, RIVER_EDGE = RIVER_BANK + STREET.bank.half + STREET.bank.walk;
const crossOf = (s: number, kind: StreetKind, role: StreetRole | null, rank: number): Cross => ({ s, kind, role, rank });
const reachOf = (k: StreetKind) => STREET[k].half + STREET[k].walk;

/** Where each stretch of the road's city stops for the others' (m out, each side, every `step` m along):
 *  - `mid`: the line halfway between this stretch and any other that comes within twice the reach (a point past it is
 *    nearer the other stretch than its own), the halfway street's middle;
 *  - `lim`: the city's edge, CITY_SEAM short of that line, measured square to it;
 *  - `by`: the place (its index) on the other stretch that sets it.
 *  Near points of the same stretch count too: inside a bend they meet at its centre, past 0.7 of its radius, where the
 *  bend's own limit has already stopped it. */
function cityReach(r: Route, lo: number, hi: number, reach: number, step: number): { lim: [Float32Array, Float32Array]; mid: [Float32Array, Float32Array]; by: [Int32Array, Int32Array] } {
  const n = Math.ceil((hi - lo) / step) + 1;
  const cx = new Float64Array(n), cz = new Float64Array(n), rx = new Float64Array(n), rz = new Float64Array(n);
  const f = frameAt(r, lo);
  for (let k = 0; k < n; k++) { frameAt(r, lo + k * step, f); cx[k] = f.x; cz[k] = f.z; rx[k] = f.rx; rz[k] = f.rz; }
  const out: [Float32Array, Float32Array] = [new Float32Array(n).fill(Infinity), new Float32Array(n).fill(Infinity)];
  const by: [Int32Array, Int32Array] = [new Int32Array(n).fill(-1), new Int32Array(n).fill(-1)];
  const far2 = (2 * reach + 60) ** 2, skip = Math.ceil(30 / step);
  for (let i = 0; i < n; i++) {
    let left = Infinity, right = Infinity, jl = -1, jr = -1;
    for (let j = 0; j < n; j++) {
      if (Math.abs(i - j) <= skip) continue;
      const dx = cx[j] - cx[i], dz = cz[j] - cz[i], d2 = dx * dx + dz * dz;
      if (d2 > far2) continue;
      const den = rx[i] * dx + rz[i] * dz;
      // (a point `t` out along the side's normal is as near the other as its own where t = d2 / (2 den))
      if (den > 1e-9) { const t = d2 / (2 * den); if (t < right) { right = t; jr = j; } }
      else if (den < -1e-9) { const t = d2 / (-2 * den); if (t < left) { left = t; jl = j; } }
    }
    out[0][i] = left; out[1][i] = right; by[0][i] = jl; by[1][i] = jr;
  }
  // (the city stops CITY_SEAM short of that line square to it, not along the side's normal: where the line runs at an
  // angle to the normal, farther back along it, the angle from the line's own way between the places either side)
  const mid: [Float32Array, Float32Array] = [Float32Array.from(out[0]), Float32Array.from(out[1])];
  for (const i of [0, 1] as const) {
    const sg = i ? 1 : -1, L = mid[i], mx = new Float64Array(n), mz = new Float64Array(n);
    for (let k = 0; k < n; k++) if (isFinite(L[k])) { mx[k] = cx[k] + rx[k] * sg * L[k]; mz[k] = cz[k] + rz[k] * sg * L[k]; }
    for (let k = 0; k < n; k++) {
      if (!isFinite(L[k])) continue;
      const a = k > 0 && isFinite(L[k - 1]) ? k - 1 : k, b = k + 1 < n && isFinite(L[k + 1]) ? k + 1 : k;
      let sin = 1;
      const tx = mx[b] - mx[a], tz = mz[b] - mz[a], l = Math.hypot(tx, tz);
      // (its way across the road's forward one, the forward (rz, -rx); not across a jump to another stretch)
      if (b > a && l > 1e-6 && l < 60 * (b - a)) sin = Math.abs(tx * rz[k] - tz * rx[k]) / l;
      out[i][k] = L[k] - CITY_SEAM / Math.max(0.25, sin);
    }
  }
  return { lim: out, mid, by };
}

// ---------------------------------------------------------------------------------------------------------------------
// the plan

export const planGrid = (r: Route, world: GridWorld, reach = GRID_REACH): GridPlan => inOneGo(planGridSteps(r, world, reach));
/** The same in steps (some 180 ms in all), for a page that has something else to draw meanwhile (pace.ts: inBreaths). */
export function* planGridSteps(r: Route, world: GridWorld, reach = GRID_REACH): Generator<void, GridPlan, void> {
  const t0 = performance.now();
  const lo = GRID_S0, hi = r.length + GRID_TAIL;
  const W = world.water;
  const fr: Frame = frameAt(r, 0);
  /** a place in the road's frame (s, lat signed) in the world */
  const toWorld = (s: number, lat: number): P => { frameAt(r, s, fr); return [fr.x + fr.rx * lat, fr.z + fr.rz * lat]; };
  /** the metres along a line `lat` out for each metre of the road */
  const gOf = (s: number, lat: number) => Math.max(0.2, 1 - lat * turnAt(r, s));
  /** the length of a line `lat` out between s0 and s1 */
  const along = (s0: number, s1: number, lat: number) => s1 - s0 - lat * (headingAt(r, s1) - headingAt(r, s0));
  const secAt = (s: number) => sectionAt(r, Math.max(0, Math.min(r.length, s)));

  // ---- how far out each side may go at each place: the reach, a bend's inside, another stretch's city (4 m steps)
  const LS = 4, nL = Math.ceil((hi - lo) / LS) + 1;
  const kL = (s: number) => Math.max(0, Math.min(nL - 1, Math.round((s - lo) / LS)));
  const VS = 10, cr = cityReach(r, lo, hi, reach, VS), others = cr.lim, mids = cr.mid, nV = others[0].length;
  // (where the limit is another stretch's city, or the far arm of a broad bend, and the built blocks reach it before the
  // bend's own limit stops them: a street halfway between; not near a bend's middle, where the wedge fills the room.
  // And whether this is the earlier of the two places, the one that lays that street. Not where the line halfway
  // shrinks to a point, a tight bend's centre that every place round it shares: no street there to meet)
  const otherV: [Uint8Array, Uint8Array] = [new Uint8Array(nV), new Uint8Array(nV)], ownV: [Uint8Array, Uint8Array] = [new Uint8Array(nV), new Uint8Array(nV)];
  const midW = (i: number, v: number): P => { const f = frameAt(r, lo + v * VS), m = (i ? 1 : -1) * mids[i][v]; return [f.x + f.rx * m, f.z + f.rz * m]; };
  for (const i of [0, 1] as const) {
    for (let v = 0; v < nV; v++) {
      const j = cr.by[i][v];
      if (j < 0) continue;
      const t = turnAt(r, lo + v * VS), inward = i ? t : -t, bend = inward > 1e-6 ? BEND_SHARE / inward : Infinity;
      ownV[i][v] = v < j ? 1 : 0;
      if (!(others[i][v] < reach - 1 && others[i][v] < bend)) continue;
      const a = Math.max(0, v - 1), c = Math.min(nV - 1, v + 1);
      if (!isFinite(mids[i][a]) || !isFinite(mids[i][c])) continue;
      const pa = midW(i, a), pc = midW(i, c);
      if (Math.hypot(pc[0] - pa[0], pc[1] - pa[1]) >= 0.25 * (c - a) * VS) otherV[i][v] = 1;
    }
  }
  const vOf = (s: number) => { const v = (s - lo) / VS, v0 = Math.max(0, Math.min(nV - 1, Math.floor(v))); return { v0, v1: Math.min(nV - 1, v0 + 1), f: Math.max(0, Math.min(1, v - v0)) }; };
  /** how far out a side's city may go at s (m), as a smooth curve: the reach, or the pavement of the street halfway to
   *  another stretch (or the far side of a bend's own inside) */
  const hOf = (side: number, s: number) => {
    const i = side < 0 ? 0 : 1, { v0, v1, f } = vOf(s), a = others[i][v0], c = others[i][v1];
    return Math.min(reach, isFinite(a) && isFinite(c) ? lerp(a, c, f) : Math.min(a, c));
  };
  /** the line halfway to the other stretch at s (m out), the halfway street's middle */
  const mOf = (side: number, s: number) => {
    const i = side < 0 ? 0 : 1, { v0, v1, f } = vOf(s), a = mids[i][v0], c = mids[i][v1];
    return isFinite(a) && isFinite(c) ? lerp(a, c, f) : Math.min(a, c);
  };
  /** whether that is another stretch's city at s, with a street halfway between them */
  const otherAt = (side: number, s: number) => { const i = side < 0 ? 0 : 1, { v0, v1, f } = vOf(s); return otherV[i][f < 0.5 ? v0 : v1] === 1 && hOf(side, s) < reach - 1; };
  const bendL: [Float32Array, Float32Array] = [new Float32Array(nL), new Float32Array(nL)];
  const limL: [Float32Array, Float32Array] = [new Float32Array(nL), new Float32Array(nL)];
  const hardL: [Float32Array, Float32Array] = [new Float32Array(nL), new Float32Array(nL)];
  for (const i of [0, 1] as const) {
    for (let k = 0; k < nL; k++) {
      const s = lo + k * LS, t = turnAt(r, s), inward = i ? t : -t;
      bendL[i][k] = inward > 1e-6 ? BEND_SHARE / inward : Infinity;
      hardL[i][k] = hOf(i ? 1 : -1, s);
      limL[i][k] = Math.min(hardL[i][k], bendL[i][k]);
    }
  }
  const sideI = (side: number): 0 | 1 => (side < 0 ? 0 : 1);
  const minOf = (arr: Float32Array, s0: number, s1: number) => { let m = Infinity; for (let k = kL(Math.min(s0, s1)); k <= kL(Math.max(s0, s1)); k++) m = Math.min(m, arr[k]); return m; };
  const limAt = (side: number, s0: number, s1 = s0) => minOf(limL[sideI(side)], s0, s1);
  /** the bay on a side between s0 and s1: its nearest near edge and its farthest far edge (m out), or null (the river is
   *  its own, a straight course in the world: `nearRiver`) */
  const waterSpan = (side: number, s0: number, s1: number): [number, number] | null => {
    const i = sideI(side);
    let n = Infinity, f = -Infinity;
    for (let k = Math.max(0, kOf(Math.min(s0, s1))); k <= Math.min(W.n - 1, kOf(Math.max(s0, s1))); k++) {
      const a = W.bay.near[i][k];
      if (!isFinite(a)) continue;
      n = Math.min(n, a); f = Math.max(f, W.bay.far[i][k]);
    }
    return isFinite(n) ? [n, f] : null;
  };
  /** whether a place in the road's frame (s, lat signed) is within `pad` m of the river's water */
  const nearRiver = (s: number, lat: number, pad: number) => { if (!W.river) return false; const [x, z] = toWorld(s, lat); return inRiver(W.river, x, z, pad); };

  // ---- the runs: the sections laid in a grid, those of one family run together (a tunnel the family before it, or
  // after it at the song's start); the outskirts none
  const secs = r.sections;
  const fam: (Family | null)[] = secs.map((q) => FAMILY_OF[q.district]);
  secs.forEach((q, i) => {
    if (q.district !== "tunnel") return;
    let f: Family | null = null;
    for (let j = i - 1; j >= 0 && !f; j--) if (secs[j].district !== "tunnel") f = FAMILY_OF[secs[j].district];
    if (!f) for (let j = i + 1; j < secs.length && !f; j++) if (secs[j].district !== "tunnel") f = FAMILY_OF[secs[j].district];
    fam[i] = f;
  });
  const runs: Run[] = [];
  secs.forEach((q, i) => {
    const a = Math.max(q.s0, lo), b = Math.min(q.s1, hi), f = fam[i];
    if (b <= a || !f) return;
    const last = runs[runs.length - 1];
    if (last && last.family === f && Math.abs(last.b - a) < 1) last.b = b;
    else runs.push({ a, b, family: f, fp: FAMILY[f], base: [], road: null, sides: [], key: "" });
  });
  // (a run too short to hold a block joins the longer run beside it, or goes)
  for (let i = 0; i < runs.length; i++) {
    const q = runs[i];
    if (q.b - q.a >= q.fp.along[1] + 40) continue;
    const prev = i > 0 && Math.abs(runs[i - 1].b - q.a) < 1 ? runs[i - 1] : null, next = i + 1 < runs.length && Math.abs(runs[i + 1].a - q.b) < 1 ? runs[i + 1] : null;
    const into = prev && next ? (prev.b - prev.a >= next.b - next.a ? prev : next) : prev ?? next;
    if (into === prev && prev) prev.b = q.b;
    else if (into === next && next) next.a = q.a;
    runs.splice(i, 1); i--;
  }
  for (const q of runs) q.key = `${Math.round(q.a)}`;
  const tunnels = secs.filter((q) => q.district === "tunnel" && q.s1 > lo && q.s0 < hi).map((q) => [Math.max(lo, q.s0), Math.min(hi, q.s1)] as P);
  const lamps = r.lamps.filter((l) => l.downbeat).map((l) => l.s);

  // ---- the forced cross streets: the seams between runs and the city's edges, the tunnels' portals, the exits' streets
  // and the overpasses' decks (the river's banks are streets of their own, below: its course straight in the world)
  const seamAt = new Map<number, Cross>(); // run index -> the cross at its start; its end is the next's start or its own
  const edgeEnd = new Map<number, Cross>();
  const mainRnd = stream(hashKey(r.seed, "grid:seams"));
  runs.forEach((q, i) => {
    const prev = i > 0 && Math.abs(runs[i - 1].b - q.a) < 1 ? runs[i - 1] : null;
    if (prev) {
      // a seam between two grids: an avenue (at a downbeat's crossroads within 30 m, if one), now and then a park
      // strip, a rail line on its embankment or a canal (not beside the strip's street at grade)
      const near = lamps.filter((s) => Math.abs(s - q.a) < 30).sort((x, y) => Math.abs(x - q.a) - Math.abs(y - q.a))[0];
      const s = near ?? q.a;
      const u = mainRnd();
      const kind: StreetKind = prev.family !== "strip" && q.family !== "strip" && u < 0.25 ? (u < 0.11 ? "park" : u < 0.2 ? "rail" : "canal") : "avenue";
      const c = crossOf(s, kind, "seam", RANK_FORCED);
      seamAt.set(i, c);
      prev.b = q.a = s;
    } else seamAt.set(i, crossOf(q.a, "avenue", "edge", RANK_FORCED));
    const next = i + 1 < runs.length && Math.abs(runs[i + 1].a - q.b) < 1;
    if (!next) edgeEnd.set(i, crossOf(q.b, "avenue", "edge", RANK_FORCED));
  });
  const startOf = (i: number) => seamAt.get(i)!;
  const endOf = (i: number) => edgeEnd.get(i) ?? seamAt.get(i + 1)!;
  // a tunnel's portals: a street just outside each (a seam or an edge there moved out of the tunnel instead)
  const forced = new Map<Run, Cross[]>(runs.map((q) => [q, []]));
  const runAt = (s: number, margin = 0) => runs.findIndex((q) => s >= q.a + margin && s <= q.b - margin);
  for (const [ta, tb] of tunnels) {
    for (const [at, dir] of [[ta, -1], [tb, 1]] as const) {
      let moved = false;
      runs.forEach((_, i) => {
        for (const c of [startOf(i), endOf(i)]) {
          if (Math.abs(c.s - at) < 40 && !moved) { c.s = at + dir * reachOf(c.kind); moved = true; }
        }
      });
      if (moved) continue;
      const s = at + dir * reachOf("local");
      const i = runAt(s, 20);
      if (i >= 0) forced.get(runs[i])!.push(crossOf(s, "local", "portal", RANK_FORCED));
    }
  }
  // (a run's ends where its seams now stand)
  runs.forEach((q, i) => { q.a = startOf(i).s; q.b = endOf(i).s; });
  const inTunnel = (s: number, margin: number) => tunnels.some(([ta, tb]) => s > ta - margin && s < tb + margin);
  // the exits' streets: a cross street of the grid (a seam within 70 m moved to it)
  const exitCross = new Map<number, Cross>();
  world.exits.forEach((e, n) => {
    if (!isFinite(e.cross)) return;
    for (let i = 1; i < runs.length; i++) {
      const c = startOf(i);
      if (c.role === "seam" && Math.abs(c.s - e.cross) < 70 && !inTunnel(e.cross, 30)) {
        c.s = e.cross; c.kind = "avenue"; c.role = "exit";
        runs[i - 1].b = runs[i].a = e.cross;
        exitCross.set(n, c);
        return;
      }
    }
    const i = runAt(e.cross, 25);
    if (i < 0) return;
    const c = crossOf(e.cross, "avenue", "exit", RANK_FORCED);
    forced.get(runs[i])!.push(c);
    exitCross.set(n, c);
  });
  // the overpasses' decks (square across the road) carry avenues; the turned crossings are diagonals (below)
  for (const c of world.crossings) {
    if (Math.abs(c.turn) > 0.02) continue;
    const i = runAt(c.s, 30);
    if (i >= 0) forced.get(runs[i])!.push(crossOf(c.s, "avenue", "deck", RANK_FORCED));
  }

  // ---- each run's cross streets at the road: the forced ones, and between them the downbeats' crossroads on the
  // street districts or every 100 to 160 m on the highway; an avenue every third or fourth
  runs.forEach((q, i) => {
    const fp = q.fp, rnd = stream(hashKey(r.seed, `grid:${q.key}:cross`));
    const ends = [startOf(i), endOf(i)];
    const fixed = [...ends, ...forced.get(q)!].sort((x, y) => x.s - y.s);
    // (two forced ones too close: the later goes, unless it is an end)
    for (let k = 1; k < fixed.length; k++) {
      if (fixed[k].s - fixed[k - 1].s < 26) { const drop = ends.includes(fixed[k]) ? k - 1 : k; if (!ends.includes(fixed[drop])) { fixed.splice(drop, 1); k--; } }
    }
    const least = 0.6 * fp.along[0];
    let cands: number[] = [];
    if (q.family === "highway") {
      for (let s = q.a + between(rnd, fp.along); s < q.b; s += between(rnd, fp.along)) cands.push(s);
    } else {
      cands = lamps.filter((s) => s > q.a && s < q.b && secAt(s).district !== "tunnel");
      // (where the bars are long, a street between: none longer than 1.6 times the district's longest block)
      const out: number[] = [];
      let prev = q.a;
      for (const s of [...cands, q.b]) {
        const gap = s - prev;
        if (gap > 1.6 * fp.along[1]) { const n = Math.round(gap / ((fp.along[0] + fp.along[1]) / 2)); for (let k = 1; k < n; k++) out.push(prev + (gap * k) / n); }
        if (s < q.b) out.push(s);
        prev = s;
      }
      cands = out;
    }
    const all: Cross[] = [...fixed];
    for (const s of cands) {
      if (all.some((c) => Math.abs(c.s - s) < least)) continue;
      all.push(crossOf(s, "local", null, RANK_LOCAL));
    }
    all.sort((x, y) => x.s - y.s);
    // (the avenues: every third or fourth from the last avenue or forced street)
    const period = rnd() < 0.5 ? 3 : 4;
    let count = 0;
    for (const c of all) {
      if (c.rank === RANK_FORCED && c.kind === "avenue") { count = 0; continue; }
      if (c.rank === RANK_FORCED) continue;
      if (++count >= period) { c.kind = "avenue"; c.rank = RANK_AVENUE; count = 0; }
    }
    q.base = all;
  });

  // ---- each side of each run: its bands out from the road (block depths by the district, the parallel streets
  // between: an avenue first, then every fourth), each band's cross streets (ending on a bend's inside, starting on its
  // outside, now and then a band offset), the lines and the blocks
  const lines: Line[] = [];
  const newLine = (kind: StreetKind, role: StreetRole | null, side: -1 | 0 | 1, axis: Line["axis"], at: number): Line => {
    const l: Line = { kind, role, side, axis, at, pieces: [], sl: null, meets: null, cross: null };
    lines.push(l);
    return l;
  };
  const cutsInto = (l: Line, cuts: number[]) => {
    const cs = [...new Set(cuts.map((x) => Math.round(x * 1000) / 1000))].sort((x, y) => x - y);
    for (let k = 0; k + 1 < cs.length; k++) l.pieces.push({ lo: cs[k], hi: cs[k + 1], alive: true, band: -1, street: -1 });
  };
  const raws: Raw[] = [];
  let offsets = 0;
  const meetsAt = (s: number): Meets => {
    const y = frameAt(r, s).y;
    return y <= 0.6 ? "grade" : deckUnder(y) >= 3 ? "under" : "ends";
  };
  /** where a block beside cross street c starts (dir 1) or ends (-1), m out on a side: its corridor's edge, square
   *  to the street at that distance out (the length along the line that far out, where the road's turn changes
   *  between the street and the corner, not the turn at the street alone) */
  const edgeS = (c: Cross, side: number, m: number, dir: 1 | -1) => {
    const want = reachOf(c.kind), lat = side * m, out = (s: number) => (dir > 0 ? along(c.s, s, lat) : along(s, c.s, lat));
    const first = c.s + (dir * want) / gOf(c.s, lat);
    let s = first;
    for (let i = 0; i < 5; i++) {
      const d = out(s), k = want / d;
      if (!(d > 0) || k < 0.5 || k > 2) return slow(first);
      const next = c.s + (s - c.s) * k;
      const done = Math.abs(next - s) < 1e-3;
      s = next;
      if (done) break;
    }
    return s;
    // (near a bend's centre the line's length out there changes fast: out from the street in doubling steps till past
    // the corridor's edge, then halved down onto it; where the line folds back past the bend's centre first, the last
    // place short of the fold)
    function slow(guess: number) {
      let a = c.s, da = 0, step = Math.abs(guess - c.s);
      for (let i = 0; i < 8; i++) {
        let b = a + dir * step;
        const db = out(b);
        if (!(db > da)) {
          if (a === c.s) { step /= 4; if (step < 0.5) return guess; i--; continue; }
          return a;
        }
        if (db >= want) {
          for (let k = 0; k < 40 && Math.abs(b - a) > 1e-3; k++) { const h = (a + b) / 2; if (out(h) >= want) b = h; else a = h; }
          return b;
        }
        a = b; da = db; step *= 2;
      }
      return guess;
    }
  };

  /** the points between m0 (s0) and m1 (s1) on a block's side beside cross street c: square to the street at every
   *  distance out, the side is no straight line in (s, m) where the road turns hard (near a bend's centre) */
  const bendOf = (c: Cross, side: number, m0: number, s0: number, m1: number, s1: number, dir: 1 | -1, out: P[], depth = 0) => {
    if (depth > 5 || Math.abs(m1 - m0) < 8) return;
    const mm = (m0 + m1) / 2, sm = edgeS(c, side, mm, dir);
    if (Math.abs(sm - (s0 + s1) / 2) * gOf(sm, side * mm) < 0.3) return;
    bendOf(c, side, m0, s0, mm, sm, dir, out, depth + 1);
    out.push([sm, mm]);
    bendOf(c, side, mm, sm, m1, s1, dir, out, depth + 1);
  };
  /** a block from its band's cross streets, m0 to m1 out: its outline and its edges' streets (inner, cb's, outer, ca's) */
  const setQuad = (b: { ca: Cross; cb: Cross; side: -1 | 1; poly: P[]; tags: (Tag | null)[] }, m0: number, m1: number, tg: [Tag | null, Tag | null, Tag | null, Tag | null]) => {
    const a0 = edgeS(b.ca, b.side, m0, 1), b0 = edgeS(b.cb, b.side, m0, -1), b1 = edgeS(b.cb, b.side, m1, -1), a1 = edgeS(b.ca, b.side, m1, 1);
    const up: P[] = [], down: P[] = [];
    bendOf(b.cb, b.side, m0, b0, m1, b1, -1, up);
    bendOf(b.ca, b.side, m0, a0, m1, a1, 1, down);
    down.reverse();
    b.poly = [[a0, m0], [b0, m0], ...up, [b1, m1], [a1, m1], ...down];
    b.tags = [tg[0], ...up.map(() => tg[1]), tg[1], tg[2], ...down.map(() => tg[3]), tg[3]];
  };

  for (const q of runs) {
    yield;
    const fp = q.fp;
    const frontKind: StreetKind = fp.front === "road" ? "road" : "frontage";
    const frontC = fp.front === "road" ? 0 : FRONTAGE;
    if (frontKind === "road") q.road = newLine("road", null, 0, "along", 0);
    for (const side of [-1, 1] as const) {
      const rnd = stream(hashKey(r.seed, `grid:${q.key}:${side}:bands`));
      const front = q.road ?? newLine("frontage", null, side, "along", frontC);
      const e0 = frontC + reachOf(frontKind);
      const sx: SideX = { side, bands: [], across: new Map(), front, frontC, e0 };
      q.sides.push(sx);
      // the bands
      let m = e0, innerLine = front, innerC = frontC;
      for (let j = 0; ; j++) {
        let D = between(rnd, fp.deep);
        if (m + D > reach) { if (reach - m >= 0.7 * fp.deep[0]) D = reach - m; else break; }
        const outerKind: StreetKind = j === 0 || j % 4 === 0 ? "avenue" : "local";
        const outerC = m + D + reachOf(outerKind);
        const band: Band = { m0: m, m1: m + D, inner: innerLine, innerC, outer: null, outerC, outerKind, cross: [] };
        if (outerC <= reach + 25) band.outer = newLine(outerKind, null, side, "along", outerC);
        sx.bands.push(band);
        innerLine = band.outer!; innerC = outerC;
        m = outerC + reachOf(outerKind);
        if (!band.outer) break;
      }
      // each band's cross streets
      const offBand = sx.bands.length > 3 && q.b - q.a > 600 && rnd() < 0.35 ? 2 + Math.floor(rnd() * (sx.bands.length - 3)) : -1;
      const offF = (0.3 + 0.15 * rnd()) * (rnd() < 0.5 ? -1 : 1);
      let prev = q.base;
      sx.bands.forEach((band, j) => {
        const l0 = side * band.m0, l1 = side * band.m1, lm = side * (band.m0 + band.m1) / 2;
        const C = [...prev];
        // a bend's inside: one ends where two come within `end` (the lesser ranked; of two alike the later)
        for (let changed = true; changed;) {
          changed = false;
          for (let k = 0; k + 1 < C.length; k++) {
            const g = Math.min(along(C[k].s, C[k + 1].s, l0), along(C[k].s, C[k + 1].s, l1));
            if (g >= fp.end) continue;
            const a = C[k], b = C[k + 1];
            if (a.rank === RANK_FORCED && b.rank === RANK_FORCED) continue;
            const drop = a.rank < b.rank ? k : b.rank < a.rank ? k + 1 : k + 1 === C.length - 1 ? k : k + 1;
            C.splice(drop, 1); changed = true; break;
          }
        }
        // its outside: a new one (or more) where two are more than `start` apart
        const out: Cross[] = [C[0]];
        for (let k = 0; k + 1 < C.length; k++) {
          const g = along(C[k].s, C[k + 1].s, lm);
          if (g > fp.start) {
            const n = Math.max(1, Math.round(g / ((fp.along[0] + fp.along[1]) / 2)) - 1);
            for (let p = 1; p <= n; p++) out.push(crossOf(lerp(C[k].s, C[k + 1].s, p / (n + 1)), "local", null, RANK_LOCAL));
          }
          out.push(C[k + 1]);
        }
        // a band offset: its local streets moved along, so they meet the parallel street inside it at T-junctions
        if (j === offBand) {
          for (let k = 1; k + 1 < out.length; k++) {
            const c = out[k];
            if (c.rank !== RANK_LOCAL) continue;
            const to = offF > 0 ? out[k + 1].s : out[k - 1].s, s = c.s + Math.abs(offF) * (to - c.s);
            if (Math.abs(along(out[k - 1].s, s, lm)) < fp.end * 1.2 || Math.abs(along(s, out[k + 1].s, lm)) < fp.end * 1.2) continue;
            out[k] = crossOf(s, "local", null, RANK_LOCAL);
          }
          offsets++;
        }
        band.cross = out;
        prev = out;
      });
      // the lines: the parallel streets cut where the cross streets of the bands either side meet them; each cross
      // street a line across its bands, a piece a band
      sx.bands.forEach((band, j) => {
        if (band.outer) cutsInto(band.outer, [...band.cross.map((c) => c.s), ...(sx.bands[j + 1]?.cross ?? []).map((c) => c.s)]);
        for (const c of band.cross) {
          let l = sx.across.get(c);
          if (!l) { l = newLine(c.kind, c.role, side, "across", c.s); l.cross = c; sx.across.set(c, l); }
          let pLo = band.innerC;
          if (j === 0) { l.meets = meetsAt(c.s); pLo = l.meets === "ends" ? Math.max(frontC, ROAD_HALF + 1) : 0; }
          l.pieces.push({ lo: pLo, hi: band.outer ? band.outerC : band.m1, alive: true, band: j, street: -1 });
        }
      });
      if (!q.road) cutsInto(front, sx.bands[0]?.cross.map((c) => c.s) ?? [q.a, q.b]);
      // the blocks
      sx.bands.forEach((band, j) => {
        for (let k = 0; k + 1 < band.cross.length; k++) {
          const ca = band.cross[k], cb = band.cross[k + 1];
          const sa0 = edgeS(ca, side, band.m0, 1), sa1 = edgeS(ca, side, band.m1, 1), sb0 = edgeS(cb, side, band.m0, -1), sb1 = edgeS(cb, side, band.m1, -1);
          if (along(sa0, sb0, side * band.m0) < 12 || along(sa1, sb1, side * band.m1) < 12) continue;
          const mid = (ca.s + cb.s) / 2, mm = (band.m0 + band.m1) / 2;
          const nb: Raw = { side, run: q, band: j, ca, cb, kind: "built", use: null, dead: false, plain: true, poly: [], tags: [] };
          setQuad(nb, band.m0, band.m1, [{ line: band.inner, at: mid }, { line: sx.across.get(cb)!, at: mm }, band.outer ? { line: band.outer, at: mid } : null, { line: sx.across.get(ca)!, at: mm }]);
          // (a plain block's four corners, as the lots expect; one with bent sides is laid as any other shape)
          if (nb.poly.length > 4) nb.plain = false;
          raws.push(nb);
        }
      });
    }
    if (q.road) cutsInto(q.road, [...new Set([...(q.sides[0].bands[0]?.cross ?? []), ...(q.sides[1].bands[0]?.cross ?? [])].map((c) => c.s)), q.a, q.b]);
  }

  const alive = () => raws.filter((b) => !b.dead);
  const sMin = (b: Raw) => Math.min(...b.poly.map((p) => p[0])), sMax = (b: Raw) => Math.max(...b.poly.map((p) => p[0]));
  const mMin = (b: Raw) => Math.min(...b.poly.map((p) => p[1])), mMax = (b: Raw) => Math.max(...b.poly.map((p) => p[1]));
  const pieceAt = (l: Line, at: number): Piece | undefined => l.pieces.find((p) => at >= p.lo - 1e-6 && at <= p.hi + 1e-6);
  const bandPiece = (l: Line, band: number) => l.pieces.find((p) => p.band === band);
  const killAlong = (l: Line, s0: number, s1: number) => { for (const p of l.pieces) if (p.hi > s0 + 0.01 && p.lo < s1 - 0.01) p.alive = false; };

  // ---- the water: a block it reaches into is cut back to a street along its bank (the bank's farthest over the
  // block's length: a step at each cross street), or goes; the streets over it go, a cross street stops at its bank
  for (const b of raws) {
    yield;
    const band = b.run.sides[sideI(b.side)].bands[b.band];
    const w = waterSpan(b.side, sMin(b) - reachOf(b.ca.kind), sMax(b) + reachOf(b.cb.kind));
    if (!w || w[0] > band.m1 + 2 || w[1] < band.innerC - STREET[band.inner.kind].half - 2) continue;
    const bankC = w[1] + 1 + STREET.bank.half, m0 = bankC + reachOf("bank");
    if (w[0] <= band.m0 + 4 && band.m1 - m0 >= 0.55 * b.run.fp.deep[0]) {
      const bank = newLine("bank", "bank", b.side, "along", bankC);
      bank.pieces.push({ lo: b.ca.s, hi: b.cb.s, alive: true, band: b.band, street: -1 });
      const sx = b.run.sides[sideI(b.side)], mm = (m0 + band.m1) / 2;
      setQuad(b, m0, band.m1, [{ line: bank, at: (b.ca.s + b.cb.s) / 2 }, { line: sx.across.get(b.cb)!, at: mm }, band.outer ? { line: band.outer, at: (b.ca.s + b.cb.s) / 2 } : null, { line: sx.across.get(b.ca)!, at: mm }]);
      b.plain = false;
    } else b.dead = true;
  }
  for (const l of lines) {
    yield;
    if (l.side === 0 || l.axis === "free") continue;
    const half = STREET[l.kind].half;
    for (const p of l.pieces) {
      if (!p.alive) continue;
      if (l.axis === "along") {
        if (l.kind === "bank") continue;
        const w = waterSpan(l.side, p.lo, p.hi);
        if (w && w[0] < l.at + half && w[1] > l.at - half) p.alive = false;
      } else {
        const w = waterSpan(l.side, l.at - half, l.at + half);
        if (!w || w[0] > p.hi || w[1] < p.lo) continue;
        // (a cross street stops at its own bank, the bank streets either side meeting it)
        const from = w[1] + 1 + STREET.bank.half;
        if (w[0] <= p.lo + 4 && p.hi - from > 10) p.lo = from; else p.alive = false;
      }
    }
  }

  // ---- the limits: a block past the reach or another stretch's city is cut back to it, or goes, and the streets past
  // them likewise; past a bend's inside limit (0.7 of its radius) a block is the bend's wedge instead, or the part of it
  // past the limit is: a park, a plaza or a rail yard, run together along its band (the local cross streets between
  // them gone), as far as the reach or another stretch's city
  const wedgeUse = (q: Run, s: number, side: number): string => {
    const rnd = stream(hashKey(r.seed, `grid:${q.key}:wedge:${side}:${Math.round(s / 400)}`));
    let u = rnd();
    for (const [w, k] of q.fp.wedge) { if ((u -= k) < 0) return w; }
    return q.fp.wedge[q.fp.wedge.length - 1][0];
  };
  // (the halfway streets: where another stretch's city comes within reach, an avenue on the line halfway between the
  // two, each city stopping at its pavement, CITY_SEAM out from it. Each is laid by the earlier of the two stretches,
  // and the later one's blocks face that one: its own laid only where the earlier's is not)
  const halfways: { side: -1 | 1; run: Run; s0: number; s1: number; line: Line; own: boolean }[] = [];
  for (const q of runs) for (const side of [-1, 1] as const) {
    const i = sideI(side);
    let cur: P[] = [], own = -1;
    const flush = () => {
      if (cur.length >= 2) {
        const line = newLine("avenue", "halfway", side, "free", 0);
        line.sl = cur.map(([s, m]) => [s, side * m] as P);
        line.pieces.push({ lo: 0, hi: 1, alive: true, band: -1, street: -1 });
        halfways.push({ side, run: q, s0: cur[0][0], s1: cur[cur.length - 1][0], line, own: own === 1 });
      }
      cur = [];
    };
    for (let v = Math.ceil((q.a - lo) / VS); v <= Math.floor((q.b - lo) / VS); v++) {
      const s = lo + v * VS, m = mids[i][v];
      const w = waterSpan(side, s - 6, s + 6);
      const ok = otherV[i][v] === 1 && others[i][v] < reach - 1 && !(w && w[0] < m + STREET.avenue.half && w[1] > m - STREET.avenue.half) && !nearRiver(s, side * m, RIVER_EDGE + STREET.avenue.half);
      if (!ok || (cur.length && ownV[i][v] !== own)) flush();
      if (ok) { cur.push([s, m]); own = ownV[i][v]; }
    }
    flush();
  }
  const halfwayAt = (b: Raw, s: number): Line | null => halfways.find((h) => h.run === b.run && h.side === b.side && s >= h.s0 - VS && s <= h.s1 + VS)?.line ?? null;
  /** a block cut back to how far its side may go: straight at the reach, else along the curve short of the halfway
   *  street (or a bend's own far side), bent through points on it; a shallow built block then the bend's wedge. False
   *  if too little of it is left */
  const cutToLimit = (b: Raw): boolean => {
    const side = b.side, s0 = sMin(b), s1 = sMax(b), m0 = mMin(b), deep0 = b.run.fp.deep[0];
    let hMin = Infinity;
    for (let s = s0; ; s += VS / 2) { hMin = Math.min(hMin, hOf(side, Math.min(s, s1))); if (s >= s1) break; }
    if (mMax(b) <= hMin + 0.01) return true;
    const gm = gOf((s0 + s1) / 2, side * (m0 + mMax(b)) / 2);
    const halfway = otherAt(side, (s0 + s1) / 2) ? halfwayAt(b, (s0 + s1) / 2) : null;
    const tag: Tag | null = halfway ? { line: halfway, at: 0 } : null;
    let poly: P[], tags: (Tag | null)[];
    if (hMin >= reach - 1) {
      // (the reach: cut straight; too shallow a block goes)
      if (hMin - m0 < Math.max(15, 0.4 * deep0)) return false;
      ({ poly, tags } = clipHalf(b.poly, b.tags, 0, 1, hMin, null as Tag | null));
    } else {
      // (the outline in steps, so that the curve is seen where it dips between corners)
      const dense: P[] = [], dtags: (Tag | null)[] = [];
      for (let k = 0; k < b.poly.length; k++) {
        const a = b.poly[k], c = b.poly[(k + 1) % b.poly.length], n = Math.max(1, Math.ceil(Math.abs(c[0] - a[0]) / (VS / 2)));
        for (let j = 0; j < n; j++) { dense.push([lerp(a[0], c[0], j / n), lerp(a[1], c[1], j / n)]); dtags.push(b.tags[k]); }
      }
      const fn = (p: P) => p[1] - hOf(side, p[0]);
      let flips = 0;
      for (let k = 0; k < dense.length; k++) if ((fn(dense[k]) <= 0) !== (fn(dense[(k + 1) % dense.length]) <= 0)) flips++;
      if (flips > 2) {
        // (the curve dips right through the block: cut straight at its least)
        if (hMin - m0 < 15) return false;
        ({ poly, tags } = clipHalf(b.poly, b.tags, 0, 1, hMin, tag));
      } else {
        const cutTag: Tag = tag ?? { line: b.run.sides[0].front, at: NaN };
        ({ poly, tags } = clipFn(dense, dtags, fn, cutTag));
        const e = tags.indexOf(cutTag);
        if (e >= 0) {
          // (the cut bent through the curve between where it crosses the outline)
          const a = poly[e], c = poly[(e + 1) % poly.length], ss: number[] = [];
          for (let s = Math.ceil(Math.min(a[0], c[0]) / (VS / 2)) * (VS / 2); s < Math.max(a[0], c[0]) - 0.5; s += VS / 2) if (s > Math.min(a[0], c[0]) + 0.5) ss.push(s);
          if (c[0] < a[0]) ss.reverse();
          const extra = ss.map((s) => [s, hOf(side, s)] as P);
          poly = [...poly.slice(0, e + 1), ...extra, ...poly.slice(e + 1)];
          tags = [...tags.slice(0, e + 1), ...extra.map(() => cutTag), ...tags.slice(e + 1)];
        }
        ({ poly, tags } = thinRuns(poly, tags, gm, 0.5));
        tags = tags.map((x) => (x === cutTag ? tag : x));
      }
    }
    if (poly.length < 3) return false;
    const ar = Math.abs(area(poly.map(([s, m]) => [s * gm, m] as P))), depth = ar / Math.max(1, (s1 - s0) * gm);
    if (depth < 15 || ar < 300) return false;
    b.poly = poly; b.tags = tags; b.plain = false;
    // (a shallow block left by another stretch's city: the bend's wedge, a park or a plaza up to the street between)
    if (b.kind === "built" && hMin < reach - 1 && depth < 0.4 * deep0) { b.kind = "wedge"; b.use = wedgeUse(b.run, (s0 + s1) / 2, side); }
    return true;
  };
  for (const b of alive()) {
    yield;
    if (!cutToLimit(b)) { b.dead = true; continue; }
    if (b.kind === "wedge") continue;
    const s0 = sMin(b), s1 = sMax(b), m0 = mMin(b), m1 = mMax(b);
    const soft = minOf(bendL[sideI(b.side)], s0, s1), deep0 = b.run.fp.deep[0];
    if (soft >= m1) continue;
    const use = wedgeUse(b.run, (s0 + s1) / 2, b.side);
    if (soft - m0 >= 0.5 * deep0 && m1 - soft >= 15) {
      // (the block up to the limit, the wedge past it)
      const out = clipHalf(b.poly, b.tags, 0, -1, -(soft + 2), null as Tag | null), inn = clipHalf(b.poly, b.tags, 0, 1, soft - 2, null as Tag | null);
      if (out.poly.length >= 3) raws.push({ ...b, poly: out.poly, tags: out.tags, kind: "wedge", use, plain: false });
      b.poly = inn.poly; b.tags = inn.tags; b.plain = false;
    } else { b.kind = "wedge"; b.use = use; b.plain = false; }
  }
  // (a wedge's blocks along a band run together: the local cross streets between them go)
  for (const q of runs) for (const sx of q.sides) for (let j = 0; j < sx.bands.length; j++) {
    const row = raws.filter((b) => !b.dead && b.kind === "wedge" && b.run === q && b.side === sx.side && b.band === j).sort((a, b) => a.ca.s - b.ca.s);
    for (let k = 0; k + 1 < row.length; k++) {
      const a = row[k], b = row[k + 1];
      if (a.cb !== b.ca || a.cb.rank !== RANK_LOCAL) continue;
      const m0 = Math.max(mMin(a), mMin(b)), m1 = Math.max(mMax(a), mMax(b));
      const nb: Raw = { ...a, cb: b.cb, plain: false };
      const mid = (nb.ca.s + nb.cb.s) / 2, mm = (m0 + m1) / 2;
      setQuad(nb, m0, m1, [m0 > sx.bands[j].m0 + 1 ? null : { line: sx.bands[j].inner, at: mid }, { line: sx.across.get(nb.cb)!, at: mm }, null, { line: sx.across.get(nb.ca)!, at: mm }]);
      if (!cutToLimit(nb)) continue;
      nb.kind = "wedge";
      const p = bandPiece(sx.across.get(a.cb)!, j);
      if (p) p.alive = false;
      a.dead = b.dead = true;
      raws.push(nb);
      row[k + 1] = nb;
    }
  }
  for (const l of lines) {
    yield;
    if (l.side === 0 || l.axis === "free") continue;
    const half = STREET[l.kind].half;
    // (how far out a street may run at s: on to the halfway street's middle, or short of the reach)
    const ok = (s: number, at: number) => (otherAt(l.side, s) ? mOf(l.side, s) >= at : hOf(l.side, s) >= at + half);
    for (const p of l.pieces) {
      if (!p.alive) continue;
      if (l.axis === "along") {
        // (the longest part of it inside the city, its ends found between the steps)
        const edge = (inS: number, outS: number) => { for (let k = 0; k < 20; k++) { const m = (inS + outS) / 2; if (ok(m, l.at)) inS = m; else outS = m; } return inS; };
        let best: [number, number] | null = null, from: number | null = null;
        const N = Math.max(2, Math.ceil((p.hi - p.lo) / 4)), sAt = (k: number) => lerp(p.lo, p.hi, k / N);
        for (let k = 0; k <= N; k++) {
          const good = ok(sAt(k), l.at);
          if (good && from === null) from = k === 0 ? p.lo : edge(sAt(k), sAt(k - 1));
          if ((!good || k === N) && from !== null) {
            const to = good ? p.hi : edge(sAt(k - 1), sAt(k));
            if (!best || to - from > best[1] - best[0]) best = [from, to];
            from = null;
          }
        }
        if (!best || best[1] - best[0] < 10) p.alive = false;
        else { p.lo = best[0]; p.hi = best[1]; }
      } else {
        const lim = otherAt(l.side, l.at) ? mOf(l.side, l.at) : hOf(l.side, l.at);
        if (p.hi > lim) { p.hi = lim; if (p.hi - p.lo < 10) p.alive = false; }
      }
    }
  }
  // (inside a bend the cross streets run together towards its centre: where two meet, the lesser (the shorter of two
  // alike) ends there, at the other's kerb. Square to the road at their own places, each a straight line: the room
  // between them, along(a, b, lat), falls off with the distance out, to the carriageways' halves where they touch)
  const crossStop = (l: Line, m: number) => {
    for (const p of l.pieces) {
      if (!p.alive || p.hi <= m) continue;
      p.hi = m;
      if (p.hi - p.lo < 10) p.alive = false;
    }
  };
  const reachHi = (l: Line) => Math.max(-Infinity, ...l.pieces.filter((p) => p.alive).map((p) => p.hi));
  for (const side of [-1, 1] as const) {
    const xs = lines.filter((l) => l.axis === "across" && l.side === side && l.pieces.some((p) => p.alive)).sort((a, b) => a.at - b.at);
    const meets: { a: Line; b: Line; m: number }[] = [];
    for (let i = 0; i < xs.length; i++) {
      for (let k = i + 1; k < xs.length && xs[k].at - xs[i].at < 800; k++) {
        const a = xs[i], b = xs[k], ds = b.at - a.at, dh = side * (headingAt(r, b.at) - headingAt(r, a.at));
        if (ds < 1 || dh <= 1e-6) continue;
        const m = (ds - STREET[a.kind].half - STREET[b.kind].half) / dh;
        if (m < Math.min(reachHi(a), reachHi(b))) meets.push({ a, b, m: Math.max(0, m) });
      }
    }
    meets.sort((x, y) => x.m - y.m);
    for (const { a, b, m } of meets) {
      if (reachHi(a) <= m || reachHi(b) <= m) continue;
      const ra = a.cross?.rank ?? 0, rb = b.cross?.rank ?? 0;
      crossStop(ra < rb || (ra === rb && reachHi(a) < reachHi(b)) ? a : b, m);
    }
  }

  // ---- the tunnels: each a solid block of the grid across the road, from its front blocks' far edge on one side to
  // the other's (its walls 37 m out where the side has no grid); the front blocks, the road's street and the cross
  // streets under it go
  const tunnelBlocks: { s0: number; s1: number; out: [number, number] }[] = [];
  for (const [ta, tb] of tunnels) {
    const out: [number, number] = [37.3, 37.3];
    for (const q of runs) {
      if (q.b <= ta || q.a >= tb) continue;
      for (const sx of q.sides) {
        const band = sx.bands[0];
        if (band) out[sideI(sx.side)] = band.m1;
        killAlong(sx.front, ta, tb);
        for (const [c, l] of sx.across) if (c.s > ta - 1 && c.s < tb + 1) { const p = bandPiece(l, 0); if (p) p.alive = false; }
      }
    }
    for (const b of raws) if (b.band === 0 && sMax(b) > ta - 1 && sMin(b) < tb + 1) b.dead = true;
    tunnelBlocks.push({ s0: ta, s1: tb, out });
    // (and any other street along under it, a bank's: cut back to its ends)
    for (const l of lines) {
      if (l.axis !== "along" || l.side === 0 || l.at - STREET[l.kind].half >= out[sideI(l.side)]) continue;
      for (const p of l.pieces) {
        if (!p.alive || p.hi <= ta || p.lo >= tb) continue;
        if (p.lo < ta && p.hi > tb) { if (ta - p.lo >= p.hi - tb) p.hi = ta; else p.lo = tb; }
        else if (p.lo < ta) p.hi = ta;
        else if (p.hi > tb) p.lo = tb;
        else p.alive = false;
        if (p.hi - p.lo < 10) p.alive = false;
      }
    }
  }

  // ---- the bridge's open water either side (landmarks-plan.ts: no building within 130 m of its road): its blocks
  // parks by the river; the port on a bay's far bank (shore.ts): its blocks the port's
  const lm = world.landmarks;
  if (lm.bridge) {
    const a = lm.bridge.a0 - 51, z = lm.bridge.b1 + 51;
    for (const b of alive()) if (sMax(b) > a && sMin(b) < z && mMin(b) < 135) { b.kind = "park"; b.use = "riverside"; }
  }
  const worldOf = (side: number, poly: P[]): P[] => poly.map(([s, m]) => toWorld(s, side * m));
  const boxPoly = (k: KeepOut, grow = 0): P[] => {
    const fx = Math.sin(k.heading), fz = -Math.cos(k.heading), rx = -fz, rz = fx, hx = k.hx + grow, hz = k.hz + grow;
    return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, c]) => [k.x + rx * hx * a + fx * hz * c, k.z + rz * hx * a + fz * hz * c] as P);
  };
  const blockWorld = new Map<Raw, P[]>();
  const wpoly = (b: Raw) => { let w = blockWorld.get(b); if (!w) { w = worldOf(b.side, b.poly); blockWorld.set(b, w); } return w; };
  const touches = (b: Raw, box: P[]) => overlaps(wpoly(b), box, 0.5);
  for (const k of world.keep) {
    const box = boxPoly(k);
    for (const b of alive()) if (b.kind !== "port" && touches(b, box)) { b.kind = "port"; b.use = "port"; }
  }

  // ---- the landmarks take whole blocks: the blocks under one merged with the streets between them into one block,
  // from a cross street every band it covers shares to another (those that cannot be merged go)
  /** the blocks of a side of a run in bands j0..j1 between cross streets ca and cb merged into one, its streets gone */
  const merge = (q: Run, side: -1 | 1, j0: number, j1: number, ca: Cross, cb: Cross, kind: BlockKind, use: string | null): Raw | null => {
    const sx = q.sides[sideI(side)];
    const inside = raws.filter((b) => !b.dead && b.run === q && b.side === side && b.band >= j0 && b.band <= j1 && b.ca.s >= ca.s - 1e-6 && b.cb.s <= cb.s + 1e-6);
    if (!inside.length) return null;
    const m0 = Math.max(...inside.filter((b) => b.band === j0).map(mMin), sx.bands[j0].m0);
    const m1 = Math.min(...inside.filter((b) => b.band === j1).map(mMax));
    if (!isFinite(m1) || m1 - m0 < 20) return null;
    for (const b of inside) b.dead = true;
    for (let j = j0; j <= j1; j++) {
      for (const c of sx.bands[j].cross) if (c.s > ca.s + 1e-6 && c.s < cb.s - 1e-6) { const p = bandPiece(sx.across.get(c)!, j); if (p) p.alive = false; }
      if (j < j1 && sx.bands[j].outer) killAlong(sx.bands[j].outer!, ca.s, cb.s);
    }
    const nb: Raw = { side, run: q, band: j0, ca, cb, kind, use, dead: false, plain: false, poly: [], tags: [] };
    const mid = (ca.s + cb.s) / 2, mm = (m0 + m1) / 2;
    const outer = sx.bands[j1].outer;
    setQuad(nb, m0, m1, [{ line: inside.find((b) => b.band === j0)?.tags[0]?.line ?? sx.bands[j0].inner, at: mid }, { line: sx.across.get(cb)!, at: mm }, outer && m1 >= sx.bands[j1].m1 - 0.5 ? { line: outer, at: mid } : null, { line: sx.across.get(ca)!, at: mm }]);
    // (cut back again as its blocks were: a quad from its cross streets would cross the halfway street)
    if (!cutToLimit(nb)) nb.dead = true;
    raws.push(nb);
    return nb;
  };
  // (the blocks within 20 m of a landmark's lot merged, so that the merged block holds all of it: its lot, as the city's
  // keep-out box, is not laid on the grid; a landmark the merged block cannot hold leaves its blocks empty)
  const landmarkBoxes: { box: P[]; foot: P[]; use: string }[] = [];
  if (lm.tower) {
    const k = { x: lm.tower.x, z: lm.tower.z, heading: -lm.tower.rot, hx: lm.tower.w / 2, hz: lm.tower.w / 2 };
    landmarkBoxes.push({ box: boxPoly(k, 30), foot: boxPoly(k, 2), use: "tower" });
  }
  if (lm.stadium) {
    const k = { x: lm.stadium.x, z: lm.stadium.z, heading: lm.stadium.heading, hx: lm.stadium.wide / 2, hz: lm.stadium.long / 2 };
    landmarkBoxes.push({ box: boxPoly(k, 34), foot: boxPoly(k, 2), use: "stadium" });
  }
  for (const { box, foot, use } of landmarkBoxes) {
    const under = alive().filter((b) => b.kind !== "tunnel" && touches(b, box));
    const groups = new Map<string, Raw[]>();
    for (const b of under) { const k = `${b.run.key}:${b.side}`; const g = groups.get(k) ?? []; g.push(b); groups.set(k, g); }
    for (const g of groups.values()) {
      if (!g.some((b) => overlaps(wpoly(b), foot, 0.5))) continue;
      const q = g[0].run, side = g[0].side, sx = q.sides[sideI(side)];
      const j0 = Math.min(...g.map((b) => b.band)), j1 = Math.max(...g.map((b) => b.band));
      // the cross streets every band from j0 to j1 has: the nearest at or before the blocks' start and after their end
      const shared = sx.bands[j0].cross.filter((c) => sx.bands.slice(j0, j1 + 1).every((bd) => bd.cross.includes(c)));
      const s0 = Math.min(...g.map((b) => b.ca.s)), s1 = Math.max(...g.map((b) => b.cb.s));
      const ca = [...shared].reverse().find((c) => c.s <= s0 + 1e-6), cb = shared.find((c) => c.s >= s1 - 1e-6);
      const nb = ca && cb ? merge(q, side, j0, j1, ca, cb, "landmark", use) : null;
      if (!nb) { for (const b of g) if (overlaps(wpoly(b), foot, 0.5)) b.dead = true; continue; }
      if (foot.some(([x, z]) => !inPoly(wpoly(nb), x, z))) nb.dead = true;
    }
  }

  // ---- superblocks: now and then two blocks (or four) and the street between them one block: a park, a campus, a
  // yard (never the front blocks, never across an avenue or a forced street)
  let superblocks = 0;
  for (const q of runs) {
    yield;
    const rnd = stream(hashKey(r.seed, `grid:${q.key}:super`));
    for (const sx of q.sides) {
      for (let j = 1; j < sx.bands.length; j++) {
        const row = raws.filter((b) => !b.dead && b.plain && b.kind === "built" && b.run === q && b.side === sx.side && b.band === j).sort((a, b) => a.ca.s - b.ca.s);
        for (let k = 0; k + 1 < row.length; k++) {
          const a = row[k], b = row[k + 1];
          if (a.dead || b.dead || a.cb !== b.ca || a.cb.rank !== RANK_LOCAL || rnd() >= q.fp.superblock) continue;
          // (four, now and then: the band beyond has the same three cross streets and a local street between)
          const up = j + 1 < sx.bands.length && sx.bands[j].outerKind === "local" && rnd() < 0.35 ? raws.filter((x) => !x.dead && x.plain && x.kind === "built" && x.run === q && x.side === sx.side && x.band === j + 1 && (x.ca === a.ca || x.cb === b.cb)) : [];
          const four = up.length === 2 && up[0].cb === up[1].ca && up[0].cb === a.cb;
          const use = q.fp.uses[Math.floor(rnd() * q.fp.uses.length)];
          if (merge(q, sx.side, j, four ? j + 1 : j, a.ca, b.cb, "super", use)) superblocks++;
          k++;
        }
      }
    }
  }

  // ---- the diagonals: each turned crossing deck's avenue from the road out, both sides; and now and then on a side
  // of a long stretch a diagonal avenue from the first parallel street out, 34 to 54 degrees from square. Each a
  // straight line in the world, ending at a parallel street before it would leave its stretch, reach a limit, the
  // water, a landmark, a tunnel's block or the port; the blocks it crosses cut either side of it (a piece too small a
  // plaza where it meets the others)
  // (the streets, laid at the end from the lines' living pieces; the river's bank streets before them, straight in the
  // world: a street may be given its points there)
  const streets: Street[] = [];
  const addStreet = (l: Line, sl: P[], meets: Meets | null, pts?: P[]): number => {
    const id = streets.length;
    streets.push({ id, kind: l.kind, role: l.role, half: STREET[l.kind].half, walk: STREET[l.kind].walk, side: l.side, axis: l.axis, sl, pts: pts ?? sl.map(([s, lat]) => toWorld(s, lat)), meets });
    return id;
  };
  const diagonals: { runs: Set<Run>; side: -1 | 1; line: Line; sm: P[]; o: P; dir: P }[] = [];
  const forbidOf = new Map<string, Raw[]>();
  const forbid = (q: Run, side: number) => {
    const k = `${q.key}:${side}`;
    let f = forbidOf.get(k);
    if (!f) forbidOf.set(k, (f = alive().filter((b) => b.run === q && b.side === side && (b.kind === "landmark" || b.kind === "port"))));
    return f;
  };
  const runOf = (s: number, margin: number) => runs.find((q) => s >= q.a + margin && s <= q.b - margin) ?? null;
  /** a diagonal's line out from (x0, z0) along (dx, dz) on a side, from `mStart` m out: within its run (a crossing's
   *  in any run, its deck over them all), cut back to the last parallel street it crosses, but never short of `keep`
   *  m out (a crossing's deck: its avenue goes as far as its deck at the least) */
  const march = (q0: Run, side: -1 | 1, x0: number, z0: number, dx: number, dz: number, guess: number, mStart: number, keep: number): { sm: P[]; runs: Set<Run> } | null => {
    const half = STREET.avenue.half + STREET.avenue.walk;
    const pts: P[] = [], qs: Run[] = [];
    let s = guess;
    for (let u = 0; u <= 2.2 * reach; u += 8) {
      const f = frameOf(r, x0 + dx * u, z0 + dz * u, s);
      s = f.s;
      const m = side * f.lat;
      if (m < mStart - 1) { if (pts.length) break; continue; }
      const q = keep > 0 ? runOf(s, 0) : s >= q0.a + half && s <= q0.b - half ? q0 : null;
      if (!q || m > limAt(side, s) - 4) break;
      const w = waterSpan(side, s - half, s + half);
      if (w && w[0] < m + half && w[1] > m - half) break;
      if (inRiver(W.river, x0 + dx * u, z0 + dz * u, RIVER_EDGE + half)) break;
      if (tunnels.some(([ta, tb]) => s > ta - half && s < tb + half && m < (q.sides[sideI(side)].bands[0]?.m1 ?? 40) + half)) break;
      // (nor its carriageway over a landmark's or the port's block: since the crossing decks turn as a diagonal does,
      // 34 to 51 degrees, one may pass a landmark's block close by; 2026-12-18)
      if (forbid(q, side).some((b) => inPoly(b.poly, s, m) || nearOutline(b.poly, s, m, STREET.avenue.half + 1))) break;
      pts.push([s, m]); qs.push(q);
    }
    // (only as far as it goes away from the road: where the road bends round to meet it again, its end was at the road
    // itself, nothing of it left to cut, and the whole drive failed to start: five of the library's 70 songs, "Faded" the
    // first noticed; 2026-12-19)
    let far = 0;
    for (let k = 1; k < pts.length; k++) if (pts[k][1] > pts[far][1]) far = k;
    pts.length = qs.length = Math.min(pts.length, far + 1);
    if (pts.length < 2) return null;
    // (cut back to the last parallel street it crosses: it ends at a street)
    const top = pts[pts.length - 1][1];
    const sx = qs[qs.length - 1].sides[sideI(side)];
    const ends = sx.bands.filter((bd) => bd.outer && bd.outerC <= top - 2 && bd.outerC > mStart + 10).map((bd) => bd.outerC);
    let endM = ends.length ? Math.max(...ends) : -Infinity;
    if (endM < Math.min(keep, top)) endM = top;
    if (!isFinite(endM)) return null;
    const out: P[] = [], used = new Set<Run>();
    for (let k = 0; k < pts.length; k++) {
      used.add(qs[k]);
      if (pts[k][1] <= endM) { out.push(pts[k]); continue; }
      const p = pts[k - 1], c = pts[k], f = (endM - p[1]) / (c[1] - p[1]);
      out.push([lerp(p[0], c[0], f), endM]);
      break;
    }
    return out.length >= 2 ? { sm: out, runs: used } : null;
  };
  for (const c of world.crossings) {
    if (Math.abs(c.turn) <= 0.02) continue;
    const q = runOf(c.s, 30);
    if (!q) continue;
    const f = frameAt(r, c.s);
    const dx = Math.cos(c.turn) * f.rx + Math.sin(c.turn) * f.fx, dz = Math.cos(c.turn) * f.rz + Math.sin(c.turn) * f.fz;
    for (const side of [-1, 1] as const) {
      const d = march(q, side, f.x, f.z, side * dx, side * dz, c.s, 0, (c.length / 2) * Math.cos(c.turn) + 10);
      if (d) diagonals.push({ runs: d.runs, side, line: newLine("avenue", "deck", side, "free", 0), sm: d.sm, o: [f.x, f.z], dir: [side * dx, side * dz] });
    }
  }
  for (const q of runs) {
    yield;
    if (q.b - q.a < 700) continue;
    const rnd = stream(hashKey(r.seed, `grid:${q.key}:diagonal`));
    for (const sx of q.sides) {
      if (rnd() >= q.fp.diagonal || sx.bands.length < 3) continue;
      const s0 = lerp(q.a, q.b, 0.25 + 0.5 * rnd()), th = (0.6 + 0.35 * rnd()) * (rnd() < 0.5 ? -1 : 1);
      const m0 = sx.bands[0].outerC;
      const [x0, z0] = toWorld(s0, sx.side * m0);
      const f = frameAt(r, s0);
      const dx = Math.cos(th) * sx.side * f.rx + Math.sin(th) * f.fx, dz = Math.cos(th) * sx.side * f.rz + Math.sin(th) * f.fz;
      const d = march(q, sx.side, x0, z0, dx, dz, s0, m0, 0);
      if (d && d.sm[d.sm.length - 1][1] - m0 > 2 * q.fp.deep[0]) diagonals.push({ runs: d.runs, side: sx.side, line: newLine("avenue", "diagonal", sx.side, "free", 0), sm: d.sm, o: [x0, z0], dir: [dx, dz] });
    }
  }
  /** a block's outline cut by a line straight in the world, a curve in (s, m): the part where fn <= 0, the cut's edge
   *  tagged `tag` (a tag of its own: found again by it), straight from where it crosses the block's edges and bent
   *  through points on it, as many as keep each piece of it within half a metre of the line. `gm`: how a metre of road
   *  runs at the block's middle */
  const cutAlong = (poly: P[], tags: (Tag | null)[], gm: number, fn: (p: P) => number, tag: Tag) => {
    const piece = clipFn(poly, tags, fn, tag);
    const e = piece.tags.indexOf(tag);
    if (e < 0 || piece.poly.length < 3) return piece;
    const a = piece.poly[e], c = piece.poly[(e + 1) % piece.poly.length];
    const dX = (c[0] - a[0]) * gm, dY = c[1] - a[1], cl = Math.hypot(dX, dY);
    if (cl < 1) return piece;
    // (the normal to the cut in the block's metres, as a step in (s, m) a metre long)
    const ns = -dY / cl / gm, nm = dX / cl;
    const onCurve = (q: P, span: number): P => {
      let lo = -span, hi = span, flo = fn([q[0] + ns * lo, q[1] + nm * lo]);
      if ((flo <= 0) === (fn([q[0] + ns * hi, q[1] + nm * hi]) <= 0)) return q;
      for (let k = 0; k < 40 && hi - lo > 1e-3; k++) {
        const m = (lo + hi) / 2, fm = fn([q[0] + ns * m, q[1] + nm * m]);
        if ((fm <= 0) === (flo <= 0)) { lo = m; flo = fm; } else hi = m;
      }
      const m = (lo + hi) / 2;
      return [q[0] + ns * m, q[1] + nm * m];
    };
    const mid = onCurve([(a[0] + c[0]) / 2, (a[1] + c[1]) / 2], 0.2 * cl + 2);
    const bulge = Math.hypot((mid[0] - (a[0] + c[0]) / 2) * gm, mid[1] - (a[1] + c[1]) / 2);
    if (bulge < 0.5) return piece;
    const K = Math.ceil(Math.sqrt(bulge / 0.5)), span = 1.5 * bulge + 2;
    const extra: P[] = [];
    for (let k = 1; k < K; k++) extra.push(onCurve([lerp(a[0], c[0], k / K), lerp(a[1], c[1], k / K)], span));
    return { poly: [...piece.poly.slice(0, e + 1), ...extra, ...piece.poly.slice(e + 1)], tags: [...piece.tags.slice(0, e + 1), ...extra.map(() => tag), ...piece.tags.slice(e + 1)] };
  };
  /** a block's pieces after its cuts, as blocks: too small a piece goes, a built block's small piece a plaza */
  const keepPieces = (b: Raw, pieces: { poly: P[]; tags: (Tag | null)[] }[], sr: number, gm: number) => {
    b.dead = true;
    for (const piece of pieces) {
      if (piece.poly.length < 3) continue;
      const lp = piece.poly.map(([s, m]) => [(s - sr) * gm, m] as P);
      const ar = Math.abs(area(lp));
      if (ar < 150) continue;
      const nb: Raw = { ...b, poly: piece.poly, tags: piece.tags, dead: false, plain: false };
      if (b.kind === "built" && (ar < 0.3 * b.run.fp.along[0] * b.run.fp.deep[0] || minWidth(lp) < 0.35 * b.run.fp.deep[0])) { nb.kind = "plaza"; nb.use = "plaza"; }
      raws.push(nb);
    }
  };
  for (const d of diagonals) {
    yield;
    d.line.sl = d.sm.map(([s, m]) => [s, d.side * m]);
    d.line.pieces.push({ lo: 0, hi: 1, alive: true, band: -1, street: -1 });
    const W2 = STREET.avenue.half + STREET.avenue.walk;
    const dm0 = d.sm[0][1], dm1 = d.sm[d.sm.length - 1][1];
    // (a point's signed distance from the avenue's middle line, a straight line in the world)
    const dl = Math.hypot(d.dir[0], d.dir[1]), nx = -d.dir[1] / dl, nz = d.dir[0] / dl;
    const sd = (b: Raw) => (p: P): number => { const [x, z] = toWorld(p[0], b.side * p[1]); return (x - d.o[0]) * nx + (z - d.o[1]) * nz; };
    const sLo = Math.min(...d.sm.map((p) => p[0])) - 60, sHi = Math.max(...d.sm.map((p) => p[0])) + 60;
    for (const b of alive()) {
      if (!d.runs.has(b.run) || b.side !== d.side || b.kind === "landmark" || b.kind === "port") continue;
      const bm0 = mMin(b), bm1 = mMax(b);
      if (bm1 < dm0 || bm0 > dm1 || sMax(b) < sLo || sMin(b) > sHi) continue;
      const f = sd(b), ds = b.poly.map(f);
      if (ds.every((v) => v > W2) || ds.every((v) => v < -W2)) continue;
      const tag: Tag = { line: d.line, at: 0 };
      // (a piece's size in the block's own metres: s scaled by how a metre of road runs at its middle)
      const sr = (sMin(b) + sMax(b)) / 2, gm = gOf(sr, b.side * (bm0 + bm1) / 2);
      // (either side of it: where the distance is at most -W2, and at least W2)
      keepPieces(b, [cutAlong(b.poly, b.tags, gm, (p) => f(p) + W2, tag), cutAlong(b.poly, b.tags, gm, (p) => W2 - f(p), tag)], sr, gm);
    }
  }

  // ---- the river (landmarks-plan.ts: a straight course of one width, its banks straight lines in the world, out to its
  // ends each side): a block it reaches into is cut along its bank, as along the halfway streets, RIVER_EDGE from the
  // water (a street along each bank between), or past its end; the streets stop at its bank streets
  const rv = W.river;
  if (rv) {
    const tA = rv.t0 - RIVER_BANK, tB = rv.t1 + RIVER_BANK, eA = rv.t0 - RIVER_EDGE, eB = rv.t1 + RIVER_EDGE;
    const uL = -rv.end[0] - 6, uR = rv.end[1] + 6;
    // the bank streets: one along each bank each side of the road (its half: -1 the left, 1 the right of the river's
    // origin), each a line of its own, laid once the blocks are cut (below)
    const banks = new Map<string, { line: Line; tag: Tag; half: -1 | 1; t: number; far: number }>();
    const bankOf = (half: -1 | 1, a: boolean) => {
      const key = `${half}:${a ? "a" : "b"}`;
      let bk = banks.get(key);
      if (!bk) {
        const line = newLine("bank", "bank", half, "free", 0);
        line.pieces.push({ lo: 0, hi: 1, alive: true, band: -1, street: -1 });
        bk = { line, tag: { line, at: 0 }, half, t: a ? tA : tB, far: 0 };
        banks.set(key, bk);
      }
      return bk;
    };
    // (the cuts past its ends: each a tag of its own, then none)
    const endTags = new Set<Tag>(), endTag = (): Tag => { const t: Tag = { line: lines[0], at: NaN }; endTags.add(t); return t; };
    for (const b of alive()) {
      if (b.kind === "landmark") continue;
      const tu = (p: P) => { const [x, z] = toWorld(p[0], b.side * p[1]); return riverTU(rv, x, z); };
      const pts = b.poly.map(tu);
      if (pts.every((q) => q.t <= eA + 2) || pts.every((q) => q.t >= eB - 2) || pts.every((q) => q.u >= uR + 2) || pts.every((q) => q.u <= uL - 2)) continue;
      // (the block's own metres, as the diagonals')
      const sr = (sMin(b) + sMax(b)) / 2, gm = gOf(sr, b.side * (mMin(b) + mMax(b)) / 2);
      const uMid = pts.reduce((a, q) => a + q.u, 0) / pts.length, half: -1 | 1 = uMid < 0 ? -1 : 1;
      const A = bankOf(half, true), B = bankOf(half, false);
      const pieces = [cutAlong(b.poly, b.tags, gm, (p) => tu(p).t - eA, A.tag), cutAlong(b.poly, b.tags, gm, (p) => eB - tu(p).t, B.tag)];
      // (past the river's end, between its banks' lines: its ends' cuts no street's)
      for (const fn of [(p: P) => uR - tu(p).u, (p: P) => tu(p).u - uL]) {
        let piece = cutAlong(b.poly, b.tags, gm, fn, endTag());
        piece = cutAlong(piece.poly, piece.tags, gm, (p) => eA - tu(p).t, endTag());
        piece = cutAlong(piece.poly, piece.tags, gm, (p) => tu(p).t - eB, endTag());
        pieces.push({ poly: piece.poly, tags: piece.tags.map((t) => (t && endTags.has(t) ? null : t)) });
      }
      keepPieces(b, pieces, sr, gm);
    }
    // the streets over the river go, or stop at its bank streets: each piece's longest part off it (a cross street from
    // the road to its bank street, a parallel street to it), its ends found between the 4 m steps
    const zone = (p: P, pad = 0) => { const [x, z] = p, q = riverTU(rv, x, z); return q.t > tA - pad && q.t < tB + pad && q.u > uL - pad && q.u < uR + pad; };
    for (const l of lines) {
      if (l.side === 0 || l.axis === "free") continue;
      const at = (v: number): P => (l.axis === "along" ? toWorld(v, l.side * l.at) : toWorld(l.at, l.side * v));
      for (const p of l.pieces) {
        if (!p.alive) continue;
        // (first a look every 20 m at most against the zone 60 m wider: a piece nowhere near it is left as it is. On a
        // bend's outside 20 m along the road is at most about 50 m in the world, so no 4 m step between falls in it)
        const C = Math.max(1, Math.ceil((p.hi - p.lo) / 20));
        let close = false;
        for (let k = 0; k <= C && !close; k++) close = zone(at(lerp(p.lo, p.hi, k / C)), 60);
        if (!close) continue;
        const N =Math.max(2, Math.ceil((p.hi - p.lo) / 4)), vAt = (k: number) => lerp(p.lo, p.hi, k / N);
        const off = Array.from({ length: N + 1 }, (_, k) => !zone(at(vAt(k))));
        if (off.every(Boolean)) continue;
        const edge = (inV: number, outV: number) => { for (let k = 0; k < 20; k++) { const m = (inV + outV) / 2; if (!zone(at(m))) inV = m; else outV = m; } return inV; };
        let best: [number, number] | null = null, from: number | null = null;
        for (let k = 0; k <= N; k++) {
          if (off[k] && from === null) from = k === 0 ? p.lo : edge(vAt(k), vAt(k - 1));
          if ((!off[k] || k === N) && from !== null) {
            const to = off[k] ? p.hi : edge(vAt(k - 1), vAt(k));
            if (!best || to - from > best[1] - best[0]) best = [from, to];
            from = null;
          }
        }
        if (!best || best[1] - best[0] < 10) p.alive = false;
        else { p.lo = best[0]; p.hi = best[1]; }
      }
    }
    // how far out each bank street runs: past the last block along it
    for (const b of alive()) {
      b.tags.forEach((t, k) => {
        if (!t || t.line.role !== "bank" || t.line.axis !== "free") return;
        const bk = [...banks.values()].find((x) => x.tag === t);
        if (!bk) return;
        for (const p of [b.poly[k], b.poly[(k + 1) % b.poly.length]]) {
          const [x, z] = toWorld(p[0], b.side * p[1]);
          bk.far = Math.max(bk.far, bk.half * riverTU(rv, x, z).u);
        }
      });
    }
    // each laid from the road (where its middle line crosses the road's: across under the deck or at grade, else from
    // the road's kerb) out to there and 10 m on
    for (const bk of banks.values()) {
      if (bk.far <= 0) continue;
      const a = bk.t < rv.t0;
      let lo = a ? rv.s0 - 300 : rv.s1, hi = a ? rv.s0 : rv.s1 + 300;
      const tAt = (s: number) => { const f = frameAt(r, s); return riverTU(rv, f.x, f.z); };
      for (let k = 0; k < 40; k++) { const m = (lo + hi) / 2; if (tAt(m).t < bk.t) lo = m; else hi = m; }
      const sx = (lo + hi) / 2, meets = meetsAt(sx), u0 = tAt(sx).u + bk.half * (meets === "ends" ? ROAD_HALF + 1 : 0);
      const u1 = bk.half * (bk.far + 10);
      if (bk.half * (u1 - u0) < 10) continue;
      const n = Math.max(1, Math.ceil(Math.abs(u1 - u0) / 10));
      const pts: P[] = [], sl: P[] = [];
      let guess = sx;
      for (let k = 0; k <= n; k++) {
        const [x, z] = riverXZ(rv, bk.t, lerp(u0, u1, k / n));
        const f = frameOf(r, x, z, guess);
        guess = f.s;
        pts.push([x, z]); sl.push([f.s, f.lat]);
      }
      bk.line.sl = sl;
      bk.line.pieces[0].street = addStreet(bk.line, sl, meets === "ends" ? null : meets, pts);
    }
  }

  // ---- the streets: each line's living pieces run together into streets (the river's bank streets laid above)
  // (a cross street at a seam is each run's beside it: one street, their pieces run together)
  const twins = new Map<Cross, Line[]>();
  for (const l of lines) if (l.axis === "across" && l.cross) { const a = twins.get(l.cross) ?? []; a.push(l); twins.set(l.cross, a); }
  const done = new Set<Line>();
  for (const l of lines) {
    yield;
    if (done.has(l) || l.role === "halfway") continue;
    if (l.axis === "free") { if (l.sl && l.pieces[0]?.alive && l.pieces[0].street < 0) l.pieces[0].street = addStreet(l, l.sl, null); continue; }
    const group = l.axis === "across" && l.cross ? (twins.get(l.cross) ?? [l]).filter((x) => x.side === l.side) : [l];
    for (const x of group) done.add(x);
    const ps = group.flatMap((x) => x.pieces.filter((p) => p.alive)).sort((a, b) => a.lo - b.lo);
    const meets = group.find((x) => x.meets)?.meets ?? null;
    let run: Piece[] = [], hi = -Infinity;
    const flush = () => {
      if (!run.length) return;
      const a = run[0].lo, b = hi;
      let sl: P[];
      if (l.axis === "along") {
        const n = Math.max(1, Math.ceil(Math.abs(along(a, b, l.side * l.at)) / 10));
        sl = Array.from({ length: n + 1 }, (_, k) => [lerp(a, b, k / n), l.side * l.at] as P);
      } else {
        const at = [...new Set(run.map((p) => Math.round(p.hi * 1000) / 1000))].filter((v) => v < b - 1e-6).sort((x, y) => x - y);
        sl = [a, ...at, b].map((v) => [l.at, l.side * v] as P);
      }
      const id = addStreet(l, sl, l.axis === "across" && run.some((p) => p.band === 0) ? meets : null);
      for (const p of run) p.street = id;
      run = []; hi = -Infinity;
    };
    for (const p of ps) { if (run.length && p.lo > hi + 0.01) flush(); run.push(p); hi = Math.max(hi, p.hi); }
    flush();
  }
  // (the halfway streets: the earlier stretch's, the longest first, then the later one's; each only where none is laid
  // yet, within a carriageway's half of it (where three stretches meet, their lines run together at the junction),
  // run on to meet the one laid there)
  const halfwayStreets: number[] = [];
  const order = [...halfways].sort((a, b) => (a.own === b.own ? b.line.sl!.length - a.line.sl!.length : a.own ? -1 : 1));
  for (const h of order) {
    yield;
    const sl = h.line.sl!, w = sl.map(([s, lat]) => toWorld(s, lat));
    const nearest = (x: number, z: number) => {
      let bd = Infinity, bid = -1;
      for (const id of halfwayStreets) { const d = distToLine(streets[id].pts, x, z); if (d < bd) { bd = d; bid = id; } }
      return { d: bd, id: bid };
    };
    const bare = w.map(([x, z]) => nearest(x, z).d >= STREET.avenue.half);
    for (let k = 0; k < sl.length; k++) {
      if (!bare[k]) continue;
      let e = k;
      while (e + 1 < sl.length && bare[e + 1]) e++;
      // (one point of its own is a stub beside the street laid, no street of its own)
      if (e === k) continue;
      const part: P[] = sl.slice(k, e + 1);
      // (its ends on the street it meets, where the one before or after is that street's)
      for (const at of [k - 1, e + 1]) {
        if (at < 0 || at >= sl.length) continue;
        const n = nearest(w[at][0], w[at][1]);
        if (n.id < 0) continue;
        // (the point on that street nearest the next one along, in this stretch's own (s, lat): from that point's,
        // a few steps along the frame there)
        const [qx, qz] = nearestOn(streets[n.id].pts, w[at][0], w[at][1]);
        const pt: P = [sl[at][0], sl[at][1]];
        for (let i = 0; i < 3; i++) {
          const f = frameAt(r, pt[0]), [x, z] = toWorld(pt[0], pt[1]), dx = qx - x, dz = qz - z;
          pt[1] += dx * f.rx + dz * f.rz;
          pt[0] += (dx * f.fx + dz * f.fz) / gOf(pt[0], pt[1]);
        }
        if (at < k) part.unshift(pt); else part.push(pt);
      }
      if (part.length >= 2) {
        const id = addStreet(h.line, part, null);
        halfwayStreets.push(id);
        if (h.line.pieces[0].street < 0) h.line.pieces[0].street = id;
      }
      k = e;
    }
  }
  /** the street a block's edge from a to c faces: looked up at the edge's own middle (a street cut back, or a block
   *  cut, may no longer reach the middle it was tagged at); a halfway street the nearest */
  const edgeStreet = (t: Tag | null, a: P, c: P, side: number): number => {
    if (!t) return -1;
    if (t.line.role === "halfway") {
      const [x, z] = toWorld((a[0] + c[0]) / 2, side * (a[1] + c[1]) / 2);
      let best = -1, bd = CITY_SEAM + 3;
      for (const id of halfwayStreets) { const d = distToLine(streets[id].pts, x, z); if (d < bd) { bd = d; best = id; } }
      return best;
    }
    const p = t.line.axis === "free" ? t.line.pieces[0] : pieceAt(t.line, t.line.axis === "along" ? (a[0] + c[0]) / 2 : (a[1] + c[1]) / 2);
    return p && p.alive ? p.street : -1;
  };

  // ---- the blocks and their lots
  const blocks: Block[] = [], lots: Lot[] = [];
  // (the exits' ramps and their turns, every 6 m, in 100 m cells)
  const exitCells = new Map<string, P[]>();
  for (const e of world.exits) {
    for (const q of e.pts.slice(0, Math.min(e.pts.length, e.street + 14))) {
      const key = `${Math.floor(q.x / 100)},${Math.floor(q.z / 100)}`;
      const c = exitCells.get(key) ?? [];
      c.push([q.x, q.z]);
      exitCells.set(key, c);
    }
  }
  const nearExit = (pts: P[]): boolean => {
    const R = 2.6 + 3.5;
    const cx = Math.floor(pts[0][0] / 100), cz = Math.floor(pts[0][1] / 100);
    const near: P[] = [];
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) near.push(...(exitCells.get(`${cx + i},${cz + j}`) ?? []));
    for (const [x, z] of near) {
      // (the distance from the ramp's middle to the lot's outline, or inside it)
      if (inPoly(pts, x, z)) return true;
      for (let i = 0; i < pts.length; i++) {
        const a = pts[i], b = pts[(i + 1) % pts.length], ex = b[0] - a[0], ez = b[1] - a[1];
        const t = Math.max(0, Math.min(1, ((x - a[0]) * ex + (z - a[1]) * ez) / (ex * ex + ez * ez || 1)));
        if (Math.hypot(a[0] + ex * t - x, a[1] + ez * t - z) < R) return true;
      }
    }
    return false;
  };
  /** a block's outline in the world: each edge in steps of about 12 m */
  const traced = (sl: P[]): P[] => {
    const out: P[] = [];
    for (let k = 0; k < sl.length; k++) {
      const a = sl[k], b = sl[(k + 1) % sl.length];
      const n = Math.max(1, Math.ceil(Math.hypot(Math.abs(along(a[0], b[0], (a[1] + b[1]) / 2)), b[1] - a[1]) / 12));
      for (let j = 0; j < n; j++) out.push(toWorld(lerp(a[0], b[0], j / n), lerp(a[1], b[1], j / n)));
    }
    return out;
  };
  const pushBlock = (side: -1 | 0 | 1, district: District, family: Family | null, kind: BlockKind, use: string | null, band: number, sl: P[], edges: number[]): Block => {
    const pts = traced(sl);
    const b: Block = { id: blocks.length, side, district, family, kind, use, band, sl, pts, edges, area: Math.abs(area(pts)), alley: null, lots: [lots.length, lots.length] };
    blocks.push(b);
    return b;
  };
  for (const t of tunnelBlocks) {
    pushBlock(0, "tunnel", null, "tunnel", null, 0, [[t.s0, -t.out[0]], [t.s1, -t.out[0]], [t.s1, t.out[1]], [t.s0, t.out[1]]], [-1, -1, -1, -1]);
  }

  /** how far (x, z) is from a street, where it is within 40 m of it (Infinity farther): its segments looked up in 40 m
   *  cells, each street's made when first asked (a lot's check against a street of hundreds of points, every lot) */
  const segCells = new Map<number, Map<number, number[]>>();
  const cellKey = (cx: number, cz: number) => cx * 100003 + cz;
  const nearStreet = (id: number, x: number, z: number): number => {
    const pts = streets[id].pts;
    let cells = segCells.get(id);
    if (!cells) {
      cells = new Map();
      for (let i = 0; i + 1 < pts.length; i++) {
        const [ax, az] = pts[i], [bx, bz] = pts[i + 1];
        for (let cx = Math.floor(Math.min(ax, bx) / 40); cx <= Math.floor(Math.max(ax, bx) / 40); cx++) {
          for (let cz = Math.floor(Math.min(az, bz) / 40); cz <= Math.floor(Math.max(az, bz) / 40); cz++) {
            const k = cellKey(cx, cz), l = cells.get(k);
            if (l) l.push(i); else cells.set(k, [i]);
          }
        }
      }
      segCells.set(id, cells);
    }
    let d = Infinity;
    const cx0 = Math.floor(x / 40), cz0 = Math.floor(z / 40);
    for (let cx = cx0 - 1; cx <= cx0 + 1; cx++) for (let cz = cz0 - 1; cz <= cz0 + 1; cz++) {
      for (const i of cells.get(cellKey(cx, cz)) ?? []) {
        const [ax, az] = pts[i], [bx, bz] = pts[i + 1], ex = bx - ax, ez = bz - az;
        const u = Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez || 1)));
        d = Math.min(d, Math.hypot(ax + ex * u - x, az + ez * u - z));
      }
    }
    return d;
  };
  const boxOfW = (pts: P[]) => { let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity; for (const [x, z] of pts) { x0 = Math.min(x0, x); z0 = Math.min(z0, z); x1 = Math.max(x1, x); z1 = Math.max(z1, z); } return [x0, z0, x1, z1]; };
  /** whether a street's carriageway runs over a block's outline (world points): along its middle and its kerbs */
  const overStreet = (wpts: P[], st: Street) => {
    const [x0, z0, x1, z1] = boxOfW(wpts), w0 = st.half;
    for (let i = 0; i + 1 < st.pts.length; i++) {
      const [ax, az] = st.pts[i], [bx, bz] = st.pts[i + 1], l = Math.hypot(bx - ax, bz - az);
      if (l < 1e-6 || Math.max(ax, bx) < x0 - w0 || Math.min(ax, bx) > x1 + w0 || Math.max(az, bz) < z0 - w0 || Math.min(az, bz) > z1 + w0) continue;
      const nx = -(bz - az) / l, nz = (bx - ax) / l, w = st.half - 1;
      for (let u = 0; u <= l; u += 3) for (const o of [-w, 0, w]) if (inPoly(wpts, ax + ((bx - ax) * u) / l + nx * o, az + ((bz - az) * u) / l + nz * o)) return true;
    }
    return false;
  };
  const streetBox = streets.map((st) => boxOfW(st.pts));
  for (const b of alive()) {
    yield;
    const q = b.run, fp = q.fp, side = b.side;
    // (a wedge, round a tight bend's centre where every place round it is about as near and its own outline the
    // least sure: cut back from any street through it, to that street's pavement; or gone where that leaves nothing)
    if (b.kind === "wedge") {
      let wp = b.poly.map(([s, m]) => toWorld(s, side * m));
      for (let k = 0; k < streets.length && b.poly.length >= 3; k++) {
        const st = streets[k], bx = boxOfW(wp), sb = streetBox[k];
        if (st.kind === "alley" || sb[0] > bx[2] + st.half || sb[2] < bx[0] - st.half || sb[1] > bx[3] + st.half || sb[3] < bx[1] - st.half || !overStreet(wp, st)) continue;
        const cut = clipFn(b.poly, b.tags, ([s, m]) => { const [x, z] = toWorld(s, side * m); return st.half + st.walk - Math.min(40, nearStreet(k, x, z)); }, null as Tag | null);
        b.poly = cut.poly; b.tags = cut.tags;
        wp = b.poly.map(([s, m]) => toWorld(s, side * m));
        if (b.poly.length >= 3 && overStreet(wp, st)) b.poly = [];
      }
      if (b.poly.length < 3 || Math.abs(wp.reduce((a, p, i) => { const c = wp[(i + 1) % wp.length]; return a + p[0] * c[1] - c[0] * p[1]; }, 0)) / 2 < 300) { b.dead = true; continue; }
    }
    const mid = (sMin(b) + sMax(b)) / 2;
    const d0 = secAt(mid).district;
    const district: District = d0 === "tunnel" || d0 === "outskirts" ? (q.family === "highway" ? "highway" : q.family) : d0;
    const edges = b.tags.map((tg, k) => edgeStreet(tg, b.poly[k], b.poly[(k + 1) % b.poly.length], side));
    const block = pushBlock(side, district, q.family, b.kind, b.use, b.band, b.poly.map(([s, m]) => [s, side * m] as P), edges);
    if (b.kind !== "built") continue;
    // ---- its lots, in the block's own metres (s scaled by how a metre of road runs at its middle)
    const rnd = stream(hashKey(r.seed, `grid:lots:${Math.round(mid * 10)}:${side}:${b.band}`));
    const sr = mid, mr = (mMin(b) + mMax(b)) / 2, gm = gOf(sr, side * mr);
    const L = (p: P): P => [(p[0] - sr) * gm, p[1]];
    const back = (p: P): P => [p[0] / gm + sr, p[1]];
    // (every outline runs counter-clockwise in (s, m), and so in the block's metres)
    const poly = b.poly.map(L), tags = edges;
    if (area(poly) <= 0) continue;
    const n = poly.length;
    const u: P[] = [], len: number[] = [], nrm: P[] = [], wid: number[] = [];
    for (let i = 0; i < n; i++) {
      const a = poly[i], c = poly[(i + 1) % n], l = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1;
      u.push([(c[0] - a[0]) / l, (c[1] - a[1]) / l]); len.push(l); nrm.push([-(c[1] - a[1]) / l, (c[0] - a[0]) / l]);
      let w = 0;
      for (const v of poly) w = Math.max(w, (v[0] - a[0]) * nrm[i][0] + (v[1] - a[1]) * nrm[i][1]);
      wid.push(w);
    }
    // an alley through a big block, along its longer way (room for two full lots and the alley across it)
    let alleyDir: P | null = null;
    if (n === 4) {
      const l02 = (len[0] + len[2]) / 2, l13 = (len[1] + len[3]) / 2;
      const across = l02 >= l13 ? (wid[0] + wid[2]) / 2 : (wid[1] + wid[3]) / 2;
      if (across >= 2 * fp.lotD[1] + 2 * STREET.alley.half && Math.max(l02, l13) >= 60) {
        const [i0, i1] = l02 >= l13 ? [3, 1] : [0, 2];
        const ma = [(poly[i0][0] + poly[(i0 + 1) % 4][0]) / 2, (poly[i0][1] + poly[(i0 + 1) % 4][1]) / 2] as P;
        const mb = [(poly[i1][0] + poly[(i1 + 1) % 4][0]) / 2, (poly[i1][1] + poly[(i1 + 1) % 4][1]) / 2] as P;
        alleyDir = l02 >= l13 ? u[0] : u[1];
        const al = newLine("alley", null, side, "free", 0);
        const sl = [back(ma), back(mb)].map(([s, m]) => [s, side * m] as P);
        al.sl = sl;
        block.alley = addStreet(al, sl, null);
      }
    }
    const street = (i: number) => tags[i] >= 0;
    const depth = poly.map((_, i) => {
      if (!street(i)) return 0;
      const parallel = alleyDir && Math.abs(u[i][0] * alleyDir[0] + u[i][1] * alleyDir[1]) > 0.9;
      return Math.min(between(rnd, fp.lotD), 0.5 * wid[i] - (parallel ? STREET.alley.half : 0) - 0.5);
    });
    const toW = (p: P): P => { const [s, mm] = back(p); return toWorld(s, side * mm); };
    const made: { pts: P[]; wpts: P[]; street: number; corner: boolean; w: number; d: number }[] = [];
    const tryLot = (pts: P[], st: number, corner: boolean, w: number, d: number) => {
      const ar = area(pts);
      if (ar < 0.35 * fp.lotW[0] * fp.lotD[0]) return false;
      if (!pts.every(([x, y]) => inPoly(poly, x, y) || nearEdge(poly, x, y, 0.3))) return false;
      // (clear of the others in the world, where the block's metres bend; and only where its street runs in front of it)
      const wpts = pts.map(toW);
      const sw = streets[st];
      if (nearStreet(st, (wpts[0][0] + wpts[1][0]) / 2, (wpts[0][1] + wpts[1][1]) / 2) > sw.half + sw.walk + 1.5) return false;
      if (made.some((o) => overlaps(o.wpts, wpts, 0.3))) return false;
      made.push({ pts, wpts, street: st, corner, w, d });
      return true;
    };
    // the corners: where two streets meet at a fair angle, a lot of its own as deep as each street's lots
    const cornerQ: (P | null)[] = new Array(n).fill(null), from = new Array(n).fill(0), to = len.slice();
    for (let k = 0; k < n; k++) {
      const pk = (k + n - 1) % n;
      const sin = cross2(u[pk][0], u[pk][1], u[k][0], u[k][1]), cos = -(u[pk][0] * u[k][0] + u[pk][1] * u[k][1]);
      const theta = Math.atan2(sin, cos);
      if (!street(pk) || !street(k) || depth[pk] < 8 || depth[k] < 8 || theta < 0.95 || theta > 2.45) continue;
      const x = depth[pk] / sin, y = depth[k] / sin;
      if (x > 0.45 * len[k] || y > 0.45 * len[pk]) continue;
      const V = poly[k];
      const Pout: P = [V[0] + u[k][0] * x, V[1] + u[k][1] * x], Pin: P = [V[0] - u[pk][0] * y, V[1] - u[pk][1] * y];
      const Q: P = [Pout[0] - u[pk][0] * y, Pout[1] - u[pk][1] * y];
      // (facing the wider of its two streets)
      const facesK = streets[tags[k]].half >= streets[tags[pk]].half;
      const pts: P[] = facesK ? [V, Pout, Q, Pin] : [Pin, V, Pout, Q];
      if (tryLot(pts, facesK ? tags[k] : tags[pk], true, facesK ? x : y, facesK ? depth[k] : depth[pk])) {
        cornerQ[k] = Q; from[k] = x; to[pk] = len[pk] - y;
      }
    }
    // the frontage between the corners, in lots of the district's widths, the wider streets' first; a lot at a corner
    // without a lot of its own shrunk from that corner until it fits
    const order = [...Array(n).keys()].filter((i) => street(i) && depth[i] >= 8).sort((a, c) => streets[tags[c]].half - streets[tags[a]].half || len[c] - len[a]);
    // (on a curved street a lot's front, a straight line, no more than 1.2 m off the street's curve at its middle)
    for (const i of order) {
      const total = to[i] - from[i];
      if (total < 0.6 * fp.lotW[0]) continue;
      const wa = toW(poly[i]), wb = toW(poly[(i + 1) % n]), wm = toW([(poly[i][0] + poly[(i + 1) % n][0]) / 2, (poly[i][1] + poly[(i + 1) % n][1]) / 2]);
      const cl = Math.hypot(wb[0] - wa[0], wb[1] - wa[1]) || 1;
      const sag = Math.abs(cross2(wb[0] - wa[0], wb[1] - wa[1], wm[0] - wa[0], wm[1] - wa[1])) / cl;
      const wMax = sag > 1.2 ? len[i] * Math.sqrt(1.2 / sag) : Infinity;
      const k = Math.max(1, Math.round(total / ((fp.lotW[0] + fp.lotW[1]) / 2)), Math.ceil(total / wMax));
      const wts = Array.from({ length: k }, () => 0.7 + 0.6 * rnd()), sum = wts.reduce((x, y) => x + y, 0);
      let at = from[i];
      const E = (t: number): P => [poly[i][0] + u[i][0] * t, poly[i][1] + u[i][1] * t];
      const inner = (p: P): P => [p[0] + nrm[i][0] * depth[i], p[1] + nrm[i][1] * depth[i]];
      const qa = cornerQ[i], qb = cornerQ[(i + 1) % n];
      for (let j = 0; j < k; j++) {
        const w = (total * wts[j]) / sum;
        const fa = E(at), fb = E(at + w);
        const ba = j === 0 && qa ? qa : inner(fa), bb = j === k - 1 && qb ? qb : inner(fb);
        if (!tryLot([fa, fb, bb, ba], tags[i], false, w, depth[i])) {
          const first = j === 0 && !qa, last = j === k - 1 && !qb;
          for (let t = 2; t < 0.7 * w && (first || last); t += 2) {
            const a2 = first ? at + t : at, b2 = last ? at + w - t : at + w;
            const pa = E(a2), pb = E(b2);
            if (tryLot([pa, pb, last ? inner(pb) : bb, first ? inner(pa) : ba], tags[i], false, b2 - a2, depth[i])) break;
          }
        }
        at += w;
      }
    }
    for (const m of made) {
      const sl = m.pts.map((p) => { const [s, mm] = back(p); return [s, side * mm] as P; });
      const pts = m.wpts;
      if (nearExit(pts)) continue;
      // (nor one whose front its street's carriageway reaches: where a halfway avenue runs on past a block's outer
      // corner to meet the other stretch's, 2026-12-18)
      if (streets[m.street] && toPolyline(streets[m.street].pts, (pts[0][0] + pts[1][0]) / 2, (pts[0][1] + pts[1][1]) / 2) < streets[m.street].half - 0.4) continue;
      lots.push({ block: block.id, street: m.street, corner: m.corner, vista: false, w: m.w, d: m.d, sl, pts });
    }
    block.lots = [block.lots[0], lots.length];
    if (block.lots[1] === block.lots[0] && made.length) block.kind = "infield";
  }

  // ---- the vistas: where a cross street ends at a parallel street (a bend's inside, a band offset), the lot across
  // it on its line is what the view down it stops on
  const lotsOn = new Map<number, Lot[]>();
  for (const l of lots) { const a = lotsOn.get(l.street) ?? []; a.push(l); lotsOn.set(l.street, a); }
  let vistas = 0;
  for (const q of runs) for (const sx of q.sides) {
    sx.bands.forEach((band, j) => {
      const next = sx.bands[j + 1];
      if (!next || !band.outer) return;
      const inNext = new Set(next.cross), inThis = new Set(band.cross);
      const ts: { s: number; facing: number }[] = [];
      for (const c of band.cross) if (!inNext.has(c) && bandPiece(sx.across.get(c)!, j)?.alive) ts.push({ s: c.s, facing: j + 1 });
      for (const c of next.cross) if (!inThis.has(c) && bandPiece(sx.across.get(c)!, j + 1)?.alive) ts.push({ s: c.s, facing: j });
      for (const t of ts) {
        const p = pieceAt(band.outer!, t.s);
        if (!p?.alive) continue;
        for (const l of lotsOn.get(p.street) ?? []) {
          if (blocks[l.block].band !== t.facing || l.vista) continue;
          const s0 = Math.min(l.sl[0][0], l.sl[1][0]), s1 = Math.max(l.sl[0][0], l.sl[1][0]);
          if (t.s >= s0 && t.s <= s1) { l.vista = true; vistas++; break; }
        }
      }
    });
  }

  // ---- the exits joined: the street each runs on as
  const joins: { exit: number; street: number }[] = [];
  for (const [n, c] of exitCross) {
    const e = world.exits[n];
    const q = runs.find((x) => x.sides[1]?.across.has(c));
    const l = q?.sides[1].across.get(c);
    if (!l) continue;
    const end = e.pts[e.pts.length - 1];
    const m = frameOf(r, end.x, end.z, e.cross).lat;
    const p = l.pieces.filter((x) => x.alive).sort((a, b) => Math.abs((a.lo + a.hi) / 2 - m) - Math.abs((b.lo + b.hi) / 2 - m))[0];
    if (p) joins.push({ exit: n, street: p.street });
  }

  // ---- the stats
  const stats: GridStats = { streets: {}, km: {}, blocks: {}, lots: lots.length, corners: lots.filter((l) => l.corner).length, vistas, diagonals: diagonals.length, superblocks, offsets, wedges: blocks.filter((b) => b.kind === "wedge").length, joined: joins.length, exits: world.exits.length };
  for (const st of streets) {
    yield;
    stats.streets[st.kind] = (stats.streets[st.kind] ?? 0) + 1;
    let d = 0;
    for (let k = 1; k < st.pts.length; k++) d += Math.hypot(st.pts[k][0] - st.pts[k - 1][0], st.pts[k][1] - st.pts[k - 1][1]);
    stats.km[st.kind] = Math.round(((stats.km[st.kind] ?? 0) + d / 1000) * 10) / 10;
  }
  for (const b of blocks) stats.blocks[b.kind] = (stats.blocks[b.kind] ?? 0) + 1;
  return { reach, runs: runs.map((q) => ({ a: q.a, b: q.b, family: q.family })), streets, blocks, lots, joins, limits: { s0: lo, step: LS, reach: limL, bend: bendL }, ms: performance.now() - t0, stats };
}
