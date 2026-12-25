// The club's staff and its regulars (venue life, 2026-12-07; the brainstorm's sketch, 2026-11-28: "a few people with
// their backs to the show and an arm on the counter, a bartender or two moving behind in the amber light ... a sound
// engineer and a lighting operator, their desks glowing. The operator's hands hit the desk on the show's big hits ...
// Security in black along the barrier, facing the crowd. A tech or two in the dark at the side of the stage"; the owner,
// asked whether the operator should play the show: "Plays the show"):
//   bartenders  two behind each bar, walking its length between stops, hands on the counter or turned to the shelves;
//   regulars    at each bar's counter on the room's side, in the floor crowd's gaps: a forearm on the counter, a drink
//               now and then, the head toward the stage;
//   the desk    a sound engineer and the lighting operator on the mix position's riser, hands on their desks, nodding
//               with the room; the operator presses a button with the lights' big flashes (staffCues: a moment a
//               good part of the rig accents at once) and slams both hands on the drops, a fist in the air after;
//   security    in black along the barrier, facing the crowd, arms folded, scanning it, out of the laser bar's fans;
//   techs       one in each wing, arms folded, watching the stage.
// Each a puppet as the band's players are drawn (figure-model.ts: limbs between joints), its joints posed here every
// frame, drawn in two instanced meshes (scene.ts staffMeshes: every limb one mesh, every joint and head the other).
// They stop the beams as the band's players do (staffBodies: each limb a capsule where it is drawn this frame; the
// owner, 2026-12-07, of what was left: "lets fix those couple of issues").
import { Matrix4, Quaternion, Vector3 } from "three";
import type { Capsule } from "./band-solids";
import { CLUB, HALL, type HallPlan } from "./hall";
import { rng, type CrowdFigures, type CrowdMotion, type Rgb } from "./crowd";
import { linear } from "./crowd-look";

export type StaffRole = "bartender" | "regular" | "engineer" | "operator" | "security" | "tech";
/** One of the club's people: where it stands (`x`, `y` its floor, `z`), the way it faces (`yaw`: 0 faces +z, the
 *  house's back), its size against the standard figure, its seed; its colours (linear albedos) and the light about it
 *  (`fill`: the bar's amber, the desk's cool, times its albedo); a bartender's stretch of the bar (`span`: z) and the
 *  counter's top (`counter`: its height over the floor and how far before the figure it is). */
export interface Staff {
  role: StaffRole; x: number; y: number; z: number; yaw: number; size: number; seed: number;
  colours: { shirt: Rgb; pants: Rgb; skin: Rgb; hair: Rgb; shoe: Rgb }; fill: Rgb;
  span?: [number, number]; counter?: { y: number; at: number };
  /** a regular half turned to the stage: how far it is turned from facing the counter (radians, + to its right) */
  turn?: number;
}

/** The standing figure (m, at size 1; the band's proportions, figure-model.ts): the pelvis, the neck, the head; a
 *  shoulder and a hip either side; the knee, the ankle, the toe; the upper arm and the forearm (to the hand's centre). */
export const BODY = {
  pelvis: 0.98, neck: 1.47, head: 1.63, shoulder: [0.19, 1.43] as const, hip: [0.1, 0.95] as const, knee: 0.52, ankle: 0.09, toe: [0.03, 0.15] as const,
  upper: 0.29, fore: 0.28,
  /** each limb's radius and each joint's (figure-model.ts's, the torso a straight 0.15 with a belly) */
  r: { torso: 0.15, neck: 0.045, upper: 0.05, fore: 0.04, thigh: 0.075, shin: 0.055, foot: 0.04, belly: 0.155, head: 0.105, hair: 0.108, shoulder: 0.06, elbow: 0.042, hand: 0.042, knee: 0.06 },
} as const;
/** The limbs (cylinders) and the joints (spheres) of a figure, in their mesh's order. */
export const LIMBS = ["torso", "neck", "upperR", "foreR", "upperL", "foreL", "thighR", "shinR", "footR", "thighL", "shinL", "footL"] as const;
export const JOINTS = ["belly", "head", "hair", "shoulderR", "shoulderL", "elbowR", "elbowL", "handR", "handL", "kneeR", "kneeL"] as const;

/** The operator's playing (staffCues; the owner, 2026-12-07: "Plays the show"): a tap presses a button `press` s
 *  before it lands, lifting the hand `lift` m; a slam raises both hands `raise` m over `wind` s and brings them down
 *  on the drop, then a fist goes up `fist` s later and stays `held` s. A tap is a moment at least `share` of the rig's
 *  pairs accent at once (gathered within `gather` s); a slam a crowd cue that lands the room at `drop` energy at
 *  once (planner/src/rules/crowd.ts: a drop, an arrival). */
export const PLAY = { press: 0.16, lift: 0.07, raise: 0.28, wind: 0.45, fist: 0.12, held: 1.4, share: 0.1, gather: 0.06, drop: 0.9, clear: 0.5 } as const;
/** A bartender walks at `walk` m/s between stops of `stop` s (from, to), turning to the shelves at `shelf` of them. */
export const BAR = { walk: 0.8, stop: [2.5, 7] as const, shelf: 0.3, step: 0.62 } as const;

const v3 = () => new Vector3();
const clamp = (x: number, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const smooth = (x: number) => { const t = clamp(x); return t * t * (3 - 2 * t); };

// ---------------------------------------------------------------------------------------------------------------
// Where they stand.

/** Where security stands (the owner, 2026-12-07, of what was left: "lets fix those couple of issues", the staff to
 *  stop the beams): along the barrier, `back` m off it on the stage's side, as a pit's security does (backs to the
 *  stage, facing the crowd); the guards' places across the pit (`at`, x), each moved to the middle of the gap between
 *  two of the low lamps at the stage's foot where it is within `clear` m of one (the laser bar stands on the floor
 *  under the stage's lip: a guard 1.3 m before one of its heads stood in its whole fan, half its beams in Sandstorm
 *  ending on the pit's guards), and `jitter` m either way. */
export const SECURITY = { back: 0.45, at: [-16, -10.5, -5, 5, 10.5, 16], clear: 1.4, jitter: 0.2 } as const;

/** The club's people for a hall laid out round a crowd (hall.ts hallPlan, CLUB): none without the crowd's floor.
 *  `crowd` the floor's figures (a regular stands only where none is near); `cameras` the presets' places (nobody in
 *  the pit within a metre and a half of one); `lamps` the fixtures' places (no guard before one at the stage's foot).
 *  Deterministic for a seed. */
export function placeStaff(plan: HallPlan, crowd: CrowdFigures | null, cameras: readonly (readonly number[])[], lamps: readonly (readonly number[])[] = [], seed = 11): Staff[] {
  if (!plan.crowd) return [];
  const rand = rng(seed * 977 + 3), out: Staff[] = [], { halfW, zTo, floorY } = plan, C = CLUB, R = C.bar;
  const tone = (pick: number) => linear([0x8d5a42, 0x6b4630, 0xb98b6c, 0x4a3022, 0xc9a083, 0x7c5640][Math.floor(pick * 6) % 6]);
  const hairOf = (pick: number) => linear([0x1a1410, 0x2b1d14, 0x3c2a1c, 0x0d0d0f, 0x6b4a2a, 0x8a7a68][Math.floor(pick * 6) % 6]);
  const black: Rgb = linear(0x121214), dark: Rgb = linear(0x1c1e24), shoe: Rgb = linear(0x0b0b0b);
  const person = (role: StaffRole, x: number, y: number, z: number, yaw: number, shirt: Rgb, pants: Rgb, fill: Rgb, extra: Partial<Staff> = {}): Staff => {
    const s: Staff = { role, x, y, z, yaw, size: 0.94 + 0.12 * rand(), seed: rand(), colours: { shirt, pants, skin: tone(rand()), hair: hairOf(rand()), shoe }, fill, ...extra };
    out.push(s);
    return s;
  };
  const amber: Rgb = [0.05, 0.025, 0.008], cool: Rgb = [0.015, 0.022, 0.035], none: Rgb = [0, 0, 0];
  // the bars: under each side's balcony between two of its doors (hall.ts buildHall's own reckoning)
  for (const s of [-1, 1] as const) {
    const doors = plan.doors.filter((d) => d.wall === s).map((d) => d.at).sort((a, b) => a - b);
    const [b0, b1] = doors.length >= 3 ? [doors[1] + HALL.door[0] / 2 + R.clear, doors[2] - HALL.door[0] / 2 - R.clear] : [R.from, R.to];
    const wall = s * halfW, into = -s, aisle = wall + into * (R.shelf + R.aisle / 2), face = wall + into * (R.shelf + R.aisle + R.counter[0]);
    const towardRoom = Math.atan2(into, 0);
    // two bartenders, each on half the bar
    for (let k = 0; k < 2; k++) {
      const z0 = b0 + 0.5 + ((b1 - b0 - 1) * k) / 2, z1 = b0 + 0.5 + ((b1 - b0 - 1) * (k + 1)) / 2;
      person("bartender", aisle, floorY, (z0 + z1) / 2, towardRoom, black, black, amber, { span: [z0, z1], counter: { y: floorY + R.counter[1] + R.top, at: R.aisle / 2 + 0.05 } });
    }
    // regulars at the counter on the room's side, where the floor's crowd leaves room
    const x = face + into * 0.36;
    let placed = 0;
    for (let z = b0 + 0.6 + rand() * 0.4, last = -Infinity; z < b1 - 0.5 && placed < 4; z += 0.25) {
      if (z - last < 1.4 || (crowd && crowd.figures.some((f) => Math.hypot(f.x - x, f.z - z) < 0.48))) continue;
      last = z + rand() * 1.2;
      const turned = rand() < 0.5;
      const shirt = linear([0x3a5a8a, 0x8a2a2a, 0x2a6a4a, 0x6a5a2a, 0x5a3a7a, 0x9a9a9a][Math.floor(rand() * 6)]);
      const turn = turned ? s * -0.9 : 0;
      person("regular", x, floorY, z, Math.atan2(-into, 0) + turn, shirt, linear(rand() < 0.6 ? 0x22283a : 0x3a3328), amber, { counter: { y: floorY + R.counter[1] + R.top, at: 0.36 }, turn });
      placed++;
    }
  }
  // the mix position: the engineer at the left desk, the operator at the right, behind them, facing the stage
  {
    const F = C.foh, mz = zTo - F.off - F.deep / 2, y = floorY + F.riser, z = mz + F.deskAt + F.desk[2] / 2 + 0.28;
    for (const [role, x] of [["engineer", -F.half / 2], ["operator", F.half / 2]] as const) person(role, x, y, z, Math.PI, dark, black, cool, { counter: { y: y + F.top, at: z - (mz + F.deskAt) } });
  }
  // security along the barrier, facing the crowd, out of the low lamps' fans and clear of the cameras that stand there
  {
    const S = SECURITY, barrier = plan.crowd.zFrom - C.barrier.before - C.barrier.thick, z = barrier - S.back;
    const low = lamps.filter((p) => p[1] < floorY + 1 && p[2] > plan.stage - 1.5 && p[2] < barrier).map((p) => p[0]).sort((a, b) => a - b);
    const gaps = low.slice(1).map((x, i) => (x + low[i]) / 2);
    for (const at of S.at) {
      const x = low.some((l) => Math.abs(l - at) < S.clear) && gaps.length ? gaps.reduce((a, b) => (Math.abs(b - at) < Math.abs(a - at) ? b : a)) : at;
      if (Math.abs(x) > plan.crowd.halfW - 1 || cameras.some((c) => Math.hypot(c[0] - x, c[2] - z) < 1.5 && c[1] < floorY + 3)) continue;
      person("security", x + (rand() - 0.5) * 2 * S.jitter, floorY, z + (rand() - 0.5) * 0.1, 0, black, black, none);
    }
  }
  // a tech in each wing, watching the stage
  for (const s of [-1, 1]) person("tech", s * 16.4, floorY, plan.stage - 3, Math.atan2(-s, -0.3), dark, black, none);
  return out;
}

// ---------------------------------------------------------------------------------------------------------------
// The operator's cues.

/** The operator's taps and slams (PLAY), seconds, sorted. */
export interface StaffCues { taps: number[]; slams: number[] }
/** From a show's pairs' accents (a moment `share` of the pairs accent at once: the lights' big flashes) and the
 *  sheet's crowd cues (a drop: the room's energy landing at once); a tap near a slam is the slam's. */
export function staffCues(accents: readonly (readonly { t0: number }[])[], drops: readonly number[]): StaffCues {
  const ev: { t: number; p: number }[] = [];
  accents.forEach((list, p) => { for (const a of list) ev.push({ t: a.t0, p }); });
  ev.sort((a, b) => a.t - b.t);
  const taps: number[] = [];
  for (let i = 0; i < ev.length;) {
    const t0 = ev[i].t, pairs = new Set<number>();
    let j = i;
    while (j < ev.length && ev[j].t - t0 < PLAY.gather) pairs.add(ev[j++].p);
    if (pairs.size >= PLAY.share * accents.length) taps.push(t0);
    i = j;
  }
  const slams = [...drops].sort((a, b) => a - b);
  return { taps: taps.filter((t) => !slams.some((s) => Math.abs(s - t) < PLAY.clear)), slams };
}
/** The last cue at or before t in a sorted list, and the next after it. */
function around(list: readonly number[], t: number): [number, number] {
  let lo = 0, hi = list.length - 1, k = -1;
  while (lo <= hi) { const m = (lo + hi) >> 1; if (list[m] <= t) { k = m; lo = m + 1; } else hi = m - 1; }
  return [k, k + 1];
}

// ---------------------------------------------------------------------------------------------------------------
// The poses.

/** A figure's joints in the world this frame (posed by staffPose). */
export interface Joints {
  pelvis: Vector3; neck: Vector3; head: Vector3; face: Vector3;
  shoulderR: Vector3; shoulderL: Vector3; elbowR: Vector3; elbowL: Vector3; handR: Vector3; handL: Vector3;
  hipR: Vector3; hipL: Vector3; kneeR: Vector3; kneeL: Vector3; ankleR: Vector3; ankleL: Vector3; toeR: Vector3; toeL: Vector3;
}
export const newJoints = (): Joints => ({ pelvis: v3(), neck: v3(), head: v3(), face: v3(), shoulderR: v3(), shoulderL: v3(), elbowR: v3(), elbowL: v3(), handR: v3(), handL: v3(), hipR: v3(), hipL: v3(), kneeR: v3(), kneeL: v3(), ankleR: v3(), ankleL: v3(), toeR: v3(), toeL: v3() });

/** The elbow of an arm from its shoulder `s` to its hand `h` (both in the figure's frame), the upper arm `a` and the
 *  forearm `b` long, bent toward `pole`: the hand pulled in to the arm's reach where it is farther. */
export function elbowOf(s: Vector3, h: Vector3, a: number, b: number, pole: Vector3, out: Vector3): Vector3 {
  const d = v3().subVectors(h, s);
  let l = d.length();
  const reach = a + b - 1e-4;
  if (l > reach) { d.multiplyScalar(reach / l); h.copy(s).add(d); l = reach; }
  l = Math.max(l, Math.abs(a - b) + 1e-4);
  const u = d.clone().normalize(), w = pole.clone().addScaledVector(u, -pole.dot(u));
  if (w.lengthSq() < 1e-9) w.set(0, -1, 0).addScaledVector(u, u.y);
  w.normalize();
  const ca = (a * a + l * l - b * b) / (2 * a * l), sa = Math.sqrt(Math.max(0, 1 - ca * ca));
  return out.copy(s).addScaledVector(u, a * ca).addScaledVector(w, a * sa);
}

/** What a pose needs of the show this frame: the song's time, the room's motion (its beat and energy), the
 *  operator's cues. */
export interface StaffContext { t: number; motion: Pick<CrowdMotion, "beat" | "energy">; cues: StaffCues }

const L = { s: v3(), h: v3(), e: v3(), pole: v3() };
/** the operator's fist in the air after a slam (the figure's frame): over the right shoulder, as high as the arm reaches */
const FIST = new Vector3(0.2, 1.98, 0.16);
/** Pose one of the club's people at `ctx` into `out` (the world): the figure's frame from its place, its way and its
 *  size; the legs standing (a bartender's walking), the arms by its role, the head nodding with the room. */
export function staffPose(p: Staff, ctx: StaffContext, out: Joints): Joints {
  const B = BODY, k = p.size, t = ctx.t, seed = p.seed;
  // where it stands and faces now (a bartender walks)
  let x = p.x, z = p.z, yaw = p.yaw, walking = 0, stride = 0, turned = false;
  if (p.role === "bartender" && p.span) {
    const w = barWalk(p, t);
    z = w.z; walking = w.walking; stride = w.stride; turned = w.shelf;
    if (turned) yaw += Math.PI;
  }
  const fx = Math.sin(yaw), fz = Math.cos(yaw), rx = -Math.cos(yaw), rz = Math.sin(yaw);
  // a point of the figure's frame (right, up, forward; m at size 1) into the world
  const at = (lx: number, ly: number, lz: number, o: Vector3) => o.set(x + (rx * lx + fx * lz) * k, p.y + ly * k, z + (rz * lx + fz * lz) * k);
  // the body: a slow sway and the breath; a nod with the room's beat (the desk and the bar more than security)
  const nodGain = p.role === "security" ? 0.2 : p.role === "tech" ? 0.3 : 1;
  const ph = ctx.motion.beat - Math.floor(ctx.motion.beat);
  const nod = nodGain * clamp(ctx.motion.energy) * 0.035 * (0.5 + 0.5 * Math.cos(2 * Math.PI * (ph - 0.12)));
  const sway = 0.012 * Math.sin(t * (0.6 + 0.3 * seed) + seed * 40);
  // the hips sink a little and the chest leans in over a desk or a counter
  const lean = p.role === "engineer" || p.role === "operator" ? 0.16 : p.role === "bartender" && !walking ? 0.06 : p.role === "regular" ? 0.05 : 0;
  at(sway, B.pelvis, 0, out.pelvis);
  at(sway * 1.5, B.neck - lean * 0.15, lean, out.neck);
  at(sway * 1.6, B.head - lean * 0.18 - nod * 0.4, lean + 0.02 + nod, out.head);
  // the face: toward the stage for the regulars and the techs, scanning the crowd for security, down at the desk
  let look = 0, down = 0;
  if (p.role === "security") look = 0.45 * Math.sin(t * 0.21 + seed * 17) + 0.15 * Math.sin(t * 0.53 + seed * 5);
  else if (p.role === "regular") look = -(p.turn ?? 0) * 0.5 + 0.35 * Math.sin(t * 0.07 + seed * 9);
  else if (p.role === "operator" || p.role === "engineer") down = 0.35 + 0.25 * Math.sin(t * 0.13 + seed * 11);
  out.face.set(Math.sin(yaw + look) * Math.cos(down), -Math.sin(down), Math.cos(yaw + look) * Math.cos(down));
  // the legs: standing (apart for security), or stepping as it walks
  const apart = p.role === "security" ? 0.17 : 0.11;
  for (const side of [1, -1] as const) {
    const swing = walking * Math.sin(stride + (side > 0 ? 0 : Math.PI)) * 0.16, lift = walking * Math.max(0, Math.sin(stride + (side > 0 ? 0 : Math.PI))) * 0.08;
    const hip = side > 0 ? out.hipR : out.hipL, knee = side > 0 ? out.kneeR : out.kneeL, ankle = side > 0 ? out.ankleR : out.ankleL, toe = side > 0 ? out.toeR : out.toeL;
    at(side * B.hip[0] + sway, B.hip[1], 0, hip);
    at(side * apart, B.knee + lift * 0.5, 0.03 + swing * 0.5 + lift * 0.4, knee);
    at(side * apart, B.ankle + lift, swing, ankle);
    at(side * apart, B.toe[0] + lift, swing + B.toe[1], toe);
  }
  // the arms
  for (const side of [1, -1] as const) {
    const sh = side > 0 ? out.shoulderR : out.shoulderL, el = side > 0 ? out.elbowR : out.elbowL, hand = side > 0 ? out.handR : out.handL;
    const sl = L.s.set(side * B.shoulder[0] + sway * 1.4, B.shoulder[1] - lean * 0.12, lean * 0.8);
    const hl = L.h, pole = L.pole.set(side, -0.6, -0.4);
    armTarget(p, ctx, side, walking, stride, turned, lean, hl, pole);
    const el0 = elbowOf(sl, hl, B.upper, B.fore, pole, L.e);
    at(sl.x, sl.y, sl.z, sh); at(el0.x, el0.y, el0.z, el); at(hl.x, hl.y, hl.z, hand);
  }
  return out;
}

/** Where one hand goes (the figure's frame, size 1; `pole` the way its elbow bends), by the figure's role. */
function armTarget(p: Staff, ctx: StaffContext, side: 1 | -1, walking: number, stride: number, turned: boolean, lean: number, h: Vector3, pole: Vector3): void {
  const B = BODY, t = ctx.t, seed = p.seed, k = p.size;
  // a hand at a height over the floor (m) as the frame's height
  const up = (y: number) => (y - p.y) / k;
  switch (p.role) {
    case "security":
    case "tech": {
      // arms folded across the chest (a shift of the weight now and then)
      h.set(-side * 0.09, 1.17 + (side > 0 ? 0.02 : 0), 0.17);
      pole.set(side, -0.25, 0.35);
      if (p.role === "tech" && Math.sin(t * 0.05 + seed * 30) > 0.6) { h.set(side * 0.2, 0.98, 0.06); pole.set(side, 0, -1); }   // hands on the hips
      return;
    }
    case "engineer":
    case "operator": {
      // hands on the desk; the engineer's riding a fader now and then; the operator playing the show
      // (the hand resting on the desk's top, a hand's width onto it, well within the arm's reach)
      const deskY = up(p.counter!.y) + B.r.hand, onto = Math.min(0.4, p.counter!.at / k - 0.12);
      h.set(side * 0.2 + 0.03 * Math.sin(t * 0.4 + seed * 7 + side), deskY, onto);
      pole.set(side, -0.7, -0.5);
      if (p.role === "engineer") { h.z += 0.05 * Math.sin(t * 0.31 + seed * 13 + side * 2); return; }
      const C = ctx.cues;
      // a tap: the next one's hand (one, then the other) lifts and presses on it
      const [, tn] = around(C.taps, t);
      if (tn < C.taps.length && (tn % 2 === 0 ? 1 : -1) === side) {
        const d = t - C.taps[tn];
        if (d > -PLAY.press) h.y += PLAY.lift * Math.sin((Math.PI * (d + PLAY.press)) / PLAY.press);
      }
      // a slam: both up, down on the drop; then the right fist in the air
      const [si, sn] = around(C.slams, t);
      const ds = sn < C.slams.length ? t - C.slams[sn] : -Infinity;
      if (ds > -PLAY.wind) h.y += PLAY.raise * Math.sin((Math.PI * (ds + PLAY.wind)) / PLAY.wind) ** 0.7;
      const da = si >= 0 ? t - C.slams[si] : Infinity;
      if (side > 0 && da >= PLAY.fist && da < PLAY.fist + PLAY.held + 0.4) {
        const w = smooth((da - PLAY.fist) / 0.25) * (1 - smooth((da - PLAY.fist - PLAY.held) / 0.4));
        h.lerp(FIST, w); pole.set(1, -0.2, 0.2);
      }
      return;
    }
    case "bartender": {
      if (walking > 0.5) { h.set(side * 0.24, 0.82, 0.08 * Math.sin(stride + (side > 0 ? Math.PI : 0))); pole.set(side * 0.3, 0, -1); return; }
      if (turned) { h.set(side * 0.22, up(p.y + 1.55) + 0.12 * Math.sin(t * 0.8 + side), 0.42); pole.set(side, -0.5, -0.4); return; }
      // hands on the counter, working: one moving
      h.set(side * 0.22 + (side > 0 ? 0.08 * Math.sin(t * 1.7 + seed * 9) : 0), up(p.counter!.y) + B.r.hand, Math.min(0.5, p.counter!.at / k));
      pole.set(side, -0.6, -0.4);
      return;
    }
    case "regular": {
      // a forearm on the counter (the arm on the counter's side: the counter lies (sin turn, cos turn) in the
      // figure's frame), a drink in the other hand, raised to the mouth now and then
      const turn = p.turn ?? 0, onCounter: 1 | -1 = Math.sin(turn) >= 0 ? 1 : -1, far = p.counter!.at / k + 0.06;
      if (side === onCounter) { h.set(Math.sin(turn) * far + side * 0.08, up(p.counter!.y) + 0.04, Math.cos(turn) * far); pole.set(side, -0.2, -0.6); return; }
      const sip = smooth((Math.sin(t * 0.09 + seed * 21) - 0.86) / 0.1);
      h.set(side * (0.14 - 0.08 * sip), 1.05 + 0.5 * sip, 0.2 + lean + 0.05 * sip);
      pole.set(side, -0.6, -0.2);
      return;
    }
  }
  h.set(side * 0.22, B.pelvis - 0.12, 0.02);
}

/** A bartender's walk along its stretch of the bar: stops of BAR.stop s at places along it, walking between at
 *  BAR.walk m/s, a stop facing the shelves at BAR.shelf of them; z now, how much it is walking (0..1, eased at
 *  either end), the stride's phase and whether it faces the shelves. Deterministic for its seed. */
export function barWalk(p: Staff, t: number): { z: number; walking: number; stride: number; shelf: boolean } {
  const [z0, z1] = p.span!, r = rng(Math.floor(p.seed * 1e6) + 17);
  // a loop of six stops (its length a fixed while: the walk repeats every loop)
  const stops: { z: number; dwell: number; shelf: boolean }[] = [];
  for (let i = 0; i < 6; i++) stops.push({ z: z0 + (z1 - z0) * r(), dwell: BAR.stop[0] + (BAR.stop[1] - BAR.stop[0]) * r(), shelf: r() < BAR.shelf });
  const legs = stops.map((s, i) => Math.abs(stops[(i + 1) % stops.length].z - s.z) / BAR.walk);
  const loop = stops.reduce((a, s, i) => a + s.dwell + legs[i], 0);
  let u = ((t % loop) + loop) % loop;
  for (let i = 0; i < stops.length; i++) {
    const s = stops[i], n = stops[(i + 1) % stops.length];
    if (u < s.dwell) return { z: s.z, walking: 0, stride: 0, shelf: s.shelf && u > 0.6 && u < s.dwell - 0.6 };
    u -= s.dwell;
    if (u < legs[i]) {
      const x = u / Math.max(1e-6, legs[i]), z = s.z + (n.z - s.z) * smooth(x), dist = Math.abs(n.z - s.z) * smooth(x);
      return { z, walking: Math.min(1, Math.min(u, legs[i] - u) / 0.3), stride: (Math.PI * dist) / BAR.step, shelf: false };
    }
    u -= legs[i];
  }
  return { z: stops[0].z, walking: 0, stride: 0, shelf: false };
}

// ---------------------------------------------------------------------------------------------------------------
// As drawn.

const UPY = new Vector3(0, 1, 0), QT = new Quaternion(), SC = new Vector3(), M = new Matrix4(), D = new Vector3(), MID = new Vector3(), HAIR = new Vector3(), BELLY = new Vector3();
/** A limb's matrix (the unit cylinder, its axis along y from -0.5 to 0.5, radius 1) from a to b at radius r. */
export function limbMatrix(a: Vector3, b: Vector3, r: number, out: Float32Array, at: number): void {
  D.subVectors(b, a);
  const l = Math.max(1e-4, D.length());
  QT.setFromUnitVectors(UPY, D.divideScalar(l));
  M.compose(MID.addVectors(a, b).multiplyScalar(0.5), QT, SC.set(r, l, r));
  M.toArray(out, at);
}
/** A joint's matrix (the unit sphere) at p, radius r. */
export function jointMatrix(p: Vector3, r: number, out: Float32Array, at: number): void {
  M.makeScale(r, r, r).setPosition(p);
  M.toArray(out, at);
}
/** Write a posed figure's limbs (LIMBS) and joints (JOINTS) into the meshes' matrices at its place (figure i). */
export function staffMatrices(p: Staff, j: Joints, limbs: Float32Array, joints: Float32Array, i: number): void {
  const r = BODY.r, k = p.size, li = i * LIMBS.length * 16, ji = i * JOINTS.length * 16;
  HAIR.copy(j.head).addScaledVector(j.face, -0.015 * k); HAIR.y += 0.02 * k;
  BELLY.copy(j.pelvis); BELLY.y += 0.06 * k;
  const limb: [Vector3, Vector3, number][] = [[j.pelvis, j.neck, r.torso], [j.neck, j.head, r.neck], [j.shoulderR, j.elbowR, r.upper], [j.elbowR, j.handR, r.fore], [j.shoulderL, j.elbowL, r.upper], [j.elbowL, j.handL, r.fore], [j.hipR, j.kneeR, r.thigh], [j.kneeR, j.ankleR, r.shin], [j.ankleR, j.toeR, r.foot], [j.hipL, j.kneeL, r.thigh], [j.kneeL, j.ankleL, r.shin], [j.ankleL, j.toeL, r.foot]];
  limb.forEach(([a, b, rr], q) => limbMatrix(a, b, rr * k, limbs, li + q * 16));
  const joint: [Vector3, number][] = [[BELLY, r.belly], [j.head, r.head], [HAIR, r.hair], [j.shoulderR, r.shoulder], [j.shoulderL, r.shoulder], [j.elbowR, r.elbow], [j.elbowL, r.elbow], [j.handR, r.hand], [j.handL, r.hand], [j.kneeR, r.knee], [j.kneeL, r.knee]];
  joint.forEach(([pp, rr], q) => jointMatrix(pp, rr * k, joints, ji + q * 16));
}
/** How many capsules a figure stops the beams with (staffBodies). */
export const STAFF_CAPSULES = 10;
/** A figure's body as the beams meet it (band-solids.ts Bodies): its torso, its head, each arm's two bones and each
 *  leg's, as capsules round the limbs drawn (staffMatrices; the torso as wide as the belly, the head with its hair), the
 *  neck and the feet left out (inside the torso and the head; on the floor). Writes `caps` (STAFF_CAPSULES long). */
export function staffBodies(p: Staff, j: Joints, caps: Capsule[]): void {
  const r = BODY.r, k = p.size;
  const set = (c: Capsule, a: Vector3, b: Vector3, rr: number) => { c.a[0] = a.x; c.a[1] = a.y; c.a[2] = a.z; c.b[0] = b.x; c.b[1] = b.y; c.b[2] = b.z; c.r = rr * k; };
  set(caps[0], j.pelvis, j.neck, r.belly);
  set(caps[1], j.head, j.head, r.hair);
  set(caps[2], j.shoulderR, j.elbowR, r.upper); set(caps[3], j.elbowR, j.handR, r.fore);
  set(caps[4], j.shoulderL, j.elbowL, r.upper); set(caps[5], j.elbowL, j.handL, r.fore);
  set(caps[6], j.hipR, j.kneeR, r.thigh); set(caps[7], j.kneeR, j.ankleR, r.shin);
  set(caps[8], j.hipL, j.kneeL, r.thigh); set(caps[9], j.kneeL, j.ankleL, r.shin);
}
/** Each limb's and joint's colour (LIMBS, JOINTS order): the shirt, the skin, the trousers, the shoes, the hair. */
export function staffColours(p: Staff): { limbs: Rgb[]; joints: Rgb[] } {
  const c = p.colours;
  return {
    limbs: [c.shirt, c.skin, c.shirt, c.skin, c.shirt, c.skin, c.pants, c.pants, c.shoe, c.pants, c.pants, c.shoe],
    joints: [c.shirt, c.skin, c.hair, c.shirt, c.shirt, c.skin, c.skin, c.skin, c.skin, c.pants, c.pants],
  };
}
