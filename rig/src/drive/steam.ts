// The night drive's steam (world phase 7's seventh step, docs/DRIVE-WORLD-PLAN.md section 13): plumes of soft puffs
// rising, each a function of the time.
//   - from manholes in the city grid's streets near the road, on the strip and downtown (where the city is old and
//     busy), now and then;
//   - from manholes in the road itself where it runs at street level on the strip: the car drives through them;
//   - from the tops of the refinery's columns, tall and slow.
// Each plume a few puffs, camera-facing, each rising from the vent and growing as it goes, thinning out; a pale steam
// faintly the colour of the section's light, its edge broken by noise. Only the plumes near the camera are drawn.
import { PlaneGeometry, InstancedBufferAttribute, InstancedMesh, Group, NormalBlending, type Camera } from "three";
import { MeshBasicNodeMaterial } from "three/webgpu";
import { Fn, attribute, vec3, float, exp, normalize, cross, positionGeometry, cameraPosition, length, uv, mx_noise_float, smoothstep, time } from "three/tsl";
import { frameAt, sectionAt, stream, type Route } from "./route.ts";
import type { StreetDraw } from "./streets-plan.ts";
import { hashKey } from "../../../planner/src/library/rng.ts";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;
type RGB = [number, number, number];

/** A plume: its vent, how high it rises (m), how fast (one puff's rise, s), how wide it gets, its tint. */
export interface Plume { x: number; y: number; z: number; h: number; rise: number; w: number; col: RGB; seed: number; drift: [number, number] }

const PUFFS = 7, POOL = 900, NEAR = 260, FAR_STACKS = 1500;
/** Of the grid's streets near the road (m out) on the strip and downtown, one vent each this far along, at this chance. */
const VENT_GAP = 85, VENT_CHANCE = 0.3, VENT_OUT = 170;

/** The song's plumes: the grid's manholes, the strip's road's, the refinery's columns (`stacks`: each top's place). */
export function planSteam(r: Route, draw: StreetDraw | null, stacks: { x: number; y: number; z: number }[]): Plume[] {
  const out: Plume[] = [];
  const rnd = stream(hashKey(r.seed, "drive:steam"));
  const hexRgb = (hex: string): RGB => {
    const v = parseInt(hex.replace("#", ""), 16);
    const lin = (c: number) => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
    return [lin((v >> 16) & 255), lin((v >> 8) & 255), lin(v & 255)];
  };
  // (pale, a little of the section's light in it)
  const tint = (s: number): RGB => {
    const c = hexRgb(sectionAt(r, Math.max(0, Math.min(r.length, s))).colours.secondary);
    return [0.5 + c[0] * 0.5, 0.5 + c[1] * 0.5, 0.55 + c[2] * 0.5];
  };
  const wind: [number, number] = [Math.cos(rnd() * 6.28) * 0.6, Math.sin(rnd() * 6.28) * 0.6];
  // the grid's manholes
  if (draw) {
    for (const d of draw.streets) {
      if (d.kind === "rail" || d.kind === "canal" || d.pts.length < 2) continue;
      const sec = sectionAt(r, Math.max(0, Math.min(r.length, d.s)));
      if (sec.district !== "strip" && sec.district !== "downtown") continue;
      const L = d.cum[d.cum.length - 1];
      for (let u = 20 + rnd() * VENT_GAP; u < L - 20; u += VENT_GAP) {
        if (rnd() > VENT_CHANCE) continue;
        // (its place along the street's middle line, a lane's width off it)
        let k = 1;
        while (k < d.cum.length - 1 && d.cum[k] < u) k++;
        const a = d.pts[k - 1], b = d.pts[k], f = (u - d.cum[k - 1]) / Math.max(1e-6, d.cum[k] - d.cum[k - 1]);
        const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1, off = (rnd() - 0.5) * 2 * Math.min(2.5, d.half * 0.5);
        const x = a[0] + dx * f - (dz / l) * off, z = a[1] + dz * f + (dx / l) * off;
        // (near the road only: out of sight past VENT_OUT)
        const fr = frameAt(r, Math.max(0, Math.min(r.length, d.s)));
        if (Math.hypot(x - fr.x, z - fr.z) > VENT_OUT + 60) continue;
        out.push({ x, y: 0.05, z, h: 7 + rnd() * 7, rise: 4 + rnd() * 3, w: 2.2 + rnd() * 1.5, col: tint(d.s), seed: rnd() * 100, drift: wind });
      }
    }
  }
  // the strip's road, at street level: a vent in a lane now and then
  for (const sec of r.sections) {
    if (sec.district !== "strip") continue;
    for (let s = sec.s0 + 30 + rnd() * 100; s < sec.s1 - 20; s += 120 + rnd() * 120) {
      if (rnd() < 0.25) continue;
      const f = frameAt(r, s), lat = (rnd() < 0.5 ? -1 : 1) * (1.5 + rnd() * 4.5);
      out.push({ x: f.x + f.rx * lat, y: f.y + 0.05, z: f.z + f.rz * lat, h: 9 + rnd() * 6, rise: 4.5 + rnd() * 2, w: 3.6 + rnd() * 1.8, col: tint(s), seed: rnd() * 100, drift: wind });
    }
  }
  // the refinery's columns: tall, slow, wide
  for (const st of stacks) out.push({ x: st.x, y: st.y, z: st.z, h: 45 + rnd() * 25, rise: 9 + rnd() * 4, w: 9 + rnd() * 5, col: [0.75, 0.62, 0.6], seed: rnd() * 100, drift: [wind[0] * 4, wind[1] * 4] });
  return out;
}

export class Steam {
  group = new Group();
  private mesh: InstancedMesh;
  private pos: InstancedBufferAttribute; private info: InstancedBufferAttribute; private col: InstancedBufferAttribute;
  stats = { plumes: 0, puffs: 0 };

  constructor(private plumes: Plume[]) {
    this.stats.plumes = plumes.length;
    const quad = new PlaneGeometry(1, 1);
    this.pos = new InstancedBufferAttribute(new Float32Array(POOL * 4), 4);
    this.info = new InstancedBufferAttribute(new Float32Array(POOL * 2), 2);
    this.col = new InstancedBufferAttribute(new Float32Array(POOL * 3), 3);
    quad.setAttribute("sPos", this.pos); quad.setAttribute("sInfo", this.info); quad.setAttribute("sCol", this.col);
    const mat = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: NormalBlending });
    const sp = attribute("sPos", "vec4") as N, g = positionGeometry as N;
    const toCam = normalize((cameraPosition as N).sub(sp.xyz));
    const right = normalize(cross(vec3(0, 1, 0), toCam)), up = cross(toCam, right);
    // (a material's position replaces the instance's matrix: each puff placed here, facing the camera)
    mat.positionNode = sp.xyz.add(right.mul(g.x.mul(sp.w))).add(up.mul(g.y.mul(sp.w)));
    mat.colorNode = attribute("sCol", "vec3") as N;
    mat.opacityNode = Fn(() => {
      const info = attribute("sInfo", "vec2") as N;
      const q = (uv() as N).sub(0.5).mul(2), d = length(q);
      // (a soft round puff, its edge broken by a slow noise of its own)
      const n = mx_noise_float(vec3(q.mul(1.6), info.y.add((time as N).mul(0.15)))) as N;
      const shape = smoothstep(float(1), float(0.1), d.add(n.mul(0.35)));
      return shape.mul(info.x).mul(exp(d.mul(d).mul(-0.8)));
    })();
    this.mesh = new InstancedMesh(quad, mat, POOL);
    this.mesh.frustumCulled = false; this.mesh.count = 0; this.mesh.name = "steam"; this.mesh.renderOrder = 4;
    this.group.add(this.mesh);
    this.group.name = "steam";
  }

  update(t: number, camera: Camera, on = true): void {
    this.group.visible = on;
    if (!on) return;
    const cam = camera.position;
    let n = 0;
    for (const p of this.plumes) {
      const d = Math.hypot(p.x - cam.x, p.z - cam.z);
      if (d > (p.h > 30 ? FAR_STACKS : NEAR)) continue;
      // (the near plumes fade in over their last 40 m of range)
      const k = p.h > 30 ? 1 : Math.min(1, (NEAR - d) / 40);
      for (let i = 0; i < PUFFS && n < POOL; i++) {
        const a = (((t / p.rise + i / PUFFS + p.seed) % 1) + 1) % 1;
        // (rising fast at first and slowing, growing as it goes, a thin start and a thinning end)
        const up = p.h * (1 - (1 - a) * (1 - a)), size = p.w * (0.5 + a * 1.6);
        const alpha = k * (p.h > 30 ? 0.3 : 0.5) * Math.min(1, a * 6) * (1 - a) * (1 - a);
        const sway = Math.sin(t * 0.7 + p.seed + i) * 0.4 * a;
        this.pos.setXYZW(n, p.x + p.drift[0] * up * 0.35 + sway, p.y + up + size * 0.3, p.z + p.drift[1] * up * 0.35, size);
        this.info.setXY(n, alpha, p.seed + i * 7.3);
        this.col.setXYZ(n, p.col[0], p.col[1], p.col[2]);
        n++;
      }
    }
    if (n === 0) { this.pos.setXYZW(0, 0, -1e5, 0, 0); this.info.setXY(0, 0, 0); n = 1; }
    this.mesh.count = n;
    this.pos.needsUpdate = true; this.info.needsUpdate = true; this.col.needsUpdate = true;
    this.stats.puffs = n;
  }
}
