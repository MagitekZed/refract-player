// A passage steps up a class where the band comes in (the owner on Indica's A Way Away, 2026-11-15: "it's a still song,
// but in the 150s and at 159, drums and a guitar enter for a brief interlude. we should be able to kick that section up
// a notch out of 'still'"; and, shown that the stretch scores mid on its own bars, two classes up: "lets jump it the
// full two classes up").
//
// A song is still where its kit plays under a quarter of it (reading/energy.ts): the whole song then wears the still
// class, and a stretch where the drums come in wore it too. Measured on A Way Away: the drums stem and the bass stem
// are silent but for bars 150 to 175, where both stand some 50 dB over the rest of the song; the kit's hits are read
// from 159 to 174 (a kick three times a bar, the cymbals), its stem already up from 150; the reading's own formula on
// those bars scores 0.49 to 0.57, mid.
//
// The rule, in a song whose kit is not its main material (it plays under KIT_MAIN of the song, the still songs):
//   - the band's stretches: runs of STEP.least bars and more where the kit is read, or where the drums stem stands
//     within STEP.stem dB of the kit's own level (its read bars' upper quartile: the drums before the transcription
//     hears their hits, A Way Away's 150 to 158), a gap of STEP.bridge bar bridged;
//   - a stretch's class: the reading's formula on its bars where the kit is read (STEP.least of them at least), its
//     loudness the master's moved by how far the stretch sits from the song (as the passages were measured);
//   - where that class is above the song's, the passages are cut at the reading's section boundary nearest the
//     stretch's first and last bar (within STEP.snap bars), so the look changes where the music does;
//   - and a passage with half its bars and more in the stretch is written at its class: its treatment chosen at it,
//     its looks at its size, its layers its own (the kit's pulse, the motion), and the song's spending budget grows by
//     that class's for those minutes (a still song's is nothing).
// Everywhere else the song is its own class. `steps: false` writes the show without (the switch).
//
// The owner, having watched A Way Away's (2026-11-15: "this change looked great"): "I think we should do it for slow
// songs as well, though those ones would bump up one category less. so if a still song has a fast part like mid, it
// will jump the full two. however, for a slow song, if it has a fast part, it would only jump one to mid". So:
//   - a step is STEP.most classes at the most: two from still, one from slow (a still song's fast stretch is mid);
//   - in a slow song (its kit its main material, so no stretch to find: the kit plays throughout) each passage is
//     scored the same way on its own sounding bars (STEP.least of them at least), and steps where that is above slow;
//     the formula scores bars whose kit plays under a quarter of them as still, so a passage the band sits out of does
//     not step. Measured on the owner's library and the eval tracks: 8 of 15 slow songs, 9 to 43 % of each (Once Upon
//     a Time the most);
//   - a stepped passage the vocal designs would have worn keeps its design (rules/vocals.ts: judged by the song's
//     class, not the step's): six choruses would otherwise have lost theirs (Artillery's two, In This World's, the
//     Phantom's, Once Upon a Time's two).
import type { Cls } from "../library/types.ts";
import type { Reading, ReadableMap, ReadSection } from "../reading/types.ts";
import { barFacts, type BarFacts } from "../reading/bars.ts";
import { readEnergy } from "../reading/energy.ts";
import { KIT_MAIN } from "../reading/sections.ts";
import { median, percentile } from "../reading/signal.ts";

export const STEP = { stem: 10, least: 4, bridge: 1, snap: 2, most: { still: 2, slow: 1 } as Partial<Record<Cls, number>> };
const ORDER: Cls[] = ["still", "slow", "mid", "fast", "frantic"];

export interface Stretch { bars: [number, number]; cls: Cls; score: number; read: number; why: string }

/** The band's stretches of a song whose kit is not its main material, each with the class its own bars score at;
 *  only those above the song's class are returned. */
export function bandStretches(map: ReadableMap, reading: Reading, songCls: Cls, facts: BarFacts[] = barFacts(map)): Stretch[] {
  if (!facts.length || (reading.energy.features.kitShare ?? 1) >= KIT_MAIN) return [];
  const kitRef = percentile(facts.filter((f) => f.kit).map((f) => f.drumsDb).filter(Number.isFinite), 0.75);
  const band = (f: BarFacts) => f.kit || (Number.isFinite(kitRef) && Number.isFinite(f.drumsDb) && f.drumsDb >= kitRef - STEP.stem);
  const runs: [number, number][] = [];
  for (let k = 0; k < facts.length; k++) {
    if (!band(facts[k])) continue;
    let e = k;
    for (;;) {
      let next = -1;
      for (let d = 1; d <= STEP.bridge + 1 && e + d < facts.length; d++) if (band(facts[e + d])) { next = e + d; break; }
      if (next < 0) break;
      e = next;
    }
    if (e - k + 1 >= STEP.least) runs.push([k, e]);
    k = e;
  }
  const music = facts.filter((f) => f.level > 0.05);
  const master = map.loudness?.integrated_lufs ?? median(music.map((f) => f.lufs));
  const out: Stretch[] = [];
  for (const [a, z] of runs) {
    const all = facts.slice(a, z + 1), read = all.filter((f) => f.kit);
    if (read.length < STEP.least) continue;
    const lufs = master + median(all.map((f) => f.lufs)) - median(music.map((f) => f.lufs));
    const e = readEnergy({ ...map, loudness: { integrated_lufs: lufs } } as ReadableMap, read, reading.energy.features.tempo ?? reading.tempo);
    const cls = stepTo(songCls, e.score);
    if (!cls) continue;
    out.push({ bars: [facts[a].i, facts[z].i], cls, score: e.score, read: read.length, why: `the band in bars ${facts[a].i} to ${facts[z].i} (the kit read in ${read.length} of them), scoring ${e.score.toFixed(2)} on its own bars: ${cls}` });
  }
  return out;
}

/** The class a score steps a song's class up to, STEP.most classes at the most (none where it is not above). */
export function stepTo(songCls: Cls, score: number): Cls | undefined {
  const own: Cls = score < 0.48 ? "slow" : score < 0.7 ? "mid" : "fast";
  const from = ORDER.indexOf(songCls), most = STEP.most[songCls] ?? 0;
  const to = Math.min(ORDER.indexOf(own), from + most);
  return to > from ? ORDER[to] : undefined;
}

/** The reading's formula on some bars of a song (the kit's share of them, its hit rate, its sixteenths), its loudness
 *  the master's moved by how far those bars sit from the song's. */
export function scoreOf(map: ReadableMap, reading: Reading, facts: BarFacts[], bars: BarFacts[]): ReturnType<typeof readEnergy> {
  const music = facts.filter((f) => f.level > 0.05);
  const master = map.loudness?.integrated_lufs ?? median(music.map((f) => f.lufs));
  const lufs = master + median(bars.map((f) => f.lufs)) - median(music.map((f) => f.lufs));
  return readEnergy({ ...map, loudness: { integrated_lufs: lufs } } as ReadableMap, bars, reading.energy.features.tempo ?? reading.tempo);
}

export interface Step { cls: Cls; why: string }

/** The step each passage takes (undefined: none): a still song's from the band's stretches, a slow song's from each
 *  passage's own bars. */
export function stepsOf(map: ReadableMap, reading: Reading, songCls: Cls, passages: { bar: number; bars: number }[], stretches: Stretch[], facts: BarFacts[]): (Step | undefined)[] {
  if (songCls === "slow") return passages.map((p) => {
    // (its sounding bars, STEP.least of them at least; the formula scores bars whose kit plays under a quarter of
    // them as still: reading/energy.ts)
    const bars = facts.filter((f) => f.i >= p.bar && f.i < p.bar + p.bars && f.level > 0.05);
    if (bars.length < STEP.least) return undefined;
    const e = scoreOf(map, reading, facts, bars);
    const cls = stepTo(songCls, e.score);
    return cls ? { cls, why: `its own bars score ${e.score.toFixed(2)}: a step from slow to ${cls}` } : undefined;
  });
  return passages.map((p) => { const s = stepOf(p, stretches); return s ? { cls: s.cls, why: `the band comes in: ${s.cls}, ${s.why}` } : undefined; });
}

/** The bars the passages are cut at for the stretches: the reading's section boundary nearest each stretch's first bar
 *  and the bar after its last, within STEP.snap bars. */
export function stretchCuts(sections: ReadSection[], stretches: Stretch[]): Set<number> {
  const starts = sections.map((s) => s.bars[0]);
  const cuts = new Set<number>();
  for (const s of stretches) for (const at of [s.bars[0], s.bars[1] + 1]) {
    const best = starts.filter((b) => Math.abs(b - at) <= STEP.snap).sort((x, y) => Math.abs(x - at) - Math.abs(y - at) || y - x)[0];
    if (best !== undefined) cuts.add(best);
  }
  return cuts;
}

/** The class a passage is written at: a stretch's where half its bars and more lie in it, else none (the song's). */
export function stepOf(p: { bar: number; bars: number }, stretches: Stretch[]): Stretch | undefined {
  return stretches.find((s) => Math.min(p.bar + p.bars - 1, s.bars[1]) - Math.max(p.bar, s.bars[0]) + 1 >= p.bars / 2);
}
