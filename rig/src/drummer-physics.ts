// The drummer's body as a physical thing (the owner, 2026-11-16: "do you think you can build a whole physics movement
// model that is actually kind of like how someone would move to play drums? (and even have increased range and velocity
// for songs that are louder or faster)"; offered a body simulated under the planned strokes: "yeah, lets do it").
//
// The plan (src/drummer.ts `poseAt`) still says where every joint means to be and when each stick and each foot lands;
// here the body is point masses at its joints (the chest, the neck, the head, the shoulders, the elbows, the hands, the
// sticks' tips, the knees, the ankles, the toes: a seated drummer's share of 75 kg), held together by rigid bones and
// pulled toward the plan by muscles: soft pulls, each with its own stiffness and damping, so a part lags, carries on
// and settles as a body does. The pulls that matter:
//   - an end (a stick's tip) is pulled hard only over the last moments before its hit, and pinned on the hit, so the
//     timing the owner liked holds; then it flies free for a moment (PHYS.free: the stick off the head it struck, its
//     speed into it turned round by the piece's `bounce`) and the pull eases back in, the hand catching the stick (the
//     owner, of the first cut: "the snare hits at the right time, but the bounce is off and it feels stiff and
//     pulled");
//   - the hand is loose (no harder into a hit), so the stick pivots and slides in it and moves ahead of it ("i think we can have the
//     sticks move a little faster if they can rotate in the hand slightly, as a real drummer does");
//   - the elbow is pulled toward where the plan has it a little later (PHYS.whip, longer in a harder passage): the
//     elbow leads and the forearm and the stick follow, a whip;
//   - the legs lift before a kick and drive into it ("the legs are completely stiff, we should add a leg bounce when
//     they kick"), each foot planted on its pedal: the toe is where the plan has the footboard, the heel lifts about
//     it and comes down no lower than the pedal's heel plate, and the ankle and the knee settle onto the plan as the
//     arms do (the owner, 2026-11-18: "the drummers feet still have that 'too much bounce' effect, like a spring": the
//     toe was a mass of its own, flung off the footboard by the heel's lift along the foot's bone and sent up again by
//     a pedal spring on every kick; over 30 s of Sk8er Boi it rose and fell 15.8 times a second against the plan's
//     4.5, through 16 cm against the footboard's 4);
//   - the chest, the neck and the head follow the plan's lean, nod and head-bang on their own springs, taking the
//     recoil of the arms and the legs.
// A position-based solver (the kind games use for ragdolls): PHYS.rate small steps a second, each moving the masses
// under gravity and their momentum, then the muscles, the bones and the drum heads correcting their positions, then
// their velocities from where they ended up.
import { poseAt, KIT, BODY, v3, type Plan, type Pose, type V3, type Hand, type Piece } from "./drummer";

export const PHYS = {
  /** steps a second */
  rate: 480,
  g: 9.81,
  /** kilograms at each joint (the limb's share lumped where it moves) */
  mass: { chest: 18, neck: 2, head: 5.5, shoulder: 2, elbow: 2.2, hand: 1.2, tip: 0.03, knee: 5, ankle: 2, toe: 0.5 },
  /** how stiff each muscle is, as the natural frequency (Hz) of the mass on it */
  hz: { chest: 2.2, neck: 3, head: 3.5, shoulder: 3, elbow: 2.4, hand: 6, tip: 10, knee: 2.4, ankle: 5, toe: 10 },
  /** damping, 1/s, of each mass's velocity */
  damp: { chest: 7, neck: 8, head: 8, shoulder: 8, elbow: 5, hand: 7, tip: 4, knee: 5, ankle: 7, toe: 6 },
  /** each muscle's own damping, as a fraction of critical, on how the mass moves against where the plan is going: it
   *  settles onto the plan rather than ringing round it (the owner, 2026-11-16: "after striking with a stick and
   *  getting the bounce, the arms sort of like... jitter to a stop. it makes the playing look like there's a quiver
   *  through it"; the hand had turned 2.5 times as often as the plan, still 1 cm off and swinging 0.4 s after a lone
   *  hit). Not on an end flying free off a hit (its bounce), easing in as its pull does. */
  settle: { chest: 0, neck: 0, head: 0, shoulder: 0.7, elbow: 0.7, hand: 0.7, tip: 0.7, knee: 0.7, ankle: 0.7, toe: 0 } as Record<string, number>,
  /** seconds before a hit over which an end's pull goes hard: `hard`, and `perMetre` more for each metre a stick travels
   *  from the hand's last hit, up to `most` (a reach from the hi-hat to the crash in 0.18 s came in 4 cm short on the
   *  plain 30 ms) */
  hard: 0.03, perMetre: 0.15, most: 0.08,
  /** after a hit an end flies free for `free` seconds (or `gap` of the time to its next hit, if less), its pull softened
   *  by `loose`, easing back over the last third */
  free: 0.07, gap: 0.4, loose: 0.03,
  /** the elbow's lead (seconds): at intensity 0, and what full intensity adds */
  whip: [0.02, 0.05] as [number, number],
  /** how much of a tip's speed into a piece comes back out of it */
  bounce: { snare: 0.6, tom1: 0.5, tom2: 0.5, floor: 0.45, hihat: 0.3, crash: 0.2, ride: 0.35 } as Record<Piece, number>,
  /** the heel comes down no lower than this under where it rests on the pedal's heel plate (metres) */
  heel: 0.004,
  /** the fastest (m/s) a stick's tip or a foot moves: a reach it cannot make lands a few milliseconds late rather than
   *  snapping there (a hi-hat to the crash in a tenth of a second hit 58 m/s) */
  top: 18,
  /** the closest a hand comes to its shoulder (the elbow folds no further) */
  fold: 0.2,
  /** how far (metres) a stick may slide through the hand either way of its length, as it does in a loose grip */
  slide: 0.025,
  /** seconds simulated before the time asked for, where the body starts afresh (a seek) */
  warm: 0.6,
};

type Part = keyof typeof PHYS.mass;
const NAMES = ["pelvis", "chest", "neck", "head", "shoulderR", "shoulderL", "elbowR", "elbowL", "handR", "handL", "tipR", "tipL",
  "hipR", "hipL", "kneeR", "kneeL", "ankleR", "ankleL", "toeR", "toeL"] as const;
type Name = (typeof NAMES)[number];
const PART: Record<Name, Part | null> = {
  pelvis: null, chest: "chest", neck: "neck", head: "head", shoulderR: "shoulder", shoulderL: "shoulder", elbowR: "elbow", elbowL: "elbow",
  handR: "hand", handL: "hand", tipR: "tip", tipL: "tip", hipR: null, hipL: null, kneeR: "knee", kneeL: "knee", ankleR: "ankle", ankleL: "ankle", toeR: "toe", toeL: "toe",
};
const IX = Object.fromEntries(NAMES.map((n, i) => [n, i])) as Record<Name, number>;
const H: Record<Hand, "R" | "L"> = { right: "R", left: "L" };

const chestOf = (pelvis: V3, neck: V3): V3 => v3.add(v3.mix(pelvis, neck, 0.55), [0, 0, 0.02]);

/** Where the plan puts each joint at t (the elbows at t plus the whip's lead). */
function targetsAt(plan: Plan, t: number): { p: Pose; at: V3[] } {
  const p = poseAt(plan, t);
  const lead = PHYS.whip[0] + PHYS.whip[1] * p.intensity;
  const q = poseAt(plan, t + lead);
  const at: V3[] = new Array(NAMES.length);
  at[IX.pelvis] = p.pelvis; at[IX.chest] = chestOf(p.pelvis, p.neck); at[IX.neck] = p.neck; at[IX.head] = p.head;
  for (const h of ["right", "left"] as Hand[]) {
    const s = H[h], a = p.arm[h], l = p.leg[h];
    at[IX[`shoulder${s}`]] = a.shoulder; at[IX[`elbow${s}`]] = q.arm[h].elbow; at[IX[`hand${s}`]] = a.hand; at[IX[`tip${s}`]] = a.tip;
    at[IX[`hip${s}`]] = l.hip; at[IX[`knee${s}`]] = l.knee; at[IX[`ankle${s}`]] = l.ankle; at[IX[`toe${s}`]] = l.toe;
  }
  return { p, at };
}

/** An end's hits around t: the last at or before it and the next after it, from times in order. */
function around<T extends { t: number }>(hits: readonly T[], t: number): { prev?: T; next?: T } {
  let lo = 0, hi = hits.length;
  while (lo < hi) { const m = (lo + hi) >> 1; if (hits[m].t <= t) lo = m + 1; else hi = m; }
  return { prev: hits[lo - 1], next: hits[lo] };
}

/** How an end's muscle is softened at t (`soft`: its compliance times this; 1 its own, toward 0 hard into a hit, 1 /
 *  PHYS.loose flying free after one, easing back), and whether t is the hit itself (within half a step). `window`: the
 *  hard pull's length before the next hit. */
function endPull(prev: { t: number } | undefined, next: { t: number } | undefined, t: number, h: number, window: number): { soft: number; on: boolean; justHit: boolean } {
  if (next && next.t - t < h / 2) return { soft: 0, on: true, justHit: false };
  if (prev && t - prev.t < h / 2) return { soft: 0, on: true, justHit: true };
  if (next && next.t - t < window) { const u = (next.t - t) / window; return { soft: u * u * u, on: false, justHit: false }; }
  if (prev) {
    const free = Math.min(PHYS.free, PHYS.gap * ((next?.t ?? Infinity) - prev.t)), age = t - prev.t;
    if (age < free) { const back = Math.max(0, (age - free * 2 / 3) / (free / 3)); return { soft: 1 / (PHYS.loose + (1 - PHYS.loose) * back * back), on: false, justHit: false }; }
  }
  return { soft: 1, on: false, justHit: false };
}

export class Body {
  private x: V3[] = [];
  private v: V3[] = [];
  private t: number | undefined;
  /** where the plan had each mass at the last step (the plan's own speed, for PHYS.settle) */
  private was: V3[] | undefined;
  private bones: [number, number, number][] = [];
  private w: number[];
  /** each ankle and the lowest it goes: where it rests with the heel on its pedal's plate, less PHYS.heel */
  private readonly heels: [number, number][];
  constructor(private plan: Plan) {
    // (a toe is where the plan has its footboard: the foot planted on the pedal, no mass of its own)
    this.w = NAMES.map((n) => { const part = PART[n]; return part && part !== "toe" ? 1 / PHYS.mass[part] : 0; });
    // the bones, at the body's own measure: the torso from the rest pose, the limbs and the sticks from BODY
    const chest = chestOf(BODY.pelvis, BODY.neck), len = (a: V3, b: V3) => v3.len(v3.sub(a, b));
    const sh = BODY.shoulder, rest = poseAt({ ...plan, strikes: { right: [], left: [] }, kicks: [], hatFoot: [], backbeat: [], byPiece: {}, feel: undefined } as Plan, 0);
    this.bones = [
      [IX.pelvis, IX.chest, len(BODY.pelvis, chest)], [IX.chest, IX.neck, len(chest, BODY.neck)], [IX.neck, IX.head, len(BODY.neck, BODY.head)],
      [IX.chest, IX.shoulderR, len(chest, sh.right)], [IX.chest, IX.shoulderL, len(chest, sh.left)],
      [IX.neck, IX.shoulderR, len(BODY.neck, sh.right)], [IX.neck, IX.shoulderL, len(BODY.neck, sh.left)], [IX.shoulderR, IX.shoulderL, len(sh.right, sh.left)],
      [IX.shoulderR, IX.elbowR, BODY.upper], [IX.elbowR, IX.handR, BODY.fore],
      [IX.shoulderL, IX.elbowL, BODY.upper], [IX.elbowL, IX.handL, BODY.fore],
      [IX.hipR, IX.kneeR, BODY.thigh], [IX.kneeR, IX.ankleR, BODY.shin], [IX.ankleR, IX.toeR, len(rest.leg.right.ankle, rest.leg.right.toe)],
      [IX.hipL, IX.kneeL, BODY.thigh], [IX.kneeL, IX.ankleL, BODY.shin], [IX.ankleL, IX.toeL, len(rest.leg.left.ankle, rest.leg.left.toe)],
    ];
    this.heels = [[IX.ankleR, rest.leg.right.ankle[1] - PHYS.heel], [IX.ankleL, rest.leg.left.ankle[1] - PHYS.heel]];
  }

  /** Starts the body afresh at t: still at where the plan was PHYS.warm seconds before, then lived up to t. */
  reset(t: number): void {
    const t0 = t - PHYS.warm;
    this.x = targetsAt(this.plan, t0).at.map((p) => [...p] as V3);
    this.was = this.x.map((p) => [...p] as V3);
    this.v = this.x.map(() => [0, 0, 0] as V3);
    this.t = t0;
    this.advance(t);
  }

  /** The body at t: it lives on from where it was (a jump back, or ahead by more than a quarter second, starts it afresh). */
  at(t: number): Pose {
    if (this.t === undefined || t < this.t - 1e-6 || t - this.t > 0.25) this.reset(t);
    else this.advance(t);
    return this.pose(t);
  }

  private advance(t: number): void {
    const dt = t - (this.t ?? t);
    if (dt <= 0) { this.t = t; return; }
    const n = Math.max(1, Math.ceil(dt * PHYS.rate)), h = dt / n;
    for (let k = 1; k <= n; k++) this.step(this.t! + h * k, h);
    this.t = t;
  }

  private step(t: number, h: number): void {
    const { at } = targetsAt(this.plan, t);
    const x = this.x, v = this.v, w = this.w;
    const before = v.map((u) => [...u] as V3);
    const prev = x.map((p) => [...p] as V3);
    // momentum and gravity
    for (let i = 0; i < x.length; i++) {
      if (!w[i]) { x[i] = [...at[i]] as V3; continue; }
      v[i][1] -= PHYS.g * h;
      for (let k = 0; k < 3; k++) x[i][k] += v[i][k] * h;
    }
    // the ends: each stick's tip by its hand's strikes
    const ends: Partial<Record<number, { pull: ReturnType<typeof endPull>; piece?: Piece }>> = {};
    for (const hand of ["right", "left"] as Hand[]) {
      const { prev: a, next: b } = around(this.plan.strikes[hand], t);
      const travel = a && b ? v3.len(v3.sub(KIT[b.piece].at, KIT[a.piece].at)) : 0;
      const window = Math.min(PHYS.most, PHYS.hard + PHYS.perMetre * travel);
      const pull = endPull(a, b, t, h, window);
      ends[IX[`tip${H[hand]}`]] = { pull, piece: pull.on ? (pull.justHit ? a?.piece : b?.piece) : (b && b.t - t < 0.06 ? b.piece : a && t - a.t < 0.06 ? a.piece : undefined) };
    }
    // the muscles: each mass pulled toward the plan, as stiff as its part; an end as its pull says
    for (let i = 0; i < x.length; i++) {
      const part = PART[NAMES[i]];
      if (!part) continue;
      const omega = 2 * Math.PI * PHYS.hz[part];
      let alpha = 1 / (PHYS.mass[part] * omega * omega);
      const end = ends[i];
      if (end) { if (end.pull.on) continue; alpha *= end.pull.soft; }
      const d = v3.sub(x[i], at[i]), c = v3.len(d);
      if (c < 1e-9) continue;
      const lambda = -c / (w[i] + alpha / (h * h));
      x[i] = v3.add(x[i], v3.mul(d, (w[i] * lambda) / c));
    }
    // the bones, rigid; the elbows fold no further than PHYS.fold; a heel no lower than its pedal's heel plate
    for (let it = 0; it < 4; it++) {
      for (const [i, j, L] of this.bones) this.keep(i, j, L, L);
      this.sticks();
      this.keep(IX.shoulderR, IX.handR, PHYS.fold, Infinity); this.keep(IX.shoulderL, IX.handL, PHYS.fold, Infinity);
      for (const [i, floor] of this.heels) if (x[i][1] < floor) x[i][1] = floor;
    }
    // the drum heads: a tip near a hit stays on the drummer's side of the head it strikes; on a hit the end is on its mark
    const struck: (V3 | null)[] = x.map(() => null);
    for (const [key, end] of Object.entries(ends)) {
      const i = Number(key);
      if (!end) continue;
      if (end.piece) {
        const pc = KIT[end.piece], n: V3 = [0, Math.cos(pc.tilt), -Math.sin(pc.tilt)];
        const rel = v3.sub(x[i], pc.at), depth = v3.dot(rel, n);
        const off = v3.len(v3.sub(rel, v3.mul(n, depth)));
        if (depth < 0 && off < pc.r + 0.05) { x[i] = v3.sub(x[i], v3.mul(n, depth)); struck[i] = n; }
      }
      if (end.pull.on) { x[i] = [...at[i]] as V3; struck[i] ??= [0, 0, 0]; }
    }
    // the limb gives to an end the head stopped or the hit pinned: the bones again, those ends held where they are (the
    // limb moved, not sped up: what this moves it moves its last place by too, so no speed comes of it)
    if (struck.some(Boolean)) {
      const held = w.slice(), was = x.map((p) => [...p] as V3);
      struck.forEach((s, i) => { if (s) w[i] = 0; });
      for (let it = 0; it < 8; it++) { for (const [i, j, L] of this.bones) this.keep(i, j, L, L); this.sticks(); for (const [i, floor] of this.heels) if (x[i][1] < floor) x[i][1] = floor; }
      held.forEach((m, i) => { w[i] = m; });
      for (let i = 0; i < x.length; i++) if (!struck[i]) prev[i] = v3.add(prev[i], v3.sub(x[i], was[i]));
    }
    // an end moves no faster than PHYS.top
    for (const key of Object.keys(ends)) {
      const i = Number(key), d = v3.sub(x[i], prev[i]), l = v3.len(d);
      if (l > PHYS.top * h) x[i] = v3.add(prev[i], v3.mul(d, (PHYS.top * h) / l));
    }
    // the velocities from where they ended up, damped; a tip that struck a head bounces off it
    for (let i = 0; i < x.length; i++) {
      if (!w[i]) { v[i] = [0, 0, 0]; continue; }
      const part = PART[NAMES[i]]!;
      const damp = Math.exp(-PHYS.damp[part] * h);
      v[i] = v3.mul(v3.sub(x[i], prev[i]), damp / h);
      const end = ends[i], n = struck[i];
      // the muscle's own damping: the mass's speed against the plan's eased away (none on an end flying free)
      const zeta = PHYS.settle[part] ?? 0;
      if (zeta && this.was && !end?.pull.on) {
        let go = v3.mul(v3.sub(at[i], this.was[i]), 1 / h);
        const fast = v3.len(go);
        if (fast > PHYS.top) go = v3.mul(go, PHYS.top / fast);
        const ease = end ? Math.min(1, 1 / end.pull.soft) : 1;
        const keep = Math.exp(-2 * zeta * 2 * Math.PI * PHYS.hz[part] * ease * h);
        v[i] = v3.add(go, v3.mul(v3.sub(v[i], go), keep));
      }
      if (end?.piece && n && v3.len(n) > 0) {
        const into = v3.dot(before[i], n), now = v3.dot(v[i], n);
        if (into < 0) v[i] = v3.add(v[i], v3.mul(n, -now - PHYS.bounce[end.piece] * into));
      }
    }
    this.was = at.map((p) => [...p] as V3);
  }

  /** The sticks: each tip within PHYS.slide of a stick's length from its hand (the stick sliding in the grip). */
  private sticks(): void {
    this.keep(IX.handR, IX.tipR, BODY.stick - PHYS.slide, BODY.stick + PHYS.slide);
    this.keep(IX.handL, IX.tipL, BODY.stick - PHYS.slide, BODY.stick + PHYS.slide);
  }

  /** Two masses at a distance between `lo` and `hi` (the lighter moves more). */
  private keep(i: number, j: number, lo: number, hi: number): void {
    const x = this.x, w = this.w;
    const d = v3.sub(x[i], x[j]), l = v3.len(d);
    if (l < 1e-9 || (l >= lo && l <= hi)) return;
    const target = l < lo ? lo : hi, ws = w[i] + w[j];
    if (!ws) return;
    const corr = v3.mul(d, (l - target) / l / ws);
    x[i] = v3.sub(x[i], v3.mul(corr, w[i]));
    x[j] = v3.add(x[j], v3.mul(corr, w[j]));
  }

  /** The pose at t: the plan's, the body where the masses are. */
  private pose(t: number): Pose {
    const p = poseAt(this.plan, t), x = this.x;
    const arm = {} as Pose["arm"], leg = {} as Pose["leg"];
    for (const h of ["right", "left"] as Hand[]) {
      const s = H[h], hand = x[IX[`hand${s}`]], tip = x[IX[`tip${s}`]];
      arm[h] = { ...p.arm[h], shoulder: x[IX[`shoulder${s}`]], elbow: x[IX[`elbow${s}`]], hand, tip, dir: v3.norm(v3.sub(tip, hand)) };
      leg[h] = { hip: x[IX[`hip${s}`]], knee: x[IX[`knee${s}`]], ankle: x[IX[`ankle${s}`]], toe: x[IX[`toe${s}`]] };
    }
    return { ...p, neck: x[IX.neck], head: x[IX.head], arm, leg, chest: x[IX.chest] } as Pose & { chest: V3 };
  }

  /** (for the tests) every mass's speed, by name */
  speeds(): number[] { return this.v.map((u) => v3.len(u)); }
  speedOf(name: Name): number { return v3.len(this.v[IX[name]]); }
  velocityOf(name: Name): V3 { return [...this.v[IX[name]]] as V3; }
}
