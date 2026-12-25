// The night drive's shore (the world plan's phase 5, section 4: the waterfront's "lit shoreline and sea wall, piers,
// container cranes, ships"), along the water ground.ts plans, built from pieces of its own and drawn as the buildings are
// (kit-draw.ts: near-black forms, their edges lit, the lines lit by the music):
//   - a sea wall wherever water meets land (the promenade's edge, the far bank, the river's banks), a strip of light
//     along its top: the lit shoreline, doubled in the water;
//   - piers out from the promenade into a wide bay, on piles, lamps along them, a red light at the end;
//   - lamps along the promenade;
//   - on a bay's far bank, where it runs long and wide, a port: a row of ship-to-shore cranes, their booms out over the
//     water, a ship or two moored under them stacked with containers, and a yard of containers behind.
// Planned before the city, so its buildings keep out of the port (the skyline stood where the yard goes).
import { Color, Group, Matrix4, type Material } from "three";
import { Soup, NONE, DIM, BRIGHT, atY, type V3, type Part } from "./kit-geo.ts";
import type { Piece } from "./kit-pieces.ts";
import type { Building, Placement } from "./kit-build.ts";
import { drawBuildings, type Sited, type KitUniforms } from "./kit-draw.ts";
import { frameAt, sectionAt, stream, type Route, type RouteSection } from "./route.ts";
import { hashKey } from "../../../planner/src/library/rng.ts";
import { QUAY, sOf, onBay, riverRungs, type Water } from "./ground.ts";
import { riverXZ, type KeepOut } from "./landmarks-plan.ts";

// ---------------------------------------------------------------------------------------------------------------------
// the pieces (each in its own frame: x across, y up, z along; the road's -z is forward)

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const crs = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: V3): V3 => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const along = (a: V3, b: V3) => Math.abs(a[2] - b[2]) > 0.3 && Math.abs(a[0] - b[0]) < 1e-6 && Math.abs(a[1] - b[1]) < 1e-6;

/** A square bar from p0 to p1, `w` across: its four long edges of class `long`, its ends' of `ends`. */
function strut(s: Soup, p0: V3, p1: V3, w: number, part: Part, long: number, ends = NONE): void {
  const u = unit(sub(p1, p0));
  const ref: V3 = Math.abs(u[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  const a = unit(crs(u, ref)), b = crs(u, a), h = w / 2;
  const c = [45, 135, 225, 315].map((d) => { const t = (d * Math.PI) / 180; return [0, 1, 2].map((i) => h * (Math.cos(t) * a[i] + Math.sin(t) * b[i])) as V3; });
  const at = (p: V3, o: V3): V3 => [p[0] + o[0], p[1] + o[1], p[2] + o[2]];
  for (let k = 0; k < 4; k++) {
    const ck = c[k], cn = c[(k + 1) % 4];
    s.quad(at(p0, ck), at(p0, cn), at(p1, cn), at(p1, ck), part, ends, long, ends, long);
  }
}

/** A stretch of sea wall: a unit long along z (stretched), 1.1 m over the water, 0.7 m thick; its top's long edges
 *  and its foot at the water dim, a strip of light along its top. */
function seaWall(): Soup {
  const s = new Soup(), h = 1.1, t = 0.35;
  s.box(-t, 0, -0.5, t, h, 0.5, "shell", (a, b) => (along(a, b) && (atY(h)(a, b) || atY(0)(a, b)) ? DIM : NONE), "z0 z1 y0");
  s.box(-0.08, h, -0.5, 0.08, h + 0.07, 0.5, "light", NONE, "z0 z1 y0");
  return s;
}

/** A pier's deck: a unit long along z (stretched), 5 m wide, its top at 1.0 m; its outer edges lit, a strip of light
 *  along each side. */
function pierDeck(): Soup {
  const s = new Soup(), w = 2.5, top = 1.0, slab = 0.35;
  s.box(-w, top - slab, -0.5, w, top, 0.5, "shell", (a, b) => (along(a, b) ? (atY(top - slab)(a, b) ? BRIGHT : DIM) : NONE));
  // (its light strips wide enough not to fall between pixels a hundred metres off)
  for (const x of [-w + 0.3, w - 0.3]) s.box(x - 0.1, top, -0.5, x + 0.1, top + 0.08, 0.5, "light", NONE, "z0 z1 y0");
  return s;
}

/** A pile under a pier: 0.5 m square, from the water to the deck. */
function pile(): Soup {
  const s = new Soup();
  strut(s, [0, 0, 0], [0, 0.66, 0], 0.5, "trim", DIM);
  return s;
}

/** A lamp on a promenade or a pier: a post 4.5 m tall, an arm toward -x, a head of light under it. */
function lamp(): Soup {
  const s = new Soup();
  s.box(-0.08, 0, -0.08, 0.08, 4.5, 0.08, "trim", DIM, "y0");
  s.box(-1.1, 4.4, -0.06, 0.08, 4.52, 0.06, "trim", DIM);
  s.box(-1.15, 4.18, -0.22, -0.55, 4.4, 0.22, "light", NONE, "y1");
  return s;
}

/** A pier's end: a short mast with a red light. */
function pierEnd(): Soup {
  const s = new Soup();
  s.box(-0.1, 0, -0.1, 0.1, 3.2, 0.1, "trim", DIM, "y0");
  s.box(-0.25, 3.2, -0.25, 0.25, 3.7, 0.25, "beacon");
  return s;
}

/** A ship-to-shore crane, its boom out toward -x over the water: four legs on the quay (18 m across, 14 along), its
 *  portal at 38 m, the boom at 41 m from 58 m out over the water to 26 m back, an A-frame to 64 m with stays to the
 *  boom's ends, the machinery house on the back of the boom, a trolley out over the water with its lights under it, a
 *  beacon on top and at the boom's tip. */
export const CRANE_REACH = 58;
function crane(): Soup {
  const s = new Soup(), X = 9, Z = 7, P = 38, B = 41, A = 64;
  for (const x of [-X, X]) for (const z of [-Z, Z]) strut(s, [x, 0, z], [x, P, z], 1.4, "shell", x < 0 ? BRIGHT : DIM, DIM);
  // the portal's beams, across and along, and a brace low across each side
  for (const z of [-Z, Z]) { strut(s, [-X, P, z], [X, P, z], 1.4, "shell", BRIGHT); strut(s, [-X, 9, z], [X, 9, z], 0.9, "trim", DIM); }
  for (const x of [-X, X]) strut(s, [x, P, -Z], [x, P, Z], 1.2, "shell", DIM);
  // the boom: two girders along x, a deck of light under them, a zigzag between
  for (const z of [-3.2, 3.2]) {
    strut(s, [-CRANE_REACH, B, z], [26, B, z], 1.1, "shell", BRIGHT, DIM);
    strut(s, [-CRANE_REACH + 4, B + 3, z], [22, B + 3, z], 0.6, "trim", DIM);
    for (let x = -CRANE_REACH + 4; x < 22; x += 8) strut(s, [x, B, z], [x + 4, B + 3, z], 0.3, "trim", DIM);
  }
  s.box(-CRANE_REACH, B - 0.75, -2.4, 26, B - 0.6, 2.4, "light", NONE);
  // the A-frame and its stays
  for (const z of [-3.2, 3.2]) {
    strut(s, [-X, P, z], [0, A, z * 0.6], 1.0, "shell", BRIGHT);
    strut(s, [X, P, z], [0, A, z * 0.6], 1.0, "shell", DIM);
    strut(s, [0, A, z * 0.6], [-CRANE_REACH + 2, B + 3, z], 0.25, "trim", DIM);
    strut(s, [0, A, z * 0.6], [24, B + 3, z], 0.25, "trim", DIM);
  }
  // the machinery house, the trolley and its lights, the beacons
  s.box(8, B + 0.5, -3.6, 24, B + 6, 3.6, "shell", (a, b) => (atY(B + 6)(a, b) ? BRIGHT : DIM));
  s.box(9, B + 2.2, 3.61, 23, B + 3.4, 3.62, "glass");
  s.box(-34, B - 3.2, -2.6, -26, B - 0.8, 2.6, "shell", DIM);
  s.box(-33, B - 3.5, -2, -27, B - 3.2, 2, "light", NONE);
  s.box(-0.5, A, -0.5, 0.5, A + 1.0, 0.5, "beacon");
  s.box(-CRANE_REACH - 0.6, B - 0.2, -0.5, -CRANE_REACH + 0.4, B + 0.8, 0.5, "beacon");
  return s;
}

/** A shipping container: 12.2 m along z, 2.6 m across and high; its top's long edges lit, its corners and six ribs a
 *  side dim. */
export const BOX_L = 12.2, BOX_W = 2.6, BOX_H = 2.6;
function container(): Soup {
  const s = new Soup(), x = BOX_W / 2, z = BOX_L / 2, h = BOX_H;
  s.box(-x, 0, -z, x, h, z, "shell", (a, b) => (atY(h)(a, b) && along(a, b) ? BRIGHT : Math.abs(a[1] - b[1]) > 1 ? DIM : NONE), "y0");
  for (const sx of [-x - 0.01, x + 0.01]) {
    for (let k = 1; k < 7; k++) {
      const zz = -z + (k * BOX_L) / 7;
      const Q: V3[] = [[sx, 0.15, zz - 0.04], [sx, 0.15, zz + 0.04], [sx, h - 0.15, zz + 0.04], [sx, h - 0.15, zz - 0.04]];
      s.quad(Q[0], Q[1], Q[2], Q[3], "trim", NONE, DIM, NONE, NONE);
    }
  }
  return s;
}

/** A container ship, its bow toward -z: 160 m long, 26 m across, its deck 12 m over the water; the hull's top edges lit
 *  and its waterline dim, the bow a wedge; the bridge's block at the stern with its rows of windows and the wheelhouse's
 *  band of glass, its wings, a funnel with a band of light, a mast at the bow with a light. Its containers are placed
 *  apart (instances of the container). */
export const SHIP_L = 160, SHIP_W = 26, SHIP_DECK = 12;
function ship(): Soup {
  const s = new Soup(), X = SHIP_W / 2, Z0 = -SHIP_L / 2, Z1 = SHIP_L / 2, bow = Z0 + 24, D = SHIP_DECK;
  const line = (top: boolean, foot: boolean) => (a: V3, b: V3) => (Math.abs(a[1] - b[1]) < 1e-6 ? (Math.abs(a[1] - D) < 1e-6 ? (top ? BRIGHT : NONE) : Math.abs(a[1]) < 1e-6 ? (foot ? DIM : NONE) : NONE) : NONE);
  // the sides, the stern, the bow's two faces, the deck
  for (const x of [-X, X]) {
    const P: V3[] = [[x, 0, bow], [x, 0, Z1], [x, D, Z1], [x, D, bow]];
    const e = line(true, true);
    if (x > 0) s.quad(P[0], P[1], P[2], P[3], "shell", e(P[0], P[1]), e(P[1], P[2]), e(P[2], P[3]), e(P[3], P[0]));
    else s.quad(P[1], P[0], P[3], P[2], "shell", e(P[1], P[0]), e(P[0], P[3]), e(P[3], P[2]), e(P[2], P[1]));
    const tip: V3 = [0, 0, Z0], tipT: V3 = [0, D + 1.5, Z0 - 2];
    const Q: V3[] = [[x, 0, bow], tip, tipT, [x, D, bow]];
    if (x > 0) s.quad(Q[1], Q[0], Q[3], Q[2], "shell", DIM, BRIGHT, BRIGHT, BRIGHT);
    else s.quad(Q[0], Q[1], Q[2], Q[3], "shell", DIM, BRIGHT, BRIGHT, BRIGHT);
  }
  s.box(-X, 0, Z1 - 0.01, X, D, Z1, "shell", (a, b) => (Math.abs(a[1] - b[1]) < 1e-6 && Math.abs(a[1] - D) < 1e-6 ? BRIGHT : NONE), "x0 x1 y0 z0");
  s.quad([-X, D, Z1], [X, D, Z1], [X, D, bow], [-X, D, bow], "trim", NONE, NONE, NONE, NONE);
  s.tri([-X, D, bow], [X, D, bow], [0, D + 1.5, Z0 - 2], "trim", NONE, NONE, NONE);
  // the bridge's block: decks of windows, the wheelhouse's band, its wings out over the sides
  const B0 = Z1 - 26, B1 = Z1 - 10, top = D + 26;
  s.box(-X + 2, D, B0, X - 2, top, B1, "shell", (a, b) => (Math.abs(a[1] - top) < 1e-6 ? BRIGHT : Math.abs(a[1] - b[1]) > 1 ? DIM : NONE), "y0");
  for (let y = D + 3; y < top - 6; y += 3.6) {
    s.box(-X + 2.5, y, B0 - 0.02, X - 2.5, y + 1.3, B0, "glass", NONE, "z1");
    for (const x of [-X + 1.99, X - 1.99]) s.box(Math.min(x, x + (x > 0 ? 0.02 : -0.02)), y, B0 + 1, Math.max(x, x + (x > 0 ? 0.02 : -0.02)), y + 1.3, B1 - 1, "glass");
  }
  s.box(-X - 1.5, top - 4, B0 - 0.6, X + 1.5, top - 0.6, B0 + 5, "shell", (a, b) => (Math.abs(a[1] - (top - 4)) < 1e-6 ? BRIGHT : NONE));
  s.box(-X - 1.4, top - 3.2, B0 - 0.62, X + 1.4, top - 1.6, B0 - 0.6, "glass", NONE, "z1");
  // the funnel, its band of light; the mast at the bow and its light; a light at the stern
  s.box(-3.5, top, B1 - 5, 3.5, top + 9, B1 + 1, "shell", (a, b) => (Math.abs(a[1] - b[1]) > 1 ? DIM : BRIGHT), "y0");
  s.box(-3.55, top + 6, B1 - 5.05, 3.55, top + 7.2, B1 + 1.05, "light", NONE, "y0 y1");
  strut(s, [0, D + 1, bow + 6], [0, D + 16, bow + 6], 0.5, "trim", DIM);
  s.box(-0.4, D + 16, bow + 5.6, 0.4, D + 16.8, bow + 6.4, "beacon");
  s.box(-0.3, top + 9, B1 - 2.3, 0.3, top + 9.6, B1 - 1.7, "beacon");
  return s;
}

const piece = (name: string, make: () => Soup): Piece => ({ name, style: "any", role: "top", bays: 0, floors: 0, height: 0, make });
export const SHORE: Record<string, Piece> = Object.fromEntries([
  piece("sh.wall", seaWall), piece("sh.pier", pierDeck), piece("sh.pile", pile), piece("sh.lamp", lamp),
  piece("sh.end", pierEnd), piece("sh.crane", crane), piece("sh.box", container), piece("sh.ship", ship),
].map((p) => [p.name, p]));

// ---------------------------------------------------------------------------------------------------------------------
// the plan

/** A piece where it stands, in the world, and the colour it is drawn in (an index into the shore's colours). */
interface Put { p: Placement; col: number }
export interface ShoreStats { walls: number; piers: number; cranes: number; ships: number; containers: number }
export interface Shore { puts: Put[]; colours: Color[]; keep: KeepOut[]; stats: ShoreStats }

/** The turn that points a piece's -z along (dx, dz) (as the road's frame's: -heading). */
const turnTo = (dx: number, dz: number): number => -Math.atan2(dx, -dz);
/** A piece's own offset (x across, z along) in the world, for a turn. */
const offset = (turn: number, x: number, z: number): [number, number] => [x * Math.cos(turn) + z * Math.sin(turn), -x * Math.sin(turn) + z * Math.cos(turn)];

/** The shore of the song's water: its sea walls, piers, lamps and ports, placed in the world. */
export function planShore(r: Route, w: Water): Shore {
  const puts: Put[] = [], keep: KeepOut[] = [];
  const colours: Color[] = [];
  const colourOf = new Map<string, number>();
  const col = (hex: string): number => {
    let i = colourOf.get(hex);
    if (i === undefined) { i = colours.length; colours.push(new Color(hex)); colourOf.set(hex, i); }
    return i;
  };
  const secAt = (s: number): RouteSection => sectionAt(r, Math.max(0, Math.min(r.length, s)));
  const stats: ShoreStats = { walls: 0, piers: 0, cranes: 0, ships: 0, containers: 0 };
  const put = (piece: string, x: number, y: number, z: number, rot: number, c: number, sx = 1, sy = 1, sz = 1, floor = 0, bay = 0) => puts.push({ p: { piece, x, y, z, rot, sx, sy, sz, floor, bay }, col: c });
  /** A point on a side (0 left, 1 right) at sample k, `lat` out. */
  const pt = (k: number, i: 0 | 1, lat: number): [number, number] => { const f = frameAt(r, sOf(k)); const side = i === 0 ? -1 : 1; return [f.x + f.rx * side * lat, f.z + f.rz * side * lat]; };
  const wall = (a: [number, number], b: [number, number], c: number) => {
    const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz);
    if (l < 0.5) return;
    put("sh.wall", (a[0] + b[0]) / 2, 0, (a[1] + b[1]) / 2, turnTo(dx, dz), c, 1, 1, l + 0.3);
    stats.walls++;
  };
  const STEP = 4;
  for (const i of [0, 1] as const) {
    // (the bays: the river's walls are its own, below; where a bay meets the river, no wall: water both sides)
    const near = w.bay.near[i], far = w.bay.far[i], open = w.bay.open[i];
    // the runs of water along this side
    let k = 0;
    while (k < w.n) {
      if (!isFinite(near[k])) { k++; continue; }
      const k0 = k;
      while (k < w.n && isFinite(near[k])) k++;
      const k1 = k - 1;
      const sec = secAt(sOf((k0 + k1) / 2));
      const cNear = col(sec.colours.secondary), cFar = col(sec.colours.primary);
      // the near edge's wall (none along the deck: the river comes up to it), the far bank's; a wall across where either
      // steps (the river's bank where the bay meets it) and at the run's ends
      for (let j = k0; j + STEP <= k1; j += STEP) {
        const j1 = j + STEP, shut = (b: number) => !(open[j] & b) && !(open[j1] & b);
        if (shut(1) && near[j] > 12 && near[j1] > 12 && Math.abs(near[j] - near[j1]) < 1) wall(pt(j, i, near[j]), pt(j1, i, near[j1]), cNear);
        if (shut(2)) {
          if (Math.abs(far[j] - far[j1]) < 8) wall(pt(j, i, far[j]), pt(j1, i, far[j1]), cFar);
          else wall(pt(j1, i, Math.min(far[j], far[j1])), pt(j1, i, Math.max(far[j], far[j1])), cFar);
        }
        if (shut(1) && Math.abs(near[j] - near[j1]) >= 1) wall(pt(j1, i, Math.min(near[j], near[j1])), pt(j1, i, Math.max(near[j], near[j1])), cNear);
      }
      for (const j of [k0, k1]) if (far[j] - near[j] > 1) wall(pt(j, i, Math.max(near[j], 8.5)), pt(j, i, far[j]), cFar);

      // the promenade's lamps and the piers, along a bay's near edge
      const rnd = stream(hashKey(sec.style, `drive:shore:${i}:${Math.round(sOf(k0))}`));
      const warm = col("#ffd9a8");
      let nextPier = k0 + Math.round((60 + rnd() * 80) / 2);
      for (let j = k0 + 6; j < k1 - 6; j++) {
        if (Math.abs(near[j] - QUAY) > 0.5) continue;
        const s = sOf(j);
        const f = frameAt(r, s), side = i === 0 ? -1 : 1;
        if (j % 13 === 0) {
          const [x, z] = pt(j, i, QUAY - 1.2);
          // (the arm out over the walk, away from the water)
          put("sh.lamp", x, 0.14, z, -f.heading + (side < 0 ? Math.PI : 0), warm);
        }
        if (j >= nextPier) {
          nextPier = j + Math.round((140 + rnd() * 90) / 2);
          const width = far[j] - near[j];
          const len = Math.min(85, width * 0.42);
          if (width < 90 || j < k0 + 25 || j > k1 - 25 || !isFinite(near[j - 6]) || !isFinite(near[j + 6]) || Math.abs(near[j + 6] - QUAY) > 0.5) continue;
          // (along the pier: out from the road; its piece's -z out over the water)
          const [x0, z0] = pt(j, i, QUAY), [x1, z1] = pt(j, i, QUAY + len);
          const turn = turnTo(x1 - x0, z1 - z0);
          put("sh.pier", (x0 + x1) / 2, 0, (z0 + z1) / 2, turn, cNear, 1, 1, len);
          for (let d = 6; d < len; d += 8) for (const sx of [-2, 2]) {
            const [ox, oz] = offset(turn, sx, -d);
            put("sh.pile", x0 + ox, 0, z0 + oz, turn, cNear);
          }
          for (let d = 12; d < len - 4; d += 16) {
            const [ox, oz] = offset(turn, 2.2, -d);
            put("sh.lamp", x0 + ox, 1.0, z0 + oz, turn, warm);
          }
          const [ex, ez] = offset(turn, 0, -len + 1);
          put("sh.end", x0 + ex, 1.0, z0 + ez, turn, cNear);
          stats.piers++;
        }
      }

      // a port on the far bank: where a bay (not the river) runs wide (over 130 m) and its bank steady for 300 m or more
      let best = -1, bestLen = 0;
      const wide = (j: number) => far[j] - near[j] >= 130 && near[j] > 12 && !(open[j] & 1);
      for (let j = k0; j <= k1; ) {
        if (!wide(j)) { j++; continue; }
        const a = j;
        while (j <= k1 && wide(j) && Math.abs(far[j] - far[a]) < 25) j++;
        if (j - a > bestLen) { bestLen = j - a; best = a; }
      }
      if (best < 0 || bestLen * 2 < 300 || rnd() < 0.2) continue;
      const pa = best + 20, pb = best + bestLen - 20;
      const cCrane = col(sec.colours.accent);
      const boxCols = [col(sec.colours.primary), col(sec.colours.secondary), col(sec.colours.accent), col("#ff8a3d")];
      const side = i === 0 ? -1 : 1;
      // the cranes, every 45 m along the bank, 12 m in from it, their booms toward the road
      let nc = 0;
      for (let j = pa; j <= pb && nc < 6; j += 23) {
        const [x, z] = pt(j, i, far[j] + 12);
        const f = frameAt(r, sOf(j));
        // (the piece's -x toward the road: on the left the road is +x of its frame)
        put("sh.crane", x, 0, z, -f.heading + (side < 0 ? Math.PI : 0), cCrane, 1, 1, 1, 0, nc);
        nc++; stats.cranes++;
      }
      // the yard behind: rows of stacks along the bank
      for (let j = pa; j <= pb; j += 7) {
        const f = frameAt(r, sOf(j));
        for (let row = 0; row < 6; row++) {
          if (rnd() < 0.18) continue;
          const lat = far[j] + 26 + row * 3.4 + (row >= 3 ? 4 : 0);
          const [x, z] = pt(j, i, lat);
          const tiers = 1 + Math.floor(rnd() * rnd() * 4.5);
          for (let t = 0; t < tiers; t++) { put("sh.box", x, t * BOX_H, z, -f.heading, boxCols[Math.floor(rnd() * 4)]); stats.containers++; }
        }
      }
      // the ships, moored along the bank under the cranes, stacked with containers
      const nShips = bestLen * 2 > 420 ? 2 : 1;
      for (let q = 0; q < nShips; q++) {
        const jc = Math.round(pa + ((pb - pa) * (q + 0.5)) / nShips);
        const [xa, za] = pt(jc - 30, i, far[jc - 30] - SHIP_W / 2 - 3), [xb, zb] = pt(jc + 30, i, far[jc + 30] - SHIP_W / 2 - 3);
        const turn = turnTo(xb - xa, zb - za) + (rnd() < 0.5 ? Math.PI : 0);
        const [x, z] = pt(jc, i, far[jc] - SHIP_W / 2 - 3);
        put("sh.ship", x, 0, z, turn, cCrane, 1, 1, 1, 40 + q * 10, 0);
        stats.ships++;
        for (let bz = -SHIP_L / 2 + 30; bz < SHIP_L / 2 - 30; bz += BOX_L + 0.4) {
          for (let bx = -SHIP_W / 2 + 2.2; bx <= SHIP_W / 2 - 2.2; bx += BOX_W + 0.15) {
            const tiers = Math.floor(rnd() * 4.2);
            for (let t = 0; t < tiers; t++) {
              const [ox, oz] = offset(turn, bx, bz);
              put("sh.box", x + ox, SHIP_DECK + t * BOX_H, z + oz, turn, boxCols[Math.floor(rnd() * 4)]);
              stats.containers++;
            }
          }
        }
      }
      // the city keeps out of the port's land
      for (let j = pa; j <= pb; j += 15) {
        const f = frameAt(r, sOf(j));
        const mid = far[j] + 45;
        const [x, z] = pt(j, i, mid);
        keep.push({ x, z, heading: f.heading, hx: 42, hz: 17 });
      }
    }
  }
  // the river's walls (its course straight, landmarks-plan.ts): along each bank from the deck's edge out to its end, but
  // where a bay opens off it, and across its ends
  const rv = w.river;
  if (rv) {
    const cBank = col(secAt((rv.s0 + rv.s1) / 2).colours.primary);
    for (const i of [0, 1] as const) {
      const rungs = riverRungs(r, rv, i);
      if (rungs.length < 2) continue;
      for (const q of [rungs[0], rungs[rungs.length - 1]]) {
        const onA = Math.abs(q.t - rv.t0) < 0.01;
        if (!onA && Math.abs(q.t - rv.t1) >= 0.01) continue;
        const out = onA ? -2 : 2, N = Math.max(1, Math.ceil(Math.abs(q.u1 - q.u0) / 8));
        const at = (j: number) => riverXZ(rv, q.t, q.u0 + ((q.u1 - q.u0) * j) / N);
        let from = -1;
        for (let j = 0; j <= N; j++) {
          let shut = j < N;
          if (shut) {
            const um = q.u0 + ((q.u1 - q.u0) * (j + 0.5)) / N;
            if (Math.abs(um) < 400) { const [bx, bz] = riverXZ(rv, q.t + out, um); shut = !onBay(r, w, bx, bz, onA ? rv.s0 : rv.s1); }
          }
          if (shut && from < 0) from = j;
          if (!shut && from >= 0) { wall(at(from), at(j), cBank); from = -1; }
        }
      }
      const a = rungs[0], b = rungs[rungs.length - 1];
      wall(riverXZ(rv, a.t, a.u1), riverXZ(rv, b.t, b.u1), cBank);
    }
  }
  return { puts, colours, keep, stats };
}

/** The shore drawn: one Sited a colour (kit-draw.ts: an instanced mesh a kind of piece). */
export function buildShore(sh: Shore, U: KitUniforms, mats: { pieces: Material; caps: Material }): Group {
  const byCol = new Map<number, Placement[]>();
  for (const { p, col } of sh.puts) { let l = byCol.get(col); if (!l) byCol.set(col, (l = [])); l.push(p); }
  const sited: Sited[] = [...byCol].map(([c, list], k) => ({
    b: { seed: 9100 + k * 37, style: "mega", shape: "rect", floors: 0, height: 0, segments: 0, top: "", pattern: "", placements: list, caps: [], extent: [0, 0], signature: "" } as unknown as Building,
    at: new Matrix4(), col: sh.colours[c], win: 0, lit: 2,
  }));
  const g = sited.length ? drawBuildings(sited, U, mats, false, SHORE).group : new Group();
  g.name = "shore";
  return g;
}
