// The night drive's ground (the world plan's phase 5, docs/DRIVE-WORLD-PLAN.md sections 3 and 4): what lies between the
// buildings. Where the city is built, its floor (the plan: "no bare grid shows between buildings in the city"): dark
// paving, a cross street at every crossroads the rows leave a gap for, a back street between the rows, a frontage road
// under the highway, a street under a deck high enough to walk under; the open land's grid only where the city is not
// built (the outskirts) and beyond the city's floor. And water: a bay along the waterfront's open side, behind a
// promenade, and a river under the bridge, both with a mirror of their own (the road's is at the road's height), drawn
// only near the camera (a second picture of the city a frame is not free).
//
// Both lie on the ground's plane (city.ts's surfaces: one quad under everything, its grid) and are drawn over it with a
// depth bias, not above it: two planes a few centimetres apart fight for the pixel a few hundred metres off.
import { BufferGeometry, Float32BufferAttribute, Mesh, Vector3, DoubleSide, type Camera, type Object3D } from "three";
import { MeshBasicNodeMaterial } from "three/webgpu";
import {
  Fn, attribute, vec2, vec3, float, fract, step, smoothstep, abs, max, min, mix, clamp, positionWorld, cameraPosition,
  length, fwidth, normalize, reflector, mx_noise_float, dot, exp, floor, hash,
} from "three/tsl";
import { frameAt, frameOf, sectionAt, ROAD_HALF, DS, type Route, type District } from "./route.ts";
import { bassWave, blastGround, hitOf, RoadClearance, calmMirror, type CityUniforms } from "./city.ts";
import { DECK_EDGE } from "./freeway-plan.ts";
import { planRiver, riverOn, riverTU, riverXZ, RIVER_MOST, type Bridge, type KeepOut, type River } from "./landmarks-plan.ts";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

/** The pavements' outer edge (city.ts's surfaces: 7.5 to 12 m from the road's middle) and the city's floor from there. */
export const WALK_OUT = 12;
/** The bay's near shore (m from the road's middle): a promenade from the pavement to it. */
export const QUAY = 20;
/** How far out the city's floor reaches (m); the grid comes back in over CITY_GRID. */
export const CITY_FAR = 260, CITY_GRID: [number, number] = [150, 250];
/** The bay's widest (m from the road's middle), and the length over which a bay closes at its ends. (The river's,
 *  RIVER_MOST, is landmarks-plan.ts's: it runs out along a straight course of its own, past the city's reach and the
 *  water's draw distance.) */
export const BAY_MOST = 240, BAY_TAPER = 160;
export { RIVER_MOST };
/** The back street between the rows, and under the highway the frontage road (its middle, m from the road's middle). */
const ALLEY = 46, FRONTAGE = 21;
/** A deck this high or more has a street under it. */
const UNDER_DECK = 4;
/** Water is drawn this far from the camera and no further (m; past it the haze has it). */
export const WATER_SEEN = 1400;
/** The water's chunks along the road (m). */
const WATER_CHUNK = 500;
/** The samples' start: the surfaces' (city.ts). */
const S0 = -400;

const BUILT = (d: District) => d !== "outskirts";
const ON_STREET = (d: District) => d !== "highway" && d !== "tunnel";

// ---------------------------------------------------------------------------------------------------------------------
// the plan

/** The song's water. On each side of the road (0 left, 1 right) at every sample (s = S0 + k DS), metres out from the
 *  road's middle along the sample's line (Infinity none):
 *  - `near`, `far`: all of it, the bay and the river together (as the road's frame sees it: the floor, the pavements and
 *    the street furniture read it);
 *  - `bay`: the bays alone, apart from the river; `open` where an edge of it is the river's (1 its near edge, 2 its far):
 *    water both sides of that edge, no shore;
 *  - `bank`: where the far edge is the river's bank, the land going on beyond it.
 *  And the river under the bridge in the world (landmarks-plan.ts), if a bridge; the boxes the city keeps clear of it. */
export interface Water {
  near: [Float32Array, Float32Array]; far: [Float32Array, Float32Array];
  bay: { near: [Float32Array, Float32Array]; far: [Float32Array, Float32Array]; open: [Uint8Array, Uint8Array] };
  bank: [Uint8Array, Uint8Array];
  river: River | null;
  keep: KeepOut[]; n: number;
}

const sampleCount = (r: Route) => Math.ceil((r.length + 300 - S0) / DS) + 1;
export const sOf = (k: number) => S0 + k * DS;
export const kOf = (s: number) => Math.round((s - S0) / DS);

/** How far out from the road a band can reach at each sample on a side before it folds over itself on the inside of a
 *  bend (an offset line `lat` out runs backwards where lat times the turn per metre passes 1); the turn eased over 20 m. */
function bendLimit(r: Route, side: -1 | 1, n: number): Float32Array {
  const out = new Float32Array(n);
  const hk = (s: number) => Math.max(0, Math.min(r.heading.length - 1, Math.round(s / DS)));
  for (let k = 0; k < n; k++) {
    const s = sOf(k);
    const turn = (r.heading[hk(s + 10)] - r.heading[hk(s - 10)]) / 20;
    // (the right, +x, folds on a bend whose turn is negative: d(right)/ds = -turn forward)
    const inward = side > 0 ? turn : -turn;
    out[k] = inward > 1e-5 ? 0.7 / inward : Infinity;
  }
  return out;
}

/** The least of a window either side, then the mean of a window: a far edge smooth along the road. */
function smoothEdge(v: Float32Array, minHalf: number, meanHalf: number): Float32Array {
  const n = v.length, a = new Float32Array(n), b = new Float32Array(n);
  for (let k = 0; k < n; k++) { let m = Infinity; for (let j = Math.max(0, k - minHalf); j <= Math.min(n - 1, k + minHalf); j++) m = Math.min(m, v[j]); a[k] = m; }
  for (let k = 0; k < n; k++) { let s = 0, c = 0; for (let j = Math.max(0, k - meanHalf); j <= Math.min(n - 1, k + meanHalf); j++) { s += a[j]; c++; } b[k] = s / c; }
  return b;
}

/** The song's water: a bay along each waterfront stretch's open side (the left: the city leaves it open), closing at its
 *  ends, as far out as it can reach without folding on a bend or reaching another stretch of the road; and the river
 *  under the bridge (landmarks-plan.ts's planRiver: a straight course of one width, across the road from bank to bank
 *  between its side spans), where a bay meets it the two one water. */
export function planWater(r: Route, bridge: Bridge | null): Water {
  const n = sampleCount(r);
  const two = (v: number): [Float32Array, Float32Array] => [new Float32Array(n).fill(v), new Float32Array(n).fill(v)];
  const near = two(Infinity);
  const want = two(0);
  // the bays: the waterfront's sections run together into stretches
  const stretches: [number, number][] = [];
  for (const sec of r.sections) {
    if (sec.district !== "waterfront") continue;
    const a = Math.max(sec.s0, S0), b = Math.min(sec.s1, r.length + 300);
    if (b <= a) continue;
    const last = stretches[stretches.length - 1];
    if (last && a - last[1] < 1) last[1] = b; else stretches.push([a, b]);
  }
  for (const [a, b] of stretches) {
    const taper = Math.min(BAY_TAPER, (b - a) / 2);
    for (let k = Math.max(0, kOf(a)); k <= Math.min(n - 1, kOf(b)); k++) {
      const s = sOf(k);
      const u = Math.min(1, (s - a) / taper, (b - s) / taper);
      if (u <= 0) continue;
      near[0][k] = QUAY;
      want[0][k] = QUAY + (BAY_MOST - QUAY) * u * u * (3 - 2 * u);
    }
  }
  // the bays' far edges: as far out as each can reach, not past a fold, nor within reach of another stretch of the road
  // (every 10 m, out in 10 m steps), smoothed along the road
  const clearance = new RoadClearance(r);
  const far = two(0);
  const bends = ([-1, 1] as const).map((side) => bendLimit(r, side, n));
  for (const i of [0, 1] as const) {
    const side = i === 0 ? -1 : 1;
    const bend = bends[i];
    const reach = new Float32Array(n).fill(Infinity);
    for (let k = 0; k < n; k += 5) {
      if (!isFinite(near[i][k])) continue;
      const f = frameAt(r, sOf(k));
      // (as far out as the widest of the five wants)
      let most = 0;
      for (let j = k; j < Math.min(n, k + 5); j++) most = Math.max(most, want[i][j]);
      let lat = Math.max(near[i][k], 40);
      for (; lat < most; lat += 10) {
        if (!clearance.clear(f.x + f.rx * side * lat, f.z + f.rz * side * lat, f.heading, 4, 4, ROAD_HALF + 6)) break;
      }
      for (let j = k; j < Math.min(n, k + 5); j++) reach[j] = lat;
    }
    const cap = new Float32Array(n);
    for (let k = 0; k < n; k++) cap[k] = isFinite(near[i][k]) ? Math.min(want[i][k], bend[k], reach[k]) : Infinity;
    const sm = smoothEdge(cap, 30, 30);
    for (let k = 0; k < n; k++) {
      if (!isFinite(near[i][k])) continue;
      // (a little open water at the least, and none folding: the near edge itself on a sharp bend)
      far[i][k] = Math.max(near[i][k] + 4, Math.min(sm[k], want[i][k]));
      if (near[i][k] > bend[k] * 0.9) { near[i][k] = Infinity; far[i][k] = 0; }
    }
  }
  // the river: where each sample's line crosses it (up to the deck's edge; the frame's view of it stops where the line
  // folds on a bend's inside, the river in the world does not), and the bays apart from it: where a bay meets it, its
  // edge there the river's
  const river = planRiver(r, bridge);
  const all = { near: two(Infinity), far: two(0) }, bank: [Uint8Array, Uint8Array] = [new Uint8Array(n), new Uint8Array(n)];
  const open: [Uint8Array, Uint8Array] = [new Uint8Array(n), new Uint8Array(n)];
  for (const i of [0, 1] as const) {
    const bend = bends[i];
    for (let k = 0; k < n; k++) {
      let a = near[i][k], b = far[i][k];
      let ra = Infinity, rb = 0, rBank = false;
      const on = river ? riverOn(r, river, sOf(k), i) : null;
      if (on) {
        ra = Math.max(on.lo, DECK_EDGE + 0.3); rb = Math.min(on.hi, bend[k]); rBank = on.bank && on.hi <= bend[k];
        if (rb - ra < 1 || ra > bend[k] * 0.9) { ra = Infinity; rb = 0; }
      }
      // all of it: the two together where they meet (or nearly), else the one nearer the road
      let A = a, B = b, onBank = false;
      if (isFinite(ra)) {
        if (!isFinite(a)) { A = ra; B = rb; onBank = rBank; }
        else if (ra <= b + 30 && rb >= a - 30) { A = Math.min(a, ra); B = Math.max(b, rb); onBank = rBank && rb >= b; }
        else if (ra < a) { A = ra; B = rb; onBank = rBank; }
      }
      all.near[i][k] = A; all.far[i][k] = isFinite(A) ? B : 0; bank[i][k] = onBank ? 1 : 0;
      // the bay apart from the river
      if (isFinite(a) && isFinite(ra) && ra < b && rb > a) {
        if (ra <= a + 0.5) {
          if (rb >= b - 0.5) a = Infinity;
          else { a = rb; open[i][k] |= 1; }
        } else { b = ra; open[i][k] |= 2; }
        if (b - a < 2) a = Infinity;
      }
      near[i][k] = a; far[i][k] = isFinite(a) ? b : 0;
      if (!isFinite(a)) open[i][k] = 0;
    }
  }
  // the city keeps out of it: a box every 30 m over each side's bay; over the river, the same near the road (out to
  // 120 m), and boxes along its course every 60 m from 60 m out to its ends
  const keep: KeepOut[] = [];
  const box = (k: number, i: 0 | 1, a: number, b: number) => {
    const f = frameAt(r, sOf(k)), side = i === 0 ? -1 : 1, mid = (a + b) / 2;
    keep.push({ x: f.x + f.rx * side * mid, z: f.z + f.rz * side * mid, heading: f.heading, hx: (b - a) / 2 + 3, hz: 17 });
  };
  for (let k = 0; k < n; k += 15) for (const i of [0, 1] as const) if (isFinite(near[i][k])) box(k, i, near[i][k], far[i][k]);
  if (river) {
    for (let k = Math.max(0, kOf(river.s0 - 120)); k <= Math.min(n - 1, kOf(river.s1 + 120)); k += 15) {
      for (const i of [0, 1] as const) {
        const on = riverOn(r, river, sOf(k), i);
        if (!on) continue;
        const a = Math.max(on.lo, DECK_EDGE + 0.3), b = Math.min(on.hi, 120, bends[i][k]);
        if (b > a + 1) box(k, i, a, b);
      }
    }
    const heading = frameAt(r, (river.s0 + river.s1) / 2).heading, tm = (river.t0 + river.t1) / 2;
    for (const i of [0, 1] as const) {
      const sd = i ? 1 : -1;
      for (let u = 60; u < river.end[i]; u += 60) {
        const u1 = Math.min(river.end[i], u + 60), [x, z] = riverXZ(river, tm, sd * (u + u1) / 2);
        keep.push({ x, z, heading, hx: (u1 - u) / 2 + 3, hz: (river.t1 - river.t0) / 2 + 3 });
      }
    }
  }
  return { near: all.near, far: all.far, bay: { near, far, open }, bank, river, keep, n };
}

/** Whether there is water on a side (0 left, 1 right) at s from `lat` metres out inward of it. */
export const waterFrom = (w: Water, i: 0 | 1, s: number): number => {
  const k = kOf(s);
  return k < 0 || k >= w.n ? Infinity : w.near[i][k];
};

/** Whether a point of the world is on a bay (its sample's line from the road at s near `guess`). */
export function onBay(r: Route, w: Water, x: number, z: number, guess: number): boolean {
  const { s, lat } = frameOf(r, x, z, guess), k = kOf(s), i = lat < 0 ? 0 : 1, m = Math.abs(lat);
  return k >= 0 && k < w.n && isFinite(w.bay.near[i][k]) && m >= w.bay.near[i][k] && m <= w.bay.far[i][k];
}

/** The river's water on a side (0 left, 1 right) in the world: its rungs, lines along it from the deck's edge out to its
 *  end, from bank to bank across it (the first on its first bank, the last on its other), each at `t` across from `u0`
 *  to `u1` along. Along the river, never folding, however the road bends over it. */
export function riverRungs(r: Route, rv: River, i: 0 | 1): { t: number; u0: number; u1: number }[] {
  const sd = i ? 1 : -1, lat = sd * (DECK_EDGE + 0.3), u1 = sd * rv.end[i];
  const out: { t: number; u0: number; u1: number }[] = [];
  const f = frameAt(r, rv.s0);
  const at = (s: number) => { frameAt(r, s, f); return riverTU(rv, f.x + f.rx * lat, f.z + f.rz * lat); };
  const push = (t: number, u: number) => {
    if (out.length && t <= out[out.length - 1].t + 1e-6) return;
    if (sd * (u1 - u) > 4) out.push({ t, u0: u, u1 });
  };
  let prev = at(rv.s0 - 80);
  for (let s = rv.s0 - 80 + DS; s <= rv.s1 + 80; s += DS) {
    const p = at(s);
    const cross = (tb: number) => push(tb, prev.u + ((p.u - prev.u) * (tb - prev.t)) / (p.t - prev.t));
    if (prev.t < rv.t0 && p.t >= rv.t0) cross(rv.t0);
    if (p.t > rv.t0 && p.t < rv.t1) push(p.t, p.u);
    if (prev.t < rv.t1 && p.t >= rv.t1) cross(rv.t1);
    prev = p;
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------------------------
// the city's floor

/** The city's floor: a band each side from the pavements out (to the water or CITY_FAR, or where a bend folds it), and a
 *  street under a deck high enough to walk under. Each quad its own vertices, so its values (the crossroads it measures
 *  from) are its own. */
/** The city's floor; with the city grid (`look.grid`: streets.ts draws its streets and blocks) only the street under a
 *  high deck. */
export function buildFloor(r: Route, U: CityUniforms, water: Water, look: { neon: boolean; grid?: boolean }): Mesh {
  const n = water.n;
  // how built the city is at each sample: 1 where a built district's section, 0 in the outskirts, eased over 40 m
  const raw = new Float32Array(n);
  for (let k = 0; k < n; k++) raw[k] = BUILT(sectionAt(r, Math.max(0, Math.min(r.length, sOf(k)))).district) ? 1 : 0;
  const cover = new Float32Array(n);
  for (let k = 0; k < n; k++) { let s = 0, c = 0; for (let j = Math.max(0, k - 20); j <= Math.min(n - 1, k + 20); j++) { s += raw[j]; c++; } cover[k] = s / c; }
  // the crossroads: the downbeats' lamps on the street (city.ts leaves a gap in the rows at each)
  const cross = r.lamps.filter((l) => l.downbeat && l.s > -300 && l.s < r.length + 250 && ON_STREET(sectionAt(r, Math.max(0, Math.min(r.length, l.s))).district)).map((l) => l.s);
  const nearestCross = (s: number): number => {
    let best = 999;
    for (const c of cross) if (Math.abs(s - c) < Math.abs(best)) best = s - c;
    return best;
  };
  const pos: number[] = [], info: number[] = [], kind: number[] = [], style: number[] = [], idx: number[] = [];
  // each crossroads' markings its own, on each side: two numbers from where it is
  const hash = (x: number) => { const v = Math.sin(x * 12.9898 + 78.233) * 43758.5453; return v - Math.floor(v); };
  const quad = (s0: number, s1: number, l0: number, l1: number, l0b: number, l1b: number, k0: number, k1: number, y: number, what: number, alley: number, crossS: number) => {
    const first = pos.length / 3;
    const fa = frameAt(r, s0), fb = frameAt(r, s1);
    const side = l0 + l1 < 0 ? 0 : 1;
    const st = crossS === 999 ? [0, 0] : [hash(crossS * 0.731 + side * 91.7 + r.seed % 997), hash(crossS * 1.913 + side * 13.3 + r.seed % 991)];
    for (const [f, s, la, lb, kk] of [[fa, s0, l0, l1, k0], [fb, s1, l0b, l1b, k1]] as const) {
      for (const lat of [la, lb]) {
        pos.push(f.x + f.rx * lat, y, f.z + f.rz * lat);
        info.push(lat, s, crossS === 999 ? 999 : s - crossS, cover[kk]);
        kind.push(what, alley);
        style.push(st[0], st[1]);
      }
    }
    idx.push(first, first + 1, first + 2, first + 1, first + 3, first + 2);
  };
  const STEP = 2;
  for (const i of (look.grid ? [] : [0, 1]) as (0 | 1)[]) {
    const side = i === 0 ? -1 : 1;
    const bend = bendLimit(r, side, n);
    for (let k = 0; k + STEP < n; k += STEP) {
      const k1 = k + STEP, s0 = sOf(k), s1 = sOf(k1);
      const out0 = Math.min(CITY_FAR, bend[k] * 0.8, water.near[i][k]), out1 = Math.min(CITY_FAR, bend[k1] * 0.8, water.near[i][k1]);
      if ((out0 <= WALK_OUT + 0.5 || out1 <= WALK_OUT + 0.5) && !(water.bank[i][k] && water.bank[i][k1])) continue;
      // (none over the open land: the ground's own grid is the same there, and the floor over it was paid for twice)
      if (cover[k] < 0.01 && cover[k1] < 0.01) continue;
      const sec = sectionAt(r, Math.max(0, Math.min(r.length, (s0 + s1) / 2)));
      const alley = sec.district === "highway" ? FRONTAGE : sec.district === "outskirts" ? 0 : ALLEY;
      const c = nearestCross((s0 + s1) / 2);
      const crossS = Math.abs(c) < 60 ? (s0 + s1) / 2 - c : 999;
      // (beyond the river's bank, where a line leaves the river and the land goes on: its floor too, out to the city's
      // far edge; the river's straight course runs at a slant to the lines on a bend)
      if (water.bank[i][k] && water.bank[i][k1]) {
        const f0 = water.far[i][k], f1 = water.far[i][k1], e0 = Math.min(CITY_FAR, bend[k] * 0.8), e1 = Math.min(CITY_FAR, bend[k1] * 0.8);
        if (f0 < e0 - 0.5 && f1 < e1 - 0.5) quad(s0, s1, side * f0, side * e0, side * f1, side * e1, k, k1, 0.02, 0, alley, crossS);
      }
      if (out0 <= WALK_OUT + 0.5 || out1 <= WALK_OUT + 0.5) continue;
      quad(s0, s1, side * WALK_OUT, side * out0, side * WALK_OUT, side * out1, k, k1, 0.02, 0, alley, crossS);
    }
  }
  // the street under a high deck (none over water)
  for (let k = 0; k + STEP < n; k += STEP) {
    const k1 = k + STEP, s0 = sOf(k), s1 = sOf(k1);
    if (frameAt(r, s0).y < UNDER_DECK || frameAt(r, s1).y < UNDER_DECK) continue;
    if (Math.min(water.near[0][k], water.near[1][k], water.near[0][k1], water.near[1][k1]) <= ROAD_HALF + 1) continue;
    quad(s0, s1, -ROAD_HALF, ROAD_HALF, -ROAD_HALF, ROAD_HALF, k, k1, 0.02, 1, 0, 999);
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(pos, 3));
  g.setAttribute("fInfo", new Float32BufferAttribute(info, 4));
  g.setAttribute("fKind", new Float32BufferAttribute(kind, 2));
  g.setAttribute("fStyle", new Float32BufferAttribute(style, 2));
  g.setIndex(idx);
  g.computeBoundingSphere();

  const m = new MeshBasicNodeMaterial({ side: DoubleSide });
  // (over the ground's plane: drawn on it with a bias, see the header)
  m.polygonOffset = true; m.polygonOffsetFactor = -1; m.polygonOffsetUnits = -2;
  const fi = attribute("fInfo", "vec4") as N, fk = attribute("fKind", "vec2") as N, fs = attribute("fStyle", "vec2") as N;
  m.colorNode = Fn(() => {
    const lat = fi.x, s = fi.y, cd = fi.z, cov = fi.w, under = step(0.5, fk.x), alley = fk.y;
    const p = positionWorld as N;
    const aLat = abs(lat);
    const camG = length(p.xz.sub(cameraPosition.xz));
    // a line `w` wide either side of `c` along x, at least most of a pixel (as the road's)
    const lineAt = (x: N, c: N | number, w: number) => {
      const aa = fwidth(x).mul(1.2).add(0.004);
      return clamp(float(1).sub(abs(x.sub(c)).sub(max(float(w), fwidth(x).mul(0.4))).div(aa)), 0, 1);
    };
    // ---- the open land's grid, as the ground's (city.ts), back in where the city's floor thins out
    const fw = fwidth(p.xz) as N;
    const gridOf = (x: N, w: N, spacing: number, half: number) => {
      const dm = float(0.5).sub(abs(fract(x.div(spacing)).sub(0.5))).mul(spacing);
      const hw = max(float(half), w.mul(0.5));
      const cv = float(1).sub(smoothstep(hw.sub(w.mul(0.5)), hw.add(w.mul(0.5)), dm));
      return cv.mul(float(half).div(hw)).mul(smoothstep(2.5, 6, float(spacing).div(w.add(1e-5))));
    };
    const minor = max(gridOf(p.x, fw.x, 10, 0.05), gridOf(p.z, fw.y, 10, 0.05));
    const major = max(gridOf(p.x, fw.x, 50, 0.15), gridOf(p.z, fw.y, 50, 0.15));
    const city = cov.mul(float(1).sub(smoothstep(CITY_GRID[0], CITY_GRID[1], aLat))).mul(float(1).sub(under));
    const grid = max(minor.mul(0.2), major.mul(0.55)).mul(float(1).sub(city)).mul(float(1).sub(under)).mul(look.neon ? 1 : 0.5);
    // ---- the streets: a cross street at each crossroads (14 m wide, its kerbs, its middle dashed, a crossing striped at
    // the pavement), the back street or the frontage road along the road, the street under the deck
    const near = float(1).sub(smoothstep(120, 160, aLat));
    const isCross = step(abs(cd), 7).mul(near);
    const kerbs = lineAt(abs(cd), 7, 0.08).mul(near);
    // each crossroads' own markings, each side its own (fStyle): its middle dashed, doubled or none; its crossing none,
    // a zebra (narrow bars or wide), a ladder (bars between two lines), two lines, or a painted band; at the pavement's
    // edge or set back; a stop line or none
    const st = fs.x, st2 = fs.y;
    const midKind = fract(st2.mul(7.31));
    const dashed = lineAt(cd, 0, 0.06).mul(step(0.5, fract(aLat.div(6)))).mul(step(midKind, 0.5));
    const doubled = max(lineAt(cd, 0.22, 0.05), lineAt(cd, -0.22, 0.05)).mul(step(0.5, midKind)).mul(step(midKind, 0.82));
    const crossMid = dashed.add(doubled).mul(step(17, aLat)).mul(near);
    const back = step(0.62, st2).mul(2.4);
    const b0 = back.add(WALK_OUT + 0.6), b1 = b0.add(mix(float(3), float(4.2), step(0.5, fract(st2.mul(3.7)))));
    const inBand = step(b0, aLat).mul(step(aLat, b1)).mul(step(abs(cd), 6));
    const period = mix(float(1.1), float(1.7), step(0.5, fract(st2.mul(5.3))));
    const bars = step(0.5, fract(cd.div(period))).mul(inBand);
    const edges = max(lineAt(aLat, b0, 0.12), lineAt(aLat, b1, 0.12)).mul(step(abs(cd), 6.3));
    const isNone = step(st, 0.2), isZebra = step(0.2, st).mul(step(st, 0.48)), isLadder = step(0.48, st).mul(step(st, 0.66));
    const isLines = step(0.66, st).mul(step(st, 0.86)), isPaint = step(0.86, st);
    const zebra = bars.mul(isZebra.add(isLadder.mul(0.8))).add(edges.mul(isLadder.add(isLines).add(isPaint).mul(1.4)));
    const paint = inBand.mul(isPaint);
    // (the stop line across the lane coming in to the road: on the right of a cross street's middle, driving on the
    // right; with most crossings, and some without)
    const hasStop = float(1).sub(isNone).max(step(fract(st2.mul(11.7)), 0.4));
    const stop = lineAt(aLat, b1.add(0.8), 0.18).mul(step(abs(cd), 6.6)).mul(step(0, cd.mul(lat))).mul(hasStop);
    const hasAlley = step(1, alley);
    const alleyEdge = max(lineAt(aLat, alley.sub(4.5), 0.06), lineAt(aLat, alley.add(4.5), 0.06)).mul(hasAlley).mul(float(1).sub(isCross));
    const alleyMid = lineAt(aLat, alley, 0.05).mul(step(0.5, fract(s.div(8)))).mul(hasAlley).mul(float(1).sub(isCross));
    const underLanes = lineAt(aLat, 3.8, 0.06).mul(step(0.5, fract(s.div(9)))).add(lineAt(aLat, 1.5, 0.07)).add(lineAt(aLat, 6.9, 0.07)).mul(under);
    const fade = float(1).sub(smoothstep(250, 900, camG));
    const hit = hitOf(U, p);
    const lines = U.primary.mul(kerbs.mul(0.35).add(alleyEdge.mul(0.25)).add(underLanes.mul(0.3)))
      .add(U.accent.mul(crossMid.mul(0.3).add(alleyMid.mul(0.22))))
      .add(vec3(0.85, 0.85, 0.95).mul(zebra.mul(0.12).add(stop.mul(0.2)))).add(U.accent.mul(paint.mul(0.05)))
      .mul(city.add(under).min(1)).mul(fade).mul(hit);
    // ---- the paving: near black, the streets a shade darker than the blocks, a faint unevenness
    const blocks = vec3(0.006, 0.005, 0.009), street = vec3(0.003, 0.003, 0.005);
    const asphalt = max(isCross, max(under, step(abs(aLat.sub(alley)), 4.5).mul(hasAlley)));
    const grain = (mx_noise_float(p.xz.mul(0.07)) as N).mul(0.25).add(1);
    const base = mix(blocks, street, asphalt).mul(grain).mul(look.neon ? 1 : 0.4);
    const glow = U.horizon.mul(0.3).mul(smoothstep(250, 900, camG));
    return base.add(lines).add(U.primary.mul(grid).mul(exp(camG.div(-700))).mul(hit)).add(glow).add(blastGround(U, p, !look.neon).mul(look.neon ? 1 : 1.1));
  })();
  const mesh = new Mesh(g, m);
  mesh.name = "ground:floor";
  mesh.frustumCulled = false;
  // (drawn after the buildings, which hide most of it, and before the road's surfaces, whose ground under it is then not
  // shaded too: its depth, biased, comes first; the surfaces city.ts's SURFACES_ORDER)
  mesh.renderOrder = 1;
  mesh.layers.set(NOT_IN_WATER);
  return mesh;
}

// ---------------------------------------------------------------------------------------------------------------------
// the outskirts' land (the intro and outro, 2026-12-18; the owner chose "Real land, grid far off": the outskirts' near
// grid "look terrible now, relative to the rest of the design")

/** The land beside the road where the city is not built: scrub on the verge out to FIELDS, then fields in strips
 *  FIELD_BAND across and FIELD_LEN along (each its own: rows along the road or across it, an orchard, ploughed earth or
 *  pasture, in a tone of its own), hedges between them, a dirt track out from the road now and then; the synth's grid
 *  coming back in over LAND_GRID and the plain ground's past LAND_FAR. */
export const FIELDS = 24, FIELD_BAND = 85, FIELD_LEN = 130, LAND_GRID: [number, number] = [260, 420], LAND_FAR = 420;

/** The outskirts' land (the synth's look only: the lines look keeps its plain ground), its quads from the pavement's edge
 *  to LAND_FAR each side wherever the city is not built (eased in and out over 40 m as the floor's cover is), short of
 *  the water and of a bend's fold. */
export function buildLand(r: Route, U: CityUniforms, water: Water): Mesh | null {
  const n = water.n;
  const raw = new Float32Array(n);
  for (let k = 0; k < n; k++) raw[k] = BUILT(sectionAt(r, Math.max(0, Math.min(r.length, sOf(k)))).district) ? 0 : 1;
  const land = new Float32Array(n);
  for (let k = 0; k < n; k++) { let a = 0, c = 0; for (let j = Math.max(0, k - 20); j <= Math.min(n - 1, k + 20); j++) { a += raw[j]; c++; } land[k] = a / c; }
  const pos: number[] = [], info: number[] = [], idx: number[] = [];
  const STEP = 2;
  for (const i of [0, 1] as const) {
    const side = i === 0 ? -1 : 1;
    const bend = bendLimit(r, side, n);
    for (let k = 0; k + STEP < n; k += STEP) {
      const k1 = k + STEP;
      if (land[k] < 0.01 && land[k1] < 0.01) continue;
      const out0 = Math.min(LAND_FAR, bend[k] * 0.8, water.near[i][k]), out1 = Math.min(LAND_FAR, bend[k1] * 0.8, water.near[i][k1]);
      if (out0 <= WALK_OUT + 0.5 || out1 <= WALK_OUT + 0.5) continue;
      const first = pos.length / 3;
      for (const [kk, out] of [[k, out0], [k1, out1]] as const) {
        const s = sOf(kk), f = frameAt(r, s);
        for (const lat of [side * WALK_OUT, side * out]) { pos.push(f.x + f.rx * lat, 0, f.z + f.rz * lat); info.push(lat, s, land[kk], 0); }
      }
      idx.push(first, first + 1, first + 2, first + 1, first + 3, first + 2);
    }
  }
  if (!idx.length) return null;
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(pos, 3));
  g.setAttribute("lInfo", new Float32BufferAttribute(info, 4));
  g.setIndex(idx);
  g.computeBoundingSphere();
  const m = new MeshBasicNodeMaterial({ side: DoubleSide });
  m.polygonOffset = true; m.polygonOffsetFactor = -1; m.polygonOffsetUnits = -2;
  const li = attribute("lInfo", "vec4") as N;
  const seed = (r.seed % 997) + 0.5;
  m.colorNode = Fn(() => {
    const lat = li.x, s = li.y, cov = li.z;
    const p = positionWorld as N;
    const aLat = abs(lat), side = step(0, lat);
    const camG = length(p.xz.sub(cameraPosition.xz));
    const fwS = fwidth(s).add(1e-4), fwL = fwidth(lat).add(1e-4);
    // a stripe of `half` either side of every `spacing` along x, faded as it crowds under a pixel (as the grid's)
    const stripes = (x: N, w: N, spacing: number, half: number) => {
      const dm = float(0.5).sub(abs(fract(x.div(spacing)).sub(0.5))).mul(spacing);
      const cv = float(1).sub(smoothstep(float(half).sub(w.mul(0.5)), float(half).add(w.mul(0.5)), dm));
      return cv.mul(smoothstep(2.5, 6, float(spacing).div(w)));
    };
    // ---- the fields: strips across (bands out from the verge), cut along the road at a length of their own per band
    const v0 = aLat.sub(FIELDS), band = floor(v0.div(FIELD_BAND));
    const shift = hash(band.mul(7.13).add(side.mul(3.7)).add(seed)).mul(FIELD_LEN);
    const len = float(FIELD_LEN).mul(hash(band.mul(5.31).add(side.mul(1.9)).add(seed)).mul(0.6).add(0.7));
    const cellS = floor(s.add(shift).div(len));
    const id = hash(cellS.mul(17.1).add(band.mul(131.7)).add(side.mul(57.3)).add(seed));
    const u = fract(s.add(shift).div(len)).mul(len), v = fract(v0.div(FIELD_BAND)).mul(FIELD_BAND);
    const inFields = step(0, v0);
    const tone = hash(id.mul(91.3).add(3.1)).mul(0.9).add(0.55);
    const earth = vec3(0.011, 0.010, 0.013).mul(tone);
    // (the rows' and the orchards' light: the sky's, a cool grey and a little of the horizon's colour, dimmer far off)
    const moon = vec3(0.09, 0.095, 0.12).add(U.horizon.mul(0.12)).mul(exp(camG.div(-500)).mul(0.8).add(0.2));
    const along = stripes(v, fwL, 2.4, 0.45), across = stripes(u, fwS, 2.4, 0.45);
    const dots = (() => {
      const q = vec2(u, v).div(7);
      const d = length(fract(q).sub(0.5)).mul(7);
      return float(1).sub(smoothstep(float(1.5).sub(max(fwS, fwL)), float(1.5).add(max(fwS, fwL)), d)).mul(smoothstep(2.5, 6, float(7).div(max(fwS, fwL))));
    })();
    const plough = (mx_noise_float(vec2(u.mul(0.9), v.mul(0.08)).add(id.mul(40))) as N).mul(0.5).add(0.5);
    const isAlong = step(id, 0.3), isAcross = step(0.3, id).mul(step(id, 0.55)), isOrchard = step(0.55, id).mul(step(id, 0.7));
    const isPlough = step(0.7, id).mul(step(id, 0.86)), isPasture = step(0.86, id);
    const rows = along.mul(isAlong).add(across.mul(isAcross)).mul(0.6);
    const trees = dots.mul(isOrchard);
    const field = earth.mul(float(1).add(plough.mul(isPlough).mul(0.8)).add(isPasture.mul(0.5)))
      .add(moon.mul(rows.mul(0.4))).sub(earth.mul(trees.mul(0.6))).add(moon.mul(trees.mul(0.25)));
    // the hedges between the fields (dark lines, here and there a gap), and now and then a dirt track out from the
    // verge along a field's edge, two ruts in it
    const edgeU = min(u, len.sub(u)), edgeV = min(v, float(FIELD_BAND).sub(v));
    const hedgeU = float(1).sub(smoothstep(0.8, float(1.6).add(fwS), edgeU)), hedgeV = float(1).sub(smoothstep(0.8, float(1.6).add(fwL), edgeV));
    const gaps = step(0.25, fract(s.mul(0.013).add(id)));
    const hedge = max(hedgeU, hedgeV.mul(gaps)).mul(inFields);
    const tracked = step(hash(cellS.mul(29.3).add(side.mul(11.1)).add(seed)), 0.3);
    const trackW = float(2.2).add(fwS);
    const onTrack = float(1).sub(smoothstep(trackW.sub(fwS), trackW, abs(u.sub(3)))).mul(tracked).mul(step(aLat, float(FIELDS + FIELD_BAND * 2).add(hash(cellS.add(seed)).mul(FIELD_BAND * 2))));
    const ruts = stripes(u.sub(3).add(0.8), fwS, 1.6, 0.18);
    const track = vec3(0.035, 0.032, 0.036).mul(float(1).sub(ruts.mul(0.5)));
    // ---- the verge: scrub, dry tufts catching the sky's light
    const tuft = smoothstep(0.15, 0.55, mx_noise_float(p.xz.mul(0.35)) as N).mul(smoothstep(-0.2, 0.4, mx_noise_float(p.xz.mul(0.05).add(7)) as N));
    const scrub = vec3(0.008, 0.008, 0.01).add(moon.mul(tuft.mul(0.12)));
    // (the bass's wave runs out over them from the road, on the rows, the trees and the scrub's tufts: music.ts)
    const wave = bassWave(U, aLat);
    const played = U.primary.mul(wave).mul(mix(tuft.mul(0.16), rows.add(trees.mul(0.5)).mul(0.5).add(isPlough.add(isPasture).mul(0.03)), inFields)).mul(float(1).sub(hedge));
    const near = mix(scrub, mix(field.mul(float(1).sub(hedge.mul(0.75))), track, onTrack.mul(step(FIELDS, aLat))), inFields).add(played);
    // (the fields' texture gone into the haze far off, their tones kept)
    const far = earth.mul(float(1).add(isPasture.mul(0.5)));
    const landCol = mix(near, mix(far, scrub, float(1).sub(inFields)), smoothstep(350, 900, camG));
    // ---- the synth's grid back in far out, and the plain ground's look (city.ts's surfaces) past it and where the
    // city takes over
    const fw = fwidth(p.xz) as N;
    const gridOf = (x: N, w: N, spacing: number, half: number) => {
      const dm = float(0.5).sub(abs(fract(x.div(spacing)).sub(0.5))).mul(spacing);
      const hw = max(float(half), w.mul(0.5));
      const cv = float(1).sub(smoothstep(hw.sub(w.mul(0.5)), hw.add(w.mul(0.5)), dm));
      return cv.mul(float(half).div(hw)).mul(smoothstep(2.5, 6, float(spacing).div(w.add(1e-5))));
    };
    const minor = max(gridOf(p.x, fw.x, 10, 0.05), gridOf(p.z, fw.y, 10, 0.05));
    const major = max(gridOf(p.x, fw.x, 50, 0.15), gridOf(p.z, fw.y, 50, 0.15));
    const hit = hitOf(U, p);
    const ground = vec3(0.006, 0.006, 0.009).add(U.primary.mul(max(minor.mul(0.2), major.mul(0.55)).mul(exp(camG.div(-700)))).mul(hit));
    const k = smoothstep(LAND_GRID[0], LAND_GRID[1], aLat).max(float(1).sub(cov));
    const glow = U.horizon.mul(0.3).mul(smoothstep(250, 900, camG));
    return mix(landCol, ground, k).add(glow).add(blastGround(U, p, false));
  })();
  const mesh = new Mesh(g, m);
  mesh.name = "ground:land";
  mesh.frustumCulled = false;
  mesh.renderOrder = 1;
  mesh.layers.set(NOT_IN_WATER);
  return mesh;
}

// ---------------------------------------------------------------------------------------------------------------------
// the water

export interface WaterMesh { meshes: Mesh[]; update: (cam: Vector3, fog: number) => void; target: Object3D | null; forCamera: (camera: Camera) => void }

/** The layer of what the water's mirror leaves out (small things, or low, or on the road: the traffic, the parked cars,
 *  the lots, the street furniture, the city's floor): its picture a whole second picture of the city, the fewer draws
 *  the better. The page's camera sees it too (`camera.layers.enable`); the road's mirror, a copy of that camera, also. */
export const NOT_IN_WATER = 1;
/** The layers of what only the mirrors see, and of what only the page's camera sees (city.ts's kit rings: the mirrors
 *  draw a ring of the kit coarser than the picture does, the flat walls near the camera and the stand-in boxes past
 *  them, the picture the walls in full and flat). */
export const MIRRORS_ONLY = 2, PICTURE_ONLY = 3;
/** Every mesh under an object on that layer. */
export const leaveOutOfWater = (o: Object3D) => o.traverse((c) => c.layers.set(NOT_IN_WATER));

/** The water: chunks of a band each side, on the ground's plane, its own mirror (a plane at the water, half the picture's
 *  size, blurred), broken by ripples into dashes; the sun's reflection a glittering path in it. Each chunk drawn only
 *  within WATER_SEEN of the camera: past every chunk the mirror is not drawn at all. */
export function buildWater(r: Route, U: CityUniforms, water: Water, look: { neon: boolean; samples?: number; calm?: number }): WaterMesh {
  // (at 0.4 of the picture: rippled and blurred, it shows no less than at 0.5)
  // (multisampled, `samples`: without, a thin bright line, a pier's light strip, fell between the mirror's pixels on one
  // frame and on them the next, a flicker along the piers the owner saw, 2026-12-18)
  // (calm as the road's mirror, city.ts calmMirror: the fresh picture blended into the last ones)
  const calm = look.calm ?? 0.4;
  const R = reflector({ resolutionScale: 0.4, bounces: false, generateMipmaps: calm >= 1, samples: look.samples ?? 4 }) as N;
  R.target.rotateX(-Math.PI / 2);
  // (a hair over the water: its clipping plane keeps the city's floor beside it out of the picture)
  R.target.position.y = 0.05;
  calmMirror(R, calm);
  const m = new MeshBasicNodeMaterial({ side: DoubleSide });
  m.polygonOffset = true; m.polygonOffsetFactor = -1; m.polygonOffsetUnits = -2;
  const wi = attribute("wInfo", "vec4") as N;
  m.colorNode = Fn(() => {
    const p = positionWorld as N;
    const toCam = cameraPosition.sub(p) as N;
    const view = normalize(toCam);
    const camG = length(toCam.xz);
    const t = look.neon ? U.flow : U.time;
    // the ripples: long crests across a wind, on the water itself (so a ripple stays where it is and moves only with
    // the time: measured from the camera, as at first, every step of the camera made every ripple anew, a flicker the
    // owner saw along the piers, 2026-12-18); seen at a slant they close up into bands across the line of sight, and
    // the picture shifts sideways band by band (a light's reflection a column of dashes); a long swell under them
    const along = dot(p.xz, vec2(0.6, 0.8)), across = dot(p.xz, vec2(-0.8, 0.6));
    const ca = along.mul(0.7), cx = across.mul(0.12);
    const chop = mx_noise_float(vec3(ca, cx, t.mul(0.6))) as N;
    const swell = mx_noise_float(vec3(p.x.mul(0.015), p.z.mul(0.015), t.mul(0.12))) as N;
    // (gone to an average where a ripple would be smaller than a pixel or two: there it could only shimmer)
    const fine = float(1).sub(smoothstep(0.15, 0.5, max(fwidth(ca), fwidth(cx))));
    const amp = float(0.012).div(camG.mul(0.012).add(1)).mul(fine).add(0.0015);
    const uv0 = (R.uvNode as N).add(vec2(chop.mul(amp).add(swell.mul(0.004)), 0));
    // streaked up and down, as the road's: a light a column on the water
    const LOD = 1.5;
    let acc: N = R.sample(uv0).level(LOD).rgb.mul(0.3);
    for (const [d, w] of [[0.006, 0.2], [0.013, 0.12], [0.022, 0.06]] as const) {
      acc = acc.add(R.sample(uv0.add(vec2(0, d))).level(LOD).rgb.mul(w)).add(R.sample(uv0.sub(vec2(0, d))).level(LOD).rgb.mul(w));
    }
    // the dashes: the troughs darker, the crests catching the light
    const dash = smoothstep(-0.35, 0.45, chop).mul(fine).add(float(1).sub(fine).mul(0.6));
    const fres = float(0.25).add(float(1).sub(abs(view.y)).pow(4).mul(0.75));
    const deep = vec3(0.002, 0.002, 0.005).add(U.horizon.mul(0.04).mul(fres));
    // the shores: a soft lit line where it meets the promenade, the bank or the deck
    const fromNear = abs(wi.x).sub(wi.z), toFar = wi.w.sub(abs(wi.x));
    const edge = max(smoothstep(1.2, 0, fromNear), smoothstep(1.2, 0, toFar)).mul(0.12);
    const reflect = acc.mul(fres).mul(dash.mul(0.85).add(0.25)).mul(look.neon ? 1.1 : 0.7);
    // (the bass's wave on the crests, running out from the shore: music.ts; the river under the bridge has no side of its
    // own, so none)
    const wave = look.neon ? bassWave(U, abs(wi.x)).mul(step(1, abs(wi.x))) : float(0);
    const played = U.primary.mul(wave.mul(dash.mul(dash)).mul(0.14)).add(reflect.mul(wave.mul(0.8)));
    return deep.add(reflect).add(played).add(U.primary.mul(edge)).add(blastGround(U, p, !look.neon).mul(0.6));
  })();
  // the bays' chunks: a band each side, its corners at the near and far edges (an edge the river's has no lit line: the
  // water goes on past it)
  const meshes: Mesh[] = [];
  const centres: Vector3[] = [];
  const n = water.n, bay = water.bay;
  const add = (pos: number[], info: number[], idx: number[], name: string) => {
    if (!idx.length) return;
    const g = new BufferGeometry();
    g.setAttribute("position", new Float32BufferAttribute(pos, 3));
    g.setAttribute("wInfo", new Float32BufferAttribute(info, 4));
    g.setIndex(idx);
    g.computeBoundingSphere();
    const mesh = new Mesh(g, m);
    mesh.name = `ground:${name}:${meshes.length}`;
    mesh.renderOrder = 1;
    meshes.push(mesh);
    centres.push(g.boundingSphere!.center.clone().setY(g.boundingSphere!.radius));
  };
  const NO_EDGE = 1e4;
  for (let c0 = 0; c0 < n; c0 += Math.round(WATER_CHUNK / DS)) {
    const c1 = Math.min(n - 1, c0 + Math.round(WATER_CHUNK / DS));
    const pos: number[] = [], info: number[] = [], idx: number[] = [];
    for (const i of [0, 1] as const) {
      const side = i === 0 ? -1 : 1;
      let prev = -1;
      for (let k = c0; k <= c1; k++) {
        if (!isFinite(bay.near[i][k])) { prev = -1; continue; }
        const f = frameAt(r, sOf(k));
        const a = bay.near[i][k], b = bay.far[i][k], o = bay.open[i][k];
        const first = pos.length / 3;
        for (const lat of [a, b]) {
          pos.push(f.x + f.rx * side * lat, 0.02, f.z + f.rz * side * lat);
          info.push(side * lat, sOf(k), o & 1 ? -NO_EDGE : a, o & 2 ? NO_EDGE : b);
        }
        if (prev >= 0) idx.push(prev, first, prev + 1, prev + 1, first, first + 1);
        prev = first;
      }
    }
    add(pos, info, idx, "water");
  }
  // the river, each side: its rungs along it from the deck's edge to its end, in steps of 60 m along them; the lit lines
  // at the deck's edge and its banks (none where a bay opens off it)
  const rv = water.river;
  if (rv) {
    for (const i of [0, 1] as const) {
      const rungs = riverRungs(r, rv, i);
      if (rungs.length < 2) continue;
      const J = Math.max(1, Math.ceil(rv.end[i] / 60));
      const pos: number[] = [], info: number[] = [], idx: number[] = [];
      rungs.forEach((q, ri) => {
        const toBank = Math.max(0, Math.min(q.t - rv.t0, rv.t1 - q.t)), onBank = toBank < 0.01;
        for (let j = 0; j <= J; j++) {
          const u = q.u0 + ((q.u1 - q.u0) * j) / J, along = Math.abs(u - q.u0);
          const [x, z] = riverXZ(rv, q.t, u);
          let edge = toBank;
          if (onBank && Math.abs(u) < 400) {
            const [bx, bz] = riverXZ(rv, q.t + (q.t <= rv.t0 + 0.01 ? -2 : 2), u);
            if (onBay(r, water, bx, bz, q.t <= rv.t0 + 0.01 ? rv.s0 : rv.s1)) edge = NO_EDGE;
          }
          pos.push(x, 0.02, z);
          info.push(along, 0, 0, along + edge);
        }
        if (ri > 0) {
          const a = (ri - 1) * (J + 1), b = ri * (J + 1);
          for (let j = 0; j < J; j++) idx.push(a + j, b + j, a + j + 1, a + j + 1, b + j, b + j + 1);
        }
      });
      add(pos, info, idx, "river");
    }
  }
  // (within the haze's reach and no further: past 1.8 / density the air hides all but a tenth of it, and its mirror is
  // a whole second picture of the city; 580 m on the highway, 480 on the waterfront)
  const update = (cam: Vector3, fog: number) => {
    const seen = Math.min(WATER_SEEN, 1.8 / Math.max(fog, 1e-4));
    meshes.forEach((mesh, i) => {
      const c = centres[i];
      mesh.visible = Math.hypot(cam.x - c.x, cam.z - c.z) - c.y < seen;
    });
  };
  // the mirror's camera: a copy of the page's, its first layer only (the reflector makes its copy once, on its first
  // picture; this one is made first)
  const forCamera = (camera: Camera) => {
    const vc = camera.clone();
    vc.layers.set(0);
    vc.layers.enable(MIRRORS_ONLY);
    (R.reflector as { virtualCameras: Map<Camera, Camera> }).virtualCameras.set(camera, vc);
  };
  return { meshes, update, target: meshes.length ? (R.target as Object3D) : null, forCamera };
}
