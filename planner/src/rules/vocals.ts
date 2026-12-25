// Where a vocal design is worn (the owner, 2026-11-15: "on slow songs with heavy vocals, we should sometimes have a
// robust design in the lasers or something, that follows along with the vocals more than the wave or stabs now"; and
// of the four designs of planner/src/library/vocals.ts, shown on a tour: "Keep all four").
//
// The rule, as it was put to the owner with the tour ("one design per song's biggest vocal passages, with the stabs
// and the wave staying elsewhere"):
//
//   - only in a still or a slow song that has a voice, and only on a passage of those classes
//   - the song's big vocal passages are its choruses: each one of six bars and more where the voice sings in half its
//     bars and more and has two notes a bar and more to follow wears a design in its lasers, for its whole length
//   - a song with no such chorus: the loudest in three of its sung verses and bridges instead (one at the least), no
//     two of them back to back
//   - which design: the four in an order drawn from the seed, the next one for each passage in the song's order, so a
//     song shows a different design each time (two passages back to back, a chorus read as two, change design where
//     everything else of the picture changes) and another seed shows them in another order
//   - everywhere else the voice is drawn as it was (the stabs on a spare mount, the look's own lasers)
//
// A design takes the passage's lasers and nothing else (vocals.ts `wearDesign`): the passage keeps its treatment and
// its layers and is written as it would be without the design; then the design's mounts become the design's on every
// projector, every other laser goes dark, and whatever the passage or a layer wrote for a laser (the look's own part
// walking its row, the lead's keys, the voice's stabs, a laser routine) is taken out. The heads still glide with the
// voice (voice.ts); the singer's spot, the wall and the level moments are the passage's own.
import type { Cls, Fragment, SectionFn, Song } from "../library/types.ts";
import type { Reading, ReadableMap } from "../reading/types.ts";
import type { Placement } from "../library/index.ts";
import { VOCAL_DESIGNS, voiceNotes, wearable } from "../library/vocals.ts";
import { shuffle } from "../library/rng.ts";
import { sungShare } from "./voice.ts";

export const VOCAL = {
  classes: ["still", "slow"] as Cls[],
  /** the big vocal passages, and what stands in for them in a song that has none */
  fns: ["chorus"] as SectionFn[], instead: ["verse", "bridge"] as SectionFn[], share: 1 / 3,
  /** a passage a design can follow the voice through: this long, the voice singing in this share of its bars, this
   *  many sung notes a bar */
  bars: 6, sung: 0.5, notes: 2,
};

/** How much of a passage the voice sings: the share of its bars it sings in, and its sung notes a bar. */
export function sungIn(song: Song, reading: Reading, map: ReadableMap, p: Pick<Placement, "bar" | "bars">): { share: number; notes: number } {
  if (!song.voice) return { share: 0, notes: 0 };
  const span = { reading, map, bar: p.bar, bars: p.bars };
  return { share: sungShare(span as never), notes: voiceNotes(span, song.voice).length / Math.max(1, p.bars) };
}
const levelIn = (reading: Reading, p: Pick<Placement, "bar" | "bars">) => { let s = 0, n = 0; for (let k = 0; k < p.bars; k++) { const b = reading.bars[p.bar + k]; if (b && b.i === p.bar + k) { s += b.level; n++; } } return n ? s / n : 0; };

/** Whether a passage is a chorus a design follows the voice through (the class judged by the song's where the passage
 *  was stepped up: steps.ts), wearability aside. */
export function vocalChorus(song: Song, reading: Reading, map: ReadableMap, p: Placement): boolean {
  if (!song.voice || !VOCAL.classes.includes(song.cls) || !VOCAL.classes.includes(p.stepped ? song.cls : p.cls ?? song.cls)) return false;
  if (!VOCAL.fns.includes(p.fn) || p.bars < VOCAL.bars) return false;
  const sung = sungIn(song, reading, map, p);
  return sung.share >= VOCAL.sung && sung.notes >= VOCAL.notes;
}

/** The design each placement wears (undefined: none), in the placements' order. `first`: each passage's own fragment
 *  from the first writing of the show (a design is worn only over a passage it can be written on: `wearable`). */
export function vocalDesigns(song: Song, reading: Reading, map: ReadableMap, placements: Placement[], first: (Pick<Fragment, "sections" | "looks"> | undefined)[]): (string | undefined)[] {
  const out: (string | undefined)[] = placements.map(() => undefined);
  if (!song.voice || !VOCAL.classes.includes(song.cls)) return out;
  const order = shuffle(song.seed, "vocal designs", VOCAL_DESIGNS.filter((d) => d.classes.includes(song.cls)).map((d) => d.id));
  if (!order.length) return out;
  const can = placements.map((p, i) => {
    // (a passage stepped up a class keeps the design it would wear: judged by the song's class, steps.ts)
    if (!VOCAL.classes.includes(p.stepped ? song.cls : p.cls ?? song.cls) || p.bars < VOCAL.bars || !first[i] || !wearable(first[i]!)) return false;
    const sung = sungIn(song, reading, map, p);
    return sung.share >= VOCAL.sung && sung.notes >= VOCAL.notes;
  });
  const inOrder = placements.map((_, i) => i).sort((a, b) => placements[a].bar - placements[b].bar);
  const touching = (a: number, b: number) => placements[a].bar + placements[a].bars === placements[b].bar || placements[b].bar + placements[b].bars === placements[a].bar;
  let chosen = inOrder.filter((i) => can[i] && VOCAL.fns.includes(placements[i].fn));
  if (!chosen.length) {
    const others = inOrder.filter((i) => can[i] && VOCAL.instead.includes(placements[i].fn)).sort((a, b) => levelIn(reading, placements[b]) - levelIn(reading, placements[a]) || placements[a].bar - placements[b].bar);
    const n = others.length ? Math.max(1, Math.round(others.length * VOCAL.share)) : 0;
    const took: number[] = [];
    for (const i of others) { if (took.length >= n) break; if (!took.some((j) => touching(i, j))) took.push(i); }
    chosen = took.sort((a, b) => placements[a].bar - placements[b].bar);
  }
  chosen.forEach((i, n) => { out[i] = order[n % order.length]; });
  return out;
}
