// What plays in each bar, from the lanes and the stems (the reading's ground floor). The rules read these facts at
// the bar whatever the section is called (decision 15).
import type { ReadableMap } from "./types.ts";
import { envDb, hitsOf, lanesOf, lowerBound, lufsOver, momentary, notesOf, percentile, slopeOf, clamp01 } from "./signal.ts";

export interface BarFacts {
  i: number; start: number; end: number; beats: number; dur: number;
  gridded: boolean;
  lufs: number; level: number; slope: number;
  /** the quietest beat of the bar (momentary loudness over a beat's window): a hole may last two beats of a bar
   *  that opens on a hit (Becoming Insane's holes), which the bar's mean hides */
  floorLufs: number;
  drumsDb: number;
  /** the bass stem's level over the bar (dBFS): the low end a build strips and a drop brings back */
  bassDb: number;
  /** the vocal stem's level over the bar (dBFS): the voice can be gone while its lane keeps a few bleed notes */
  vocalsDb: number;
  /** strong hits per kit piece (a ghost under velocity 0.12 does not count) */
  hits: Record<string, number>;
  kit: boolean; kick: boolean; snare: boolean; hats: boolean; roll: number;
  /** onsets per pitched lane (a chord's notes folded into one) */
  onsets: Record<string, number>;
  /** each lane's activity against its own busy bars (0..1) */
  act: Record<string, number>;
  sung: number;
  /** pitch-class profile of the band (the voice left out), L2-normalised */
  chroma: number[];
  /** pitch-class profile of the lead candidates per lane, for the lead's repeat test */
  pattern: Record<string, string>;
  density: number; densityN: number;
  voices: number;
}

const GHOST = 0.12;
/** A run of this many bars or fewer read as the kit, with no kick in it and the drums stem this far under the song's
 *  kit level, the kit out on both sides, is not the kit (claps, ghosts). */
export const KIT_ISLAND_BARS = 4, KIT_ISLAND_DB = 15;
/** The kit carries through a bar its lanes lose where the drums stem stays within this of the level it had, after
 *  this many bars of the kit, and no beat of the bar falls this far under the bar's loudness. */
export const KIT_CARRY_DB = 3, KIT_CARRY_AFTER = 2, KIT_CARRY_FLOOR_LU = 4;

export function barFacts(map: ReadableMap): BarFacts[] {
  const { kit: kitLanes, pitched } = lanesOf(map);
  const mom = momentary(map);
  const bars = map.grid.bars;
  const hits: Record<string, [number, number][]> = {};
  for (const l of kitLanes) hits[l] = hitsOf(map, l).filter((h) => h[1] >= GHOST);
  const notes: Record<string, [number, number, number, number][]> = {};
  for (const l of pitched) notes[l] = notesOf(map, l);
  const absentVoice = !notes.vocals?.length;

  const count = (arr: [number, number][], t0: number, t1: number) => lowerBound(arr, t1, (h) => h[0]) - lowerBound(arr, t0, (h) => h[0]);
  const out: BarFacts[] = bars.map((b, k) => {
    const start = b.start, end = b.end > b.start ? b.end : b.start + 0.5;
    const beats = b.n_beats > 0 ? b.n_beats : Math.max(1, Math.round((end - start) / (map.grid.median_beat_s ?? 0.5)));
    const traj = map.trajectory[k]?.i === b.i ? map.trajectory[k] : map.trajectory.find((t) => t.i === b.i);
    const lufs = typeof traj?.loudness_lufs === "number" ? traj.loudness_lufs : mom.lufs.length ? lufsOver(mom, start, end) : -30;
    const h: Record<string, number> = {};
    for (const l of kitLanes) h[l] = count(hits[l], start, end);
    const onsets: Record<string, number> = {};
    const chroma = new Array(12).fill(0);
    const pattern: Record<string, string> = {};
    let sung = 0;
    for (const l of pitched) {
      const nn = notes[l];
      let j = lowerBound(nn, start - 8, (n) => n[0]);
      let on = 0, lastOn = -1;
      const cover: [number, number][] = [];
      const pcs = new Set<number>();
      const slots: string[] = [];
      for (; j < nn.length && nn[j][0] < end; j++) {
        const n = nn[j];
        if (n[1] <= start) continue;
        const a = Math.max(start, n[0]), z = Math.min(end, n[1]);
        if (z <= a) continue;
        if (n[0] >= start) {
          if (n[0] - lastOn >= 0.03) { on++; lastOn = n[0]; }
          pcs.add(n[2] % 12);
          slots.push(`${Math.round(((n[0] - start) / (end - start)) * beats * 4)}:${n[2] % 12}`);
        }
        if (l === "vocals") cover.push([a, z]);
        else chroma[n[2] % 12] += (z - a) * (l === "bass" ? 0.7 : 1);
      }
      onsets[l] = on;
      pattern[l] = [...new Set(slots)].sort().join(",");
      if (l === "vocals" && cover.length) {
        cover.sort((x, y) => x[0] - y[0]);
        let tot = 0, cs = cover[0][0], ce = cover[0][1];
        for (const [a, z] of cover.slice(1)) { if (a > ce) { tot += ce - cs; cs = a; ce = z; } else ce = Math.max(ce, z); }
        tot += ce - cs;
        sung = tot / (end - start);
      }
    }
    const norm = Math.hypot(...chroma);
    const kitN = Object.values(h).reduce((a, x) => a + x, 0);
    const pitchN = Object.values(onsets).reduce((a, x) => a + x, 0);
    const beatLen = (end - start) / beats;
    // (only where the momentary loudness covers the bar: a map without it reads the bar's own loudness)
    let floorLufs = Infinity;
    if (mom.lufs.length * mom.hop >= end - 0.05) for (let t = start; t + beatLen <= end + 1e-6; t += beatLen / 2) floorLufs = Math.min(floorLufs, lufsOver(mom, t, t + beatLen));
    return {
      i: b.i, start, end, beats, dur: end - start, gridded: !!b.has_grid && (b.beats?.length ?? 0) > 0,
      lufs, level: 0, slope: 0, floorLufs: Number.isFinite(floorLufs) ? floorLufs : lufs, drumsDb: envDb(map, "drums", start, end), bassDb: envDb(map, "bass", start, end), vocalsDb: envDb(map, "vocals", start, end), hits: h,
      kit: false, kick: false, snare: false, hats: false,
      // snare and toms per beat, and a kick past eighths (Becoming Insane's kick rolls in sixteenths)
      roll: ((h.snare ?? 0) + (h.toms ?? 0)) / beats + Math.max(0, (h.kick ?? 0) / beats - 2),
      onsets, act: {}, sung: absentVoice ? 0 : sung, chroma: norm > 0 ? chroma.map((x) => x / norm) : chroma, pattern,
      density: (kitN + pitchN) / beats, densityN: 0, voices: 0,
    };
  });

  // the kit's own level: where its lanes hit hardest the drums stem sits at the song's kit level; a bar more than
  // 20 dB under it is not the kit playing (Children's shaker under the tide, Sandstorm's ghosts of the bass line)
  const kitBars = out.filter((f) => (f.hits.kick ?? 0) + (f.hits.snare ?? 0) >= 2);
  const kitRef = percentile(kitBars.map((f) => f.drumsDb), 0.75);
  const gate = (f: BarFacts) => !Number.isFinite(kitRef) || !Number.isFinite(f.drumsDb) || f.drumsDb >= kitRef - 20;
  const kitAbsent = !!map.grid.kit_absent || !kitLanes.length;
  for (const f of out) {
    const g = !kitAbsent && gate(f);
    const k = f.hits.kick ?? 0, s = f.hits.snare ?? 0, hh = (f.hits.hihat ?? 0) + (f.hits.cymbals ?? 0);
    f.kick = g && k >= 2;
    f.snare = g && s >= 1;
    f.hats = g && hh >= 2;
    f.kit = g && (k + s >= 2 || hh >= 3);
    if (!f.kit) f.roll = g ? f.roll : 0;
  }

  // The lanes against the stem, both ways (the audit of 2026-11-11, docs/AUDIT-2026-11-11.md).
  // A short run read as the kit with no kick anywhere in it and the drums stem well under the song's kit level, the
  // kit out on both sides, is claps or ghosts, not the kit arriving: Get Lucky's breakdown (76-86) has two claps a
  // bar 19.5 dB under the beat, which passed the 20 dB gate by half a dB for three bars and read as a chorus.
  if (!kitAbsent && Number.isFinite(kitRef)) for (let a = 0; a < out.length; ) {
    if (!out[a].kit) { a++; continue; }
    let z = a; while (z + 1 < out.length && out[z + 1].kit) z++;
    const run = out.slice(a, z + 1);
    const faint = run.every((f) => (f.hits.kick ?? 0) < 1 && Number.isFinite(f.drumsDb) && f.drumsDb < kitRef - KIT_ISLAND_DB);
    if (a > 0 && z < out.length - 1 && run.length <= KIT_ISLAND_BARS && faint) for (const f of run) { f.kit = f.kick = f.snare = f.hats = false; f.roll = 0; }
    a = z + 1;
  }
  // And the lanes go dark for a bar or two where the transcriber loses the kit while the drums stem plays on at the
  // level it had (Get Lucky 3-4; Once Upon a Time, fourteen times in its first 48 bars): that is the kit carrying on,
  // its pieces the last heard ones'. Only after two bars of the kit (a boom or a fill alone is not a groove to carry:
  // Sandstorm's booms ring into the next bar at their own level), only where the bar's own kick and snare are all
  // but silent in the lanes (a bar the lanes do hear is theirs to read), and only where no beat of it falls quiet (a
  // hole of two beats in a bar that opens on a hit keeps the stem's bar level up: Becoming Insane's holes).
  if (!kitAbsent) {
    let ref = NaN, last: BarFacts | null = null, runLen = 0;
    for (const f of out) {
      if (f.kit) { ref = Number.isFinite(ref) ? 0.5 * ref + 0.5 * f.drumsDb : f.drumsDb; last = f; runLen++; continue; }
      const dark = (f.hits.kick ?? 0) + (f.hits.snare ?? 0) <= 1;
      if (last && runLen >= KIT_CARRY_AFTER && dark && Number.isFinite(ref) && Number.isFinite(f.drumsDb) && Math.abs(f.drumsDb - ref) <= KIT_CARRY_DB && f.floorLufs >= f.lufs - KIT_CARRY_FLOOR_LU) {
        f.kit = true; f.kick = last.kick; f.snare = last.snare; f.hats = last.hats; runLen++;
      } else { last = null; ref = NaN; runLen = 0; }
    }
  }

  // the voice's own level gates its lane against bleed: a bar whose vocal stem sits 25 dB under the sung level
  // carries no voice whatever the lane says
  if (!absentVoice) {
    const sungRef = percentile(out.filter((f) => f.sung > 0.3).map((f) => envDb(map, "vocals", f.start, f.end)), 0.5);
    if (Number.isFinite(sungRef)) for (const f of out) { const v = envDb(map, "vocals", f.start, f.end); if (Number.isFinite(v) && v < sungRef - 25) f.sung = 0; }
  }

  // activity against each lane's busy bars, the voices playing, density and level within the song's own range
  for (const l of pitched) {
    const ref = Math.max(1, percentile(out.map((f) => f.onsets[l]).filter((x) => x > 0), 0.8));
    for (const f of out) f.act[l] = clamp01(f.onsets[l] / ref);
  }
  for (const l of kitLanes) {
    const ref = Math.max(1, percentile(out.map((f) => f.hits[l]).filter((x) => x > 0), 0.8));
    for (const f of out) f.act[l] = f.kit || l === "cymbals" ? clamp01(f.hits[l] / ref) : 0;
  }
  for (const f of out) f.voices = pitched.filter((l) => (l === "vocals" ? f.sung >= 0.15 : f.onsets[l] >= 2)).length;
  const dRef = Math.max(1e-6, percentile(out.map((f) => f.density), 0.95));
  const lo = percentile(out.map((f) => f.lufs).filter((x) => x > -60), 0.05), hi = percentile(out.map((f) => f.lufs), 0.95);
  for (let k = 0; k < out.length; k++) {
    const f = out[k];
    f.densityN = clamp01(f.density / dRef);
    f.level = hi > lo ? clamp01((f.lufs - lo) / (hi - lo)) : 0.5;
    f.slope = slopeOf(out.slice(Math.max(0, k - 3), k + 1).map((x) => x.lufs));
  }
  return out;
}
