// The room's own light: what the show's light does to the room it is in (the owner, 2026-11-20, of the rebuilt
// trusses: "the lighter gray trusses now look like they are kind of floating in some shots because they're so much
// more visible. i suppose we should add like... arena work to the list? perhaps we could add like ambient light
// metering and such?"). A truss mirrored the room's glow and took a beam's light while the floor it stands on, and
// everything round it, was lit only where a beam's own pool fell: bright steel in a black void.
//
// Each frame the lamps are metered: where each cone's light lands in the hall (its axis and a ring of rays round it,
// against the hall's box: the floor, the crowd on it, the walls, the roof) and how much of it the haze scatters on the
// way; the lasers' beams too, each to where it ends. What lands is given back by the surface it lands on, what is scattered glows from the middle of the beam; both
// are gathered by the plan's cells (ROOM_LIGHT.cells) into one soft light a cell, at the light's own middle and in
// its colour. Every surface of the room that takes it (the floor, the trusses and fixtures, the hall: src/hall.ts)
// is lit by those few lights, falling off with distance: the floor glows round a bright stage, a wall beside it
// shows, the back of the hall stays dark until light goes there, and a strobe's flash lights the whole room.
//
// The same pass lists, for the roof and each of the three walls the house sees (ZONES), the cones that reach it at
// all: a surface of the hall takes those lamps' own pools (a beam aimed at the roof lands on it) and loops over no
// lamp that cannot reach it.
import { Vector3, Vector4 } from "three";
import { Fn, Loop, If, int, float, vec3, dot, max, min, pow, normalize, inverseSqrt, positionWorld, normalWorld, cameraPosition, uniformArray } from "three/tsl";
import { coneTerms, type LightBuffer } from "./lights";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyNode = any;

/** A light that shines into the room itself: its place, its strength in each colour toward any one direction. */
export interface Glow { at: readonly [number, number, number]; rgb: readonly [number, number, number] }

/** The hall as the light meets it: a box, and the crowd's patch of its floor. */
export interface HallBox { halfW: number; zFrom: number; zTo: number; floorY: number; roofY: number; crowd?: { halfW: number; zFrom: number; zTo: number } | null }
export type Face = "floor" | "crowd" | "wall" | "roof";
/** The hall's surfaces that take a lamp's own pool: the roof, the wall at -x, the wall at +x, the back wall. (Not the
 *  floor: the scene's own; not the wall behind the stage: its drape is black.) */
export const ZONES = 4;
/** Which of them a face is, by its normal into the room; -1 for none of them. */
export const zoneOf = (n: { x: number; y: number; z: number }): number => (n.y < -0.5 ? 0 : n.x > 0.5 ? 1 : n.x < -0.5 ? 2 : n.z < -0.5 ? 3 : -1);

export const ROOM_LIGHT = {
  /** the plan's cells, across and deep: one soft light a cell */
  cells: [3, 4] as [number, number],
  /** what each surface gives back of the light that lands on it (the deck's is its albedo, scene.ts) */
  back: { floor: 0.22, crowd: 0.1, wall: 0.1, roof: 0.09 } as Record<Face, number>,
  /** the haze: the share of a beam's light it scatters about the room a metre, and the most of a beam */
  air: 0.006, airMost: 0.3,
  /** a cone's light is carried by its axis (`axis` of it) and a ring of `ring` rays at `spread` of its half-angle */
  axis: 1 / 3, ring: 8, spread: 0.7,
  /** a landing's light glows from `lift` metres off its surface; a cell's light comes from all over the cell, so it
   *  falls off as from `soft` metres further, and wraps `wrap` round a surface turned from it */
  lift: 0.6, soft: 10, wrap: 0.5,
  /** a laser beam's light against a lamp's, watt for watt (the beams' power is set for how they read in the haze) */
  laser: 1,
  /** the whole of it, to taste; and a cell's ceiling: its light is eased toward `most` (as metered, before the
   *  level), its colour kept, so a room full of light is no brighter than a bright room (the floor by a stage
   *  under every lamp at once read light grey) while a dim look's light is all there */
  gain: 14, most: 30,
};

/** Where a ray from inside the hall's box meets it: the distance, and which face (the floor's crowd patch apart).
 *  `n`: the face's normal, into the room. `out`: written and returned (a new one without). */
export function boxEnd(o: Vector3, d: Vector3, box: HallBox, n?: Vector3, out: { t: number; face: Face } = { t: 0, face: "wall" }): { t: number; face: Face } {
  let t = Infinity, face: Face = "wall", nx = 0, ny = 0, nz = 0, q: number;
  if (d.y < -1e-9 && (q = (box.floorY - o.y) / d.y) > 1e-6 && q < t) { t = q; face = "floor"; nx = 0; ny = 1; nz = 0; }
  if (d.y > 1e-9 && (q = (box.roofY - o.y) / d.y) > 1e-6 && q < t) { t = q; face = "roof"; nx = 0; ny = -1; nz = 0; }
  if (d.x < -1e-9 && (q = (-box.halfW - o.x) / d.x) > 1e-6 && q < t) { t = q; face = "wall"; nx = 1; ny = 0; nz = 0; }
  if (d.x > 1e-9 && (q = (box.halfW - o.x) / d.x) > 1e-6 && q < t) { t = q; face = "wall"; nx = -1; ny = 0; nz = 0; }
  if (d.z < -1e-9 && (q = (box.zFrom - o.z) / d.z) > 1e-6 && q < t) { t = q; face = "wall"; nx = 0; ny = 0; nz = 1; }
  if (d.z > 1e-9 && (q = (box.zTo - o.z) / d.z) > 1e-6 && q < t) { t = q; face = "wall"; nx = 0; ny = 0; nz = -1; }
  if (!Number.isFinite(t)) t = 0;
  if (face === "floor" && box.crowd) {
    const x = o.x + d.x * t, z = o.z + d.z * t;
    if (Math.abs(x) <= box.crowd.halfW && z >= box.crowd.zFrom && z <= box.crowd.zTo) face = "crowd";
  }
  n?.set(nx, ny, nz);
  out.t = t; out.face = face;
  return out;
}

/** The plan cell a point is over: across (x) then deep (z), the point held inside the box. */
export function cellOf(x: number, z: number, box: HallBox): number {
  const [nx, nz] = ROOM_LIGHT.cells;
  const i = Math.max(0, Math.min(nx - 1, Math.floor(((x + box.halfW) / (2 * box.halfW)) * nx)));
  const j = Math.max(0, Math.min(nz - 1, Math.floor(((z - box.zFrom) / (box.zTo - box.zFrom)) * nz)));
  return j * nx + i;
}

const LUM = (r: number, g: number, b: number) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

export class RoomLight {
  /** the soft lights: one a cell, then `glowSlots` more, one for each light that shines into the room itself (the big
   *  screens: each its own, before it, so its light falls round it and not across a cell's sixteen metres) */
  readonly cells = ROOM_LIGHT.cells[0] * ROOM_LIGHT.cells[1];
  readonly count: number;
  /** two rows a light: [where.xyz, 0] [its strength in each colour, toward any one direction; 0] */
  readonly data: Vector4[] = [];
  readonly node;
  /** for each of the hall's surfaces (ZONES), the cones that reach it: their places in the light buffer, `cap` to a
   *  surface (surface z's list starts at z * cap), and how many each has (a fifth count, always none, for a part of
   *  the hall that takes no pool) */
  readonly cap: number;
  readonly reach: number[];
  readonly reachNode;
  readonly counts: number[] = new Array(ZONES + 1).fill(0);
  readonly countsNode;
  /** how many cones reach any of them */
  reached = 0;
  /** false: no room light (every cell dark); the reach is still listed */
  enabled = true;
  private readonly sum: Float64Array;
  private end: { t: number; face: Face } = { t: 0, face: "wall" };
  private o = new Vector3(); private d = new Vector3(); private u = new Vector3(); private v = new Vector3(); private r = new Vector3(); private n = new Vector3();

  constructor(readonly box: HallBox, capacity: number, readonly glowSlots = 0) {
    this.count = this.cells + glowSlots;
    for (let i = 0; i < this.count * 2; i++) this.data.push(new Vector4());
    this.cap = capacity;
    this.reach = new Array(capacity * ZONES).fill(0);
    this.node = uniformArray(this.data, "vec4");
    this.reachNode = uniformArray(this.reach, "float");
    this.countsNode = uniformArray(this.counts, "float");
    this.sum = new Float64Array(this.cells * 7);   // per cell: r, g, b, and the place weighted by brightness (x, y, z, weight)
  }

  /** One ray's light (from `o` along `r`, `w` of the colour's power): what the haze scatters glows from the ray's
   *  middle, the rest from where it lands (`ends`: it stops there, if before the box). Returns the face it lands on. */
  private put(w: number, rr: number, gg: number, bb: number, ends: number): Face {
    const R = ROOM_LIGHT, o = this.o, r = this.r, n = this.n;
    let { t, face } = boxEnd(o, r, this.box, n, this.end);
    if (ends < t - 0.5) { t = ends; face = "crowd"; n.set(0, 1, 0); }
    const air = Math.min(R.airMost, R.air * t), back = (1 - air) * R.back[face];
    // (scattered light goes every way, 4 pi; a surface gives its light back to the half above it, 2 pi)
    this.drop((w * air) / (4 * Math.PI), rr, gg, bb, o.x + r.x * t * 0.5, o.y + r.y * t * 0.5, o.z + r.z * t * 0.5);
    this.drop((w * back) / (2 * Math.PI), rr, gg, bb, o.x + r.x * t + n.x * R.lift, o.y + r.y * t + n.y * R.lift, o.z + r.z * t + n.z * R.lift);
    return face;
  }
  private drop(k: number, rr: number, gg: number, bb: number, x: number, y: number, z: number): void {
    const s = this.sum, c = cellOf(x, z, this.box) * 7, lum = LUM(rr, gg, bb) * k;
    s[c] += rr * k; s[c + 1] += gg * k; s[c + 2] += bb * k;
    s[c + 3] += x * lum; s[c + 4] += y * lum; s[c + 5] += z * lum; s[c + 6] += lum;
  }

  /** Meter the lit cones and the lasers' beams (call after they are written each frame). `lasers`: the beams as the
   *  haze has them (lights.ts LaserBuffer: three rows a beam, its length where it ends). `glows`: lights that shine
   *  into the room themselves (the big screens: src/screens.ts screenGlows), each its place and its strength in each
   *  colour toward any one direction. */
  meter(lights: LightBuffer, lasers: { data: Vector4[]; count: number } | null = null, glows: readonly Glow[] = []): void {
    const R = ROOM_LIGHT, box = this.box;
    this.sum.fill(0);
    this.counts.fill(0);
    let reached = 0;
    for (let i = 0; i < lights.lit; i++) {
      const L0 = lights.data[i * 3], L1 = lights.data[i * 3 + 1], L2 = lights.data[i * 3 + 2];
      if (L2.x + L2.y + L2.z <= 0) continue;
      const tan = L0.w, solid = 2 * Math.PI * (1 - 1 / Math.sqrt(1 + tan * tan));
      const pr = L2.x * solid, pg = L2.y * solid, pb = L2.z * solid;   // the cone's power in each colour
      this.o.set(L0.x, L0.y, L0.z); this.d.set(L1.x, L1.y, L1.z);
      // two directions across the beam
      this.u.set(0, 1, 0); if (Math.abs(this.d.y) > 0.9) this.u.set(1, 0, 0);
      this.u.cross(this.d).normalize(); this.v.crossVectors(this.d, this.u);
      this.r.copy(this.d);
      // (which of the hall's surfaces any of it lands on: its axis and its own edge; the ring that carries its light
      // lands between those)
      this.put(R.axis, pr, pg, pb, Infinity);
      let on = this.zoneBit();
      for (let k = 0; k < R.ring; k++) {
        const a = (k / R.ring) * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
        this.r.copy(this.d).addScaledVector(this.u, ca * tan * R.spread).addScaledVector(this.v, sa * tan * R.spread).normalize();
        this.put((1 - R.axis) / R.ring, pr, pg, pb, Infinity);
        this.r.copy(this.d).addScaledVector(this.u, ca * tan).addScaledVector(this.v, sa * tan).normalize();
        boxEnd(this.o, this.r, box, this.n, this.end);
        on |= this.zoneBit();
      }
      if (on) reached++;
      for (let z = 0; z < ZONES; z++) if (on & (1 << z) && this.counts[z] < this.cap) this.reach[z * this.cap + this.counts[z]++] = i;
    }
    // (a laser's beam ends where the rig ended it: on the crowd, the band or the wall of LEDs, if before the box)
    if (lasers) for (let i = 0; i < lasers.count; i++) {
      const B0 = lasers.data[i * 3], B1 = lasers.data[i * 3 + 1], B2 = lasers.data[i * 3 + 2];
      this.o.set(B0.x, B0.y, B0.z); this.r.set(B1.x, B1.y, B1.z);
      this.put(R.laser, B2.x, B2.y, B2.z, B1.w);
    }
    this.reached = reached;
    const g = this.enabled ? R.gain : 0, s = this.sum;
    for (let c = 0; c < this.cells; c++) {
      const w = s[c * 7 + 6];
      if (w > 0) this.data[c * 2].set(s[c * 7 + 3] / w, s[c * 7 + 4] / w, s[c * 7 + 5] / w, 0);
      const k = g / (1 + LUM(s[c * 7], s[c * 7 + 1], s[c * 7 + 2]) / R.most);
      this.data[c * 2 + 1].set(s[c * 7] * k, s[c * 7 + 1] * k, s[c * 7 + 2] * k, 0);
    }
    // (the lights that shine themselves, each in its own slot; a slot with none dark)
    for (let j = 0; j < this.glowSlots; j++) {
      const c = this.cells + j, gl = glows[j];
      if (!gl) { this.data[c * 2 + 1].set(0, 0, 0, 0); continue; }
      const k = g / (1 + LUM(gl.rgb[0], gl.rgb[1], gl.rgb[2]) / R.most);
      this.data[c * 2].set(gl.at[0], gl.at[1], gl.at[2], 0);
      this.data[c * 2 + 1].set(gl.rgb[0] * k, gl.rgb[1] * k, gl.rgb[2] * k, 0);
    }
  }

  /** A cell's light as metered: before the room light's level and its ceiling (the cells only). */
  metered(c: number): [number, number, number] { return [this.sum[c * 7], this.sum[c * 7 + 1], this.sum[c * 7 + 2]]; }
  /** The surface the last ray ended on, as a bit (none for the floor's and the wall's behind the stage). */
  private zoneBit(): number { const z = zoneOf(this.n); return z < 0 ? 0 : 1 << z; }
  /** The cones listed for one of the hall's surfaces this frame: their places in the light buffer. */
  listed(zone: number): number[] { return this.reach.slice(zone * this.cap, zone * this.cap + this.counts[zone]); }
  /** The room's light at a place on a surface facing `n` (the shader's sum, for the page and the tests). */
  at(p: Vector3, n: Vector3, out = new Vector3()): Vector3 {
    out.set(0, 0, 0);
    for (let c = 0; c < this.count; c++) {
      const P = this.data[c * 2], C = this.data[c * 2 + 1];
      const dx = P.x - p.x, dy = P.y - p.y, dz = P.z - p.z, d2 = dx * dx + dy * dy + dz * dz, inv = 1 / Math.sqrt(d2 + 1e-4);
      const w = Math.max(0, ((dx * n.x + dy * n.y + dz * n.z) * inv + ROOM_LIGHT.wrap) / (1 + ROOM_LIGHT.wrap)) / (d2 + ROOM_LIGHT.soft * ROOM_LIGHT.soft);
      out.x += C.x * w; out.y += C.y * w; out.z += C.z * w;
    }
    return out;
  }
}

/** The room's own light on a matte surface: `albedo` a number or a node (linear). */
export const litByRoom = (room: RoomLight) => (albedo: number | AnyNode): AnyNode => Fn(() => {
  const p = positionWorld, n = normalize(normalWorld);
  const acc = vec3(0).toVar();
  Loop({ start: int(0), end: int(room.count), type: "int", condition: "<" }, ({ i }) => {
    const P = room.node.element(i.mul(2)), C = room.node.element(i.mul(2).add(1));
    const v = P.xyz.sub(p), d2 = dot(v, v);
    const w = max(dot(v, n).mul(inverseSqrt(d2.add(1e-4))).add(ROOM_LIGHT.wrap).div(1 + ROOM_LIGHT.wrap), 0.0);
    acc.addAssign(C.xyz.mul(w.div(d2.add(ROOM_LIGHT.soft * ROOM_LIGHT.soft))));
  });
  return typeof albedo === "number" ? acc.mul(albedo / Math.PI) : acc.mul(albedo.mul(1 / Math.PI));
})();

/** How much of a lamp's light a glossy part mirrors toward the eye: a highlight `power` tight about the mirror's way,
 *  a twenty-fifth of the light head on and nearly all of it at a glance (`ndh`: how nearly the surface faces half
 *  way between the lamp and the eye; `vdh`: how nearly the eye looks down that half way). */
export const sheenOf = (ndh: number, vdh: number, power: number): number => Math.max(0, ndh) ** power * (0.04 + 0.96 * (1 - Math.max(0, Math.min(1, vdh))) ** 5);

/** The pools of the lamps that reach one of the hall's surfaces, on a matte part of it (as shine.ts litByBeams, over
 *  the cones the meter listed for that surface). `zone`: which surface the part is of (a node: the mesh's own
 *  number a vertex; ZONES for a part that takes no pool). `sheen`: a part's gloss (a node, 0 to 1 a vertex) and the
 *  sheen it takes of each lamp (sheenOf: `power`, times `gain`, `peak` the most a pixel takes), added to its matte
 *  light: a club's black walls (src/hall.ts CLUB.shine). */
export const litByReach = (lights: LightBuffer, room: RoomLight) => (albedo: number | AnyNode, zone: AnyNode, sheen: { gloss: AnyNode; power: number; gain: number; peak: number } | null = null): AnyNode => Fn(() => {
  const p = positionWorld, n = normalize(normalWorld);
  const acc = vec3(0).toVar();
  const spec: AnyNode = sheen ? vec3(0).toVar() : null, v: AnyNode = sheen ? normalize(cameraPosition.sub(p)).toVar() : null;
  const z = int(zone.add(0.5)).toVar(), from = z.mul(room.cap).toVar();
  Loop({ start: int(0), end: int(room.countsNode.element(z)), type: "int", condition: "<" }, ({ i }) => {
    const b = int(room.reachNode.element(from.add(i))).mul(3);
    const L0 = lights.node.element(b), L1 = lights.node.element(b.add(1)), L2 = lights.node.element(b.add(2));
    const c = coneTerms(L0, L1, p, float(0.0));
    If(c.cone.greaterThan(0.0), () => {
      const e = L2.xyz.mul(c.cone.mul(max(dot(n, c.Ldir.negate()), 0.0)).div(c.d2.add(1.0))).toVar();
      acc.addAssign(e);
      if (sheen) {
        const h = normalize(c.Ldir.negate().add(v));
        spec.addAssign(e.mul(pow(max(dot(n, h), 0.0), sheen.power).mul(float(0.04).add(float(0.96).mul(pow(float(1.0).sub(max(dot(v, h), 0.0)), 5.0))))));
      }
    });
  });
  const matte = typeof albedo === "number" ? acc.mul(albedo / Math.PI) : acc.mul(albedo.mul(1 / Math.PI));
  return sheen ? matte.add(min(spec.mul(sheen.gain), vec3(sheen.peak)).mul(sheen.gloss)) : matte;
})();
