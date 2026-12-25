// The light buffers every pass shares.
//   LightBuffer: one uniform array of vec4 triples per fog-visible head (spots and washes, the cones):
//     [pos.xyz, tan(halfAngle)] [dir.xyz, edge] [radiance.rgb, shadow slot]. The froxel compute, the cone fallback
//     and the floor material all read the same numbers, so the beams and their floor hits agree exactly. The last
//     number is the lamp's shadow map (src/shadows.ts: its slot and one, 0 for a lamp that casts none), written by
//     ShadowMaps.mark after the heads are.
//   LaserBuffer: one vec4 triple per active laser beam (the cylinders): [origin.xyz, radius] [dir.xyz, length]
//     [irradiance.rgb, 0], compacted every frame so the froxel passes only loop over lit beams. The emitter
//     quads (beams.ts) are written from the same per-beam values, so the sharp core and its glow in the haze
//     always sit on the same line.
import { Vector3, Vector4 } from "three";
import { uniformArray, uniform, dot, sqrt, max, min, smoothstep, float } from "three/tsl";
import { FOG_HEADS, LASER_HEADS, BEAM, LASER_MAX_BEAMS, STAGE, beamDir, emitterPos } from "./rig";

/** Slots the light buffer always carries beyond the rig, so the stress mode (`?stress=96`) can light the
 *  house-rig count (docs/RIG-DESIGN.md: ~96 heads) by duplicating heads; the shaders loop over the lit count,
 *  not the capacity, so the spare slots cost nothing. */
export const LIGHT_STRESS_CAPACITY = 128;

const hash01 = (i: number) => { const x = Math.sin(i * 12.9898 + 78.233) * 43758.5453; return x - Math.floor(x); };

/** The wall's light (docs/SHOW-LANGUAGE.md section 6, item 7): the LED wall's mean colour and brightness enter the
 *  froxel pass as this many wide cone lights spread across the wall plane just in front of it, facing the house,
 *  so a red wall reddens the haze and the deck. They take the slots right after the heads and are in the loop only
 *  while the wall's light is above zero (a sheet that never asks for it costs nothing and changes nothing). */
export const WALL_LIGHT_SLOTS = 3;
/** The cone's half-angle (deg), its soft edge, and the radiant power of the whole wall at light 1 and a white wall
 *  at intensity 1, in the spots' units (a 10 degree spot is 40): capped so the wall never dominates. */
export const WALL_LIGHT = { halfAngle: 55, edge: 0.15, power: 60 };

export class LightBuffer {
  /** the rig's cone lights (the heads `set` writes) */
  readonly count = FOG_HEADS.length;
  /** slots allocated: the rig, the wall's light, and room for the stress copies (sizes the froxel pass's per-tile cone lists) */
  readonly capacity: number;
  readonly data: Vector4[] = [];
  readonly node;
  /** the lights the shaders loop over: `count`, plus the wall's slots while its light is on, plus the stress copies */
  readonly countNode = uniform(FOG_HEADS.length, "int");
  /** Radiant power scale (the "spot power" slider). */
  power = 40;
  /** wall light slots in the loop this frame (0 or WALL_LIGHT_SLOTS) */
  wallLit = 0;
  /** false drops the wall's light whatever the sheet asks (the bench's "no-wall-light" row) */
  wallEnabled = true;
  private stressExtra = 0;
  private tmpDir = new Vector3();
  private tmpPos = new Vector3();
  private tmpU = new Vector3();
  private tmpV = new Vector3();

  constructor(capacity = Math.max(FOG_HEADS.length + WALL_LIGHT_SLOTS, LIGHT_STRESS_CAPACITY)) {
    this.capacity = Math.max(capacity, this.count + WALL_LIGHT_SLOTS);
    for (let i = 0; i < this.capacity * 3; i++) this.data.push(new Vector4());
    this.node = uniformArray(this.data, "vec4");
  }

  /** Stress mode: light `n` cones in total (the rig's, then copies of them with jittered aims) so the froxel
   *  pass and the floor see the house-rig light count before the house rig exists. `count` or less = off. */
  stress(n: number): void { this.stressExtra = Math.max(0, Math.min(this.capacity - this.count - WALL_LIGHT_SLOTS, Math.round(n) - this.count)); this.countNode.value = this.count + this.wallLit + this.stressExtra; }
  get lit(): number { return this.countNode.value as number; }

  /** The wall's light this frame: `colour` is the wall's mean colour times its intensity (0..1 each), `light` the
   *  sheet's wall light level (0 = off). `STAGE` gives the wall's rectangle; the cones sit a third of the way
   *  across it each, 0.3 m in front of the plane, facing +z. */
  setWall(colour: [number, number, number], light: number): void {
    const on = this.wallEnabled && light > 0 && STAGE.wallHalfW > 0 && (colour[0] + colour[1] + colour[2]) > 0;
    this.wallLit = on ? WALL_LIGHT_SLOTS : 0;
    if (on) {
      const half = (WALL_LIGHT.halfAngle * Math.PI) / 180;
      const solid = 2 * Math.PI * (1 - Math.cos(half));
      const k = (this.power * WALL_LIGHT.power * Math.min(1, light)) / solid / WALL_LIGHT_SLOTS;
      const y = (STAGE.wallBottom + STAGE.wallTop) / 2;
      for (let s = 0; s < WALL_LIGHT_SLOTS; s++) {
        const x = (-1 + (2 * (s + 0.5)) / WALL_LIGHT_SLOTS) * STAGE.wallHalfW * 0.75;
        const b = (this.count + s) * 3;
        this.data[b].set(x, y, STAGE.wallZ + 0.3, Math.tan(half));
        this.data[b + 1].set(0, 0, 1, WALL_LIGHT.edge);
        this.data[b + 2].set(colour[0] * k, colour[1] * k, colour[2] * k, 0);
      }
    }
    this.countNode.value = this.count + this.wallLit + this.stressExtra;
  }

  /** Call after the heads are written each frame: fills the stress slots, if any, by copying head (i mod count)
   *  with its aim tilted 3-9 degrees in a direction fixed per slot (deterministic, so captures repeat). */
  commit(): void {
    const n = this.lit;
    for (let i = this.count + this.wallLit; i < n; i++) {
      const src = (i % this.count) * 3, b = i * 3;
      const h1 = hash01(i * 2 + 1), h2 = hash01(i * 2 + 2);
      const delta = (3 + 6 * h1) * (Math.PI / 180), phi = h2 * Math.PI * 2;
      const d = this.tmpDir.set(this.data[src + 1].x, this.data[src + 1].y, this.data[src + 1].z);
      const u = this.tmpU.set(0, 1, 0);
      if (Math.abs(d.y) > 0.9) u.set(1, 0, 0);
      u.cross(d).normalize();
      const v = this.tmpV.crossVectors(d, u);
      u.multiplyScalar(Math.cos(phi) * Math.sin(delta)); v.multiplyScalar(Math.sin(phi) * Math.sin(delta));
      d.multiplyScalar(Math.cos(delta)).add(u).add(v).normalize();
      this.data[b].copy(this.data[src]);
      this.data[b + 1].set(d.x, d.y, d.z, this.data[src + 1].w);
      this.data[b + 2].copy(this.data[src + 2]).setW(0);   // (a copy casts no shadow: its aim is not its source's)
    }
  }

  /** Write head i's state. zoom = full beam angle in degrees; intensity 0..1; colour linear rgb. */
  set(i: number, pan: number, tilt: number, zoom: number, intensity: number, colour: [number, number, number]): void {
    const head = FOG_HEADS[i];
    const cls = BEAM[head.pair.cls];
    const half = (Math.max(cls.minAngle, Math.min(cls.maxAngle, zoom)) * 0.5 * Math.PI) / 180;
    const dir = beamDir(head.frame, pan, tilt, this.tmpDir);
    // Radiance per steradian: power spread over the cone's solid angle, so a wide wash is softer than a
    // narrow spot of the same power (physically honest, and what keeps washes from dominating).
    const solid = 2 * Math.PI * (1 - Math.cos(half));
    const k = (this.power * cls.power * intensity) / solid;
    const b = i * 3;
    const o = emitterPos(head, dir, this.tmpPos);   // the cone's apex at the lens
    this.data[b].set(o.x, o.y, o.z, Math.tan(half));
    this.data[b + 1].set(dir.x, dir.y, dir.z, cls.edge);
    this.data[b + 2].set(colour[0] * k, colour[1] * k, colour[2] * k, 0);
  }
}

/** The laser beams as the haze sees them: thin bright cylinders with no 1/d² (a collimated beam), only the
 *  haze's extinction along the beam. `power` is the radiant power per beam at intensity 1 in the same units
 *  as the spots' (the "laser power" slider): the scatter pass divides it by the beam's cross-section, so a
 *  thinner beam is brighter per metre and a wider one glows softer, at the same energy. */
export class LaserBuffer {
  readonly capacity = LASER_HEADS.length * LASER_MAX_BEAMS;
  readonly data: Vector4[] = [];
  readonly node;
  readonly countNode = uniform(0, "int");
  power = 20;
  /** false drops every beam from the froxel passes (the bench's "lasers in haze off"); the emitter still draws. */
  enabled = true;
  count = 0;

  constructor() {
    for (let i = 0; i < this.capacity * 3; i++) this.data.push(new Vector4());
    this.node = uniformArray(this.data, "vec4");
  }

  begin(): void { this.count = 0; }

  /** Append one lit beam (skipped when the buffer is full or the beam carries no light). */
  push(origin: Vector3, dir: Vector3, length: number, radius: number, colour: [number, number, number], intensity: number): void {
    if (this.count >= this.capacity || intensity <= 0) return;
    const k = this.power * intensity;
    const b = this.count * 3;
    this.data[b].set(origin.x, origin.y, origin.z, radius);
    this.data[b + 1].set(dir.x, dir.y, dir.z, length);
    this.data[b + 2].set(colour[0] * k, colour[1] * k, colour[2] * k, 0);
    this.count++;
  }

  end(): void { this.countNode.value = this.enabled ? this.count : 0; }
}

/** Where the laser beams land on the crowd (docs/SHOW-LANGUAGE.md decision 12: a beam ends on something visible).
 *  One vec4 triple per lit beam that ends on the crowd's drawn surface (rig.ts beamEnd): [point.xyz, normal.x]
 *  [dir.xyz, normal.y] [colour * intensity, normal.z]. The crowd's material lights its lumps around each landing
 *  (scene.ts: a pool, and the beam's own stripe over the heads it grazes on the way in) and the fx pass draws a dot
 *  at each (beams.ts CrowdHits). Compacted every frame like the LaserBuffer; a scene without a crowd never fills it. */
export const HIT_CAPACITY = 256;
export class HitBuffer {
  readonly capacity = HIT_CAPACITY;
  readonly data: Vector4[] = [];
  readonly node;
  readonly countNode = uniform(0, "int");
  /** false records no landings (the `hits` feature off: the beams still end on the heads, nothing marks it) */
  enabled = true;
  count = 0;
  /** Landings that take a dot and light nothing round them (the club's balcony and its stairs, venue life 2026-12-07):
   *  kept out of the crowd's loop, which every pixel of the crowd runs over every landing in `data` (Sandstorm at 70 s
   *  puts some fifty beams on the balcony: in the loop they cost a camera low in the crowd 6 ms of GPU). Laid out as
   *  `data`; the dots' pass (beams.ts CrowdHits) draws both. */
  readonly marks: Vector4[] = [];
  marked = 0;
  constructor() {
    for (let i = 0; i < this.capacity * 3; i++) { this.data.push(new Vector4()); this.marks.push(new Vector4()); }
    this.node = uniformArray(this.data, "vec4");
  }
  begin(): void { this.count = 0; this.marked = 0; }
  push(point: Vector3, dir: Vector3, normal: Vector3, colour: readonly number[], intensity: number): void {
    if (!this.enabled || this.count >= this.capacity || intensity <= 0) return;
    put(this.data, this.count++ * 3, point, dir, normal, colour, intensity);
  }
  /** A landing with a dot only (`marks`). */
  mark(point: Vector3, dir: Vector3, normal: Vector3, colour: readonly number[], intensity: number): void {
    if (!this.enabled || this.marked >= this.capacity || intensity <= 0) return;
    put(this.marks, this.marked++ * 3, point, dir, normal, colour, intensity);
  }
  end(): void { this.countNode.value = this.count; }
}
function put(into: Vector4[], b: number, point: Vector3, dir: Vector3, normal: Vector3, colour: readonly number[], intensity: number): void {
  into[b].set(point.x, point.y, point.z, normal.x);
  into[b + 1].set(dir.x, dir.y, dir.z, normal.y);
  into[b + 2].set(colour[0] * intensity, colour[1] * intensity, colour[2] * intensity, normal.z);
}

/** Cone terms for a point p against light (L0, L1), as inline TSL expressions. `filterRadius` is the
 *  size of the sampling cell (a froxel's width) at p: the beam is widened to at least that radius with its
 *  energy spread accordingly, so a beam thinner than a cell never falls between two sample points, and its
 *  soft edge is made at least two cells wide so the edge contour does not staircase across columns
 *  (band-limiting the light to the grid; 0 for exact surface shading). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function coneTerms(L0: any, L1: any, p: any, filterRadius: any) {
  const Lv = p.sub(L0.xyz);
  const d2 = dot(Lv, Lv);
  const d = sqrt(d2);
  const Ldir = Lv.div(d);
  const along = max(dot(Lv, L1.xyz), 1e-3);
  const perp = sqrt(max(d2.sub(along.mul(along)), 0.0));
  const R = along.mul(L0.w);                                    // beam radius at this distance along the axis
  const R2 = R.mul(R);
  const Reff2 = R2.add(filterRadius.mul(filterRadius));
  const Reff = sqrt(Reff2);
  const inner = max(min(Reff.mul(L1.w), Reff.sub(filterRadius.mul(2.0))), 0.0);   // where the soft edge starts
  const cone = smoothstep(inner, Reff, perp).oneMinus().mul(R2.div(Reff2));   // inside the widened cone, energy-conserving
  const front = smoothstep(float(0.0), float(0.3), along);      // nothing behind the lens
  return { Lv, d2, d, Ldir, cone: cone.mul(front) };
}
