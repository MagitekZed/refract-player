// The night drive's trains and boats (world phase 7's fourth and fifth steps, docs/DRIVE-WORLD-PLAN.md section 13):
// each on a path of its own, its place a function of the time (no simulation), the few in sight placed each frame.
//   - Trains on the city grid's rail seams: each line its rail street out from the road, and on across the road (under
//     its deck) to its twin on the other side; a train each way every minute or two, 4 to 6 cars, windows lit. A line
//     with no twin ends at the road: its trains come in, stand a while and go back out.
//   - A shunting engine in each rail yard, pushing two wagons up and down a track.
//   - Boats on the bays (round a long loop on the open water), a ferry now and then crossing to the far side; boats up
//     and down the river under the bridge; barges on the canals.
// All boxes, their detail drawn by the shader from each box's size: the cars' window bands and their ends' lamps, the
// boats' cabins' windows, the running lights; in the outlined looks their edges in the section's colours.
import { BoxGeometry, BufferGeometry, Float32BufferAttribute, InstancedBufferAttribute, InstancedMesh, Matrix4, Quaternion, Vector3, Group, DoubleSide, type Camera } from "three";
import { MeshBasicNodeMaterial } from "three/webgpu";
import { Fn, attribute, vec3, float, fract, step, abs, mix, positionGeometry, normalGeometry } from "three/tsl";
import { frameAt, sectionAt, type Route } from "./route.ts";
import { boxEdgeAt } from "./city.ts";
import type { StreetDraw } from "./streets-plan.ts";
import type { GridPlan, P } from "./grid-plan.ts";
import { sOf, type Water } from "./ground.ts";
import { riverXZ } from "./landmarks-plan.ts";
import { leaveOutOfWater } from "./ground.ts";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

/** A path in the world: its points (x, y, z) and the length along it to each. */
export interface Path { pts: [number, number, number][]; cum: number[]; len: number; loop: boolean }
function pathOf(pts: [number, number, number][], loop = false): Path {
  if (loop) pts = [...pts, pts[0]];
  const cum = [0];
  for (let k = 1; k < pts.length; k++) cum.push(cum[k - 1] + Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][2] - pts[k - 1][2]));
  return { pts, cum, len: cum[cum.length - 1], loop };
}
export function pathAt(p: Path, u: number): { x: number; y: number; z: number; dx: number; dz: number } {
  if (p.loop) u = ((u % p.len) + p.len) % p.len;
  const { pts, cum } = p;
  const n = pts.length;
  let lo = 0, hi = n - 1;
  if (u <= 0) { lo = 0; hi = 1; } else if (u >= p.len) { lo = n - 2; hi = n - 1; } else while (hi - lo > 1) { const m = (lo + hi) >> 1; if (cum[m] <= u) lo = m; else hi = m; }
  // (an open path's ends hold: never past them)
  const a = pts[lo], b = pts[lo + 1], seg = cum[lo + 1] - cum[lo], f = seg > 1e-9 ? Math.max(0, Math.min(1, (u - cum[lo]) / seg)) : 0;
  const dx = b[0] - a[0], dz = b[2] - a[2], l = Math.hypot(dx, dz) || 1;
  return { x: a[0] + dx * f, y: a[1] + (b[1] - a[1]) * f, z: a[2] + dz * f, dx: dx / l, dz: dz / l };
}

/** A box's kinds (the shader's detail): a train's car, its end car (a cab at the path's forward end), a shunting
 *  engine, a flat wagon, a boat's hull, its cabin, a barge, a lamp. */
const K = { car: 0, cab: 1, loco: 2, flat: 3, hull: 4, cabin: 5, barge: 6, lamp: 7 } as const;
const CAR_L = 20.5, CAR_W = 3.0, CAR_H = 3.7, RAIL_Y = 0.5, WATER_Y = -0.35;

interface Train { path: Path; cars: number; v: number; period: number; offset: number; terminus: boolean; colour: [number, number, number] }
interface Shunter { path: Path; amp: number; period: number; offset: number }
interface Boat { path: Path; v: number; offset: number; kind: "boat" | "barge" | "ferry"; len: number; wid: number }
/** An instanced pool: the boxes (the trains, the cabins, the barges, the lamps) or the boats' hulls. */
interface Pool { mesh: InstancedMesh; info: InstancedBufferAttribute; col: InstancedBufferAttribute; n: number; size: number }

export class Movers {
  group = new Group();
  private boxes: Pool;
  private hulls: Pool;
  private trains: Train[] = [];
  private shunters: Shunter[] = [];
  private boats: Boat[] = [];
  private m = new Matrix4(); private q = new Quaternion(); private at = new Vector3(); private sc = new Vector3();
  stats = { trains: 0, lines: 0, shunters: 0, boats: 0, drawn: 0 };
  static readonly POOL = 600;
  static readonly HULLS = 80;

  constructor(private r: Route, look: string, plan: GridPlan | null, draw: StreetDraw | null, water: Water | null, yards: { x: number; z: number; rot: number; len: number }[], parts: { trains: boolean; boats: boolean } = { trains: true, boats: true }) {
    const outlined = look === "synth" || look === "lines";
    const hash = (x: number) => { const v = Math.sin(x * 12.9898 + 78.233) * 43758.5453; return v - Math.floor(v); };
    const seed = r.seed % 7919;
    // ---- the trains: each rail street with its twin across the road, or alone to the road
    if (plan && draw && parts.trains) {
      const rails = draw.streets.map((d, i) => ({ d, i })).filter(({ d }) => d.kind === "rail" && d.id >= 0);
      const used = new Set<number>();
      for (const a of rails) {
        if (used.has(a.i)) continue;
        used.add(a.i);
        const sideOf = (d: typeof a.d) => Math.sign(plan.streets[d.id].sl[plan.streets[d.id].sl.length - 1][1]) || 1;
        const b = a.d.road ? rails.find((x) => !used.has(x.i) && x.d.road && Math.abs(x.d.s - a.d.s) < 3 && sideOf(x.d) !== sideOf(a.d)) : undefined;
        if (b) used.add(b.i);
        // (each track: the line's middle line from its far end in to the road and out to the other far end, kept
        // right of the way it runs by TRACK m)
        const line: P[] = b ? [...a.d.pts.slice().reverse(), ...b.d.pts] : a.d.pts.slice().reverse();
        if (line.length < 2) continue;
        const track = (pts: P[], off: number): [number, number, number][] => pts.map((p, k) => {
          const q0 = pts[Math.max(0, k - 1)], q1 = pts[Math.min(pts.length - 1, k + 1)];
          const dx = q1[0] - q0[0], dz = q1[1] - q0[1], l = Math.hypot(dx, dz) || 1;
          return [p[0] - (dz / l) * off, RAIL_Y, p[1] + (dx / l) * off];
        });
        const h = (j: number) => hash(a.i * 17.3 + j * 3.1 + seed * 0.71);
        const col = sectionAt(this.r, Math.max(0, Math.min(this.r.length, a.d.s))).colours.secondary;
        const rgb = hexRgb(col);
        const period = 80 + h(1) * 60, v = 19 + h(2) * 6;
        if (b) {
          // (through the road: a train each way, each on its right-hand track)
          for (const dir of [1, -1]) {
            const path = pathOf(track(dir > 0 ? line : line.slice().reverse(), 2.25));
            if (path.len >= 120) this.trains.push({ path, cars: 4 + Math.floor(h(3 + dir) * 3), v, period, offset: h(5 + dir) * period, terminus: false, colour: rgb });
          }
        } else {
          // (to the road alone: in, standing at its end, back out)
          // (its period long enough for the run in, 20 s at the end and the run out, and a while gone)
          const path = pathOf(track(line, 2.25));
          const run = (4 * path.len) / v + 20;
          if (path.len >= 120) this.trains.push({ path, cars: 4 + Math.floor(h(3) * 3), v, period: Math.max(period, run + 40), offset: h(5) * period, terminus: true, colour: rgb });
        }
        this.stats.lines++;
      }
    }
    // ---- the shunting engines: one in each rail yard, on its first track
    if (parts.trains) yards.forEach((y, i) => {
      const dx = -Math.sin(y.rot), dz = -Math.cos(y.rot), half = y.len / 2 - 4;
      if (half < 25) return;
      const pts: [number, number, number][] = [[y.x - dx * half, RAIL_Y - 0.2, y.z - dz * half], [y.x + dx * half, RAIL_Y - 0.2, y.z + dz * half]];
      const amp = half - 22;
      this.shunters.push({ path: pathOf(pts), amp, period: (4 * amp) / 2.4 + 16, offset: hash(i * 7.7 + seed) * 100 });
    });
    // ---- the boats: on each bay a loop or two round its open water, a ferry across a long one; the river's; the canals'
    if (water && parts.boats) {
      const n = water.n;
      for (const side of [0, 1] as const) {
        let k0 = -1;
        for (let k = 0; k <= n; k++) {
          const wide = k < n && water.bay.far[side][k] - water.bay.near[side][k] > 140 && Number.isFinite(water.bay.far[side][k]);
          if (wide && k0 < 0) k0 = k;
          if (!wide && k0 >= 0) { this.bayBoats(water, side, k0, k - 1, hash); k0 = -1; }
        }
      }
      const rv = water.river;
      if (rv) {
        const w = rv.t1 - rv.t0;
        if (w > 60) {
          // (within sight of the bridge: the boats far up the river were never seen)
          const u0 = -Math.min(rv.end[0], 900) + 60, u1 = Math.min(rv.end[1], 900) - 60;
          const t1 = rv.t0 + w * 0.32, t2 = rv.t0 + w * 0.68;
          const pts: [number, number, number][] = [];
          for (let u = u0; u <= u1; u += 40) { const [x, z] = riverXZ(rv, t1, u); pts.push([x, WATER_Y, z]); }
          for (let u = u1; u >= u0; u -= 40) { const [x, z] = riverXZ(rv, t2, u); pts.push([x, WATER_Y, z]); }
          if (pts.length > 4) this.spread(pathOf(pts, true), seed * 0.3 + 11, hash, true);
        }
      }
    }
    if (draw && parts.boats) {
      draw.streets.forEach((d, i) => {
        if (d.kind !== "canal" || d.pts.length < 2) return;
        const L = d.cum[d.cum.length - 1];
        if (L < 150) return;
        const off = (pts: P[], o: number) => pts.map((p, k) => {
          const q0 = pts[Math.max(0, k - 1)], q1 = pts[Math.min(pts.length - 1, k + 1)];
          const dx = q1[0] - q0[0], dz = q1[1] - q0[1], l = Math.hypot(dx, dz) || 1;
          return [p[0] - (dz / l) * o, WATER_Y - 0.1, p[1] + (dx / l) * o] as [number, number, number];
        });
        const pts = [...off(d.pts, 4), ...off(d.pts.slice().reverse(), 4)];
        this.boats.push({ path: pathOf(pts, true), v: 3.5, offset: hash(i * 5.1 + seed) * 2000, kind: "barge", len: 26, wid: 5.5 });
      });
    }
    this.stats.trains = this.trains.length; this.stats.shunters = this.shunters.length; this.stats.boats = this.boats.length;
    // ---- the drawing: one instanced box, its detail by kind; the boats' hulls, pointed at the bow
    const pool = (geo: BufferGeometry, size: number, name: string, colour: (g: N, info: N, col: N) => N): Pool => {
      const info = new InstancedBufferAttribute(new Float32Array(size * 4), 4), col = new InstancedBufferAttribute(new Float32Array(size * 3), 3);
      geo.setAttribute("mInfo", info); geo.setAttribute("mCol", col);
      const mat = new MeshBasicNodeMaterial();
      mat.colorNode = Fn(() => colour(positionGeometry as N, attribute("mInfo", "vec4") as N, attribute("mCol", "vec3") as N))();
      const mesh = new InstancedMesh(geo, mat, size);
      mesh.frustumCulled = false; mesh.count = 0; mesh.name = name;
      leaveOutOfWater(mesh);
      this.group.add(mesh);
      return { mesh, info, col, n: 0, size };
    };
    const warm = vec3(1.0, 0.82, 0.55).mul(1.25);
    this.boxes = pool(new BoxGeometry(1, 1, 1), Movers.POOL, "movers", (g, info, col) => {
      const kind = info.x, L = info.y, H = info.z, W = info.w;
      const is = (k: number) => step(abs(kind.sub(k)), 0.5);
      // (in metres on the box: along it (z, its front -z), up it, across it)
      const zm = g.z.mul(L), ym = g.y.add(0.5).mul(H), side = step(0.49, abs(g.x));
      const endF = step(g.z, -0.49), endB = step(0.49, g.z);
      // a car's window band: lit panes 1.4 m apart down each side, a door's dark gap every 6 m, the band 1.3 to 2.5 m up
      const pane = step(0.18, fract(zm.div(1.4))).mul(step(fract(zm.div(1.4)), 0.88));
      const door = step(0.12, abs(fract(zm.div(6.8)).sub(0.5)));
      const band = step(1.3, ym).mul(step(ym, 2.45)).mul(side);
      const cars = is(K.car).add(is(K.cab));
      let c: N = vec3(0.006, 0.006, 0.009).add(warm.mul(band.mul(pane).mul(door).mul(cars)));
      // its cab's end: a lit destination strip and two headlamps; the far end's red lamps
      const lampsY = step(0.55, ym).mul(step(ym, 0.95)).mul(step(0.18, abs(g.x)).mul(step(abs(g.x), 0.42)));
      c = c.add(vec3(2.2, 2.0, 1.7).mul(endF.mul(lampsY)).mul(is(K.cab).add(is(K.loco))));
      c = c.add(vec3(1.6, 0.06, 0.04).mul(endB.mul(lampsY)).mul(is(K.cab).add(is(K.loco))));
      c = c.add(col.mul(1.4).mul(endF.mul(step(2.65, ym)).mul(step(ym, 3.05)).mul(step(abs(g.x), 0.35))).mul(is(K.cab)));
      // a boat's cabin: its windows round it
      const cabinWin = step(0.45, fract(zm.div(1.1).add(g.x.mul(W).div(1.1)))).mul(step(0.35, ym.div(H))).mul(step(ym.div(H), 0.75));
      c = c.add(warm.mul(0.9).mul(cabinWin).mul(is(K.cabin)));
      // a barge's deck edge, lit
      c = c.add(col.mul(1.1).mul(step(H.sub(0.25), ym)).mul(side.add(step(0.49, abs(g.z))).min(1)).mul(is(K.barge)));
      // a lamp: its own colour, bright
      c = mix(c, col.mul(3), is(K.lamp));
      if (outlined) {
        const edge = boxEdgeAt(1.2, 0, 0, 0, 0.5, 0.5, 0.5);
        c = c.add(col.mul(edge).mul(float(0.55).mul(float(1).sub(is(K.lamp)))));
      }
      return c;
    });
    this.hulls = pool(hullGeometry(), Movers.HULLS, "hulls", (g, _info, col) => {
      // dark, its gunwale (the band under the deck's edge) lit all round, and the deck's edge on the deck
      const ng = normalGeometry as N, sideFace = step(abs(ng.y), 0.5);
      const rim = sideFace.mul(step(0.3, g.y)).mul(step(g.y, 0.45));
      return vec3(0.008, 0.008, 0.012).add(col.mul(1.3).mul(rim));
    });
    // (both faces: the hull's ring is wound by hand)
    (this.hulls.mesh.material as MeshBasicNodeMaterial).side = DoubleSide;
    this.group.name = "movers";
  }

  /** Boats spread round a loop: one each 900 m of it (one at least), boats of a few sizes; on the river a barge among
   *  them. */
  private spread(path: Path, seed: number, hash: (x: number) => number, river: boolean): void {
    const n = Math.max(1, Math.min(5, Math.round(path.len / 900)));
    for (let k = 0; k < n; k++) {
      const h = (j: number) => hash(seed + k * 3.7 + j * 1.3);
      const barge = river && k === 1, big = !barge && h(1) < 0.2 && path.len > 1500;
      const kind = barge ? "barge" : big ? "ferry" : "boat";
      const v = barge ? 4 : big ? 5 : 6 + h(2) * 4;
      // (each its share of the loop on, from the loop's own start: never two together)
      const at = ((k + h(3) * 0.4) / n) * path.len;
      this.boats.push({ path, v, offset: -at / v, kind, len: barge ? 34 : big ? 42 : 11 + h(4) * 10, wid: barge ? 7 : big ? 11 : 3.8 + h(5) * 1.8 });
    }
  }

  /** A bay's boats: loops round its open water from k0 to k1 on a side, out past the piers' ends (shore.ts: as long as
   *  42 % of the bay's width, at most 85 m) and short of the far bank's port; one loop each 900 m of the bay, its legs a
   *  quarter of its band apart. */
  private bayBoats(w: Water, side: 0 | 1, k0: number, k1: number, hash: (x: number) => number): void {
    const r = this.r, sd = side ? 1 : -1;
    const s0 = sOf(k0) + 80, s1 = sOf(k1) - 80;
    if (s1 - s0 < 300) return;
    const seed = (r.seed % 6007) + k0 * 0.37;
    const at = (s: number, f: number): [number, number, number] => {
      const k = Math.max(k0, Math.min(k1, Math.round((s - sOf(0)) / (sOf(1) - sOf(0)))));
      const near = w.bay.near[side][k], far = w.bay.far[side][k], wd = far - near;
      const lo = near + Math.min(85, wd * 0.42) + 18, hi = Math.max(lo, far - 30);
      const lat = lo + (hi - lo) * f;
      const fr = frameAt(r, s);
      return [fr.x + fr.rx * sd * lat, WATER_Y, fr.z + fr.rz * sd * lat];
    };
    const loops = Math.min(3, 1 + Math.floor((s1 - s0) / 900));
    for (let k = 0; k < loops; k++) {
      const a = k / loops, b = (k + 1) / loops;
      const pts: [number, number, number][] = [];
      for (let s = s0; s <= s1; s += 30) pts.push(at(s, a + (b - a) * 0.25));
      for (let s = s1; s >= s0; s -= 30) pts.push(at(s, a + (b - a) * 0.75));
      this.spread(pathOf(pts, true), seed + k * 5.9, hash, false);
    }
  }

  update(t: number, camera: Camera, on = true): void {
    this.group.visible = on;
    if (!on) return;
    const cam = camera.position, R = 1600;
    const { m, q, at, sc } = this;
    this.boxes.n = 0; this.hulls.n = 0;
    const put = (P: Pool, x: number, y: number, z: number, dx: number, dz: number, L: number, H: number, W: number, kind: number, col: [number, number, number]) => {
      if (P.n >= P.size) return;
      q.setFromAxisAngle(UP, Math.atan2(-dx, -dz));
      P.mesh.setMatrixAt(P.n, m.compose(at.set(x, y + H / 2, z), q, sc.set(W, H, L)));
      P.info.setXYZW(P.n, kind, L, H, W);
      P.col.setXYZ(P.n, col[0], col[1], col[2]);
      P.n++;
    };
    const box = (x: number, y: number, z: number, dx: number, dz: number, L: number, H: number, W: number, kind: number, col: [number, number, number]) => put(this.boxes, x, y, z, dx, dz, L, H, W, kind, col);
    const near = (x: number, z: number) => Math.abs(x - cam.x) < R && Math.abs(z - cam.z) < R;
    // the trains
    for (const tr of this.trains) {
      const train = tr.cars * CAR_L;
      let head: number;
      const tau = (((t - tr.offset) % tr.period) + tr.period) % tr.period;
      if (!tr.terminus) {
        head = tau * tr.v;
        if (head - train > tr.path.len) continue;
      } else {
        // (in to the road's end slowing, standing, and back out gathering speed)
        const L = tr.path.len, Tin = (2 * L) / tr.v, dwell = 20;
        if (tau < Tin) { const x = tau / Tin; head = L * (2 * x - x * x); }
        else if (tau < Tin + dwell) head = L;
        else if (tau < 2 * Tin + dwell) { const x = (tau - Tin - dwell) / Tin; head = L * (1 - x * x); }
        else continue;
      }
      for (let k = 0; k < tr.cars; k++) {
        const u = head - (k + 0.5) * CAR_L;
        if (u < -CAR_L || u > tr.path.len + CAR_L) continue;
        const p = pathAt(tr.path, Math.max(0, Math.min(tr.path.len, u)));
        if (!near(p.x, p.z)) continue;
        box(p.x, p.y, p.z, p.dx, p.dz, CAR_L - 0.8, CAR_H, CAR_W, k === 0 ? K.cab : K.car, tr.colour);
      }
    }
    // the shunters: an engine and two wagons, up and down
    for (const sh of this.shunters) {
      const mid = sh.path.len / 2;
      const u = mid + sh.amp * Math.sin(((t - sh.offset) / sh.period) * Math.PI * 2);
      const p0 = pathAt(sh.path, u);
      if (!near(p0.x, p0.z)) continue;
      box(p0.x, p0.y, p0.z, p0.dx, p0.dz, 12, 3.6, 2.9, K.loco, [1, 0.75, 0.2]);
      for (let k = 1; k <= 2; k++) { const p = pathAt(sh.path, u - k * 13.6); box(p.x, p.y, p.z, p.dx, p.dz, 13, 1.3, 2.8, K.flat, [0.5, 0.5, 0.6]); }
    }
    // the boats
    for (const b of this.boats) {
      const p = pathAt(b.path, (t - b.offset) * b.v);
      if (!near(p.x, p.z)) continue;
      const { dx, dz } = p;
      const hullH = b.kind === "barge" ? 1.6 : 1.8;
      if (b.kind === "barge") box(p.x, p.y - 0.6, p.z, dx, dz, b.len, hullH, b.wid, K.barge, [0.55, 0.6, 0.75]);
      else put(this.hulls, p.x, p.y - 0.6, p.z, dx, dz, b.len, hullH, b.wid, K.hull, [0.55, 0.6, 0.75]);
      // its cabin aft of the middle, the big boat's long and high; the lamps: a white one on top, red to port, green to
      // starboard
      const cl = b.kind === "ferry" ? b.len * 0.55 : b.kind === "barge" ? 5 : b.len * 0.42, ch = b.kind === "ferry" ? 5.2 : 2.4;
      const back = b.kind === "barge" ? b.len * 0.38 : b.len * 0.12;
      const cx = p.x - dx * back, cz = p.z - dz * back;
      box(cx, p.y - 0.6 + hullH, cz, dx, dz, cl, ch, b.wid * (b.kind === "ferry" ? 0.75 : 0.7), K.cabin, [0.6, 0.6, 0.7]);
      const rx = -dz, rz = dx, top = p.y - 0.6 + hullH + ch;
      box(cx, top, cz, dx, dz, 0.4, 0.4, 0.4, K.lamp, [1, 0.95, 0.85]);
      const fx = p.x + dx * b.len * 0.12, fz = p.z + dz * b.len * 0.12;
      box(fx - rx * b.wid * 0.45, p.y + hullH - 0.5, fz - rz * b.wid * 0.45, dx, dz, 0.35, 0.35, 0.35, K.lamp, [1, 0.05, 0.03]);
      box(fx + rx * b.wid * 0.45, p.y + hullH - 0.5, fz + rz * b.wid * 0.45, dx, dz, 0.35, 0.35, 0.35, K.lamp, [0.05, 1, 0.3]);
    }
    let drawn = 0;
    for (const P of [this.boxes, this.hulls]) {
      drawn += P.n;
      if (P.n === 0) { P.mesh.setMatrixAt(0, new Matrix4().makeScale(0, 0, 0)); P.n = 1; }
      P.mesh.count = P.n;
      P.mesh.instanceMatrix.needsUpdate = true; P.info.needsUpdate = true; P.col.needsUpdate = true;
    }
    this.stats.drawn = drawn;
  }
}

/** A boat's hull: a unit long along z, its bow a point at -z (its sides straight back from 30 % of its length), from
 *  -0.5 to 0.5 up; its sides and its deck, no bottom (in the water). */
function hullGeometry(): BufferGeometry {
  const ring: [number, number][] = [[-0.5, 0.5], [0.5, 0.5], [0.5, -0.2], [0, -0.5], [-0.5, -0.2]];
  const v: number[] = [];
  for (let k = 0; k < ring.length; k++) {
    const a = ring[k], b = ring[(k + 1) % ring.length];
    // (the outside on the right of a to b, seen from above: the ring runs clockwise from the stern's left)
    v.push(a[0], -0.5, a[1], b[0], -0.5, b[1], b[0], 0.5, b[1], a[0], -0.5, a[1], b[0], 0.5, b[1], a[0], 0.5, a[1]);
  }
  for (let k = 1; k < ring.length - 1; k++) v.push(ring[0][0], 0.5, ring[0][1], ring[k + 1][0], 0.5, ring[k + 1][1], ring[k][0], 0.5, ring[k][1]);
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(v, 3));
  g.computeVertexNormals();
  return g;
}

const UP = new Vector3(0, 1, 0);
const hexRgb = (hex: string): [number, number, number] => {
  const v = parseInt(hex.replace("#", ""), 16);
  const lin = (c: number) => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
  return [lin((v >> 16) & 255), lin((v >> 8) & 255), lin(v & 255)];
};
