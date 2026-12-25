// The night drive's game: the traffic's plan (docs/DRIVE-GAME-PLAN.md, section 4). A song, its seed and a level in; a
// list of cars out, each met by the player's car exactly on something heard, and a way through them. It draws
// nothing and knows nothing of the page, so it is tested on its own (game-plan.test.ts). The same song, seed and level
// always give the same traffic: the seed alone decides what is left to chance.
//
// In order:
//   1. the hits (when): the drums; where a bar has fewer than two, whichever other part keeps its beats best;
//   2. the dodges (which hits come at the player): the strongest, those on the beat first, no closer together than the
//      music's heat allows; off the beat only where the bar has next to nothing on it, or the music is at its hottest;
//   3. the roadworks (game-works.ts): an outer lane shut while a note is held; and the way through (where): one lane over at
//      each dodge, right as the tune rises and left as it falls, keeping out of them; on Hard two at a strong hit now and
//      then, the one gap in the road there;
//   4. the cars: one down the lane the way is leaving at each dodge, more lanes shut with it in hot music, and an extra
//      on every other hit there is room for, in a lane the way is not using;
//   5. the check: a solver looks for a way through, and for traps (a place a player can get to that has none left),
//      and takes cars out until every one of them is fair;
//   6. how hard it came out, in stars.
//
// The way a car is thought of here: all the traffic does the same speed, so two in one lane keep their distance for as long
// as they are on the road, and "do they overlap" is a question about two spans on one line (`Lanes`), whatever the
// player's own speed does.
import type { Reading, SectionFn, EnergyClass } from "../../../planner/src/reading/types.ts";
import { hashKey } from "../../../planner/src/library/rng.ts";
import { vAt, stream, upper, type DriveMap, type Route } from "./route.ts";
import type { BandMusic } from "./music.ts";
import {
  HERO_SIZE, KIND_SIZE, LANES, LANE_CHANGE, LANE_REST, START_LANE, gainAt, gainV, onRoad,
  SLIDE, STAR_S, type Fork, type GameCar, type GamePlan, type Gate, type Level, type Move, type Shuts, type Slalom, type Slide, type Weave, type TrafficKind, type Way,
} from "./game-types.ts";
import { openFrom, openTill, outOf, worksOf, type Works } from "./game-works.ts";
import { chosenOf, evenly, runsOf, weavesOf, type Run3, type Weave3 } from "./game-slalom.ts";

/** What the plan reads of a song: song.ts's DriveSong and the band laid out (music.ts's planMusic). */
export interface GameSong { map: DriveMap; reading: Reading; route: Route; seed: number; band: BandMusic }

export interface LevelRules {
  /** the least time between two dodges (s) in the coolest music, and in the hottest; never under what a car takes to go
   *  by, a lane's change and TURN_ROOM, which is what decides in hot music on Hard */
  longest: number; shortest: number;
  /** what the music's heat is multiplied by */
  heat: number;
  /** the heat over which a dodge shuts a second lane, and a third */
  second: number; third: number;
  /** what the traffic leaves a player to spare at either end of a lane change (s): 0 is a road for perfect hands */
  spare: number;
  /** a lane with no car for this long is the next one's (s), so nobody sits in one for long */
  idle: number;
  /** the lanes a build shuts at a dodge by its end, from one at its start */
  climb: number;
  /** the least time between two gaps that are two lanes over (s); 0 for none */
  wide: number;
  /** Expert's own, each the least time between two of them (s) or 0 for none: forks with a dead end, cars that change
   *  lanes ahead, and gaps that open on the beat */
  fork: number; slide: number; gate: number;
  /** the least time from one roadworks' end to the next ones' beginning (s) */
  works: number;
  /** the least time from one slalom's end to the next one's beginning (s), and the least one of its steps may take (s) */
  slalom: number; quick: number;
  /** the least one of a weave's steps may take (s) */
  weave: number;
}
/** The levels, each a notch over what was first played (the owner, 2026-12-23: "we should tune up the difficulty just a
 *  little"). Hard's cars were already as close as a car takes to go by: its notch is the gap two lanes over (`wide`). By
 *  simulated drivers over the library's 70 songs, the share of runs without a crash, before and after: a careful one 99 to
 *  96 % on Normal and 88 to 81 on Hard, a slower one 76 to 70 and 31 to 16. A little less time between dodges goes a long
 *  way: where it falls under two beats, a car every other beat becomes one on every beat (Normal at 1.25 s was no notch
 *  but a level, 47 % for the slower one).
 *  Expert (the owner, the same day: gaps that open on the beat, cars that change lanes, forks with a dead end) has Hard's
 *  cars and spacing: what it asks for is timing and reading, not quicker hands. */
export const LEVEL_RULES: Record<Level, LevelRules> = {
  easy: { longest: 1.8, shortest: 0.58, heat: 1.05, second: 0.52, third: 0.85, spare: 0.06, idle: 8, climb: 2, wide: 0, fork: 0, slide: 0, gate: 0, works: 20, slalom: 25, quick: 0.5, weave: 0.55 },
  normal: { longest: 1.4, shortest: 0.41, heat: 1.2, second: 0.36, third: 0.6, spare: 0.06, idle: 4, climb: 3, wide: 0, fork: 0, slide: 0, gate: 0, works: 14, slalom: 18, quick: 0.4, weave: 0.45 },
  hard: { longest: 0.85, shortest: 0.32, heat: 1.6, second: 0.25, third: 0.45, spare: 0, idle: 4, climb: 3, wide: 4, fork: 0, slide: 0, gate: 0, works: 10, slalom: 13, quick: 0.33, weave: 0.38 },
  expert: { longest: 0.85, shortest: 0.32, heat: 1.6, second: 0.25, third: 0.45, spare: 0, idle: 4, climb: 3, wide: 4, fork: 5, slide: 4.5, gate: 0.65, works: 9, slalom: 11, quick: 0.3, weave: 0.34 },
};

/** How much of the heat each class of song may have. */
const CLASS_HEAT: Record<EnergyClass, number> = { still: 0.5, slow: 0.65, mid: 0.82, fast: 0.95, frantic: 1 };
/** Clear road after the song's first sound (s). */
export const CLEAR_START = 4;
/** Two hits closer than this are one (s): a kick and a crash together are heard as one blow. */
export const SAME_HIT = 0.06;
/** A hit this near a beat is on it (s; route.ts's own for its kicks), and no more than this share of a beat: a grid can
 *  sit a little off its drums the song through (In Da Club's snares land 10 to 80 ms after its beats). */
const ON_BEAT = 0.07, ON_BEAT_SHARE = 0.2;
/** A sound within this many LU of the song's whole loudness is the song playing, and not a tail, a hiss or a pause (the
 *  gate loudness range is measured with: EBU Tech 3342). */
export const PLAYING_LU = 20;
/** The longest the road may be empty while the song plays (s), at the default thickness. */
export const EMPTY_MOST = 8;
/** The heat a build has reached by its end. */
const BUILD_HEAT = 0.92;
/** The least room between two cars in a lane (m), and round an extra: nearer than that a drum roll makes one long vehicle
 *  of them (Sandstorm had 13 in a lane over 109 m). */
export const CAR_GAP = 2.5, EXTRA_GAP = 6;
/** Two dodges are no nearer than the shortest car takes to go by, a lane's change and this (s): the lane left at the one is
 *  the way's again at the next. */
const TURN_ROOM = 0.04;
/** The first change of a double move is done this long before the second (s): two presses as quick as the solver's own. And
 *  how much time there must be from the last dodge, over what a car takes to go by, for there to be one (s). */
const VIA = 0.26, VIA_ROOM = 0.45;
/** With no double for this long (s) a dodge gives way to make the room for one: in a song with a car on every beat there
 *  would hardly be any (Blackstar had five). */
const WIDE_MOST = 12;
/** Expert's gaps that open on the beat: the car that holds one is gone this long before the dodge, at the least and the most
 *  (s). A player has that less a hundredth to three to press in (what the two cars' widths take off either end): on Hard
 *  it is typically 0.39 s. */
export const GATE_LEAST = 0.17, GATE_MOST = 0.25;
/** A car that would be gone sooner speeds up beside the player, to be gone in the middle of that: by no more than this share
 *  of the way they would have come past it in the time (at its quickest it does half as much again: the player still
 *  comes past it, at 0.3 of the speed). */
const RUSH = 0.47;
/** A car that changes lanes begins to this long before the player reaches it, at the least and the most (s): over with a third
 *  of a second to go, and near enough to be seen (in the fastest music 1.3 s is 60 m, and a car there a few pixels). */
export const SLIDE_LEAST = 0.85, SLIDE_MOST = 1.8;
/** A fork's dead end is shut no later than this after the choice (s); the cars that shut it are lit LIT_LEAST or more before
 *  the choice, so both are to be seen when it is made. */
export const FORK_MOST = 1.25;
/** What a player needs to see a car's lights and make something of them (s): a place that leads only to a fork's dead end
 *  may be lost for as long as that has been lit, less this. */
const TO_READ = 0.3;
/** The lane between a fork's two is clear for this long at the least before its end (s): who took the dead end gets out of it by
 *  two quick presses, begun within about 0.12 less. (For a day the car in it pulled ahead and shut it, so that five dead ends
 *  in six had no way out; the owner, 2026-12-23: "every single time you go the wrong path (so you have to double move) the
 *  traffic also does the pull ahead so you crash automatically. that's a little annoying".) */
const FORK_OUT = 0.32;
/** With no fork for this long (s) a dodge gives way to make the room for one (Blackstar, a car on every beat, had none). */
const FORK_LONG = 14;
/** The way may move into a lane this soon after the car that shut it (s before the dodge): Expert's walls. */
const TIGHT = 0.16;
/** The first dodge after a drop's wall is no nearer than this (s): time for the wall to go by, and for the next move. */
const WALL_ROOM = 0.62;
/** The way through may move into its next lane this long before the dodge (s): no other car is in it from here on. */
const WAY_LEAD = 0.32;
/** Round roadworks the road is plain: no gap two lanes over, no fork, no lane changer and no gap that opens on the beat from this
 *  long before them to this long after (s): with one lane gone those had a careful simulated driver crash three times as
 *  often there as elsewhere, where the player is to be drawn to them. The traffic keeps this far off their first board (m), so that no car is seen to run into it. */
const PLAIN_BEFORE = 0.7, PLAIN_AFTER = 0.5, OFF_WORKS = 5;
/** No other dodge from this long before a slalom's first step to this long after its last (s): the road clears, and the three
 *  stand out of it. Of the traffic beside them none comes from ALONE before. */
const RUN_IN = 0.72, RUN_OUT = 0.6, ALONE = 0.3;
/** Weaves are rare: this long from one to the next at the least (s), and no more than so many in a song. No roadworks are this near
 *  before or after one (s: the traffic keeps off their lane for a while), nor a slalom. */
const WEAVE_APART = 40, WEAVES_MOST = 3, WEAVE_WORKS = [6, 2.5] as const, WEAVE_SLALOM = 7;
/** A weave turns back into the lane it has just left only where the step is this much longer than the shortest car takes to go by
 *  there (s): as much as any two dodges have. */
const WEAVE_TURN = LANE_CHANGE + TURN_ROOM;
/** The longest a player may be lost before the crash it leads to (s): what dooms them is lit and close by then. */
export const TRAP_MOST = 1.5;
/** How soon before it arrives a car's lights come on full (s), at the least and the most. */
export const LIT_LEAST = 1.2, LIT_MOST = 3;
/** The dial's default: extras up to here are the plan's own thickness, over it the rest. */
export const THICK_DEFAULT = 0.5;

const lerp = (a: number, b: number, f: number) => a + (b - a) * f;
const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
const quantile = (xs: readonly number[], q: number): number => {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.max(0, Math.round(q * (s.length - 1))))];
};
/** The index of the last value at or under `x` in a sorted list, 0 where there is none. */
const lastAt = (xs: ArrayLike<number>, x: number): number => Math.max(0, upper(xs, x) - 1);

// ---- 0. the song in stretches: its bars, and what sounds outside them

/** A bar, or about two seconds of the song off the grid: before its first bar and after its last (Rush's 2112 sounds for
 *  47 s before its first), and in place of a bar more than LONG_BAR times the song's usual one, where the grid lost the
 *  beat (one of Doomsday's is 25 s long). */
export interface Stretch {
  start: number; end: number;
  /** its beats (none off the grid) */
  beats: readonly number[];
  /** the music's own heat, 0..1, before the level's multiplier and the builds */
  heat: number;
  /** a passage that has a car on every hit, not on its beats alone */
  loud: boolean;
  /** a breakdown: the road mostly clear, its dodges and little else */
  calm: boolean;
  /** it is loud enough to be the song playing */
  plays: boolean;
}

/** The functions whose passages are always loud, and the level from which any bar is. */
const LOUD_FN: readonly SectionFn[] = ["chorus", "drop", "instrumental"];
const LOUD_LEVEL = 0.8;
/** How long a stretch off the grid is, about (s), and how many times the usual bar one is too long to be a bar. */
const OFF_GRID = 2, LONG_BAR = 2;

export function stretchesOf(song: GameSong): Stretch[] {
  const { reading, map } = song, { first, last } = song.route.sound;
  const cls = CLASS_HEAT[reading.energy.class];
  const heatOf = (level: number, density: number) => cls * (0.6 * level + 0.4 * density);
  const L = map.loudness, floor = (L?.integrated_lufs ?? -14) - PLAYING_LU;
  const starts = reading.sections.map((x) => x.start);
  const loudFn = (t: number) => LOUD_FN.includes(reading.sections[lastAt(starts, t)]?.fn), calmFn = (t: number) => reading.sections[lastAt(starts, t)]?.fn === "breakdown";
  const out: Stretch[] = [];
  const bars = reading.bars.filter((b) => b.end > b.start);
  // (off the grid the loudness is read as the bars' own is, between their quietest and loudest, and the notes a second
  // against the busiest bars'; a song with no bars at all, between the floor and a little over its whole loudness)
  const quiet = bars.length ? quantile(bars.map((b) => b.lufs), 0.05) : floor, full = bars.length ? quantile(bars.map((b) => b.lufs), 0.95) : floor + PLAYING_LU + 3;
  const busy = Math.max(1, quantile(bars.map((b) => (b.density * b.beats) / (b.end - b.start)), 0.95));
  const attacks = Float64Array.from(Object.values(map.parts).flatMap((p) => [...(p?.events ?? []), ...(p?.notes ?? [])].map((x) => x[0])).sort((a, b) => a - b));
  const off = (from: number, to: number) => {
    if (to - from < 0.5) return;
    const n = Math.max(1, Math.round((to - from) / OFF_GRID)), len = (to - from) / n;
    for (let k = 0; k < n; k++) {
      const start = from + k * len, end = start + len;
      let sum = 0, count = 0;
      if (L) for (let i = Math.max(0, Math.floor(start / L.hop_s)); i < Math.min(L.momentary_lufs.length, Math.ceil(end / L.hop_s)); i++) { sum += L.momentary_lufs[i] ?? -70; count++; }
      const lufs = count ? sum / count : floor + 10;
      const level = clamp01((lufs - quiet) / Math.max(3, full - quiet));
      const density = clamp01((upper(attacks, end) - upper(attacks, start)) / len / busy);
      out.push({ start, end, beats: [], heat: heatOf(level, density), loud: loudFn(start + 0.05) || level >= LOUD_LEVEL, calm: calmFn(start + 0.05), plays: lufs > floor });
    }
  };
  const usual = quantile(bars.map((b) => b.end - b.start), 0.5);
  let t = first;
  for (const b of bars) {
    if (b.end - b.start > LONG_BAR * usual) continue;
    off(t, Math.min(b.start, last));
    out.push({ start: b.start, end: b.end, beats: map.grid.bars[b.i]?.beats ?? [b.start], heat: heatOf(b.level, b.densityN), loud: loudFn(b.start + 0.05) || b.level >= LOUD_LEVEL, calm: calmFn(b.start + 0.05), plays: b.lufs > floor });
    t = Math.max(t, b.end);
  }
  off(t, last);
  return out;
}

// ---- 1. the hits

/** Something heard that a car may pass on. */
export interface Hit {
  t: number;
  /** how strong: how hard it was played, times its place in the bar */
  w: number;
  /** what is heard */
  src: string;
  /** it falls on the beat (off the grid: it is one of the slower pulse picked out of the notes there) */
  beat: boolean;
  /** the stretch it is in */
  at: number;
}

/** The drums that count, each with its share; in the order a hit of several names them. */
const DRUMS: readonly (readonly [lane: string, share: number])[] = [["kick", 1], ["snare", 1], ["toms", 0.8], ["cymbals", 0.6]];
const SRC_ORDER = ["kick", "snare", "toms", "cymbals", "voice", "lead", "bass", "rest", "beat"];
/** The quickest pulse picked out of the notes where there is no grid (s). */
const OFF_GRID_PULSE = 0.45;

export function hitsOf(song: GameSong, stretches: Stretch[]): Hit[] {
  const { map, reading, band, route: r } = song;
  type Raw = { t: number; w: number; src: string };
  const onBeat = Math.min(ON_BEAT, band.beat * ON_BEAT_SHARE);
  const drums: Raw[] = [];
  for (const [lane, share] of DRUMS) {
    // (as hard as that drum is played in this song, as the city's lights take it: In Da Club's snare is read at a third
    // of its kick's strength, and is the beat all the same)
    const es = map.parts[lane]?.events ?? [], loud = Math.max(0.05, quantile(es.map((e) => e[1] ?? 1), 0.8));
    for (const e of es) drums.push({ t: e[0], w: share * (0.4 + 0.6 * clamp01((e[1] ?? 1) / loud)), src: lane });
  }
  drums.sort((a, b) => a.t - b.t);
  // the parts a bar without drums borrows from, in the order they are asked
  const notes = (lane: string, base: number, src: string): Raw[] => {
    const ns = map.parts[lane]?.notes ?? [], loud = Math.max(0.05, quantile(ns.map((n) => n[3] ?? 1), 0.9));
    return ns.map((n) => ({ t: n[0], w: base * (0.75 + 0.25 * clamp01((n[3] ?? 1) / loud)), src })).sort((a, b) => a.t - b.t);
  };
  const lines: Raw[][] = [];
  if (reading.voice.lane) lines.push(notes(reading.voice.lane, 0.75, "voice"));
  lines.push(band.lead.filter((n) => n.gain > 0.5).map((n) => ({ t: n.t0, w: 0.5 + 0.4 * n.gain, src: "lead" })));
  lines.push(notes("bass", 0.65, "bass"));
  for (const lane of ["other", "piano", "guitar"]) if (lane !== reading.lead.lane) lines.push(notes(lane, 0.55, "rest"));
  const lists = [drums, ...lines], times = lists.map((l) => Float64Array.from(l, (h) => h.t));
  // (a hit a hair before the bar is the bar's first beat, played early)
  const within = (k: number, s: Stretch): Raw[] => lists[k].slice(upper(times[k], s.start - onBeat), upper(times[k], s.end - onBeat));

  const raw: Raw[] = [...drums];
  for (const s of stretches) {
    // (a kick and a crash together are one hit: counted as two, such a bar had one car and nothing borrowed)
    const own = within(0, s);
    let struck = 0, last = -9;
    for (const h of own) if (h.t - last >= SAME_HIT) { struck++; last = h.t; }
    if (struck >= 2) continue;
    // the part with the most of this bar's beats in it, and of equals the one asked first. (The voice alone asked first
    // gave My Immortal cars a third of a beat off, the piano playing on every beat under it: singers sing round the beat.)
    let borrowed: Raw[] = [], most = 0;
    for (let k = 1; k < lists.length && s.beats.length; k++) {
      const here = within(k, s);
      if (here.length < 2) continue;
      const on = s.beats.filter((b) => here.some((h) => Math.abs(h.t - b) < onBeat)).length;
      if (on > most) { most = on; borrowed = here; }
    }
    for (let k = 1; k < lists.length && borrowed.length < 2; k++) borrowed = within(k, s);
    // (beside the bar's one drum the drum has the car, at its own time)
    if (borrowed.length >= 2) { raw.push(...borrowed.filter((h) => !own.some((d) => Math.abs(d.t - h.t) < SAME_HIT))); continue; }
    // (nobody has two: off the grid whatever single notes there are; else, where the song plays on, its first beat and
    // its middle, or what beats the grid has there)
    const single = s.beats.length ? [] : lists.slice(1).flatMap((_, k) => within(k + 1, s));
    if (single.length) raw.push(...single);
    else if (!struck && s.plays) {
      const beats = s.beats.length ? s.beats : Array.from(band.beats.slice(upper(band.beats, s.start), upper(band.beats, s.end)));
      if (beats.length) raw.push({ t: beats[0], w: 0.5, src: "beat" });
      if (beats.length > 1 && s.end - s.start > 1.6) raw.push({ t: beats[beats.length >> 1], w: 0.35, src: "beat" });
    }
  }
  raw.sort((a, b) => a.t - b.t);

  // those struck together as one, stronger; each times its place in the bar
  const starts = Float64Array.from(stretches, (s) => s.start), barStarts = Float64Array.from(stretches.filter((s) => s.beats.length), (s) => s.start);
  const nearest = (xs: ArrayLike<number>, t: number): number => { const k = upper(xs, t); return Math.min(k > 0 ? t - xs[k - 1] : Infinity, k < xs.length ? xs[k] - t : Infinity); };
  const out: Hit[] = [];
  let pulse = -9;
  for (let i = 0; i < raw.length;) {
    let j = i, best = 0, sum = 0;
    const srcs = new Set<string>();
    for (; j < raw.length && raw[j].t - raw[i].t < SAME_HIT; j++) { best = Math.max(best, raw[j].w); sum += raw[j].w; srcs.add(raw[j].src); }
    // (a bare beat gives way to anything really heard there)
    if (srcs.size > 1) srcs.delete("beat");
    const t = raw.slice(i, j).find((h) => srcs.has(h.src))!.t;
    i = j;
    if (t < r.sound.first || t > r.sound.last) continue;
    const at = lastAt(starts, t + onBeat), grid = stretches[at].beats.length > 0;
    let place: number, beat: boolean;
    if (grid) {
      const k = upper(band.beats, t + onBeat) - 1, on = nearest(band.beats, t) < onBeat;
      const half = k >= 0 ? (band.beats[k] + (band.beats[k + 1] ?? band.beats[k] + band.beat)) / 2 : -9;
      place = on ? (nearest(barStarts, t) < onBeat ? 1 : 0.85) : Math.abs(half - t) < onBeat ? 0.6 : 0.4;
      beat = on;
    } else { place = 0.7; beat = t - pulse >= OFF_GRID_PULSE; if (beat) pulse = t; }
    out.push({ t, w: Math.min(2, best + 0.5 * (sum - best)) * place, src: SRC_ORDER.filter((x) => srcs.has(x)).join("+"), beat, at });
  }
  return out;
}

// ---- the big moments: the breath before a drop, and the wall on its first hit

interface Drop {
  t: number;
  /** the clear road before it begins here */
  from: number;
  /** its first hit (an index), -1 for none */
  hit: number;
}

function dropsOf(song: GameSong, hits: Hit[], start: number): Drop[] {
  const times = Float64Array.from(hits, (h) => h.t);
  return song.band.drops.filter((d) => d.t > start).map((d) => {
    const k = upper(times, d.t - SAME_HIT);
    return { t: d.t, from: d.t - song.band.beat, hit: k < hits.length && hits[k].t < d.t + 2 ? k : -1 };
  });
}

// ---- 2. the dodges

/** The music's heat at a moment for a level, 0..1: the bar's, times the level's; through a build it climbs to BUILD_HEAT. */
export function heatOf(song: GameSong, stretches: Stretch[], rules: LevelRules): (t: number, at: number) => number {
  return (t, at) => {
    let h = clamp01(stretches[at].heat * rules.heat);
    for (const b of song.reading.builds) if (t >= b.start && t < b.end + 0.1) h = Math.max(h, lerp(Math.min(h, BUILD_HEAT), BUILD_HEAT, clamp01((t - b.start) / Math.max(1, b.end - b.start))));
    return h;
  };
}

/** Which hits come at the player: a slalom's and a weave's own (`runs`), with none near them; each drop's first, then those on the beat, the strongest first, none nearer another than
 *  the heat there allows, nor than a car takes to go by (`by`, s). Their indices, in time order. */
function dodgesOf(hits: Hit[], heat: Float64Array, usable: Uint8Array, drops: Drop[], rules: LevelRules, by: (t: number) => number, runs: readonly (readonly number[])[]): number[] {
  const picked: number[] = runs.flat(), times: number[] = picked.map((i) => hits[i].t);
  const alone = (t: number) => runs.some((x) => t > hits[x[0]].t - RUN_IN && t < hits[x[x.length - 1]].t + RUN_OUT);
  const put = (i: number, gap: number) => {
    const t = hits[i].t, k = upper(times, t);
    if ((k > 0 && t - times[k - 1] < gap) || (k < times.length && times[k] - t < gap)) return;
    times.splice(k, 0, t); picked.splice(k, 0, i);
  };
  const walls = drops.filter((d) => d.hit >= 0 && usable[d.hit]).map((d) => d.hit);
  const room = (i: number, gap: number) => Math.max(gap, by(hits[i].t) + LANE_CHANGE + TURN_ROOM);
  for (const i of walls) put(i, room(i, rules.shortest));
  // (a dodge off the beat puts the next ones a beat and a half apart, and the pulse is gone: so only where its bar has
  // fewer than two hits on the beat, or in the hottest music, which keeps its syncopation)
  const onBeats = new Map<number, number>();
  for (const h of hits) if (h.beat) onBeats.set(h.at, (onBeats.get(h.at) ?? 0) + 1);
  const may = (i: number) => hits[i].beat || (onBeats.get(hits[i].at) ?? 0) < 2 || heat[i] > rules.third;
  // (of equals the earlier, so the order never hangs on the sort)
  const order = hits.map((_, i) => i).filter((i) => usable[i] && may(i) && !alone(hits[i].t) && !walls.some((w) => i > w && hits[i].t < hits[w].t + WALL_ROOM))
    .sort((a, b) => Number(hits[b].beat) - Number(hits[a].beat) || hits[b].w - hits[a].w || a - b);
  for (const i of order) put(i, room(i, lerp(rules.longest, rules.shortest, heat[i])));
  return picked;
}

// ---- 3. the way through

/** The tune at a moment: whose it is, its height (semitones for the voice; the lead's own share of its range, 0..1), and
 *  how high that is in the passage (0..1). */
export interface Tune { of: "voice" | "lead"; pitch: number; high: number }
/** How far the tune must move to have moved: a semitone of the voice's, about as much of the lead's. */
const TUNE_MOVED = { voice: 1, lead: 0.03 };

/** The tune through a song: the voice while it sings or has just stopped, else the lead; null where neither sounds. */
export function tuneOf(song: GameSong): (t: number) => Tune | null {
  const { reading, band, map } = song;
  const vl = reading.voice.lane;
  const voice = (vl ? map.parts[vl]?.notes ?? [] : []).filter((n) => n[1] > n[0]).sort((a, b) => a[0] - b[0]);
  const starts = reading.sections.map((x) => x.start);
  // (the voice's range in each section)
  const bySection = reading.sections.map(() => [] as number[]);
  for (const n of voice) bySection[lastAt(starts, n[0] + 0.05)]?.push(n[2]);
  const range = bySection.map((ps) => { let lo = quantile(ps, 0.05), hi = quantile(ps, 0.95); if (hi - lo < 5) { const m = (lo + hi) / 2; lo = m - 2.5; hi = m + 2.5; } return [lo, hi]; });
  const vt = Float64Array.from(voice, (n) => n[0]), lt = Float64Array.from(band.lead, (n) => n.t0);
  return (t) => {
    const k = upper(vt, t + 0.05) - 1;
    if (k >= 0 && voice[k][1] > t - 1) {
      const [lo, hi] = range[lastAt(starts, voice[k][0] + 0.05)] ?? [0, 1];
      return { of: "voice", pitch: voice[k][2], high: clamp01((voice[k][2] - lo) / (hi - lo)) };
    }
    let j = upper(lt, t + 0.05) - 1;
    if (j < 0 || band.lead[j].t1 <= t - 1) return null;
    // (of notes struck together the top one)
    let top = band.lead[j].pitch;
    for (const t0 = lt[j]; j >= 0 && t0 - lt[j] < 0.03; j--) top = Math.max(top, band.lead[j].pitch);
    return { of: "lead", pitch: top, high: top };
  };
}
/** Which way the tune went between two moments: 1 up, -1 down, 0 no way that can be told. */
export function tuneStep(a: Tune | null, b: Tune | null): -1 | 0 | 1 {
  if (!a || !b || a.of !== b.of || Math.abs(b.pitch - a.pitch) < TUNE_MOVED[b.of] - 1e-9) return 0;
  return b.pitch > a.pitch ? 1 : -1;
}

/** What the way pays for: going against the tune; staying between the same two lanes past BOUNCE_FREE moves, more each
 *  time (a move SLOW_MOVE seconds or more after the last counts for two: in slow music three moves are ten seconds);
 *  being far from the side the tune's height points to; turning back where the tune says nothing; and a little by
 *  chance, so two like passages are not driven alike. */
const AGAINST = 1, BOUNCE_FREE = 3, BOUNCE = 0.3, BOUNCE_CAP = 9, SLOW_MOVE = 2, SIDE = 0.09, TURN = 0.12, CHANCE = 0.12;

/** What a fork costs whose first dodge leaves an edge lane: there is one side to go to there, and no fork. */
const NO_FORK = 1.2;

/** The lane at each dodge: from START_LANE, one over each time, two at a `wide` one, the same at a `stay`. Of all the ways there are, the cheapest by the prices
 *  above over the whole song, so a run out of a rut starts where it goes least against the tune. (Taken move by move,
 *  a tune that keeps going up and down held the way between the same two lanes for up to 24 moves, and 42 s: this has 6
 *  at the most, over the library's 70 songs.) `barred`: the lanes it cannot be in from each dodge to the next, a bit a lane.
 *  `forced`: the way it goes at each dodge of a slalom or a weave (0: as it likes): a slalom's three the same way one after another,
 *  so that it can only come to the first by the road's edge. Where there is no such way, the dodge it could not get past. */
function wayOf(times: number[], tunes: (Tune | null)[], wide: Uint8Array, stay: Uint8Array, barred: Uint8Array, forced: Int8Array, rnd: () => number): number[] | number {
  // a state: the lane, the way it came (0 left, 1 right), and how many moves it has been between the same two lanes
  const S = LANES * 2 * (BOUNCE_CAP + 1), id = (lane: number, d: number, b: number) => (lane * 2 + d) * (BOUNCE_CAP + 1) + b;
  const n = tunes.length;
  let cost = new Float64Array(S).fill(Infinity);
  cost[id(START_LANE, 1, 0)] = 0;
  const from: Int16Array[] = [];
  for (let k = 0, p = -1; k < n; k++) {
    const next = new Float64Array(S).fill(Infinity), back = new Int16Array(S).fill(-1);
    if (stay[k]) {
      // (it stays where it is; the lane it came from is one with a lane on either side, or the fork before it is none)
      for (let lane = 0; lane < LANES; lane++) for (let d = 0; d < 2; d++) for (let b = 0; b <= BOUNCE_CAP; b++) {
        if (barred[k] & (1 << lane)) continue;
        const q = id(lane, d, b), was = d ? lane - 1 : lane + 1;
        next[q] = cost[q] + (was <= 0 || was >= LANES - 1 ? NO_FORK : 0); back[q] = q;
      }
      cost = next;
      from.push(back);
      continue;
    }
    // (`p`: the last dodge it moved at)
    const step = tuneStep(p >= 0 ? tunes[p] : null, tunes[k]), high = tunes[k]?.high;
    const luck = [rnd() * CHANCE, rnd() * CHANCE], long = p >= 0 && times[k] - times[p] >= SLOW_MOVE ? 2 : 1;
    p = k;
    for (let lane = 0; lane < LANES; lane++) for (let d = 0; d < 2; d++) for (let b = 0; b <= BOUNCE_CAP; b++) {
      const c = cost[id(lane, d, b)];
      if (c === Infinity) continue;
      const room = step !== 0 && lane + step >= 0 && lane + step < LANES;
      for (let e = 0; e < 2; e++) {
        const go = e ? 1 : -1, to = lane + (wide[k] ? 2 * go : go);
        if (to < 0 || to >= LANES || barred[k] & (1 << to) || go === -forced[k]) continue;
        const same = e === d || wide[k] ? long : Math.min(BOUNCE_CAP, b + long);
        let x = c + luck[e];
        if (room && go !== step) x += AGAINST;
        if (same > BOUNCE_FREE) x += BOUNCE * (same - BOUNCE_FREE);
        if (high !== undefined) x += SIDE * Math.abs(to - high * (LANES - 1));
        if (step === 0 && e !== d) x += TURN;
        const q = id(to, e, same);
        if (x < next[q]) { next[q] = x; back[q] = id(lane, d, b); }
      }
    }
    if (forced.some((f) => f) && next.every((c) => c === Infinity)) return k;
    cost = next;
    from.push(back);
  }
  let s = 0;
  for (let i = 1; i < S; i++) if (cost[i] < cost[s]) s = i;
  const out = new Array<number>(n);
  for (let k = n - 1; k >= 0; k--) { out[k] = Math.floor(s / (2 * (BOUNCE_CAP + 1))); s = from[k][s]; }
  return out;
}

// ---- 4. the cars

/** How often each kind comes: on a kick (a truck one time in three, the big ones more), on the other drums, and on a
 *  note (the small quick ones). */
const KINDS: Record<"kick" | "drum" | "note", readonly (readonly [TrafficKind, number])[]> = {
  kick: [["truck", 34], ["van", 13], ["pickup", 13], ["suv", 14], ["sedan", 12], ["hatch", 7], ["coupe", 7]],
  drum: [["hatch", 25], ["coupe", 23], ["sedan", 22], ["suv", 12], ["pickup", 9], ["van", 9]],
  note: [["coupe", 27], ["hatch", 27], ["sedan", 23], ["suv", 9], ["pickup", 7], ["van", 7]],
};
const HOLDERS: readonly TrafficKind[] = ["sedan", "suv", "van", "coupe", "pickup", "hatch", "truck"];
/** What comes in a kind's place where it does not fit: something shorter, down to a hatchback. */
const SHORTER: Partial<Record<TrafficKind, TrafficKind>> = { truck: "van", van: "hatch", pickup: "hatch", suv: "hatch", sedan: "hatch", coupe: "hatch" };

function kindFor(src: string, rnd: () => number, last: TrafficKind | null): TrafficKind {
  const list = src.includes("kick") ? KINDS.kick : /snare|toms|cymbals/.test(src) ? KINDS.drum : KINDS.note;
  const total = list.reduce((a, x) => a + x[1], 0);
  let kind: TrafficKind = list[0][0];
  // (the same again is drawn once more: two alike in a row are rare, but not ruled out)
  for (let go = 0; go < 2; go++) {
    let u = rnd() * total;
    for (const [k, w] of list) { kind = k; if ((u -= w) < 0) break; }
    if (kind !== last || kind === "truck") break;
  }
  return kind;
}

/** When a car of this length, met by the player's nose at `t`, has gone by (s): its nose past the player's tail. */
function goneAt(r: Route, t: number, length: number): number {
  const both = HERO_SIZE[1] + length, s0 = gainAt(r, t);
  let d = both / gainV(vAt(r, t));
  for (let i = 0; i < 4; i++) d = both / ((gainAt(r, t + d) - s0) / d);
  return t + d;
}

/** The cars laid lane by lane, each a span of road in the traffic's own measure: its near end at `a`, its far one at `b` (m).
 *  All the traffic does one speed, so the spans never move against each other. */
class Lanes {
  private readonly a: number[][] = Array.from({ length: LANES }, () => []);
  private readonly b: number[][] = Array.from({ length: LANES }, () => []);
  private readonly t: number[][] = Array.from({ length: LANES }, () => []);
  private readonly r: Route;
  constructor(r: Route) { this.r = r; }
  /** How long before `t` the lane's last car came (s): Infinity for none. */
  since(t: number, lane: number): number { const T = this.t[lane], k = upper(T, t); return k ? t - T[k - 1] : Infinity; }
  /** Whether a car there would have `room` before and behind it (m), and `rush` more to speed up in. */
  free(t: number, lane: number, kind: TrafficKind, room = CAR_GAP, rush = 0): boolean {
    const a = gainAt(this.r, t), b = a + KIND_SIZE[kind][1] + rush, A = this.a[lane], B = this.b[lane];
    const k = upper(A, a);
    return !((k > 0 && a - B[k - 1] < room) || (k < A.length && A[k] - b < room));
  }
  /** Shuts it for the cars met from `t` to `till` (s), `before` metres before the first included. */
  shut(t: number, till: number, lane: number, before: number): void {
    const a = gainAt(this.r, t) - before, k = upper(this.a[lane], a);
    this.a[lane].splice(k, 0, a); this.b[lane].splice(k, 0, gainAt(this.r, till)); this.t[lane].splice(k, 0, t);
  }
  /** Puts a car there if it has the room. */
  put(t: number, lane: number, kind: TrafficKind, room = CAR_GAP, rush = 0): boolean {
    if (!this.free(t, lane, kind, room, rush)) return false;
    const a = gainAt(this.r, t), k = upper(this.a[lane], a);
    this.a[lane].splice(k, 0, a); this.b[lane].splice(k, 0, a + KIND_SIZE[kind][1] + rush); this.t[lane].splice(k, 0, t);
    return true;
  }
}

/** When a car's lights come on full: one bar before it arrives, on the nearest beat the grid has between LIT_MOST and
 *  LIT_LEAST before it (off the grid, just then). */
function litAt(t: number, bar: number, beats: Float64Array): number {
  const from = t - LIT_MOST, to = t - LIT_LEAST, want = Math.max(from, Math.min(to, t - bar));
  let best = want, d = Infinity;
  for (let k = Math.max(0, upper(beats, from) - 1); k < beats.length && beats[k] <= to + 1e-9; k++) {
    const e = Math.abs(beats[k] - want);
    if (beats[k] >= from && e < d) { d = e; best = beats[k]; }
  }
  return best;
}

/** How many bars an even thinning is even over. */
const THIN_BARS = 4;

/** The traffic of a song on a level. (`works: false`, `slalom: false`: without its roadworks, its slaloms; without both, the cars
 *  as they were before there were any. `clear`: stretches of the song (s) no slalom may be in.) */
export function planGame(song: GameSong, level: Level, o: { works?: boolean; slalom?: boolean; clear?: readonly (readonly [from: number, till: number])[] } = {}): GamePlan {
  const { route: r, seed, band } = song, rules = LEVEL_RULES[level];
  const gone = (t: number, kind: TrafficKind): number => goneAt(r, t, KIND_SIZE[kind][1]);
  const start = r.sound.first + CLEAR_START, end = r.sound.last;
  const stretches = stretchesOf(song);
  let hits = stretches.length ? hitsOf(song, stretches) : [];
  // (a kind for every hit, whatever becomes of it, so the same hit brings the same car on every level)
  const kindRnd = stream(hashKey(seed, "drive:game:kinds"));
  let kinds: TrafficKind[] = [];
  hits.forEach((h, i) => kinds.push(kindFor(h.src, kindRnd, i ? kinds[i - 1] : null)));

  const buildAt = (t: number) => song.reading.builds.find((b) => t >= b.start - 1e-6 && t < b.end);
  // (the breath before a drop and its wall, and the builds, which shut lanes of their own)
  const big = [...band.drops.filter((d) => d.t > start).map((d) => [d.t - band.beat - 1.5, d.t + 1.5] as const), ...song.reading.builds.map((b) => [b.start, b.end + 0.1] as const)];
  /** A note's row is at a hit that is struck with it, where there is one. */
  const times0 = Float64Array.from(hits, (h) => h.t), near = (t: number) => { const k = upper(times0, t); return [k - 1, k].filter((j) => j >= 0 && j < hits.length && Math.abs(times0[j] - t) < SAME_HIT).sort((a, b) => Math.abs(times0[a] - t) - Math.abs(times0[b] - t))[0]; };
  const laid = (t: number): number => times0[near(t)] ?? t, clear = o.clear ?? [], none = o.slalom === false || !hits.length;
  // (the weaves first: there are few of them, and what else there is keeps off them)
  // (one near the song's end is worth less: its star power would have nothing to shine on)
  const worth = (x: Weave3): number => x.w * (0.5 + 0.5 * clamp01((end - x.ts[x.ts.length - 1]) / STAR_S));
  const weaves: Weave3[] = none ? [] : chosenOf(weavesOf(song, rules.weave, laid, (t) => gone(t, "hatch") - t + WEAVE_TURN).sort((a, b) => worth(b) - worth(a) || a.ts[0] - b.ts[0]), { start: start + 4, end: end - 0.5, apart: WEAVE_APART, most: WEAVES_MOST, keep: [...big, ...clear] });
  const wove = (before: number, after: number) => weaves.map((x) => [x.ts[0] - before, x.ts[x.ts.length - 1] + after] as const);
  // (the roadworks: none over those)
  const works = o.works === false ? [] : worksOf(song, { start: start + 2, end, apart: rules.works, keep: [...big, ...wove(...WEAVE_WORKS)] });
  // (from when to when no car can be met in their lane: a little before them, and till one met there would have been out of them
  // for long enough)
  const closed = works.map((w) => ({ from: openTill(r, w, KIND_SIZE.hatch[1], OFF_WORKS + CAR_GAP), till: openFrom(r, w, LIT_MOST + 0.1) }));
  const byWorks = (from: number, till = from) => works.some((w, i) => from < Math.max(w.gone + PLAIN_AFTER, closed[i].till + 0.1) && till > Math.min(w.t - PLAIN_BEFORE, closed[i].from));
  // (the slaloms: none over those either, nor near the roadworks, whose lane may be one of theirs; their notes are hits like any,
  // those that are none yet put in among them)
  // (the three as even where they are laid as in the tune)
  const slaloms3: Run3[] = none || !rules.slalom ? [] : chosenOf(runsOf(song, rules.quick).map((x) => ({ ...x, ts: x.ts.map(laid) })).filter((x) => evenly(x.ts, rules.quick - 0.01)), {
    start: start + 1.5, end: end - 0.3, apart: rules.slalom,
    keep: [...big, ...clear, ...wove(WEAVE_SLALOM, WEAVE_SLALOM), ...works.map((w, i) => [Math.min(w.t - PLAIN_BEFORE, closed[i].from) - RUN_OUT, Math.max(w.gone + PLAIN_AFTER, closed[i].till) + RUN_IN] as const)],
  });
  /** All of them, slaloms and weaves: their rows, whose notes they are on, and the ways they go from a lane of this parity (null: none). */
  const runs = [...slaloms3.map((x) => ({ ...x, long: false, from: (odd: number): number[] | null => x.ts.map(() => x.way || (odd ? -1 : 1)) })), ...weaves.map((x) => ({ ...x, long: true, from: (odd: number): number[] | null => x.goes[odd as 0 | 1] }))].sort((a, b) => a.ts[0] - b.ts[0]);
  const own = runs.map((x) => x.ts);
  const runKind = stream(hashKey(seed, "drive:game:slaloms")), starts = stretches.map((s) => s.start);
  const more = own.flatMap((ts, k) => ts.filter((t) => near(t) === undefined).map((t) => {
    const src = runs[k].src === "fill" ? "toms" : runs[k].src === "voice" ? "voice" : runs[k].src === "rest" ? "rest" : "lead";
    return { hit: { t, w: 0.7, src, beat: false, at: lastAt(starts, t + 0.02) } as Hit, kind: kindFor(src, runKind, null) };
  }));
  if (more.length) {
    const all = [...hits.map((hit, i) => ({ hit, kind: kinds[i] })), ...more].sort((a, b) => a.hit.t - b.hit.t);
    hits = all.map((x) => x.hit); kinds = all.map((x) => x.kind);
  }
  const drops = dropsOf(song, hits, start);
  /** Each hit that is one's: which one, and which of its steps; and the way each of its steps goes, once that is known. */
  const steps = new Map<number, { run: number; j: number }>(), goes: number[][] = runs.map(() => []);
  const threes = own.map((ts) => ts.map((t) => hits.findIndex((h) => h.t === t))), begins = threes.map((x) => x[0]);
  threes.forEach((x, run) => x.forEach((i, j) => steps.set(i, { run, j })));
  const spans = own.map((ts) => [ts[0], ts[ts.length - 1]] as const);
  /** The hits right before and among one's rows: no other car comes on them, whatever it is for. */
  const bare = Uint8Array.from(hits, (h) => (spans.some(([a, b]) => h.t > a - ALONE && h.t < b + 0.05) ? 1 : 0));
  const byRun = (from: number, till = from) => spans.some(([a, b]) => from < b + RUN_OUT && till > a - RUN_IN);

  const heatFn = heatOf(song, stretches, rules);
  const heat = Float64Array.from(hits, (h) => heatFn(h.t, h.at));
  // (no car before `start`, nor one still going by in the beat before a drop)
  const usable = Uint8Array.from(hits, (h, i) => (h.t >= start && !drops.some((d) => h.t < d.t && i !== d.hit && h.t > d.from - 1 && gone(h.t, "truck") > d.from) ? 1 : 0));

  const picked = dodgesOf(hits, heat, usable, drops, rules, (t) => gone(t, "hatch") - t, threes);
  const tune = tuneOf(song);
  const times = picked.map((i) => hits[i].t);
  const walls = new Set(drops.map((d) => d.hit));
  // (the gap two lanes over: at the stronger half of the dodges, where there is time to cross two lanes; none in a build,
  // which shuts its lanes one by one. First the room is made where there has been none for long, by the dodge before; then,
  // the stronger half of those left known, the gaps are chosen)
  let wide = new Uint8Array(picked.length);
  if (rules.wide) for (const making of [true, false]) {
    const strong = quantile(picked.filter((i) => !steps.has(i)).map((i) => hits[i].w), 0.5);
    wide = new Uint8Array(picked.length);
    for (let k = 1, last = start; k < picked.length; k++) {
      const h = hits[picked[k]], room = (j: number) => j >= 0 && h.t >= gone(times[j], "sedan") + VIA_ROOM;
      // (the lane it goes to is the way's till the next dodge, and must not be shut on the way there)
      if (h.w < strong || !h.beat || buildAt(h.t) || byWorks(h.t, times[k + 1] ?? Infinity) || byRun(h.t) || (last > start && h.t - last < rules.wide)) continue;
      if (!room(k - 1)) {
        if (!making || h.t - last < WIDE_MOST || !room(k - 2) || walls.has(picked[k - 1]) || buildAt(times[k - 1]) || byRun(times[k - 1])) continue;
        picked.splice(k - 1, 1); times.splice(k - 1, 1);
        k--;
      }
      wide[k] = 1; last = h.t;
    }
  }
  // (Expert's forks: two lanes open at a dodge, and the next one a wall whose one gap is ahead of the one of them. The way
  // stays where it is at that wall, `stay`)
  const plain = (k: number) => !wide[k] && !walls.has(picked[k]) && !buildAt(times[k]) && !byWorks(times[k]) && !byRun(times[k]);
  const ends = new Set<number>();
  if (rules.fork) {
    const strong = quantile(picked.filter((i) => !steps.has(i)).map((i) => hits[i].w), 0.5);
    for (let k = 1, last = start; k + 1 < picked.length; k++) {
      if (times[k] - last < rules.fork || !plain(k)) continue;
      const end = (j: number) => j < picked.length && plain(j) && !byWorks(times[k], times[j]) && !byRun(times[k], times[j]) && times[j] - times[k] <= FORK_MOST && times[j] - gone(times[k], "hatch") >= FORK_OUT && hits[picked[j]].beat && hits[picked[j]].w >= strong;
      if (!end(k + 1)) {
        // (a car every beat leaves no time for the way out: with no fork for long the dodge between gives way to one)
        if (times[k] - last < FORK_LONG || !plain(k + 1) || !end(k + 2)) continue;
        picked.splice(k + 1, 1); times.splice(k + 1, 1); wide = wide.filter((_, i) => i !== k + 1);
      }
      ends.add(picked[k + 1]); last = times[k]; k++;
    }
  }
  let stay = Uint8Array.from(picked, (i) => (ends.has(i) ? 1 : 0));
  // (the lanes the way cannot be in from one dodge to the next: it comes into one a little before the dodge, and leaves it at the
  // next one, whose car comes down it and must have the room)
  const barredOf = () => Uint8Array.from(times, (t, k) => works.reduce((a, w, i) => {
    const next = times[k + 1] ?? Infinity;
    return next > closed[i].from && (t - WAY_LEAD < w.gone || next < closed[i].till) ? a | (1 << w.lane) : a;
  }, 0));
  // (a slalom begins at the road's edge, and every dodge but a gap two lanes over, or a fork's end, is one lane: which edge the way can
  // be at is a matter of how many came before. A fill goes the way that suits, and a weave as well as it can from there; for a tune that
  // climbs or falls one dodge is let go, the weakest of the last few before it. Where there is no way to it all the same, the song is laid
  // out again with none there)
  const eased = new Set<number>();
  let lanes: number[] = [];
  for (;;) {
    let odd = START_LANE & 1;
    picked.forEach((i, k) => {
      const s = steps.get(i);
      if (s && s.j === 0) goes[s.run] = runs[s.run].from(odd) ?? runs[s.run].from(1 - odd)!;
      if (!stay[k] && !wide[k]) odd ^= 1;
    });
    const forced = Int8Array.from(picked, (i) => { const s = steps.get(i); return s ? goes[s.run][s.j] : 0; });
    const found = wayOf(times, times.map(tune), wide, stay, barredOf(), forced, stream(hashKey(seed, "drive:game:way")));
    if (typeof found !== "number") { lanes = found; break; }
    let k = found;
    while (k > 0 && !forced[k]) k--;
    const s = steps.get(picked[k])!, first = k - s.j;
    let drop = -1;
    if (!eased.has(s.run)) {
      eased.add(s.run);
      for (let j = first - 1; j > 0 && j >= first - 6 && !steps.has(picked[j]); j--) if (!wide[j] && !stay[j] && !stay[j + 1] && !walls.has(picked[j]) && !buildAt(times[j]) && (drop < 0 || hits[picked[j]].w < hits[picked[drop]].w)) drop = j;
    }
    if (drop < 0) return planGame(song, level, { ...o, clear: [...clear, spans[s.run]] });
    picked.splice(drop, 1); times.splice(drop, 1);
    wide = wide.filter((_, i) => i !== drop); stay = stay.filter((_, i) => i !== drop);
  }
  /** Which step of a slalom or a weave a dodge is, -1 for none. */
  const runAt = (n: number): number => (n >= 0 && n < picked.length ? steps.get(picked[n])?.j ?? -1 : -1);
  // the way: the lane it is in from way[k].t to way[k + 1].t, by when it has left; `step` each dodge's place in it (at a
  // `stay` the place it is in already)
  const way: Way[] = [{ t: -1, lane: START_LANE }], step: number[] = [];
  times.forEach((t, k) => {
    if (stay[k]) { step.push(way.length - 1); return; }
    const from = way[way.length - 1].lane;
    if (wide[k]) way.push({ t: t - VIA, lane: (from + lanes[k]) / 2, via: true });
    step.push(way.push({ t, lane: lanes[k] }) - 1);
  });
  const wayT = Float64Array.from(way, (w) => w.t);
  /** Whether a car in this lane from `t` to `till` would be in the way through (which may come `lead` early). */
  const inWay = (lane: number, t: number, till: number, lead = WAY_LEAD): boolean => {
    for (let k = lastAt(wayT, t); k < way.length && way[k].t - lead < till; k++) if (way[k].lane === lane && (k + 1 >= way.length || way[k + 1].t > t + 1e-6)) return true;
    return false;
  };

  const road = new Lanes(r);
  works.forEach((w, i) => { road.shut(w.t, closed[i].till, w.lane, OFF_WORKS); });
  const cars: GameCar[] = [];
  const barAt = (i: number): number => { const s = stretches[hits[i].at]; return s.beats.length ? s.end - s.start : 4 * band.beat; };
  const add = (i: number, lane: number, kind: TrafficKind, role: GameCar["role"], thin: number): GameCar => {
    const h = hits[i];
    const car: GameCar = { id: 0, t: h.t, gone: gone(h.t, kind), lane, kind, role, thin, lit: litAt(h.t, barAt(i), band.beats), src: h.src };
    // (a slalom's three rows light one after another as they will be met: the run's own rhythm, about a bar ahead)
    const s = steps.get(i);
    if (s) { const t0 = own[s.run][0], bar = barAt(begins[s.run]); car.lit = litAt(t0, bar, band.beats) + h.t - t0; }
    cars.push(car);
    return car;
  };
  /** The lanes a fork seems to leave open, each from a little before its choice to its end, and the way out of the one that is
   *  none: no other car comes there. */
  const open: { lane: number; from: number; till: number }[] = [];
  /** The first of the kind and the shorter ones that has room there and keeps off the way. */
  const fit = (i: number, lane: number, kind: TrafficKind | undefined, off: boolean, room = CAR_GAP, lead = WAY_LEAD): TrafficKind | null => {
    for (let k = kind; k; k = SHORTER[k]) {
      if (off && inWay(lane, hits[i].t, gone(hits[i].t, k), lead)) continue;
      if (off && open.some((o) => o.lane === lane && hits[i].t < o.till - 1e-6 && gone(hits[i].t, k) > o.from)) continue;
      if (road.put(hits[i].t, lane, k, room)) return k;
    }
    return null;
  };
  let missed = 0;
  /** The hits that have their car: no extra comes on them. */
  const taken = new Uint8Array(hits.length);
  const forkRnd = stream(hashKey(seed, "drive:game:forks"));
  /** The kinds a car on this hit may be, a truck only on a kick. */
  const holders = (i: number): readonly TrafficKind[] => (hits[i].src.includes("kick") ? HOLDERS : HOLDERS.filter((k) => k !== "truck"));

  // what else each dodge is on Expert: a fork, a car that changes lanes, a gap that opens on the beat, or none of them
  const slides = new Map<number, Slide & { cuts: boolean }>(), gateAt = new Uint8Array(picked.length);
  const slideRnd = stream(hashKey(seed, "drive:game:slides"));
  let lastSlide = start, lastGate = start;
  picked.forEach((i, n) => {
    const t = times[n];
    // (of these only the gaps on the beat in a build, once it shuts three lanes, at this dodge and at the one before, whose
    // cars may be what holds the gap: a build that had none played as Hard while the music climbed)
    const build = buildAt(t), high = !!build && [t, times[n - 1] ?? -Infinity].every((x) => rules.climb * (x - build.start) >= (LANES - 2) * Math.max(1, build.end - build.start));
    if (stay[n] || stay[n + 1] || wide[n] || walls.has(i) || (build && !high) || runAt(n) >= 0) return;
    if (!build && rules.slide && t - lastSlide >= rules.slide && !byWorks(t - SLIDE_MOST - SLIDE, t) && !byRun(t - SLIDE_MOST - SLIDE, t)) {
      // (on a strong beat at the right distance, the nearer the better)
      let on = -1, most = -Infinity;
      for (let j = i - 1; j >= 0 && hits[j].t >= Math.max(start, t - SLIDE_MOST); j--) if (hits[j].beat && hits[j].t <= t - SLIDE_LEAST) {
        const x = hits[j].w - (t - hits[j].t);
        if (x > most) { most = x; on = j; }
      }
      const k = step[n] - 1, F = way[k].lane, L = way[k + 1].lane, B = 2 * L - F;
      // it leaves the lane the way goes to, which had looked shut, and cuts into the one the way is in, or into the one
      // on the other side, which had looked open
      const cuts = B < 0 || B >= LANES || slideRnd() < 0.65;
      if (on >= 0) { slides.set(n, { from: L, t: hits[on].t, blink: litAt(hits[on].t, barAt(on), band.beats), cuts }); lastSlide = t; return; }
    }
    if (rules.gate && hits[i].beat && t - lastGate >= rules.gate && !byWorks(t) && !byRun(t)) { gateAt[n] = 1; lastGate = t; }
  });
  /** How a car on this hit would hold its lane shut until just before `t`, from `most` to `least` before (s): when it is gone,
   *  and how far it speeds ahead for that (m); null where it cannot. */
  const holding = (i: number, kind: TrafficKind, t: number, least = GATE_LEAST, most = GATE_MOST): { gone: number; rush: number } | null => {
    const own = gone(hits[i].t, kind), by = t - own;
    if (by < least) return null;
    if (by <= most) return { gone: own, rush: 0 };
    const till = t - (least + most) / 2, past = gainAt(r, till) - gainAt(r, hits[i].t), rush = past - HERO_SIZE[1] - KIND_SIZE[kind][1];
    return rush <= RUSH * past ? { gone: till, rush } : null;
  };
  const hold = (car: GameCar, h: { gone: number; rush: number }): void => { car.gone = h.gone; if (h.rush > 0) car.rush = h.rush; };
  /** A car that comes over from another lane: its place kept in both. */
  const over = (i: number, lane: number, kind: TrafficKind | undefined, role: GameCar["role"], s: Slide): boolean => {
    // (off the way, but for one that cuts into the lane the way is leaving)
    for (let k = kind; k; k = SHORTER[k]) if (!(role === "block" && inWay(lane, hits[i].t, gone(hits[i].t, k), TIGHT)) && road.free(hits[i].t, s.from, k) && road.put(hits[i].t, lane, k)) {
      road.put(hits[i].t, s.from, k);
      const car = add(i, lane, k, role, 0);
      car.slide = { from: s.from, t: s.t, blink: s.blink };
      car.lit = Math.min(car.lit, s.blink);
      return true;
    }
    return false;
  };

  // each dodge's car down the lane the way leaves (it must be past before the way comes back into that lane) ...
  picked.forEach((i, n) => {
    if (stay[n]) return;
    let kind: TrafficKind = kinds[i];
    const at = step[n], k = at - 1, from = way[k].lane, next = way[at + 1];
    const back = next?.lane === from ? next.t - LANE_CHANGE - 0.06 : Infinity;
    const s = slides.get(n);
    // (where the next gap is this very lane and opens on the beat, it holds it till then if it can: its own kind first)
    if (gateAt[n + 1] && next?.lane === from && !s) for (const x of [kind, ...holders(i)]) {
      const h = holding(i, x, times[n + 1]);
      if (h && road.put(hits[i].t, from, x, CAR_GAP, h.rush)) { hold(add(i, from, x, "dodge", 0), h); return; }
    }
    // (and between a fork's two lanes it is by in time for who took the wrong one)
    // (and at a slalom's step it is by before the next: a row after it in the same lane must have the room)
    const by = stay[n + 1] ? Math.min(back, times[n + 1] - FORK_OUT) : runAt(n + 1) > 0 ? Math.min(back, times[n + 1] - 0.02) : back;
    while (SHORTER[kind] && gone(hits[i].t, kind) > by) kind = SHORTER[kind]!;
    if (s?.cuts && over(i, from, kind, "dodge", s)) return;
    if (s?.cuts) slides.delete(n);
    const got = fit(i, from, kind, false);
    if (got) add(i, from, got, "dodge", 0); else missed++;
  });
  // ... then, on Expert, what its forks, its lane changers and its gaps on the beat need: a fork's wall, across every lane but
  // the way's ...
  picked.forEach((i, n) => {
    if (!stay[n]) return;
    const t0 = times[n - 1], F = way[step[n] - 1].lane, L = way[step[n]].lane, D = 2 * F - L;
    const lit = litAt(t0, LIT_LEAST, band.beats);
    for (const lane of [F, D, 0, 1, 2, 3]) {
      if (lane < 0 || lane >= LANES || lane === L || cars.some((c) => c.lane === lane && c.t === times[n])) continue;
      const kind = fit(i, lane, kindFor(hits[i].src.replace("kick", "snare"), forkRnd, null), true, CAR_GAP, TIGHT);
      if (kind) { const car = add(i, lane, kind, "block", 0); car.lit = Math.min(car.lit, lit); }
    }
    if (D < 0 || D >= LANES) return;
    // (the dead end itself, and the lane between once its car has gone by: the way out)
    const first = cars.find((c) => c.lane === F && c.t === t0);
    open.push({ lane: D, from: t0 - 0.2, till: times[n] }, { lane: F, from: (first?.gone ?? t0) + 1e-6, till: times[n] });
  });
  for (const [n, s] of slides) if (!s.cuts) {
    const to = 2 * s.from - way[step[n] - 1].lane, i = picked[n];
    if (inWay(to, times[n], gone(times[n], "hatch"), TIGHT) || !over(i, to, kindFor(hits[i].src.replace("kick", "snare"), slideRnd, null), "block", s)) slides.delete(n);
  }
  // (the last car before the dodge in the lane of its gap: one that is there already, or another on a hit between)
  picked.forEach((i, n) => {
    if (!gateAt[n]) return;
    const t = times[n], L = way[step[n]].lane;
    const last = cars.reduce<GameCar | null>((a, c) => (c.lane === L && c.t < t && (!a || c.t > a.t) ? c : a), null);
    if (last && last.gone > t - GATE_MOST - 1e-6) return;
    let best: { j: number; kind: TrafficKind; h: { gone: number; rush: number }; x: number } | null = null;
    for (let j = i - 1; j >= 0 && hits[j].t > t - 2 && hits[j].t > (last?.t ?? -9); j--) if (usable[j] && !bare[j]) for (const kind of holders(j)) {
      const h = holding(j, kind, t);
      if (!h || inWay(L, hits[j].t, h.gone, GATE_LEAST - 0.01) || !road.free(hits[j].t, L, kind, CAR_GAP, h.rush)) continue;
      // (on a beat before one between, the stronger, and one that has to speed up the less)
      const x = Number(hits[j].beat) + 0.5 * hits[j].w - 0.1 * h.rush;
      if (!best || x > best.x) best = { j, kind, h, x };
    }
    if (!best) { gateAt[n] = 0; return; }
    road.put(hits[best.j].t, L, best.kind, CAR_GAP, best.h.rush);
    const car = add(best.j, L, best.kind, "block", 0);
    hold(car, best.h);
    if (!times.includes(car.t)) car.holds = true;
    taken[best.j] = 1;
  });
  // ... then the lanes shut with it: one more in warm music, two in hot, more as a build climbs, and all but the way's on
  // a drop
  const blockRnd = stream(hashKey(seed, `drive:game:blocks:${level}`));
  picked.forEach((i, n) => {
    if (stay[n]) return;
    const k = step[n] - 1, t = hits[i].t, build = buildAt(t);
    const run = runAt(n) >= 0, long = run && runs[steps.get(i)!.run].long, dir = way[k + 1].lane - way[k].lane;
    // (a slalom's step: all the lanes behind it; and where the level has gaps two lanes over, those ahead but the next, so
    // that it is taken step by step and not all at once. A weave's: on Expert the same, a wall with one gap at every
    // note; on Hard the lane on the wrong side alone, so that it is plain which way it goes, and who has lost the line has room beside it)
    const behind = (l: number) => (way[k].lane - l) * dir > 0;
    const more = long ? (rules.gate ? LANES - 2 : rules.wide ? Number(way[k].lane - dir >= 0 && way[k].lane - dir < LANES) : 0) : run ? (rules.wide ? LANES - 2 : [0, 1, 2, 3].filter(behind).length) : walls.has(i) || wide[n] || gateAt[n] || slides.has(n) ? LANES - 2
      : build ? Math.min(rules.climb - 1, Math.floor((rules.climb * (t - build.start)) / Math.max(1, build.end - build.start)))
        // (roadworks beside it are one of them)
        : Math.max(0, (heat[i] > rules.second ? 1 : 0) + (heat[i] > rules.third ? 1 : 0) - (works.some((w) => t > w.t - 0.1 && t < w.gone) ? 1 : 0));
    // (never a fork's other side)
    const free = [0, 1, 2, 3].filter((l) => l !== way[k].lane && l !== way[k + 1].lane && !(stay[n + 1] && l === 2 * way[k].lane - way[k + 1].lane));
    if (blockRnd() < 0.5) free.reverse();
    // (last the lane that would shut an edge in with the one being left, 0 with 1 or 2 with 3: whoever is out there has
    // two lanes to cross, and a player who watches only the next lane over is walled in)
    const twin = way[k].lane ^ 1;
    if (long && !rules.gate) free.splice(0, 9, ...free.filter((l) => l === way[k].lane - dir)); else if (run) free.sort((x, y) => Number(behind(y)) - Number(behind(x))); else free.sort((x, y) => Number(x === twin) - Number(y === twin));
    let put = 0;
    for (const lane of free) {
      if (put >= more) break;
      if ((gateAt[n] || slides.has(n)) && cars.some((c) => c.lane === lane && c.t === t)) { put++; continue; }
      const drawn = kindFor(hits[i].src.replace("kick", "snare"), blockRnd, null);
      // (at a weave's step the shorter kinds first that leave as much room before the next as a turn has)
      // (a drop's wall whole, though the way comes into one of its lanes soon after)
      const kind = (long ? fit(i, lane, drawn, true, CAR_GAP, LANE_CHANGE + TURN_ROOM) : null) ?? fit(i, lane, drawn, true, CAR_GAP, run || gateAt[n] || slides.has(n) ? TIGHT : WAY_LEAD) ?? (walls.has(i) ? fit(i, lane, drawn, true, CAR_GAP, TIGHT) : null);
      if (kind) { add(i, lane, kind, "block", 0); put++; }
    }
  });
  // the extras: the default's first, so what the dial adds past it never takes their room
  for (const i of picked) taken[i] = 1;
  bare.forEach((x, i) => { if (x) taken[i] = 1; });
  const extras = hits.map((_, i) => i).filter((i) => usable[i] && !taken[i]);
  const thinRnd = stream(hashKey(seed, "drive:game:thin")), sideRnd = stream(hashKey(seed, "drive:game:side"));
  const usual = (i: number) => stretches[hits[i].at].loud || (hits[i].beat && !stretches[hits[i].at].calm);
  for (const [pool, base] of [[extras.filter(usual), 0], [extras.filter((i) => !usual(i)), THICK_DEFAULT]] as const) {
    // (with the default's all placed: in sparse music every hit is a dodge and no extra comes to a lane left empty, so a
    // dodge there brings one more car, or a hit the default leaves out its own, down the lane that has waited longest;
    // spread evenly over the dial's lower half)
    let fill = 0;
    if (base) for (let i = 0; i < hits.length; i++) {
      if (!usable[i] || bare[i] || walls.has(i) || (!taken[i] && usual(i))) continue;
      const lane = [0, 1, 2, 3].reduce((a, b) => (road.since(hits[i].t, b) > road.since(hits[i].t, a) ? b : a));
      // (off the beat only where no beat has come for a second longer)
      if (road.since(hits[i].t, lane) <= rules.idle + (hits[i].beat ? 0 : 1)) continue;
      const kind = fit(i, lane, kindFor(hits[i].src.replace("kick", "snare"), blockRnd, null), true, EXTRA_GAP);
      if (kind) { add(i, lane, kind, "extra", THICK_DEFAULT * (1 - ((++fill * 0.618) % 1))); taken[i] = 1; }
    }
    for (let a = 0; a < pool.length;) {
      // a few bars at a time, the strongest in them the first to come and the last to go: so the dial thins the song
      // evenly, not its quiet passages first
      let b = a;
      const block = Math.floor(hits[pool[a]].at / THIN_BARS);
      while (b < pool.length && Math.floor(hits[pool[b]].at / THIN_BARS) === block) b++;
      const here = pool.slice(a, b), placed: { i: number; car: GameCar }[] = [];
      a = b;
      for (const i of here) {
        if (taken[i]) continue;
        const at = way[lastAt(wayT, hits[i].t)].lane, left = sideRnd() < 0.5 ? -0.1 : 0.1;
        // (a lane that has been empty a while first, then the nearest to the way)
        const empty = [0, 1, 2, 3].map((l) => Number(road.since(hits[i].t, l) > rules.idle));
        const near = [0, 1, 2, 3].sort((x, y) => empty[y] - empty[x] || Math.abs(x - at + left) - Math.abs(y - at + left));
        let done = false;
        for (const lane of near) {
          const kind = fit(i, lane, kinds[i], true, EXTRA_GAP);
          if (kind) { placed.push({ i, car: add(i, lane, kind, "extra", 1) }); done = true; break; }
        }
        if (!done) missed++;
      }
      // (ranked among those there was room for: what found none leaves no hole in the dial)
      const u = 1 - thinRnd();
      placed.sort((x, y) => hits[y.i].w - hits[x.i].w || x.i - y.i).forEach(({ car }, k) => { car.thin = base + (THICK_DEFAULT * (k + u)) / placed.length; });
    }
  }
  cars.sort((a, b) => a.t - b.t || a.lane - b.lane);
  let forks: Fork[] = times.flatMap((t, n) => {
    const F = stay[n] ? way[step[n] - 1].lane : 0, lane = 2 * F - way[step[n]].lane, wall = cars.find((c) => c.t === t && c.lane === lane);
    return stay[n] && wall ? [{ t: times[n - 1], lane, till: t, lit: wall.lit }] : [];
  });
  const wallTimes = new Set([...walls].map((i) => hits[i]?.t));
  let fair = makeFair(cars, start, end, wallTimes, Math.round(rules.spare / STEP), forks, works);
  // (a fork that came out as none has no dead end to allow for: the rest are looked at again without it)
  for (let real = deadEnds(fair.cars, forks); real.length < forks.length; real = deadEnds(fair.cars, forks)) {
    forks = real;
    const again = makeFair(fair.cars, start, end, wallTimes, Math.round(rules.spare / STEP), forks, works);
    fair = { cars: again.cars, removed: fair.removed + again.removed };
  }
  fair.cars.forEach((c, i) => {
    c.id = i;
    for (const w of works) if (c.t > w.gone && c.t < w.gone + 60 && (c.lane === w.lane || c.slide?.from === w.lane)) c.out = Math.max(c.out ?? -Infinity, outOf(r, w, c.t));
    if (c.out === -Infinity) delete c.out;
  });
  // (what the check left of them)
  const gates: Gate[] = times.flatMap((t, n) => (gateAt[n] ? gateOf(fair.cars, t, way[step[n]].lane, works) : []));
  // (one that lost a car it is made of to the check is none: again without it)
  const slaloms: Slalom[] = [], woven: Weave[] = [];
  for (const [k, { ts, src, long }] of runs.entries()) {
    const at = way.findIndex((w) => w.t === ts[0]), lanes3 = ts.map((_, j) => way[at + j].lane), from = way[at - 1].lane;
    const rows = ts.map((t, j) => fair.cars.find((c) => c.t === t && c.lane === way[at + j - 1].lane));
    if (rows.some((c) => !c)) return planGame(song, level, { ...o, clear: [...clear, spans[k]] });
    if (long) woven.push({ ts, lanes: lanes3, from, src, lit: rows[0]!.lit }); else slaloms.push({ ts, from, way: goes[k][0] as -1 | 1, src, lit: rows[0]!.lit });
  }
  const kept = { cars: fair.cars, way, gates, forks, works, slaloms, weaves: woven };
  return { slug: r.slug, seed, level, ...kept, start, end, stars: starsOf(r, kept), removed: fair.removed, missed };
}

// ---- 5. the check: the road as a grid of moments and lanes

/** The grid's step (s). A car is in its lane for every step it touches, so all of the below errs on the safe side by up
 *  to a step. */
const STEP = 0.02;
/** A lane change on the grid, in steps from the press: the car is clear of its old lane after OUT and may touch the new
 *  one from IN on; it has arrived after CHANGE, and a driver presses again no sooner than LAND.
 *  (Eased at both ends, against a truck, the widest, less game-types.ts's FORGIVE: out of the old lane 0.106 s after the
 *  press, into the new one from 0.074 s. A step's rounding covers both.) */
const OUT = Math.ceil((LANE_CHANGE * 0.54) / STEP - 1e-6), IN = Math.floor((LANE_CHANGE * 0.46) / STEP + 1e-6);
const CHANGE = Math.round(LANE_CHANGE / STEP), LAND = Math.ceil((LANE_CHANGE + LANE_REST) / STEP - 1e-6);
const NEVER = 1 << 29;

/** The road from `from` on: `n` steps, and for each lane and step the first step from there on at which a car is in that
 *  lane (NEVER for none). The lanes one after another, `w` steps each: a little longer than `n`, for the looks ahead. */
interface Grid { from: number; n: number; w: number; next: Int32Array }

function gridOf(cars: readonly Shuts[], from: number, end: number): Grid {
  // (one step past the end: a car may come on the very last sound, and was driven into where the road stopped short of it)
  const n = Math.max(1, Math.ceil((end - from) / STEP) + 1), w = n + LAND + 2;
  const next = new Int32Array(LANES * w).fill(NEVER);
  for (const c of cars) {
    const i1 = Math.min(w - 1, Math.ceil((c.gone - from) / STEP));
    for (let i = Math.max(0, Math.floor((c.t - from) / STEP)); i <= i1; i++) next[c.lane * w + i] = i;
  }
  for (let l = 0; l < LANES; l++) for (let i = l * w + w - 2; i >= l * w; i--) if (next[i] === NEVER) next[i] = next[i + 1];
  return { from, n, w, next };
}

/** For each lane and step, the last step a car there can get to, driven as well as it can be: `n` where there is a way
 *  through to the end, else when it is hit at the latest. Worked out backwards. `spare`: for a player who leaves this
 *  many steps free at either end of a change. */
function lastOf(g: Grid, spare = 0): Int32Array {
  const { n, w, next } = g;
  const last = new Int32Array(LANES * w).fill(n);
  for (let i = n - 1; i >= 0; i--) for (let l = 0; l < LANES; l++) {
    const k = l * w + i, nx = next[k];
    if (nx === i) { last[k] = i; continue; }
    let best = last[k + 1];
    if (best < n && nx > i + OUT + spare) {
      if (l > 0 && next[k - w + IN - spare] > i + LAND) best = Math.max(best, last[k - w + LAND]);
      if (l < LANES - 1 && next[k + w + IN - spare] > i + LAND) best = Math.max(best, last[k + w + LAND]);
    }
    last[k] = best;
  }
  return last;
}

/** The lanes and steps a player can be in, from any lane at the start: pressing as fast as the car goes, with none of
 *  the solver's rest between, so nowhere a quick hand gets to is left out. */
function reachOf(g: Grid): Uint8Array {
  const { n, w, next } = g;
  const reach = new Uint8Array(LANES * w);
  for (let l = 0; l < LANES; l++) reach[l * w] = 1;
  for (let i = 0; i < n; i++) for (let l = 0; l < LANES; l++) {
    const k = l * w + i;
    if (!reach[k]) continue;
    if (next[k] === i) { reach[k] = 0; continue; }
    reach[k + 1] = 1;
    if (next[k] <= i + OUT) continue;
    if (l > 0 && next[k - w + IN] > i + CHANGE) reach[k - w + CHANGE] = 1;
    if (l < LANES - 1 && next[k + w + IN] > i + CHANGE) reach[k + w + CHANGE] = 1;
  }
  return reach;
}

/** How fair a list of cars is (`fairness`). */
export interface Fairness {
  /** for each lane to start in: when a player there runs out of road however well they drive (s), null for never */
  stuck: (number | null)[];
  /** a trap: a place and a moment a player can be at with no way through left. How long before the crash it leads to
   *  they were lost (s): the longest anywhere, the middle one, and when the longest begins */
  worst: number; typical: number; at: number;
  /** the longest from any free place at all, one nobody gets to unhit among them: after a crash a player drives through
   *  cars for a moment, and the autopilot may be handed the wheel anywhere (s) */
  anywhere: number;
  /** the longest any of those is lost for past what it may be (s; 0: none): TRAP_MOST, and at a fork's dead end as long as
   *  a player has been able to see it (`forks`) */
  over: number;
  /** the share of all the places and moments a player can be at that are lost ones */
  share: number;
}

/** Whether there is a way through these cars from every lane, and how long anywhere on the road a player can be lost
 *  before they are hit. (Everyone in a car's lane is lost for the last tenth of a second before it: `typical` is that.)
 *  `spare`: for a player who must have this long free at either end of a lane change (s). */
export function fairness(cars: readonly GameCar[], start: number, end: number, spare = 0, forks: readonly Fork[] = [], works: readonly Works[] = []): Fairness {
  const g = gridOf([...cars, ...works], Math.max(0, start - 1), end), last = lastOf(g, Math.round(spare / STEP)), reach = reachOf(g), { n, w } = g;
  const stuck = [0, 1, 2, 3].map((l) => (last[l * w] >= n ? null : g.from + last[l * w] * STEP));
  const count: number[] = [], most = mostOf(g, forks);
  let all = 0, lost = 0, worst = 0, at = -1, any = 0, over = 0;
  for (let l = 0; l < LANES; l++) for (let i = 0; i < n; i++) {
    const k = l * w + i;
    if (last[k] < n) { any = Math.max(any, last[k] - i); over = Math.max(over, last[k] - i - most[last[k]]); }
    if (!reach[k]) continue;
    all++;
    if (last[k] >= n) continue;
    const d = last[k] - i;
    lost++; count[d] = (count[d] ?? 0) + 1;
    if (d > worst) { worst = d; at = i; }
  }
  let typical = 0;
  for (let d = 0, seen = 0; d < count.length; d++) { seen += count[d] ?? 0; if (seen * 2 >= lost) { typical = d; break; } }
  return { stuck, anywhere: any * STEP, over: over * STEP, worst: worst * STEP, typical: typical * STEP, at: at < 0 ? -1 : g.from + at * STEP, share: all ? lost / all : 0 };
}

/** How long a place may be lost before the crash it leads to, for each step that crash may come at (steps): TRAP_MOST, and
 *  at a fork's wall as long as it has been lit, less TO_READ, where that is longer. */
function mostOf(g: Grid, forks: readonly Fork[]): Int32Array {
  const out = new Int32Array(g.w).fill(Math.floor(TRAP_MOST / STEP + 1e-6));
  for (const f of forks) {
    const i = Math.floor((f.till - g.from) / STEP), most = Math.floor(Math.max(TRAP_MOST, f.till - f.lit - TO_READ) / STEP + 1e-6);
    for (let k = Math.max(0, i - 1); k <= Math.min(g.w - 1, i + 1); k++) out[k] = Math.max(out[k], most);
  }
  return out;
}

/** The cars to take out for the traps there are: for each, the car that ends it if it is an extra, or a block; else the
 *  nearest extra to the crash since the player was lost, then the nearest block; a dodge, or a car of a drop's wall
 *  (`walls`: their times), only where there is nothing else. Every free place counts, one nobody gets to unhit too: after a crash a player drives through cars for a moment.
 *  Empty where all of them are fair. With `spare` (lastOf), the traps for ordinary hands: no dodge goes for
 *  those, nor any of a drop's wall, so both stay as the music has them. */
function trapsIn(cars: readonly GameCar[], start: number, end: number, walls: ReadonlySet<number>, spare: number, forks: readonly Fork[], works: readonly Works[]): Set<GameCar> {
  const g = gridOf([...cars, ...works], Math.max(0, start - 1), end), last = lastOf(g, spare), { n, w } = g;
  const most = Math.floor(TRAP_MOST / STEP + 1e-6), mostAt = mostOf(g, forks);
  // (each trap by its crash: when it comes, and when the first of those it takes was lost)
  const traps = new Map<number, number>();
  for (let i = 0; i < n; i++) for (let l = 0; l < LANES; l++) {
    const k = l * w + i;
    if (last[k] < n && last[k] - i > mostAt[last[k]] && !traps.has(last[k])) traps.set(last[k], i);
  }
  const out = new Set<GameCar>();
  if (!traps.size) return out;
  const times = Float64Array.from(cars, (c) => c.t);
  let done = -Infinity;
  for (const [crash, lost] of [...traps].sort((a, b) => a[0] - b[0])) {
    if (crash - done < most) continue;
    done = crash;
    const tc = g.from + crash * STEP;
    let pick: GameCar | null = null, cost = Infinity;
    for (let k = upper(times, g.from + lost * STEP); k < cars.length && cars[k].t <= tc + STEP + 1e-6; k++) {
      const c = cars[k], ends = c.t > tc - 1e-6;
      if (spare && (c.role === "dodge" || walls.has(c.t))) continue;
      // (an extra past the dial's default before one of its own: those keep the lanes in use)
      const x = (c.role === "extra" ? (c.thin > THICK_DEFAULT ? (ends ? 0 : 20) : ends ? 40 : 200) : c.role === "block" && !walls.has(c.t) ? (ends ? 100 : 300) : 1000) + (tc + STEP - c.t);
      if (x < cost) { cost = x; pick = c; }
    }
    if (pick) out.add(pick);
  }
  return out;
}

/** The settings of the page's traffic dial, from none to full (its step is 1 / DIAL_STEPS). */
export const DIAL_STEPS = 20;
/** The cars with every trap taken out, at every setting of the dial from full to none: thinning them never shuts a way
 *  through, but it lets a player into places they could not get to before, so each is looked at by itself. First for
 *  perfect hands, and where that finds nothing for ones that need a step more, up to `spare` of them (each can be shut in
 *  where the others are not). */
function makeFair(cars: GameCar[], start: number, end: number, walls: ReadonlySet<number>, spare: number, forks: readonly Fork[], works: readonly Works[]): { cars: GameCar[]; removed: number } {
  const traps = (on: GameCar[]): Set<GameCar> => {
    for (let k = 0; k < spare; k++) { const out = trapsIn(on, start, end, walls, k, forks, works); if (out.size) return out; }
    return trapsIn(on, start, end, walls, spare, forks, works);
  };
  let kept = cars;
  for (let clean = 0, go = 0; clean <= DIAL_STEPS && go < 1000; go++) {
    const thick = (DIAL_STEPS - (go % (DIAL_STEPS + 1))) / DIAL_STEPS;
    let out = traps(kept.filter((c) => onRoad(c, thick)));
    if (!out.size) { clean++; continue; }
    clean = 0;
    for (; out.size; out = traps(kept.filter((c) => onRoad(c, thick)))) kept = kept.filter((c) => !out.has(c));
  }
  return { cars: kept, removed: cars.length - kept.length };
}

/** The gap of the dodge of `t` as one that opens on the beat, if it is: every other lane shut there (one of them by roadworks,
 *  it may be), and its own held by a car that is gone GATE_LEAST to GATE_MOST before. */
function gateOf(cars: readonly GameCar[], t: number, lane: number, works: readonly Works[]): Gate[] {
  let last: GameCar | null = null;
  const shut = new Set<number>(works.filter((w) => w.t <= t && w.gone >= t).map((w) => w.lane));
  for (const c of cars) {
    if (c.t > t) break;
    if (c.role === "extra") continue;
    if (c.t === t) shut.add(c.lane); else if (c.lane === lane) last = c;
  }
  const by = last ? t - last.gone : 0;
  return last && shut.size === LANES - 1 && !shut.has(lane) && by >= GATE_LEAST && by <= GATE_MOST ? [{ t, lane, open: last.gone }] : [];
}

/** Those of these forks that are ones, by the cars that are always on the road: two lanes open at the choice, either side of
 *  the one its car is in; and at its end that lane and the dead end shut, and the other one open all along. */
function deadEnds(cars: readonly GameCar[], forks: readonly Fork[]): Fork[] {
  if (!forks.length) return [];
  const always = cars.filter((c) => c.thin === 0), shut = (lane: number, from: number, till: number) => always.some((c) => c.lane === lane && c.t <= till && c.gone >= from);
  return forks.filter((f) => {
    const between = always.find((c) => c.t === f.t && Math.abs(c.lane - f.lane) === 1 && !shut(2 * c.lane - f.lane, f.t - 0.14, f.till));
    return !!between && !shut(f.lane, f.t - 0.14, f.t + 0.1) && [f.lane, between.lane].every((l) => always.some((c) => c.lane === l && c.t === f.till));
  });
}

// ---- a way through, for the page's own driver

export interface SolveOpts {
  /** the moment (s) and the lane to start from, and when the road ends (s) */
  from: number; lane: number; end: number;
  /** the plan's own way: where nothing else decides, its lane is the one kept to */
  way?: readonly { t: number; lane: number }[];
  /** where it is kept to for its own sake, from when to when (s): a weave's or a slalom's line */
  along?: readonly (readonly [from: number, till: number])[];
}

/** The time between arriving in the new lane and the car it avoids arriving in the old one (s): comfortable from
 *  NEAT[0] to NEAT[1]; under it a squeak, over it earlier than it need be. */
export const NEAT = [0.1, 0.25] as const;
/** What the driver pays, a lane change being 1: a tenth of a second under NEAT, a second over it (up to EARLY_MOST), a
 *  step out of the plan's lane, and being hit. */
const SQUEAK = 6, EARLY = 0.25, EARLY_MOST = 3, OFF_WAY = 0.0002, HIT = 1e6;
/** ... and a step out of it along such a line: more by its end than the changes it takes, and next to nothing for coming a little early. */
const OFF_LINE = 0.08;

/** A way through these cars from any moment and lane: the presses, each one lane over. The cheapest by the prices
 *  above: few changes, each made late but not at the last moment. `stuck` is when it is hit, if there is no way (the
 *  moves then last as long as can be), and null if there is one. */
export function solve(r: Route, cars: readonly Shuts[], opts: SolveOpts): { moves: Move[]; stuck: number | null } {
  const { from, lane, way } = opts, end = Math.min(opts.end, r.duration);
  if (end <= from) return { moves: [], stuck: null };
  const g = gridOf(cars, from, end), { n, w, next } = g;
  // when each lane was last taken, for how close behind a car it is entered
  const since = new Int32Array(LANES * w);
  for (let l = 0; l < LANES; l++) for (let i = 0, was = -NEVER; i < w; i++) { if (next[l * w + i] === i) was = i; since[l * w + i] = i - was; }
  const cost = new Float64Array(LANES * w), go = new Int8Array(LANES * w);
  let q = way ? way.length - 1 : -1;
  const kept = new Uint8Array(n);
  for (const [a, b] of opts.along ?? []) kept.fill(1, Math.max(0, Math.min(n, Math.floor((a - from) / STEP))), Math.max(0, Math.min(n, Math.ceil((b - from) / STEP))));
  for (let i = n - 1; i >= 0; i--) {
    while (way && q > 0 && way[q].t > from + i * STEP) q--;
    for (let l = 0; l < LANES; l++) {
      const k = l * w + i, nx = next[k];
      // (hit: the later the better)
      if (nx === i) { cost[k] = HIT + (n - i); continue; }
      let best = cost[k + 1], to = 0;
      if (nx > i + OUT) {
        const slack = Math.min(NEVER, nx - i - CHANGE) * STEP;
        const late = slack < NEAT[0] ? ((NEAT[0] - slack) / 0.1) * SQUEAK : slack > NEAT[1] ? EARLY * Math.min(EARLY_MOST, slack - NEAT[1]) : 0;
        // (inside the comfortable stretch its middle, by a hair)
        const x = 1 + late + 0.05 * Math.min(1, Math.abs(slack - (NEAT[0] + NEAT[1]) / 2));
        for (let d = -1; d <= 1; d += 2) {
          if (l + d < 0 || l + d >= LANES) continue;
          const m = k + d * w;
          if (next[m + IN] <= i + LAND) continue;
          const behind = since[m + IN] * STEP;
          const y = x + (behind < 0.08 ? (0.08 - behind) * 10 : 0) + cost[m + LAND];
          if (y < best) { best = y; to = d; }
        }
      }
      cost[k] = best + (q >= 0 && way && way[q].lane !== l ? (kept[i] ? OFF_LINE : OFF_WAY) : 0);
      go[k] = to;
    }
  }
  const moves: Move[] = [];
  let l = lane, i = 0;
  while (i < n && next[l * w + i] !== i) {
    const d = go[l * w + i];
    if (!d) { i++; continue; }
    l += d;
    moves.push({ t: from + i * STEP, to: l });
    i += LAND;
  }
  return { moves, stuck: i < n ? from + i * STEP : null };
}

// ---- 6. how hard it is

/** What makes a run hard, measured off its cars. */
export interface Hardness {
  /** lane changes a second in its busiest stretches (the busiest fifth of its ten-second windows): one a dodge, two where
   *  the gap is two lanes over */
  busiest: number;
  /** a short gap between two dodges (s: one in ten is shorter) */
  gap: number;
  /** lanes shut at a dodge, on average (1 to 3) */
  shut: number;
  /** the player's own speed, typically (m/s) */
  pace: number;
  /** gaps two lanes over, a minute */
  doubles: number;
  /** Expert's own, a minute: gaps that open on the beat, each counted by how little it leaves to press in (0 for one open
   *  GATE_MOST before its dodge, 1 for GATE_LEAST); cars that change lanes; and forks with a dead end */
  tight: number; slides: number; forks: number;
  /** slaloms and weaves a minute */
  slaloms: number;
}
type Laid = Pick<GamePlan, "cars" | "way" | "gates" | "forks" | "works" | "slaloms" | "weaves">;
export function hardness(r: Route, { cars, way, gates, forks, works, slaloms, weaves }: Laid): Hardness {
  // (a slalom's steps are no gaps between two dodges: it is told by itself)
  const quick = new Set([...slaloms, ...weaves].flatMap((s) => s.ts.slice(1)));
  const ts = cars.filter((c) => c.role === "dodge" && !quick.has(c.t)).map((c) => c.t);
  if (ts.length < 2) return { busiest: 0, gap: 9, shut: 1, pace: 40, doubles: 0, tight: 0, slides: 0, forks: 0, slaloms: 0 };
  const rates: number[] = [], moves = way.slice(1).map((w) => w.t);
  for (let t = r.sound.first + CLEAR_START; t + 10 <= r.sound.last; t += 2.5) rates.push((upper(moves, t + 10) - upper(moves, t)) / 10);
  rates.sort((a, b) => b - a);
  const top = rates.slice(0, Math.max(1, Math.ceil(rates.length / 5)));
  // (the lanes shut where any are: at a dodge, and at a fork's end)
  const shut = cars.filter((c) => c.role !== "extra" && !c.holds), rows = new Set(shut.map((c) => c.t)).size;
  // (a lane shut by roadworks is shut too; and by them there are none of those counted a minute, by rule and not for ease:
  // simulated drivers crash about as often in a song with them as without, so their time is left out of the minutes)
  const at = (t: number) => works.some((w) => t >= w.t && t <= w.gone), walled = [...new Set(shut.map((c) => c.t))].filter(at).length;
  const minutes = Math.max(1, r.sound.last - r.sound.first - CLEAR_START - works.reduce((a, w) => a + w.gone - w.t + PLAIN_BEFORE + PLAIN_AFTER, 0)) / 60;
  return {
    busiest: top.reduce((a, b) => a + b, 0) / Math.max(1, top.length), gap: quantile(ts.slice(1).map((t, i) => t - ts[i]), 0.1),
    shut: Math.min(LANES - 1, (shut.length + walled) / rows), pace: quantile(ts.map((t) => vAt(r, t)), 0.5),
    doubles: way.filter((w) => w.via).length / minutes, tight: gates.reduce((a, g) => a + (GATE_MOST - (g.t - g.open)) / (GATE_MOST - GATE_LEAST), 0) / minutes, slides: cars.filter((c) => c.slide).length / minutes, forks: forks.length / minutes, slaloms: (slaloms.length + weaves.length) / minutes,
  };
}
/** Where the stars begin to close up toward ten. */
const EASED = 9;
/** 1 to 10, one decimal, over songs and levels alike. Each part by its doublings (twice the dodges a second is as much
 *  harder from one as from two), the lanes shut one by one, and what a gap two lanes over adds by how much oftener simulated
 *  drivers crashed for them. The scale leaves room at its top: what was 9.0 as first played
 *  is 7.0 (the owner, 2026-12-23: "the 9.0 level we currently have should be more like a 7.0 and that way things can get
 *  even harder"). Expert's own mechanics by how often the same drivers crash
 *  over them. What tells the songs apart is how tight the gaps on the beat are, not how many (the share of the crashes'
 *  spread it accounts for went from a third to a half with that, 69 songs): Sk8er Boi, whose open 0.18 s before the beat,
 *  was 9.0 beside According to You's 9.9, whose open 0.23 before, and crashed a careful driver twice as often; the owner
 *  had felt it. A slalom counts for what it takes the place of, a gap on the beat or two: those drivers crash in one as
 *  often as in as many other rows. That they come one after another adds nothing by these drivers. Past EASED the scale closes up, so ten is
 *  never reached. */
export function starsOf(r: Route, p: Laid): number {
  const h = hardness(r, p);
  const x = Math.log2(Math.max(0.2, h.busiest)) + 0.4 * Math.log2(0.8 / h.gap) + 0.45 * (h.shut - 1) + 0.6 * Math.log2((h.pace + 20) / 60);
  const stars = 1 + 1.47 * (x + 1.6) + 0.07 * h.doubles + 0.145 * h.tight + 0.02 * h.slides + 0.03 * h.forks + 0.1 * h.slaloms;
  return Math.round(10 * Math.max(1, stars > EASED ? 10 - Math.exp(EASED - stars) : stars)) / 10;
}
