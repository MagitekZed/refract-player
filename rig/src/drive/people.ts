// The night drive's people (world phase 7's third step, docs/DRIVE-WORLD-PLAN.md section 13), drawn: people-plan.ts's
// walkers, standers and knots near the camera, each frame placed by the CPU (a few thousand at most, the nearest
// first), one instanced mesh of a plain figure whose stride the shader swings. Dark figures, their edges catching the
// city's second colour, a phone's screen lit here and there: the synth's people are shapes against the light.
import { BoxGeometry, CapsuleGeometry, SphereGeometry, BufferGeometry, Float32BufferAttribute, InstancedBufferAttribute, InstancedMesh, Group, type Camera } from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { MeshBasicNodeMaterial } from "three/webgpu";
import { Fn, attribute, vec3, float, step, abs, sin, cos, mix, normalize, positionGeometry, normalGeometry, positionWorld, cameraPosition } from "three/tsl";
import { frameAt, type Route } from "./route.ts";
import type { LaneNet } from "./life-plan.ts";
import { loopAt, walkedAt, acrossAt, goWindows, cellKey, CELL, type PeoplePlan } from "./people-plan.ts";
import type { CityUniforms } from "./city.ts";
import { leaveOutOfWater } from "./ground.ts";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

/** People are drawn within this of the camera (m), shrinking away over the last few metres of it. */
export const PEOPLE_R = 210;
const POOL = 3000;
const Y = 0.15;
/** The figure's stride: its legs' and arms' swing (rad) and its steps a metre. */
const SWING = 0.5, STEPS = 1.45;

/** The figure: about 1.78 m, facing -z (as the cars), rounded (capsules, a head), its parts by `part`: 0 the body and
 *  head, 1 and 2 the legs (from the hip), 3 and 4 the arms (from the shoulder), 5 a phone in its right hand. */
function figure(): BufferGeometry {
  const part = (g: BufferGeometry, k: number) => {
    g = g.index ? g.toNonIndexed() : g;
    g.deleteAttribute("uv");
    g.setAttribute("part", new Float32BufferAttribute(new Array(g.getAttribute("position").count).fill(k), 1));
    return g;
  };
  const capsule = (r: number, len: number, x: number, y: number, sx = 1, sz = 1) => { const g = new CapsuleGeometry(r, len, 2, 7); g.scale(sx, 1, sz); g.translate(x, y, 0); return g; };
  const head = new SphereGeometry(0.105, 8, 6); head.scale(0.9, 1.08, 1); head.translate(0, 1.67, 0);
  const phoneG = new BoxGeometry(0.065, 0.12, 0.012); phoneG.translate(0.16, 1.3, -0.24);
  const geos = [
    part(capsule(0.17, 0.36, 0, 1.24, 1.2, 0.68), 0), part(capsule(0.15, 0.1, 0, 0.96, 1.1, 0.72), 0), part(capsule(0.05, 0.08, 0, 1.53), 0), part(head, 0),
    part(capsule(0.075, 0.78, -0.09, 0.52), 1), part(capsule(0.075, 0.78, 0.09, 0.52), 2),
    part(capsule(0.052, 0.5, -0.255, 1.2), 3), part(capsule(0.052, 0.5, 0.255, 1.2), 4),
    part(phoneG, 5),
  ];
  return mergeGeometries(geos)!;
}

export class People {
  group = new Group();
  private mesh: InstancedMesh;
  private anim: InstancedBufferAttribute;
  private col: InstancedBufferAttribute;
  private place: InstancedBufferAttribute;
  private goes: [number, number][][];
  stats = { drawn: 0 };

  constructor(private r: Route, U: CityUniforms, look: string, private plan: PeoplePlan, private net: LaneNet | null) {
    const outlined = look === "synth" || look === "lines";
    const g = figure();
    this.anim = new InstancedBufferAttribute(new Float32Array(POOL * 4), 4);
    this.col = new InstancedBufferAttribute(new Float32Array(POOL * 3), 3);
    this.place = new InstancedBufferAttribute(new Float32Array(POOL * 4), 4);
    g.setAttribute("pAnim", this.anim);
    g.setAttribute("pCol", this.col);
    g.setAttribute("pPlace", this.place);
    const mat = new MeshBasicNodeMaterial();
    const part = attribute("part", "float") as N, anim = attribute("pAnim", "vec4") as N;
    const is = (k: number) => step(abs(part.sub(k)), 0.5);
    // (the stride: the legs swing from the hip one against the other, the arms against the legs; a little bob; the
    // phone only in some hands; and the whole figure its own height)
    const sw = sin(anim.x).mul(anim.y).mul(SWING);
    const ang = sw.mul(is(1).sub(is(2))).add(sw.mul(0.8).mul(is(4).sub(is(3))));
    const pivot = mix(float(0.95), float(1.46), is(3).add(is(4)));
    const p = positionGeometry as N;
    const dy = p.y.sub(pivot), ca = cos(ang), sa = sin(ang);
    const rotY = pivot.add(dy.mul(ca)).sub(p.z.mul(sa)), rotZ = dy.mul(sa).add(p.z.mul(ca));
    const bob = abs(cos(anim.x)).mul(anim.y).mul(0.035);
    const phone = float(1).sub(is(5).mul(step(anim.w, 0.5)));
    // (placed by `pPlace`, x, z and the turn about the up axis: a material's position replaces the instance's matrix,
    // so the figure is put in the world here, the instances' matrices left alone)
    const place = attribute("pPlace", "vec4") as N, c0 = cos(place.z), s0 = sin(place.z);
    const L = vec3(p.x, rotY.add(bob), rotZ).mul(anim.z).mul(phone);
    mat.positionNode = vec3(place.x.add(L.x.mul(c0)).add(L.z.mul(s0)), L.y.add(Y), place.y.sub(L.x.mul(s0)).add(L.z.mul(c0)));
    mat.colorNode = Fn(() => {
      const ng = normalGeometry as N;
      const n = vec3(ng.x.mul(c0).add(ng.z.mul(s0)), ng.y, ng.z.mul(c0).sub(ng.x.mul(s0)));
      const view = normalize((cameraPosition as N).sub(positionWorld));
      const rim = float(1).sub(abs(n.dot(view)));
      const cloth = attribute("pCol", "vec3") as N;
      const skin = is(0).mul(step(1.5, p.y));
      let c = cloth.mul(outlined ? 0.05 : 0.16).mul(float(1).sub(skin)).add(vec3(0.05, 0.035, 0.03).mul(skin).mul(outlined ? 0.6 : 1.5));
      c = c.add(mix(U.secondary as N, vec3(0.9, 0.85, 1), 0.3).mul(rim.pow(2.5)).mul(outlined ? 0.32 : 0.12));
      // (a phone's screen, lit)
      return mix(c, vec3(0.55, 0.75, 1.3).mul(1.6), is(5));
    })();
    this.mesh = new InstancedMesh(g, mat, POOL);
    this.mesh.frustumCulled = false; this.mesh.count = 0; this.mesh.name = "people";
    leaveOutOfWater(this.mesh);
    this.group.add(this.mesh);
    this.group.name = "people";
    // each knot's crossing's go windows (between its stops)
    this.goes = net ? net.crossings.map((c) => goWindows(c.stop, r.duration)) : [];
  }

  update(t: number, camera: Camera, on = true): void {
    this.group.visible = on;
    if (!on) return;
    const cam = camera.position, { plan } = this;
    const R = PEOPLE_R, R2 = R * R;
    let n = 0;
    const put = (x: number, z: number, dx: number, dz: number, walking: boolean, seed: number, d2: number) => {
      if (n >= POOL) return;
      const d = Math.sqrt(d2);
      const h = (k: number) => { const v = Math.sin(seed * 0.0137 + k * 12.9898) * 43758.5453; return v - Math.floor(v); };
      const height = (0.9 + h(1) * 0.2) * Math.min(1, (R - d) / 12);
      this.place.setXYZW(n, x, z, Math.atan2(-dx, -dz), 0);
      // (the stride's phase by the distance walked: its steps keep to its pace)
      this.anim.setXYZW(n, walking ? (t * STEPS * 1.35 + h(2) * 6.28) * Math.PI : h(3) * 0.3, walking ? 1 : 0, height, h(4) < 0.12 ? 1 : 0);
      const c = PALETTE[Math.floor(h(5) * PALETTE.length)];
      this.col.setXYZ(n, c[0], c[1], c[2]);
      n++;
    };
    const gx = Math.floor(cam.x / CELL), gz = Math.floor(cam.z / CELL), reach = Math.ceil(R / CELL) + 1;
    for (let a = gx - reach; a <= gx + reach; a++) for (let b = gz - reach; b <= gz + reach; b++) {
      const c = plan.cells.get(cellKey(a * CELL, b * CELL));
      if (!c) continue;
      for (const li of c.loops) {
        const l = plan.loops[li];
        const ld = Math.hypot(l.x - cam.x, l.z - cam.z);
        if (ld - l.r > R) continue;
        for (let k = l.w0; k < l.w0 + l.wn; k++) {
          const w = plan.walkers[k];
          const { u, moving } = walkedAt(w, t);
          const { p, d } = loopAt(l, u);
          // (keeping right of the loop's line, by its way round)
          const x = p[0] - d[1] * w.out, z = p[1] + d[0] * w.out;
          const d2 = (x - cam.x) ** 2 + (z - cam.z) ** 2;
          if (d2 > R2) continue;
          const sg = Math.sign(w.v);
          put(x, z, d[0] * sg, d[1] * sg, moving, w.seed, d2);
        }
      }
      for (const si of c.standers) {
        const s = plan.standers[si], d2 = (s.x - cam.x) ** 2 + (s.z - cam.z) ** 2;
        if (d2 < R2) put(s.x, s.z, -Math.sin(s.face), -Math.cos(s.face), false, s.seed, d2);
      }
      for (const ki of c.knots) {
        const kn = plan.knots[ki];
        const f = frameAt(this.r, kn.s);
        const goes = this.goes[kn.crossing] ?? [];
        for (const pp of kn.people) {
          const { f: across, walking } = acrossAt(goes, pp.pace, pp.seed, t);
          // (on a kerb, back from it and along it; walking, across the road on its crossing)
          const lat = -1 + 2 * across, sideOut = lat < 0 ? -1 : 1;
          const back = walking ? 0 : pp.back;
          const x = kn.a[0] + (kn.b[0] - kn.a[0]) * across + f.fx * pp.along + f.rx * sideOut * back;
          const z = kn.a[1] + (kn.b[1] - kn.a[1]) * across + f.fz * pp.along + f.rz * sideOut * back;
          const d2 = (x - cam.x) ** 2 + (z - cam.z) ** 2;
          if (d2 > R2) continue;
          // (walking toward the far kerb; waiting, facing the road: from kerb a it is to the road's right)
          const goingB = walking && acrossAt(goes, pp.pace, pp.seed, t + 0.1).f > across;
          const fx = walking ? (goingB ? f.rx : -f.rx) : -f.rx * sideOut, fz = walking ? (goingB ? f.rz : -f.rz) : -f.rz * sideOut;
          put(x, z, fx, fz, walking, pp.seed, d2);
        }
      }
    }
    if (n === 0) { this.anim.setXYZW(0, 0, 0, 0, 0); n = 1; }
    this.mesh.count = n;
    this.anim.needsUpdate = true; this.col.needsUpdate = true; this.place.needsUpdate = true;
    this.stats.drawn = n;
  }
}

/** Clothes: dark mostly, a few colours (linear). */
const PALETTE: [number, number, number][] = [
  [0.08, 0.08, 0.1], [0.05, 0.05, 0.06], [0.2, 0.2, 0.22], [0.5, 0.5, 0.55], [0.6, 0.12, 0.1], [0.1, 0.2, 0.5],
  [0.08, 0.3, 0.25], [0.55, 0.4, 0.15], [0.35, 0.1, 0.4], [0.9, 0.88, 0.8], [0.12, 0.1, 0.08], [0.3, 0.25, 0.2],
];
