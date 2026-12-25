// The night drive's open lots (the world plan's phase 5, section 3: "every gap has a reason"): a lot in a front row left
// without a building, on purpose, and filled with what such a lot holds, by its district:
//   - a parking lot: its bays painted, lit by tall poles, a booth at its gate, some of its bays taken (the traffic's
//     own cars, parked, their lights off);
//   - a plaza: paved, its edge lit, a light sculpture in its middle (a ring, a spire or a stack of cubes), planters and
//     benches, lamps;
//   - a construction site: a hoarding with a strip of light along its top, a tower crane, the frame of a building going
//     up a few floors, floodlights, the site's cabins;
//   - a park: its edge a low lit wall, neon palms, lamps along a path;
//   - in the outskirts a gas station: a canopy lit underneath, its pumps, the shop, a tall price sign;
// and along some stretches of the outskirts a row of neon palms by the road.
import { BufferGeometry, Color, Group, InstancedBufferAttribute, InstancedMesh, Matrix4, Quaternion, Vector3, type Material } from "three";
import { Soup, NONE, DIM, BRIGHT, atY, type V3, type Part } from "./kit-geo.ts";
import type { Piece } from "./kit-pieces.ts";
import type { Building, Placement } from "./kit-build.ts";
import { drawBuildings, type Sited, type KitUniforms } from "./kit-draw.ts";
import { frameAt, type Route, type RouteSection } from "./route.ts";
import { SHORE, BOX_L, BOX_H } from "./shore.ts";
import { TRAFFIC, OPTION, chooseVariant, type CarModels } from "./models.ts";
import { trafficGeometry, trafficMaterial, type CityUniforms } from "./city.ts";
import { pickLot, type OpenKind } from "./blocks-plan.ts";
export { pickLot };

// ---------------------------------------------------------------------------------------------------------------------
// the pieces (x across the road, y up, z along it)

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const crs = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: V3): V3 => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
/** A square bar from p0 to p1 (shore.ts's). */
function strut(s: Soup, p0: V3, p1: V3, w: number, part: Part, long: number, ends = NONE): void {
  const u = unit(sub(p1, p0));
  const ref: V3 = Math.abs(u[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  const a = unit(crs(u, ref)), b = crs(u, a), h = w / 2;
  const c = [45, 135, 225, 315].map((d) => { const t = (d * Math.PI) / 180; return [0, 1, 2].map((i) => h * (Math.cos(t) * a[i] + Math.sin(t) * b[i])) as V3; });
  const at = (p: V3, o: V3): V3 => [p[0] + o[0], p[1] + o[1], p[2] + o[2]];
  for (let k = 0; k < 4; k++) s.quad(at(p0, c[k]), at(p0, c[(k + 1) % 4]), at(p1, c[(k + 1) % 4]), at(p1, c[k]), part, ends, long, ends, long);
}
const flatEdge = (y: number) => (a: V3, b: V3) => (atY(y)(a, b) ? DIM : NONE);

/** A lot's pad: a unit square (stretched), 12 cm high, its top's edges dim: the kerb round it. */
function pad(): Soup {
  return new Soup().box(-0.5, 0, -0.5, 0.5, 0.12, 0.5, "trim", flatEdge(0.12), "y0");
}
/** A row of ten parking bays, 2.6 m each along z, 5.5 m deep (x from 0): the lines between them painted. */
export const BAYS = 10, BAY_W = 2.6, BAY_D = 5.5;
function bays(): Soup {
  const s = new Soup(), y = 0.13;
  for (let k = 0; k <= BAYS; k++) {
    const z = -(BAYS * BAY_W) / 2 + k * BAY_W;
    s.quad([0, y, z - 0.06], [0, y, z + 0.06], [BAY_D, y, z + 0.06], [BAY_D, y, z - 0.06], "trim", NONE, DIM, NONE, DIM);
  }
  const z0 = -(BAYS * BAY_W) / 2, z1 = -z0;
  s.quad([BAY_D, y, z0], [BAY_D, y, z1], [BAY_D + 0.12, y, z1], [BAY_D + 0.12, y, z0], "trim", DIM, NONE, DIM, NONE);
  return s;
}
/** A lot's light pole: 10 m, an arm across, a head at each end. */
function pole(): Soup {
  const s = new Soup();
  s.box(-0.12, 0, -0.12, 0.12, 10, 0.12, "trim", DIM, "y0");
  s.box(-2.2, 9.8, -0.08, 2.2, 10, 0.08, "trim", DIM);
  for (const x of [-2.1, 1.3]) s.box(x, 9.55, -0.35, x + 0.8, 9.8, 0.35, "light", NONE, "y1");
  return s;
}
/** A booth: 3 x 2.6 x 3 m, glass on its sides, its roof's edge lit. */
function booth(): Soup {
  const s = new Soup();
  s.box(-1.5, 0, -1.5, 1.5, 2.6, 1.5, "shell", (a, b) => (atY(2.6)(a, b) ? BRIGHT : NONE), "y0");
  s.box(-1.52, 1.0, -1.2, 1.52, 2.2, 1.2, "glass", NONE, "y0 y1");
  return s;
}
/** A plaza's planter: 3 m square, 0.9 m high, its top's edges lit. */
function planter(): Soup {
  return new Soup().box(-1.5, 0, -1.5, 1.5, 0.9, 1.5, "shell", (a, b) => (atY(0.9)(a, b) ? BRIGHT : NONE), "y0");
}
/** A bench: 2.2 m long along z. */
function bench(): Soup {
  const s = new Soup();
  s.box(-0.25, 0.42, -1.1, 0.25, 0.5, 1.1, "trim", DIM);
  s.box(0.2, 0.5, -1.1, 0.26, 0.95, 1.1, "trim", DIM);
  return s;
}
/** The sculptures: an upright ring of light, 10 m across; a spire banded with light, 16 m; a stack of three cubes,
 *  their edges lit, each turned from the one under it. */
function ring(): Soup {
  const s = new Soup(), R = 5, n = 28;
  s.box(-1.2, 0, -1.2, 1.2, 0.6, 1.2, "shell", (a, b) => (atY(0.6)(a, b) ? BRIGHT : NONE), "y0");
  for (let k = 0; k < n; k++) {
    const a0 = (k / n) * Math.PI * 2, a1 = ((k + 1) / n) * Math.PI * 2;
    strut(s, [0, R + 0.6 + Math.sin(a0) * R, Math.cos(a0) * R], [0, R + 0.6 + Math.sin(a1) * R, Math.cos(a1) * R], 0.35, "light", NONE);
  }
  return s;
}
function spire(): Soup {
  const s = new Soup(), H = 16;
  for (let k = 0; k < 8; k++) {
    const y0 = (k * H) / 8, y1 = ((k + 1) * H) / 8, w0 = 1.4 * (1 - k / 9), w1 = 1.4 * (1 - (k + 1) / 9);
    const w = (w0 + w1) / 2;
    s.box(-w, y0, -w, w, y1 - 0.35, w, "shell", (a, b) => (Math.abs(a[1] - b[1]) > 0.5 ? DIM : NONE), "y0 y1");
    s.box(-w - 0.03, y1 - 0.35, -w - 0.03, w + 0.03, y1, w + 0.03, "light", NONE);
  }
  s.box(-0.25, H, -0.25, 0.25, H + 2.5, 0.25, "light", NONE);
  return s;
}
function cubes(): Soup {
  const s = new Soup();
  let y = 0;
  for (const [w, turn] of [[3.2, 0], [2.4, 0.6], [1.7, 1.2]] as const) {
    s.add(new Soup().box(-w / 2, 0, -w / 2, w / 2, w, w / 2, "shell", BRIGHT), 0, y, 0, turn);
    y += w;
  }
  return s;
}
/** A hoarding: a unit long along z (stretched), 2.4 m high, a strip of light along its top. */
function hoarding(): Soup {
  const s = new Soup();
  s.box(-0.1, 0, -0.5, 0.1, 2.4, 0.5, "shell", (a, b) => (atY(2.4)(a, b) && Math.abs(a[2] - b[2]) > 0.3 ? DIM : NONE), "z0 z1 y0");
  s.box(-0.12, 2.4, -0.5, 0.12, 2.5, 0.5, "light", NONE, "z0 z1 y0");
  return s;
}
/** A tower crane: its lattice mast 2 m square to 46 m, the slewing deck, the jib out 52 m along -z and the counter-jib
 *  16 m back with its weights, the peak over them with its ties, the cab, the trolley and its hook's line, beacons at
 *  the peak and at both ends. */
function towerCrane(): Soup {
  const s = new Soup(), M = 1, H = 46, J = 52, C = 16, P = H + 9;
  for (const x of [-M, M]) for (const z of [-M, M]) strut(s, [x, 0, z], [x, H, z], 0.25, "shell", BRIGHT);
  for (let y = 0; y < H; y += 3) {
    strut(s, [-M, y, M], [M, y + 3, M], 0.12, "trim", DIM);
    strut(s, [M, y, -M], [M, y + 3, M], 0.12, "trim", DIM);
  }
  s.box(-1.6, H, -2, 1.6, H + 1.2, 2, "shell", (a, b) => (atY(H + 1.2)(a, b) ? DIM : NONE));
  // the jib: two bottom chords and a top one, a zigzag between
  for (const x of [-0.9, 0.9]) strut(s, [x, H + 1.2, -1], [x, H + 1.2, -J], 0.22, "shell", BRIGHT);
  strut(s, [0, H + 2.8, -1], [0, H + 2.8, -J + 2], 0.18, "shell", DIM);
  for (let z = -2; z > -J + 3; z -= 4) strut(s, [0.9, H + 1.2, z], [0, H + 2.8, z - 2], 0.08, "trim", DIM);
  // the counter-jib and its weights
  for (const x of [-0.9, 0.9]) strut(s, [x, H + 1.2, 1], [x, H + 1.2, C], 0.22, "shell", DIM);
  s.box(-1.4, H - 1.6, C - 5, 1.4, H + 1.1, C, "shell", (a, b) => (Math.abs(a[1] - b[1]) > 1 ? DIM : BRIGHT));
  // the peak and its ties
  strut(s, [0, H + 1.2, 0], [0, P, 0], 0.4, "shell", DIM);
  strut(s, [0, P, 0], [0, H + 2.8, -J * 0.6], 0.1, "trim", DIM);
  strut(s, [0, P, 0], [0, H + 1.2, C - 1], 0.1, "trim", DIM);
  // the cab, the trolley and its line
  s.box(1.0, H - 1.8, -2.6, 3.0, H + 0.4, -0.6, "shell", DIM);
  s.box(3.01, H - 1.3, -2.4, 3.03, H, -0.8, "glass");
  s.box(-1.1, H + 0.3, -30, 1.1, H + 1.1, -27, "shell", DIM);
  strut(s, [0, H + 0.3, -28.5], [0, H - 22, -28.5], 0.06, "trim", DIM);
  s.box(-0.6, H - 23, -29.1, 0.6, H - 22, -27.9, "light", NONE);
  s.box(-0.35, P, -0.35, 0.35, P + 0.8, 0.35, "beacon");
  s.box(-0.35, H + 1.2, -J - 0.6, 0.35, H + 2.0, -J + 0.1, "beacon");
  s.box(-0.35, H + 1.2, C - 0.1, 0.35, H + 2.0, C + 0.6, "beacon");
  return s;
}
/** A floor of a building going up: 18 m square, columns on a 6 m grid 4 m tall, the slab over them, its edge lit. */
export const FRAME = 18, FRAME_H = 4;
function frameFloor(): Soup {
  const s = new Soup(), h = FRAME / 2;
  for (let i = 0; i <= 3; i++) for (let j = 0; j <= 3; j++) {
    const x = -h + i * 6, z = -h + j * 6;
    s.box(x - 0.3, 0, z - 0.3, x + 0.3, FRAME_H - 0.35, z + 0.3, "shell", (a, b) => (Math.abs(a[1] - b[1]) > 1 && (i === 0 || i === 3 || j === 0 || j === 3) ? DIM : NONE), "y0 y1");
  }
  s.box(-h - 0.2, FRAME_H - 0.35, -h - 0.2, h + 0.2, FRAME_H, h + 0.2, "shell", (a, b) => (atY(FRAME_H - 0.35)(a, b) ? BRIGHT : atY(FRAME_H)(a, b) ? DIM : NONE));
  return s;
}
/** A floodlight: a 9 m mast, a bank of light at its top tipped over the site. */
function flood(): Soup {
  const s = new Soup();
  s.box(-0.12, 0, -0.12, 0.12, 9, 0.12, "trim", DIM, "y0");
  s.add(new Soup().box(-1.2, -0.5, -0.2, 1.2, 0.5, 0.2, "light", NONE), 0, 9.2, 0, 0);
  s.box(-1.25, 8.6, 0.2, 1.25, 9.8, 0.35, "trim", DIM);
  return s;
}
/** A neon palm: a trunk leaning and curving to 9 m in segments (dim), seven fronds of light drooping from its top. */
/** A neon palm, one of PALMS designs (the owner, 2026-12-18: "all of the 'fronds' look identical, and not really like
 *  fronds"): a trunk leaning and curving up, ringed, narrowing; a crown; and 8 to 12 fronds round it, each a spine
 *  arching out from the crown and drooping under its own weight (the young ones standing up, the old hanging), with
 *  pairs of leaflets along it, longest in its middle, angled on toward its tip and down, a V along the spine. Each
 *  design its own lean, height, count and set of fronds, from its number. */
export const PALMS = 4;
function palm(v: number): Soup {
  const s = new Soup();
  let seed = 0x9e3779b9 ^ (v * 0x85ebca6b);
  const rnd = () => { seed = (Math.imul(seed ^ (seed >>> 15), 0x2c1b3c6d) + 0x6d2b79f5) | 0; return ((seed ^ (seed >>> 13)) >>> 0) / 4294967296; };
  // the trunk: 8 to 10.5 m, leaning toward +x by up to 1.6 m, a little S in it
  const H = 8 + rnd() * 2.5, lean = 0.4 + rnd() * 1.2, wob = (rnd() - 0.5) * 0.5;
  const pts: V3[] = [];
  for (let k = 0; k <= 8; k++) { const t = k / 8; pts.push([lean * t * t + wob * Math.sin(t * Math.PI), H * t, 0.3 * wob * Math.sin(t * Math.PI * 2)]); }
  for (let k = 0; k < 8; k++) strut(s, pts[k], pts[k + 1], 0.46 - k * 0.035, "trim", DIM, DIM);
  const top = pts[8];
  // the crown: a short knob, and a few dates hanging under it
  strut(s, [top[0], top[1] - 0.6, top[2]], [top[0], top[1] + 0.35, top[2]], 0.55, "trim", NONE, DIM);
  for (let k = 0; k < 3 + Math.floor(rnd() * 3); k++) {
    const a = rnd() * Math.PI * 2, r = 0.32;
    const c: V3 = [top[0] + Math.cos(a) * r, top[1] - 0.55 - rnd() * 0.3, top[2] + Math.sin(a) * r];
    s.box(c[0] - 0.11, c[1] - 0.11, c[2] - 0.11, c[0] + 0.11, c[1] + 0.11, c[2] + 0.11, "trim", NONE);
  }
  // the fronds
  const n = 8 + Math.floor(rnd() * 5), turn0 = rnd() * Math.PI * 2;
  for (let f = 0; f < n; f++) {
    const a = turn0 + (f / n) * Math.PI * 2 + (rnd() - 0.5) * 0.45;
    // its age: young (up, short, little droop) to old (out, long, hanging)
    const age = f % 3 === 0 ? rnd() * 0.35 : 0.35 + rnd() * 0.65;
    const len = 3.2 + age * 2.2 + rnd() * 0.6;
    const e0 = (60 - age * 50 + (rnd() - 0.5) * 12) * Math.PI / 180;
    const droop = (35 + age * 95) * Math.PI / 180;
    const twist = (rnd() - 0.5) * 0.25;
    const N = 10, seg = len / N;
    const spine: V3[] = [[top[0], top[1] + 0.25, top[2]]];
    const dirs: V3[] = [];
    for (let k = 1; k <= N; k++) {
      const u = k / N, e = e0 - droop * Math.pow(u, 1.6), az = a + twist * u;
      const d: V3 = [Math.cos(az) * Math.cos(e), Math.sin(e), Math.sin(az) * Math.cos(e)];
      const p = spine[k - 1];
      spine.push([p[0] + d[0] * seg, p[1] + d[1] * seg, p[2] + d[2] * seg]);
      dirs.push(d);
    }
    for (let k = 0; k < N; k++) strut(s, spine[k], spine[k + 1], 0.09 - k * 0.006, "light", NONE);
    // its leaflets: a pair at each of 3 points a segment, from a fifth of the way along
    const most = 0.75 + age * 0.45 + rnd() * 0.2;
    for (let k = 2; k < N; k++) {
      for (let j = 0; j < 3; j++) {
        const u = (k + j / 3) / N;
        const p0 = spine[k], p1 = spine[k + 1], q = j / 3;
        const P: V3 = [p0[0] + (p1[0] - p0[0]) * q, p0[1] + (p1[1] - p0[1]) * q, p0[2] + (p1[2] - p0[2]) * q];
        const T = dirs[k];
        const side = unit(crs(T, [0, 1, 0]));
        const down = crs(side, T);
        const l = most * Math.pow(Math.sin(Math.PI * Math.min(1, (u - 0.15) / 0.85)), 0.7) * (0.85 + rnd() * 0.3);
        if (l < 0.12) continue;
        for (const sd of [-1, 1]) {
          // out to the side, on toward the tip, and down (the V)
          const L = unit([side[0] * sd + T[0] * 0.55 - down[0] * 0.55, side[1] * sd + T[1] * 0.55 - down[1] * 0.55, side[2] * sd + T[2] * 0.55 - down[2] * 0.55]);
          const w = 0.05;
          const b0: V3 = [P[0] - T[0] * w, P[1] - T[1] * w, P[2] - T[2] * w], b1: V3 = [P[0] + T[0] * w, P[1] + T[1] * w, P[2] + T[2] * w];
          const tip: V3 = [P[0] + L[0] * l, P[1] + L[1] * l, P[2] + L[2] * l];
          s.tri(b0, b1, tip, "light", NONE, NONE, NONE);
        }
      }
    }
  }
  return s;
}
/** A gas station's canopy: 20 m along z, 12 across, its roof from 5.2 to 6.2 m, its fascia's edges lit, lit underneath,
 *  on four columns. */
function canopy(): Soup {
  const s = new Soup();
  s.box(-6, 5.2, -10, 6, 6.2, 10, "shell", (a, b) => (atY(5.2)(a, b) || atY(6.2)(a, b) ? BRIGHT : NONE));
  s.box(-5.6, 5.15, -9.6, 5.6, 5.2, 9.6, "light", NONE, "y1");
  for (const x of [-3.5, 3.5]) for (const z of [-6, 6]) s.box(x - 0.25, 0, z - 0.25, x + 0.25, 5.2, z + 0.25, "trim", DIM, "y0 y1");
  return s;
}
/** A pump on its island. */
function pump(): Soup {
  const s = new Soup();
  s.box(-0.6, 0, -2.4, 0.6, 0.2, 2.4, "trim", (a, b) => (atY(0.2)(a, b) ? DIM : NONE), "y0");
  s.box(-0.35, 0.2, -0.5, 0.35, 1.9, 0.5, "shell", (a, b) => (Math.abs(a[1] - b[1]) > 1 ? DIM : NONE), "y0");
  s.box(-0.36, 1.45, -0.42, 0.36, 1.8, 0.42, "light", NONE, "y0 y1");
  return s;
}
/** The station's shop: 16 m along z, 9 across, 4.2 high, its front (to -x) lit glass. */
function shop(): Soup {
  const s = new Soup();
  s.box(-4.5, 0, -8, 4.5, 4.2, 8, "shell", (a, b) => (atY(4.2)(a, b) ? BRIGHT : NONE), "y0");
  s.box(-4.52, 0.3, -7, -4.5, 3.0, 7, "shop", NONE);
  s.box(-4.6, 3.4, -6, -4.52, 4.0, 6, "sign", NONE);
  return s;
}
/** The price sign: a 12 m pole, a board 3 m wide and 5 tall at its top. */
function priceSign(): Soup {
  const s = new Soup();
  s.box(-0.25, 0, -0.25, 0.25, 12, 0.25, "trim", DIM, "y0");
  s.box(-0.3, 12, -1.5, 0.3, 17, 1.5, "shell", BRIGHT);
  for (const x of [-0.31, 0.31]) s.box(Math.min(x, x * 1.01), 12.4, -1.3, Math.max(x, x * 1.01), 16.6, 1.3, "sign", NONE);
  return s;
}

/** A fountain (the city grid's parks, blocks-plan.ts): a round basin 14 m across, its rim 0.6 m high and lit along its
 *  top, its water dark glass; a column in its middle with a dish on it; jets of light arching up from the dish and out
 *  over the water, and one straight up. */
function fountain(): Soup {
  const s = new Soup(), R = 7, n = 20, chord = 2 * R * Math.sin(Math.PI / n) + 0.06;
  for (let k = 0; k < n; k++) {
    const a = ((k + 0.5) / n) * Math.PI * 2;
    s.add(new Soup().box(-0.25, 0, -chord / 2, 0.25, 0.6, chord / 2, "shell", (p, q) => (atY(0.6)(p, q) && Math.abs(p[2] - q[2]) > 0.3 ? BRIGHT : NONE), "y0"), Math.cos(a) * (R - 0.25), 0, Math.sin(a) * (R - 0.25), -a);
    const a0 = (k / n) * Math.PI * 2, a1 = ((k + 1) / n) * Math.PI * 2;
    s.tri([0, 0.45, 0], [Math.cos(a1) * (R - 0.4), 0.45, Math.sin(a1) * (R - 0.4)], [Math.cos(a0) * (R - 0.4), 0.45, Math.sin(a0) * (R - 0.4)], "glass", NONE, NONE, NONE);
  }
  s.box(-0.5, 0, -0.5, 0.5, 2.2, 0.5, "shell", DIM, "y0");
  s.box(-1.8, 2.2, -1.8, 1.8, 2.5, 1.8, "shell", (p, q) => (atY(2.5)(p, q) ? BRIGHT : NONE));
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2, c = Math.cos(a), sn = Math.sin(a);
    const pts: V3[] = [[c * 1.6, 2.5, sn * 1.6], [c * 2.6, 4.6, sn * 2.6], [c * 3.6, 4.2, sn * 3.6], [c * 4.5, 0.5, sn * 4.5]];
    for (let i = 0; i < 3; i++) strut(s, pts[i], pts[i + 1], 0.12, "light", NONE);
  }
  strut(s, [0, 2.5, 0], [0, 7.5, 0], 0.18, "light", NONE);
  return s;
}
/** A rail track (the city grid's rail yards): a unit long along z (stretched), its bed 3 m wide, its two rails 1.435 m
 *  apart, their tops' edges dim. */
function track(): Soup {
  const s = new Soup();
  s.box(-1.5, 0, -0.5, 1.5, 0.12, 0.5, "trim", NONE, "z0 z1 y0");
  for (const x of [-0.72, 0.72]) s.box(x - 0.04, 0.12, -0.5, x + 0.04, 0.27, 0.5, "trim", (p, q) => (atY(0.27)(p, q) && Math.abs(p[2] - q[2]) > 0.3 ? DIM : NONE), "z0 z1 y0");
  return s;
}
/** A flatcar on the rails: its deck 13 m long along z and 2.8 wide, its top at 1.3 m and its edges dim; its two bogies. */
function flatcar(): Soup {
  const s = new Soup();
  s.box(-1.4, 1.0, -6.5, 1.4, 1.3, 6.5, "trim", (p, q) => (atY(1.3)(p, q) ? DIM : NONE));
  for (const z of [-4.8, 4.8]) s.box(-1.1, 0.27, z - 1.3, 1.1, 1.0, z + 1.3, "shell", NONE, "y0");
  return s;
}

const piece = (name: string, make: () => Soup): Piece => ({ name, style: "any", role: "top", bays: 0, floors: 0, height: 0, make });
export const LOTS: Record<string, Piece> = Object.fromEntries([
  piece("lot.pad", pad), piece("lot.bays", bays), piece("lot.pole", pole), piece("lot.booth", booth),
  piece("pl.planter", planter), piece("pl.bench", bench), piece("pl.ring", ring), piece("pl.spire", spire), piece("pl.cubes", cubes),
  piece("cs.fence", hoarding), piece("cs.crane", towerCrane), piece("cs.frame", frameFloor), piece("cs.flood", flood),
  ...Array.from({ length: PALMS }, (_, v) => piece(`pk.palm${v}`, () => palm(v))), piece("gs.canopy", canopy), piece("gs.pump", pump), piece("gs.shop", shop), piece("gs.sign", priceSign),
  piece("pk.fountain", fountain), piece("ry.track", track), piece("ry.flat", flatcar),
].map((p) => [p.name, p]));
const CATALOGUE: Record<string, Piece> = { ...SHORE, ...LOTS };

// ---------------------------------------------------------------------------------------------------------------------
// the plan

/** (Which lots are left open, and as what: blocks-plan.ts's pickLot, for the rows and the city grid alike.) */
export type LotKind = OpenKind;

export interface Lot {
  kind: LotKind; s: number; w: number; d: number; lat: number; sec: RouteSection; seed: number;
  /** a lot of the city grid's (blocks-plan.ts): its centre and the unit vector from it away from its street; else the
   *  road's frame at s, `lat` from its middle */
  frame?: { x: number; z: number; nx: number; nz: number };
  /** its ground's height (m): the city grid's blocks' paving at the kerb's */
  y0?: number;
}
interface Put { p: Placement; col: string }
export interface LotStats { lots: Partial<Record<LotKind, number>>; palms: number; parked: number; where: { kind: LotKind; s: number; side: number }[] }
export interface Parked { kind: number; m: Matrix4; seed: number }

/** The open lots' pieces and parked cars, and the outskirts' palms along the road, in the world. */
export function planLots(r: Route, lots: Lot[], palmRows: { s0: number; s1: number; side: number; sec: RouteSection; seed: number }[], clear: (x: number, z: number, heading: number) => boolean = () => true): { puts: Put[]; parked: Parked[]; stats: LotStats } {
  const puts: Put[] = [], parked: Parked[] = [];
  const stats: LotStats = { lots: {}, palms: 0, parked: 0, where: lots.map((l) => ({ kind: l.kind, s: Math.round(l.s), side: l.lat < 0 ? -1 : 1 })) };
  const q = new Quaternion(), Y = new Vector3(0, 1, 0), one = new Vector3(1, 1, 1);
  for (const lot of lots) {
    stats.lots[lot.kind] = (stats.lots[lot.kind] ?? 0) + 1;
    const f = frameAt(r, lot.s), fr = lot.frame, side = fr ? 1 : lot.lat < 0 ? -1 : 1;
    let st = lot.seed >>> 0;
    const rnd = () => ((st = (Math.imul(st ^ (st >>> 15), 0x2c1b3c6d) + 0x6d2b79f5) >>> 0) / 4294967296);
    // the lot's own frame: x across from its middle (+x away from the road), z along it (-z ahead); y over the ground
    // (a grid lot's: x along its own away (nx, nz), z along (-nz, nx), the turn that takes a piece's x there)
    const turn = fr ? Math.atan2(-fr.nz, fr.nx) : -f.heading;
    const at = (x: number, z: number): [number, number] => {
      if (fr) return [fr.x + fr.nx * x - fr.nz * z, fr.z + fr.nz * x + fr.nx * z];
      const lat = lot.lat + side * x;
      return [f.x + f.rx * lat - f.fx * z, f.z + f.rz * lat - f.fz * z];
    };
    // (a piece's own -x toward the road)
    const face = side < 0 ? Math.PI : 0;
    const y0 = lot.y0 ?? 0;
    const put = (piece: string, x: number, y: number, z: number, t: number, col: string, sx = 1, sy = 1, sz = 1, floor = 0, bay = 0) => {
      const [wx, wz] = at(x, z);
      puts.push({ p: { piece, x: wx, y: y + y0, z: wz, rot: turn + t, sx, sy, sz, floor, bay }, col });
    };
    const c = lot.sec.colours;
    const W = lot.w - 2, D = lot.d - 2;
    put("lot.pad", 0, 0, 0, 0, c.secondary, lot.d - 1, 1, lot.w - 1);
    if (lot.kind === "parking") {
      // modules across the lot's depth: a row of bays, the aisle, a row facing it (the second only where it fits); poles
      // between; a booth at the gate by the road (a bays piece's +x away from the road: `away`)
      const away = side < 0 ? Math.PI : 0;
      const mods = Math.max(1, Math.floor((D - 1) / 17));
      const perRow = Math.max(1, Math.floor(W / (BAYS * BAY_W)));
      for (let i = 0; i < mods; i++) for (let j = 0; j < perRow; j++) {
        const x = -D / 2 + 1 + i * 17, z = -((perRow - 1) * BAYS * BAY_W) / 2 + j * BAYS * BAY_W;
        const two = x + 17 <= D / 2;
        put("lot.bays", x, 0, z, away, "#d8dcff");
        if (two) put("lot.bays", x + 17, 0, z, away + Math.PI, "#d8dcff");
        for (let b = 0; b < BAYS; b++) {
          for (const [bx, tt] of (two ? [[x + BAY_D / 2, Math.PI / 2], [x + 17 - BAY_D / 2, -Math.PI / 2]] : [[x + BAY_D / 2, Math.PI / 2]]) as [number, number][]) {
            if (rnd() > 0.55) continue;
            const bz = z - (BAYS * BAY_W) / 2 + (b + 0.5) * BAY_W;
            const [wx, wz] = at(bx, bz);
            const m = new Matrix4().compose(new Vector3(wx, 0.13 + y0, wz), q.setFromAxisAngle(Y, turn + tt + (rnd() - 0.5) * 0.06), one);
            parked.push({ kind: -1, m, seed: Math.floor(rnd() * 1e9) });
          }
        }
        if (j < perRow - 1 || perRow === 1) put("lot.pole", x + 8.5, 0, z + (BAYS * BAY_W) / 2, 0, "#ffd9a8");
      }
      put("lot.booth", -D / 2 + 1.5, 0.12, W / 2 - 3, face, c.accent, 1, 1, 1, 70 + (lot.seed % 50), 0);
    } else if (lot.kind === "plaza") {
      const which = ["pl.ring", "pl.spire", "pl.cubes"][lot.seed % 3];
      put(which, 0, 0.12, 0, rnd() * Math.PI, c.accent);
      for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) {
        put("pl.planter", (x * D) / 3.2, 0.12, (z * W) / 3.2, 0, c.primary);
        put("pl.bench", (x * D) / 5, 0.12, (z * W) / 3.2, x > 0 ? Math.PI : 0, c.secondary);
      }
      for (const z of [-W / 2 + 1, W / 2 - 1]) put("sh.lamp", -D / 2 + 1, 0.12, z, face, "#ffd9a8");
    } else if (lot.kind === "site") {
      // the hoarding round three sides and along the front, a gate left in it
      const runs: [number, number, number, number][] = [[-D / 2, -W / 2, -D / 2, -2], [-D / 2, 4, -D / 2, W / 2], [D / 2, -W / 2, D / 2, W / 2], [-D / 2, -W / 2, D / 2, -W / 2], [-D / 2, W / 2, D / 2, W / 2]];
      for (const [x0, z0, x1, z1] of runs) {
        const len = Math.hypot(x1 - x0, z1 - z0);
        if (len < 1) continue;
        put("cs.fence", (x0 + x1) / 2, 0, (z0 + z1) / 2, x0 === x1 ? 0 : Math.PI / 2, c.accent, 1, 1, len);
      }
      // the frame going up, its floors; the crane beside it; floodlights at two corners; cabins by the gate
      const floors = 2 + Math.floor(rnd() * 5);
      const fx = Math.min(D / 2 - 10, 2), fz = 0;
      const fs = Math.min(1, (Math.min(D, W) - 4) / FRAME);
      for (let k = 0; k < floors; k++) put("cs.frame", fx, k * FRAME_H, fz, 0, c.secondary, fs, 1, fs, 0, 0);
      // (the crane's jib, 52 m of it, away from the road within 60 degrees: turned any way it hung over the road with its
      // mast behind a building, two thin lines in the air)
      const [jx, jz] = at(-D / 2 + 4, W / 2 - 4), out = (jx - f.x) * f.rx + (jz - f.z) * f.rz < 0 ? -1 : 1;
      put("cs.crane", -D / 2 + 4, 0, W / 2 - 4, Math.atan2(-out * f.rx, -out * f.rz) - turn + (rnd() - 0.5) * 2.1, c.accent);
      for (const [x, z] of [[-D / 2 + 1, -W / 2 + 1], [D / 2 - 1, W / 2 - 1]] as const) put("cs.flood", x, 0, z, face + (x < 0 ? 0 : Math.PI), "#fff2d8");
      if (W > 16) {
        put("sh.box", -D / 2 + 3, 0, -W / 2 + 1 + BOX_L / 2, 0, c.primary);
        if (rnd() < 0.5) put("sh.box", -D / 2 + 3, BOX_H, -W / 2 + 1 + BOX_L / 2, 0, c.secondary);
      }
    } else if (lot.kind === "park") {
      const n = Math.max(3, Math.round((W * D) / 90));
      for (let k = 0; k < n; k++) {
        const x = (rnd() - 0.5) * (D - 4), z = (rnd() - 0.5) * (W - 4);
        { const sc = 0.85 + rnd() * 0.35; put(`pk.palm${Math.floor(rnd() * PALMS)}`, x, 0.12, z, rnd() * Math.PI * 2, rnd() < 0.5 ? c.accent : c.secondary, sc, sc * (0.85 + rnd() * 0.3), sc); }
        stats.palms++;
      }
      for (let z = -W / 2 + 3; z < W / 2 - 2; z += 9) put("sh.lamp", -D / 2 + 1.5, 0.12, z, face, "#ffd9a8");
    } else if (lot.kind === "gas") {
      put("gs.canopy", -D / 2 + 9, 0.12, 0, 0, c.accent);
      for (const z of [-6, 0, 6]) for (const x of [-D / 2 + 6.5, -D / 2 + 11.5]) put("gs.pump", x, 0.12, z, 0, "#d8f4ff");
      put("gs.shop", D / 2 - 5, 0.12, 0, face, c.secondary, 1, 1, Math.min(1, W / 18), 80 + (lot.seed % 40), 0);
      put("gs.sign", -D / 2 + 1, 0, W / 2 - 2, face, c.primary);
      // a car or two at the pumps
      for (const z of [-6, 6]) {
        if (rnd() < 0.45) continue;
        const [wx, wz] = at(-D / 2 + 9, z);
        parked.push({ kind: -1, m: new Matrix4().compose(new Vector3(wx, 0.12 + y0, wz), q.setFromAxisAngle(Y, turn + (rnd() < 0.5 ? 0 : Math.PI)), one), seed: Math.floor(rnd() * 1e9) });
      }
    }
  }
  // the outskirts' palms by the road: a row each side every 13 m
  for (const row of palmRows) {
    let st = row.seed >>> 0;
    const rnd = () => ((st = (Math.imul(st ^ (st >>> 15), 0x2c1b3c6d) + 0x6d2b79f5) >>> 0) / 4294967296);
    for (let s = row.s0; s < row.s1; s += 13) {
      const f = frameAt(r, s), lat = row.side * (14.5 + rnd() * 2);
      if (!clear(f.x + f.rx * lat, f.z + f.rz * lat, f.heading)) continue;
      const sc = 0.9 + rnd() * 0.25;
      puts.push({ p: { piece: `pk.palm${Math.floor(rnd() * PALMS)}`, x: f.x + f.rx * lat, y: 0, z: f.z + f.rz * lat, rot: -f.heading + rnd() * Math.PI * 2, sx: sc, sy: sc * (0.85 + rnd() * 0.35), sz: sc, floor: 0, bay: 0 }, col: rnd() < 0.5 ? row.sec.colours.accent : row.sec.colours.secondary });
      stats.palms++;
    }
  }
  stats.parked = parked.length;
  return { puts, parked, stats };
}

/** How far from the camera parked cars are drawn (m), and the stretches of road they are kept in (by where they stand:
 *  a kind's cars a mesh a stretch). A parked car is the traffic's own model, several thousand triangles: the 200-odd of
 *  a song drawn everywhere at once cost more than the lots' every other piece. */
const PARKED_SEEN = 450, PARKED_CHUNK = 400;
/** The lots' pieces gathered in cells of the world this wide (m), a group a cell, each drawn while its middle is
 *  within LOTS_SEEN of the camera (and half a cell): the city grid's parks, plazas and yards hold thousands of palms
 *  and containers, which drawn everywhere at once (as the front row's few were) cost every frame. */
const LOT_CELL = 1200, LOTS_SEEN = 900;
/** The lots drawn: their pieces as the buildings are, one Sited a colour; their parked cars the traffic's own models,
 *  each its own mix (models.ts), its lamps left off, drawn only near the camera (`near`, each frame). */
export function* buildLots(plan: ReturnType<typeof planLots>, U: CityUniforms, kitU: KitUniforms, mats: { pieces: Material; caps: Material }, cars: CarModels["traffic"] | null, outlined: boolean): Generator<void, { group: Group; near: (cam: Vector3) => void }, void> {
  const group = new Group();
  group.name = "lots";
  // (by cell, then by colour: a colour's seed the same in every cell)
  const cols = new Map<string, number>();
  const byCell = new Map<string, Map<string, Placement[]>>();
  for (const { p, col } of plan.puts) {
    if (!cols.has(col)) cols.set(col, cols.size);
    const key = `${Math.floor(p.x / LOT_CELL)},${Math.floor(p.z / LOT_CELL)}`;
    let c = byCell.get(key);
    if (!c) byCell.set(key, (c = new Map()));
    let l = c.get(col);
    if (!l) c.set(col, (l = []));
    l.push(p);
  }
  const cells: { g: Group; x: number; z: number }[] = [];
  for (const [key, byCol] of byCell) {
    yield;
    const sited: Sited[] = [...byCol].map(([c, list]) => ({
      b: { seed: 9700 + cols.get(c)! * 41, style: "mega", shape: "rect", floors: 0, height: 0, segments: 0, top: "", pattern: "", placements: list, caps: [], extent: [0, 0], signature: "" } as unknown as Building,
      at: new Matrix4(), col: new Color(c), win: 0, lit: 2,
    }));
    const g = drawBuildings(sited, kitU, mats, false, CATALOGUE).group;
    g.name = `lots:${key}`;
    group.add(g);
    const [cx, cz] = key.split(",").map(Number);
    cells.push({ g, x: (cx + 0.5) * LOT_CELL, z: (cz + 0.5) * LOT_CELL });
  }
  const parkedMeshes: InstancedMesh[] = [];
  if (cars && plan.parked.length) {
    const mat = trafficMaterial(U, outlined);
    // (each kind's geometry made once: its options choose the mixes, and every stretch's mesh shares its vertices)
    const bases = TRAFFIC.map((k) => trafficGeometry(cars[k], 1));
    const options = bases.map((b) => b.options);
    // by kind and by stretch: the stretch a grid cell of PARKED_CHUNK metres the car stands in
    const byKind = new Map<string, { k: number; list: { m: Matrix4; paint: readonly number[]; mask: number }[] }>();
    const at = new Vector3();
    for (const pc of plan.parked) {
      let st = pc.seed >>> 0;
      const rnd = () => ((st = (Math.imul(st ^ (st >>> 15), 0x2c1b3c6d) + 0x6d2b79f5) >>> 0) / 4294967296);
      const v = chooseVariant(rnd, options, pc.kind);
      // (parked: no lamps lit, no taxi's sign, no marker lights)
      const off = new Set<number>([...Object.values(OPTION.head), ...Object.values(OPTION.tail), OPTION.roof.taxi, OPTION.extra.markers]);
      const mask = v.opts.filter((o) => !off.has(o)).reduce((m, o) => m + 2 ** o, 0);
      at.setFromMatrixPosition(pc.m);
      const key = `${v.kind}:${Math.floor(at.x / PARKED_CHUNK)}:${Math.floor(at.z / PARKED_CHUNK)}`;
      let e = byKind.get(key);
      if (!e) byKind.set(key, (e = { k: v.kind, list: [] }));
      e.list.push({ m: pc.m, paint: v.paint, mask });
    }
    for (const [key, { k: i, list }] of byKind) {
      yield;
      // (its own geometry for its instances' paint and options, the kind's vertices shared)
      const base = bases[i].g, g = new BufferGeometry();
      for (const [name, a] of Object.entries(base.attributes)) if (name !== "paint" && name !== "mask") g.setAttribute(name, a);
      g.setIndex(base.index);
      const paint = new InstancedBufferAttribute(new Float32Array(list.length * 3), 3), maskA = new InstancedBufferAttribute(new Float32Array(list.length), 1);
      g.setAttribute("paint", paint);
      g.setAttribute("mask", maskA);
      const mesh = new InstancedMesh(g, mat, list.length);
      list.forEach((c, j) => {
        mesh.setMatrixAt(j, c.m);
        paint.setXYZ(j, c.paint[0], c.paint[1], c.paint[2]);
        maskA.setX(j, c.mask);
      });
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
      mesh.name = `parked:${key}`;
      mesh.visible = false;
      parkedMeshes.push(mesh);
      group.add(mesh);
    }
  }
  const near = (cam: Vector3) => {
    for (const c of cells) c.g.visible = Math.hypot(cam.x - c.x, cam.z - c.z) < LOTS_SEEN + LOT_CELL / 2;
    for (const m of parkedMeshes) {
      const c = m.boundingSphere!.center;
      m.visible = Math.hypot(cam.x - c.x, cam.z - c.z) - m.boundingSphere!.radius < PARKED_SEEN;
    }
  };
  return { group, near };
}
