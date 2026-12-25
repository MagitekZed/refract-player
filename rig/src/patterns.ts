// Pure pattern arithmetic shared by the cue engine and the renderers: chase orders over a row of n things (a
// cluster's pairs, a laser fan's beams), seeded shuffles (deterministic: two plays are the same show), the shape
// waveforms of the head shape engine, and the rotation a laser fan needs for its roll and ring layouts. Nothing
// here touches the scene; everything is testable without a GPU.
import { Vector3 } from "three";
import { beamDir, type Frame } from "./rig";

/** The orders a chase may run in. Over a cluster, index 0 is the outermost pair (scenes/README.md), so `linear`
 *  runs outside-in by construction and `inside-out` is its reverse; over a laser fan, index 0 is one edge of the
 *  fan, so `inside-out` runs from the fan's middle to both edges at once (symmetric pairs of beams) and
 *  `outside-in` the other way. `odd-even` alternates the two parities (two steps). `mirrored` is the linear order
 *  followed by its reverse (a ping-pong, the ends not repeated). `random` is a seeded shuffle of the linear order. */
export type ChaseOrder = "linear" | "odd-even" | "inside-out" | "outside-in" | "mirrored" | "random" | "left-right" | "right-left" | "sides" | "to-and-fro" | "fro-and-to";
export const CHASE_ORDERS: readonly ChaseOrder[] = ["linear", "odd-even", "inside-out", "outside-in", "mirrored", "random", "left-right", "right-left", "sides", "to-and-fro", "fro-and-to"];
/** The orders that run over a cluster's MEMBERS rather than its pairs (the owner, 2026-11-08: asymmetry is allowed as
 *  a sequence): `left-right` one member at a time from the audience's left to its right (the left members outer
 *  first, the centre, the right members inner first), `right-left` the reverse, `sides` two steps, the whole left
 *  side then the whole right (a call and response; a centre member lights with both). The pairs' AIM stays exactly
 *  mirrored; only the brightness sequence tells the sides apart. Along a laser fan these orders read as the beam
 *  index order (left-right = linear). `to-and-fro` walks the members from the audience's left to its right and back,
 *  the ends not repeated, so every step is to a neighbour and the walk never jumps the stage (a part played on one
 *  projector at a time: the owner, 2026-11-12, "i'm wondering if we had them play closer together"); `fro-and-to` is
 *  the same walk begun at the right. */
export const MEMBER_ORDERS: readonly ChaseOrder[] = ["left-right", "right-left", "sides", "to-and-fro", "fro-and-to"];
export const isMemberOrder = (order: ChaseOrder): boolean => (MEMBER_ORDERS as readonly string[]).includes(order);

/** The steps of a member-order chase over a cluster of n pairs (the last pair the centre member when `centre`):
 *  member ids are the pair index for a left member (or the centre), the pair index + n for a right member. */
export function memberChaseSteps(n: number, centre: boolean, order: ChaseOrder): number[][] {
  if (n <= 0) return [];
  const sidePairs = centre ? n - 1 : n;
  const left = Array.from({ length: sidePairs }, (_, i) => i);
  const right = Array.from({ length: sidePairs }, (_, i) => sidePairs - 1 - i + n);
  const mid = centre ? [n - 1] : [];
  switch (order) {
    case "right-left": return [...right.slice().reverse(), ...mid, ...left.slice().reverse()].map((i) => [i]);
    case "sides": return [[...left, ...mid], [...right, ...mid]];
    case "to-and-fro": case "fro-and-to": {
      const walk = [...left, ...mid, ...right];
      if (order === "fro-and-to") walk.reverse();
      return (walk.length <= 2 ? walk : [...walk, ...walk.slice(1, -1).reverse()]).map((i) => [i]);
    }
    default: return [...left, ...mid, ...right].map((i) => [i]);
  }
}

/** mulberry32: a small deterministic generator seeded by an integer. */
export function rng(seed: number): () => number {
  let a = (Math.floor(seed) >>> 0) || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 0..n-1 shuffled by `seed` (Fisher-Yates on a seeded generator). */
export function seededShuffle(n: number, seed: number): number[] {
  const out = Array.from({ length: n }, (_, i) => i);
  const next = rng(seed);
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(next() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** The steps of a chase over n members in `order`: each step is the set of member indices lit at once. */
export function chaseSteps(n: number, order: ChaseOrder, seed = 1): number[][] {
  if (n <= 0) return [];
  const linear = Array.from({ length: n }, (_, i) => [i]);
  switch (order) {
    case "linear": return linear;
    case "outside-in": return linear;
    case "inside-out": return linear.slice().reverse();
    case "odd-even": {
      const even = linear.flat().filter((i) => i % 2 === 0), odd = linear.flat().filter((i) => i % 2 === 1);
      return odd.length ? [even, odd] : [even];
    }
    case "mirrored": {
      if (n <= 2) return linear;
      return [...linear, ...linear.slice(1, -1).reverse()];
    }
    case "random": return seededShuffle(n, seed).map((i) => [i]);
    // the member orders over something that has no sides (a laser fan's beams, a colour chase over pairs): the
    // index order, its reverse, and the two halves
    case "left-right": return linear;
    case "right-left": return linear.slice().reverse();
    case "sides": { const h = Math.ceil(n / 2); return n <= 1 ? linear : [linear.slice(0, h).flat(), linear.slice(h).flat()]; }
    // (the walks over something that has no sides: the ping-pong, and the ping-pong begun at the far end)
    case "to-and-fro": return n <= 2 ? linear : [...linear, ...linear.slice(1, -1).reverse()];
    case "fro-and-to": { const back = linear.slice().reverse(); return n <= 2 ? back : [...back, ...back.slice(1, -1).reverse()]; }
  }
}

/** The steps of a chase along a fan of n beams: like chaseSteps, but `inside-out` and `outside-in` are symmetric
 *  about the fan's middle (each step lights the beam pair at one distance from the centre, the middle beam alone
 *  when n is odd). */
export function fanChaseSteps(n: number, order: ChaseOrder, seed = 1): number[][] {
  if (n <= 0) return [];
  if (order !== "inside-out" && order !== "outside-in") return chaseSteps(n, order, seed);
  const steps: number[][] = [];
  const mid = (n - 1) / 2;
  for (let k = 0; ; k++) {
    const d = n % 2 === 1 ? k : k + 0.5;   // distance from the middle: 0, 1, 2... for an odd fan, 0.5, 1.5... for an even one
    const lo = mid - d, hi = mid + d;
    if (lo < 0) break;
    steps.push(lo === hi ? [lo] : [lo, hi]);
  }
  return order === "inside-out" ? steps : steps.reverse();
}

/** The members lit at `hit` (an integer step count) by a chase of `steps`, `width` consecutive steps at once. */
export function chaseLit(steps: number[][], hit: number, width = 1): Set<number> {
  const lit = new Set<number>();
  const m = steps.length;
  if (!m) return lit;
  for (let w = 0; w < Math.max(1, width); w++) {
    const k = (((hit + w) % m) + m) % m;
    for (const i of steps[k]) lit.add(i);
  }
  return lit;
}

/** The shape waveforms of the head shape engine, over a phase in cycles, each in [-1, 1]: a sine; a saw that ramps
 *  up over seven eighths of the cycle and returns over the last eighth (a true flyback would be a teleport, which
 *  "mechanical honesty" forbids: the return is a fast move the slew gate measures); a triangle. */
export type ShapeWave = "sine" | "saw" | "triangle";
export function shapeWave(kind: ShapeWave, phase: number): number {
  const x = phase - Math.floor(phase);
  switch (kind) {
    case "sine": return Math.sin(2 * Math.PI * x);
    case "saw": return x < 0.875 ? -1 + (2 * x) / 0.875 : 1 - (2 * (x - 0.875)) / 0.125;
    case "triangle": return x < 0.25 ? 4 * x : x < 0.75 ? 2 - 4 * x : -4 + 4 * x;
  }
}

/** Peak angular speed of a wave of amplitude `size` (degrees) over a cycle of `cycleSeconds`, in degrees per second:
 *  the number the slew gate compares with the class table. */
export function shapePeakSpeed(kind: ShapeWave, size: number, cycleSeconds: number): number {
  if (cycleSeconds <= 0) return Infinity;
  switch (kind) {
    case "sine": return (Math.abs(size) * 2 * Math.PI) / cycleSeconds;
    case "saw": return (Math.abs(size) * 2) / (0.125 * cycleSeconds);
    case "triangle": return (Math.abs(size) * 4) / cycleSeconds;
  }
}

/** Rotate `v` about the unit `axis` by `angleRad` (Rodrigues), in place. */
export function rotateAbout(v: Vector3, axis: Vector3, angleRad: number, tmp: Vector3): Vector3 {
  const c = Math.cos(angleRad), s = Math.sin(angleRad);
  const d = axis.dot(v);
  tmp.crossVectors(axis, v);
  v.multiplyScalar(c).addScaledVector(tmp, s).addScaledVector(axis, d * (1 - c));
  return v;
}

/** A laser fan's formation beyond pan/tilt/spread (cues.ts LaserPatternState without the mask and the palette). */
export interface Formation { ring: number; roll: number; rippleAmp: number; ripplePhase: number; rippleAlong: number }
/** Whether a formation is the plain flat fan (the signed-off geometry runs unchanged for it). */
export const plainFormation = (f: Formation | null): boolean => !f || (f.ring === 0 && f.roll === 0 && f.rippleAmp === 0);

/** Direction of beam b of an n-beam fan aimed at (pan, tilt) with `spread` degrees across it, in the mount `frame`:
 *  a flat fan puts beam b at pan + offset_b (the signed-off geometry, taken verbatim when the formation is plain);
 *  a `ring` puts beam b `ring` degrees off the aim axis at azimuth 360 b / n (a cone in the haze, a ring seen from
 *  inside; the spread is not used); `roll` turns the whole formation about the aim axis; the ripple adds a per-beam
 *  tilt of amplitude x sin(2 pi along x b/(n-1) + phase), a wave rolling along the fan (the liquid sky). `axis` and
 *  `tmp` are scratch vectors. */
export function fanBeamDir(frame: Frame, pan: number, tilt: number, spread: number, n: number, b: number, f: Formation | null, out: Vector3, axis: Vector3, tmp: Vector3): Vector3 {
  const offset = n > 1 ? (b / (n - 1) - 0.5) * spread : 0;
  if (plainFormation(f)) return beamDir(frame, pan + offset, tilt, out);
  const P = f!;
  const DEG = Math.PI / 180;
  const ripple = P.rippleAmp !== 0 ? P.rippleAmp * Math.sin(2 * Math.PI * P.rippleAlong * (n > 1 ? b / (n - 1) : 0) + P.ripplePhase) : 0;
  beamDir(frame, pan, tilt, axis);
  // the turn about the aim axis follows the frame's handedness: a right member's frame is the mirror image of its
  // left's (determinant -1), so its ring is laid out and rolled the mirrored way and the pair stays exact; a spinning
  // pair turns opposite ways, a rolled fan leans outward on both sides (until 2026-11-08 both members turned the same
  // way in the room, which broke the mirror)
  const R = frame.right, U = frame.up, F = frame.fwd;
  const hand = R[0] * (U[1] * F[2] - U[2] * F[1]) - R[1] * (U[0] * F[2] - U[2] * F[0]) + R[2] * (U[0] * F[1] - U[1] * F[0]) < 0 ? -1 : 1;
  if (P.ring > 0) {
    beamDir(frame, pan, tilt + P.ring + ripple, out);
    return rotateAbout(out, axis, hand * ((360 * b) / n + P.roll) * DEG, tmp);
  }
  beamDir(frame, pan + offset, tilt + ripple, out);
  return P.roll !== 0 ? rotateAbout(out, axis, hand * P.roll * DEG, tmp) : out;
}

/** HSV (h in cycles, s, v in 0..1) to linear-ish rgb in 0..1 (the rig's colours are plain 0..1 triples). */
export function hsv(h: number, s: number, v: number): [number, number, number] {
  const x = h - Math.floor(h);
  const i = Math.floor(x * 6), f = x * 6 - i;
  const p = v * (1 - s), q = v * (1 - s * f), t = v * (1 - s * (1 - f));
  switch (i % 6) {
    case 0: return [v, t, p];
    case 1: return [q, v, p];
    case 2: return [p, v, t];
    case 3: return [p, q, v];
    case 4: return [t, p, v];
    default: return [v, p, q];
  }
}
