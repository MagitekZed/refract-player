// The night drive's freeway (the world plan's phase 3, docs/DRIVE-WORLD-PLAN.md section 1; the owner, 2026-12-17: "yes,
// freeway as the spine"): the road a freeway the whole way, its height by district (route.ts, DECK), and its own kit,
// made like the buildings' (kit-geo.ts's soup, every edge its line; drawn by kit-draw.ts, its lines lit by the music):
//   - the deck: a slab with a lit fascia, open underneath where it stands high enough (city.ts's surfaces draw it, by
//     deckUnder here), on hammerhead pylons every half bar;
//   - light towers along the highway;
//   - a gantry before every change of district, its sign naming the district ahead (a made-up name from the seed and the
//     section's music: the same music, the same place; never a real place's, never Night City's);
//   - decks crossing the highway above and below it (planned before the city, so the buildings keep clear of them), a
//     break's overpass;
//   - skybridges between the towers over the downtown deck.
// Everything placed is in the road's frame (city.ts's `placed`: local -z along the road, +x to its right).

import { CanvasTexture, Color, Float32BufferAttribute, Group, Mesh, PlaneGeometry, SRGBColorSpace, Matrix4, type Material } from "three";
import { MeshBasicNodeMaterial } from "three/webgpu";
import { texture, float } from "three/tsl";
import { Soup, NONE, DIM, BRIGHT, atX, atY, atZ, vertical, type V3 } from "./kit-geo.ts";
import { drawBuildings, type Sited, type KitUniforms } from "./kit-draw.ts";
import type { Piece } from "./kit-pieces.ts";
import type { Building, Placement } from "./kit-build.ts";
import { frameAt, sectionAt, stream, ROAD_HALF, type Route, type RouteSection } from "./route.ts";
import { hashKey } from "../../../planner/src/library/rng.ts";
import { inSpan, type Bridge } from "./landmarks-plan.ts";
import { DECK_SLAB, BARRIER_TOP, PYLON_LEAST, EXIT_HALF, deckUnder, districtName, type Crossing, type Gantry, type Exit } from "./freeway-plan.ts";
export * from "./freeway-plan.ts";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

// ---------------------------------------------------------------------------------------------------------------------
// the pieces

/** A pylon's column: 2.2 m square, a unit high (stretched to its height), its corners lit. */
function column(): Soup {
  return new Soup().box(-1.1, 0, -1.1, 1.1, 1, 1.1, "shell", (a, b) => (vertical(a, b) ? BRIGHT : NONE), "y0 y1");
}

/** A pylon's hammerhead: 14.4 m across the road under the deck, tapering to the column; its sloped edges and its foot
 *  lit, its top (under the slab) dim. */
function hammerhead(): Soup {
  const s = new Soup(), w = 7.2, f = 1.4, d = 1.3, h = 1.6;
  for (const z of [d, -d]) {
    const flip = z < 0;
    const P: V3[] = [[-f, -h, z], [f, -h, z], [w, 0, z], [-w, 0, z]];
    const [a, b, c, e] = flip ? [P[1], P[0], P[3], P[2]] : P;
    s.quad(a, b, c, e, "shell", BRIGHT, BRIGHT, DIM, BRIGHT);
  }
  // the sloped undersides and the foot
  s.quad([-w, 0, d], [-f, -h, d], [-f, -h, -d], [-w, 0, -d], "shell", NONE, DIM, NONE, DIM);
  s.quad([f, -h, d], [w, 0, d], [w, 0, -d], [f, -h, -d], "shell", NONE, DIM, NONE, DIM);
  s.quad([-f, -h, -d], [f, -h, -d], [f, -h, d], [-f, -h, d], "shell", NONE, NONE, NONE, NONE);
  // the ends
  s.quad([w, 0, d], [w, 0, -d], [w, 0.001, -d], [w, 0.001, d], "shell", NONE, NONE, NONE, NONE);
  return s;
}

/** A light tower's mast: a unit high (stretched). */
function mast(): Soup {
  return new Soup().box(-0.35, 0, -0.35, 0.35, 1, 0.35, "trim", (a, b) => (vertical(a, b) && atX(0.35)(a, b) ? DIM : NONE), "y0 y1");
}
/** A light tower's head: a bar along the road, a cage round it, four lamps under it. */
function towerHead(): Soup {
  const s = new Soup();
  s.box(-0.5, -0.2, -3, 0.5, 0.35, 3, "shell", (a, b) => (atY(-0.2)(a, b) ? BRIGHT : DIM));
  for (const z of [-2.3, -0.8, 0.8, 2.3]) s.box(-0.42, -0.55, z - 0.5, 0.42, -0.2, z + 0.5, "light", NONE, "y1");
  s.box(-0.06, 0.35, -0.06, 0.06, 2.2, 0.06, "trim", DIM, "y0");
  s.box(-0.18, 2.2, -0.18, 0.18, 2.55, 0.18, "beacon");
  return s;
}

/** The gantry's span: posts on the deck's edge either side, a box truss across over the lanes, two sign backings. */
export const GANTRY_POST = ROAD_HALF + 0.2, GANTRY_LOW = 6.4, GANTRY_HIGH = 7.6;
/** The signs it carries (their centre across the road, their width and height, their bottom over the deck). */
export const GANTRY_SIGNS: { x: number; w: number; h: number; y: number }[] = [{ x: 3.4, w: 7.2, h: 2.4, y: 3.85 }, { x: -4.1, w: 4.6, h: 1.5, y: 4.75 }];
function gantry(): Soup {
  const s = new Soup(), P = GANTRY_POST, lo = GANTRY_LOW, hi = GANTRY_HIGH, t = 0.22;
  for (const x of [-P, P]) s.box(x - 0.25, 0, -0.35, x + 0.25, hi + 0.3, 0.35, "shell", (a, b) => (vertical(a, b) && atZ(0.35)(a, b) ? BRIGHT : NONE), "y0");
  // the chords, top and bottom, front and back
  for (const z of [-0.7, 0.7]) {
    s.box(-P, hi, z - t, P, hi + 0.25, z + t, "trim", (a, b) => (atZ(z + t)(a, b) && !vertical(a, b) ? BRIGHT : NONE), "x0 x1");
    s.box(-P, lo, z - t, P, lo + 0.22, z + t, "trim", (a, b) => (atZ(z + t)(a, b) && atY(lo)(a, b) ? BRIGHT : NONE), "x0 x1");
    // the diagonals between them: a zigzag of thin flat members, their long edges dim
    const n = 14;
    for (let k = 0; k < n; k++) {
      const xa = -P + ((2 * P) * k) / n, xb = -P + ((2 * P) * (k + 1)) / n;
      const [ya, yb] = k % 2 ? [hi, lo + 0.22] : [lo + 0.22, hi];
      const zz = z + (z > 0 ? t : -t);
      const pts: [V3, V3, V3, V3] = [[xa, ya, zz], [xa + 0.12, ya, zz], [xb + 0.12, yb, zz], [xb, yb, zz]];
      if (z > 0) s.quad(pts[0], pts[1], pts[2], pts[3], "trim", NONE, DIM, NONE, DIM);
      else s.quad(pts[1], pts[0], pts[3], pts[2], "trim", NONE, DIM, NONE, DIM);
    }
  }
  // the sign backings (the sign's own picture a plane just in front: freeway.ts's signMeshes)
  for (const g of GANTRY_SIGNS) s.box(g.x - g.w / 2 - 0.1, g.y - 0.1, -0.12, g.x + g.w / 2 + 0.1, Math.min(lo, g.y + g.h + 0.1), 0.1, "shell", (a, b) => (atZ(0.1)(a, b) ? BRIGHT : NONE));
  return s;
}

/** A crossing deck: a unit long (stretched along x), 13 m wide, its slab and barriers, a light strip along each barrier;
 *  its fascias' lower edges lit, the barriers' tops dim. */
function crossDeck(): Soup {
  const s = new Soup(), Wd = 6.5, slab = DECK_SLAB;
  s.box(-0.5, -slab, -Wd, 0.5, 0, Wd, "shell", (a, b) => (atY(-slab)(a, b) && (atZ(Wd)(a, b) || atZ(-Wd)(a, b)) ? BRIGHT : NONE), "x0 x1");
  for (const z0 of [Wd - 0.5, -Wd]) {
    const z1 = z0 + 0.5;
    s.box(-0.5, 0, z0, 0.5, BARRIER_TOP, z1, "shell", (a, b) => (atY(BARRIER_TOP)(a, b) ? DIM : NONE), "x0 x1 y0");
    const inner = z0 > 0 ? z0 - 0.01 : z1 + 0.01;
    s.box(-0.5, 0.72, Math.min(inner, inner + (z0 > 0 ? -0.05 : 0.05)), 0.5, 0.82, Math.max(inner, inner + (z0 > 0 ? -0.05 : 0.05)), "light", NONE, "x0 x1");
  }
  return s;
}

/** A skybridge's segment: SKY_SEG long across the road (the bridge a row of them, each its own pane: lit or dark as a
 *  building's window), 4 m wide and 4 m tall: its floor and roof slabs (their long edges lit), its glass sides set
 *  in, a mullion at its end, a neon strip along the floor and the ceiling inside. */
export const SKY_SEG = 3;
function skybridge(): Soup {
  // (the pane within one floor of the windows: lit or dark whole)
  const s = new Soup(), w = 2, h = 4.0, L = SKY_SEG / 2;
  s.box(-L, 0, -w, L, 0.45, w, "shell", (a, b) => (atY(0)(a, b) && (atZ(w)(a, b) || atZ(-w)(a, b)) ? BRIGHT : NONE), "x0 x1");
  s.box(-L, h - 0.45, -w, L, h, w, "shell", (a, b) => (atY(h)(a, b) && (atZ(w)(a, b) || atZ(-w)(a, b)) ? BRIGHT : NONE), "x0 x1");
  for (const z of [w - 0.15, -(w - 0.15)]) {
    const P: V3[] = [[-L, 0.45, z], [L, 0.45, z], [L, h - 0.45, z], [-L, h - 0.45, z]];
    const [a, b, c, d] = z > 0 ? P : [P[1], P[0], P[3], P[2]];
    s.quad(a, b, c, d, "glass", NONE, z > 0 ? DIM : NONE, NONE, z > 0 ? NONE : DIM);
    for (const y of [0.45, h - 0.6]) {
      const zi = z - Math.sign(z) * 0.05;
      const Q: V3[] = [[-L, y, zi], [L, y, zi], [L, y + 0.15, zi], [-L, y + 0.15, zi]];
      s.quad(Q[0], Q[1], Q[2], Q[3], "light", NONE, NONE, NONE, NONE);
    }
  }
  return s;
}

/** A street lamp by an exit's street: a pole, an arm out toward -x over the street, a lamp under its end. */
function streetLamp(): Soup {
  const s = new Soup();
  s.box(-0.1, 0, -0.1, 0.1, 7.6, 0.1, "trim", DIM, "y0");
  s.box(-2.4, 7.45, -0.07, 0.1, 7.6, 0.07, "trim", DIM);
  s.box(-2.5, 7.2, -0.24, -1.7, 7.45, 0.24, "light", NONE, "y1");
  return s;
}
const piece = (name: string, make: () => Soup): Piece => ({ name, style: "any", role: "top", bays: 0, floors: 0, height: 0, make });
export const FREEWAY: Record<string, Piece> = Object.fromEntries([
  piece("fw.column", column), piece("fw.hammer", hammerhead), piece("fw.mast", mast), piece("fw.head", towerHead),
  piece("fw.gantry", gantry), piece("fw.deck", crossDeck), piece("fw.skybridge", skybridge), piece("fw.lamp", streetLamp),
].map((p) => [p.name, p]));

/** An exit's soup in the world: its deck, its parapets with a light strip inside, its fascia's foot lit; then its street
 *  at ground level, widening to two lanes, its kerbs' inner edges lit (as the road's: a line to follow out into the
 *  city), its middle dashed. */
export const STREET_HALF = 5;
const STREET_UP = 0.25, KERB = 0.16;
/** The street's half width at its point k (k from its first point): a lane, then two over 30 m. */
export const streetHalf = (k: number) => Math.min(STREET_HALF, EXIT_HALF + (k * 6 / 30) * (STREET_HALF - EXIT_HALF));
/** An exit's ramp and its street; `stop` the street's last point drawn here (the city grid's streets.ts draws it on from
 *  there when the exit joins the grid). */
function exitSoup(e: Exit, stop = Infinity): Soup {
  const out = new Soup(), P = 0.95, SLAB = 1.2;
  // each point's right, square to the line through its neighbours (so the joins meet on the street's turn)
  const right = e.pts.map((q, k) => {
    const a = e.pts[Math.max(0, k - 1)], b = e.pts[Math.min(e.pts.length - 1, k + 1)];
    const dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz) || 1;
    return [-dz / l, dx / l] as const;
  });
  for (let k = 0; k + 1 < e.pts.length && k < stop; k++) {
    const a = e.pts[k], b = e.pts[k + 1];
    const atK = (kk: number, q: typeof a, lat: number, up: number): V3 => [q.x + right[kk][0] * lat, q.y + up, q.z + right[kk][1] * lat];
    if (k >= e.street) {
      // the street: its top, its kerbs (their inner tops lit, dim), a dash every third step
      const ha = streetHalf(k - e.street), hb = streetHalf(k + 1 - e.street);
      const A = (lat: number, up: number) => atK(k, a, lat, up), B = (lat: number, up: number) => atK(k + 1, b, lat, up);
      out.quad(A(-ha, STREET_UP), B(-hb, STREET_UP), B(hb, STREET_UP), A(ha, STREET_UP), "shell", NONE, NONE, NONE, NONE);
      for (const sd of [-1, 1]) {
        const ia = sd * ha, ib = sd * hb, oa = sd * (ha + 0.3), ob = sd * (hb + 0.3);
        out.quad(A(ia, STREET_UP + KERB), B(ib, STREET_UP + KERB), B(ob, STREET_UP + KERB), A(oa, STREET_UP + KERB), "trim", BRIGHT, NONE, NONE, NONE);
        out.quad(A(ia, STREET_UP), B(ib, STREET_UP), B(ib, STREET_UP + KERB), A(ia, STREET_UP + KERB), "shell", NONE, NONE, NONE, NONE);
      }
      if ((k - e.street) % 3 === 1) {
        const mA = atK(k, a, 0, STREET_UP + 0.02), mB = atK(k + 1, b, 0, STREET_UP + 0.02);
        const w = 0.09, half = 0.5;
        const lerp = (t: number): V3 => [mA[0] + (mB[0] - mA[0]) * t, mA[1], mA[2] + (mB[2] - mA[2]) * t];
        const r0 = right[k], c0 = lerp(0.5 - half / 2), c1 = lerp(0.5 + half / 2);
        out.quad([c0[0] - r0[0] * w, c0[1], c0[2] - r0[1] * w], [c1[0] - r0[0] * w, c1[1], c1[2] - r0[1] * w], [c1[0] + r0[0] * w, c1[1], c1[2] + r0[1] * w], [c0[0] + r0[0] * w, c0[1], c0[2] + r0[1] * w], "trim", DIM, NONE, DIM, NONE);
      }
      continue;
    }
    const H = EXIT_HALF;
    const at = (q: typeof a, lat: number, up: number): V3 => atK(q === a ? k : k + 1, q, lat, up);
    // the deck's top and its underside
    out.quad(at(a, -H, 0.1), at(b, -H, 0.1), at(b, H, 0.1), at(a, H, 0.1), "shell", NONE, NONE, NONE, NONE);
    out.quad(at(a, H, -SLAB), at(b, H, -SLAB), at(b, -H, -SLAB), at(a, -H, -SLAB), "shell", NONE, NONE, NONE, NONE);
    for (const sd of [-1, 1]) {
      const o = sd * H, i = sd * (H - 0.35);
      // the fascia from the parapet's top to the slab's foot (its foot lit), the parapet's inside and top (dim)
      const f: [V3, V3, V3, V3] = [at(a, o, -SLAB), at(b, o, -SLAB), at(b, o, P), at(a, o, P)];
      if (sd > 0) out.quad(f[1], f[0], f[3], f[2], "shell", BRIGHT, NONE, NONE, NONE);
      else out.quad(f[0], f[1], f[2], f[3], "shell", BRIGHT, NONE, NONE, NONE);
      out.quad(at(a, i, 0.1), at(b, i, 0.1), at(b, i, P), at(a, i, P), "shell", NONE, NONE, NONE, NONE);
      out.quad(at(a, i, P), at(b, i, P), at(b, o, P), at(a, o, P), "trim", DIM, NONE, NONE, NONE);
      out.quad(at(a, i - sd * 0.02, 0.55), at(b, i - sd * 0.02, 0.55), at(b, i - sd * 0.02, 0.65), at(a, i - sd * 0.02, 0.65), "light", NONE, NONE, NONE, NONE);
    }
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------------------------
// the freeway in the city

export interface FrontLot { s: number; half: number; side: number; height: number; face: number }
/** What spans over the road (a crossing above it, a skybridge): where along it, and its underside's height (world y). The
 *  page's high camera passes under one between it and the car. */
/** What spans over the road at `s`: its underside's height and its top's (the world's y; the high camera goes under a
 *  span between it and the car, the aerial one over or under one it would meet). */
export interface Span { s: number; under: number; over: number }

export interface FreewayStats { pylons: number; towers: number; gantries: number; crossings: number; skybridges: number; exits: number }

/** The freeway's pieces along the route, and its signs. `placed` is city.ts's (a matrix in the road's frame); `fronts`
 *  the downtown front rows' kit buildings by section (for the skybridges); `colours` each section's line colour. */
export function buildFreeway(r: Route, plan: { crossings: Crossing[]; gantries: Gantry[]; exits: Exit[]; bridge?: Bridge | null; grid?: { under: number[]; exitStop: Map<number, number>; exitNames?: Map<number, string> } }, fronts: Map<RouteSection, FrontLot[]>, U: KitUniforms, mats: { pieces: Material; caps: Material }, look: { synth: boolean }): { group: Group; stats: FreewayStats; spans: Span[] } {
  const { crossings, gantries, exits } = plan;
  const spans: Span[] = [];
  const group = new Group();
  group.name = "freeway";
  const stats: FreewayStats = { pylons: 0, towers: 0, gantries: gantries.length, crossings: crossings.length, skybridges: 0, exits: exits.length };
  // one Sited a section (its colour), its placements in the world (`at` the identity)
  const bySec = new Map<RouteSection, Placement[]>();
  const warm: Placement[] = [];
  const put = (list: Placement[], name: string, s: number, lat: number, y: number, turn: number, sx = 1, sy = 1, sz = 1) => {
    const f = frameAt(r, s);
    list.push({ piece: name, x: f.x + f.rx * lat, y, z: f.z + f.rz * lat, rot: -f.heading + turn, sx, sy, sz, floor: 0, bay: 0 });
  };
  const listOf = (sec: RouteSection) => { let l = bySec.get(sec); if (!l) bySec.set(sec, (l = [])); return l; };
  // (the skybridges apart: their panes lit as a megablock's, a few, not a glass tower's rows)
  const sky = new Map<RouteSection, Placement[]>();
  const near = (s: number, xs: number[], d: number) => xs.some((x) => Math.abs(x - s) < d);

  // ---- the pylons: every half bar where the deck stands high enough, none where a crossing passes under
  // (and none where the city grid's cross streets pass under the deck)
  const under = [...crossings.filter((c) => !c.above).map((c) => c.s), ...(plan.grid?.under ?? [])];
  for (const b of r.beats) {
    if (!(b.downbeat || b.inBar === 2) || b.s < 0 || b.s > r.length) continue;
    const sec = sectionAt(r, b.s);
    const y = frameAt(r, b.s).y, u = deckUnder(y);
    // (none under a suspension bridge's main span: its towers carry it, landmarks.ts)
    if (u < PYLON_LEAST || near(b.s, under, 14) || inSpan(plan.bridge ?? null, b.s, -3)) continue;
    const l = listOf(sec);
    put(l, "fw.hammer", b.s, 0, u, 0);
    put(l, "fw.column", b.s, 0, 0, 0, 1, Math.max(0.1, u - 1.6), 1);
    stats.pylons++;
  }

  // ---- the light towers: along the highway, every other bar, either side in turn (none on an exit's side by it)
  let side = 1;
  for (const b of r.beats) {
    if (!b.downbeat || b.bar % 2 !== 1 || b.s < 0 || b.s > r.length) continue;
    const sec = sectionAt(r, b.s);
    if (sec.district !== "highway") continue;
    const s = b.s + 9, y = frameAt(r, s).y;
    side = -side;
    if (side > 0 && exits.some((e) => s > e.s - 30 && s < e.pts[e.pts.length - 1].s + 10)) continue;
    const lat = side * (ROAD_HALF + 5.5);
    put(warm, "fw.mast", s, lat, 0, 0, 1, y + 15, 1);
    put(warm, "fw.head", s, lat, y + 15, 0);
    stats.towers++;
  }

  // ---- the gantries (planGantries), standing on the barriers
  for (const g of gantries) {
    const y = frameAt(r, g.s).y;
    put(listOf(g.sec), "fw.gantry", g.s, 0, y + (y > 1.2 ? BARRIER_TOP : 0), 0);
  }

  // ---- the exits: a column every 36 m where the ramp stands high enough
  const exitSoups: { soup: Soup; sec: RouteSection }[] = [];
  exits.forEach((e, ei) => {
    const sec = sectionAt(r, e.s);
    const stop = plan.grid?.exitStop.get(ei) ?? Infinity;
    exitSoups.push({ soup: exitSoup(e, stop), sec });
    // its street's lamps: every 30 m, either side in turn, their arms over it (the grid's lamps where it joins the grid)
    for (let k = e.street + 3, n = 0; k + 1 < e.pts.length && k < stop; k += 5, n++) {
      const q = e.pts[k], a = e.pts[k - 1], b = e.pts[k + 1];
      const dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz) || 1, rx = -dz / l, rz = dx / l;
      const sd = n % 2 ? 1 : -1, off = sd * (streetHalf(k - e.street) + 0.9);
      // (its +x away from the street: the arm, toward -x, over it)
      const ox = sd * rx, oz = sd * rz;
      warm.push({ piece: "fw.lamp", x: q.x + rx * off, y: 0, z: q.z + rz * off, rot: Math.atan2(-oz, ox), sx: 1, sy: 1, sz: 1, floor: 0, bay: 0 });
    }
    for (let k = 6; k < e.pts.length; k += 6) {
      const q = e.pts[k], u = q.y - 1.2;
      if (u < PYLON_LEAST) continue;
      const n = e.pts[k + 1] ?? q, p0 = e.pts[k - 1];
      listOf(sec).push({ piece: "fw.column", x: q.x, y: 0, z: q.z, rot: -Math.atan2(n.x - p0.x, -(n.z - p0.z)), sx: 0.7, sy: u, sz: 0.7, floor: 0, bay: 0 });
    }
  });

  // ---- the crossings: the deck, its columns every 45 m (none on the road)
  for (const c of crossings) {
    const sec = sectionAt(r, c.s);
    const l = listOf(sec);
    put(l, "fw.deck", c.s, 0, c.y, c.turn, c.length, 1, 1);
    const u = c.y - DECK_SLAB;
    if (c.above) spans.push({ s: c.s, under: u, over: c.y + 1.5 });
    const f = frameAt(r, c.s);
    for (let k = -Math.floor(c.length / 2 / 45); k <= Math.floor(c.length / 2 / 45); k++) {
      const along = k * 45;
      if (Math.abs(along) < ROAD_HALF + 4) continue;
      // (its own frame turned from the road's: the column at `along` across)
      const lat = along * Math.cos(c.turn), ds = along * Math.sin(c.turn);
      if (c.s + ds < -300 || c.s + ds > r.length + 200) continue;
      // (placed by the crossing's frame at its centre, not the road's at the column)
      l.push({ piece: "fw.column", x: f.x + f.rx * lat + f.fx * ds, y: 0, z: f.z + f.rz * lat + f.fz * ds, rot: -f.heading + c.turn, sx: 1, sy: Math.max(0.1, u), sz: 1, floor: 0, bay: 0 });
    }
  }

  // ---- the skybridges: over the downtown deck, between front-row towers facing each other, one every ~180 m
  for (const [sec, lots] of fronts) {
    if (sec.district !== "downtown") continue;
    const rnd = stream(hashKey(sec.style, `drive:skybridge:${sec.ret}`));
    const left = lots.filter((l) => l.side < 0), right = lots.filter((l) => l.side > 0);
    let last = -Infinity;
    for (const a of left) {
      if (a.s - last < 150 + rnd() * 80) continue;
      const b = right.find((o) => Math.abs(o.s - a.s) < Math.min(a.half, o.half) - 2.5);
      if (!b) continue;
      const s = (a.s + b.s) / 2, y = frameAt(r, s).y;
      const top = Math.min(a.height, b.height) - 6, low = y + 11;
      if (top < low + 4) continue;
      const by = low + rnd() * (top - low - 4);
      // (in segments across, from one face to the other and half a metre into each; each a pane of its own)
      const span = a.face + b.face + 1, n = Math.max(1, Math.round(span / SKY_SEG)), seg = span / n;
      const f = frameAt(r, s);
      let l = sky.get(sec);
      if (!l) sky.set(sec, (l = []));
      for (let k = 0; k < n; k++) {
        const lat = -a.face - 0.5 + (k + 0.5) * seg;
        l.push({ piece: "fw.skybridge", x: f.x + f.rx * lat, y: by, z: f.z + f.rz * lat, rot: -f.heading, sx: seg / SKY_SEG, sy: 1, sz: 1, floor: 30 + stats.skybridges * 3, bay: k });
      }
      spans.push({ s, under: by, over: by + 4 });
      stats.skybridges++;
      last = a.s;
    }
  }

  // ---- drawn: the pieces as the buildings are, one Sited a colour
  const site = (list: Placement[], col: Color, seed: number, style: Building["style"] = "glass", lit = 1): Sited => ({
    b: { seed, style, shape: "rect", floors: 0, height: 0, segments: 0, top: "", pattern: "", placements: list, caps: [], extent: [0, 0], signature: "" } as Building,
    at: new Matrix4(), col, win: 0, lit,
  });
  const colOf = (sec: RouteSection) => new Color(look.synth ? sec.colours.secondary : sec.colours.accent);
  const sited: Sited[] = [...bySec].map(([sec, list]) => site(list, colOf(sec), sec.style % 50000));
  for (const [sec, list] of sky) sited.push(site(list, colOf(sec), (sec.style + 17) % 50000, "mega", 0));
  if (warm.length) sited.push(site(warm, new Color("#ffd9a8"), 7));
  const { group: g } = drawBuildings(sited, U, mats, false, FREEWAY);
  group.add(g);
  // the exits: one soup in the world, its values on its vertices (as the roofs' caps)
  if (exitSoups.length) {
    const all = new Soup();
    const info: number[] = [], col: number[] = [];
    for (const { soup, sec } of exitSoups) {
      all.pos.push(...soup.pos); all.nrm.push(...soup.nrm); all.bary.push(...soup.bary); all.lines.push(...soup.lines); all.part.push(...soup.part);
      const c = new Color(look.synth ? sec.colours.secondary : sec.colours.accent);
      for (let i = 0; i < soup.part.length; i++) { info.push(sec.style % 50000, 0, 0, 0); col.push(c.r, c.g, c.b); }
    }
    const geo = all.geometry();
    geo.setAttribute("kInfo", new Float32BufferAttribute(info, 4));
    geo.setAttribute("kCol", new Float32BufferAttribute(col, 3));
    const m = new Mesh(geo, mats.caps);
    m.name = "freeway:exits";
    group.add(m);
  }
  group.add(signMeshes(r, gantries, exits, plan.grid?.exitNames ?? new Map()));
  return { group, stats, spans };
}

// ---------------------------------------------------------------------------------------------------------------------
// the signs' pictures: a canvas each, drawn once

function signMeshes(r: Route, signs: Gantry[], exits: Exit[], exitNames: Map<number, string>): Group {
  const g = new Group();
  g.name = "freeway:signs";
  const font = "Bahnschrift, 'DIN Alternate', 'Arial Narrow', Arial, sans-serif";
  signs.forEach((sg, i) => {
    const { name, kind } = districtName(r.seed, sg.next);
    const col = sg.next.colours.secondary, col2 = sg.next.colours.accent;
    const big = GANTRY_SIGNS[0], small = GANTRY_SIGNS[1];
    for (const [k, box] of [big, small].entries()) {
      const W = 1024, H = Math.round((W * box.h) / box.w);
      const cv = document.createElement("canvas");
      cv.width = W; cv.height = H;
      const c = cv.getContext("2d")!;
      c.fillStyle = "#06040a"; c.fillRect(0, 0, W, H);
      c.strokeStyle = col; c.lineWidth = H * 0.035; c.strokeRect(H * 0.05, H * 0.05, W - H * 0.1, H - H * 0.1);
      c.fillStyle = "#f4f1ff"; c.textBaseline = "middle";
      if (k === 0) {
        // the district ahead: its kind small over its name, the distance to it, an arrow ahead
        c.font = `600 ${Math.round(H * 0.15)}px ${font}`; c.fillStyle = col2;
        c.fillText(kind.toUpperCase(), H * 0.2, H * 0.27);
        c.font = `700 ${Math.round(H * 0.3)}px ${font}`; c.fillStyle = "#f4f1ff";
        c.fillText(name.toUpperCase(), H * 0.2, H * 0.56, W - H * 1.1);
        c.font = `600 ${Math.round(H * 0.15)}px ${font}`; c.fillStyle = col2;
        c.fillText(`${Math.max(100, Math.round(sg.dist / 50) * 50)} m`, H * 0.2, H * 0.82);
        c.fillStyle = col; c.beginPath();
        const ax = W - H * 0.48, ay = H * 0.5, s = H * 0.26;
        c.moveTo(ax, ay - s); c.lineTo(ax + s * 0.8, ay); c.lineTo(ax + s * 0.3, ay); c.lineTo(ax + s * 0.3, ay + s); c.lineTo(ax - s * 0.3, ay + s); c.lineTo(ax - s * 0.3, ay); c.lineTo(ax - s * 0.8, ay); c.closePath();
        c.fill();
      } else {
        // the next exit: its number, and the grid's street it comes down to (phase 6: the exits named for the streets
        // they join); with no exit ahead, the gantry's own number
        const e = exits.findIndex((x) => x.s > sg.s && x.s - sg.s < 900);
        const street = e >= 0 ? exitNames.get(e) : undefined;
        const num = 12 + ((r.seed >>> 3) % 40) + (e >= 0 ? e : i);
        if (street) {
          c.font = `600 ${Math.round(H * 0.22)}px ${font}`; c.fillStyle = col2;
          c.fillText(`EXIT ${num}`, H * 0.25, H * 0.3);
          c.font = `700 ${Math.round(H * 0.3)}px ${font}`; c.fillStyle = "#f4f1ff";
          c.fillText(street, H * 0.25, H * 0.66, W - H * 0.5);
        } else {
          c.font = `700 ${Math.round(H * 0.34)}px ${font}`;
          c.fillText(`EXIT ${num}`, H * 0.25, H * 0.5);
        }
      }
      const tex = new CanvasTexture(cv);
      tex.colorSpace = SRGBColorSpace;
      tex.anisotropy = 8;
      const m = new MeshBasicNodeMaterial();
      m.colorNode = texture(tex).rgb.mul(float(1.5)) as N;
      const mesh = new Mesh(new PlaneGeometry(box.w, box.h), m);
      const f = frameAt(r, sg.s);
      const y = f.y + (f.y > 1.2 ? BARRIER_TOP : 0) + box.y + box.h / 2;
      mesh.position.set(f.x + f.rx * box.x, y, f.z + f.rz * box.x);
      mesh.rotation.y = -f.heading;
      // (just in front of its backing, toward the coming car: the road's frame's +z)
      mesh.translateZ(0.115);
      mesh.name = `sign:${i}:${k}`;
      g.add(mesh);
    }
  });
  return g;
}
