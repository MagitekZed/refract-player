// Level rules (the owner's idea, decision 15: moments when the loudness or the waveform crosses a threshold): the
// reading's level moments inside a passage, where no section change already marks them, become hits. They ride on
// the passage as its last layer (not one of its two: they are the signal's, not the music's parts), so they spend from
// what the passage and its layers left of its allowance, and never stack on a drop or a build that already has its
// strobe; and none falls in a passage's first two bars (the look's own arrival is the event there), in its last bar
// (the next look leaves from there), or in a hole or a break (themselves the moment).
//   - a surge (the loudness jumping five LU into a bar) or the loud line crossed and held: a hit on the beat it lands:
//     a strobe flash in the busy classes (Sk8er Boi's hits where the drums play alone, Becoming Insane's flash on the
//     hit that opens a hole), the lit fans flashing in the mid class (Children's beam strobes on its fills); the wall
//     lifts with it in every class (the quiet classes spend nothing: the wall alone answers);
//   - a near silence inside the music (a quarter second and more under the song's floor): the wall drops out with it
//     and the music's return is hit the same way.
// One moment a phrase at most, so a passage of surges does not become a strobe passage.
import type { Treatment, Ctx, Cls } from "../library/types.ts";
import type { LevelMoment } from "../reading/types.ts";
import { Frag } from "../library/treatments/kit.ts";

const BUSY = (c: Cls) => c === "fast" || c === "frantic";

/** Where a moment's hit lands: its own beat, or for a silence the music's return after it. */
function landing(ctx: Ctx, e: LevelMoment): { bar: number; beat: number } {
  if (e.type !== "silence") return { bar: e.bar, beat: Math.max(1, Math.round(e.beat)) };
  let bar = e.bar, beat = e.beat + (e.value * ctx.song.tempo) / 60;
  for (let guard = 0; guard < 8; guard++) { const n = ctx.reading.bars[bar]?.beats ?? 4; if (beat < n + 1) break; beat -= n; bar++; }
  return { bar, beat: Math.max(1, Math.floor(beat)) };
}

/** The level moments a passage carries: surges, the loud line and silences, past its first two bars and before its
 *  last, one a phrase. */
export function levelsIn(ctx: Ctx): LevelMoment[] {
  if (ctx.fn === "hole" || ctx.fn === "break") return [];
  const out: LevelMoment[] = [];
  const phrases = new Set<number>();
  for (const e of ctx.reading.levels) {
    if (e.type !== "surge" && e.type !== "up" && e.type !== "silence") continue;
    const k = e.bar - ctx.bar;
    if (k < 2 || k >= ctx.bars - 1) continue;
    const ph = Math.floor(k / 4);
    if (phrases.has(ph)) continue;
    phrases.add(ph);
    out.push(e);
  }
  return out;
}

export const LEVEL_MOMENTS: Treatment = {
  id: "level.moments", kind: "layer",
  tags: { classes: ["still", "slow", "mid", "fast", "frantic"], fns: ["intro", "verse", "chorus", "bridge", "build", "drop", "breakdown", "instrumental", "outro"], from: [{ sheet: "sk8er-boi", looks: ["chorus"], bars: [[33, 34], [68, 69], [51, 51]] }, { sheet: "becoming-insane", looks: ["hole"], bars: [[80, 80], [122, 122]] }, { sheet: "children", programmes: ["fill-flash"] }], note: "the level rules: where the loudness jumps into a bar, crosses the song's loud line, or falls to near silence inside a passage, a hit on the beat (a strobe flash in the busy classes, the lit fans flashing in the mid) and the wall lifting with it, or dropping out over a silence; one a phrase, from what the passage left of its budget" },
  write(ctx) {
    const b = new Frag(ctx, "level.moments");
    for (const e of levelsIn(ctx)) {
      if (e.type === "silence") b.cue({ bar: e.bar, beat: Math.max(1, Math.round(e.beat)), roles: "wall", action: "wall", params: { lift: -1 }, duration_beats: 1, note: "level: the music stops" });
      const at = landing(ctx, e);
      if (at.bar >= ctx.bar + ctx.bars) continue;
      const why = e.type === "surge" ? `the loudness jumps ${e.value} LU` : e.type === "up" ? "the loud line crossed" : "the music returns";
      if (BUSY(ctx.cls) && b.may("strobes")) { b.cueProg(["strobes"], at.bar, at.beat, "flash"); b.spend({ strobes: 1 }); }
      else if (ctx.cls === "mid" && b.may("beamStrobes")) { b.cueProg(["@lasers"], at.bar, at.beat, "beam-strobe", { beats: 1 }); b.spend({ beamStrobes: 1 }); }
      b.cue({ bar: at.bar, beat: at.beat, roles: "wall", action: "wall", params: { lift: 0.35 }, duration_beats: 4, note: `level: ${why}` });
      b.mark(e.bar, e.type === "silence" ? "silence" : e.type === "surge" ? "surge" : "loud line");
    }
    return b.done();
  },
};
