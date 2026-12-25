// The night drive's outlined looks' scenery (synth, lines; the owner's second pass, 2026-12-17: "make it look more full
// and detailed, we need to have the music interact throughout the environment, and overall just kicking everything up a
// notch"): the mountains round the horizon and the streaks of speed past the camera.
//
// The mountains are a ring of ridges about the camera, kept with it each frame (always on the horizon, as the sky is),
// drawn as a wireframe in the section's colours: the low end swells them, a drop lights them. The streaks are dust in the
// air drawn long by the car's speed, thicker and brighter through a build and a drop.
import { BufferGeometry, Float32BufferAttribute, BoxGeometry, InstancedBufferAttribute, InstancedMesh, Mesh, DoubleSide, AdditiveBlending, Matrix4, Quaternion, Vector3 } from "three";
import { MeshBasicNodeMaterial } from "three/webgpu";
import { Fn, attribute, uniform, vec3, float, fract, abs, max, min, smoothstep, exp, fwidth, mix, step, hash, positionWorld, positionLocal, cameraPosition, length, normalize, vec2 } from "three/tsl";
import { frameAt, stream, type Route, type Frame } from "./route.ts";
import type { CityUniforms, Look } from "./city.ts";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

/** The mountains' ring: its radius at the foot and how far its slopes run back (m). */
const RING = 2600, SLOPE = 420;

/** The mountains: a ring of ridges `RING` metres about the point it is placed at (the page keeps it on the camera). */
export function mountains(U: CityUniforms, look: Look, seed: number): Mesh {
  const NA = 900, NR = 12;
  const rnd = stream(seed ^ 0x6d6f756e);
  // the ridge round the ring: ridged waves (1 - |sin|, squared: sharp peaks, round valleys), a few long and many short,
  // low (at most about 8 degrees over the horizon: the review of 2026-12-17 found them towering curtains up to 25)
  const waves = Array.from({ length: 7 }, (_, k) => ({ f: Math.round(3 + k * k * 2.2 + rnd() * 3), a: 1 / (1 + k * 0.9), p: rnd() * Math.PI * 2 }));
  const sum = waves.reduce((x, w) => x + w.a, 0);
  const ridge = (a: number) => {
    let h = 0;
    for (const w of waves) { const r = 1 - Math.abs(Math.sin(a * w.f * 0.5 + w.p)); h += w.a * r * r; }
    const u = Math.max(0, Math.min(1, (h / sum) * 1.6 - 0.15));
    return 30 + 330 * Math.pow(u, 1.6);
  };
  const pos: number[] = [], mt: number[] = [], idx: number[] = [];
  for (let i = 0; i <= NA; i++) {
    const a = (i / NA) * Math.PI * 2;
    const top = ridge(a);
    for (let j = 0; j <= NR; j++) {
      const f = j / NR;
      // the slope: up to the ridge and back from the foot, a little ragged
      const jag = j > 0 && j < NR ? (rnd() - 0.5) * 18 : 0;
      const rad = RING + SLOPE * Math.pow(f, 0.8) + jag;
      pos.push(Math.cos(a) * rad, top * (1 - Math.pow(1 - f, 1.6)) + jag * 0.5, Math.sin(a) * rad);
      mt.push(i, j, f, top);
      if (i && j) { const q = (i - 1) * (NR + 1) + j; idx.push(q - 1, q, q + NR, q, q + NR + 1, q + NR); }
    }
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(pos, 3));
  g.setAttribute("mt", new Float32BufferAttribute(mt, 4));
  g.setIndex(idx);
  const m = new MeshBasicNodeMaterial({ side: DoubleSide, fog: false });
  const a = attribute("mt", "vec4") as N;
  const synth = look === "synth";
  if (synth) {
    // a valley where the sun stands, so its bands clear the ridge; the low end sways the heights a little (it lit them
    // up before: a drop flooded the whole ring)
    m.positionNode = Fn(() => {
      const p = positionLocal as N;
      const cosA = normalize(p.xz).dot(normalize(vec2(U.sunDir.x, U.sunDir.z)));
      const valley = float(1).sub(exp(float(1).sub(cosA).div(-0.02)).mul(0.8));
      return vec3(p.x, p.y.mul(valley).mul(float(1).add(U.meters.x.mul(0.03))), p.z);
    })();
  }
  m.colorNode = Fn(() => {
    // the wireframe: a line every few columns round the ring, one on every row up the slope (and in the synth the
    // cells' diagonals: the classic triangulated grid)
    const gu = a.x.div(synth ? 4 : 6), gv = a.y;
    const du = abs(fract(gu).sub(0.5)), dv = abs(fract(gv).sub(0.5));
    const wu = fwidth(gu).mul(1.2).add(1e-4), wv = fwidth(gv).mul(1.2).add(1e-4);
    const lu = smoothstep(float(0.5).sub(wu), 0.5, du), lv = smoothstep(float(0.5).sub(wv), 0.5, dv);
    if (synth) {
      const g = gu.sub(gv);
      const dd = abs(fract(g).sub(0.5)), wd = fwidth(g).mul(1.2).add(1e-4);
      const ld = smoothstep(float(0.5).sub(wd), 0.5, dd);
      // the ridge's own line (the top row) bright, the slopes' faint; the colours part way to the horizon's, the foot
      // in its haze; a solid dark fill, so they cut a silhouette
      const rim = smoothstep(float(NR - 0.5), float(NR), a.y);
      const col = mix(mix(U.primary, U.secondary, smoothstep(0.1, 0.9, a.z)), U.horizon.mul(2.5), 0.4);
      const inner = max(max(lu, lv), ld).mul(0.18);
      const swell = float(0.85).add(U.drop.mul(0.3));
      const haze = U.horizon.mul(exp(a.z.mul(-4)).mul(0.6));
      return vec3(0.003, 0.0006, 0.009).add(col.mul(max(inner, rim.mul(0.8)).mul(swell))).add(haze);
    }
    const lines = max(lu, lv);
    const col = mix(U.primary, U.secondary, smoothstep(0.1, 0.9, a.z));
    const swell = float(0.55).add(U.meters.x.mul(0.4)).add(U.drop.mul(0.5));
    // the foot in the haze of the horizon, the lines brightest at the ridge
    const glow = U.primary.mul(exp(a.z.mul(-5)).mul(0.05));
    return vec3(0.002, 0.001, 0.005).add(col.mul(lines.mul(0.6).mul(swell).mul(float(0.35).add(a.z.mul(0.65))))).add(glow);
  })();
  const mesh = new Mesh(g, m);
  mesh.name = "mountains";
  mesh.frustumCulled = false;
  return mesh;
}

/** Dust in the air drawn long by the car's speed: a few hundred streaks kept in a stretch of road about the car, in a
 *  corridor beside it (4-16 m out, under 9 m: the review of 2026-12-17 found them crossing the lens as planks and, from
 *  above, as rain), faded near the camera and far off, none within a few metres of the lens; 120 of them as a rule, all
 *  of them through a build and a drop. */
export class Streaks {
  mesh: InstancedMesh;
  gain = uniform(0);
  private s0: Float32Array; private lat: Float32Array; private up: Float32Array;
  private m = new Matrix4(); private q = new Quaternion(); private p = new Vector3(); private sc = new Vector3(); private yAxis = new Vector3(0, 1, 0);
  private f: Frame = { x: 0, z: 0, heading: 0, fx: 0, fz: 0, rx: 0, rz: 0, y: 0 };
  constructor(U: CityUniforms, look: Look, private n = 360) {
    const rnd = stream(0x5f3759df);
    this.s0 = Float32Array.from({ length: n }, () => rnd() * 220);
    this.lat = Float32Array.from({ length: n }, () => (rnd() < 0.5 ? -1 : 1) * (4 + rnd() * 12));
    this.up = Float32Array.from({ length: n }, () => 0.5 + rnd() * rnd() * 8.5);
    const g = new BoxGeometry(1, 1, 1);
    g.setAttribute("stk", new InstancedBufferAttribute(Float32Array.from({ length: n }, (_, i) => (i * 0.6180339887) % 1), 1));
    const mat = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending, fog: false });
    const k = attribute("stk", "float") as N;
    const lines = look === "lines";
    mat.colorNode = Fn(() => {
      const col = lines ? mix(vec3(0.8, 0.9, 1), U.secondary, step(0.6, k)) : mix(mix(U.primary, U.secondary, step(0.45, k)), U.accent, step(0.85, k));
      // faded in past 5-14 m (no fat bars at the lens) and out by 120-200 m (sub-pixel there: a twinkle)
      const d = length((positionWorld as N).sub(cameraPosition));
      const fade = smoothstep(5, 14, d).mul(float(1).sub(smoothstep(120, 200, d)));
      return col.mul(this.gain).mul(fade).mul(hash(k.mul(1e4)).mul(0.7).add(0.3));
    })();
    this.mesh = new InstancedMesh(g, mat, n);
    this.mesh.frustumCulled = false;
    this.mesh.name = "streaks";
  }
  /** Placed about the car at s, going v (m/s), after the camera (`cam`, its place; `back`, looking back along the road):
   *  `energy` 0.. (the passage, a build, a drop) lengthens them, `more` 0..1 (a build, a drop) brings in the rest of them. */
  update(r: Route, s: number, v: number, energy: number, cam: Vector3, more: number, back = false): void {
    const len = Math.max(0.3, Math.min(14, v * 0.08 * (0.6 + energy)));
    const count = Math.round(120 + (this.n - 120) * Math.max(0, Math.min(1, more)));
    const f = this.f;
    // the stretch they are kept in: from 30 m behind the camera to 190 m before it, the way it looks (it was 40 m behind
    // the car to 180 m ahead: the shots looking back saw them end 40 m past the car, the owner on 2026-12-17: "same with
    // the road details ahead and behind")
    frameAt(r, s, f);
    const camS = s + (cam.x - f.x) * f.fx + (cam.z - f.z) * f.fz;
    const from = back ? camS - 190 : camS - 30;
    for (let i = 0; i < count; i++) {
      // the streak's place along the road (each where it stands, the stretch wrapping round it)
      const at = from + ((((this.s0[i] - from) % 220) + 220) % 220);
      frameAt(r, at, f);
      this.p.set(f.x + f.rx * this.lat[i], f.y + this.up[i], f.z + f.rz * this.lat[i]);
      // none within 6 m of the lens: the camera's distance to the streak's segment (along the road's heading)
      const ox = cam.x - this.p.x, oy = cam.y - this.p.y, oz = cam.z - this.p.z;
      const along = Math.max(-len / 2, Math.min(len / 2, ox * f.fx + oz * f.fz));
      const cx = ox - f.fx * along, cz = oz - f.fz * along;
      const near = cx * cx + oy * oy + cz * cz < 36;
      this.q.setFromAxisAngle(this.yAxis, -f.heading);
      this.sc.set(near ? 0 : 0.045, near ? 0 : 0.045, near ? 0 : len);
      this.mesh.setMatrixAt(i, this.m.compose(this.p, this.q, this.sc));
    }
    this.mesh.count = count;
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

