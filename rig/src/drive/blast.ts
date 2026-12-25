// The kick's blast, in the outlined looks (the synth's and the lines'): the owner on 2026-12-17, "the bass drum blast
// coming from the car needs a lot of work. it needs to have particle effects, and more detail and work rather than just
// an expanding circle with a little bloom". Then, seeing it on every kick: "doing it on every kick for the whole song
// seems like a lot. most of the other elements that play along with the song are much more subtle", so it fires only
// at the song's moments (route.ts, blastMoments: a drop's first kick, a chorus's first). Each fires, from the car:
//   - sparks: a spray all round the car and a jet thrown back from under it, white-hot as they leave and cooling to the
//     section's colour, falling, bouncing once and skidding along the road, drawn as streaks of their own motion;
//   - embers: slower motes drifting up and back behind the car, lingering a second or so;
//   - a wall of light rising off the ground where the shock front runs (the front itself, its wake, a dashed echo and
//     the flash under the car are the road's: city.ts, blastGround);
// each as big as the moment's strength (a drop's the biggest, a chorus's by the song's class).
//
// The particles live on the GPU: a kick writes its sparks into a ring of slots (where it starts, when, how it was thrown)
// and the vertex shader works out where each is at the song's time, so a seek or a pause needs nothing but a respawn of
// the last second and a half of moments.

import { CylinderGeometry, PlaneGeometry, InstancedBufferAttribute, InstancedMesh, Mesh, Group, DoubleSide, AdditiveBlending, Vector3, Vector4, type PerspectiveCamera } from "three";
import { MeshBasicNodeMaterial } from "three/webgpu";
import { Fn, attribute, uniform, vec2, vec3, float, exp, step, sqrt, max, min, mix, clamp, length, normalize, cross, smoothstep, hash, floor, uv, abs, positionGeometry, positionWorld, positionView, normalView, cameraPosition, sin } from "three/tsl";
import { frameAt, sAt, vAt, stream, upper, blastMoments, type Route, type Frame } from "./route.ts";
import { ringRadius, type CityUniforms, type Look } from "./city.ts";

type N = any;

/** The slots: sparks and embers alive at once at the most. */
const SPARKS = 4096, EMBERS = 1024;
/** How far back a respawn reaches (s): longer than any spark or ember lives. */
const MEMORY = 1.7;
/** Gravity on the sparks (m/s², brisk, for short snappy arcs), the drag on their throw (1/s), the ember's. */
const G = 18, K_SPARK = 3.2, K_EMBER = 1.5;

/** A pool of particles: per slot (ox, ground y, oz, t0), (throw x, throw z, throw up, life), (car's vx, vz, share of
 *  its speed kept, height thrown from). */
class Pool {
  mesh: InstancedMesh;
  a = new Float32Array(0); b = new Float32Array(0); c = new Float32Array(0);
  attrs: InstancedBufferAttribute[];
  next = 0;
  constructor(public n: number, mat: MeshBasicNodeMaterial, name: string) {
    const g = new PlaneGeometry(1, 1);
    this.a = new Float32Array(n * 4).fill(0); this.b = new Float32Array(n * 4); this.c = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) this.a[i * 4 + 3] = -1e6;
    this.attrs = [new InstancedBufferAttribute(this.a, 4), new InstancedBufferAttribute(this.b, 4), new InstancedBufferAttribute(this.c, 4)];
    g.setAttribute("bA", this.attrs[0]); g.setAttribute("bB", this.attrs[1]); g.setAttribute("bC", this.attrs[2]);
    this.mesh = new InstancedMesh(g, mat, n);
    this.mesh.frustumCulled = false;
    this.mesh.name = name;
  }
  clear(): void { for (let i = 0; i < this.n; i++) this.a[i * 4 + 3] = -1e6; this.next = 0; this.dirty(); }
  put(o: [number, number, number, number], b: [number, number, number, number], c: [number, number, number, number]): void {
    const i = this.next * 4;
    this.a.set(o, i); this.b.set(b, i); this.c.set(c, i);
    this.next = (this.next + 1) % this.n;
  }
  dirty(): void { for (const x of this.attrs) x.needsUpdate = true; }
}

export class Blast {
  group = new Group();
  /** each moment's strength (the road's rings take it too) */
  strength: Float32Array;
  private sparks: Pool; private embers: Pool;
  private skirts: { mesh: Mesh; age: N; vel: N }[] = [];
  private pxAngle = uniform(0.001);
  private lastT = -1e9;
  private kickT: Float64Array;
  private f: Frame = { x: 0, z: 0, heading: 0, fx: 0, fz: 0, rx: 0, rz: 0, y: 0 };

  constructor(private r: Route, private U: CityUniforms, look: Look, dropStarts: number[]) {
    const moments = blastMoments(r, dropStarts);
    this.strength = Float32Array.from(moments, (m) => m.strength);
    this.kickT = Float64Array.from(moments, (m) => m.t);
    const lines = look === "lines";
    const A = attribute("bA", "vec4") as N, B = attribute("bB", "vec4") as N, C = attribute("bC", "vec4") as N;

    // ---- the sparks: streaks of their own motion against the camera's (the car's), over a 1/30 s shutter
    const sparkMat = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide, fog: false });
    const sparkAt = (a: N) => {
      const decay = exp(a.mul(-K_SPARK));
      const vc = vec2(C.x, C.y);
      const horiz = vc.mul(C.z).mul(a).add(vec2(B.x, B.y).mul(float(1).sub(decay).div(K_SPARK)));
      // the height: thrown up from C.w over the road, falling, one bounce at a third of the speed, then skidding
      const vy = B.z, h0 = C.w;
      const tHit = vy.add(sqrt(vy.mul(vy).add(h0.mul(2 * G)))).div(G);
      const before = step(a, tHit);
      const y1 = h0.add(vy.mul(a)).sub(a.mul(a).mul(G / 2));
      const vb = tHit.mul(G).sub(vy).mul(0.35);
      const bb = max(a.sub(tHit), 0);
      const y2 = max(vb.mul(bb).sub(bb.mul(bb).mul(G / 2)), 0);
      const y = mix(y2, y1, before);
      const vyNow = mix(vb.sub(bb.mul(G)).mul(step(0.002, y2)), vy.sub(a.mul(G)), before);
      const head = vec3(A.x.add(horiz.x), A.y.add(y).add(0.02), A.z.add(horiz.y));
      const wh = vc.mul(C.z.sub(1)).add(vec2(B.x, B.y).mul(decay));
      return { head, w: vec3(wh.x, vyNow, wh.y) };
    };
    sparkMat.positionNode = Fn(() => {
      const a = (U.time as N).sub(A.w);
      const alive = step(0, a).mul(step(a, B.w));
      const { head, w } = sparkAt(a);
      const speed = max(length(w), 0.01);
      const along = w.div(speed);
      const toCam = normalize((cameraPosition as N).sub(head));
      const across = normalize(cross(along, toCam).add(vec3(0, 1e-4, 0)));
      const dist = length((cameraPosition as N).sub(head));
      const width = max(0.03, dist.mul(this.pxAngle).mul(1.3)).mul(alive);
      const len = clamp(speed.div(30), 0.05, 2.5).mul(alive);
      const g = positionGeometry as N;
      return head.add(along.mul(g.y.sub(0.5).mul(len))).add(across.mul(g.x.mul(width)));
    })();
    sparkMat.colorNode = Fn(() => {
      const a = (U.time as N).sub(A.w), life = B.w;
      const seed = hash(A.w.mul(131.7).add(B.x.mul(17.3)).add(B.y.mul(7.1)));
      const heat = exp(a.div(life.mul(-0.38)));
      const fade = float(1).sub(smoothstep(life.mul(0.55), life, a));
      const flick = hash(seed.mul(997).add(floor((U.time as N).mul(40)))).mul(0.5).add(0.75);
      const hot = lines ? vec3(0.9, 0.95, 1) : vec3(1.0, 0.9, 0.72);
      const col = mix(U.accent.mul(1.1), hot, heat.mul(heat)).mul(heat.mul(2.4).add(0.5));
      const q = uv() as N;
      const across = q.x.sub(0.5).mul(2);
      const shape = q.y.mul(q.y).mul(float(1).sub(across.mul(across)));
      // the drawn width past the spark's own (far off): dimmed by as much, so no fat dots in the distance
      const dist = length((positionWorld as N).sub(cameraPosition));
      const energy = min(1, float(0.03).div(max(0.03, dist.mul(this.pxAngle).mul(1.3))));
      const lens = smoothstep(0.8, 3, dist);
      return col.mul(shape).mul(fade).mul(energy).mul(lens).mul(flick).mul(seed.mul(0.6).add(0.6)).mul(lines ? 0.8 : 1).mul(U.stay);
    })();
    this.sparks = new Pool(SPARKS, sparkMat, "blast sparks");

    // ---- the embers: soft motes facing the camera, rising a little, swaying, cooling slowly
    const emberMat = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide, fog: false });
    emberMat.positionNode = Fn(() => {
      const a = (U.time as N).sub(A.w);
      const alive = step(0, a).mul(step(a, B.w));
      const decay = exp(a.mul(-K_EMBER));
      const vc = vec2(C.x, C.y);
      const horiz = vc.mul(C.z).mul(a).add(vec2(B.x, B.y).mul(float(1).sub(decay).div(K_EMBER)));
      const seed = hash(A.w.mul(57.1).add(B.x.mul(31.3)));
      const sway = sin(a.mul(seed.mul(3).add(2)).add(seed.mul(40))).mul(0.25).mul(a);
      const centre = vec3(A.x.add(horiz.x).add(sway), A.y.add(C.w).add(B.z.mul(a)).add(a.mul(a).mul(0.3)), A.z.add(horiz.y).sub(sway));
      const toCam = normalize((cameraPosition as N).sub(centre));
      const right = normalize(cross(vec3(0, 1, 0), toCam).add(vec3(1e-4, 0, 0)));
      const up = cross(toCam, right);
      const dist = length((cameraPosition as N).sub(centre));
      const size = max(seed.mul(0.1).add(0.07), dist.mul(this.pxAngle).mul(2)).mul(alive);
      const g = positionGeometry as N;
      return centre.add(right.mul(g.x.mul(size))).add(up.mul(g.y.mul(size)));
    })();
    emberMat.colorNode = Fn(() => {
      const a = (U.time as N).sub(A.w), life = B.w;
      const seed = hash(A.w.mul(57.1).add(B.x.mul(31.3)));
      const q = (uv() as N).sub(0.5).mul(2);
      const d2 = q.dot(q);
      const glow = exp(d2.mul(-5)).mul(float(1).sub(smoothstep(0.7, 1, d2)));
      const fade = smoothstep(0, 0.08, a).mul(float(1).sub(smoothstep(life.mul(0.4), life, a)));
      const col = mix(U.primary, U.accent, step(0.5, seed)).mul(exp(a.div(-0.25)).mul(1.5).add(0.7));
      const dist = length((positionWorld as N).sub(cameraPosition));
      return col.mul(glow).mul(fade).mul(smoothstep(1, 3.5, dist)).mul(lines ? 0.5 : 0.75).mul(U.stay);
    })();
    this.embers = new Pool(EMBERS, emberMat, "blast embers");

    // ---- the wall of light at the shock front: a band rising off the ground, bright at its foot and where the eye
    // looks along it (its edges in the picture), the last two moments'
    for (let i = 0; i < 2; i++) {
      const g = new CylinderGeometry(1, 1, 1, 128, 1, true);
      g.translate(0, 0.5, 0);
      const age = uniform(99), vel = uniform(0);
      const m = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide, fog: false });
      m.colorNode = Fn(() => {
        const h = (uv() as N).y;
        const foot = float(1).sub(h).pow(2.5);
        const graze = float(1).sub(abs(normalize(positionView as N).dot(normalView as N))).pow(1.5).mul(0.8).add(0.2);
        const dist = length((positionWorld as N).sub(cameraPosition));
        const life = exp(age.div(-0.16)).mul(min(vel, 1.2));
        const hot = exp(age.div(-0.06));
        const col = mix(U.accent, lines ? vec3(0.9, 0.95, 1) : vec3(1, 0.85, 0.75), hot.mul(0.6));
        return col.mul(foot).mul(graze).mul(life).mul(smoothstep(1.5, 6, dist)).mul(lines ? 0.5 : 0.7);
      })();
      const mesh = new Mesh(g, m);
      mesh.frustumCulled = false;
      mesh.visible = false;
      mesh.name = "blast wall";
      this.skirts.push({ mesh, age, vel });
      this.group.add(mesh);
    }
    this.group.add(this.sparks.mesh, this.embers.mesh);
  }

  /** The sparks of a crash in the game: off the car's side that was hit (-1 left, 1 right) or its nose (0), up and back. */
  crash(t0: number, side: number): void {
    const f = frameAt(this.r, sAt(this.r, t0), this.f), v = vAt(this.r, t0), lane = this.U.carLat.value as number, rnd = stream((this.r.seed ^ Math.floor(t0 * 1000)) >>> 0);
    const vcx = f.fx * v, vcz = f.fz * v, gy = f.y + 0.1;
    for (let i = 0; i < 380; i++) {
      // (from a hand's breadth of the car's side, or across its nose)
      const lat = lane + (side ? side * 1.05 : (rnd() - 0.5) * 1.9), on = side ? (rnd() - 0.4) * 3 : 2.3;
      const across = side ? side * (0.2 + rnd()) : (rnd() - 0.5) * 2.2, along = side ? -0.3 - rnd() : -0.2 - rnd() * 0.8, l = Math.hypot(across, along), sp = 5 + rnd() * rnd() * 34;
      this.sparks.put([f.x + f.rx * lat + f.fx * on, gy, f.z + f.rz * lat + f.fz * on, t0],
        [((f.rx * across + f.fx * along) / l) * sp, ((f.rz * across + f.fz * along) / l) * sp, 1 + rnd() * 8.5, 0.45 + rnd() * 0.8], [vcx, vcz, 0.86 + rnd() * 0.1, 0.25 + rnd() * 0.7]);
      // (and a few glowing motes that hang behind)
      if (i < 40) this.embers.put([f.x + f.rx * lat + f.fx * on, gy, f.z + f.rz * lat + f.fz * on, t0],
        [((f.rx * across + f.fx * along) / l) * (1 + rnd() * 4), ((f.rz * across + f.fz * along) / l) * (1 + rnd() * 4), 0.5 + rnd() * 2.4, 0.8 + rnd() * 0.8], [vcx, vcz, 0.8 + rnd() * 0.12, 0.3 + rnd() * 0.6]);
    }
    this.sparks.dirty(); this.embers.dirty();
  }

  /** Throw moment k's sparks and embers. */
  private fire(k: number): void {
    const s = this.strength[k];
    if (s <= 0.02) return;
    const t0 = this.kickT[k];
    const f = frameAt(this.r, sAt(this.r, t0), this.f);
    const v = vAt(this.r, t0);
    // (where the car is: its lane, or in the game the one it is steered into)
    const lane = this.U.carLat.value as number;
    const ox = f.x + f.rx * lane, oz = f.z + f.rz * lane, gy = f.y + 0.1;
    const vcx = f.fx * v, vcz = f.fz * v;
    const rnd = stream((this.r.seed ^ Math.imul(k + 1, 0x9e3779b1)) >>> 0);
    const big = Math.min(1.4, s);
    // the sparks: a spray all round (from the car's sides and ends) and a jet back from under it
    const nSpark = Math.round(30 + 150 * big);
    for (let i = 0; i < nSpark; i++) {
      const jet = rnd() < 0.42;
      let px: number, pz: number, dx: number, dz: number, sp: number, up: number, keep: number, h0: number;
      if (jet) {
        const side = rnd() < 0.5 ? -1 : 1;
        const lat = side * (0.3 + rnd() * 0.6);
        px = ox - f.fx * 1.9 + f.rx * lat; pz = oz - f.fz * 1.9 + f.rz * lat;
        const spread = (rnd() - 0.5) * 1.1 + side * 0.25;
        dx = -f.fx + f.rx * spread; dz = -f.fz + f.rz * spread;
        sp = (12 + rnd() * 22) * (0.65 + 0.35 * big);
        up = 0.3 + rnd() * 2.2; keep = 0.86 + rnd() * 0.1; h0 = 0.08 + rnd() * 0.12;
      } else {
        const th = rnd() * Math.PI * 2, c = Math.cos(th), sn = Math.sin(th);
        px = ox + f.rx * c * 1.0 + f.fx * sn * 2.2; pz = oz + f.rz * c * 1.0 + f.fz * sn * 2.2;
        dx = f.rx * c + f.fx * sn; dz = f.rz * c + f.fz * sn;
        sp = (8 + rnd() * 18) * (0.6 + 0.4 * big);
        up = 0.6 + rnd() * 4 * (0.5 + 0.5 * big); keep = 0.97 + rnd() * 0.03; h0 = 0.15 + rnd() * 0.25;
      }
      const dl = Math.hypot(dx, dz) || 1;
      const life = 0.35 + rnd() * 0.55 * (0.6 + 0.4 * big);
      this.sparks.put([px, gy, pz, t0], [(dx / dl) * sp, (dz / dl) * sp, up, life], [vcx, vcz, keep, h0]);
    }
    // the embers: slow, up and back
    const nEmber = Math.round(6 + 20 * big);
    for (let i = 0; i < nEmber; i++) {
      const th = rnd() * Math.PI * 2, c = Math.cos(th), sn = Math.sin(th);
      const px = ox + f.rx * c * 1.3 + f.fx * sn * 2.4, pz = oz + f.rz * c * 1.3 + f.fz * sn * 2.4;
      const sp = 1 + rnd() * 3.5;
      const life = 0.8 + rnd() * 0.8;
      this.embers.put([px, gy, pz, t0], [(f.rx * c + f.fx * sn) * sp, (f.rz * c + f.fz * sn) * sp, 0.4 + rnd() * 1.8, life], [vcx, vcz, 0.8 + rnd() * 0.12, 0.2 + rnd() * 0.6]);
    }
  }

  /** At song time t: fire the moments since the last call (after a seek, the last MEMORY seconds' afresh), place the walls
   *  of light about the car, and set the road's rings (U.kickRing: the last two moments' age and strength). */
  update(t: number, carPos: Vector3, camera: PerspectiveCamera, heightPx: number): void {
    const kt = this.kickT;
    if (t < this.lastT - 1e-3 || t - this.lastT > 0.6) {
      this.sparks.clear(); this.embers.clear();
      for (let k = upper(kt, t - MEMORY); k < kt.length && kt[k] <= t; k++) this.fire(k);
      this.sparks.dirty(); this.embers.dirty();
    } else if (t > this.lastT) {
      let fired = false;
      for (let k = upper(kt, this.lastT); k < kt.length && kt[k] <= t; k++) { this.fire(k); fired = true; }
      if (fired) { this.sparks.dirty(); this.embers.dirty(); }
    }
    this.lastT = t;
    this.pxAngle.value = (2 * Math.tan((camera.fov * Math.PI) / 360)) / Math.max(1, heightPx);
    const kk = upper(kt, t) - 1;
    const age = (k: number) => (k >= 0 ? t - kt[k] : 99), str = (k: number) => (k >= 0 ? this.strength[k] : 0);
    (this.U.kickRing.value as Vector4).set(age(kk), str(kk), age(kk - 1), str(kk - 1));
    for (let i = 0; i < 2; i++) {
      const k = kk - i, a = age(k), s = str(k), sk = this.skirts[i];
      sk.mesh.visible = a < 0.7 && s > 0.02;
      if (!sk.mesh.visible) continue;
      sk.age.value = a; sk.vel.value = s;
      const rad = ringRadius(a, s), h = 0.35 + 1.3 * Math.min(1.2, s);
      sk.mesh.position.copy(carPos);
      sk.mesh.scale.set(Math.max(0.5, rad), h, Math.max(0.5, rad));
    }
  }
}
