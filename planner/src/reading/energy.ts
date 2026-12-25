// The song's energy class (section 4, "Song"; section 5's table): still, slow, mid, fast or frantic, from how much
// of the song the kit plays, how fast it hits, the tempo and the master's loudness. The class sets every ceiling
// downstream, so it is read from measurements; the song-level tags are a prior and only nudge a close call.
import type { EnergyClass, EnergyReading, ReadableMap } from "./types.ts";
import type { BarFacts } from "./bars.ts";
import { median, percentile } from "./signal.ts";

export function energyFeatures(map: ReadableMap, facts: BarFacts[], tempo: number): Record<string, number> {
  const music = facts.filter((f) => f.level > 0.05);
  const total = music.reduce((a, f) => a + f.dur, 0) || 1;
  const kitBars = music.filter((f) => f.kit);
  const kitShare = kitBars.reduce((a, f) => a + f.dur, 0) / total;
  const hitsPerSec = (f: BarFacts) => Object.values(f.hits).reduce((a, x) => a + x, 0) / f.dur;
  const kitRate = kitBars.length ? median(kitBars.map(hitsPerSec)) : 0;
  const kickPerBeat = kitBars.length ? median(kitBars.map((f) => (f.hits.kick ?? 0) / f.beats)) : 0;
  const fastBars = kitBars.filter((f) => ((f.hits.hihat ?? 0) + (f.hits.cymbals ?? 0)) / f.beats >= 3 || (f.hits.kick ?? 0) / f.beats >= 2.5);
  const sixteenths = kitBars.length ? fastBars.length / kitBars.length : 0;
  const lufs = map.loudness?.integrated_lufs ?? median(facts.map((f) => f.lufs));
  const contrast = percentile(facts.map((f) => f.lufs), 0.95) - percentile(facts.map((f) => f.lufs), 0.1);
  const onsetRate = music.length ? median(music.map((f) => (f.density * f.beats) / f.dur)) : 0;
  const tag = (name: string) => map.character?.song_tags?.speed?.find((t) => t[0].startsWith(name))?.[1] ?? 0;
  const tagSpeed = tag("very fast") + 0.5 * tag("fast tempo") - tag("slow tempo");
  // the low end: the 20-60 Hz band's level under the mix (median over the song, dB); and a groove genre's tag
  // (the tagger's hip-hop and disco, since 2026-11-10)
  const env = map.envelopes?.db ?? {};
  const mixDb = median((env.mix ?? []).filter((x) => x > -60)), subDb = median((env.sub ?? []).filter((x) => x > -80));
  const sub = Number.isFinite(mixDb) && Number.isFinite(subDb) ? subDb - mixDb : -60;
  const genre = (name: string) => map.character?.song_tags?.genre?.find((t) => t[0].startsWith(name))?.[1] ?? 0;
  const grooveTag = Math.max(genre("hip-hop"), genre("funk"));
  // rock: the tagger's rock genres, and the force it hears in the song (aggressive, heavy and energetic, intense)
  const energy = (name: string) => map.character?.song_tags?.energy?.find((t) => t[0].startsWith(name))?.[1] ?? 0;
  const rockTag = Math.max(genre("alternative rock"), genre("heavy metal"), genre("thrash metal"));
  const forceTag = energy("aggressive") + energy("energetic");
  return { tempo, kitShare, kitRate, kickPerBeat, sixteenths, lufs, contrast, onsetRate, tagSpeed, sub, grooveTag, rockTag, forceTag };
}

/** A groove song is mid at least (the owner on In Da Club, 2026-11-11: "i honestly think it's probably slow, however,
 *  it should probably be classified as mid because of the song and genre"): the kit through GROOVE_KIT of the song,
 *  steady (its loudness swinging under GROOVE_SWING LU), over a heavy low end (the sub within GROOVE_SUB dB of the mix)
 *  or a groove genre the tagger hears (hip-hop or disco at GROOVE_TAG). In Da Club scored slow on its tempo (90 bpm) and
 *  its quiet master (a vinyl single's rip, -14 LUFS), with the kit in 82 of its 83 bars, a 2.4 LU swing and the
 *  heaviest sub of the twelve (6.8 dB under the mix; the slow songs 18-23 under). It lifts no other song. */
export const GROOVE_KIT = 0.9, GROOVE_SWING = 5, GROOVE_SUB = -10, GROOVE_TAG = 0.4;
export function isGroove(x: Record<string, number>): boolean {
  return x.kitShare >= GROOVE_KIT && x.contrast < GROOVE_SWING && (x.sub >= GROOVE_SUB || x.grooveTag >= GROOVE_TAG);
}

/** A rock song is mid at least (the owner on their library, 2026-11-15: "dancing queen is fine, but hells bells and
 *  living on a prayer look too tame since they are rock songs"). The score reads a master's loudness and a kit's hit
 *  rate against a pop-punk kit's, so a mid-tempo rock song on an older, quieter master scores slow (Livin' on a Prayer
 *  0.32 at -16.1 LUFS, Hells Bells 0.45; mid starts at 0.48), and slow spends nothing and sizes nothing. Rock here is
 *  what the tagger hears: one of its rock genres at ROCK_TAG and force in the song (its aggressive and energetic tags
 *  together at ROCK_FORCE), with the kit through ROCK_KIT of the song and its loudness swinging under ROCK_SWING LU (a
 *  ballad that builds from nothing is not this: Dream On's kit plays 54 % of it). In the owner's library it lifts
 *  Hells Bells (rock 0.49, force 0.30), Livin' on a Prayer (0.43, 0.18) and Like a Stone (0.52, 0.24), and leaves
 *  Dancing Queen (no rock tag, force under 0), Yellow (force 0.02) and Losing My Religion (rock 0.34) slow. */
export const ROCK_KIT = 0.9, ROCK_SWING = 6, ROCK_TAG = 0.4, ROCK_FORCE = 0.15;
export function isRock(x: Record<string, number>): boolean {
  return x.kitShare >= ROCK_KIT && x.contrast < ROCK_SWING && x.rockTag >= ROCK_TAG && x.forceTag >= ROCK_FORCE;
}

/** Thresholds on one energy score; the numbers are for argument (section 5) and are recorded beside the scores.
 *  `rock`: false reads the class without the rock rule, as it was read before 2026-11-15. */
export function readEnergy(map: ReadableMap, facts: BarFacts[], tempo: number, opts: { rock?: boolean } = {}): EnergyReading {
  const x = energyFeatures(map, facts, tempo);
  // no kit for most of the song: still, whatever else (Someone Like You: the piano and the voice are the drummer)
  if (x.kitShare < 0.25) return { class: "still", score: 0, features: round(x), why: `the kit plays ${(x.kitShare * 100).toFixed(0)} % of the song` };
  // the score: the kit's hit rate (it carries the tempo and the subdivision), the master's loudness, the
  // sixteenths' share; each term near 1 at a typical fast song
  const rate = x.kitRate / 9;               // hits per second over the kit's bars: a pop-punk kit at 150 bpm ~ 9
  const loud = (x.lufs + 16) / 10;          // -16 LUFS 0, -6 LUFS 1
  const busy = x.sixteenths;                // the share of kit bars at sixteenths
  const tempoTerm = (x.tempo - 90) / 60;    // 90 bpm 0, 150 bpm 1
  const score = 0.35 * rate + 0.3 * loud + 0.2 * tempoTerm + 0.15 * busy + 0.05 * x.tagSpeed + 0.1 * (x.kitShare - 0.7);
  // frantic: a fast song at 140 bpm or more whose loudness swings nine LU or more between its breakdowns and its
  // drops (section 5: everything in rotation, with stillness between). One labelled example (Becoming Insane), so
  // this rule is the weakest of the five and the first to revisit on the library
  const frantic = score >= 0.6 && x.tempo >= 140 && x.contrast >= 9 && x.kitShare >= 0.5;
  const byScore: EnergyClass = frantic ? "frantic" : score < 0.48 ? "slow" : score < 0.7 ? "mid" : "fast";
  const groove = byScore === "slow" && isGroove(x);
  const rock = byScore === "slow" && !groove && opts.rock !== false && isRock(x);
  const cls: EnergyClass = groove || rock ? "mid" : byScore;
  return { class: cls, score: Math.round(score * 1000) / 1000, features: round(x), ...(rock ? { lifted: "rock" as const } : groove ? { lifted: "groove" as const } : {}), why: `score ${score.toFixed(2)} (kit ${x.kitRate.toFixed(1)} hits/s, ${x.lufs.toFixed(1)} LUFS, ${x.tempo.toFixed(0)} bpm, ${(busy * 100).toFixed(0)} % sixteenths, contrast ${x.contrast.toFixed(1)} LU)${groove ? `; a groove song, mid at least (the kit throughout, steady, the sub ${x.sub.toFixed(1)} dB under the mix, groove tag ${x.grooveTag.toFixed(2)})` : ""}${rock ? `; a rock song, mid at least (the kit throughout, steady, rock tag ${x.rockTag.toFixed(2)}, force ${x.forceTag.toFixed(2)})` : ""}` };
}

function round(x: Record<string, number>): Record<string, number> {
  const o: Record<string, number> = {};
  for (const [k, v] of Object.entries(x)) o[k] = Math.round(v * 1000) / 1000;
  return o;
}
