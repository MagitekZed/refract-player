// The night drive's game, its scoring (docs/DRIVE-GAME-PLAN.md, step 4): what each row of cars got by is worth, by how late
// the player left it; the streak that multiplies it; a little for every car passed right beside; how well a run was timed;
// and what the crashes were. Fed with what the run (game.ts) says happened, in the song's time: nothing of it hangs on the
// frames.
import { JUDGE, type Crash, type Happened, type Row } from "./game.ts";
import { STAR_S, type GamePlan, type Slalom, type Weave } from "./game-types.ts";

/** How a row was got by: left at the last moment, late, or in good time (or there was nothing to leave). */
export type Call = "razor" | "close" | "clean";
export const CALLS: readonly Call[] = ["razor", "close", "clean"];
/** Clear of its cars for less than this as they were reached (s): a razor, a close one. (A car is out of a lane's way about
 *  0.1 s after the press: the press comes 0.1 to 0.22 s before the hit for a razor, to 0.32 for a close one. A razor was
 *  under 0.1 s till 2026-12-24; the owner: "it should be a little easier to hit the razor window". A careful simulated
 *  driver has 37 % of the rows as razors on Expert by it, 26 before.) */
export const RAZOR = 0.12, CLOSE = 0.22;
export const callOf = (clear: number | null): Call => (clear === null || clear >= CLOSE ? "clean" : clear >= RAZOR ? "close" : "razor");

/** What each is worth: in points, before the streak; and of its beat, as a share of the best there is.
 *  (The plan had one figure for both, the points' share of a run all of razors with its streak whole: a careful simulated
 *  driver who hit nothing had 31 % on Normal, over the library's 70 songs. A run that hits nothing should not read as a
 *  third of one.) */
export const POINTS: Record<Call, number> = { razor: 200, close: 100, clean: 50 };
export const WORTH: Record<Call, number> = { razor: 1, close: 0.8, clean: 0.6 };
/** ... and what each car passed right beside is worth, dodged or not: in points, whatever the streak. (Not a call: a car just
 *  dodged is nearly always right beside, so nine rows in ten would be one, and say nothing of how they were timed.) */
export const NEAR = 10;
/** ... and driving in the lane beside roadworks: as much for every tenth of a second (`BESIDE_EACH` of the run's own steps). */
export const BESIDE_EACH = Math.round(0.1 / JUDGE);
/** ... and a slalom driven whole, a lane at each of its three notes: in points, before the streak. (Points alone: the city's power
 *  stays as it is, the owner, 2026-12-24: "i got really close to the lights going out a couple times, so it felt pretty good".) */
export const WHOLE = 300;
/** How long after a press the car is out of its old lane's way, less a little to be ahead of a note by (s). */
const LEAVES = 0.08;
/** A weave driven whole is worth as much a step, and star power: for so long (s) everything is worth twice as much, and the city
 *  shines (`starAt`). (The owner, 2026-12-24, on the slaloms: "it's kinda like star power from guitar hero"; and on both, the weaves and this
 *  as what they are for: "Build both".) Another one driven whole meanwhile begins it anew. */
export const WEAVE_STEP = WHOLE / 3, STAR = 2;
/** How the star power comes and goes (s): how much of it there is at `t`, 0 to 1, for one that lasts from `from` to `till`. */
const STAR_UP = 0.35, STAR_DOWN = 1.4;
export interface StarPower { from: number; till: number }
export function starAt(s: StarPower | null | undefined, t: number): number {
  if (!s || t < s.from || t >= s.till) return 0;
  const ease = (x: number): number => { const u = Math.max(0, Math.min(1, x)); return u * u * (3 - 2 * u); };
  return ease((t - s.from) / STAR_UP) * ease((s.till - t) / STAR_DOWN);
}
/** From how many rows in a row the points are multiplied, and by what. */
export const TIMES: readonly (readonly [from: number, by: number])[] = [[50, 4], [25, 3], [10, 2]];
export const timesAt = (streak: number): number => TIMES.find(([from]) => streak >= from)?.[1] ?? 1;

/** What a car was there for that was hit. */
export type Cause = "gap" | "changer" | "fork" | "double" | "extra" | "works" | "slalom" | "plain";
export const CAUSES: readonly Cause[] = ["gap", "changer", "fork", "double", "slalom", "plain", "works", "extra"];
/** Each in words, for one and for more. */
export const CAUSE_WORDS: Record<Cause, readonly [string, string]> = {
  gap: ["beat gap", "beat gaps"], changer: ["lane changer", "lane changers"], fork: ["dead end", "dead ends"],
  double: ["two-lane jump", "two-lane jumps"], plain: ["plain dodge", "plain dodges"], extra: ["passing car", "passing cars"], works: ["roadworks", "roadworks"],
  slalom: ["slalom", "slaloms"],
};
export function causeOf(plan: GamePlan, { t, car }: Crash): Cause {
  if (!car) return "works";
  if (car.role === "extra") return "extra";
  // (into its side, that is, after it was reached: the car that holds a gap that opens on the beat, for who went early...)
  const side = t > car.t + 0.02;
  if ((side || car.holds) && plan.gates.some((g) => car.lane === g.lane && car.gone === g.open)) return "gap";
  // (... or one of a row's that had been got by: the player was off to the next row, which is what it cost them)
  if (side && !car.holds) {
    const next = plan.cars.find((c) => c.t >= t && c.role !== "extra" && !c.holds);
    return next ? causeOf(plan, { t: next.t, car: next }) : "plain";
  }
  if (plan.slaloms.some((s) => s.ts.includes(car.t)) || plan.weaves.some((s) => s.ts.includes(car.t))) return "slalom";
  // (at such a gap those that shut the other lanes, for who went late)
  if (plan.gates.some((g) => car.t === g.t)) return "gap";
  // (a row that one of its cars had changed lanes to)
  if (plan.cars.some((c) => c.slide && c.t === car.t)) return "changer";
  if (plan.forks.some((f) => car.t === f.till || (car.holds && car.t > f.t && car.t < f.till))) return "fork";
  const k = plan.way.findIndex((w) => w.t === car.t);
  return k > 0 && plan.way[k - 1].via ? "double" : "plain";
}

/** What happened in a step in its own order: a crash before the row it came with, which it cost. */
export function* inOrder({ crashes, rows }: Pick<Happened, "crashes" | "rows">): Generator<Crash | Row> {
  let c = 0;
  for (const r of rows) {
    for (; c < crashes.length && crashes[c].t <= r.t; c++) yield crashes[c];
    yield r;
  }
  for (; c < crashes.length; c++) yield crashes[c];
}

/** A run's score as it goes. */
export class Tally {
  score = 0;
  /** the rows got by since the last crash, and the most there have been */
  streak = 0; longest = 0;
  readonly calls: Record<Call, number> = { razor: 0, close: 0, clean: 0 };
  readonly crashes: Partial<Record<Cause, number>> = {};
  /** how long the player has driven beside roadworks (in the run's own steps) */
  beside = 0;
  /** the slaloms driven whole, and the weaves; the star power those gave, the last of it last (each its own, though one begun while
   *  another lasts ends that) */
  slaloms = 0; weaves = 0;
  readonly stars: StarPower[] = [];
  /** the weave the player last came off, before its end */
  off: Weave | null = null;
  /** each of their rows: which one's it is, which step of it, the lane that step goes to, and how long after the row before (s); and
   *  the last that was taken: whether the player was in its lane just then, or ahead of it */
  private readonly steps: ReadonlyMap<number, { of: Slalom | Weave; j: number; to: number; long: number }>;
  private stepped: { of: Slalom | Weave; j: number; there: boolean } | null = null;
  private worth = 0;
  private asked = 0;
  /** the rows the way through moves at, which are those that count for how well a run was timed: at the others, a fork's end,
   *  there is nothing to be late for */
  private readonly moves: ReadonlySet<number>;
  private readonly plan: GamePlan;
  constructor(plan: GamePlan) { this.plan = plan; this.moves = new Set(plan.way.filter((w) => !w.via).map((w) => w.t)); this.steps = new Map([...plan.slaloms, ...plan.weaves].flatMap((s) => s.ts.map((t, j) => [t, { of: s, j, to: "lanes" in s ? s.lanes[j] : s.from + (j + 1) * s.way, long: j ? t - s.ts[j - 1] : Infinity }] as const))); }

  /** The star power there is at `t`, if any; and what everything is worth for it then. */
  star(t: number): StarPower | null { const s = this.stars[this.stars.length - 1]; return s && t >= s.from && t < s.till ? s : null; }
  private twice(t: number): number { return this.stars.some((s) => t > s.from && t < s.till) ? STAR : 1; }

  /** What happened since the last step, taken in (`now`: the song's time of it): the calls of the rows that were got by. */
  take(h: Pick<Happened, "crashes" | "rows"> & Partial<Pick<Happened, "passes" | "beside">>, now = -Infinity): Call[] {
    const out: Call[] = [], was = Math.floor(this.beside / BESIDE_EACH);
    this.beside += h.beside ?? 0;
    for (const x of inOrder(h)) {
      if (!("got" in x)) {
        const why = causeOf(this.plan, x);
        this.crashes[why] = (this.crashes[why] ?? 0) + 1;
        this.streak = 0;
        continue;
      }
      const call = this.row(x);
      if (call) out.push(call);
    }
    for (const p of h.passes ?? []) this.score += NEAR * this.twice(p.t);
    this.score += NEAR * (Math.floor(this.beside / BESIDE_EACH) - was) * this.twice(now);
    return out;
  }
  private row({ t, got, clear, lane }: Row): Call | null {
    const counts = this.moves.has(t), step = this.steps.get(t), last = this.stepped;
    // (one lane a note: in its arrow's lane at each, or a little ahead of the notes, each lane left since the note before; on Easy
    // and Normal the next one is open early. Who crosses the road at once does neither. The first is its arrow's lane from whichever
    // side. By the slalom's own steps: a row that went by unseen in a stutter had cost the next one too)
    if (step) {
      const there = lane === step.to, before = !step.j ? true : last?.of === step.of && last.j === step.j - 1;
      const since = clear !== null && clear < step.long - LEAVES;
      this.stepped = got && before && (since || (there && (!step.j || last!.there))) ? { of: step.of, j: step.j, there } : null;
      if (!this.stepped && "lanes" in step.of) this.off = step.of;
    }
    // (one not got by counts wherever it was: a crash into a dead end's wall had cost the timing nothing)
    if (counts || !got) this.asked++;
    if (!got) return null;
    const call = callOf(clear);
    this.streak++;
    this.longest = Math.max(this.longest, this.streak);
    this.calls[call]++;
    this.score += POINTS[call] * timesAt(this.streak) * this.twice(t);
    if (step && this.stepped && step.j === step.of.ts.length - 1) {
      const weave = "lanes" in step.of;
      this.score += (weave ? WEAVE_STEP * step.of.ts.length : WHOLE) * timesAt(this.streak) * this.twice(t);
      if (weave) {
        this.weaves++;
        const last = this.stars[this.stars.length - 1];
        if (last && last.till > t) last.till = t;
        this.stars.push({ from: t, till: t + STAR_S });
      } else this.slaloms++;
    }
    if (counts) this.worth += WORTH[call];
    return call;
  }

  /** How well it was timed so far, 0..1: 1 for a razor at every row, WORTH.clean for one got by in good time, 0 for one that was
   *  not. (Each crash costs a row: the one it was at, or the next; one after the last row costs none.) */
  get timing(): number { return this.asked ? this.worth / this.asked : 0; }
  /** Whether anything has been told of it yet. */
  get begun(): boolean { return this.asked > 0 || this.longest > 0 || this.crashed > 0; }
  get crashed(): number { return CAUSES.reduce((a, c) => a + (this.crashes[c] ?? 0), 0); }
}
