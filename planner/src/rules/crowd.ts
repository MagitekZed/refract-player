// The crowd's energy (the owner's brainstorm answers, 2026-11-28: "the crowd's bounce is subtle and everyone is in
// sync; vary the height and energy of the movement"; and on starting it, 2026-12-06: "while we want to increase the
// energy, we definitely still want to tie it to the beat so that the crowd is _mostly_ in sync with a little variation
// to look organic").
//
// Until now the rig moved the crowd from the map alone: a dip of a few centimetres on each of the kick lane's hits,
// the same in a verse as in a chorus, and a small hop for a third of the room where the song was at its loudest. Here
// the sheet says how hard the room moves, passage by passage, and the rig turns that into motion on the beat
// (rig/src/crowd.ts): a sway on the bar where the music is quiet or has no drums, a bounce on every beat as it lifts,
// jumps that land on the beat from the front rows back as it peaks, each figure a little late or early and its own
// height, never off the beat. The sheet's three numbers:
//   energy   0..1: from the passage's class (a stepped passage's own), its function, its level, how often its music
//            has come round, and the song's climax; a passage the kit barely plays in is held to a sway (no beat to
//            bounce to); a build climbs to its end over its own length; the hole before a drop drops the room to
//            near still, and the drop lands at full;
//   hands    0..1: the share of the arm-raisers with their hands up: the choruses (more in the busy classes), the
//            drops, the climax, the hole (waiting for the drop);
//   clap     1 where the room claps over its head on the beat: a build in the mid classes and up;
//   phones   0..1: the share of the raisers holding up a phone (PHONES; the sheet's `lights` says phones or lighters):
//            a still or slow song's choruses, more on each, the most on the last.
// `audience: false` writes none: the rig moves the crowd from the map's loudness as before (its fallback); `phones:
// false` writes no phones.
import type { Cls, SectionFn } from "../library/types.ts";
import type { Placement } from "../library/index.ts";
import type { Reading } from "../reading/types.ts";
import type { Passage } from "./passages.ts";
import { believed } from "./dials.ts";

export const CROWD = {
  /** the energy of a class at a passage of middling level and function */
  base: { still: 0.15, slow: 0.28, mid: 0.5, fast: 0.62, frantic: 0.72 } as Record<Cls, number>,
  /** what a function adds */
  fn: { chorus: 0.2, drop: 0.38, instrumental: 0.14, verse: 0, bridge: -0.05, build: 0.04, breakdown: -0.22, intro: -0.2, outro: -0.12, break: -0.05, hole: 0 } as Record<SectionFn, number>,
  /** the level's weight (a passage's level, believed by the song's level trust, about 0.5) */
  level: 0.25,
  /** the room warms up as the music comes round: this much a return, up to `retMax` returns */
  ret: 0.04, retMax: 3,
  /** the climax adds this */
  climax: 0.1,
  /** a build climbs this far past its own energy by its end (over its whole length) */
  buildRise: 0.18,
  /** a passage the kit plays in fewer than `kitShare` of its bars sways at the most this energy */
  kitShare: 0.5, kitless: 0.3,
  /** the hole before a drop: the room nearly still, its hands up (the busy classes: in a still or slow song the
   *  reading's hole is a breath before a chorus, and the room sways on through it) */
  hole: 0.12, holeClasses: ["mid", "fast", "frantic"] as Cls[],
  /** the share of the raisers with their hands up in a chorus, by class; a drop and the hole all of them; an
   *  instrumental of the busy classes some; the climax adds `climaxHands` */
  hands: { still: 0.5, slow: 0.55, mid: 0.45, fast: 0.6, frantic: 0.7 } as Record<Cls, number>, instrumentalHands: 0.35, climaxHands: 0.25,
  /** the classes whose builds clap, and the most a clapping build climbs to (the room claps and bounces; it jumps
   *  on the drop) */
  clap: ["mid", "fast", "frantic"] as Cls[], clapTop: 0.8,
  /** beats a change takes from its downbeat (an arrival, a drop and the hole snap) */
  fade: 2,
};

/** Phones up (the brainstorm's sketch, 2026-11-28: "in a ballad's big chorus ... part of the crowd raises phones ...
 *  more phones come up on the last chorus, then they go down ... rock ballads get lighters instead"; the owner: "we
 *  might want to work on crowd energy and movement first actually, and then we can add the phones idea to that"). In
 *  a song of `classes` (the song's own class: a stepped passage of a ballad is still a ballad's) a share of the
 *  raisers hold up a light through each chorus: `share[0]` of them on the first, climbing to `share[1]` on the last;
 *  the climax holds `share[1]` at the least, a chorus or not; they come down between. A rock ballad holds up lighters:
 *  the most of the tagger's `rock` genres at `lighterRock` at least, and no less than its pop (in the owner's library
 *  Dream On, Rooster, Yellow, Livin' for You and Losing My Religion; Someone Like You, Jar of Hearts and My Immortal
 *  phones). */
export const PHONES = {
  classes: ["still", "slow"] as Cls[],
  share: [0.35, 0.75] as const,
  rock: ["alternative rock", "folk rock", "heavy metal", "thrash metal"],
  lighterRock: 0.4,
};

/** From its bar and beat: how hard the room moves, the share of hands up, whether it claps; reached over
 *  `fade_beats` (`ease` the curve, "in" for a build's climb). */
export interface CrowdCue { bar: number; beat: number; energy: number; hands: number; clap?: 1; phones?: number; fade_beats: number; ease?: "in"; note: string }
/** `lights`: what the phones' share holds up (PHONES), written where any cue has phones. */
export interface CrowdSheet { cues: CrowdCue[]; lights?: "phones" | "lighters" }

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
const r2 = (x: number) => Math.round(x * 100) / 100;

/** Whether a song's tags make a ballad of it a rock ballad (PHONES: lighters). */
export function lightersFor(tags: Readonly<Record<string, number>>): boolean {
  const rock = Math.max(0, ...PHONES.rock.map((g) => tags[g] ?? 0));
  return rock >= PHONES.lighterRock && rock >= (tags.pop ?? 0);
}

/** The crowd's cues for a generated show: one a passage. `opts.tags` the song's tags (lighters for a rock ballad),
 *  `opts.phones` false for none. */
export function crowdOf(passages: readonly Passage[], placements: readonly Placement[], reading: Pick<Reading, "bars">, cls: Cls, trust: number, climax: Passage | null, opts: { tags?: Readonly<Record<string, number>>; phones?: boolean } = {}): CrowdSheet {
  const C = CROWD;
  const bars = new Map(reading.bars.map((b) => [b.i, b]));
  const cues: CrowdCue[] = [];
  // the phones: a ballad's choruses, more on each
  const ballad = opts.phones !== false && PHONES.classes.includes(cls);
  const lights = ballad && lightersFor(opts.tags ?? {}) ? "lighters" : "phones";
  const choruses = passages.filter((p) => p.fn === "chorus");
  const phonesOf = (p: Passage): number => {
    if (!ballad) return 0;
    const i = choruses.indexOf(p), [lo, hi] = PHONES.share;
    const own = i < 0 ? 0 : choruses.length > 1 ? lo + ((hi - lo) * i) / (choruses.length - 1) : hi;
    return p === climax ? Math.max(own, hi) : own;
  };
  passages.forEach((p, i) => {
    const pl = placements[i];
    const pc = (pl?.cls ?? cls) as Cls, fn = p.fn;
    let kit = 0, beats = 0;
    for (let b = p.bar; b < p.bar + p.bars; b++) { const x = bars.get(b); if (x?.kit) kit++; beats += x?.beats ?? 4; }
    const kitShare = kit / Math.max(1, p.bars);
    const top = p === climax;
    const why: string[] = [`${fn} (${pc}, level ${p.level.toFixed(2)})`];
    let energy: number, hands = 0, clap = false, fade = C.fade, ease: "in" | undefined;
    if (fn === "hole" && C.holeClasses.includes(pc)) {
      energy = C.hole; hands = 1; fade = 0;
      why.push("the hole before the drop: still, hands up");
    } else {
      energy = C.base[pc] + C.fn[fn] + C.level * (believed(p.level, trust) - 0.5) + C.ret * Math.min(C.retMax, p.ret) + (top ? C.climax : 0);
      if (p.ret) why.push(`come round ${p.ret}x`);
      if (top) why.push("the climax");
      if (kitShare < C.kitShare && energy > C.kitless) { energy = C.kitless; why.push(`the kit in ${kit} of ${p.bars} bars: a sway`); }
      if (fn === "chorus") hands = C.hands[pc];
      else if (fn === "drop") hands = 1;
      else if (fn === "instrumental" && (pc === "fast" || pc === "frantic")) hands = C.instrumentalHands;
      if (top && hands > 0) hands += C.climaxHands;
      if (fn === "build" && kitShare >= C.kitShare) {
        energy += C.buildRise; fade = beats; ease = "in";
        if (C.clap.includes(pc)) { clap = true; energy = Math.min(energy, C.clapTop); why.push("clapping on the beat"); }
      }
      if (fn === "build" && ease) why.push(`climbing to ${r2(clamp01(energy))} by its end`);
      if (fn === "drop" || pl?.arrives) fade = 0;
    }
    energy = r2(Math.max(0.05, clamp01(energy))); hands = r2(clamp01(hands));
    const phones = r2(phonesOf(p));
    cues.push({ bar: p.bar, beat: 1, energy, hands, ...(clap ? { clap: 1 as const } : {}), ...(phones ? { phones } : {}), fade_beats: fade, ...(ease ? { ease } : {}), note: `${why.join(", ")}: energy ${energy}${hands ? `, hands ${hands}` : ""}${phones ? `, ${lights} ${phones}` : ""}` });
  });
  return { cues, ...(cues.some((c) => c.phones) ? { lights } : {}) };
}
