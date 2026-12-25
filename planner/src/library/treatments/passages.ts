// Passage treatments: what a section does over its bars (docs/SHOW-LANGUAGE.md section 4: the look is the frame, the
// phrase is where the content changes, the bar follows the drummer, the moments get events). Each wears a library look
// and writes its programmes phrase by phrase from the reading: where the kit plays the pulse layer follows it, where
// it does not the voice and the lead are the drummer; one change per phrase in the quiet classes, one or two movers at
// a time in the busy ones. Each names the sheets it was distilled from.
import type { Ctx, Treatment, RoleRef, Cls, JobName } from "../types.ts";
import { PROGRAMME_BY_ID } from "../programmes.ts";
import { partByIn, fastLine } from "../song.ts";
import { moves } from "../types.ts";
import { CYCLES, CYCLE_BY_ID, paceOf, STEP, type Cycle } from "../cycles.ts";
import { MOTIFS, MOTIF_CLASSES, GATHER, POP, BLOOM_FROM, BLOOM_TO } from "../motifs.ts";
import { hashKey } from "../rng.ts";
import { coverTitle } from "../walls.ts";
import { SWEEPS, SWEEP_FNS, type Sweep } from "../sweeps.ts";
import { dropIdentity, dropRoles, type DropIdentity } from "../drops.ts";
import { DESIGNS, DOWN_DESIGNS, DESIGN_FNS, DESIGN_DRIVE, DOWN_TURN, type Design } from "../designs.ts";
import { FAMILY } from "../../reading/sections.ts";
import { Frag, barsIn, share, kitShare, phrases, fillsIn, growthOf, rotation, choose, MOVERS, STEP_ORDERS, RUN_ORDERS, BALLY_SKY, BALLY_HOUSE, leadBars, runs, laneHits } from "./kit.ts";

const ALL: Cls[] = ["still", "slow", "mid", "fast", "frantic"];
const QUIET = (c: Cls) => c === "still" || c === "slow";
const BUSY = (c: Cls) => c === "fast" || c === "frantic";
const kit = (ctx: Ctx) => kitShare(ctx) >= 0.25;
const sings = (ctx: Ctx) => share(ctx, (b) => b.voice === "sings") > 0.1;
const leadLane = (ctx: Ctx) => ctx.song.lead?.lane;
const half = (ctx: Ctx) => Math.max(1, Math.floor(ctx.bars / 2 / 4) * 4 || Math.floor(ctx.bars / 2));
const lvl = (ctx: Ctx, quiet: number, mid: number, busy: number) => (QUIET(ctx.cls) ? quiet : BUSY(ctx.cls) ? busy : mid);

/** The pulse layer on a passage: the kick on the given roles (deep where asked), the snare on others, the hats running
 *  across one, the crashes lifting one; with no kit, the voice on the wash and the lead on the frame. */
function pulse(b: Frag, ctx: Ctx, m: { kick?: RoleRef[]; deep?: RoleRef[]; snare?: RoleRef[]; flash?: RoleRef[]; hats?: RoleRef; crash?: RoleRef[]; lasers?: boolean; shimmer?: RoleRef[] }): void {
  if (sings(ctx)) b.on("wash", "voice-breathe", { lane: ctx.song.voice?.lane });
  if (kit(ctx)) {
    if (m.kick?.length) b.on(m.kick, "kick-pump");
    if (m.deep?.length) b.on(m.deep, QUIET(ctx.cls) ? "kick-pump" : "kick-deep");
    if (m.snare?.length && ctx.song.lanes.has("snare")) b.on(m.snare, "snare-hits");
    if (m.flash?.length && ctx.song.lanes.has("snare")) b.on(m.flash, "snare-flash");
    if (m.crash?.length && ctx.song.lanes.has("cymbals")) b.on(m.crash, "crash-lift");
    if (m.hats && ctx.song.lanes.has("hihat") && !QUIET(ctx.cls)) for (const k of phrases(ctx, 8)) b.on(m.hats, "hat-run", { order: rotation(ctx, "hats", RUN_ORDERS, k / 8), duration: Math.min(32, (ctx.bars - k) * 4) }, k);
    if (m.lasers && !QUIET(ctx.cls)) b.on("@lasers", "laser-pump");
    // where the kit plays but the kick lane misses its hits (Becoming Insane's 27, 49-51, 81-82), the grid stands in
    const pumped = [...(m.kick ?? []), ...(m.deep ?? [])];
    if (pumped.length) for (const [a, z] of runs(barsIn(ctx).filter((x) => x.kit && !x.kick).map((x) => x.k))) b.on(pumped, "grid-pump", { duration: (z - a + 1) * 4 }, a);
  } else if (ctx.song.lead && m.shimmer?.length) b.on(m.shimmer, "lead-shimmer", { lane: leadLane(ctx) });
}

/** The gestures a laser role makes (one small motion at a time, never waving: Becoming Insane's fourth watch). */
const GESTURES: Record<string, string[]> = {
  "stage-lasers": ["cones", "stab", "liquid-sky", "windmill", "beam-hop", "book-open", "scan-wave", "colour-run", "dip", "beam-fill"],
  "house-lasers": ["beam-walk", "stab", "liquid-sky", "beam-hop", "spin-slow", "beam-fill"],
  "deck-lasers": ["beam-fill", "spin-slow", "stab", "beam-walk"],
  "high-lasers": ["spin-slow", "stab", "beam-hop", "liquid-sky", "beam-fill"],
  "side-lasers": ["liquid-sky", "colour-run", "beam-walk"],
  "rear-lasers": ["beam-walk", "beam-hop"],
  "bar-lasers": ["bar-walk", "stab", "bar-orbit", "rise"],
  // the centre truss's row straight ahead and the side pillars across the stage (the owner, 2026-11-10)
  "centre-lasers": ["cones", "stab", "beam-hop", "liquid-sky", "windmill", "beam-fill", "scan-wave", "colour-run"],
  "pillar-lasers": ["stab", "beam-walk", "beam-fill", "book-open", "spin-slow"],
};
/** The driven backing's motions, in turn (laserMotion's `back`). */
const BACKING = ["turn", "sway", "ripple", "nod"] as const;
/** Gestures that leave the formation changed (a cone, a spin, a ripple, colours running): it settles after them. */
const ALTERS = new Set(["cones", "windmill", "book-open", "spin-slow", "liquid-sky", "colour-run", "rise"]);
/** Gestures that are the whole fan (not a mask of it): the stepping beam's mask is cleared for them. */
const WHOLE = new Set(["cones", "windmill", "book-open", "spin-slow", "liquid-sky", "colour-run", "dip", "scan-wave", "bar-walk", "bar-orbit", "rise"]);

/** Each laser mount's own clock (bars, offset), Prism's staggered re-picks: the deck every eight bars, the stage and
 *  the bar every four, the house trusses and the walls every four half a phrase later, the high fans every two a bar
 *  later, so the top of the rig answers the bottom (a short section halves them). */
const CLOCK: Record<string, [number, number]> = { "deck-lasers": [8, 0], "stage-lasers": [4, 0], "bar-lasers": [4, 0], "house-lasers": [4, 2], "side-lasers": [4, 2], "rear-lasers": [4, 2], "high-lasers": [2, 1], "centre-lasers": [4, 1], "pillar-lasers": [4, 3] };

/** The lasers of a lit look are never lit and still, and never all moving at once (Sandstorm's middle ground; the owner
 *  on the first showcase, then on Prism's variety). Every mount re-picks on its own clock; when it does, it features if
 *  fewer than the class's one or two mounts are featuring and it did not feature last time, else it backs. A featuring
 *  mount runs a step cycle (cycles.ts: distinct poses on the kicks, onward) or a gesture of its own, the two in turn,
 *  then comes home to its look (`restore`); a backing mount steps a beam along its fans on the kick (on the lead where
 *  the kit is out), the path changing each time. No move lands in a section's last bar (the next look leaves from
 *  there); mounts that play a part as keys are left to it. Features wait for `featuresFrom` (a motif is playing). */
export function laserMotion(b: Frag, ctx: Ctx, opts: { skip?: RoleRef[]; from?: number; gestures?: boolean; held?: Held | null; sweeps?: boolean; identity?: DropIdentity | null } = {}): void {
  const drive0 = ctx.drive;
  // a driven passage: the fans that play a part as keys keep their beams on the notes and sway or nod by phrase (the
  // owner, 2026-11-10: a solo's lasers stood still), turn about with the phrase
  if (drive0 !== undefined && MOTIF_CLASSES.includes(ctx.cls)) for (const r of b.lasers().keys) for (let k = Math.max(1, opts.from ?? 0), t = 0; k <= ctx.bars - 2; k += 4, t++) {
    b.on(r, t % 2 ? "fan-nod" : "fan-sway", { beat: 2, duration: Math.min(16, (ctx.bars - 1 - k) * 4) }, k);
  }
  const mounts = b.lasers().lit.filter((r) => !(opts.skip ?? []).includes(r));
  b.f.lasersMoving = true;
  if (!mounts.length) return;
  const drive = ctx.drive;
  // (a driven passage: as many mounts feature as its drive says, the class's own at least)
  const budget = opts.gestures === false ? 0 : Math.min(mounts.length, Math.max(MOVERS[ctx.cls].lasers, drive !== undefined && MOTIF_CLASSES.includes(ctx.cls) ? Math.round(drive * mounts.length) : 0));
  const start = opts.from ?? 0, held = opts.held ?? null, featFrom = Math.max(start, held?.until ?? 0);
  const lastFree = ctx.bars - 2;
  const bars = barsIn(ctx);
  const nBack = new Map<RoleRef, number>(), homeAt = new Map<RoleRef, number>();
  /** A mount backing from bar k: a beam stepping along its fan on the kick (on the lead where the kit is out). */
  const back = (r: RoleRef, k: number, end: number): void => {
    const role = r.split(/[#:]/)[0];
    const u = nBack.get(r) ?? 0; nBack.set(r, u + 1);
    const kick = bars.some((x) => x.k >= k && x.k < end && x.kick);
    // a beam stepping along the fan, and every third time the fan's lit beams stepping instead (which beams, the rig's
    // set mask); a drop's identity may ask for one of them, or for pairs of beams running along the fan
    const way = opts.identity?.backing ?? (u % 3 === 2 ? "spokes" : "step");
    // (a mount the identity keeps drifting turns slowly one way from here; a cycle or a way home stops it, so each
    // time it backs again it turns again)
    if (opts.identity?.drift?.includes(role as never)) b.on(r, "spin-slow", { beat: 2 }, homeAt.get(r) === k + 1 ? k + 1 : k);
    // a driven passage: no lit fan holds still while it backs. Its motions take turns (the owner, 2026-11-10: the
    // spinning top fans "get overused", One's turned from bar 15 to 30): a turn one way (the mounts alternating the way
    // round, faster with the drive), a sway across the stage, a ripple along the beams, a nod toward the crowd; each
    // sets or clears the turn itself, and a backing stretch longer than a phrase changes motion at every fourth bar
    else if (drive !== undefined && MOTIF_CLASSES.includes(ctx.cls)) {
      const at = homeAt.get(r) === k + 1 ? k + 1 : k;
      const sign = mounts.indexOf(r) % 2 ? -1 : 1;
      const s0 = hashKey(ctx.song.seed, `back:${ctx.bar}:${r}`);
      for (let j = at, t = 0; j < end && j <= ctx.bars - 1; j += 4, t++) {
        const kind = BACKING[(s0 + u + t) % BACKING.length];
        const span = Math.min(16, (Math.min(end, j + 4) - j) * 4);
        if (kind === "turn") b.on(r, "fan-turn", { beat: 2, value: Math.round(sign * (10 + 40 * drive) * 10) / 10 }, j);
        else if (kind === "ripple") b.on(r, "fan-ripple", { beat: 2 }, j);
        else { b.on(r, "fan-calm", { beat: 2 }, j); b.on(r, kind === "sway" ? "fan-sway" : "fan-nod", { beat: 2, duration: span }, j); }
      }
    }
    // (running pairs over a fan that stays lit: the rest dip by half, so a dense fan keeps its density)
    if (way === "walk") b.on(r, "beam-walk", { order: rotation(ctx, `walk:${r}`, ["mirrored", "linear", "inside-out"] as const, u), value: 0.5 }, k);
    else if (kick && way === "spokes") b.on(r, "spoke-step", { steps: rotation(ctx, `spoke:${r}`, SPOKE_ORDERS, u) }, k);
    else if (kick) b.on(r, "beam-step", { order: rotation(ctx, `step:${r}`, STEP_ORDERS, u), width: role === "deck-lasers" || role === "bar-lasers" ? 1 : u % 2 ? 2 : 1 }, k);
    // (the motion pass, `stepline`: a lead that plays fast is too many steps a second for a backing fan: it steps on
    // the beat)
    else if (ctx.song.lead && moves(ctx.song, "stepline") && fastLine(ctx.map, ctx.reading, ctx.song, ctx.song.lead, ctx.bar + k, Math.max(1, end - k))) b.on(r, "beam-step", { order: rotation(ctx, `step:${r}`, STEP_ORDERS, u), width: 1, rate: 1 }, k);
    else if (ctx.song.lead) b.on(r, "beam-step", { lane: ctx.song.lead.lane, order: rotation(ctx, `step:${r}`, STEP_ORDERS, u), width: 1 }, k);
    else b.on(r, "full-fan", {}, k);
  };
  // the mounts taken for a stretch: the motif at the passage's head, then the sweeps at its phrase turns (the big
  // motions go in first; everything else works round them)
  const holds: Hold[] = held ? [{ roles: held.roles, from: 0, until: held.until, home: false }] : [];
  // a big design takes a whole phrase of a driven big passage (designs.ts), in turn with the backing's own motions; the
  // sweeps land clear of it
  const designs = budget > 0 ? designsIn(b, ctx, mounts, featFrom) : [];
  // and the centre row comes down onto the crowd or the deck for a phrase where the song turns, clear of them
  if (budget > 0) designs.push(...downIn(b, ctx, mounts, featFrom, designs));
  holds.push(...designs);
  if (budget > 0 && (opts.sweeps ?? SWEEP_FNS.includes(ctx.fn))) holds.push(...sweepsIn(b, ctx, mounts, featFrom, back, opts.identity?.sweeps, designs));
  const holdAt = (r: RoleRef, k: number) => holds.find((h) => h.roles.includes(r) && k >= h.from && k < h.until);
  const nextHold = (r: RoleRef, k: number) => holds.filter((h) => h.roles.includes(r) && h.from > k).reduce((m, h) => Math.min(m, h.from), Infinity);
  const pts: { k: number; r: RoleRef; end: number }[] = [];
  for (const r of mounts) {
    let [period, offset] = CLOCK[r.split(/[#:]/)[0]] ?? [4, 0];
    // (a hard-driven passage re-picks twice as often)
    if (drive !== undefined && drive >= 0.6) { period = Math.max(2, period / 2); offset = Math.floor(offset / 2); }
    if (ctx.bars < period * 2) { period = Math.max(2, Math.floor(period / 2)); offset = Math.floor(offset / 2); }
    const ks = [start];
    for (let k = start + (offset || period); k < ctx.bars; k += period) ks.push(k);
    // (a mount a design stepped back comes back to its own clock as the design lets it go)
    for (const h of designs) if (h.roles.includes(r) && h.until < ctx.bars && !ks.includes(h.until)) ks.push(h.until);
    ks.sort((x, y) => x - y);
    ks.forEach((k, i) => pts.push({ k, r, end: ks[i + 1] ?? ctx.bars }));
  }
  pts.sort((x, y) => x.k - y.k || mounts.indexOf(x.r) - mounts.indexOf(y.r));
  const until = new Map<RoleRef, number>(), fedLast = new Map<RoleRef, boolean>(), altered = new Set<RoleRef>(), nFeat = new Map<RoleRef, number>();
  // the motif's mounts hold its last pose until their first re-pick after it, then come home and back
  for (const r of held?.roles ?? []) { altered.add(r); fedLast.set(r, true); }
  // the event gestures next (the music changed here); their mount does not feature over them
  const events = opts.gestures === false ? new Map<RoleRef, number[]>() : eventGestures(b, ctx, mounts, featFrom, holds);
  for (const { k, r, end: full } of pts) {
    const role = r.split(/[#:]/)[0];
    const hold = holdAt(r, k);
    if (hold) { if (hold.home) altered.delete(r); continue; }
    const end = Math.min(full, nextHold(r, k));
    if (altered.has(r)) { altered.delete(r); if (k > 0 && k + 1 <= lastFree && !holdAt(r, k + 1)) { b.on(r, "restore", { beats: 4 }, k + 1); if (b.placed) homeAt.set(r, k + 1); } }
    const evented = (events.get(r) ?? []).some((e) => e >= k && e < end);
    if (evented) altered.add(r);
    const busy = mounts.filter((m) => m !== r && (until.get(m) ?? -1) > k).length;
    let featured = false;
    if (k >= featFrom && busy < budget && (!fedLast.get(r) || (drive ?? 0) >= 0.75) && !evented) {
      const n = nFeat.get(r) ?? 0;
      const fitting = CYCLES.filter((c) => (c.roles as string[]).includes(role) && c.classes.includes(ctx.cls));
      const asked = fitting.filter((c) => opts.identity?.cycles?.includes(c.id));
      const cycles = (asked.length ? asked : fitting).map((c) => `cycle:${c.id}`);
      const gestures = (GESTURES[role] ?? []).filter((id) => fitsClass(id, ctx.cls) && (k > 0 || !MOVES.has(id)));
      const menu: string[] = [];
      for (let i = 0; i < Math.max(cycles.length, gestures.length); i++) { if (cycles[i]) menu.push(cycles[i]); if (gestures[i]) menu.push(gestures[i]); }
      for (let t = 0; t < menu.length && !featured; t++) {
        const id = rotation(ctx, `feature:${r}`, menu, n + t);
        featured = id.startsWith("cycle:") ? cycleSteps(b, ctx, r, CYCLE_BY_ID[id.slice(6)], k, Math.min(end, lastFree + 1)) : gesture(b, ctx, r, role, id, k, end, lastFree, n);
        if (featured && (id.startsWith("cycle:") || ALTERS.has(id))) altered.add(r);
      }
      if (featured) { nFeat.set(r, n + 1); until.set(r, end); }
    }
    fedLast.set(r, featured);
    if (!featured) back(r, k, end);
  }
}

/** Mounts taken for bars [from, until) of a passage; `home` if what took them brings them home itself. */
export interface Hold { roles: RoleRef[]; from: number; until: number; home: boolean; /** a design's steps that could not land (a test holds it empty) */ missed?: string[] }

/** The bar and beat `at` beats from bar L's downbeat (negative before it), or null outside the passage. */
function spotAt(ctx: Ctx, L: number, at: number): { k: number; beat: number } | null {
  const n = (i: number) => ctx.reading.bars[ctx.bar + i]?.beats ?? 4;
  let k = L, rem = at;
  while (rem < -1e-9) { k--; if (k < 0) return null; rem += n(k); }
  while (rem >= n(k) - 1e-9) { rem -= n(k); k++; if (k >= ctx.bars) return null; }
  return { k, beat: 1 + Math.max(0, rem) };
}

/** The sweeps of a passage (sweeps.ts): one at every eighth bar inside it (a shorter passage gets one landing two bars
 *  before its end, so the next look arrives out of it), the class's sweeps in a seeded turn, each on every lit mount
 *  that can play it, the other way round on every other use. Returns the stretches its mounts are taken for; a mount
 *  let go steps a beam again. The section's label names each sweep and its landing bar. */
function sweepsIn(b: Frag, ctx: Ctx, mounts: RoleRef[], from: number, back: (r: RoleRef, k: number, end: number) => void, asked?: string[], avoid: Hold[] = []): Hold[] {
  const out: Hold[] = [];
  if (!MOTIF_CLASSES.includes(ctx.cls)) return out;
  const lastFree = ctx.bars - 2;
  const lands: number[] = [];
  const every = ctx.drive !== undefined && ctx.drive >= 0.7 ? 4 : 8;
  for (let k = every; k <= lastFree; k += every) lands.push(k);
  if (!lands.length && ctx.bars >= 6) lands.push(lastFree);
  const pool = mounts.filter((r) => !r.includes(":"));
  // the sweeps this passage's lit mounts can play, so the turn is taken among those (never the same one twice running
  // while another fits)
  const able = SWEEPS.filter((s) => s.classes.includes(ctx.cls) && (!s.dropOnly || ctx.fn === "drop") && pool.filter((r) => (s.roles as string[]).includes(r.split("#")[0])).length >= s.min);
  // (a drop's identity lands its own sweeps where any of them fits)
  const own = able.filter((s) => asked?.includes(s.id));
  const menu = own.length ? own : able;
  if (!menu.length || !pool.length) return out;
  // each landing's turn is a place in the library's own list (the song's seed, then one on for every big passage and
  // every landing), taken by the next sweep from there that fits and was not the one just played
  const first = hashKey(ctx.song.seed, "sweep") + (ctx.turn ?? ctx.ret + ctx.nth);
  let last = ctx.memo?.sweep ?? "";
  lands.forEach((L, j) => {
    const backwards = (hashKey(ctx.song.seed, "sweep-way") + (ctx.turn ?? ctx.ret + ctx.nth) + j) % 2 === 1;
    const order = SWEEPS.map((_, t) => SWEEPS[(first + j + t) % SWEEPS.length]).filter((s) => menu.includes(s));
    for (const s of [...order.filter((x) => x.id !== last), ...order.filter((x) => x.id === last)]) {
      if (L - s.lead < Math.max(1, from)) continue;
      // (never across a phrase a design has taken)
      if (avoid.some((h) => L - s.lead < h.until && L + s.tail > h.from)) continue;
      // a pass through the lens is rare: two a song
      if (s.lens && ((ctx.memo?.lens ?? 0) >= 2 || !b.may("lens"))) continue;
      // (the song's budget: a sweep is a moment, counted)
      if (!b.may("sweeps")) break;
      const hold = placeSweep(b, ctx, s, pool, L, backwards, back);
      if (hold) { out.push(hold); last = s.id; if (ctx.memo) { ctx.memo.sweep = s.id; if (s.lens) ctx.memo.lens = (ctx.memo.lens ?? 0) + 1; } break; }
    }
  });
  return out;
}

/** One sweep landing on bar L of the passage, on every mount of `pool` that can play it (null if too few can, or
 *  nothing landed): its steps placed, the ledger charged, the section's label naming it, its mounts stepping a beam
 *  again when it lets them go. */
export function placeSweep(b: Frag, ctx: Ctx, s: Sweep, pool: RoleRef[], L: number, backwards: boolean, back?: (r: RoleRef, k: number, end: number) => void): Hold | null {
  const roleOf = (r: RoleRef) => r.split("#")[0];
  const lastFree = ctx.bars - 2;
  const roles = pool.filter((r) => (s.roles as string[]).includes(roleOf(r))).sort((x, y) => (s.roles as string[]).indexOf(roleOf(x)) - (s.roles as string[]).indexOf(roleOf(y)));
  if (roles.length < s.min) return null;
  let placed = false, home = false;
  roles.forEach((r, i) => {
    for (const st of s.steps(roleOf(r) as never, i, roles.length, backwards, ctx.cls)) {
      const at = spotAt(ctx, L, st.at);
      if (!at || at.k < 1 || at.k > lastFree) continue;
      b.on(r, st.prog, { ...(st.args ?? {}), beat: at.beat }, at.k);
      if (b.placed) { placed = true; if (st.prog === "restore") home = true; }
    }
  });
  if (!placed) return null;
  const until = Math.min(ctx.bars, L + s.tail);
  if (back && until < ctx.bars) for (const r of roles) back(r, until, ctx.bars);
  b.spend({ sweeps: 1, ...(s.lens ? { lens: 1 } : {}) });
  b.tag(`sweep ${s.id}${backwards ? " back" : ""} @${ctx.bar + L}`);
  return { roles, from: L - s.lead, until, home };
}

/** The big designs of a passage (designs.ts): where the rules drive a big passage hard enough (a chorus, a drop, an
 *  instrumental), a phrase of it is a design's, in turn with the backing's own motions: one phrase, two in a passage of
 *  twenty-four bars or more, never the passage's first phrase or its last bar, clear of the motif. The designs take
 *  turns across the song (the seed's order, the next after the last played that this passage can stage). Returns the
 *  phrases taken, holding the look's own laser mounts. */
function designsIn(b: Frag, ctx: Ctx, mounts: RoleRef[], from: number): Hold[] {
  if (ctx.voiceFirst || ctx.drive === undefined || ctx.drive < DESIGN_DRIVE || !DESIGN_FNS.includes(ctx.fn) || !MOTIF_CLASSES.includes(ctx.cls)) return [];
  const first = Math.max(4, Math.ceil((from + 1) / 4) * 4);
  const ks: number[] = [];
  for (let k = first; k + 4 <= ctx.bars - 1; k += 4) ks.push(k);
  if (!ks.length) return [];
  const s0 = hashKey(ctx.song.seed, `design:${ctx.bar}`);
  const at = ctx.bars >= 24 && ks.length >= 3 ? [ks[s0 % Math.ceil(ks.length / 2)], ks[ks.length - 1 - (s0 % Math.floor(ks.length / 2))]] : [ks[s0 % ks.length]];
  if (at.length === 2 && at[1] - at[0] < 8) at.pop();
  const keys = b.lasers().keys.map((r) => r.split(/[#:]/)[0]);
  const order = [...DESIGNS].sort((x, y) => hashKey(ctx.song.seed, `design:${x.id}`) - hashKey(ctx.song.seed, `design:${y.id}`));
  const out: Hold[] = [];
  for (const k of at) {
    const used = ctx.memo?.designs ?? [];
    const last = used[used.length - 1];
    const start = last ? order.findIndex((d) => d.id === last) + 1 : 0;
    const turn = order.map((_, i) => order[(start + i) % order.length]).filter((d) => d.classes.includes(ctx.cls) && d.parts.every((p) => !keys.includes(p.role)));
    for (const d of [...turn.filter((x) => x.id !== last), ...turn.filter((x) => x.id === last)]) {
      const h = placeDesign(b, ctx, d, k, mounts, used.filter((x) => x === d.id).length % 2 === 1);
      if (h) { out.push(h); if (ctx.memo) (ctx.memo.designs ??= []).push(d.id); break; }
    }
  }
  return out;
}

/** How much the song turns on the downbeat of bar k of the passage (the owner on the orbit, 2026-11-11: "a stand out,
 *  especially with where it hit in the song"): a drum fill into it (2), the loudness surging or crossing the song's loud
 *  line there (2), a part coming in, the band falling away (1 each, 2 at most), the voice coming back or leaving (1), the
 *  lead starting to lead (1), a major phrase of the reading (1). */
export function turnAt(ctx: Ctx, k: number): number {
  const bars = ctx.reading.bars, i = ctx.bar + k, x = bars[i], p = bars[i - 1];
  if (!x || !p) return 0;
  let s = 0, lv = 0;
  if (fillsIn(ctx).includes(k - 1)) s += 2;
  for (const l of ctx.reading.levels) if (l.bar === i) lv += l.type === "surge" || l.type === "up" ? 2 : l.type === "enter" || l.type === "fall" || l.type === "leave" ? 1 : 0;
  s += Math.min(2, lv);
  if (x.voice !== p.voice && x.voice !== "none" && p.voice !== "none") s += 1;
  if (x.leads && !p.leads) s += 1;
  if (ctx.reading.phrases.some((ph) => ph.bar === i && ph.major)) s += 1;
  return s;
}

/** The down designs of a passage (designs.ts DOWN_DESIGNS: the centre row brought down onto the crowd and onto the deck;
 *  the owner on the emitters tour, 2026-11-11: "i didn't see the center truss lasers pointing down very often"): where
 *  the rules drive a big passage hard enough for a design, the phrase whose downbeat turns the most (`turnAt`, DOWN_TURN
 *  and up), clear of the motif and a phrase clear of the passage's other designs, which keep their places. One a
 *  passage at most; they take turns across the song (the seed's order, never the one just played while the other fits). */
function downIn(b: Frag, ctx: Ctx, mounts: RoleRef[], from: number, taken: Hold[]): Hold[] {
  if (ctx.voiceFirst || ctx.drive === undefined || ctx.drive < DESIGN_DRIVE || !DESIGN_FNS.includes(ctx.fn) || !MOTIF_CLASSES.includes(ctx.cls)) return [];
  // (never in the tunnel, the second drop: the owner's "REALLY good" sequence at Becoming Insane's 90, as it is)
  if (b.f.treatment === "drop.movement") return [];
  // the phrases it may take: inside the passage on its own phrase turns, scored by how much the song turns there, and
  // the passage's closing phrase, scored as a turn (the song moves on as it ends) and by how much the next passage's
  // downbeat turns; clear of the motif, and of the passage's other designs: a phrase before one, or straight after it
  // (the look's lasers stay out across the two: its step back is written after the other's way back, so it holds)
  const cands: { k: number; s: number }[] = [];
  for (let k = Math.max(4, Math.ceil((from + 1) / 4) * 4); k + 4 <= ctx.bars - 1; k += 4) cands.push({ k, s: turnAt(ctx, k) });
  const close = ctx.bars - 4;
  if (close >= Math.max(4, from + 1)) cands.push({ k: close, s: DOWN_TURN + turnAt(ctx, ctx.bars) });
  let best = -1, most = 0;
  for (const { k, s } of cands) {
    if (taken.some((h) => k > h.from + 1 - 8 && k < h.until)) continue;
    if (s > most || (s === most && k > best)) { best = k; most = s; }
  }
  if (best < 0 || most < DOWN_TURN) return [];
  const keys = b.lasers().keys.map((r) => r.split(/[#:]/)[0]);
  const order = [...DOWN_DESIGNS].sort((x, y) => hashKey(ctx.song.seed, `down:${x.id}`) - hashKey(ctx.song.seed, `down:${y.id}`));
  const used = ctx.memo?.downs ?? [];
  const last = used[used.length - 1];
  const start = last ? order.findIndex((d) => d.id === last) + 1 : 0;
  const turn = order.map((_, i) => order[(start + i) % order.length]).filter((d) => d.classes.includes(ctx.cls) && d.parts.every((p) => !keys.includes(p.role)));
  for (const d of [...turn.filter((x) => x.id !== last), ...turn.filter((x) => x.id === last)]) {
    const h = placeDesign(b, ctx, d, best, mounts, used.filter((x) => x === d.id).length % 2 === 1);
    if (h) { if (ctx.memo) (ctx.memo.downs ??= []).push(d.id); return [h]; }
  }
  return [];
}

/** One design on the phrase from bar k of the passage: the look's other lit laser mounts step back to dark over the two
 *  beats before it and come back to their level over its last two; each of the design's mounts is set up (its pose and
 *  colours from the look's palette, travelling in the dark where the look leaves it dark) to arrive on the phrase's
 *  downbeat and plays its part; a mount the look lights comes home to it after, the rest go out. Null if nothing
 *  landed. */
export function placeDesign(b: Frag, ctx: Ctx, d: Design, k: number, mounts: RoleRef[], back: boolean): Hold | null {
  if (k < 1 || k + 4 > ctx.bars) return null;
  const base = (r: RoleRef) => r.split(/[#:]/)[0];
  let len = 0; for (let j = k; j < k + 4; j++) len += ctx.reading.bars[ctx.bar + j]?.beats ?? 4;
  const lit = new Set(mounts.map(base));
  const mine = new Set<string>(d.parts.map((p) => p.role));
  const colours = ctx.song.palette.scene(b.lookId(), FAMILY[ctx.fn] ?? "mid");
  const scale = ctx.cls === "mid" ? 0.85 : 1;
  const missed: string[] = [];
  const place = (ref: RoleRef, prog: string, args: Record<string, unknown>, at: number): boolean => {
    const x = spotAt(ctx, k, at);
    if (x) b.on(ref, prog, { ...args, beat: x.beat }, x.k);
    if (!x || !b.placed) { missed.push(`${ref} ${prog} at ${at}`); return false; }
    return true;
  };
  // the design's mounts set up first (one pose a mount, arriving on the phrase's downbeat), so nothing lands where
  // they cannot travel
  const setUp = new Set<string>();
  for (const p of d.parts) {
    if (setUp.has(p.role)) continue;
    const slots = p.slots.map((sl) => colours[sl]);
    const pose = typeof p.pose === "function" ? p.pose(back) : p.pose;
    if (!place(p.role, "laser-pose", { pose: { ...pose, ...(slots.length > 1 ? { colours: slots } : { hex: slots[0] }) }, beats: d.setup ?? 2 }, 0)) return null;
    setUp.add(p.role);
  }
  // the look's own lasers step back for the phrase and come back after it (unless the passage ends with it: the next
  // look brings its own)
  const ends = k + 4 >= ctx.bars;
  for (const r of mounts) if (!mine.has(base(r))) { place(r, "laser-out", { beats: 2 }, -2); if (!ends) place(r, "relight", { beats: 2 }, len - 2); }
  const first = new Set<string>(), home = new Set<string>();
  for (const p of d.parts) {
    const ref = (p.members ? `${p.role}:${p.members}` : p.role) as RoleRef;
    // (a second part on one mount, its members: its own colour)
    if (first.has(p.role)) place(ref, "laser-tint", { hex: colours[p.slots[0]], beats: 0 }, 0);
    first.add(p.role);
    for (const st of p.steps(ctx.cls, back, len)) {
      const args: Record<string, unknown> = { ...(st.args ?? {}) };
      if (st.prog === "laser-in") args.value = Math.round(p.level * scale * 100) / 100;
      if (st.prog === "spoke-step" && !ctx.song.lanes.has("kick")) continue;
      // a mount the look lights comes home to its look's place and level instead of going out (once a mount)
      if (st.prog === "laser-out" && lit.has(p.role)) { place(ref, "relight", { beats: 2 }, st.at); if (!home.has(p.role)) { home.add(p.role); place(p.role, "restore", { beats: 2 }, len); } continue; }
      place(st.whole ? p.role : ref, st.prog, args, st.at);
    }
  }
  if (d.camera) (b.f.shots ??= []).push({ bar: ctx.bar + k, bars: 4, preset: d.camera, note: `shot: ${d.camera} for the ${d.id} (the roof carries it)` });
  b.tag(`design ${d.id}${back ? " back" : ""} @${ctx.bar + k}`);
  return { roles: mounts, from: k - 1, until: k + 4, home: false, missed };
}

/** A gesture of one mount over bars [k, end): true if it was placed. */
function gesture(b: Frag, ctx: Ctx, r: RoleRef, role: string, id: string, k: number, end: number, lastFree: number, n: number): boolean {
  const last = Math.min(end - 1, lastFree);
  if (id === "stab") {
    // the stab (Prism's figure): on each downbeat of the stretch the fans snap out, and ease home over the bar (in,
    // on every other turn); the mount is home again when its turn ends
    let ok = false;
    for (let j = Math.max(k, 1); j < end && j <= lastFree; j++) {
      b.on(r, "stab", { beat: 1, fan: n % 2 ? 16 : -18 }, j);
      if (!b.placed) continue;
      ok = true;
      b.on(r, "restore", { beat: 4, beats: 2 }, j);
    }
    if (ok) b.on(r, "full-fan", {}, k);
    return ok;
  }
  if (id === "dip") {
    if (k + 2 > lastFree) return false;
    b.on(r, "full-fan", {}, k).on(`${role}:sides` as RoleRef, "dip", {}, k + 1);
    const ok = b.placed;
    b.on(`${role}:sides` as RoleRef, "dip", { job: "over-crowd", fan: 0 }, Math.max(k + 2, last));
    return ok;
  }
  if (id === "book-open" || id === "rise") {
    if (last <= k) return false;
    b.on(r, "full-fan", {}, k).on(r, id, id === "rise" ? { job: "sky", fan: 24, beats: (last - k) * 4 } : { beats: (last - k) * 4 }, last);
    return b.placed;
  }
  if (MOVES.has(id)) {
    if (Math.max(k, 1) > lastFree) return false;
    b.on(r, "full-fan", {}, k).on(r, id, {}, Math.max(k, 1));
    return b.placed;
  }
  if (WHOLE.has(id)) b.on(r, "full-fan", {}, k);
  b.on(r, id, { beats: id === "beam-fill" ? (end - k) * 4 : undefined, order: id === "beam-walk" ? "mirrored" : undefined, seed: id === "beam-hop" ? 3 + n : undefined }, k);
  return b.placed;
}

/** The beats a stepping figure may land on over bars [k0, k1) of the passage: the kick lane's hits (on the quarter
 *  beat), every beat where the kick is out; never in the passage's first bar (the look arrives there). `at` counts
 *  beats from bar k0. */
function kickSpots(ctx: Ctx, k0: number, k1: number): { k: number; beat: number; at: number }[] {
  const kicks = laneHits(ctx, "kick");
  const spots: { k: number; beat: number; at: number }[] = [];
  let at = 0;
  for (let k = k0; k < k1; k++) {
    const x = ctx.reading.bars[ctx.bar + k];
    if (!x) continue;
    const len = (x.end - x.start) / Math.max(1, x.beats);
    const hits = x.kick ? [...new Set(kicks.filter(([t]) => t >= x.start - 0.02 && t < x.end - 0.02).map(([t]) => Math.max(1, Math.min(x.beats, 1 + Math.round(((t - x.start) / len) * 4) / 4))))] : [];
    if (k > 0) for (const beat of hits.length ? hits : Array.from({ length: x.beats }, (_, i) => i + 1)) spots.push({ k, beat, at: at + beat - 1 });
    at += x.beats;
  }
  return spots;
}

/** Steps poses on roles over bars [k0, k1): on the kick spots, at least `gap` beats apart, `steps` of them spread over
 *  the stretch (at least `gap` apart); the bar after the last step, or -1 if none landed. */
function stepPoses(b: Frag, ctx: Ctx, roles: RoleRef[], poses: Record<string, unknown>[], k0: number, k1: number, pace: { gap: number; glide: number }, steps: number, spread = true, onStep?: (k: number, beat: number) => void): number {
  const spots = kickSpots(ctx, k0, k1);
  if (!spots.length) return -1;
  const span = spots[spots.length - 1].at - spots[0].at;
  const n = Math.max(1, Math.min(steps, Math.floor(span / pace.gap) + 1));
  const every = spread ? Math.max(pace.gap, span / n) : pace.gap;
  let next = spots[0].at, placed = 0, lastBar = -1;
  for (const p of spots) {
    if (p.at + 1e-6 < next || placed >= n) continue;
    b.on(roles, "laser-pose", { pose: poses[placed % poses.length], beat: p.beat, beats: pace.glide }, p.k);
    if (b.placed) { placed++; next = p.at + every; lastBar = p.k; onStep?.(p.k, p.beat); }
  }
  return lastBar < 0 ? -1 : lastBar + 1;
}

/** A step cycle on one mount over bars [k0, k1): its poses in order, at most two passes; true if a step landed. */
function cycleSteps(b: Frag, ctx: Ctx, r: RoleRef, c: Cycle | undefined, k0: number, k1: number): boolean {
  if (!c || k1 <= k0) return false;
  // the stepping beam's mask is cleared for the cycle (a pose that sets its own mask keeps it)
  b.on(r, "full-fan", {}, k0);
  return stepPoses(b, ctx, [r], c.poses, k0, k1, paceOf(c, ctx.cls), c.poses.length * 2) >= 0;
}

/** The mounts a motif holds and the bar it lets go. */
interface Held { roles: RoleRef[]; until: number; motif: string }
/** The order a growing motif reaches the mounts. */
const REACH = ["stage-lasers", "centre-lasers", "high-lasers", "house-lasers", "deck-lasers", "pillar-lasers", "side-lasers", "bar-lasers", "rear-lasers"];

/** The song's motif at the head of a chorus or a drop (motifs.ts): the seed's motif, or the next one the look's lit
 *  mounts can play; one mount the first time (two in a drop), one more each return, every one that can from the third;
 *  backwards on every other return. Its steps land on the kicks from bar `from`, a step every bar in the mid class and
 *  every two beats above it; the passage's own features wait for it. */
function motif(b: Frag, ctx: Ctx, from = 1): Held | null {
  if (!MOTIF_CLASSES.includes(ctx.cls) || ctx.bars < from + 4) return null;
  const lit = b.lasers().lit.filter((r) => !r.includes(":")).sort((x, y) => REACH.indexOf(x.split("#")[0]) - REACH.indexOf(y.split("#")[0]));
  const n = ctx.fn === "drop" ? ctx.nth : ctx.ret;
  const first = hashKey(ctx.song.seed, "motif") % MOTIFS.length;
  for (let i = 0; i < MOTIFS.length; i++) {
    const m = MOTIFS[(first + i) % MOTIFS.length];
    const can = lit.filter((r) => (m.roles as string[]).includes(r.split("#")[0]));
    if (!can.length) continue;
    const roles = can.slice(0, n >= 2 ? can.length : Math.min(can.length, (ctx.fn === "drop" ? 2 : 1) + n));
    const poses = n % 2 ? [...m.poses].reverse() : m.poses;
    // (several mounts move as one: at least a beat of travel, where one mount's cycle may snap in half)
    const pace = { gap: Math.max(2, STEP[ctx.cls].gap, m.pace?.gap ?? 0), glide: Math.max(1, STEP[ctx.cls].glide, m.pace?.glide ?? 0) };
    if (poses.some((p) => p.mask === undefined)) b.on(roles, "full-fan", {}, from);
    // the wall answers each step of the motif (Prism's last polish item): a lift of a third, gone in two beats
    const until = stepPoses(b, ctx, roles, poses, from, Math.min(ctx.bars - 2, from + 4), pace, poses.length, false, (k, beat) => b.cue({ bar: ctx.bar + k, beat, roles: "wall", action: "wall", params: { lift: 0.35 }, duration_beats: 2, note: "the wall answers the motif" }));
    if (until < 0) return null;
    b.tag(`motif ${m.id}${n % 2 ? " backwards" : ""} on ${roles.length} mount${roles.length > 1 ? "s" : ""}`);
    return { roles, until: Math.max(until, from + 2), motif: m.id };
  }
  return null;
}

/** The event gestures over a passage (motifs.ts): on a drum fill a mount gathers to a point on the fill's first kick
 *  and pops open on the downbeat after it; where a part comes in and stays, a mount narrows on its entry and blooms open over the next bar. One a
 *  phrase at most, never in the passage's first or last bar, never on a mount the motif holds. The bars each mount
 *  gestured in. */
function eventGestures(b: Frag, ctx: Ctx, mounts: RoleRef[], from: number, holds: Hold[]): Map<RoleRef, number[]> {
  const out = new Map<RoleRef, number[]>();
  if (!MOTIF_CLASSES.includes(ctx.cls)) return out;
  const all = mounts.filter((r) => !r.includes(":"));
  /** the mounts nothing has taken over bars [k, k + 2] */
  const freeAt = (k: number) => all.filter((r) => !holds.some((h) => h.roles.includes(r) && k + 2 >= h.from && k < h.until));
  if (!all.length) return out;
  const pace = { gap: STEP[ctx.cls].gap, glide: STEP[ctx.cls].glide };
  const lastFree = ctx.bars - 2;
  const used = new Set<number>();
  const take = (k: number) => { const ph = Math.floor(k / 4); if (used.has(ph)) return false; used.add(ph); return true; };
  const mark = (r: RoleRef, k: number) => (out.get(r) ?? out.set(r, []).get(r)!).push(k);
  let g = 0;
  for (const k of fillsIn(ctx)) {
    const free = freeAt(k);
    if (k < Math.max(from, 1) || k + 1 > lastFree || !free.length || !take(k)) continue;
    const r = free[(hashKey(ctx.song.seed, `pop:${ctx.bar}`) + g++) % free.length];
    const spot = kickSpots(ctx, k, k + 1)[0];
    b.on(r, "laser-pose", { pose: GATHER, beat: spot?.beat ?? 1, beats: pace.glide }, k);
    if (!b.placed) continue;
    b.on(r, "laser-pose", { pose: POP, beat: 1, beats: Math.min(1, pace.glide) }, k + 1);
    mark(r, k); mark(r, k + 1);
  }
  for (const e of ctx.reading.levels) {
    if (e.type !== "enter" || e.bar < ctx.bar + Math.max(from, 1) || e.bar > ctx.bar + lastFree - 2) continue;
    const k = e.bar - ctx.bar;
    const free = freeAt(k);
    if (k < from || !free.length || !take(k)) continue;
    const r = free[(hashKey(ctx.song.seed, `bloom:${ctx.bar}`) + g++) % free.length];
    b.on(r, "laser-pose", { pose: BLOOM_FROM, beat: Math.max(1, Math.min(4, Math.round(e.beat))), beats: pace.glide }, k);
    if (!b.placed) continue;
    // (open over the bar after the entry, arriving on the downbeat after that)
    b.on(r, "laser-pose", { pose: BLOOM_TO, beat: 1, beats: ctx.reading.bars[e.bar + 1]?.beats ?? 4 }, k + 2);
    mark(r, k + 2);
    mark(r, k); mark(r, k + 1);
  }
  return out;
}

const MOVES = new Set(["cones", "windmill", "book-open", "dip", "rise"]);
const fitsClass = (id: string, cls: Cls) => PROGRAMME_BY_ID[id]?.tags.classes.includes(cls) ?? false;

/** One head cluster per phrase changes its shape (the busy classes two or three): the class's shapes in rotation. */
/** A bar's beat in seconds (the reading's; the song's tempo where the reading has no such bar). */
const beatSecs = (ctx: Ctx, bar: number) => { const x = ctx.reading.bars[bar]; return x ? (x.end - x.start) / Math.max(1, x.beats) : 60 / Math.max(40, ctx.song.tempo); };

function headPhrases(b: Frag, ctx: Ctx, movers: { role: RoleRef; menu: string[]; sky?: boolean }[]): void {
  const n = Math.min(movers.length, Math.max(MOVERS[ctx.cls].heads, ctx.drive !== undefined ? Math.round(ctx.drive * movers.length) : 0));
  phrases(ctx, 4).forEach((k, p) => {
    for (let i = 0; i < n; i++) {
      const m = movers[(p * n + i) % movers.length];
      const id = rotation(ctx, `heads:${m.role}`, m.menu, p);
      if (id.startsWith("row:")) rowPattern(b, ctx, m.role, id.slice(4) as "comb" | "serpent" | "scatter", k, p);
      else if (id === "ballyhoo" && (ctx.bars - k < 3 || (ctx.drive !== undefined && beatSecs(ctx, ctx.bar + k) < 0.3))) b.on(m.role, "tilt-wave", { duration: (ctx.bars - k) * 4 }, k);
      else if (id === "ballyhoo") b.on(m.role, "ballyhoo", { jobs: m.sky ? BALLY_SKY : BALLY_HOUSE, seed: 7 + p, duration: Math.min(24, (ctx.bars - k) * 4 - 4) }, k);
      else b.on(m.role, id, { duration: Math.min(16, (ctx.bars - k) * 4) }, k);
    }
  });
}

/** A row pattern on a row of heads over the phrase from bar k (the rig's row patterns): the row keeps the place its
 *  look gave it and its heads lean by a pattern along it, a step on each of the phrase's next three downbeats. A comb
 *  is a criss-cross, its other phase, and back; a serpent a wave moved a quarter of its length each bar; a scatter two
 *  frozen scatters and then every head on one point. The row comes home on the next phrase's downbeat where the
 *  passage runs that far (else the next look takes it). */
function rowPattern(b: Frag, ctx: Ctx, role: RoleRef, kind: "comb" | "serpent" | "scatter", k: number, p: number): void {
  const lastFree = ctx.bars - 2;
  const here = { job: "$look" };
  const poses: Record<string, unknown>[] = kind === "comb" ? [{ ...here, fan: 12, profile: "zig" }, { ...here, fan: 12, profile: "weave" }, { ...here, fan: 12, profile: "zig" }]
    : kind === "serpent" ? [0, 0.25, 0.5].map((phase) => ({ ...here, fan: 12, profile: "wave", cycles: 1, phase }))
      : [{ ...here, fan: 16, profile: "scatter", seed: 1 + p }, { ...here, fan: 16, profile: "scatter", seed: 11 + p }, { job: "focus:air-front", fan: 0 }];
  let moved = false;
  poses.forEach((pose, i) => { const at = k + 1 + i; if (at <= lastFree) { b.on(role, "aim-pose", { pose, beats: 2 }, at); moved ||= b.placed; } });
  if (moved && k + 4 <= lastFree) b.on(role, "restore", { beats: 2 }, k + 4);
}

/** The selections a stepping fan's beams take, by turn. */
const SPOKE_ORDERS = ["open", "star", "close", "split"];

const CONVERGE_ROLES: RoleRef[] = ["frame", "house", "backlight", "upper", "pipes", "legs", "spot"];

export const PASSAGES: Treatment[] = [
  {
    id: "intro.title", kind: "passage",
    tags: { classes: ALL, fns: ["intro"], from: [{ sheet: "someone-like-you", looks: ["intro"] }, { sheet: "losing-my-religion", looks: ["intro"] }, { sheet: "sk8er-boi", looks: ["intro"] }, { sheet: "becoming-insane", looks: ["riff"] }, { sheet: "sandstorm", looks: ["intro"] }], note: "the title card over a dark stage; the lead's keys low; the first light finds the band as the music arrives (the wash with the lead, the frame with the kick, the shafts on the second half)" },
    write(ctx) {
      const b = new Frag(ctx, "intro.title").wear("dark-title");
      if (ctx.song.lead) b.on("wash", "lit", { value: 0.3, beats: 8 });
      const firstKit = barsIn(ctx).find((x) => x.kit)?.k;
      if (firstKit !== undefined && !QUIET(ctx.cls)) {
        b.on("frame", "lit", { value: lvl(ctx, 0.3, 0.5, 0.7), beats: 0 }, firstKit).on("frame", "kick-pump", {}, firstKit);
        if (ctx.song.lanes.has("snare")) b.on("legs", "lit", { value: 0.5, beats: 2 }, firstKit).on("legs", "snare-hits", {}, firstKit);
      } else if (firstKit !== undefined) b.on("pipes", "lit", { value: 0.2, beats: 8 }, firstKit).on("pipes", "kick-pump", {}, firstKit);
      if (ctx.bars >= 8) b.on(QUIET(ctx.cls) ? "pipes" : "shafts", "lit", { value: QUIET(ctx.cls) ? 0.18 : 0.5, beats: 4 }, half(ctx));
      const sungAt = barsIn(ctx).find((x) => x.voice === "sings")?.k;
      if (sungAt !== undefined) b.on("spot", "lit", { value: 0.45, beats: 4 }, sungAt).on("wash", "voice-breathe", { lane: ctx.song.voice?.lane }, sungAt);
      return b.done();
    },
  },
  {
    id: "intro.beatless", kind: "passage",
    tags: { classes: ["slow", "mid", "fast", "frantic"], fns: ["intro"], needs: ["no-kit"], from: [{ sheet: "children", looks: ["dawn"], programmes: ["descend", "dawn-fill", "moon-in", "title-in"] }], note: "a beatless opening as one slow motion: the stage lasers appear with the pad high in the sky, fill in from the middle and descend over the whole passage to lie over the crowd as the beat arrives; the noise on the wall's oscilloscope, the title on the second half" },
    write(ctx) {
      const b = new Frag(ctx, "intro.beatless").wear("dark-title", ctx.bar, ctx.bars, 0, { wall: ["scope"], roles: { "stage-lasers": { level: 0, job: "sky", formation: ["fan"], slots: ["secondary"] } } });
      const fillAt = Math.min(1, ctx.bars - 1), beats = Math.max(8, (ctx.bars - 1) * 4);
      b.on("stage-lasers", "beam-fill", { beats }, fillAt).on("stage-lasers", "laser-in", { value: 0.3, beats: 16 }, fillAt);
      // the one motion: from the sky down to over the crowd, arriving on the passage's last bar
      if (ctx.bars >= 3) b.on("stage-lasers", "rise", { job: "over-crowd", fan: -20, beats: (ctx.bars - 2) * 4 }, ctx.bars - 1);
      b.on("upper", "lit", { value: 0.2, beats: 16 }, Math.min(1, ctx.bars - 1)).on("upper", "drift-tilt", {}, Math.min(1, ctx.bars - 1));
      b.on("pipes", "lit", { value: 0.16, beats: 8 }, half(ctx)).on("pipes", "sway", {}, half(ctx));
      b.cue({ bar: ctx.bar + half(ctx), beat: 2, roles: "wall", action: "wall", params: { programme: "title", text: "$title", font: ctx.song.face.font, ...(ctx.song.face.weight ? { weight: ctx.song.face.weight } : {}), size: 0.4, ...coverTitle(ctx.song), intensity: 1, hex: ctx.song.palette.base.secondary, light: 0.06, in: 6 }, duration_beats: 0, note: "the title on the second half" });
      return b.done();
    },
  },
  {
    id: "verse.columns", kind: "passage",
    tags: { classes: ["still", "slow", "mid"], fns: ["verse", "instrumental", "intro"], from: [{ sheet: "someone-like-you", looks: ["verse"], bars: [[8, 31], [62, 77]] }, { sheet: "losing-my-religion", looks: ["verse"], bars: [[9, 24], [49, 64]] }, { sheet: "children", looks: ["riff"], bars: [[2, 17]] }], note: "a quiet verse as three scenes in one frame: columns on the band, the wash on the voice, the pipes opening over the first phrase and leaning out over the heads on the third, the first house truss glowing in, slow sways some of the time" },
    write(ctx) {
      const b = new Frag(ctx, "verse.columns").wear("columns");
      pulse(b, ctx, { kick: ["pipes"], flash: ["legs"], shimmer: ["frame"] });
      if (kit(ctx) && ctx.song.lead) b.on("frame", "lead-shimmer", { lane: leadLane(ctx) });
      b.on("frame", "halo", {}, Math.min(8, ctx.bars - 1));
      if (ctx.bars >= 8) b.on("pipes", "sweep", { job: "sky", fan: 14, beats: 8 }, 2).on("pipes", "sway", {}, 4);
      if (ctx.bars >= 16) b.on("pipes", "sweep", { job: "over-crowd", fan: 14, beats: 8 }, 10);
      b.on("house#1", "lit", { value: 0.15, beats: 8 }, ctx.bars >= 16 ? 12 : half(ctx));
      return b.done();
    },
  },
  {
    id: "verse.silhouette", kind: "passage",
    tags: { classes: ["mid", "fast", "frantic"], fns: ["verse", "bridge"], needs: ["kick"], from: [{ sheet: "sk8er-boi", looks: ["verse"], bars: [[9, 24], [35, 50], [78, 93]] }], note: "a backlit silhouette on the kick: the backlight and the deck line stomp white over the heads, the legs flash the snare, the shafts stand as the frame's ghost; the high truss joins on the second phrase, the hats run across on the third, the backlight lifts to the sky for the turnaround; it warms, then deepens, on its returns" },
    write(ctx) {
      const pillarsAt = ctx.bars >= 8 ? half(ctx) : 0;
      const b = new Frag(ctx, "verse.silhouette").wear("silhouette", ctx.bar, ctx.bars, growthOf(ctx), pillarsAt ? { roles: { "deck-lasers": { level: 0.22, job: "sky", formation: ["pillars"], slots: ["white"] } }, enter: { "deck-lasers": pillarsAt } } : {});
      const tint = ctx.ret === 1 ? ctx.song.palette.base.warm : ctx.ret >= 2 ? ctx.song.palette.scene("silhouette", "mid").primary : null;
      if (tint) b.on(["backlight", "upper", "pipes"], "tint", { hex: tint, beats: 4 });
      b.on(["backlight", "pipes"], "kick-stomp");
      b.on("upper", "lit", { value: 0.5, beats: 2 }, ctx.ret ? 0 : 4).on("upper", "kick-stomp", {}, ctx.ret ? 0 : 4);
      pulse(b, ctx, { flash: ["legs"], snare: ["shafts"] });
      if (ctx.bars >= 12) b.on("backlight", "hat-run", { order: "left-right", duration: 32 }, 8).on("upper", "hat-run", { order: "right-left", duration: 32 }, 8).on("pipes", "scissors", { beats: 4 }, 8);
      if (ctx.ret >= 1 && ctx.bars >= 8) b.on("legs", "hat-run", { order: "sides", width: 0.5 }, ctx.ret >= 2 ? 4 : 8);
      if (ctx.ret >= 2) b.on("house#3", "lit", { value: 0.4, beats: 2 }).on("house#3", "kick-stomp");
      if (ctx.bars >= 8) b.on("backlight", "sweep", { job: "sky", fan: 14, beats: 8 }, ctx.bars - 2);
      // the second half: single white pillars rise from the deck and step on the kick (a laser that plays the drummer,
      // not a light on steadily)
      if (pillarsAt) laserMotion(b, ctx, { gestures: false, from: pillarsAt });
      return b.done();
    },
  },
  {
    id: "verse.groove", kind: "passage",
    tags: { classes: ["mid", "fast", "frantic"], fns: ["verse", "instrumental", "intro"], needs: ["kick"], from: [{ sheet: "becoming-insane", looks: ["groove"], bars: [[16, 22], [24, 30], [32, 38]] }, { sheet: "children", looks: ["beat", "groove"], bars: [[36, 67]] }], note: "the groove: a backlight tunnel pumping on the kick, the hats running across the legs, the snare on the shafts, a beam stepping along the stage lasers on every kick with its path changing each phrase; the house truss waves" },
    write(ctx) {
      const b = new Frag(ctx, "verse.groove").wear("backlight-groove");
      pulse(b, ctx, { kick: ["frame", "backlight"], deep: ["pipes"], snare: ["shafts"], hats: "legs", lasers: true });
      headPhrases(b, ctx, [{ role: "house#1", menu: ctx.cls === "mid" ? ["drift-tilt", "tilt-wave", "halo"] : ["tilt-wave", "circle", "can-can"] }, { role: "backlight", menu: ctx.cls === "mid" ? ["sway", "tilt-wave"] : ["tilt-wave", "circle"] }]);
      laserMotion(b, ctx);
      return b.done();
    },
  },
  {
    id: "verse.ceiling", kind: "passage",
    tags: { classes: ["slow", "mid", "fast"], fns: ["verse", "instrumental", "chorus"], needs: ["kick"], from: [{ sheet: "children", looks: ["groove"], bars: [[52, 67]] }], note: "a ceiling of beams over the heads: the house trusses' fans fill in over the first phrase and then walk on the hats; the columns pump on the kick, the pipes swell on the bass, the claps lift the house trusses and flash the shafts, the hats fall down the legs; the deck's sheets turn a quarter on a later phrase" },
    write(ctx) {
      const b = new Frag(ctx, "verse.ceiling").wear("ceiling");
      pulse(b, ctx, { kick: ["frame"], snare: ["house#1", "house#2"], flash: ["shafts"], hats: "legs" });
      if (ctx.song.lanes.has("bass")) b.on("pipes", "bass-glow");
      b.on("deck-lasers", "laser-pump");
      const fill = Math.min(4, ctx.bars);
      b.on("house-lasers", "beam-fill", { beats: fill * 4 });
      laserMotion(b, ctx, { from: fill < ctx.bars ? fill : ctx.bars, skip: [] });
      if (ctx.bars >= 12) b.on("frame", "sweep", { job: "over-crowd", fan: 10, beats: 8 }, 8);
      return b.done();
    },
  },
  {
    id: "verse.strip", kind: "passage",
    tags: { classes: ["mid", "fast", "frantic"], fns: ["verse", "instrumental", "breakdown", "build"], needs: ["kick", "bass"], from: [{ sheet: "becoming-insane", looks: ["strip"], bars: [[40, 47]] }], note: "the kick and the bass alone: the frame stomps the deck, the legs answer side to side on every beat and then every two, the house shafts join, sheets of light from the deck fill in and walk" },
    write(ctx) {
      const b = new Frag(ctx, "verse.strip").wear("strip", ctx.bar, ctx.bars, growthOf(ctx), ctx.bars > 4 ? { roles: { upper: { level: 0.4, job: "sky", fan: 8, slot: "secondary" } }, enter: { upper: 4 } } : {});
      b.on("frame", "kick-deep");
      b.on("legs", "seq", { order: "sides", width: 1, beats: Math.min(16, ctx.bars * 4) });
      if (ctx.bars > 4) b.on("legs", "seq", { order: "sides", width: 0.5, beats: (ctx.bars - 4) * 4 }, 4).on("house-shafts", "lit", { value: 0.4 }, 4).on("house-shafts", "kick-pump", {}, 4);
      b.on("deck-lasers", "laser-pump");
      if (ctx.bars > 4) b.on("upper", "kick-pump", {}, 4);
      laserMotion(b, ctx);
      if (ctx.bars >= 6) b.on("stage-lasers", "laser-in", { value: 0.4 }, ctx.bars - 1).on("stage-lasers", "beam-fill", { beats: 4 }, ctx.bars - 1);
      return b.done();
    },
  },
  {
    id: "verse.pools", kind: "passage",
    tags: { classes: ["slow", "mid", "fast"], fns: ["verse", "intro", "breakdown", "instrumental", "outro"], needs: ["bass"], from: [{ sheet: "children", looks: ["tide"], bars: [[18, 33]] }], note: "the tide: pools of light on the crowd swelling with each bass note, the hats twinkling on the legs, the lead over the crowd one beam a note, the pipes leaning out over the heads on the third phrase" },
    write(ctx) {
      const b = new Frag(ctx, "verse.pools").wear("pools");
      b.on(["house#1", "house#2"], "bass-tide");
      if (ctx.song.lanes.has("hihat")) b.on("legs", "hat-twinkle");
      if (ctx.song.lead) b.on("frame", "lead-shimmer", { lane: leadLane(ctx) });
      b.on("frame", "halo").on("upper", "drift-tilt").on("pipes", "sway");
      if (ctx.bars >= 12) b.on("pipes", "sweep", { job: "over-crowd", fan: 10, beats: 8 }, 6);
      if (ctx.bars >= 14) b.on("backlight", "lit", { value: 0.12, beats: 8 }, 12);
      if (sings(ctx)) b.on("wash", "voice-breathe", { lane: ctx.song.voice?.lane });
      return b.done();
    },
  },
  {
    id: "build.pre", kind: "passage",
    tags: { classes: ["still", "slow", "mid", "fast"], fns: ["build"], needs: ["voice"], from: [{ sheet: "sk8er-boi", looks: ["pre"], bars: [[94, 100]] }, { sheet: "someone-like-you", looks: ["pre"], bars: [[32, 39], [78, 86]] }, { sheet: "someone-like-you", looks: ["build"], bars: [[122, 129]] }], note: "the pre-chorus: subtract, then build: a few elements in a deep colour, the wall leading with the mix, an element returning every two bars (the house truss, the shafts and the high fans filling in, the legs)" },
    write(ctx) {
      const b = new Frag(ctx, "build.pre").wear("pre-subtract");
      b.on("frame", QUIET(ctx.cls) ? "slow-breathe" : "slow-breathe");
      if (kit(ctx)) b.on(["frame", "pipes"], "kick-pump", {}, Math.min(2, ctx.bars - 1));
      if (sings(ctx)) b.on("wash", "voice-breathe", { lane: ctx.song.voice?.lane });
      b.on("house#1", "lit", { value: 0.3, beats: 4 }, Math.min(2, ctx.bars - 1));
      if (QUIET(ctx.cls)) b.on("house#1", "drift-tilt", {}, Math.min(2, ctx.bars - 1));
      b.on("shafts", "lit", { value: 0.35, beats: 4 }, Math.min(4, ctx.bars - 1));
      if (!QUIET(ctx.cls)) b.on("high-lasers", "laser-in", { value: 0.35 }, Math.min(4, ctx.bars - 1)).on("high-lasers", "beam-fill", { beats: 8 }, Math.min(4, ctx.bars - 1));
      if (ctx.bars > 6) b.on("legs", "lit", { value: 0.3, beats: 4 }, 6);
      if (BUSY(ctx.cls) && ctx.bars > 6) b.on("pipes", "fan-breathe", {}, 6);
      return b.done();
    },
  },
  {
    id: "moment.breath", kind: "moment",
    tags: { classes: ["still", "slow", "mid"], fns: ["break", "build", "hole"], from: [{ sheet: "someone-like-you", looks: ["breath"], bars: [[40, 40], [87, 87]] }], note: "the bar before a chorus holds its breath: everything but the singer's light dims to a floor while the heads travel to the chorus's places" },
    write(ctx) { return new Frag(ctx, "moment.breath").wear("breath", ctx.bar, ctx.bars, 0).done(); },
  },
  {
    id: "chorus.bloom", kind: "passage",
    tags: { classes: ["still", "slow"], fns: ["chorus"], from: [{ sheet: "someone-like-you", looks: ["chorus"], bars: [[41, 59], [88, 103], [130, 149]] }, { sheet: "losing-my-religion", looks: ["chorus"], bars: [[41, 48], [81, 88], [113, 128]] }], note: "the chorus blooms over two bars rather than snapping: the frame over the crowd, the house answering at the stage, the lead's keys rising over the crowd; a slow sway and a tilt wave; the first house truss sweeps out over the heads for the second half; each return brings what the first held back" },
    write(ctx) {
      const b = new Frag(ctx, "chorus.bloom").wear("bloom");
      pulse(b, ctx, { kick: ["frame"], snare: ["house#1", "house#2"], flash: ["shafts"], crash: ["house#1", "house#2", "house#3"], shimmer: ["frame"] });
      b.on("frame", "sway").on("pipes", ctx.cls === "still" ? "slow-breathe" : "kick-soft");
      b.on("house#1", "drift-tilt", {}, Math.min(4, ctx.bars - 1));
      if (ctx.bars >= 8) b.on("house#1", "sweep", { job: "over-crowd", fan: 8, beats: 8 }, Math.max(2, half(ctx) - 2));
      return b.done();
    },
  },
  {
    id: "chorus.full", kind: "passage",
    tags: { classes: ["mid", "fast", "frantic"], fns: ["chorus", "drop"], from: [{ sheet: "sk8er-boi", looks: ["chorus"], bars: [[25, 32], [52, 67], [103, 118]] }, { sheet: "becoming-insane", looks: ["lead"], bars: [[48, 63]] }], note: "the chorus at full: it snaps in, the lasers entering mount by mount over its first bars; the deep pump, the crossing on the deck line, the house trusses' waves and the backlight's walk; the hook's call and response as a colour trade; the song's laser motif at its head, grown and turned with each return, then each laser mount on its own clock; every lit head converges over the pit on the last bar" },
    write(ctx) {
      const g = growthOf(ctx);
      const enter: Partial<Record<RoleRef, number>> = { "stage-lasers": 0, "house-lasers": 1, ...(g >= 1 ? { "deck-lasers": 2, "high-lasers": 3 } : {}) };
      const b = new Frag(ctx, "chorus.full").wear("chorus-full", ctx.bar, ctx.bars, g, { enter, snap: ctx.fn === "drop" });
      pulse(b, ctx, { deep: ["frame", "pipes"], kick: ["spot"], snare: ["legs", "stage-lasers"], lasers: true });
      if (BUSY(ctx.cls)) {
        b.on("frame", "fan-breathe").on("upper", "fan-breathe", { value: 5 });
        const c = ctx.song.palette.scene("chorus-full", "high");
        b.on(["frame", "pipes", "spot"], "colour-to", { hex: c.primary }).on(["frame", "pipes", "spot"], "colour-to", { hex: c.white }, 2);
        b.on(["house#1", "house#2", "backlight"], "colour-to", { hex: c.white }).on(["house#1", "house#2", "backlight"], "colour-to", { hex: c.primary }, 2);
        b.on("house#3", "colour-chase", { colours: [c.primary, c.white, c.secondary], width: 1, order: "linear" });
      }
      b.on("pipes", "scissors");
      if (ctx.song.lanes.has("hihat")) b.on("wash", "hat-run", { order: "mirrored", width: 1 });
      headPhrases(b, ctx, [{ role: "house#1", menu: ctx.cls === "mid" ? ["tilt-wave", "row:comb", "circle"] : ["tilt-wave", "row:comb", "circle", "pan-wave"] }, { role: "house#2", menu: ctx.cls === "mid" ? ["circle", "tilt-wave", "row:serpent"] : ["can-can", "row:serpent", "circle"] }, { role: "backlight", menu: BUSY(ctx.cls) ? ["ballyhoo", "tilt-wave"] : ["tilt-wave", "drift-tilt"], sky: true }]);
      if (ctx.bars >= 8) b.on("house#1", "sweep", { job: "over-crowd", fan: 10, beats: 4 }, 4);
      if (ctx.bars >= 10) b.on("house#1", "sweep", { job: "at-stage", fan: 10, beats: 2 }, 8);
      laserMotion(b, ctx, { held: motif(b, ctx) });
      if (ctx.bars >= 6) b.on(CONVERGE_ROLES, "converge", { job: "focus:air-front", beats: 2 }, ctx.bars - 1);
      return b.done();
    },
  },
  {
    id: "chorus.lift", kind: "passage",
    tags: { classes: ["mid", "fast"], fns: ["chorus", "drop", "instrumental"], needs: ["kick"], from: [{ sheet: "children", looks: ["lift"], bars: [[68, 98], [145, 152], [177, 192]] }], note: "white and sky over a long groove: a beam stepping along the stage lasers on every kick and one change on them every four bars (cones turning, the colours walking, the side fans dipping toward the crowd and lifting back, a windmill, a convergence, a refill); the house trusses zip out over the heads and back; the deck's sheets turn a quarter and lean out over the heads" },
    write(ctx) {
      const b = new Frag(ctx, "chorus.lift").wear("lift");
      pulse(b, ctx, { deep: ["frame"], kick: ["pipes"], snare: ["house#1", "house#2"], flash: ["shafts"], hats: "legs", crash: ["house#3"] });
      b.on("backlight", "kick-soft").on("deck-lasers", "laser-pump");
      laserMotion(b, ctx, { held: ctx.fn === "instrumental" ? null : motif(b, ctx) });
      b.on("frame", "tilt-wave", {}, Math.min(4, ctx.bars - 1));
      if (ctx.bars >= 16) b.on("frame", "circle", {}, 12);
      if (ctx.bars >= 12) b.on(["house#1", "house#2"], "zip-out", {}, 8).on(["house#1", "house#2"], "zip-back", {}, Math.min(12, ctx.bars - 1));
      if (ctx.bars >= 18) b.on("deck-lasers", "lean-out", { value: 150, beats: 8 }, 16);
      return b.done();
    },
  },
  {
    id: "build.riser", kind: "passage",
    tags: { classes: ["mid", "fast", "frantic"], fns: ["build"], from: [{ sheet: "becoming-insane", looks: ["build"], bars: [[70, 79], [113, 121], [140, 146], [212, 219]] }, { sheet: "sandstorm", looks: ["build"], bars: [[10, 15], [78, 83]] }, { sheet: "children", looks: ["build"], bars: [[141, 144]] }, { sheet: "sk8er-boi", looks: ["riser"], bars: [[101, 102]] }], note: "the build: the heads already at the drop's places with their fans closed; the snare's roll on the frame, an element joining every two bars, everything whitening and climbing to near full; the cones come in over the crowd for the last bars, the haze thickens, one strobe run on the riser; black on the last beat when a drop follows" },
    write(ctx) {
      const n = ctx.bars, last = n - 1, step = n >= 8 ? 2 : 1;
      // the centre truss's row where the rules drive the build (the owner, 2026-11-11: the centre row pointing down
      // "could add more of another dimension"): set up on the deck in front of the band, closed to a narrow fan (a build
      // under four bars passes it by: the rise would be over before it was lit)
      const rise = ctx.drive !== undefined && n >= 4;
      const b = new Frag(ctx, "build.riser").wear("riser", ctx.bar, ctx.bars, growthOf(ctx), rise ? { roles: { "centre-lasers": { level: 0, job: "at-stage", formation: ["bundle"], slots: ["white", "primary"] } } } : {});
      if (rise) {
        // it comes in over the build's last eight bars at most and rises through the crowd, the pit, the rail, the
        // middle, the back, to straight out over the heads, opening as it goes, arriving on the last bar's downbeat: one
        // slow one-way motion, the growth as a change of place, landing where the song turns
        const from = Math.max(1, n - 8);
        b.on("centre-lasers", "laser-in", { value: 0.45, beats: 4 }, from);
        let beats = 0; for (let k = from; k < last; k++) beats += ctx.reading.bars[ctx.bar + k]?.beats ?? 4;
        b.on("centre-lasers", "laser-pose", { pose: { job: "over-crowd", fan: 0, spread: 40 }, beats }, last);
        if (b.placed) b.tag(`the centre row rises from the deck @${ctx.bar + from}`);
        b.on("centre-lasers", "laser-in", { value: 0.7, beats: 8 }, Math.max(from + 1, n - 2));
      }
      const roll = ctx.song.lanes.has("snare");
      if (roll) b.on("frame", "snare-roll").on("backlight", "snare-hits");
      const joiners: RoleRef[] = ["house#1", "house#2", "legs", "pipes", "shafts", "house#3"];
      joiners.forEach((r, i) => { const at = Math.min(last, (i + 1) * step); b.on(r, "lit", { value: 0.4, beats: 4 }, at); if (r === "legs" && ctx.song.lanes.has("hihat")) b.on(r, "hat-run", { order: "left-right", width: 4 }, at); if (r === "pipes" && roll) b.on(r, "snare-roll", {}, at); });
      b.on(["frame", "backlight", "pipes", "house", "legs", "upper"], "tint", { hex: "#ffffff", beats: Math.max(4, (n - 1) * 4) }, Math.min(1, last));
      b.on(["frame", "backlight", "pipes", "house", "legs", "shafts"], "lit", { value: 0.85, beats: Math.min(8, n * 4) }, Math.max(0, n - 2));
      b.on("stage-lasers", "laser-in", { value: 0.4 }, Math.max(0, n - 4)).on("stage-lasers", "cones", {}, Math.max(0, n - 4));
      b.on("high-lasers", "laser-in", { value: 0.4 }, Math.floor(n / 2)).on("high-lasers", "beam-fill", { beats: 8 }, Math.floor(n / 2)).on("@lasers", "laser-tint", { hex: "#ffffff", beats: 8 }, Math.max(0, n - 2));
      b.on("haze", "haze-thicken", { beats: 16 }, Math.max(0, n - 4));
      if (roll && ctx.cls !== "mid" && b.may("strobes")) { b.on("strobes", "strobe-run", { width: 4 }, last); b.spend({ strobes: 1 }); }
      else if (roll && ctx.next === "drop" && b.may("strobes")) { b.on("strobes", "strobe-run", { width: 8, beat: 3, duration: 2 }, last); b.spend({ strobes: 1 }); }
      if (n >= 4) b.on(["house#1", "house#2", "backlight"], "converge", { job: "focus:air-centre", beats: Math.min(12, (n - 1) * 4) }, Math.max(1, n - 3));
      if (ctx.next === "drop" && ctx.cls !== "mid" && b.may("blackouts")) { b.cue({ bar: ctx.bar + last, beat: 4, roles: ["@spots", "@washes", "@beams", "@lasers"], action: "intensity", params: { value: 0 }, duration_beats: 0, note: "the one-beat hole before the drop" }); b.spend({ blackouts: 1 }); }
      return b.done();
    },
  },
  {
    id: "moment.hole", kind: "moment",
    tags: { classes: ["mid", "fast", "frantic"], fns: ["hole"], from: [{ sheet: "becoming-insane", looks: ["hole"], bars: [[80, 80], [122, 123], [147, 147], [203, 203]] }, { sheet: "sk8er-boi", looks: ["riser"], bars: [[101, 101]] }], note: "the hole before a drop: black while the heads travel to the drop's places, one flash on the hit that opens it in the frantic class; the singer alone in one light if the voice holds through it" },
    write(ctx) {
      const b = new Frag(ctx, "moment.hole").wear("black", ctx.bar, ctx.bars, 0);
      b.cue({ bar: ctx.bar, beat: 1, roles: "wall", action: "wall", params: { intensity: 0 }, duration_beats: 0, note: "the wall dark for the hole" });
      if (ctx.cls === "frantic" && b.may("strobes")) { b.on("strobes", "flash"); b.spend({ strobes: 1 }); }
      if (sings(ctx)) b.on("wash", "lit", { value: 0.55, beats: 0 }).on("wash", "voice-breathe", { lane: ctx.song.voice?.lane });
      return b.spend({ blackouts: 1 }).done();
    },
  },
  ...(["drop.strobe", "drop.movement", "drop.everything"] as const).map((id, which): Treatment => ({
    id, kind: "passage",
    tags: {
      classes: which === 1 ? ["fast", "frantic"] : ["mid", "fast", "frantic"], fns: ["drop", "chorus"], needs: ["kick"],
      from: which === 0 ? [{ sheet: "becoming-insane", looks: ["drop"], bars: [[81, 112]] }, { sheet: "sandstorm", looks: ["drop"], bars: [[16, 43]] }, { sheet: "sk8er-boi", looks: ["chorus"], bars: [[103, 118]] }, { sheet: "children", looks: ["lift"], bars: [[145, 152]] }]
        : which === 1 ? [{ sheet: "becoming-insane", looks: ["drop"], bars: [[148, 171]] }, { sheet: "sandstorm", looks: ["drop"], bars: [[84, 97]] }]
          : [{ sheet: "becoming-insane", looks: ["drop"], bars: [[220, 252]] }, { sheet: "sandstorm", looks: ["drop"], bars: [[108, 120]] }, { sheet: "children", looks: ["lift"], bars: [[177, 192]] }],
      note: which === 0 ? "drop 1: the strobe and the blinders on the downbeat (one flash in the mid class), every laser mount snapped in for two bars, then the drop's phrases"
        : which === 1 ? "drop 2, fast movement: no strobe, no blinder; the tunnel three times as fast for two bars, a beam racing along the house fans, a wave down every truss on every beat; then the drop's phrases"
          : "the last drop, everything: the strobe and the blinders, every mount, a stare into the lens, the palette running along the fans; the fullest the song allows",
    },
    write(ctx) {
      // what this drop is (drops.ts): the song's next identity for the first and the last; the second is the tunnel
      const idn = which === 1 ? null : dropIdentity(ctx.song.seed, ctx.cls, ctx.nth, ctx.memo?.drops, ctx.identity, ctx.drive !== undefined);
      const b = new Frag(ctx, id).wear("drop", ctx.bar, ctx.bars, which === 2 ? 2 : growthOf(ctx), { snap: true, ...(which === 1 ? { camera: { preset: "mid", creep: true }, roles: { "stage-lasers": { formation: ["tunnel"] } } } : idn ? { roles: dropRoles(idn), ...(idn.camera ? { camera: { preset: idn.camera, creep: true } } : {}) } : {}) });
      // the wall takes the drop's hit with the rig: half as bright again on the downbeat, back over a bar
      b.cue({ bar: ctx.bar, beat: 1, roles: "wall", action: "wall", params: { lift: 0.5 }, duration_beats: 4, note: "the wall takes the drop's hit" });
      if (idn) b.tag(`drop ${idn.id}`);
      pulse(b, ctx, { deep: ["frame", "pipes"], kick: ["wash", "backlight", "upper", "house#1", "house#2", "spot"], snare: ["shafts"], crash: ["house-shafts"], hats: "legs", lasers: true });
      b.on("upper", "fan-breathe", { value: 5 });
      if (which !== 1) {
        if (b.may("strobes")) { if (ctx.cls === "mid") b.on("strobes", "flash"); else b.on("strobes", "strobe-drop"); b.spend({ strobes: 1 }); }
        if ((ctx.cls !== "mid" || which === 2) && b.may("blinders")) { b.on("blinders", "blinder-hit").on("blinders", "blinder-off"); b.spend({ blinders: 1 }); }
      }
      // every mount for the first two bars: only where the drop has no identity (an identity's dark mounts are its design)
      if (!idn && b.may("fullLaser")) {
        b.on("rear-lasers", "laser-in", { value: 0.5, beats: 0 }).on("rear-lasers", "laser-out", { beats: 4 }, Math.min(2, ctx.bars - 1)).spend({ fullLaser: 1 });
      }
      if (which === 1) {
        b.cue({ bar: ctx.bar, beat: 1, roles: ["stage-lasers"], action: "laser", params: { roll_rate: 270 }, duration_beats: 1, note: "the tunnel three times as fast" });
        b.on("house-lasers", "beam-walk", { width: 8, order: "linear" }).on(["house#1", "house#2", "house#3", "backlight"], "tilt-wave", { beats: 1, duration: 8 });
        if (ctx.bars > 2) b.on("stage-lasers", "flat", {}, 2).on("house-lasers", "beam-walk", { order: "random" }, 2);
      }
      if (which === 2) { b.on("@lasers", "colour-run", { colours: [ctx.song.palette.base.primary, ctx.song.palette.base.secondary, ctx.song.palette.base.accent, "#ffffff"] }, Math.min(4, ctx.bars - 1)); if (ctx.cls === "frantic") b.on("house#3", "rainbow", {}, Math.min(4, ctx.bars - 1)); }
      // the drop's phrases: one or two laser mounts make a gesture each phrase while the rest step on the kick (the
      // deck one small motion at a time: the owner found its fans wild when they turned, filled and stepped at once),
      // two or three head clusters change shape each phrase
      const from = which === 1 ? Math.min(2, ctx.bars - 1) : 0;
      laserMotion(b, ctx, { from, held: motif(b, ctx, Math.max(1, from)), identity: idn });
      // the rows of heads: the identity's row pattern on the frame and the house trusses in their turn, among the shapes
      const row = idn?.rows ? `row:${idn.rows}` : "row:comb";
      headPhrases(b, ctx, [{ role: "house#1", menu: ["tilt-wave", row, "circle", "can-can"] }, { role: "frame", menu: [row, "row:serpent"] }, { role: "house#2", menu: ["can-can", "ballyhoo", row, "circle"] }, { role: "backlight", menu: ["ballyhoo", "tilt-wave", "circle"], sky: true }, { role: "pipes", menu: ["scissors", "tilt-wave"] }]);
      if ((which === 2 || (which === 1 && ctx.bars >= 16)) && BUSY(ctx.cls) && ctx.bars >= 12 && b.lasers().lit.includes("stage-lasers") && b.may("lens")) {
        // (the sweep holds the fans' pan two bars; the rise leaves on its beat 1 after that and lands on beat 3, a bar
        // clear of the passage's end, where the next look leaves from)
        const at = which === 2 ? Math.min(12, ctx.bars - 5) : 8;
        b.on("stage-lasers", "lens-stare", {}, at).on("stage-lasers", "lens-sweep", {}, at).on("stage-lasers", "rise", { job: "over-crowd", fan: 0, beats: 2, beat: 3 }, at + 3).spend({ lens: 1 });
      }
      if (ctx.bars >= 8) b.on(CONVERGE_ROLES, "converge", { job: "focus:air-front", beats: 2 }, ctx.bars - 1);
      return b.done();
    },
  })),
  {
    id: "breakdown.night", kind: "passage",
    tags: { classes: ["slow", "mid", "fast", "frantic"], fns: ["breakdown", "intro", "bridge"], from: [{ sheet: "becoming-insane", looks: ["breakdown"], bars: [[64, 69]] }, { sheet: "sandstorm", looks: ["night", "dunes"], bars: [[48, 77]] }, { sheet: "children", looks: ["float"], bars: [[100, 123]] }], note: "a breakdown subtracts: the colour drops to the night, the movement stops, one shaft to the sky and a sheet over the crowd rippling slowly; the toms lift the shaft, the lead's echo walks one dim beam along the deck; the wall leads" },
    write(ctx) {
      const b = new Frag(ctx, "breakdown.night").wear("night");
      if (ctx.song.lanes.has("toms")) b.on("upper", "tom-glow");
      // (the motion pass, `stepline`: a lead that plays fast is its line on one projector of the deck at a time, as a
      // fast part is everywhere else; stepped on every note on every projector it flashed 36 times a second through
      // Sandstorm's breakdown)
      if (ctx.song.lead && moves(ctx.song, "stepline") && fastLine(ctx.map, ctx.reading, ctx.song, ctx.song.lead, ctx.bar, ctx.bars)) b.on("deck-lasers", "keys", { lane: leadLane(ctx), by: "time" });
      else if (ctx.song.lead) b.on("deck-lasers", "beam-step", { lane: leadLane(ctx), order: "inside-out" });
      if (ctx.bars >= 8 && ctx.song.lanes.has("bass")) b.on("frame", "bass-glow", {}, half(ctx));
      if (ctx.bars >= 12) b.on("stage-lasers", "laser-in", { value: 0.3, beats: 8 }, half(ctx));
      return b.done();
    },
  },
  {
    id: "breakdown.candle", kind: "passage",
    tags: { classes: ["still", "slow"], fns: ["breakdown", "bridge", "intro", "outro"], from: [{ sheet: "someone-like-you", looks: ["hush"], bars: [[114, 121]] }], note: "the hush: one candle on the singer breathing with her syllables, the pipes at a glimmer lifted by each sparse chord, the chords held on the keys as constellations; the wall leads with the voice" },
    write(ctx) {
      const b = new Frag(ctx, "breakdown.candle").wear("candle");
      if (sings(ctx)) b.on("wash", "voice-breathe", { lane: ctx.song.voice?.lane });
      if (ctx.song.lead) b.on("pipes", "chord-glow", { lane: leadLane(ctx) }).on("deck-lasers", "keys", { lane: leadLane(ctx), lo: ctx.song.lead.lo, hi: ctx.song.lead.hi, sustain: true , by: ctx.song.lead ? partByIn(ctx.map, ctx.reading, ctx.song.lead, ctx.bar, ctx.bars) : undefined });
      return b.done();
    },
  },
  {
    id: "bridge.white", kind: "passage",
    tags: { classes: ["still", "slow", "mid", "fast"], fns: ["bridge", "break", "breakdown"], from: [{ sheet: "someone-like-you", looks: ["bridge"], bars: [[104, 113]] }, { sheet: "losing-my-religion", looks: ["break"], bars: [[89, 92]] }], note: "the colour drops out: white shafts and white legs pounding with the chords (or the kit), the singer lit from behind the audience, the lead's keys white; for the halt everything but the wash falls away" },
    write(ctx) {
      const b = new Frag(ctx, "bridge.white").wear("white-out");
      if (kit(ctx)) pulse(b, ctx, { kick: ["shafts"], flash: ["legs"] });
      else { if (ctx.song.lead) b.on(["shafts", "legs"], "lead-pound", { lane: leadLane(ctx) }); if (sings(ctx)) b.on("wash", "voice-breathe", { lane: ctx.song.voice?.lane }); }
      if (ctx.bars >= 8) b.on("house#2", "lit", { value: 0.3, beats: 4 }, 4);
      if (ctx.bars >= 6) b.on(["legs", "house", "spot"], "out", { beats: 8 }, ctx.bars - 2).on("shafts", "lit", { value: 0.12, beats: 8 }, ctx.bars - 2);
      return b.done();
    },
  },
  {
    id: "verse.canopy", kind: "passage",
    tags: { classes: ["slow", "mid"], fns: ["verse", "breakdown", "bridge", "instrumental"], from: [{ sheet: "losing-my-religion", looks: ["strings"], bars: [[25, 40], [65, 80], [97, 112]] }, { sheet: "children", looks: ["strings"], bars: [[124, 140]] }], note: "the strings: a canopy over the heads from the high truss bowing in a slow tilt wave, the singer in a spotlight from behind the audience, the voice's melody high over the house, the deck a low horizon that ripples and then walks; later returns bring the side walls' canopy" },
    write(ctx) {
      const b = new Frag(ctx, "verse.canopy").wear("canopy");
      pulse(b, ctx, { kick: ["pipes"], snare: ["frame"], flash: ["legs"], crash: ["house#1"] });
      b.on("upper", "drift-tilt");
      if (kit(ctx)) b.on("upper", "kick-soft").on("deck-lasers", "laser-pump");
      b.on("frame", "halo");
      laserMotion(b, ctx);
      // on its last return the horizon's lines open into low blades, a floor of light (Losing My Religion's verse 3)
      if (growthOf(ctx) >= 1 && ctx.bars >= 12) b.on("deck-lasers", "blade-open", { value: 6 }, 10);
      return b.done();
    },
  },
  {
    id: "break.drums", kind: "passage",
    tags: { classes: ["mid", "fast", "frantic"], fns: ["break"], needs: ["kit"], from: [{ sheet: "sk8er-boi", looks: ["break"], bars: [[33, 34], [68, 69], [51, 51]] }], note: "the band stops and the drums play alone: everything holds where it stands and goes white, the strobe cells flash on every beat with the kit, the deck line runs the eighths" },
    write(ctx) {
      const b = new Frag(ctx, "break.drums").wear("white-hold", ctx.bar, ctx.bars, 0);
      if (ctx.song.lanes.has("kick")) b.on("frame", "kick-pump");
      b.on("pipes", "hat-run", { order: "mirrored", width: 2 });
      if (BUSY(ctx.cls) && b.may("strobes")) { b.on("strobes", "beat-strobe"); b.spend({ strobes: 1 }); }
      return b.done();
    },
  },
  {
    id: "break.glimmer", kind: "moment",
    tags: { classes: ["slow", "mid", "fast", "frantic"], fns: ["break", "hole"], from: [{ sheet: "becoming-insane", looks: ["gap"], bars: [[23, 23], [31, 31], [39, 39], [88, 88]] }, { sheet: "sk8er-boi", looks: ["hold"], bars: [[73, 73]] }, { sheet: "children", looks: ["gap", "turn"], bars: [[34, 35], [99, 99]] }], note: "a bar where the music drops out: everything falls to a glimmer where it stands; the lead's lick plays on single beams across the stage lasers" },
    write(ctx) {
      const lick = !!ctx.song.lead && leadBars(ctx).leads.length + leadBars(ctx).alone.length > 0;
      const b = new Frag(ctx, "break.glimmer").wear("glimmer", ctx.bar, ctx.bars, 0, lick ? { roles: { "stage-lasers": { level: 0, job: "over-crowd", formation: ["keyboard"], slots: ["white"], keys: "lead" } } } : {});
      if (lick && ctx.song.lead) {
        b.on("stage-lasers", "keys", { lane: leadLane(ctx), lo: ctx.song.lead.lo, hi: ctx.song.lead.hi , by: ctx.song.lead ? partByIn(ctx.map, ctx.reading, ctx.song.lead, ctx.bar, ctx.bars) : undefined }).on("stage-lasers", "laser-in", { value: 0.55, beats: 0 });
      }
      return b.done();
    },
  },
  {
    id: "instrumental.above", kind: "passage",
    tags: { classes: ["mid", "fast", "frantic"], fns: ["instrumental", "chorus"], from: [{ sheet: "sk8er-boi", looks: ["inst"], bars: [[70, 77]] }], note: "the instrumental from above: the frame down on the deck, the house over the heads, spinning cones over the crowd and the side walls' canopy with its colours running; waves and circles on the house, a can-can on the backlight, the legs nodding" },
    write(ctx) {
      const b = new Frag(ctx, "instrumental.above").wear("from-above");
      pulse(b, ctx, { kick: ["frame"], snare: ["upper"], hats: "legs" });
      b.on("pipes", "fan-breathe");
      b.on("house#3", "colour-chase", { colours: [ctx.song.palette.base.primary, "#ffffff"], order: "mirrored" });
      headPhrases(b, ctx, [{ role: "house#1", menu: ["pan-wave", "circle"] }, { role: "house#2", menu: ["tilt-wave", ctx.cls === "mid" ? "circle" : "can-can"] }, { role: "backlight", menu: [ctx.cls === "mid" ? "tilt-wave" : "can-can", "pan-wave"] }]);
      laserMotion(b, ctx);
      return b.done();
    },
  },
  {
    id: "instrumental.lead", kind: "passage",
    tags: { classes: ["mid", "fast", "frantic"], fns: ["instrumental", "chorus", "verse"], needs: ["lead"], from: [{ sheet: "becoming-insane", looks: ["lead"], bars: [[48, 63]] }, { sheet: "children", looks: ["lead"], bars: [[153, 176]] }], note: "the lead out over the audience: its notes across the house on the stage lasers (fuller where it plays alone), pools on the crowd from the house trusses, waves and circles on the heads; on a return the side walls' canopy comes in with its colours running" },
    write(ctx) {
      const b = new Frag(ctx, "instrumental.lead").wear("lead-out");
      pulse(b, ctx, { kick: ["frame", "pipes"], snare: ["house#3"], hats: "legs" });
      if (BUSY(ctx.cls)) b.on("frame", "fan-breathe");
      const lb = leadBars(ctx);
      if (lb.alone.length > ctx.bars / 2) b.on("stage-lasers", "keys", { lane: leadLane(ctx), lo: ctx.song.lead!.lo, hi: ctx.song.lead!.hi, width: 2 , by: ctx.song.lead ? partByIn(ctx.map, ctx.reading, ctx.song.lead, ctx.bar, ctx.bars) : undefined });
      headPhrases(b, ctx, [{ role: "house#1", menu: ["tilt-wave", "can-can"] }, { role: "house#2", menu: ["tilt-wave", "circle"] }, { role: "backlight", menu: ["circle", "tilt-wave"] }]);
      if (growthOf(ctx) >= 0.5) b.on("house-lasers", "colour-run", {}, Math.min(half(ctx) + 4, ctx.bars - 1));
      // (a driven solo: the other lasers move with it, the keys fans sway and nod on the notes)
      if (ctx.drive !== undefined) laserMotion(b, ctx);
      return b.done();
    },
  },
  {
    id: "instrumental.red", kind: "passage",
    tags: { classes: ["fast", "frantic"], fns: ["instrumental", "drop", "breakdown"], needs: ["lead"], from: [{ sheet: "becoming-insane", looks: ["guitar"], bars: [[204, 211]] }], note: "the anti-drop: a climb that lands on the lead alone gets stillness instead of a drop: everything horizontal in one deep colour, pounding with the lead's chugs, the blinders once in that colour; the wall leads" },
    write(ctx) {
      const b = new Frag(ctx, "instrumental.red").wear("red-horizontal");
      b.on(["shafts", "house-shafts", "legs", "pipes", "frame"], "lead-pound", { lane: leadLane(ctx) });
      if (sings(ctx)) b.on("wash", "voice-breathe", { lane: ctx.song.voice?.lane });
      b.on("house#1", "lit", { value: 0.3, beats: 2 }, Math.min(4, ctx.bars - 1)).on("house#2", "lit", { value: 0.2, beats: 2 }, Math.min(4, ctx.bars - 1));
      if (b.may("blinders")) b.on("blinders", "blinder-hit").on("blinders", "blinder-off").spend({ blinders: 1 });
      return b.done();
    },
  },
  {
    id: "climb.anthem", kind: "passage",
    tags: { classes: ["mid", "fast", "frantic"], fns: ["build", "chorus", "bridge"], needs: ["voice"], from: [{ sheet: "becoming-insane", looks: ["anthem"], bars: [[172, 202]] }, { sheet: "losing-my-religion", looks: ["climb"], bars: [[93, 96]] }], note: "a long sung climb: the singer held, the voice's melody walking across the house on the stage lasers, one element joining at a time (the frame on the snare, the house, the shafts, the deck's sheets, the legs on the hats), whitening at the top and gathering at a point in the air; a strobe run on the roll in the busy classes" },
    write(ctx) {
      const b = new Frag(ctx, "climb.anthem").wear("anthem");
      const n = ctx.bars, at = (f: number) => Math.min(n - 1, Math.round(n * f));
      b.on(["wash", "spot"], "voice-breathe", { lane: ctx.song.voice?.lane });
      if (ctx.song.lanes.has("snare")) b.on("frame", "snare-hits", {}, at(0.07));
      b.on("pipes", "sway");
      if (ctx.song.lanes.has("bass")) b.on("pipes", "bass-glow", {}, at(0.25));
      b.on("house#1", "lit", { value: 0.4, beats: 4 }, at(0.25)).on("house#1", "drift-tilt", {}, at(0.25));
      b.on("shafts", "lit", { value: 0.4, beats: 4 }, at(0.25));
      if (ctx.song.lanes.has("snare")) b.on("shafts", "snare-hits", {}, at(0.25));
      b.on("deck-lasers", "laser-in", { value: 0.3 }, at(0.4)).on("deck-lasers", "beam-walk", {}, at(0.4));
      b.on("house#2", "lit", { value: 0.4, beats: 4 }, at(0.5)).on("upper", "lit", { value: 0.4, beats: 4 }, at(0.5)).on("house-lasers", "laser-in", { value: 0.3 }, at(0.5)).on("house-lasers", "beam-fill", { beats: 8 }, at(0.5));
      if (kit(ctx)) b.on(["frame", "pipes"], "kick-pump", {}, at(0.6));
      b.on("legs", "lit", { value: 0.4, beats: 4 }, at(0.6));
      if (ctx.song.lanes.has("hihat")) b.on("legs", "hat-run", { order: "left-right" }, at(0.6));
      b.on("house#3", "lit", { value: 0.5, beats: 4 }, at(0.78)).on(["frame", "house", "pipes", "shafts", "upper"], "tint", { hex: "#ffffff", beats: 8 }, at(0.78));
      b.on("deck-lasers", "blade-open", { value: 10 }, at(0.78));
      if (n >= 6) b.on(["frame", "house", "backlight", "upper", "pipes"], "converge", { job: "focus:air-centre", beats: 8 }, Math.max(0, n - 3));
      if (ctx.cls === "frantic" && ctx.song.lanes.has("snare") && b.may("strobes")) { b.on("strobes", "strobe-run", { width: 8 }, n - 1); b.spend({ strobes: 1 }); }
      return b.done();
    },
  },
  {
    id: "outro.gather", kind: "passage",
    tags: { classes: ALL, fns: ["outro"], from: [{ sheet: "someone-like-you", looks: ["outro"], bars: [[150, 154]] }, { sheet: "losing-my-religion", looks: ["outro"], bars: [[129, 137]] }, { sheet: "children", looks: ["outro"], bars: [[193, 210]] }, { sheet: "becoming-insane", looks: ["outro", "coda"], bars: [[253, 271]] }], note: "the ending: the opening's columns back in the intro's colour, the lead's keys up, the title again; over the last bars the heads lift and gather at a point in the air over the crowd, warm and fade over the ring-out, the keys last" },
    write(ctx) {
      const b = new Frag(ctx, "outro.gather").wear("gather");
      const n = ctx.bars, gather = Math.max(0, n - Math.min(6, Math.max(2, Math.floor(n / 2))));
      if (ctx.song.lead) b.on("frame", "lead-shimmer", { lane: leadLane(ctx) });
      b.on("frame", "sway", { duration: Math.max(4, gather * 4) });
      if (sings(ctx)) b.on("wash", "voice-breathe", { lane: ctx.song.voice?.lane });
      b.on(["frame", "pipes"], "converge", { job: "focus:air-centre", beats: 8 }, gather);
      b.on(["frame", "pipes"], "tint", { hex: ctx.song.palette.base.warm, beats: 8 }, gather);
      b.on(["frame", "pipes", "wash"], "out", { beats: Math.max(8, (n - gather) * 4) }, Math.min(n - 1, gather + 1));
      b.on("deck-lasers", "laser-out", { beats: Math.max(8, (n - gather) * 4) }, Math.min(n - 1, gather + 1));
      return b.done();
    },
  },
  {
    id: "outro.hit", kind: "passage",
    tags: { classes: ["mid", "fast", "frantic"], fns: ["outro"], needs: ["kit"], from: [{ sheet: "sandstorm", looks: ["end"], bars: [[124, 125]] }, { sheet: "sk8er-boi", looks: ["outro"], bars: [[119, 124]] }], note: "the last hit: white on everything and the blinders, falling away over a bar and a half; the title" },
    write(ctx) {
      const b = new Frag(ctx, "outro.hit").wear("last-hit", ctx.bar, ctx.bars, 0);
      if (b.may("blinders")) b.on("blinders", "blinder-hit").on("blinders", "blinder-off").spend({ blinders: 1 });
      if (b.may("strobes")) b.on("strobes", "flash").spend({ strobes: 1 });
      b.on(["frame", "wash", "backlight", "upper", "pipes", "legs", "shafts", "house", "house-shafts", "spot"], "out", { beat: 2, beats: 6 });
      b.on("deck-lasers", "laser-out", { beats: 6 }, Math.min(1, ctx.bars - 1));
      return b.done();
    },
  },
];

export { choose };
export type { JobName };
