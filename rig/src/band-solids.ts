// What a laser beam stops on among the band (the owner, 2026-11-16, of the lasers through the DJ booth: "i think it would
// look good to just give the band and all equipment clipping, so that the lasers hit them, like the crowd"): the stage
// set's solid pieces as boxes, each in its own frame (stage.ts buildStage records them as it builds: the platform and
// the risers, the booth, the amps, the stacks and the cabinets, the flown PA, the keyboards, the grand, the kit's drums
// and cymbals; the thin rods of the stands are left out), and each player's body as capsules from their pose this frame
// (band-rig.ts BandRig.bodies). rig.ts beamEnd asks `hit` for every beam: where the ray first meets one, and its normal.
import { Box3, Matrix4, Vector3 } from "three";

type V3 = [number, number, number];
/** A capsule: the segment a-b and its radius. */
export interface Capsule { a: V3; b: V3; r: number }

/** A part of the set: a box in its own frame (`min`, `max`), the ray taken there by the inverse of its placement (`inv`, a
 *  3x4 row-major affine), the face's normal back by the placement's rotation (`rot`, 3x3 row-major). */
interface Part { inv: Float64Array; rot: Float64Array; min: V3; max: V3 }
/** A piece of the set: its parts, and their box in the world (a ray that misses it skips them all). */
interface Item { min: V3; max: V3; parts: Part[] }

/** A part thinner than this in two of its dimensions is a rod (a stand's leg, a mic's): the beams pass it. */
export const ROD = 0.05;

export class Solids {
  readonly items: Item[] = [];
  bodies: Capsule[] = [];
  private readonly lo: V3 = [Infinity, Infinity, Infinity];
  private readonly hi: V3 = [-Infinity, -Infinity, -Infinity];
  private readonly blo: V3 = [Infinity, Infinity, Infinity];
  private readonly bhi: V3 = [-Infinity, -Infinity, -Infinity];
  private readonly box = new Box3(); private readonly v = new Vector3();

  /** A part of the piece `item`: `local` its box in its own frame, `m` its placement in the world. A rod is left out. */
  part(item: number, local: Box3, m: Matrix4): void {
    const s = local.getSize(this.v);
    if ([s.x, s.y, s.z].filter((x) => x < ROD).length >= 2) return;
    while (this.items.length <= item) this.items.push({ min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity], parts: [] });
    const it = this.items[item];
    const e = new Matrix4().copy(m).invert().elements, r = m.elements;
    it.parts.push({
      inv: new Float64Array([e[0], e[4], e[8], e[12], e[1], e[5], e[9], e[13], e[2], e[6], e[10], e[14]]),
      rot: new Float64Array([r[0], r[4], r[8], r[1], r[5], r[9], r[2], r[6], r[10]]),
      min: [local.min.x, local.min.y, local.min.z], max: [local.max.x, local.max.y, local.max.z],
    });
    this.box.copy(local).applyMatrix4(m);
    for (let k = 0; k < 3; k++) {
      const a = this.box.min.getComponent(k), b = this.box.max.getComponent(k);
      it.min[k] = Math.min(it.min[k], a); it.max[k] = Math.max(it.max[k], b);
      this.lo[k] = Math.min(this.lo[k], a); this.hi[k] = Math.max(this.hi[k], b);
    }
  }

  /** The players' bodies this frame. */
  setBodies(caps: Capsule[]): void {
    this.bodies = caps;
    this.blo.fill(Infinity); this.bhi.fill(-Infinity);
    for (const c of caps) for (let k = 0; k < 3; k++) {
      this.blo[k] = Math.min(this.blo[k], c.a[k] - c.r, c.b[k] - c.r); this.bhi[k] = Math.max(this.bhi[k], c.a[k] + c.r, c.b[k] + c.r);
    }
  }

  /** Where the ray o + t d (d a unit vector) first meets a piece of the set or a player, for t in (0, tMax), or Infinity;
   *  its normal (toward the ray) goes to `nrm`. A ray starting inside a piece is not stopped by it. */
  hit(o: Vector3, d: Vector3, tMax: number, nrm: Vector3): number {
    let best = tMax, found = false;
    if (slab(o.x, o.y, o.z, d.x, d.y, d.z, this.lo, this.hi, best) < best) {
      for (const it of this.items) {
        if (slab(o.x, o.y, o.z, d.x, d.y, d.z, it.min, it.max, best) >= best) continue;
        for (const p of it.parts) {
          const q = p.inv;
          const ox = q[0] * o.x + q[1] * o.y + q[2] * o.z + q[3], oy = q[4] * o.x + q[5] * o.y + q[6] * o.z + q[7], oz = q[8] * o.x + q[9] * o.y + q[10] * o.z + q[11];
          const dx = q[0] * d.x + q[1] * d.y + q[2] * d.z, dy = q[4] * d.x + q[5] * d.y + q[6] * d.z, dz = q[8] * d.x + q[9] * d.y + q[10] * d.z;
          const t = slab(ox, oy, oz, dx, dy, dz, p.min, p.max, best, FACE);
          if (t < best && t > 1e-4) {
            best = t; found = true;
            // the face it came in by, back to the world
            const ax = FACE.axis, s = FACE.sign, r = p.rot;
            nrm.set(r[ax] * s, r[3 + ax] * s, r[6 + ax] * s).normalize();
          }
        }
      }
    }
    if (this.bodies.length && slab(o.x, o.y, o.z, d.x, d.y, d.z, this.blo, this.bhi, best) < best) {
      for (const c of this.bodies) {
        const t = capsule(o, d, c);
        if (t > 1e-4 && t < best) { best = t; found = true; capsuleNormal(o, d, t, c, nrm); }
      }
    }
    return found ? best : Infinity;
  }
}

/** People spread through a room as capsules, a box round each one's own (a ray that misses it skips them): the club's
 *  staff (staff.ts; venue life, 2026-12-07) at the bars, the desk, the pit and the wings, where one box round them all,
 *  as the band's on its stage have, would skip none. Move the capsules in place, then `update`. */
export class Bodies {
  readonly people: Capsule[][];
  private readonly lo: V3[];
  private readonly hi: V3[];
  constructor(people: number, per: number) {
    this.people = Array.from({ length: people }, () => Array.from({ length: per }, () => ({ a: [0, 0, 0] as V3, b: [0, 0, 0] as V3, r: 0 })));
    this.lo = this.people.map(() => [0, 0, 0] as V3); this.hi = this.people.map(() => [0, 0, 0] as V3);
  }

  /** Each one's box, after their capsules have moved. */
  update(): void {
    this.people.forEach((caps, i) => {
      const lo = this.lo[i], hi = this.hi[i];
      lo.fill(Infinity); hi.fill(-Infinity);
      for (const c of caps) for (let k = 0; k < 3; k++) {
        lo[k] = Math.min(lo[k], c.a[k] - c.r, c.b[k] - c.r); hi[k] = Math.max(hi[k], c.a[k] + c.r, c.b[k] + c.r);
      }
    });
  }

  /** Where the ray o + t d (d a unit vector) first meets one of them, for t in (0, tMax), or Infinity; the normal there
   *  (out of the capsule) goes to `nrm`. */
  hit(o: Vector3, d: Vector3, tMax: number, nrm: Vector3): number {
    let best = tMax, found = false;
    for (let i = 0; i < this.people.length; i++) {
      if (slab(o.x, o.y, o.z, d.x, d.y, d.z, this.lo[i], this.hi[i], best) >= best) continue;
      for (const c of this.people[i]) {
        const t = capsule(o, d, c);
        if (t > 1e-4 && t < best) { best = t; found = true; capsuleNormal(o, d, t, c, nrm); }
      }
    }
    return found ? best : Infinity;
  }
}

/** The normal where the ray o + t d meets the capsule `c`: from the segment's nearest point out through the hit. */
function capsuleNormal(o: Vector3, d: Vector3, t: number, c: Capsule, nrm: Vector3): void {
  const px = o.x + d.x * t, py = o.y + d.y * t, pz = o.z + d.z * t;
  const bx = c.b[0] - c.a[0], by = c.b[1] - c.a[1], bz = c.b[2] - c.a[2], bb = bx * bx + by * by + bz * bz;
  const h = bb > 0 ? Math.max(0, Math.min(1, ((px - c.a[0]) * bx + (py - c.a[1]) * by + (pz - c.a[2]) * bz) / bb)) : 0;
  nrm.set(px - (c.a[0] + bx * h), py - (c.a[1] + by * h), pz - (c.a[2] + bz * h)).normalize();
}

const FACE = { axis: 0, sign: 1 };
/** The ray's entry into the box [lo, hi] for t in [0, tMax), or Infinity. With `face` (a part) a ray starting inside is
 *  not stopped (Infinity: a beam leaving a piece goes on), and `face` takes the axis and the side it came in by; without
 *  (a box round parts, to skip them) a ray starting inside meets it at 0. */
function slab(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, lo: V3, hi: V3, tMax: number, face?: { axis: number; sign: number }): number {
  let t0 = -Infinity, t1 = tMax, axis = 0, sign = 1;
  const o = [ox, oy, oz], d = [dx, dy, dz];
  for (let k = 0; k < 3; k++) {
    if (Math.abs(d[k]) < 1e-12) { if (o[k] < lo[k] || o[k] > hi[k]) return Infinity; continue; }
    let a = (lo[k] - o[k]) / d[k], b = (hi[k] - o[k]) / d[k], s = -1;
    if (a > b) { const x = a; a = b; b = x; s = 1; }
    if (a > t0) { t0 = a; axis = k; sign = s; }
    if (b < t1) t1 = b;
    if (t0 > t1) return Infinity;
  }
  if (t1 < 0) return Infinity;
  if (!face) return Math.max(t0, 0);
  if (t0 < 0) return Infinity;
  face.axis = axis; face.sign = sign;
  return t0;
}

/** Where the ray o + t d (d a unit vector) first meets the capsule from outside, or -1 (after Inigo Quilez's
 *  capIntersect, https://iquilezles.org/articles/intersectors/, MIT: THIRD-PARTY.md). */
export function capsule(o: Vector3, d: Vector3, c: Capsule): number {
  const bax = c.b[0] - c.a[0], bay = c.b[1] - c.a[1], baz = c.b[2] - c.a[2];
  const oax = o.x - c.a[0], oay = o.y - c.a[1], oaz = o.z - c.a[2];
  const baba = bax * bax + bay * bay + baz * baz, bard = bax * d.x + bay * d.y + baz * d.z, baoa = bax * oax + bay * oay + baz * oaz;
  const rdoa = d.x * oax + d.y * oay + d.z * oaz, oaoa = oax * oax + oay * oay + oaz * oaz;
  const A = baba - bard * bard, B = baba * rdoa - baoa * bard, C = baba * oaoa - baoa * baoa - c.r * c.r * baba;
  if (A > 1e-12) {
    const h = B * B - A * C;
    if (h >= 0) {
      const t = (-B - Math.sqrt(h)) / A, y = baoa + t * bard;
      if (y > 0 && y < baba) return t;
    }
  }
  // the ends: a sphere at each, the nearer
  let best = -1;
  for (const e of [c.a, c.b]) {
    const ex = o.x - e[0], ey = o.y - e[1], ez = o.z - e[2];
    const b = d.x * ex + d.y * ey + d.z * ez, cc = ex * ex + ey * ey + ez * ez - c.r * c.r, h = b * b - cc;
    if (h >= 0) { const t = -b - Math.sqrt(h); if (t > 0 && (best < 0 || t < best)) best = t; }
  }
  return best;
}
