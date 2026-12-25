// The night drive's sky (world phase 7's sixth step, docs/DRIVE-WORLD-PLAN.md section 13): what moves over the city,
// each a function of the time (no simulation), placed each frame.
//   - aircraft crossing high over the city, their wingtip lights, a white strobe's double flash and a red beacon; a
//     stream of airliners coming in to land far off, each a bright landing light sinking slowly toward the horizon;
//   - a helicopter circling over each stretch of downtown, its spotlight's beam sweeping the streets under it and a pool
//     of light where it lands;
//   - a hover of drones over each stretch of the strip, their lights a slow ripple in the section's colours;
//   - searchlights sweeping the sky: four from the stadium, two from the top of the tallest tower, pairs along the strip.
// Lights are camera-facing dots (never smaller than a few pixels), beams additive cones; past the haze the dots fade
// slowly (they are above it) and the beams as the city does, a little slower.
import { CylinderGeometry, PlaneGeometry, CircleGeometry, InstancedBufferAttribute, InstancedMesh, Matrix4, Quaternion, Vector3, Group, AdditiveBlending, DoubleSide, type Camera } from "three";
import { MeshBasicNodeMaterial } from "three/webgpu";
import { Fn, attribute, vec3, float, exp, abs, normalize, cross, positionGeometry, normalWorld, positionWorld, cameraPosition, pow, max, dot, length, uv } from "three/tsl";
import { frameAt, stream, type Route } from "./route.ts";
import type { Landmarks } from "./landmarks-plan.ts";
import type { RoofLight } from "./city.ts";
import { hashKey } from "../../../planner/src/library/rng.ts";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;
type RGB = [number, number, number];

interface Plane { ax: number; az: number; dx: number; dz: number; half: number; y: number; v: number; period: number; offset: number }
interface Lander { ax: number; az: number; dx: number; dz: number; len: number; y0: number; v: number; gap: number; offset: number }
interface Heli { cx: number; cz: number; rad: number; y: number; period: number; offset: number; col: RGB;
  /** the road under it: its height, its forward and right (the beam sweeps the road's deck ahead and behind) */
  gy: number; fx: number; fz: number; rx: number; rz: number }
interface Hover { cx: number; cz: number; y: number; ax: number; az: number; cols: RGB[]; seed: number }
interface Searchlight { x: number; y: number; z: number; az: number; swing: number; el: number; rate: number; phase: number; spin: number; col: RGB; len: number; width: number }

const DOTS = 700, BEAMS = 112, POOLS = 8;
/** The drops' rooftop searchlights: how far off one is drawn (m), how far over toward the road they lean at the middle of
 *  their swing and how far either way they go (rad), how long and how wide at the end (m). */
const ROOF_FAR = 1000, ROOF_LEAN = 0.12, ROOF_SWING = 0.5, ROOF_LEN = 420, ROOF_WIDE = 8;
/** How small a light may get: its quad never under this share of its distance (a few pixels at 1440p). */
const DOT_ANGLE = 0.0055;

export class SkyLife {
  group = new Group();
  private dots: InstancedMesh; private dPos: InstancedBufferAttribute; private dCol: InstancedBufferAttribute;
  private beams: InstancedMesh; private bCol: InstancedBufferAttribute;
  private pools: InstancedMesh; private pCol: InstancedBufferAttribute;
  private planes: Plane[] = []; private landers: Lander[] = []; private helis: Heli[] = []; private hovers: Hover[] = []; private lights: Searchlight[] = [];
  private m = new Matrix4(); private q = new Quaternion(); private v3 = new Vector3(); private sc = new Vector3();
  stats = { planes: 0, landers: 0, helis: 0, hovers: 0, searchlights: 0, dots: 0, beams: 0 };

  constructor(r: Route, lm: Landmarks | null, private roofs: RoofLight[] = []) {
    const rnd = stream(hashKey(r.seed, "drive:sky"));
    const hexRgb = (hex: string): RGB => {
      const v = parseInt(hex.replace("#", ""), 16);
      const lin = (c: number) => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
      return [lin((v >> 16) & 255), lin((v >> 8) & 255), lin(v & 255)];
    };
    // the route's box (m): where the aircraft cross
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (let s = 0; s <= r.length; s += 200) { const f = frameAt(r, s); x0 = Math.min(x0, f.x); x1 = Math.max(x1, f.x); z0 = Math.min(z0, f.z); z1 = Math.max(z1, f.z); }
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    // ---- aircraft: six, each on a line through the route's box, crossing it at 70-90 m/s, 450-900 m up, the next
    // along its line 3 to 5 minutes later
    for (let k = 0; k < 6; k++) {
      const a = rnd() * Math.PI * 2, v = 70 + rnd() * 20, half = 9000;
      this.planes.push({ ax: x0 + (x1 - x0) * rnd(), az: z0 + (z1 - z0) * rnd(), dx: Math.cos(a), dz: Math.sin(a), half, y: 450 + rnd() * 450, v, period: (2 * half) / v + 60 + rnd() * 120, offset: rnd() * 400 });
    }
    // ---- the landing stream: an airport 9 km out from the route's middle; airliners on its approach, 75 s apart, coming
    // down from 900 m over 14 km
    {
      const a = rnd() * Math.PI * 2, R = 9000 + Math.max(x1 - x0, z1 - z0) / 2;
      const px = cx + Math.cos(a) * R, pz = cz + Math.sin(a) * R;
      // (the approach from across the city's side of the airport, slanted)
      const b = a + Math.PI + (rnd() - 0.5) * 1.2, len = 14000;
      this.landers.push({ ax: px + Math.cos(b) * len, az: pz + Math.sin(b) * len, dx: -Math.cos(b), dz: -Math.sin(b), len, y0: 900, v: 75, gap: 75, offset: rnd() * 75 });
    }
    // ---- the stretches of downtown and the strip: a helicopter over each downtown one, a hover of drones over each strip
    const runs: { district: string; s0: number; s1: number; col: RGB; cols: RGB[] }[] = [];
    for (const sec of r.sections) {
      const last = runs[runs.length - 1];
      if (last && last.district === sec.district && sec.s0 - last.s1 < 1) last.s1 = sec.s1;
      else runs.push({ district: sec.district, s0: sec.s0, s1: sec.s1, col: hexRgb(sec.colours.accent), cols: [hexRgb(sec.colours.primary), hexRgb(sec.colours.secondary), hexRgb(sec.colours.accent)] });
    }
    for (const run of runs) {
      if (run.s1 - run.s0 < 250) continue;
      const s = Math.max(0, Math.min(r.length, (run.s0 + run.s1) / 2)), f = frameAt(r, s), side = rnd() < 0.5 ? -1 : 1;
      if (run.district === "downtown") {
        // (over the road, low enough to be seen down its canyon of towers, its beam on the road ahead)
        const lat = side * rnd() * 15;
        this.helis.push({ cx: f.x + f.rx * lat, cz: f.z + f.rz * lat, rad: 50 + rnd() * 25, y: f.y + 75 + rnd() * 20, period: 40 + rnd() * 20, offset: rnd() * 60, col: [1, 1, 1], gy: f.y + 0.4, fx: f.fx, fz: f.fz, rx: f.rx, rz: f.rz });
      } else if (run.district === "strip") {
        const lat = side * (55 + rnd() * 30);
        this.hovers.push({ cx: f.x + f.rx * lat, cz: f.z + f.rz * lat, y: 60 + rnd() * 25, ax: f.fx, az: f.fz, cols: run.cols, seed: rnd() * 100 });
        // a pair of searchlights at the strip's middle, the other side of the road
        for (const k of [-1, 1]) {
          const l2 = -side * 35, along = k * 6;
          this.lights.push({ x: f.x + f.rx * l2 + f.fx * along, y: 1, z: f.z + f.rz * l2 + f.fz * along, az: Math.atan2(f.fz, f.fx) + k * 0.4, swing: 0.7, el: 1.15, rate: 0.23, phase: k > 0 ? 0 : Math.PI, spin: 0, col: [0.9, 0.85, 1], len: 650, width: 9 });
        }
      }
    }
    // ---- the landmarks' searchlights: four from the stadium's corners, two turning from the tallest tower's top
    if (lm?.stadium) {
      // (on its roof's ring, a square inside the oval whichever way it lies)
      const st = lm.stadium, e = Math.min(st.long, st.wide) * 0.3, c = Math.cos(st.heading), sn = Math.sin(st.heading);
      for (let k = 0; k < 4; k++) {
        const ex = (k & 1 ? 1 : -1) * e, ez = (k & 2 ? 1 : -1) * e;
        const x = st.x + c * ex - sn * ez, z = st.z + sn * ex + c * ez;
        this.lights.push({ x, y: 33, z, az: Math.atan2(z - st.z, x - st.x), swing: 0.5, el: 1.1, rate: 0.17 + k * 0.02, phase: k * 1.7, spin: 0, col: hexRgb(st.sec.colours.white ?? "#ffffff"), len: 800, width: 12 });
      }
    }
    if (lm?.tower) {
      const tw = lm.tower;
      // (low, turning like a lighthouse's: out over the city, seen from far off)
      for (let k = 0; k < 2; k++) this.lights.push({ x: tw.x, y: tw.h + 2, z: tw.z, az: k * Math.PI, swing: 0, el: 0.32, rate: 0.4, phase: k * 2, spin: 0.35, col: hexRgb(tw.sec.colours.accent), len: 1500, width: 24 });
    }
    this.stats = { planes: this.planes.length, landers: this.landers.length, helis: this.helis.length, hovers: this.hovers.length, searchlights: this.lights.length, dots: 0, beams: 0 };

    // ---- the drawing
    // the dots: quads facing the camera, each at its own place and size (`dPos`), a soft round light (`dCol`)
    const quad = new PlaneGeometry(1, 1);
    this.dPos = new InstancedBufferAttribute(new Float32Array(DOTS * 4), 4);
    this.dCol = new InstancedBufferAttribute(new Float32Array(DOTS * 3), 3);
    quad.setAttribute("dPos", this.dPos); quad.setAttribute("dCol", this.dCol);
    const dm = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending });
    dm.fog = false;
    const dp = attribute("dPos", "vec4") as N, g = positionGeometry as N;
    const toCam = normalize((cameraPosition as N).sub(dp.xyz));
    const right = normalize(cross(vec3(0, 1, 0), toCam)), up = cross(toCam, right);
    // (a material's position replaces the instance's matrix: placed here, the matrices unused)
    dm.positionNode = dp.xyz.add(right.mul(g.x.mul(dp.w))).add(up.mul(g.y.mul(dp.w)));
    dm.colorNode = Fn(() => {
      const d = length((uv() as N).sub(0.5)).mul(2);
      const core = exp(d.mul(d).mul(-7)), halo = exp(d.mul(-4)).mul(0.3);
      return (attribute("dCol", "vec3") as N).mul(core.add(halo)).mul(float(1).sub(d).max(0));
    })();
    this.dots = new InstancedMesh(quad, dm, DOTS);
    // the beams: cones from their foot (y 0) to their end (y 1), wide at the end; brightest at the foot, soft at the edges
    const cone = new CylinderGeometry(1, 0.03, 1, 20, 1, true);
    cone.translate(0, 0.5, 0);
    this.bCol = new InstancedBufferAttribute(new Float32Array(BEAMS * 3), 3);
    cone.setAttribute("bCol", this.bCol);
    const bm = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide });
    bm.fog = false;
    bm.colorNode = Fn(() => {
      const v = (positionGeometry as N).y;
      const view = normalize((cameraPosition as N).sub(positionWorld));
      // (a wide soft core, bright at the foot and still there at the end: a beam in haze)
      const edge = pow(abs(dot(normalWorld as N, view)), 0.9);
      return (attribute("bCol", "vec3") as N).mul(float(0.2).add(pow(float(1).sub(v), 1.3).mul(0.8))).mul(edge).mul(0.55);
    })();
    this.beams = new InstancedMesh(cone, bm, BEAMS);
    // the pools of light a helicopter's beam lands in: discs flat on the ground, soft-edged
    const disc = new CircleGeometry(1, 24);
    disc.rotateX(-Math.PI / 2);
    this.pCol = new InstancedBufferAttribute(new Float32Array(POOLS * 3), 3);
    disc.setAttribute("pCol", this.pCol);
    const pm = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending });
    pm.colorNode = Fn(() => {
      const d = length((positionGeometry as N).xz);
      return (attribute("pCol", "vec3") as N).mul(exp(d.mul(d).mul(-3))).mul(max(float(0), float(1).sub(d)).mul(4));
    })();
    pm.polygonOffset = true; pm.polygonOffsetFactor = -2; pm.polygonOffsetUnits = -4;
    this.pools = new InstancedMesh(disc, pm, POOLS);
    for (const [mesh, name] of [[this.dots, "skydots"], [this.beams, "beams"], [this.pools, "pools"]] as const) {
      mesh.frustumCulled = false; mesh.count = 0; mesh.name = name; mesh.renderOrder = 5;
      this.group.add(mesh);
    }
    this.group.name = "skylife";
  }

  /** When the drop that is on at t landed (its roofs' own). */
  private dropAt(t: number): number { let a = -9; for (const s of this.roofs) if (t >= s.t0) a = Math.max(a, s.t0); return a; }

  /** Each frame: `mus` the music (music.ts): the red lights' blink, the beats' light, and the music's own clock, which the
   *  searchlights, the drones and the helicopters' beams move by (a beat's worth at each beat). */
  update(t: number, camera: Camera, fogDensity: number, mus: { beacon: number; tm: number; beat: number; power: number; thump: number; beats: number; beatS: number; t: number }, on = true): void {
    this.group.visible = on;
    if (!on) return;
    const cam = camera.position;
    let nd = 0, nb = 0, np = 0;
    const dot = (x: number, y: number, z: number, size: number, c: RGB, k = 1) => {
      if (nd >= DOTS || k <= 0.001) return;
      const d = Math.hypot(x - cam.x, y - cam.y, z - cam.z);
      // (far lights dim slowly: they are over the haze)
      const fade = Math.exp(-d * 0.00016) * k;
      this.dPos.setXYZW(nd, x, y, z, Math.max(size, d * DOT_ANGLE));
      this.dCol.setXYZ(nd, c[0] * fade, c[1] * fade, c[2] * fade);
      nd++;
    };
    const { m, q, v3, sc } = this;
    const beam = (x: number, y: number, z: number, ux: number, uy: number, uz: number, len: number, width: number, c: RGB) => {
      if (nb >= BEAMS) return;
      const d = Math.hypot(x - cam.x, z - cam.z);
      // (the haze takes a beam as it takes the city, a little slower: it rises out of it)
      const k = Math.exp(-((d * fogDensity * 0.5) ** 2));
      if (k < 0.01) return;
      q.setFromUnitVectors(UP, v3.set(ux, uy, uz).normalize());
      this.beams.setMatrixAt(nb, m.compose(v3.set(x, y, z), q, sc.set(width, len, width)));
      this.bCol.setXYZ(nb, c[0] * k, c[1] * k, c[2] * k);
      nb++;
    };
    const RED: RGB = [3, 0.12, 0.08], GREEN: RGB = [0.1, 3, 0.5], WHITE: RGB = [4, 4, 4.4];
    // the aircraft
    for (const p of this.planes) {
      const tau = (((t - p.offset) % p.period) + p.period) % p.period, u = tau * p.v - p.half;
      if (u > p.half) continue;
      const x = p.ax + p.dx * u, z = p.az + p.dz * u;
      if (Math.hypot(x - cam.x, z - cam.z) > 7000) continue;
      const rx = -p.dz, rz = p.dx;
      dot(x - rx * 16, p.y, z - rz * 16, 1.2, RED);
      dot(x + rx * 16, p.y, z + rz * 16, 1.2, GREEN);
      const st = (t + p.offset) % 1.3;
      dot(x - p.dx * 14, p.y + 1, z - p.dz * 14, 1.4, WHITE, st < 0.05 || (st > 0.17 && st < 0.22) ? 1.4 : 0);
      dot(x, p.y - 2, z, 1.2, RED, 0.08 + 0.92 * mus.beacon);
    }
    // the landing stream: each airliner's landing light bright, sinking along the approach
    for (const l of this.landers) {
      for (let k = 0; k < 6; k++) {
        const u = (((t - l.offset) % l.gap) + l.gap) % l.gap * l.v + k * l.gap * l.v;
        if (u > l.len) continue;
        const x = l.ax + l.dx * u, z = l.az + l.dz * u, y = l.y0 * (1 - u / l.len) + 30;
        if (Math.hypot(x - cam.x, z - cam.z) > 6500) continue;
        dot(x, y, z, 6, [5, 4.8, 4.2], 1.6);
        dot(x - l.dx * 20, y + 2, z - l.dz * 20, 1.2, RED, (t + k) % 1.6 < 0.2 ? 1 : 0.1);
      }
    }
    // the helicopters: round their circle, the beam sweeping the streets under it, a pool where it lands
    for (const h of this.helis) {
      const a = ((t - h.offset) / h.period) * Math.PI * 2;
      const x = h.cx + Math.cos(a) * h.rad, z = h.cz + Math.sin(a) * h.rad, y = h.y + Math.sin(t * 0.7) * 2;
      if (Math.hypot(x - cam.x, z - cam.z) > 3000) continue;
      dot(x, y, z, 1.5, RED, (t + h.offset) % 1.1 < 0.15 ? 1.2 : 0.1);
      dot(x, y - 1.2, z, 1.2, WHITE, (t + h.offset) % 1.7 < 0.05 ? 1 : 0);
      dot(x + Math.cos(a + 1.57) * 4, y, z + Math.sin(a + 1.57) * 4, 0.8, GREEN);
      dot(x - Math.cos(a + 1.57) * 4, y, z - Math.sin(a + 1.57) * 4, 0.8, RED);
      // (the beam's spot: up and down the road's deck under it, across it a little, never still)
      const along = Math.sin(mus.tm * 0.29 + h.offset) * 70 + Math.sin(mus.tm * 0.71) * 12, across = Math.sin(mus.tm * 0.47 + h.offset * 1.3) * 7;
      const tx = h.cx + h.fx * along + h.rx * across, tz = h.cz + h.fz * along + h.rz * across;
      const ux = tx - x, uy = h.gy - y, uz = tz - z, L = Math.hypot(ux, uy, uz);
      // (thin and dim: a wide bright cone over the deck read as a white ghost, 2026-12-18)
      beam(x, y - 1.5, z, ux, uy, uz, L, 3.2, [0.9, 0.9, 1.0]);
      dot(x, y - 1.6, z, 1.6, WHITE, 0.9);
      if (np < POOLS) {
        this.pools.setMatrixAt(np, m.compose(v3.set(tx, h.gy, tz), q.identity(), sc.set(6, 1, 6)));
        this.pCol.setXYZ(np, 0.45, 0.45, 0.5);
        np++;
      }
    }
    // the drones: a grid of lights over the strip, bobbing, a ripple of colour across it
    for (const h of this.hovers) {
      if (Math.hypot(h.cx - cam.x, h.cz - cam.z) > 2500) continue;
      const rx = -h.az, rz = h.ax;
      for (let i = 0; i < 6; i++) for (let j = 0; j < 4; j++) {
        const u = (i - 2.5) * 6, w = (j - 1.5) * 6, ph = t * 0.9 + i * 0.6 + j * 0.9 + h.seed;
        const c = h.cols[(i + j + Math.floor(mus.tm * 0.25 + h.seed)) % 3];
        const x = h.cx + h.ax * u + rx * w, z = h.cz + h.az * u + rz * w, y = h.y + Math.sin(ph) * 1.5 + j * 0.5;
        dot(x, y, z, 0.9, [c[0] * 3, c[1] * 3, c[2] * 3], 0.35 + 0.75 * mus.beat);
      }
    }
    // the searchlights: each swinging (or turning) about its own bearing, its foot a light
    for (const s of this.lights) {
      if (Math.hypot(s.x - cam.x, s.z - cam.z) > 3200) continue;
      const az = s.az + s.swing * Math.sin(mus.tm * s.rate * 1.6 + s.phase) + s.spin * mus.tm, el = s.el + 0.12 * Math.sin(mus.tm * s.rate * 0.7 + s.phase * 1.3);
      const ce = Math.cos(el);
      beam(s.x, s.y, s.z, Math.cos(az) * ce, Math.sin(el), Math.sin(az) * ce, s.len, s.width, [s.col[0] * 1.6, s.col[1] * 1.6, s.col[2] * 1.6]);
      dot(s.x, s.y + 0.8, s.z, 1.6, [s.col[0] * 3, s.col[1] * 3, s.col[2] * 3], 0.8);
    }
    // a drop's searchlights on the roofs either side of the road, all swinging together: in over it on one beat, out and
    // apart on the next (two beats a swing where the beats are quick), brighter on the kick; up with the drop, down with it
    if (mus.power > 0.01) {
      const swing = Math.cos(Math.PI * (mus.beatS < 0.42 ? mus.beats / 2 : mus.beats));
      const tilt = ROOF_LEAN + ROOF_SWING * swing, up = Math.cos(tilt), over = Math.sin(tilt), k = mus.power * (0.75 + 0.6 * mus.thump) * Math.min(1, 0.2 + (mus.t - this.dropAt(mus.t)) * 2.5);
      for (const s of this.roofs) {
        if (mus.t < s.t0 || mus.t > s.t1 + 2 || Math.hypot(s.x - cam.x, s.z - cam.z) > ROOF_FAR) continue;
        const c: RGB = [(s.col[0] * 0.75 + 0.25) * k, (s.col[1] * 0.75 + 0.25) * k, (s.col[2] * 0.75 + 0.25) * k];
        beam(s.x, s.y, s.z, s.rx * over, up, s.rz * over, ROOF_LEN, ROOF_WIDE, [c[0] * 1.5, c[1] * 1.5, c[2] * 1.5]);
        dot(s.x, s.y + 0.6, s.z, 2, [c[0] * 3, c[1] * 3, c[2] * 3], 0.8);
      }
    }
    const close = (mesh: InstancedMesh, n: number) => {
      mesh.count = Math.max(1, n);
      if (n === 0) mesh.setMatrixAt(0, new Matrix4().makeScale(0, 0, 0));
      mesh.instanceMatrix.needsUpdate = true;
    };
    if (nd === 0) { this.dPos.setXYZW(0, 0, -1e5, 0, 0); this.dCol.setXYZ(0, 0, 0, 0); }
    this.dots.count = Math.max(1, nd);
    this.dPos.needsUpdate = true; this.dCol.needsUpdate = true;
    close(this.beams, nb); this.bCol.needsUpdate = true;
    close(this.pools, np); this.pCol.needsUpdate = true;
    this.stats.dots = nd; this.stats.beams = nb;
  }
}

const UP = new Vector3(0, 1, 0);
