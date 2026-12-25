// A drummer who plays the song's kit (the owner, 2026-11-16, of performers on the stage: "we don't need to look like
// they're actually playing the drums (though if we could make that look good, that would be awesome. maybe we could do
// that as a test with just a focus on the drummer in a separate spike to try it out)"; and "i'm thinking we do the
// drummer spike first? rather than building one version and then redoing it? pick a song with a prominent drum kit
// part to play along with").
//
// The motion, without a renderer (rig/drummer.html draws it, src/drummer-page.ts): the map's kit lanes (kick, snare,
// hihat, toms, cymbals: [time, velocity]) become strikes, each given a piece of the kit and a hand; each hand's stick
// tip travels from the piece it struck to the next, lifting after the hit and accelerating down so it lands exactly on
// the next (the lift by the stroke's velocity, held under what the gap allows). The stick is held nearly flat, pointing
// from the hand toward the drum and in toward the kit's middle (the two sticks a V), and a stroke is mostly the wrist
// turning it up about the hand, the forearm carrying a third of the lift (the owner, of the first cut: "the angle he's
// holding the snare stick, when it goes down, the angle is the wrong way"); the arm reaches the grip from the shoulder;
// the right foot works the kick pedal, the left the hi-hat's on one hit in four; the head nods on the backbeat; a struck cymbal
// sways. The weight (`Weight`): the elbows, the shoulders, the torso and the head carry momentum, a spring and a damper
// each, while the hands keep the playing's path ("we'll want to figure out momentum to his arms too so they feel like
// they have weight").
//
// Drummer-local coordinates, metres: the drummer sits facing +z (the audience), y up, so the drummer's right hand is at
// -x. A right-handed kit: hi-hat and crash on the left (+x), floor tom and ride on the right (-x). The snare sits between
// the knees, the toms high over the kick; every drum's head is turned toward the drummer by its `tilt` (radians: the
// owner, "the toms are angled the wrong way, they should be higher and a little back and angled towards the drummer.
// his knees should be wider and the snare between them, angled slightly towards him").

export type V3 = [number, number, number];
export type Hand = "right" | "left";
export type Piece = "snare" | "hihat" | "tom1" | "tom2" | "floor" | "crash" | "ride";

/** Each piece: where the stick tip lands (`at`; a cymbal's own centre is `body`), its size, how far its head turns
 *  toward the drummer (`tilt`), how the stick meets it (`hold`: radians, the tip above the hand where positive) and
 *  how much of a stroke's lift the forearm carries (`arm`; the wrist and the stick's play in the hand the rest). A
 *  crash is struck at its near edge with the stick a little up and loose in the hand, so the arm stays low (the owner,
 *  2026-11-16: "the cymbal hand should hold the stick a little looser too, he wouldn't raise it so high to poke down at
 *  the crash"); the ride on its bow, the hi-hat near its edge, the drums on their heads with the stick tipped down. */
export const KIT: Record<Piece, { at: V3; body?: V3; r: number; tilt: number; hold: number; arm: number; cymbal?: boolean }> = {
  snare: { at: [0.04, 0.66, 0.3], r: 0.18, tilt: 0.12, hold: -0.2, arm: 0.25 },
  hihat: { at: [0.33, 0.985, 0.21], body: [0.46, 0.98, 0.26], r: 0.18, tilt: 0, hold: -0.1, arm: 0.2, cymbal: true },
  tom1: { at: [0.17, 0.95, 0.44], r: 0.13, tilt: 0.38, hold: -0.15, arm: 0.25 },
  tom2: { at: [-0.14, 0.95, 0.44], r: 0.14, tilt: 0.38, hold: -0.15, arm: 0.25 },
  floor: { at: [-0.48, 0.66, 0.28], r: 0.2, tilt: 0.08, hold: -0.2, arm: 0.25 },
  crash: { at: [0.37, 1.315, 0.32], body: [0.52, 1.34, 0.46], r: 0.23, tilt: 0.12, hold: 0.15, arm: 0.1, cymbal: true },
  ride: { at: [-0.54, 1.13, 0.32], body: [-0.62, 1.14, 0.42], r: 0.26, tilt: 0.1, hold: -0.05, arm: 0.18, cymbal: true },
};
/** The kick: its batter head faces the drummer; the pedal under the right foot. */
export const KICK = { at: [-0.04, 0.3, 0.62] as V3, r: 0.28, pedal: [-0.14, 0.04, 0.36] as V3 };
export const HIHAT_PEDAL: V3 = [0.4, 0.04, 0.3];

/** The body: a seated drummer's joints at rest, its bones' lengths, and the way each knee bends (out round the snare). */
export const BODY = {
  pelvis: [0, 0.6, -0.14] as V3, neck: [0, 1.4, -0.08] as V3, head: [0, 1.6, -0.04] as V3,
  shoulder: { right: [-0.21, 1.36, -0.06] as V3, left: [0.21, 1.36, -0.06] as V3 },
  hip: { right: [-0.17, 0.6, -0.1] as V3, left: [0.17, 0.6, -0.1] as V3 },
  knee: { right: [-1, 0.25, 0.8] as V3, left: [1, 0.25, 0.8] as V3 },
  upper: 0.32, fore: 0.33, stick: 0.4, thigh: 0.44, shin: 0.44,
};

/** How a stick is held: from the hand toward the piece, horizontally from the hand's `home` (x, z) so the two sticks
 *  make a V; at rest tipped `hold` radians and the forearm carrying `arm` of a lift (each piece has its own: KIT). */
export const STICK = { hold: -0.15, arm: 0.25, home: { right: [-0.26, -0.02] as [number, number], left: [0.26, -0.02] as [number, number] } };

/** The strokes: a hand strikes no sooner than `gap` after its last; the lift above a piece is `lift` + `speed` times the
 *  velocity metres, and no more than `perSecond` metres a second of the time before the stroke (a fast roll stays
 *  low); a hand with nothing to play for `idle` seconds rests above its piece at `rest` metres. A tom run is the toms
 *  within `fill` seconds of each other, played around the kit high to low. A stroke rises over the first `rise` of the
 *  gap, hangs, and comes down over the last `fall`, its height going as 1 - w^`snap` (the owner, 2026-11-16: "it feels
 *  like the snare hit goes down slower than it comes back up. i think the strike should be a little quicker"). */
export const STROKE = { gap: 0.06, lift: 0.05, speed: 0.24, perSecond: 0.6, idle: 1.2, rest: 0.12, fill: 0.5, rise: 0.3, fall: 0.25, snap: 2.5 };

export interface Strike { t: number; piece: Piece; hand: Hand; vel: number }
export interface Lanes { kick?: [number, number][]; snare?: [number, number][]; hihat?: [number, number][]; toms?: [number, number][]; cymbals?: [number, number][] }

/** A crash within this many seconds after a hi-hat hit is the left hand's (the right is still on the hi-hat). */
export const CRASH_LEFT = 0.15;

/** A machine-gun run, for the hands to take turns on: so many hits a second and more, so many hits at the least. */
export const ALTERNATE = { rate: 6, least: 6 };

/** The strikes the hands play, each with its piece and its hand, and the kicks. Cymbals first (a crash takes the right
 *  hand from the hi-hat it lands on), the snare to the left hand, a tom run alternating from the right, the hi-hat to
 *  the right; a hit goes to the other hand where its own struck within STROKE.gap, and is left out where both did. */
export function strikesOf(lanes: Lanes): { strikes: Strike[]; kicks: [number, number][]; hats: [number, number][]; left: number } {
  const out: Strike[] = [];
  const last: Record<Hand, number[]> = { right: [], left: [] };
  const free = (h: Hand, t: number) => !last[h].some((x) => Math.abs(x - t) < STROKE.gap);
  const take = (t: number, piece: Piece, vel: number, prefer: Hand): boolean => {
    for (const h of [prefer, prefer === "right" ? "left" : "right"] as Hand[]) if (free(h, t)) { last[h].push(t); out.push({ t, piece, hand: h, vel }); return true; }
    return false;
  };
  let left = 0;
  const sorted = (xs?: [number, number][]) => [...(xs ?? [])].filter((e) => Number.isFinite(e[0])).sort((a, b) => a[0] - b[0]);
  // a machine-gun run: the snare and the toms at ALTERNATE.rate hits a second and more, ALTERNATE.least hits at the
  // least, no hi-hat or cymbal under it: the hands take turns from the right (the owner: "if there is machine gun snares
  // or toms with no cymbals, it would be cool to do it with both hands alternating")
  const turn = new Map<number, Hand>();
  {
    const run = [...sorted(lanes.snare), ...sorted(lanes.toms)].map((e) => e[0]).sort((a, c) => a - c);
    const over = [...sorted(lanes.hihat), ...sorted(lanes.cymbals)].map((e) => e[0]);
    for (let a = 0; a < run.length; ) {
      let z = a;
      while (z + 1 < run.length && run[z + 1] - run[z] <= 1 / ALTERNATE.rate) z++;
      if (z - a + 1 >= ALTERNATE.least && !over.some((o) => o >= run[a] - 0.05 && o <= run[z] + 0.05)) for (let k = a; k <= z; k++) turn.set(run[k], (k - a) % 2 ? "left" : "right");
      a = z + 1;
    }
  }
  // a crash takes the right hand (off the hi-hat it lands on), but the left where the right has just played the hi-hat
  // (a reach from it to the crash in a tenth of a second is the left hand's: the crash is on the left)
  const hats = sorted(lanes.hihat).map((e) => e[0]);
  for (const [t, v] of sorted(lanes.cymbals)) {
    const justHat = hats.some((x) => t - x > 0.03 && t - x < CRASH_LEFT);
    if (!take(t, "crash", v, justHat ? "left" : "right")) left++;
  }
  for (const [t, v] of sorted(lanes.snare)) if (!take(t, "snare", v, turn.get(t) ?? "left")) left++;
  // a tom run: high to low around the kit, the hands taking turns from the right
  const toms = sorted(lanes.toms);
  for (let a = 0; a < toms.length; ) {
    let z = a;
    while (z + 1 < toms.length && toms[z + 1][0] - toms[z][0] < STROKE.fill) z++;
    const n = z - a + 1;
    for (let k = 0; k < n; k++) {
      const where = n === 1 ? 0.5 : k / (n - 1);
      const piece: Piece = n === 1 ? "tom1" : where < 0.34 ? "tom1" : where < 0.67 ? "tom2" : "floor";
      if (!take(toms[a + k][0], piece, toms[a + k][1], turn.get(toms[a + k][0]) ?? (k % 2 ? "left" : "right"))) left++;
    }
    a = z + 1;
  }
  // the hi-hat to the right hand, but not where the crash already has it
  for (const [t, v] of sorted(lanes.hihat)) if (!take(t, "hihat", v, "right")) left++;
  out.sort((a, b) => a.t - b.t);
  return { strikes: out, kicks: sorted(lanes.kick), hats: sorted(lanes.hihat), left };
}

const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
const len = (a: V3) => Math.hypot(a[0], a[1], a[2]);
const norm = (a: V3): V3 => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const mix = (a: V3, b: V3, k: number): V3 => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
const smooth = (x: number) => { const u = clamp01(x); return u * u * (3 - 2 * u); };
export const v3 = { add, sub, mul, len, norm, dot, cross, mix };

/** Where a hand rests with nothing to play: above its usual piece. */
export const REST: Record<Hand, V3> = { right: add(KIT.hihat.at, [-0.12, STROKE.rest, -0.04]), left: add(KIT.snare.at, [0, STROKE.rest, -0.02]) };

/** The lift a stroke of `vel` gets when `before` seconds lead up to it. */
export function liftOf(vel: number, before: number): number {
  return Math.max(0.015, Math.min(STROKE.lift + STROKE.speed * Math.max(0, Math.min(1, vel)), STROKE.perSecond * before));
}

/** One hand's stick tip at t from its strikes (in time order): on a strike's piece at its time exactly; between two,
 *  up over the first STROKE.rise of the gap, across, and down over its last STROKE.fall, accelerating into the hit;
 *  at rest where nothing is near. `base`: the point below the tip on the way between the pieces (the tip less its
 *  lift); `lift`: how high above it the tip is; `down`: how far into its downstroke (0 to 1; 1 is the hit). */
export function tipAt(strikes: readonly Strike[], hand: Hand, t: number, scale?: (t: number) => number): { tip: V3; base: V3; lift: number; down: number; next?: Strike; prev?: Strike; from?: Piece; to?: Piece; w: number } {
  // the hand's strikes around t (binary search)
  let lo = 0, hi = strikes.length;
  while (lo < hi) { const m = (lo + hi) >> 1; if (strikes[m].t <= t) lo = m + 1; else hi = m; }
  const prev = lo > 0 ? strikes[lo - 1] : undefined, next = lo < strikes.length ? strikes[lo] : undefined;
  const rest = REST[hand];
  const from = prev && t - prev.t < STROKE.idle ? KIT[prev.piece].at : undefined;
  const to = next && next.t - t < STROKE.idle ? KIT[next.piece].at : undefined;
  if (!from && !to) return { tip: rest, base: rest, lift: 0, down: 0, prev, next, w: 0 };
  if (prev && Math.abs(t - prev.t) < 1e-9) return { tip: KIT[prev.piece].at, base: KIT[prev.piece].at, lift: 0, down: 1, prev, next, from: prev.piece, to: prev.piece, w: 1 };
  // from the last piece (or rest) to the next (or rest), over the time between them
  const t0 = from ? prev!.t : next!.t - STROKE.idle, t1 = to ? next!.t : prev!.t + STROKE.idle;
  const g = Math.max(1e-6, t1 - t0), u = clamp01((t - t0) / g);
  const a = from ?? rest, b = to ?? rest;
  const w = smooth((u - STROKE.rise * 0.5) / (1 - STROKE.rise * 0.5 - STROKE.fall * 0.5));
  const base = mix(a, b, w);
  // the height above the line between them, by the coming stroke's lift: up out of the last hit (easing; from rest,
  // already up, it eases in), across at the top, then down, accelerating into the hit. Going to rest it follows the
  // line, the rest above its piece
  let h = 0, down = 0;
  if (to) {
    const L = Math.min(FEEL.most, liftOf(next!.vel, g) * (scale ? scale(next!.t) : 1));
    if (u < STROKE.rise) h = from ? L * (1 - (1 - u / STROKE.rise) ** 2) : L * smooth(u / STROKE.rise);
    else if (u < 1 - STROKE.fall) h = L;
    else { const w = (u - (1 - STROKE.fall)) / STROKE.fall; down = w; h = L * (1 - w ** STROKE.snap); }
  }
  return { tip: [base[0], base[1] + h, base[2]], base, lift: h, down, prev, next, from: from ? prev!.piece : undefined, to: to ? next!.piece : undefined, w };
}

/** A two-bone reach: the elbow (or knee) for a joint at `root` reaching `target` with bones `a` and `b`, bending toward
 *  `pole` (a direction); the end is the target where it can be reached, else as far toward it as the bones go. */
export function reach(root: V3, target: V3, a: number, b: number, pole: V3): { mid: V3; end: V3 } {
  const d = sub(target, root);
  const dist = Math.min(len(d), a + b - 1e-4);
  const dir = norm(d);
  const end = add(root, mul(dir, dist));
  // the elbow: along the reach by the law of cosines, out toward the pole
  const x = (a * a - b * b + dist * dist) / (2 * dist);
  const y = Math.sqrt(Math.max(0, a * a - x * x));
  let side = sub(pole, mul(dir, dot(pole, dir)));
  if (len(side) < 1e-6) side = cross(dir, [0, 1, 0]);
  return { mid: add(add(root, mul(dir, x)), mul(norm(side), y)), end };
}

/** The stick for a tip at `lift` above `base`: its direction (from the hand to the tip) and the hand. The direction is
 *  horizontal from the hand's home toward the base (the V), tipped `hold` radians and turned up by the lift the wrist
 *  makes (all but `arm` of it); the hand is the stick's length back along it. */
export function stickFor(tip: V3, base: V3, lift: number, hand: Hand, hold = STICK.hold, arm = STICK.arm): { dir: V3; grip: V3 } {
  const home = STICK.home[hand];
  let hx = base[0] - home[0], hz = base[2] - home[1];
  const hl = Math.hypot(hx, hz);
  if (hl < 1e-6) { hx = 0; hz = 1; } else { hx /= hl; hz /= hl; }
  const angle = hold + Math.atan2(lift * (1 - arm), BODY.stick);
  const dir: V3 = [hx * Math.cos(angle), Math.sin(angle), hz * Math.cos(angle)];
  return { dir, grip: sub(tip, mul(dir, BODY.stick)) };
}

/** The kick pedal's press at t (0 up to 1 down): it goes down over the 60 ms before a kick and comes back over 150 ms. */
export function pedalAt(kicks: readonly [number, number][], t: number): number {
  let lo = 0, hi = kicks.length;
  while (lo < hi) { const m = (lo + hi) >> 1; if (kicks[m][0] <= t) lo = m + 1; else hi = m; }
  const prev = lo > 0 ? kicks[lo - 1] : undefined, next = lo < kicks.length ? kicks[lo] : undefined;
  const after = prev ? Math.max(0, 1 - (t - prev[0]) / 0.15) : 0;
  const before = next ? clamp01(1 - (next[0] - t) / 0.06) ** 2 : 0;
  return Math.max(after * after, before);
}

/** A decaying sway after the last hit of a set of times: the hit's velocity, `hz` cycles a second, fading over `fade`
 *  seconds (a cymbal's wobble). */
export function swayAt(hits: readonly { t: number; vel: number }[], t: number, hz: number, fade: number): number {
  let lo = 0, hi = hits.length;
  while (lo < hi) { const m = (lo + hi) >> 1; if (hits[m].t <= t) lo = m + 1; else hi = m; }
  const h = lo > 0 ? hits[lo - 1] : undefined;
  if (!h) return 0;
  const age = t - h.t;
  return h.vel * Math.exp(-age / fade) * Math.sin(2 * Math.PI * hz * age);
}

/** A hand's choke at t: where it grabs the crash (its near edge, a little under), how far there it is (0 to 1), and
 *  how firmly it holds the cymbal still (1 from the grab to the letting go). */
export function chokeAt(plan: Plan, hand: Hand, t: number): { at: V3; w: number; held: number } | null {
  for (const c of plan.chokes ?? []) {
    if (c.hand !== hand) continue;
    const g0 = c.t + CHOKE.wait, g1 = g0 + CHOKE.in, end = Math.max(g1, c.until) + CHOKE.out;
    if (t < g0 || t > end) continue;
    const w = t < g1 ? smooth((t - g0) / CHOKE.in) : t > end - CHOKE.out ? 1 - smooth((t - (end - CHOKE.out)) / CHOKE.out) : 1;
    const body = KIT.crash.body!, toward = sub(BODY.shoulder[hand], body), edge = add(body, mul(norm([toward[0], 0, toward[2]]), KIT.crash.r));
    return { at: [edge[0], edge[1] - CHOKE.low, edge[2]], w, held: t >= g1 ? 1 : w };
  }
  return null;
}

/** How lately a set of hits was struck, as a 1-to-0 flash over `fade` seconds, by the hit's velocity where `byVel`. */
function flash(hits: readonly { t: number; vel: number }[] | undefined, t: number, fade = 0.12, byVel = false): number {
  if (!hits?.length) return 0;
  let lo = 0, hi = hits.length;
  while (lo < hi) { const m = (lo + hi) >> 1; if (hits[m].t <= t) lo = m + 1; else hi = m; }
  const h = lo > 0 ? hits[lo - 1] : undefined;
  return h ? Math.max(0, 1 - (t - h.t) / fade) * (byVel ? Math.min(1, h.vel) : 1) : 0;
}

export interface Arm { shoulder: V3; elbow: V3; hand: V3; tip: V3; dir: V3; down: number; hit: number }
export interface Pose {
  pelvis: V3; neck: V3; head: V3; nod: number;
  arm: Record<Hand, Arm>;
  leg: Record<Hand, { hip: V3; knee: V3; ankle: V3; toe: V3 }>;
  pedal: number; hatPedal: number;
  /** the song's intensity here, and how far into a head-bang the head is (0 to 1) */
  intensity: number; bang: number;
  cymbal: Record<"crash" | "ride" | "hihat", number>;
  struck: Record<Piece | "kick", number>;
}

/** The cymbal choke (the owner's greenlight, 2026-11-16: "cymbal choke: hit the crash and grab it where the band
 *  stops dead"): a crash the kit and the kick then leave alone `after` seconds and more (`apart` seconds apart at the
 *  least): the left hand, the crash's side, grabs its edge nearest it (`low` under it) `wait` after the hit, in over `in`, holds it to
 *  `hold` after the hit (or `free` before the hand's next stroke), lets go over `out`, the stick hanging from the hand;
 *  the cymbal stops swinging while it is held. */
export const CHOKE = { after: 1.0, apart: 15, wait: 0.08, in: 0.12, hold: 0.9, free: 0.45, out: 0.35, low: 0.02 };
export interface Plan { chokes?: { t: number; hand: Hand; until: number }[]; strikes: Record<Hand, Strike[]>; all: Strike[]; kicks: [number, number][]; hats: [number, number][]; hatFoot: [number, number][]; backbeat: { t: number; vel: number }[]; byPiece: Record<string, { t: number; vel: number }[]>; feel?: Feel }

/** The left foot works the hi-hat pedal on one hi-hat hit in this many (the owner, 2026-11-16: "lets give the left foot
 *  like... 1 out of every 4 hihats, just to have it moving, even if that's not the hihat thats open or closed"). */
export const HAT_FOOT = 4;

/** The drummer's plan for a song's kit lanes (and, where given, its feel: `feelOf`). */
export function planOf(lanes: Lanes, feel?: Feel): Plan & { left: number } {
  const { strikes, kicks, hats, left } = strikesOf(lanes);
  const byPiece: Record<string, { t: number; vel: number }[]> = {};
  for (const s of strikes) (byPiece[s.piece] ??= []).push({ t: s.t, vel: s.vel });
  byPiece.kick = kicks.map(([t, vel]) => ({ t, vel }));
  // the chokes: a crash the kit then leaves alone
  const chokes: { t: number; hand: Hand; until: number }[] = [];
  strikes.forEach((s, i) => {
    if (s.piece !== "crash") return;
    const next = strikes[i + 1]?.t ?? Infinity, kick = kicks.find(([t]) => t > s.t + 1e-6)?.[0] ?? Infinity;
    if (Math.min(next, kick) - s.t < CHOKE.after || (chokes.length && s.t - chokes[chokes.length - 1].t < CHOKE.apart)) return;
    // (the left hand, on the crash's side: the right reaching over would fall short of its edge)
    const mine = strikes.find((x, j) => j > i && x.hand === "left")?.t ?? Infinity;
    chokes.push({ t: s.t, hand: "left", until: Math.min(s.t + CHOKE.hold, mine - CHOKE.free - CHOKE.out) });
  });
  return {
    strikes: { right: strikes.filter((s) => s.hand === "right"), left: strikes.filter((s) => s.hand === "left") },
    all: strikes, kicks, hats, left, byPiece, hatFoot: hats.filter((_, i) => i % HAT_FOOT === 0), feel,
    backbeat: (byPiece.snare ?? []).filter((s) => s.vel >= 0.3), chokes,
  };
}

/** What the song's intensity scales: the strokes' lift (`lift`: the factor at 0 and what 1 adds; and the most a lift may
 *  be, `most` metres), the body's lean toward the hands (`sway`), the backbeat's nod (`nod`), how far the leg lifts
 *  before a kick (`heel`, metres at 0 and what 1 adds: the owner, "the legs are completely stiff, we should add a leg
 *  bounce when they kick") and before a hi-hat press (`hatHeel`); and how the intensity is read: a bar's loudness within the song's own range
 *  (`loud` of it) and the kit's hits a second over `dense` (the rest), smoothed over its neighbours. (The owner,
 *  2026-11-16: "and even have increased range and velocity for songs that are louder or faster".) */
export const FEEL = { lift: [0.7, 0.8] as [number, number], most: 0.42, sway: [0.6, 0.8] as [number, number], nod: [0.5, 1] as [number, number], heel: [0.03, 0.08] as [number, number], hatHeel: [0.015, 0.03] as [number, number], loud: 0.65, dense: 12 };

/** Head-banging (the owner: "maybe on loudness or fast machine gun hits, we get into headbanging? but not for too long,
 *  and ... within a reasonable speed"): a burst where a bar's intensity reaches `loud`, or where the snare and the toms
 *  run `rate` hits a second and more for `run` seconds; a burst lasts `most` seconds at the most and the next waits
 *  `rest` seconds after it; the head goes down on the beat, every other beat where the beat comes faster than `hz` a
 *  second; it drops `drop` and reaches `reach` metres at the bottom, fading in and out over a nod. */
export const HEADBANG = { loud: 0.85, rate: 7, run: 0.6, most: 7, rest: 12, hz: 2.4, drop: 0.07, reach: 0.06 };

export interface Feel {
  /** the intensity at t, 0 to 1 */
  at(t: number): number;
  /** the head-banging bursts: start, end, the nod's period and a beat it is on */
  bangs: { t0: number; t1: number; period: number; on: number }[];
}

type FeelMap = { grid?: { bars?: { start: number; end: number; beats?: number[] }[] }; loudness?: { hop_s?: number; momentary_lufs?: (number | null)[] } | null };

/** The song's feel from its map and kit lanes. */
export function feelOf(map: FeelMap, lanes: Lanes): Feel {
  const bars = (map.grid?.bars ?? []).filter((x) => x.end > x.start).sort((a, b) => a.start - b.start);
  const hop = map.loudness?.hop_s ?? 0.1, lufs = map.loudness?.momentary_lufs ?? [];
  const hits = [...(lanes.kick ?? []), ...(lanes.snare ?? []), ...(lanes.hihat ?? []), ...(lanes.toms ?? []), ...(lanes.cymbals ?? [])].map((e) => e[0]).sort((a, b) => a - b);
  const count = (a: number, z: number) => { let lo = 0, hi = hits.length; while (lo < hi) { const m = (lo + hi) >> 1; if (hits[m] < a) lo = m + 1; else hi = m; } let n = 0; for (let k = lo; k < hits.length && hits[k] < z; k++) n++; return n; };
  const loudOf = (a: number, z: number) => { const xs: number[] = []; for (let k = Math.max(0, Math.floor(a / hop)); k < Math.min(lufs.length, Math.ceil(z / hop)); k++) { const v = lufs[k]; if (typeof v === "number" && Number.isFinite(v) && v > -70) xs.push(v); } return xs.length ? xs.reduce((s, v) => s + v, 0) / xs.length : NaN; };
  const raw = bars.map((x) => ({ start: x.start, end: x.end, loud: loudOf(x.start, x.end), dense: Math.min(1, count(x.start, x.end) / (x.end - x.start) / FEEL.dense) }));
  const sorted = raw.map((x) => x.loud).filter(Number.isFinite).sort((a, b) => a - b);
  const q = (f: number) => (sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(f * sorted.length))] : 0);
  const lo = q(0.05), hi = q(0.95);
  const level = raw.map((x) => (Number.isFinite(x.loud) && hi > lo ? clamp01((x.loud - lo) / (hi - lo)) : 0.5));
  const each = raw.map((x, i) => clamp01(FEEL.loud * level[i] + (1 - FEEL.loud) * x.dense));
  const I = each.map((v, i) => 0.25 * (each[i - 1] ?? v) + 0.5 * v + 0.25 * (each[i + 1] ?? v));
  const mids = raw.map((x) => (x.start + x.end) / 2);
  const at = (t: number): number => {
    if (!mids.length) return 0.5;
    if (t <= mids[0]) return I[0];
    if (t >= mids[mids.length - 1]) return I[I.length - 1];
    let lo2 = 0, hi2 = mids.length - 1;
    while (hi2 - lo2 > 1) { const m = (lo2 + hi2) >> 1; if (mids[m] <= t) lo2 = m; else hi2 = m; }
    return I[lo2] + (I[hi2] - I[lo2]) * ((t - mids[lo2]) / (mids[hi2] - mids[lo2]));
  };
  // the bursts: the loud bars, and the snare's and the toms' fast runs
  const cand: [number, number][] = [];
  raw.forEach((x, i) => { if (I[i] >= HEADBANG.loud) cand.push([x.start, x.end]); });
  const run = [...(lanes.snare ?? []), ...(lanes.toms ?? [])].map((e) => e[0]).sort((a, b) => a - b);
  for (let a = 0; a < run.length; ) {
    let z = a;
    while (z + 1 < run.length && run[z + 1] - run[z] <= 1 / HEADBANG.rate) z++;
    if (run[z] - run[a] >= HEADBANG.run) cand.push([run[a], run[z]]);
    a = z + 1;
  }
  cand.sort((x, y) => x[0] - y[0]);
  const beats = bars.flatMap((x) => x.beats ?? []).sort((a, b) => a - b);
  // the stretches (the candidates that touch, merged), each played in bursts: HEADBANG.most at the most, then
  // HEADBANG.rest before the next, for as long as the stretch lasts; a stretch begun in a rest begins when it is over
  const spans: [number, number][] = [];
  for (const c of cand) { const last = spans[spans.length - 1]; if (last && c[0] - last[1] < 1) last[1] = Math.max(last[1], c[1]); else spans.push([c[0], c[1]]); }
  const bangs: Feel["bangs"] = [];
  let free = -Infinity;
  for (const [s0, s1] of spans) {
    for (let t0 = Math.max(s0, free); t0 < s1; t0 = free) {
      // the nod's period: the beat's here, doubled where the beat is quicker than HEADBANG.hz
      const near = beats.filter((x) => x >= t0 - 2 && x <= s1 + 2);
      const gaps = near.slice(1).map((x, i) => x - near[i]).filter((g) => g > 0.15 && g < 2).sort((a, c) => a - c);
      let period = gaps.length ? gaps[Math.floor(gaps.length / 2)] : 0.5;
      while (1 / period > HEADBANG.hz) period *= 2;
      // (four nods at the least, so a burst reads as one; HEADBANG.most at the most)
      const t1 = Math.min(Math.max(s1, t0 + 4 * period), t0 + HEADBANG.most);
      bangs.push({ t0, t1, period, on: near.find((x) => x >= t0) ?? t0 });
      free = t1 + HEADBANG.rest;
    }
  }
  return { at, bangs };
}

/** How far into a head-bang the head is at t (0 to 1): down on its beats in a burst, fading in and out over a nod. */
export function bangAt(feel: Feel, t: number): number {
  const b = feel.bangs.find((x) => t >= x.t0 && t <= x.t1 + x.period);
  if (!b) return 0;
  // (eased in and out: a straight fade put a kink in the band's heads where a burst begins and ends)
  const f = Math.min(1, (t - b.t0) / b.period, Math.max(0, (b.t1 + b.period - t) / b.period)), fade = f * f * (3 - 2 * f);
  const phase = (((t - b.on) / b.period) % 1 + 1) % 1;
  return fade * (0.5 + 0.5 * Math.cos(2 * Math.PI * phase));
}

/** The right heel between kicks: up after a kick, down into the next (0 to 1; low where kicks come close). */
export function heelAt(kicks: readonly [number, number][], t: number): number {
  let lo = 0, hi = kicks.length;
  while (lo < hi) { const m = (lo + hi) >> 1; if (kicks[m][0] <= t) lo = m + 1; else hi = m; }
  const prev = lo > 0 ? kicks[lo - 1][0] : undefined, next = lo < kicks.length ? kicks[lo][0] : undefined;
  if (prev === undefined || next === undefined) return 0;
  const g = next - prev, u = (t - prev) / g;
  return Math.min(1, g / 0.35) * Math.sin(Math.PI * Math.min(1, Math.max(0, u)));
}

/** The pole each elbow bends toward: out, down and back. */
export const ELBOW: Record<Hand, V3> = { right: [-1, -0.8, -0.45], left: [1, -0.8, -0.45] };

/** The whole drummer at t, before its weight (`Weight` carries the body's momentum frame to frame). */
export function poseAt(plan: Plan, t: number): Pose {
  // the song's intensity here (0 to 1; a middling 0.5 without a feel) and what it scales
  const I = plan.feel ? plan.feel.at(t) : 0.5;
  const scale = plan.feel ? (tt: number) => FEEL.lift[0] + FEEL.lift[1] * plan.feel!.at(tt) : undefined;
  // a nod on the backbeat, down and back over a fifth of a second, deeper the harder the song
  const beat = flash(plan.backbeat, t, 0.22, true) * (FEEL.nod[0] + FEEL.nod[1] * I);
  // the body leans a little toward where the hands are
  const tips = { right: tipAt(plan.strikes.right, "right", t, scale), left: tipAt(plan.strikes.left, "left", t, scale) };
  const lean = ((tips.right.tip[0] + tips.left.tip[0]) / 2 - (REST.right[0] + REST.left[0]) / 2) * (FEEL.sway[0] + FEEL.sway[1] * I);
  // head-banging, in its bursts: the head down and forward on the beat, the neck and the chest a little with it
  const bang = plan.feel ? bangAt(plan.feel, t) : 0;
  const sway: V3 = [lean * 0.12, -beat * 0.012 - bang * 0.03, beat * 0.02 + bang * 0.05];
  const neck = add(BODY.neck, sway), pelvis = BODY.pelvis;
  const head = add(BODY.head, add(sway, [0, -beat * 0.02 - bang * HEADBANG.drop, beat * 0.035 + bang * HEADBANG.reach]));
  const arm = {} as Pose["arm"];
  for (const h of ["right", "left"] as Hand[]) {
    const shoulder = add(BODY.shoulder[h], sway);
    const tp = tips[h];
    // the hold and the arm's share blend from the piece it left to the piece it goes to, as the tip does
    const of = (p?: Piece) => (p ? KIT[p] : { hold: STICK.hold, arm: STICK.arm });
    const hold = of(tp.from).hold + (of(tp.to).hold - of(tp.from).hold) * tp.w, share = of(tp.from).arm + (of(tp.to).arm - of(tp.from).arm) * tp.w;
    const stick = stickFor(tp.tip, tp.base, tp.lift, h, hold, share);
    // a choke: the hand to the crash's near edge, the stick hanging from it
    const ck = chokeAt(plan, h, t);
    const grip = ck ? mix(stick.grip, ck.at, ck.w) : stick.grip, tip = ck ? mix(tp.tip, add(ck.at, mul([0.02, -0.92, -0.38], BODY.stick)), ck.w) : tp.tip;
    const dir = ck ? norm(mix(stick.dir, [0.02, -0.92, -0.38], ck.w)) : stick.dir;
    const r = reach(shoulder, grip, BODY.upper, BODY.fore, ELBOW[h]);
    arm[h] = { shoulder, elbow: r.mid, hand: r.end, tip, dir, down: tp.down, hit: flash(plan.strikes[h], t, 0.14, true) };
  }
  const pedal = pedalAt(plan.kicks, t), hatPedal = 0.35 + 0.65 * pedalAt(plan.hatFoot, t);
  // the legs lift between kicks and drop into each (the leg working from the hip; higher the harder the song), the
  // left a little between its hi-hat presses
  const heel = (FEEL.heel[0] + FEEL.heel[1] * I) * heelAt(plan.kicks, t), hatHeel = (FEEL.hatHeel[0] + FEEL.hatHeel[1] * I) * heelAt(plan.hatFoot, t);
  const leg = {} as Pose["leg"];
  for (const h of ["right", "left"] as Hand[]) {
    const pad = h === "right" ? KICK.pedal : HIHAT_PEDAL;
    const press = h === "right" ? pedal : hatPedal;
    // the heel on the pedal's back, the toe pressing it down by up to 4 cm; the knee out round the snare
    const ankle = add(pad, [0, 0.09 + (h === "right" ? heel : hatHeel), -0.16]);
    const toe = add(pad, [0, 0.05 - press * 0.04, 0.06]);
    const r = reach(BODY.hip[h], ankle, BODY.thigh, BODY.shin, BODY.knee[h]);
    leg[h] = { hip: BODY.hip[h], knee: r.mid, ankle: r.end, toe };
  }
  const struck = {} as Pose["struck"];
  for (const p of ["snare", "hihat", "tom1", "tom2", "floor", "crash", "ride", "kick"] as (Piece | "kick")[]) struck[p] = flash(plan.byPiece[p], t);
  return {
    pelvis, neck, head, nod: beat, arm, leg, pedal, hatPedal, intensity: I, bang,
    cymbal: { crash: swayAt(plan.byPiece.crash ?? [], t, 4.5, 0.9) * (1 - Math.max(chokeAt(plan, "right", t)?.held ?? 0, chokeAt(plan, "left", t)?.held ?? 0)), ride: swayAt(plan.byPiece.ride ?? [], t, 3.5, 0.9), hihat: swayAt(plan.byPiece.hihat ?? [], t, 9, 0.12) },
    struck,
  };
}

/** The weight: how stiff (`hz`, the spring's natural frequency) and how damped (`damp`, of critical) each part follows
 *  where the playing puts it; `drop`: how far a hard hit pulls its shoulder down (metres), the spring bringing it back. */
export const WEIGHT = { elbow: { hz: 3.4, damp: 0.5 }, shoulder: { hz: 4.5, damp: 0.45, drop: 0.03 }, body: { hz: 1.8, damp: 0.6 }, head: { hz: 2.6, damp: 0.4 }, step: 1 / 120 };

class Spring {
  x: V3; v: V3 = [0, 0, 0];
  constructor(x: V3) { this.x = [...x] as V3; }
  /** semi-implicit Euler toward `target` over dt, in steps no longer than WEIGHT.step */
  to(target: V3, dt: number, hz: number, damp: number): V3 {
    const w = 2 * Math.PI * hz;
    for (let left = dt; left > 1e-9; left -= WEIGHT.step) {
      const h = Math.min(WEIGHT.step, left);
      for (let k = 0; k < 3; k++) { this.v[k] += (w * w * (target[k] - this.x[k]) - 2 * damp * w * this.v[k]) * h; this.x[k] += this.v[k] * h; }
    }
    return [...this.x] as V3;
  }
}

/** The body's momentum, frame to frame: the torso and the head follow the pose on springs; each shoulder rides on the
 *  torso and dips under a hard hit; each elbow swings on its own spring, and the arm is solved again bending toward
 *  where the elbow swung, so the bones keep their lengths and the hand (and the stick's landing) stays the playing's. */
export class Weight {
  private s: Record<string, Spring> | null = null;
  reset(): void { this.s = null; }
  apply(p: Pose, dt: number): Pose {
    if (!this.s || !(dt > 0) || dt > 0.25) {
      this.s = { neck: new Spring(p.neck), head: new Spring(p.head) };
      for (const h of ["right", "left"] as Hand[]) { this.s[`shoulder-${h}`] = new Spring(p.arm[h].shoulder); this.s[`elbow-${h}`] = new Spring(p.arm[h].elbow); }
      return p;
    }
    const W = WEIGHT, s = this.s;
    const neck = s.neck.to(p.neck, dt, W.body.hz, W.body.damp);
    const head = s.head.to(p.head, dt, W.head.hz, W.head.damp);
    const torso = sub(neck, p.neck);
    const arm = {} as Pose["arm"];
    for (const h of ["right", "left"] as Hand[]) {
      const a = p.arm[h];
      const shoulder = s[`shoulder-${h}`].to(add(add(a.shoulder, torso), [0, -W.shoulder.drop * a.hit, 0]), dt, W.shoulder.hz, W.shoulder.damp);
      const swung = s[`elbow-${h}`].to(a.elbow, dt, W.elbow.hz, W.elbow.damp);
      const r = reach(shoulder, a.hand, BODY.upper, BODY.fore, sub(swung, shoulder));
      arm[h] = { ...a, shoulder, elbow: r.mid, hand: r.end };
    }
    return { ...p, neck, head, arm };
  }
}
