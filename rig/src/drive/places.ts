// The night drive's outskirts places (the intro and outro, 2026-12-18; the owner chose "Real land, grid far off": dark
// fields with grouped places, in place of the outskirts' rows of the city's buildings standing about in them). Along
// each stretch of the outskirts, now one side of the road and now the other, with open land between:
//   - a motel by the road: two floors of rooms, their doors' lamps and some windows lit, its sign on a pole (MOTEL down
//     a blade, VACANCY under it);
//   - a truck stop: the lots' gas station (lots.ts) and a diner beside it, its roof's sign;
//   - warehouses down an access lane from the road: two or three sheds, their docks lit;
//   - a farm: the house (its windows warm), a barn, silos;
//   - an oil field: pumpjacks scattered over the fields;
//   - a wind farm far out: a line of turbines, the red lights on top blinking (kit-draw.ts's beacons).
// Planned before the city (its clearance keeps out of them, as of the pylons and the refinery, props.ts); drawn as the
// buildings are (kit-draw.ts); their words the city's signs (city.ts), their gas stations the city's lots.
import { Color, Group, Matrix4, type InstancedMesh, type Material } from "three";
import { Soup, NONE, DIM, BRIGHT, atY, type V3, type Part } from "./kit-geo.ts";
import type { Piece } from "./kit-pieces.ts";
import type { Building, Placement } from "./kit-build.ts";
import { drawBuildings, type Sited, type KitUniforms } from "./kit-draw.ts";
import { frameAt, sectionAt, stream, type Route, type RouteSection } from "./route.ts";
import { hashKey } from "../../../planner/src/library/rng.ts";
import type { KeepOut } from "./landmarks-plan.ts";

// ---------------------------------------------------------------------------------------------------------------------
// the pieces (x across the road, its -x toward the road; y up; z along the road)

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const crs = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: V3): V3 => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
/** A square bar from p0 to p1 (props.ts's). */
function strut(s: Soup, p0: V3, p1: V3, w: number, part: Part, long: number, ends = NONE): void {
  const u = unit(sub(p1, p0));
  const ref: V3 = Math.abs(u[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  const a = unit(crs(u, ref)), b = crs(u, a), h = w / 2;
  const c = [45, 135, 225, 315].map((d) => { const t = (d * Math.PI) / 180; return [0, 1, 2].map((i) => h * (Math.cos(t) * a[i] + Math.sin(t) * b[i])) as V3; });
  const at = (p: V3, o: V3): V3 => [p[0] + o[0], p[1] + o[1], p[2] + o[2]];
  for (let k = 0; k < 4; k++) s.quad(at(p0, c[k]), at(p0, c[(k + 1) % 4]), at(p1, c[(k + 1) % 4]), at(p1, c[k]), part, ends, long, ends, long);
}
const vertical = (a: V3, b: V3) => Math.abs(a[1] - b[1]) > 0.3;
/** a box's edges: its top's lit, its uprights dim */
const topLit = (y: number) => (a: V3, b: V3) => (atY(y)(a, b) ? BRIGHT : vertical(a, b) ? DIM : NONE);

/** The motel: ROOMS rooms 4 m wide along z on each of two floors, 10 m deep, its front (-x) toward the road: a walkway
 *  along the upper floor (its rail and posts), each room's door, its window (some lit: buildPlaces) and the lamp
 *  over its door; its roof's edge lit. */
export const MOTEL_ROOMS = 9, MOTEL_LEN = MOTEL_ROOMS * 4;
function motel(): Soup {
  const s = new Soup(), L = MOTEL_LEN / 2, F = 3.3, H = 2 * F + 0.5;
  s.box(-5, 0, -L, 5, H, L, "shell", topLit(H), "y0");
  s.box(-7, F - 0.25, -L, -5, F, L, "trim", (a, b) => (atY(F)(a, b) && !vertical(a, b) ? DIM : NONE));
  s.box(-7.05, F + 1.0, -L, -6.95, F + 1.1, L, "trim", DIM);
  for (let z = -L; z <= L + 0.01; z += 4) s.box(-7.08, 0, z - 0.08, -6.92, F + 1.1, z + 0.08, "trim", DIM, "y0");
  for (let k = 0; k < MOTEL_ROOMS; k++) for (const y of [0, F]) {
    const z0 = -L + k * 4;
    s.box(-5.08, y + 0.1, z0 + 0.5, -5.0, y + 2.2, z0 + 1.5, "trim", DIM);
    s.box(-5.06, y + 0.95, z0 + 2.1, -5.0, y + 2.1, z0 + 3.5, "glass", NONE);
    s.box(-5.25, y + 2.4, z0 + 0.8, -5.0, y + 2.55, z0 + 1.2, "light", NONE);
  }
  return s;
}
/** The motel's sign: a post, a blade across the road's line at its top (MOTEL down it, the city's sign) and a board
 *  under it (VACANCY). MOTEL_BLADE and MOTEL_BOARD: their middles and sizes, for the words. */
export const MOTEL_BLADE = { y: 12.5, w: 2.6, h: 6.4 }, MOTEL_BOARD = { y: 7.6, w: 4.6, h: 1.5 };
function motelSign(): Soup {
  const s = new Soup(), B = MOTEL_BLADE, V = MOTEL_BOARD;
  s.box(-0.2, 0, -0.2, 0.2, B.y - B.h / 2, 0.2, "trim", DIM, "y0");
  s.box(-B.w / 2 - 0.15, B.y - B.h / 2 - 0.15, -0.4, B.w / 2 + 0.15, B.y + B.h / 2 + 0.15, 0.4, "shell", BRIGHT);
  s.box(-V.w / 2 - 0.1, V.y - V.h / 2 - 0.1, -0.3, V.w / 2 + 0.1, V.y + V.h / 2 + 0.1, 0.3, "shell", DIM);
  return s;
}
/** A diner: 22 m along z, 11 deep, 4.6 high, a band of glass along its front lit inside, its roof's sign's box along its
 *  front (the word the city's: DINER_SIGN its middle and size). */
export const DINER_SIGN = { x: -4.4, y: 6.0, w: 12, h: 2.2 };
function diner(): Soup {
  const s = new Soup(), D = DINER_SIGN;
  s.box(-5.5, 0, -11, 5.5, 4.6, 11, "shell", topLit(4.6), "y0");
  s.box(-5.56, 1.0, -9.5, -5.5, 3.3, 9.5, "lobby", (a, b) => (vertical(a, b) ? NONE : DIM));
  s.box(-5.7, 4.6, -11.2, 5.7, 4.85, 11.2, "trim", (a, b) => (atY(4.85)(a, b) ? BRIGHT : NONE));
  s.box(D.x - 0.25, D.y - D.h / 2 - 0.1, -D.w / 2 - 0.1, D.x + 0.25, D.y + D.h / 2 + 0.1, D.w / 2 + 0.1, "shell", DIM);
  for (const z of [-D.w / 2 + 1, D.w / 2 - 1]) s.box(D.x - 0.08, 4.85, z - 0.08, D.x + 0.08, D.y - D.h / 2, z + 0.08, "trim", DIM);
  return s;
}
/** A warehouse shed: SHED along z, deep and high as given, its front (-x) a dock every 7 m (the door's frame dim, a lamp
 *  over it), its roof's edge lit and a ridge of skylights. */
export const SHED: [number, number, number] = [56, 28, 10];
function shed(): Soup {
  const s = new Soup(), [L, D, H] = SHED, hl = L / 2, hd = D / 2;
  s.box(-hd, 0, -hl, hd, H, hl, "shell", topLit(H), "y0");
  for (let z = -hl + 5; z < hl - 3; z += 7) {
    s.box(-hd - 0.06, 0.3, z - 1.6, -hd, 4.6, z + 1.6, "trim", DIM);
    s.box(-hd - 0.5, 5.2, z - 0.35, -hd, 5.4, z + 0.35, "light", NONE);
  }
  s.box(-1.2, H, -hl + 3, 1.2, H + 0.6, hl - 3, "trim", (a, b) => (atY(H + 0.6)(a, b) ? DIM : NONE));
  return s;
}
/** An access lane: 7 m wide (x), a metre long (z: stretched to its length), its edges lit dim. */
function lane(): Soup {
  return new Soup().box(-3.5, 0, -0.5, 3.5, 0.08, 0.5, "trim", (a, b) => (atY(0.08)(a, b) && Math.abs(a[2] - b[2]) > 0.5 ? DIM : NONE), "y0");
}
/** The farmhouse: 12 m along z, 9 deep, two floors under a pitched roof (its ridge along z, lit), its ground floor's
 *  windows lit, a lamp by its door. */
function house(): Soup {
  const s = new Soup(), H = 6, R = 9.2;
  s.box(-4.5, 0, -6, 4.5, H, 6, "shell", (a, b) => (vertical(a, b) ? DIM : NONE), "y0 y1");
  // the roof: two slopes and the gables
  s.quad([-4.8, H, -6.2], [-4.8, H, 6.2], [0, R, 6.2], [0, R, -6.2], "shell", DIM, BRIGHT, NONE, DIM);
  s.quad([4.8, H, 6.2], [4.8, H, -6.2], [0, R, -6.2], [0, R, 6.2], "shell", DIM, NONE, NONE, DIM);
  s.tri([-4.5, H, -6], [0, R, -6], [4.5, H, -6], "shell", NONE, NONE, NONE);
  s.tri([4.5, H, 6], [0, R, 6], [-4.5, H, 6], "shell", NONE, NONE, NONE);
  for (const y of [1.0, 3.9]) for (const z of [-3.6, 0, 3.6]) {
    if (y < 2 && z === 0) continue;
    // (the ground floor's always lit: someone home)
    s.box(-4.56, y, z - 0.6, -4.5, y + 1.3, z + 0.6, y < 2 ? "lobby" : "glass", NONE);
  }
  s.box(-4.56, 0.1, -0.5, -4.5, 2.2, 0.5, "trim", DIM);
  s.box(-4.8, 2.5, -0.9, -4.5, 2.7, -0.7, "light", NONE);
  return s;
}
/** A barn: 22 m along z, 14 deep, its walls 7 m and a gambrel roof to 12 (its ridge and its knees lit), the big door's
 *  frame on its end toward the road's line. */
function barn(): Soup {
  const s = new Soup(), H = 7;
  s.box(-7, 0, -11, 7, H, 11, "shell", (a, b) => (vertical(a, b) ? DIM : NONE), "y0 y1");
  const prof: [number, number][] = [[-7.2, H], [-5.2, 10.2], [0, 12], [5.2, 10.2], [7.2, H]];
  for (let k = 0; k < prof.length - 1; k++) {
    const [x0, y0] = prof[k], [x1, y1] = prof[k + 1];
    s.quad([x0, y0, -11.2], [x0, y0, 11.2], [x1, y1, 11.2], [x1, y1, -11.2], "shell", DIM, k === 1 || k === 2 ? NONE : NONE, k === 1 ? BRIGHT : DIM, DIM);
  }
  for (const z of [-11, 11]) {
    const sg = z < 0 ? 1 : -1;
    for (let k = 0; k < prof.length - 1; k++) {
      const [x0, y0] = prof[k], [x1, y1] = prof[k + 1];
      if (sg > 0) s.quad([x0, H, z], [x0, y0, z], [x1, y1, z], [x1, H, z], "shell", NONE, NONE, NONE, NONE);
      else s.quad([x1, H, z], [x1, y1, z], [x0, y0, z], [x0, H, z], "shell", NONE, NONE, NONE, NONE);
    }
  }
  s.box(-3, 0.1, -11.06, 3, 5.2, -11, "trim", DIM);
  s.box(-0.4, 5.6, -11.3, 0.4, 5.8, -11, "light", NONE);
  return s;
}
/** A silo: 7 m across, 17 high, a dome; rings round it, the top one lit. */
function silo(): Soup {
  const s = new Soup();
  s.lathe(0, 0, [[3.5, 0], [3.5, 5.5], [3.5, 11], [3.5, 17], [2.6, 19], [0.6, 20.2]], 14, "shell", (i) => (i === 3 ? BRIGHT : i > 0 && i < 3 ? DIM : NONE));
  return s;
}
/** A pumpjack: its base along z, the A-frame to the pivot at 4.6 m, the walking beam (its horse's head at +z over the
 *  well, the crank's weights at -z), the motor's lamp. */
function pumpjack(): Soup {
  const s = new Soup(), P: V3 = [0, 4.6, 0];
  s.box(-0.8, 0, -4.2, 0.8, 0.5, 3.4, "trim", (a, b) => (atY(0.5)(a, b) ? DIM : NONE), "y0");
  for (const x of [-1.1, 1.1]) { strut(s, [x, 0.5, -1.2], P, 0.22, "trim", DIM); strut(s, [x, 0.5, 1.4], P, 0.22, "trim", DIM); }
  // (the rod down the well; the walking beam is a piece of its own, pl.beam, nodding with the beat)
  strut(s, [0, 3.2, 4.4], [0, 0.6, 4.4], 0.08, "trim", DIM);
  s.box(-0.9, 1.4, -4.3, 0.9, 3.0, -3.3, "shell", DIM);
  s.box(-0.6, 0.5, -3.9, 0.6, 1.4, -2.9, "shell", NONE);
  s.box(-0.15, 1.5, -2.85, 0.15, 1.7, -2.75, "light", NONE);
  return s;
}
/** The walking beam and its horse's head, about the pivot (PUMP_PIVOT up the frame). */
export const PUMP_PIVOT = 4.6;
function pumpBeam(): Soup {
  const s = new Soup();
  strut(s, [0, 0.1, -3.7], [0, -0.1, 3.8], 0.5, "shell", BRIGHT);
  s.box(-0.35, -1.5, 3.6, 0.35, 0.3, 4.6, "shell", BRIGHT);
  return s;
}
/** A wind turbine: a tower 2.2 m across at its foot to 1.4 at 84 m, its nacelle along z, the hub and three blades 40 m
 *  long (a piece of their own about the hub, pl.rotor: they turn with the beat), a red light on top (kit-draw.ts's). */
export const TURBINE_H = 84, BLADE = 40;
function turbine(): Soup {
    const s = new Soup(), H = TURBINE_H;
    s.lathe(0, 0, [[2.2, 0], [1.9, H * 0.5], [1.4, H]], 10, "shell", (i) => (i === 2 ? DIM : NONE), DIM);
    s.box(-1.5, H - 0.4, -3, 1.5, H + 2.6, 6.5, "shell", topLit(H + 2.6));
    s.box(-0.9, H + 0.2, -4.4, 0.9, H + 2.0, -3, "shell", BRIGHT);
    s.box(-0.3, H + 2.6, 4.6, 0.3, H + 3.2, 5.2, "beacon");
    return s;
}
/** The hub's height up the tower. */
export const HUB = TURBINE_H + 1.1;
function rotor(): Soup {
    const s = new Soup(), H = -1.1;
    for (let k = 0; k < 3; k++) {
      const a = 0.3 + (k * 2 * Math.PI) / 3, hub: V3 = [0, H + 1.1, -4.6];
      const tip: V3 = [Math.cos(a) * BLADE, H + 1.1 + Math.sin(a) * BLADE, -4.9];
      const mid: V3 = [Math.cos(a) * BLADE * 0.25 - Math.sin(a) * 1.1, H + 1.1 + Math.sin(a) * BLADE * 0.25 + Math.cos(a) * 1.1, -4.75];
      const root: V3 = [-Math.sin(a) * 0.5, H + 1.1 + Math.cos(a) * 0.5, -4.65];
      s.quad(hub, root, mid, tip, "trim", NONE, DIM, BRIGHT, BRIGHT);
      s.quad(tip, mid, root, hub, "trim", BRIGHT, DIM, NONE, NONE);
    }
    return s;
}

const piece = (name: string, make: () => Soup): Piece => ({ name, style: "any", role: "top", bays: 0, floors: 0, height: 0, make });
export const PLACE_PIECES: Record<string, Piece> = Object.fromEntries([
  piece("pl.motel", motel), piece("pl.motelsign", motelSign), piece("pl.diner", diner), piece("pl.shed", shed), piece("pl.lane", lane),
  piece("pl.house", house), piece("pl.barn", barn), piece("pl.silo", silo), piece("pl.pump", pumpjack), piece("pl.beam", pumpBeam),
  piece("pl.turbine", turbine), piece("pl.rotor", rotor),
].map((p) => [p.name, p]));

// ---------------------------------------------------------------------------------------------------------------------
// the plan

export type PlaceKind = "motel" | "truckstop" | "warehouses" | "farm" | "oilfield" | "windfarm";
/** A word on a place (the city's signs): where, its turn (about y, the world's), its size, the words, down a blade or
 *  across, its colours. */
export interface PlaceLabel { s: number; x: number; y: number; z: number; rot: number; w: number; h: number; text: string; down: boolean; col: string; col2: string }
/** A gas station for the truck stop (the city's lots: lots.ts builds it): along the road at s, `lat` its middle. */
export interface PlaceLot { s: number; w: number; d: number; lat: number; sec: RouteSection; seed: number }
export interface Places {
  puts: { p: Placement; col: string }[]; keep: KeepOut[]; labels: PlaceLabel[]; lots: PlaceLot[];
  stats: Partial<Record<PlaceKind, number>> & { pieces: number; at: [PlaceKind, number, number][] };
}

/** How often each kind is picked along a stretch (near the road the first two; the wind farms a far line of their own,
 *  WIND_ODDS of the stretches WIND_LEAST long). */
const ODDS: [PlaceKind, number][] = [["motel", 0.22], ["truckstop", 0.2], ["farm", 0.27], ["warehouses", 0.17], ["oilfield", 0.14]];
export const WIND_ODDS = 0.7, WIND_LEAST = 500;
/** The open land between two places along a stretch (m). */
export const PLACE_GAP: [number, number] = [50, 200];
/** Where the opening's camera looks back down the road (route.ts OPEN_..): a motel or a truck stop this far before it. */
export const FOCUS_BACK = 190;

/** The outskirts' places: along each stretch of the outskirts (sections run together), one after another with open land
 *  between, each on a side of its own, none where the city's clearance (`clear`: the pylons, the refinery, the water,
 *  the road) says no; a wind farm far out along most long stretches; and where the opening's camera stands (`focus`,
 *  the road's s) a motel or a truck stop in what it looks back at. */
export function planPlaces(r: Route, clear: (x: number, z: number, heading: number, hx: number, hz: number) => boolean, focus?: number): Places {
  const out: Places = { puts: [], keep: [], labels: [], lots: [], stats: { pieces: 0, at: [] } };
  const runs: [number, number, RouteSection][] = [];
  for (const sec of r.sections) {
    if (sec.district !== "outskirts") continue;
    const a = Math.max(sec.s0, -300), b = Math.min(sec.s1, r.length + 250);
    if (b - a < 1) continue;
    const last = runs[runs.length - 1];
    if (last && a - last[1] < 1) last[1] = b; else runs.push([a, b, sec]);
  }
  for (const [a, b, sec] of runs) {
    const rnd = stream(hashKey(sec.style, `drive:places:${Math.round(a)}`));
    const c = sec.colours;
    const placed = (kind: PlaceKind, at: number, side: number): number => {
      const len = placeOf(r, kind, at, side, rnd, c, clear, out, b);
      if (len > 0) { out.stats[kind] = (out.stats[kind] ?? 0) + 1; out.stats.at.push([kind, Math.round(at), side]); }
      return len;
    };
    // the wind farm: a line far out through the stretch's middle
    if (b - a >= WIND_LEAST && rnd() < WIND_ODDS) {
      const n = Math.min(7, Math.floor((b - a - 100) / 130));
      placed("windfarm", (a + b) / 2 - ((n - 1) * 130) / 2, rnd() < 0.5 ? -1 : 1);
    }
    // the opening's: before the rest, the walk going round it
    let held: [number, number] | null = null, prev: PlaceKind | null = null, before: PlaceKind | null = null;
    if (focus !== undefined && focus - FOCUS_BACK > a + 20 && focus < b) {
      const kind: PlaceKind = rnd() < 0.5 ? "motel" : "truckstop", at = focus - FOCUS_BACK;
      const len = placed(kind, at, rnd() < 0.5 ? -1 : 1);
      if (len > 0) { held = [at, at + len]; prev = kind; }
    }
    let s = a + 40 + rnd() * 80;
    while (s < b - 60) {
      // (none over the opening's: the walk jumps past it, the longest place's length before it)
      if (held && s < held[1] && s + 230 > held[0]) { s = held[1] + PLACE_GAP[0] + rnd() * (PLACE_GAP[1] - PLACE_GAP[0]); continue; }
      let u = rnd(), kind: PlaceKind = "farm";
      for (const [k, p] of ODDS) if ((u -= p) < 0) { kind = k; break; }
      // (never the kind of either of the last two: the opening's among them)
      if (kind === prev || kind === before) kind = ODDS.map((o) => o[0]).find((k) => k !== prev && k !== before)!;
      const len = placed(kind, s, rnd() < 0.5 ? -1 : 1);
      if (len > 0) { before = prev; prev = kind; }
      s += Math.max(len, 30) + PLACE_GAP[0] + rnd() * (PLACE_GAP[1] - PLACE_GAP[0]);
    }
  }
  out.stats.pieces = out.puts.length;
  return out;
}

/** One place from `s` on along the road on a side (its length along the road, or 0 where it did not fit). */
function placeOf(r: Route, kind: PlaceKind, s0: number, side: number, rnd: () => number, c: RouteSection["colours"], clear: (x: number, z: number, heading: number, hx: number, hz: number) => boolean, out: Places, end: number): number {
  // a spot `u` out from the road's middle and `v` along it from s0: the world's x, z, the road's heading there
  const spot = (u: number, v: number) => { const f = frameAt(r, s0 + v); return { x: f.x + f.rx * side * u, z: f.z + f.rz * side * u, heading: f.heading, f }; };
  const turn = side > 0 ? 0 : Math.PI;
  const puts: { p: Placement; col: string }[] = [], keep: KeepOut[] = [];
  // a piece at (u, v) turned `t` more (its -x toward the road at t 0), its footprint's half sizes (across, along) kept
  const put = (piece: string, u: number, v: number, t: number, col: string, hx: number, hz: number, k: [number, number, number] = [1, 1, 1]): boolean => {
    const p = spot(u, v);
    if (s0 + v > end || !clear(p.x, p.z, p.heading, hx, hz)) return false;
    puts.push({ p: { piece, x: p.x, y: 0, z: p.z, rot: -p.heading + turn + t, sx: k[0], sy: k[1], sz: k[2], floor: 0, bay: 0 }, col });
    keep.push({ x: p.x, z: p.z, heading: p.heading, hx, hz });
    return true;
  };
  const label = (u: number, y: number, v: number, t: number, w: number, h: number, text: string, down: boolean, col: string, col2: string) => {
    const p = spot(u, v);
    out.labels.push({ s: s0 + v, x: p.x, y, z: p.z, rot: -p.heading + t, w, h, text, down, col, col2 });
  };
  let len = 0;
  if (kind === "motel") {
    // the rooms facing the road 34 m out, the sign by the road at its near end
    const u = 34 + rnd() * 8;
    if (!put("pl.motel", u, MOTEL_LEN / 2, 0, c.secondary, 7.5, MOTEL_LEN / 2 + 1)) return 0;
    // (the blade's and the board's words on both their faces, toward the coming car and the going one)
    if (put("pl.motelsign", 19, -2, 0, c.accent, 2, 2)) {
      const B = MOTEL_BLADE, V = MOTEL_BOARD, vacancy = rnd() < 0.8 ? "VACANCY" : "NO VACANCY";
      for (const dz of [-1, 1]) {
        label(19, B.y, -2 + dz * 0.42, 0, B.w, B.h, "MOTEL", true, c.accent, c.primary);
        label(19, V.y, -2 + dz * 0.32, 0, V.w, V.h, vacancy, false, c.primary, c.accent);
      }
    }
    len = MOTEL_LEN + 4;
  } else if (kind === "truckstop") {
    // the gas station by the road, the diner beyond it along the road
    const f = frameAt(r, s0 + 15);
    out.lots.push({ s: s0 + 15, w: 30, d: 22, lat: side * (14 + 11), sec: sectionAt(r, s0 + 15), seed: Math.floor(rnd() * 4e9) });
    keep.push({ x: f.x + f.rx * side * 25, z: f.z + f.rz * side * 25, heading: f.heading, hx: 11, hz: 15 });
    if (put("pl.diner", 26, 48, 0, c.primary, 6, 11.5)) {
      const D = DINER_SIGN;
      label(26 + D.x - 0.3, D.y, 48, side > 0 ? -Math.PI / 2 : Math.PI / 2, D.w, D.h, rnd() < 0.6 ? "DINER" : "EAT", false, c.accent, c.secondary);
    }
    len = 62;
  } else if (kind === "warehouses") {
    // two or three sheds side by side along the road, an access lane out to them from the road
    const n = 2 + Math.floor(rnd() * 2), u = 70 + rnd() * 50, [L, D] = SHED;
    let k = 0;
    for (let i = 0; i < n; i++) if (put("pl.shed", u + D / 2, L / 2 + i * (L + 14), 0, i % 2 ? c.secondary : c.primary, D / 2 + 1, L / 2 + 1, [1, 0.8 + rnd() * 0.5, 1])) k++;
    if (!k) return 0;
    const lv = (n * (L + 14) - 14) / 2, lu = (16 + u) / 2;
    put("pl.lane", lu, lv, Math.PI / 2, c.accent, 4, (u - 16) / 2, [1, 1, u - 16]);
    len = n * (L + 14);
  } else if (kind === "farm") {
    // the house nearest the road, the barn behind it, a silo or two beside the barn, a lane to the house
    const u = 55 + rnd() * 50;
    if (!put("pl.house", u, 0, rnd() < 0.5 ? 0 : Math.PI / 2, "#ffcf8a", 6, 7)) return 0;
    put("pl.barn", u + 32, 14, 0, c.secondary, 8, 12);
    for (let i = 0, ns = 1 + Math.floor(rnd() * 2); i < ns; i++) put("pl.silo", u + 22, 34 + i * 9, 0, c.accent, 4, 4, [1, 0.8 + rnd() * 0.4, 1]);
    put("pl.lane", (16 + u - 5) / 2, -8, Math.PI / 2, "#b8a890", 4, (u - 21) / 2, [0.6, 1, u - 21]);
    len = 50;
  } else if (kind === "oilfield") {
    // pumpjacks on a jittered grid over the fields, each its own way round
    const rows = 3 + Math.floor(rnd() * 2), cols = 3 + Math.floor(rnd() * 3), u0 = 45 + rnd() * 30;
    let k = 0;
    for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) {
      if (rnd() < 0.2) continue;
      if (put("pl.pump", u0 + i * 38 + rnd() * 12, j * 34 + rnd() * 10, rnd() * Math.PI * 2, c.accent, 5, 5)) {
        puts.push({ p: { ...puts[puts.length - 1].p, piece: "pl.beam", y: PUMP_PIVOT }, col: c.accent });
        k++;
      }
    }
    if (!k) return 0;
    len = cols * 34;
  } else {
    // a line of turbines along the road far out, every 130 m, all facing the same wind
    const n = 4 + Math.floor(rnd() * 4), u = 230 + rnd() * 90, wind = rnd() * Math.PI * 2;
    let k = 0;
    for (let i = 0; i < n; i++) {
      const p = spot(u + (rnd() - 0.5) * 30, i * 130);
      if (s0 + i * 130 > end || !clear(p.x, p.z, p.heading, 6, 6)) continue;
      const sy = 0.9 + rnd() * 0.2, at = { x: p.x, z: p.z, rot: wind, sx: 1, sz: 1, floor: 0, bay: 0 };
        puts.push({ p: { ...at, piece: "pl.turbine", y: 0, sy }, col: c.primary }, { p: { ...at, piece: "pl.rotor", y: HUB * sy, sy: 1 }, col: c.primary });
      keep.push({ x: p.x, z: p.z, heading: p.heading, hx: 6, hz: 6 });
      k++;
    }
    if (!k) return 0;
    len = n * 130;
  }
  out.puts.push(...puts);
  out.keep.push(...keep);
  return len;
}

/** The places' pieces in the world, drawn as the buildings are (each colour its own building, as the props'). */
export function buildPlaces(pl: Places, U: KitUniforms, mats: { pieces: Material; caps: Material }): Group {
  const byCol = new Map<string, Placement[]>();
  for (const { p, col } of pl.puts) { let l = byCol.get(col); if (!l) byCol.set(col, (l = [])); l.push(p); }
  // (the strip's style of window, its fullest: each lit or not on its own, warm, four in ten; a megablock's are lit a
  // floor at a time, some a television's blue)
  const sited: Sited[] = [...byCol].map(([c, list], k) => ({
    b: { seed: 7700 + k * 41, style: "strip", shape: "rect", floors: 0, height: 0, segments: 0, top: "", pattern: "", placements: list, caps: [], extent: [0, 0], signature: "" } as unknown as Building,
    at: new Matrix4(), col: new Color(c), win: 0, lit: 3,
  }));
  const g = sited.length ? drawBuildings(sited, U, mats, false, PLACE_PIECES).group : new Group();
  g.name = "places";
  // the parts that move, with the beat: each one's placement, in the order its mesh holds them (drawBuildings': by colour,
  // then as they were put)
  const moving = (name: string) => ({ mesh: g.getObjectByName(`kit:${name}`) as InstancedMesh | undefined, at: [...byCol.values()].flat().filter((p) => p.piece === name) });
  const beams = moving("pl.beam"), rotors = moving("pl.rotor");
  const m = new Matrix4(), turn = new Matrix4();
  g.userData.move = (beats: number) => {
    // a nod every two beats, each pumpjack starting its own way round; a twelfth of a turn a beat
    beams.at.forEach((p, i) => { m.makeRotationY(p.rot).setPosition(p.x, p.y, p.z); turn.makeRotationX(0.3 * Math.sin(Math.PI * (beats + (i % 2)))); beams.mesh!.setMatrixAt(i, m.multiply(turn)); });
    rotors.at.forEach((p, i) => { m.makeRotationY(p.rot).setPosition(p.x, p.y, p.z); turn.makeRotationZ((Math.PI / 6) * beats + i); rotors.mesh!.setMatrixAt(i, m.multiply(turn)); });
    for (const x of [beams, rotors]) if (x.mesh && x.at.length) x.mesh.instanceMatrix.needsUpdate = true;
  };
  return g;
}
