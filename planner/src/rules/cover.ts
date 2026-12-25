// The album art's one push-in (the owner's decisions, 2026-11-10: the cover is rare, like a motif - the title card at
// the start, the end, at most one slow push-in during a breakdown, and the cover's patterns in the seeded pools): on a
// song with art, the breakdown it is given to (the longest of at least six bars, the first of equals) shows the cover
// in the show's two colours from its second bar, pushing slowly in until the passage ends, over the look's own
// programme (`sides: "continue"`) or the cover's colours blurred outward, as the seed picks. The art itself never
// enters a sheet: the rig draws it from the work dir.
import type { Treatment } from "../library/types.ts";
import type { Passage } from "./passages.ts";
import { Frag } from "../library/treatments/kit.ts";
import { WALLS } from "../library/walls.ts";
import { hashKey } from "../library/rng.ts";

export const COVER_PUSH: Treatment = {
  id: "cover.push", kind: "layer",
  tags: { classes: ["still", "slow", "mid", "fast", "frantic"], fns: ["breakdown"], from: [], note: "the album art in the show's two colours pushing slowly in over a breakdown: once a show, and only where the track has art" },
  write(ctx) {
    const b = new Frag(ctx, "cover.push");
    if (!ctx.song.cover || ctx.bars < 2) return b.done();
    const c = ctx.song.palette.base;
    const v = hashKey(ctx.song.seed, "cover-push") % 2;
    const params = WALLS["cover-push"].make(ctx.song, c, 0.6, v);
    // from the passage's second bar to its end, fading out over its last beat
    let beats = 0;
    for (let k = ctx.bar + 1; k < ctx.bar + ctx.bars; k++) beats += ctx.reading.bars[k]?.beats ?? 4;
    b.cue({ bar: ctx.bar + 1, beat: 1, roles: "wall", action: "wall", params: { ...params, beats, out: 4 }, duration_beats: 0, note: "the album art pushing in" });
    return b.mark(ctx.bar + 1, "the cover").done();
  },
};

/** The breakdown a song's one push-in goes to: the longest of six bars and more (the first of equals), or none. */
export function coverPushAt(passages: readonly Passage[]): number {
  let best = -1;
  passages.forEach((p, i) => { if (p.fn === "breakdown" && p.bars >= 6 && (best < 0 || p.bars > passages[best].bars)) best = i; });
  return best;
}
