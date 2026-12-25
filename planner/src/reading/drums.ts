// Where the toms carry the groove (the owner, 2026-11-28, of Woodkid's Run Boy Run: "it has a lot of vocals and
// driving drums"; then "Build it"). There the march is on the toms, 12 to 16 hits a bar, over a kick that keeps a
// steady four, and the show followed the kick alone: nothing in the generated shows follows the toms but one
// breakdown's shaft. Over the library (77 songs) 14 have such stretches, 4 to 47 s each, and in none of them did a
// light follow the toms.
//
// A tom-groove bar: `hits` tom hits and more, on `beats` of the bar's beats and more (a fill down the toms at a
// phrase's end bunches into the bar's last beat or two), with the bar before or after it the same (a pattern that
// goes on: one dense bar is a fill). Grooves `join` bars apart and less are one. Each says whether the kick under it
// is `thin` (under `thin` hits a bar: Too Close's toms play over a kick once a bar), where the pump the show keeps on
// the kick has little to pump on.
import type { ReadableMap, Span } from "./types.ts";
import type { BarFacts } from "./bars.ts";
import { hitsOf } from "./signal.ts";

export const TOM_GROOVE = { hits: 6, beats: 3, join: 1, thin: 2, ghost: 0.12 };

export interface TomGroove extends Span {
  /** the kick's hits a bar under it, on the mean */
  kick: number;
  /** the kick under it plays under `TOM_GROOVE.thin` a bar: the toms carry the beat too */
  thin: boolean;
}

/** The stretches where the toms carry the groove, in time order. */
export function readTomGrooves(map: ReadableMap, facts: BarFacts[], g: typeof TOM_GROOVE = TOM_GROOVE): TomGroove[] {
  const toms = hitsOf(map, "toms").filter((h) => h[1] >= g.ghost).map((h) => h[0]);
  if (toms.length < g.hits * 2) return [];
  let j = 0;
  const dense = facts.map((f) => {
    while (j < toms.length && toms[j] < f.start - 0.03) j++;
    let k = j; const on = new Set<number>(); let n = 0;
    const len = f.dur / Math.max(1, f.beats);
    while (k < toms.length && toms[k] < f.end - 0.03) { n++; on.add(Math.max(0, Math.floor((toms[k] - f.start + 0.03) / len))); k++; }
    return n >= g.hits && on.size >= Math.min(g.beats, Math.max(1, f.beats - 1));
  });
  const groove = dense.map((d, k) => d && (!!dense[k - 1] || !!dense[k + 1]));
  const out: TomGroove[] = [];
  for (let k = 0; k < facts.length; k++) {
    if (!groove[k]) continue;
    let e = k; while (e + 1 < facts.length && groove[e + 1]) e++;
    const last = out[out.length - 1];
    if (last && facts[k].i - last.bars[1] - 1 <= g.join) { last.bars = [last.bars[0], facts[e].i]; last.end = facts[e].end; }
    else out.push({ start: facts[k].start, end: facts[e].end, bars: [facts[k].i, facts[e].i], kick: 0, thin: false });
    k = e;
  }
  for (const s of out) {
    const fs = facts.filter((f) => f.i >= s.bars[0] && f.i <= s.bars[1]);
    s.kick = Math.round((fs.reduce((a, f) => a + (f.hits.kick ?? 0), 0) / Math.max(1, fs.length)) * 10) / 10;
    s.thin = s.kick < g.thin;
  }
  return out;
}
