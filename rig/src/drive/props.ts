// The night drive's props (the world plan's phase 5, section 4: the districts' own things and the street furniture
// "where the camera comes close"), built from pieces of their own and drawn as the buildings are (kit-draw.ts):
//   - on the pavements of the streets: traffic signals at every crossroads' corners, bus shelters with a lit board,
//     benches, bins, hydrants, phone booths, vending machines, newsstands (the strip, at the road's own level, the most);
//   - over the strip's street, strings of bulbs from side to side;
//   - across the outskirts, a line of power pylons, their wires sagging between them;
//   - in the longest stretch of the outskirts, a refinery: its tanks, its columns ringed with light, a pipe rack, a flare
//     stack with its flame.
// The pylons and the refinery are planned before the city, so its buildings keep out of them.
import { Color, Float32BufferAttribute, Group, Matrix4, Mesh, type Material } from "three";
import { Soup, NONE, DIM, BRIGHT, atY, type V3, type Part } from "./kit-geo.ts";
import type { Piece } from "./kit-pieces.ts";
import type { Building, Placement } from "./kit-build.ts";
import { drawBuildings, type Sited, type KitUniforms } from "./kit-draw.ts";
import { frameAt, sectionAt, stream, type Route, type RouteSection, type District } from "./route.ts";
import { SIGNAL_LAT } from "./streets-plan.ts";
import { hashKey } from "../../../planner/src/library/rng.ts";
import type { KeepOut } from "./landmarks-plan.ts";

// ---------------------------------------------------------------------------------------------------------------------
// the pieces (x across the road, y up, z along it; a piece's -x toward the road where it faces it)

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const crs = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: V3): V3 => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
function strut(s: Soup, p0: V3, p1: V3, w: number, part: Part, long: number, ends = NONE): void {
  const u = unit(sub(p1, p0));
  const ref: V3 = Math.abs(u[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  const a = unit(crs(u, ref)), b = crs(u, a), h = w / 2;
  const c = [45, 135, 225, 315].map((d) => { const t = (d * Math.PI) / 180; return [0, 1, 2].map((i) => h * (Math.cos(t) * a[i] + Math.sin(t) * b[i])) as V3; });
  const at = (p: V3, o: V3): V3 => [p[0] + o[0], p[1] + o[1], p[2] + o[2]];
  for (let k = 0; k < 4; k++) s.quad(at(p0, c[k]), at(p0, c[(k + 1) % 4]), at(p1, c[(k + 1) % 4]), at(p1, c[k]), part, ends, long, ends, long);
}
const tall = (a: V3, b: V3) => Math.abs(a[1] - b[1]) > 0.3;

/** A traffic signal: a 5.5 m post, an arm out over the road (-x) 3.5 m, the head of three lamps hanging from it, the
 *  lit one its colour's (the others dark), a smaller head on the post. */
function signal(): Soup {
  const s = new Soup();
  s.box(-0.1, 0, -0.1, 0.1, 5.6, 0.1, "trim", DIM, "y0");
  s.box(-3.6, 5.4, -0.07, 0.1, 5.55, 0.07, "trim", DIM);
  for (const [x, y] of [[-3.0, 4.2], [0.0, 2.2]] as const) {
    s.box(x - 0.22, y, -0.25, x + 0.22, y + 1.1, 0.25, "shell", (a, b) => (tall(a, b) ? DIM : NONE));
    s.box(x - 0.16, y + 0.08, -0.26, x + 0.16, y + 0.36, -0.25, "light", NONE);
  }
  return s;
}
/** A street's name post: a thin pole, 4.9 m, its foot dim (its name plates are the city's signs, city.ts). */
function post(): Soup {
  return new Soup().box(-0.06, 0, -0.06, 0.06, 4.9, 0.06, "trim", DIM, "y0");
}
/** A bus shelter: 4.4 m along z, 1.6 deep, 2.6 high: its roof's edge lit, glass at its back, a lit board at one end, a
 *  bench inside. */
function shelter(): Soup {
  const s = new Soup();
  s.box(-0.9, 2.45, -2.3, 0.9, 2.6, 2.3, "shell", (a, b) => (atY(2.45)(a, b) ? BRIGHT : NONE));
  for (const z of [-2.1, 2.1]) s.box(0.55, 0, z - 0.06, 0.67, 2.45, z + 0.06, "trim", DIM, "y0 y1");
  s.box(0.6, 0.15, -2.05, 0.62, 2.3, 2.05, "glass", NONE);
  s.box(-0.7, 0.2, 2.15, 0.6, 2.3, 2.25, "sign", NONE);
  s.box(0.1, 0.45, -1.6, 0.5, 0.52, 1.6, "trim", DIM);
  return s;
}
function bench(): Soup {
  const s = new Soup();
  s.box(-0.22, 0.42, -0.9, 0.22, 0.5, 0.9, "trim", DIM);
  s.box(0.18, 0.5, -0.9, 0.24, 0.9, 0.9, "trim", DIM);
  return s;
}
function bin(): Soup { return new Soup().box(-0.3, 0, -0.3, 0.3, 1.0, 0.3, "trim", (a, b) => (atY(1)(a, b) ? DIM : NONE), "y0"); }
function hydrant(): Soup {
  const s = new Soup();
  s.box(-0.14, 0, -0.14, 0.14, 0.7, 0.14, "trim", NONE, "y0");
  s.box(-0.17, 0.7, -0.17, 0.17, 0.82, 0.17, "light", NONE);
  return s;
}
/** A phone booth: 1 m square, 2.3 high, lit inside through its glass, its top lit. */
function phone(): Soup {
  const s = new Soup();
  s.box(-0.5, 0, -0.5, 0.5, 2.3, 0.5, "lobby", (a, b) => (tall(a, b) ? DIM : NONE), "y0 y1");
  s.box(-0.55, 2.3, -0.55, 0.55, 2.5, 0.55, "sign", NONE);
  return s;
}
/** A vending machine: its front (-x) a lit panel. */
function vending(): Soup {
  const s = new Soup();
  s.box(-0.4, 0, -0.5, 0.4, 1.9, 0.5, "shell", (a, b) => (tall(a, b) ? DIM : NONE), "y0");
  s.box(-0.42, 0.25, -0.42, -0.4, 1.8, 0.42, "sign", NONE);
  return s;
}
/** A newsstand: 3 m along z, 2 deep, 2.6 high, its front (-x) open and lit, an awning over it. */
function newsstand(): Soup {
  const s = new Soup();
  s.box(-1, 0, -1.5, 1, 2.4, 1.5, "shell", (a, b) => (atY(2.4)(a, b) ? DIM : NONE), "y0");
  s.box(-1.02, 0.8, -1.3, -1.0, 2.0, 1.3, "shop", NONE);
  s.box(-1.9, 2.3, -1.6, -1.0, 2.45, 1.6, "trim", (a, b) => (atY(2.3)(a, b) ? BRIGHT : NONE));
  return s;
}
/** A string of bulbs across the strip's street: a post either side at its edge (11.8 m out), a wire between at 7 m
 *  sagging to 5.6, a bulb every metre. */
export const STRING_HALF = 11.8;
function bulbs(): Soup {
  const s = new Soup(), H = 7, sag = 1.4;
  for (const x of [-STRING_HALF, STRING_HALF]) s.box(x - 0.08, 0, -0.08, x + 0.08, H + 0.3, 0.08, "trim", DIM, "y0");
  const y = (x: number) => H - sag * (1 - (x / STRING_HALF) ** 2);
  const n = 24;
  for (let k = 0; k < n; k++) {
    const x0 = -STRING_HALF + (2 * STRING_HALF * k) / n, x1 = -STRING_HALF + (2 * STRING_HALF * (k + 1)) / n;
    strut(s, [x0, y(x0), 0], [x1, y(x1), 0], 0.03, "trim", DIM);
    const xm = (x0 + x1) / 2;
    s.box(xm - 0.09, y(xm) - 0.28, -0.09, xm + 0.09, y(xm) - 0.1, 0.09, "light", NONE);
  }
  return s;
}
/** A power pylon: four legs from an 8 m base narrowing to 2 m at 26 m, a mast to 35 m; arms across (x) at 15.5, 22 and
 *  28.5 m; its faces braced; a red light on top. The wires hang from the arms' ends (PYLON_WIRES) and one runs from mast
 *  to mast: from the road, four lines one over the other, the staff the lead instrument is written on (STAFF). */
export const PYLON_WIRES: [number, number][] = [[-9, 15.5], [9, 15.5], [-8, 22], [8, 22], [-6, 28.5], [6, 28.5], [0, 35]];
/** The staff's lines from the lowest: each wire's reach toward the road from the pylon's middle and its height (m). */
export const STAFF: [number, number][] = [[9, 15.5], [8, 22], [6, 28.5], [0, 35]];
/** How far the wires hang below their ends at a span's middle (m), and below the arms at its ends. */
const WIRE_SAG = 4, WIRE_DROP = 1.2;
/** A span of the power lines between two pylons: the road's distance at each, and the staff's lines at each end. */
export interface WireSpan { s0: number; s1: number; a: V3[]; b: V3[] }
/** The staff at `u` (0..1) along a span and `h` up it (0 the lowest line to 3 the highest, a half the space between). */
export function staffAt(w: WireSpan, u: number, h: number): V3 {
  const i = Math.max(0, Math.min(STAFF.length - 2, Math.floor(h))), k = h - i;
  const line = (j: number): V3 => [w.a[j][0] + (w.b[j][0] - w.a[j][0]) * u, w.a[j][1] + (w.b[j][1] - w.a[j][1]) * u - WIRE_SAG * 4 * u * (1 - u), w.a[j][2] + (w.b[j][2] - w.a[j][2]) * u];
  const p = line(i), q = line(i + 1);
  return [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k, p[2] + (q[2] - p[2]) * k];
}
function pylon(): Soup {
  const s = new Soup(), B = 4, T = 1, H = 26;
  const leg = (sx: number, sz: number, y: number): V3 => { const w = B + (T - B) * (y / H); return [sx * w, y, sz * w]; };
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) strut(s, leg(sx, sz, 0), leg(sx, sz, H), 0.35, "shell", BRIGHT);
  for (let y = 0; y < H - 1; y += 4.5) {
    const y1 = Math.min(H, y + 4.5);
    for (const sz of [-1, 1]) strut(s, leg(-1, sz, y), leg(1, sz, y1), 0.12, "trim", DIM);
    for (const sx of [-1, 1]) strut(s, leg(sx, -1, y), leg(sx, 1, y1), 0.12, "trim", DIM);
  }
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) strut(s, leg(sx, sz, H), [sx * 0.5, 35, sz * 0.5], 0.25, "shell", DIM);
  strut(s, [-9.4, 15.5, 0], [9.4, 15.5, 0], 0.5, "shell", BRIGHT);
  strut(s, [-8.4, 22, 0], [8.4, 22, 0], 0.5, "shell", BRIGHT);
  strut(s, [-6.4, 28.5, 0], [6.4, 28.5, 0], 0.4, "shell", BRIGHT);
  for (const [x, y] of PYLON_WIRES) s.box(x - 0.12, y - WIRE_DROP, -0.12, x + 0.12, y, 0.12, "light", NONE);
  s.box(-0.3, 35, -0.3, 0.3, 35.6, 0.3, "beacon");
  return s;
}
/** A refinery's tank: 12 m across, 14 high, rings round it, its rim lit, a band of light near its top. */
function tank(): Soup {
  const s = new Soup();
  s.lathe(0, 0, [[12, 0], [12, 4.6], [12, 9.3], [12, 13.2], [11, 14]], 20, "shell", (i) => (i === 3 ? BRIGHT : i > 0 && i < 3 ? DIM : NONE));
  s.lathe(0, 0, [[12.05, 11.6], [12.05, 12.3]], 20, "light", () => NONE, NONE, 0, true);
  return s;
}
/** A distillation column: 5 m across, 42 m, a ring of light at every platform. */
function column(): Soup {
  const s = new Soup();
  s.lathe(0, 0, [[2.5, 0], [2.5, 42], [1.2, 44]], 10, "shell", (i) => (i === 1 ? BRIGHT : NONE), DIM);
  for (let y = 8; y < 42; y += 8) s.lathe(0, 0, [[3.4, y], [3.4, y + 0.35]], 10, "light", () => NONE, NONE, 0, true);
  s.box(-0.3, 44, -0.3, 0.3, 44.6, 0.3, "beacon");
  return s;
}
/** The flare stack: a 62 m mast, its flame at the top (a light, the bloom's), a red light under it. */
function flare(): Soup {
  const s = new Soup();
  strut(s, [0, 0, 0], [0, 62, 0], 1.2, "shell", BRIGHT, DIM);
  for (let y = 4; y < 60; y += 6) strut(s, [-1.8, y, 0], [1.8, y + 3, 0], 0.1, "trim", DIM);
  s.box(-0.8, 62, -0.8, 0.8, 66.5, 0.8, "light", NONE);
  s.box(-0.35, 58, 0.6, 0.35, 58.7, 1.2, "beacon");
  return s;
}
/** A pipe rack: 30 m along z, 7 m high, its frame every 6 m, three pipes along it (their tops lit). */
function rack(): Soup {
  const s = new Soup();
  for (let z = -15; z <= 15; z += 6) {
    for (const x of [-2.5, 2.5]) strut(s, [x, 0, z], [x, 7, z], 0.4, "trim", DIM);
    strut(s, [-2.5, 7, z], [2.5, 7, z], 0.35, "trim", DIM);
  }
  for (const x of [-1.6, 0, 1.6]) strut(s, [x, 7.5, -15], [x, 7.5, 15], 0.8, "shell", BRIGHT);
  return s;
}

const piece = (name: string, make: () => Soup): Piece => ({ name, style: "any", role: "top", bays: 0, floors: 0, height: 0, make });
export const PROPS: Record<string, Piece> = Object.fromEntries([
  piece("sf.signal", signal), piece("sf.post", post), piece("sf.shelter", shelter), piece("sf.bench", bench), piece("sf.bin", bin), piece("sf.hydrant", hydrant),
  piece("sf.phone", phone), piece("sf.vend", vending), piece("sf.news", newsstand), piece("st.bulbs", bulbs),
  piece("ol.pylon", pylon), piece("ol.tank", tank), piece("ol.column", column), piece("ol.flare", flare), piece("ol.rack", rack),
].map((p) => [p.name, p]));

// ---------------------------------------------------------------------------------------------------------------------
// the plan

interface Put { p: Placement; col: string }
export interface PropStats { furniture: number; signals: number; strings: number; pylons: number; refinery: boolean }
export interface Props {
  puts: Put[]; wires: [V3, V3][]; keep: KeepOut[]; stats: PropStats;
  /** the power lines' spans, for the notes on them */
  spans?: WireSpan[];
  /** the road's crossroads' signals (planStreets): each one's place and turn, and the time the car crosses there (its
   *  lamps city.ts's, turning green as the car comes: phase 7) */
  signalsAt?: { x: number; z: number; rot: number; t: number }[];
  /** the strings of bulbs over the strip's street: where along the road (the close's camera rises clear of them) */
  strings?: number[];
}

/** How much street furniture a district's pavements have (0..1). */
const FURNISH: Partial<Record<District, number>> = { strip: 1, downtown: 0.7, waterfront: 0.5, ramp: 0.5, outskirts: 0.2 };

/** The outskirts' pylons and the refinery, before the city (their keep-out boxes for it); `clear` the city's clearance. */
export function planOutskirts(r: Route, clear: (x: number, z: number, heading: number, hx: number, hz: number) => boolean): Props {
  const puts: Put[] = [], wires: [V3, V3][] = [], keep: KeepOut[] = [], spans: WireSpan[] = [];
  const stats: PropStats = { furniture: 0, signals: 0, strings: 0, pylons: 0, refinery: false };
  // the stretches of outskirts (sections run together)
  const runs: [number, number, RouteSection][] = [];
  for (const sec of r.sections) {
    if (sec.district !== "outskirts") continue;
    const a = Math.max(sec.s0, -300), b = Math.min(sec.s1, r.length + 250);
    if (b - a < 1) continue;
    const last = runs[runs.length - 1];
    if (last && a - last[1] < 1) last[1] = b; else runs.push([a, b, sec]);
  }
  // the refinery: in the longest stretch over 400 m, on the side with room, 150 m out
  const longest = runs.slice().sort((x, y) => y[1] - y[0] - (x[1] - x[0]))[0];
  if (longest && longest[1] - longest[0] > 400) {
    const [a, b, sec] = longest;
    const rnd = stream(hashKey(sec.style, `drive:refinery:${Math.round(a)}`));
    const s = (a + b) / 2, f = frameAt(r, s);
    for (const side of rnd() < 0.5 ? [-1, 1] : [1, -1]) {
      const lat = side * 165;
      const cx = f.x + f.rx * lat, cz = f.z + f.rz * lat;
      if (!clear(cx, cz, f.heading, 75, 75)) continue;
      const at = (x: number, z: number): [number, number] => [cx + f.rx * x - f.fx * z, cz + f.rz * x - f.fz * z];
      const add = (piece: string, x: number, y: number, z: number, t: number, col: string, k = 1) => { const [wx, wz] = at(x, z); puts.push({ p: { piece, x: wx, y, z: wz, rot: -f.heading + t, sx: k, sy: k, sz: k, floor: 0, bay: 0 }, col }); };
      const c = sec.colours;
      for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) if (rnd() < 0.85) add("ol.tank", -40 + i * 30, 0, 22 + j * 30, 0, c.secondary, 0.8 + rnd() * 0.4);
      for (let i = 0; i < 3; i++) add("ol.column", -25 + i * 14, 0, -18 + rnd() * 6, 0, c.accent, 0.8 + rnd() * 0.45);
      add("ol.flare", 35, 0, -30, 0, "#ff9a3c");
      for (const z of [-2, 28]) add("ol.rack", 15, 0, z, 0, c.primary);
      add("ol.rack", -10, 0, 0, Math.PI / 2, c.primary);
      keep.push({ x: cx, z: cz, heading: f.heading, hx: 75, hz: 75 });
      stats.refinery = true;
      break;
    }
  }
  // the pylons: along each stretch over 300 m, one side, 75 m out, every 110 m; the wires between neighbours
  for (const [a, b, sec] of runs) {
    if (b - a < 300) continue;
    const rnd = stream(hashKey(sec.style, `drive:pylons:${Math.round(a)}`));
    const side = rnd() < 0.5 ? -1 : 1;
    let prev: { x: number; z: number; heading: number; s: number } | null = null;
    for (let s = a + 20 + rnd() * 60; s < b - 20; s += 110) {
      const f = frameAt(r, s), lat = side * (72 + rnd() * 6);
      const x = f.x + f.rx * lat, z = f.z + f.rz * lat;
      if (!clear(x, z, f.heading, 7, 7)) { prev = null; continue; }
      puts.push({ p: { piece: "ol.pylon", x, y: 0, z, rot: -f.heading, sx: 1, sy: 1, sz: 1, floor: 0, bay: 0 }, col: sec.colours.accent });
      keep.push({ x, z, heading: f.heading, hx: 8, hz: 8 });
      stats.pylons++;
      if (prev) {
        for (const [ax, ay] of PYLON_WIRES) {
          const p0: V3 = [prev.x + Math.cos(prev.heading) * ax, ay - WIRE_DROP, prev.z + Math.sin(prev.heading) * ax];
          const p1: V3 = [x + Math.cos(f.heading) * ax, ay - WIRE_DROP, z + Math.sin(f.heading) * ax];
          wires.push([p0, p1]);
        }
        const p = prev;
        spans.push({
          s0: p.s, s1: s,
          a: STAFF.map(([ax, ay]): V3 => [p.x - side * Math.cos(p.heading) * ax, ay - WIRE_DROP, p.z - side * Math.sin(p.heading) * ax]),
          b: STAFF.map(([ax, ay]): V3 => [x - side * Math.cos(f.heading) * ax, ay - WIRE_DROP, z - side * Math.sin(f.heading) * ax]),
        });
      }
      prev = { x, z, heading: f.heading, s };
    }
  }
  return { puts, wires, keep, stats, spans };
}

/** The street furniture and the strip's strings of bulbs, after the city (the crossroads the rows left a gap at, the
 *  pavements, `clear` the city's clearance with its exits). `water` whether a side's pavement is over water at s;
 *  `corner` where a post at s, `lat` from the road's middle, is clear of the street there, on toward -1 or 1 along it. */
export function planStreets(r: Route, into: Props, clear: (x: number, z: number, heading: number, hx: number, hz: number) => boolean, overWater: (i: 0 | 1, s: number) => boolean, corner: (s: number, lat: number, way: -1 | 1) => number = (s) => s): void {
  const { puts, stats } = into;
  const onStreet = (d: District) => d !== "highway" && d !== "tunnel";
  const crossLamps = r.lamps.filter((l) => l.downbeat && l.s > -300 && l.s < r.length + 250 && onStreet(sectionAt(r, Math.max(0, Math.min(r.length, l.s))).district));
  const cross = crossLamps.map((l) => l.s);
  const nearCross = (s: number, d: number) => cross.some((c) => Math.abs(s - c) < d);
  const put = (piece: string, s: number, lat: number, y: number, t: number, col: string, floor = 0) => {
    const f = frameAt(r, s), x = f.x + f.rx * lat, z = f.z + f.rz * lat;
    puts.push({ p: { piece, x, y, z, rot: -f.heading + t, sx: 1, sy: 1, sz: 1, floor, bay: 0 }, col });
  };
  // the signals: at each crossroads' four corners, each facing the traffic coming to it (its arm over the main road
  // on the near corners, over the cross street on the far ones: here all over the main road, the drive's view)
  crossLamps.forEach((l) => {
    const c = l.s;
    const sec = sectionAt(r, Math.max(0, Math.min(r.length, c)));
    const rnd = stream(hashKey(sec.style, `drive:signal:${Math.round(c)}`));
    // (with the city's lamps on them, the piece's own lamp dark: they turn as the car comes, city.ts's)
    const go = into.signalsAt ? "#101010" : rnd() < 0.6 ? "#46ff9a" : rnd() < 0.5 ? "#ffb02e" : "#ff3a4a";
    for (const [ds, side] of [[-8.2, 1], [8.2, -1], [-8.2, -1], [8.2, 1]] as const) {
      const i = side < 0 ? 0 : 1;
      const at = corner(c + ds, side * SIGNAL_LAT, ds < 0 ? -1 : 1);
      if (overWater(i, at)) continue;
      // (a piece's arm toward its -x: over the road from either side)
      put("sf.signal", at, side * SIGNAL_LAT, 0.14, side < 0 ? Math.PI : 0, go);
      const p = puts[puts.length - 1].p;
      into.signalsAt?.push({ x: p.x, z: p.z, rot: p.rot, t: l.t });
      stats.signals++;
    }
  });
  // the furniture: along each side's pavement, by the district's share, clear of the crossroads and the exits
  for (const sec of r.sections) {
    const share = FURNISH[sec.district] ?? 0;
    if (!share) continue;
    const a = Math.max(sec.s0, -300), b = Math.min(sec.s1, r.length + 250);
    const rnd = stream(hashKey(sec.style, `drive:furniture:${sec.ret}`));
    const c = sec.colours;
    for (const side of [-1, 1] as const) {
      const i = side < 0 ? 0 : 1;
      const face = side < 0 ? Math.PI : 0;
      for (let s = a + rnd() * 20; s < b; s += 9 + rnd() * 30 / share) {
        if (nearCross(s, 12) || overWater(i, s)) continue;
        const f = frameAt(r, s);
        const lat = side * (10.2 + rnd() * 0.8);
        if (!clear(f.x + f.rx * lat, f.z + f.rz * lat, f.heading, 1.2, 2.4)) continue;
        const u = rnd();
        // (the pieces facing the road: their -x to it)
        if (u < 0.14) put("sf.shelter", s, side * 10.6, 0.14, face, c.secondary, 60 + Math.floor(rnd() * 20));
        else if (u < 0.3) put("sf.bench", s, lat, 0.14, face, c.secondary);
        else if (u < 0.48) put("sf.bin", s, lat, 0.14, 0, c.primary);
        else if (u < 0.6) put("sf.hydrant", s, side * 9.0, 0.14, 0, "#ff5a4a");
        else if (u < 0.72) put("sf.phone", s, lat, 0.14, face, c.accent, 90 + Math.floor(rnd() * 20));
        else if (u < 0.86) put("sf.vend", s, lat, 0.14, face, rnd() < 0.5 ? c.primary : c.secondary, 100 + Math.floor(rnd() * 20));
        else put("sf.news", s, side * 10.4, 0.14, face, c.accent, 110 + Math.floor(rnd() * 20));
        stats.furniture++;
      }
    }
    // the strip's strings of bulbs over the street, every 15 m or so, clear of the crossroads
    if (sec.district === "strip") {
      const cols = ["#ffcf8a", c.accent, c.primary, "#ffcf8a"];
      let k = 0;
      for (let s = a + rnd() * 8; s < b; s += 13 + rnd() * 6) {
        if (nearCross(s, 9)) continue;
        if (overWater(0, s) || overWater(1, s)) continue;
        const f = frameAt(r, s);
        // (only where the road is at the street's own level)
        if (f.y > 1.5) continue;
        put("st.bulbs", s, 0, f.y + 0.14, 0, cols[k++ % cols.length]);
        (into.strings ??= []).push(s);
        stats.strings++;
      }
    }
  }
}

/** The props drawn: their pieces one Sited a colour (kit-draw.ts), the pylons' wires one mesh in the world. */
export function buildProps(pr: Props, U: KitUniforms, mats: { pieces: Material; caps: Material }, wireCol: string): Group {
  const byCol = new Map<string, Placement[]>();
  for (const { p, col } of pr.puts) { let l = byCol.get(col); if (!l) byCol.set(col, (l = [])); l.push(p); }
  const sited: Sited[] = [...byCol].map(([c, list], k) => ({
    b: { seed: 9900 + k * 43, style: "mega", shape: "rect", floors: 0, height: 0, segments: 0, top: "", pattern: "", placements: list, caps: [], extent: [0, 0], signature: "" } as unknown as Building,
    at: new Matrix4(), col: new Color(c), win: 0, lit: 2,
  }));
  const g = sited.length ? drawBuildings(sited, U, mats, false, PROPS).group : new Group();
  g.name = "props";
  if (pr.wires.length) {
    // each wire a catenary of a dozen bars, sagging 4 m
    const soup = new Soup();
    for (const [p0, p1] of pr.wires) {
      const n = 12;
      const pt = (t: number): V3 => [p0[0] + (p1[0] - p0[0]) * t, p0[1] + (p1[1] - p0[1]) * t - WIRE_SAG * 4 * t * (1 - t), p0[2] + (p1[2] - p0[2]) * t];
      for (let k = 0; k < n; k++) strut(soup, pt(k / n), pt((k + 1) / n), 0.07, "trim", DIM);
    }
    const geo = soup.geometry();
    const c = new Color(wireCol), info: number[] = [], col: number[] = [];
    for (let i = 0; i < soup.part.length; i++) { info.push(9990, 0, 0, 0); col.push(c.r, c.g, c.b); }
    geo.setAttribute("kInfo", new Float32BufferAttribute(info, 4));
    geo.setAttribute("kCol", new Float32BufferAttribute(col, 3));
    const m = new Mesh(geo, mats.caps);
    m.name = "props:wires";
    g.add(m);
  }
  return g;
}
