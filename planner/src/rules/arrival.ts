// The breath before an arrival (the broad audit's item 3, docs/AUDIT-2026-11-11-BROAD.md; the owner, 2026-11-11:
// "that's a good point on the arrivals. i was worried we were going to lose too much when i already think there's a
// good amount of time that could have MORE action, but building in the arrivals could be worth it").
//
// Beat by beat, the generated shows walked into most of their choruses at the level they were already at: Sk8er Boi's
// verse 0.36 of the peak on its last beat and its chorus 0.60 on the downbeat. The library has the gesture, rationed:
// the riser's one-beat hole before a drop (everything black on the last beat; Becoming Insane's 147 and 219, which the
// owner called its best work) is paid from the blackout budget, so the mid class never has it and Sandstorm has it once.
//
// The breath is that gesture's smaller relative, and it is not rationed: on the last beat before a passage that
// arrives larger, the spots, the beams and the lasers dip to `BREATH_TO` of what they were at (the rig's `dip`: a
// relative pull-down that ends by itself), the washes hold the band, the wall holds its picture, and the arriving
// look snaps in on the downbeat. One beat (two where a beat is under a third of a second), so no passage is calmer for
// it: over the analysed songs it takes about one beat in two hundred. A dip and not a blackout: the first cut of this
// took everything out, and the arrivals landed twenty to forty times the beat before, which the judged sheets do
// only out of their rare holes (their choruses land at two to five times); the black beat stays the riser's, paid
// from the budget.
//
// An arrival: a chorus, a drop or an instrumental of four bars or more whose look lights at least `STEP_UP` times what
// the passage before it was wearing (`size.ts` `lookSize`, at each one's growth), in the busy classes. Not out of a
// hole or a break (the music has already made the gap, and the look is already a glimmer or black), and not out of a
// passage of one bar. Where the riser has its own one-beat hole, granted from the budget, that is the arrival and there
// is no breath on top of it (the rules take the layer off once the budget is known).
import type { Treatment, Cls, Fragment } from "../library/types.ts";
import type { Placement } from "../library/index.ts";
import { Frag } from "../library/treatments/kit.ts";
import { LOOK_BY_ID } from "../library/looks.ts";
import { lookSize, SIZED } from "./size.ts";

/** What arrives: the passages a song builds to. */
const ARRIVES = new Set(["chorus", "drop", "instrumental"]);
/** How much larger the arriving look must be than the one before it, and the shortest passage that arrives. */
export const STEP_UP = 1.3, ARRIVAL_BARS = 4;
/** A beat shorter than this (seconds) is too short to read as a breath: it takes the last two. */
export const SHORT_BEAT = 0.35;
/** What the breath pulls the lit level down to (the rig's `dip`): 0.4 of what each fixture was at. */
export const BREATH_TO = 0.4;
/** What a riser stands at on its last bar, in a look's size: about half the rig, whatever its own look says (it brings
 *  its rows in by programme; measured, its last bar is 0.48 to 0.60 of the peak bar where a drop's look, size 40, is the
 *  peak). So out of a riser only the largest looks arrive: a drop, the full chorus, from above; not the lead or the lift. */
export const RISER_END = 20;

/** The size a passage stands at as it ends: its last look's, and a riser's own. */
export function endSize(p: Pick<Placement, "treatment" | "gain">, f: Fragment | undefined): number {
  const s = fragmentSize(f, "last", p.gain);
  return p.treatment === "build.riser" ? Math.max(s, RISER_END) : s;
}

/** The size of the look a fragment opens with or ends on (its first or last section's, at that section's growth). */
export function fragmentSize(f: Fragment | undefined, end: "first" | "last", gain = 1): number {
  const s = f ? (end === "first" ? f.sections[0] : f.sections[f.sections.length - 1]) : undefined;
  const use = s ? f!.looks[s.look] : undefined;
  const look = use ? LOOK_BY_ID[use.look] : undefined;
  return look ? lookSize(look, s!.growth ?? 0) * gain : 0;
}

/** Whether `next` arrives out of `prev`: a big passage, larger than what stood before it, out of music that left no
 *  gap of its own. */
export function arrives(prev: Pick<Placement, "fn" | "bars">, next: Pick<Placement, "fn" | "bars">, sizePrev: number, sizeNext: number, cls: Cls): boolean {
  if (!SIZED.includes(cls)) return false;
  if (!ARRIVES.has(next.fn) || next.bars < ARRIVAL_BARS) return false;
  if (prev.fn === "hole" || prev.fn === "break" || prev.bars < 2) return false;
  return sizeNext > 0 && sizeNext >= STEP_UP * sizePrev;
}

/** How many beats of a bar the breath takes: its last, or its last two where they are short; never the whole bar. */
export function breathBeats(bar: { start: number; end: number; beats: number } | undefined, tempo: number): number {
  const n = bar?.beats ?? 4;
  const beat = bar && bar.beats > 0 && bar.end > bar.start ? (bar.end - bar.start) / bar.beats : 60 / Math.max(40, tempo);
  return Math.max(0, Math.min(n - 1, beat < SHORT_BEAT ? 2 : 1));
}

export const ARRIVAL_BREATH: Treatment = {
  id: "arrival.breath", kind: "layer",
  tags: {
    classes: ["mid", "fast", "frantic"], fns: ["intro", "verse", "chorus", "bridge", "build", "drop", "breakdown", "instrumental", "outro"],
    from: [{ sheet: "becoming-insane", looks: ["hole"], bars: [[147, 147]] }, { sheet: "someone-like-you", looks: ["breath"] }],
    note: "the breath before an arrival: on the passage's last beat the spots, the beams and the lasers dip and the washes hold the band, so the larger look that follows lands on its downbeat",
  },
  write(ctx) {
    const b = new Frag(ctx, "arrival.breath");
    if (ctx.bars < 2) return b.done();
    const last = ctx.bar + ctx.bars - 1, bar = ctx.reading.bars[last];
    const n = bar?.beats ?? 4, beats = breathBeats(bar, ctx.song.tempo);
    if (beats < 1) return b.done();
    b.cue({ bar: last, beat: n - beats + 1, roles: ["@spots", "@beams", "@lasers"], action: "dip", params: { to: BREATH_TO }, duration_beats: beats, note: "the breath before the arrival: everything but the washes pulled down, back on the downbeat" });
    return b.mark(last, "a breath").done();
  },
};
