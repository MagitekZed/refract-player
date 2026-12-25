// What a song gives every library entry, derived once from the map, its reading and the seed: the tempo, the class,
// the tags, the palette and the title's face, the lead's and the voice's lanes with their pitch ranges (a keys mask
// spans the part's own range), and the lanes the map carries.
import type { Cls, Song, Part, FastLine, Reading, ReadableMap, MoveOpts } from "./types.ts";
import { MOVES, moves } from "./types.ts";
import { songPalette, faceFor, type PaletteForce } from "./palette.ts";
import { trackSeed, hashKey } from "./rng.ts";
import { notesOf, percentile, lineOf, heardNotes, pickedNotes, PICKED_LANES } from "../reading/signal.ts";
import { playingIn } from "../reading/playing.ts";

/** Notes a bar for each distinct pitch from which a part plays by time (the median over its bars of four notes and up):
 *  Someone Like You's piano 2.0, Children's riff 2.3, Once Upon a Time's piano 3.0, Losing My Religion's mandolin 5.2
 *  play by time; One's guitar intro 1.3 and its verses 1.6 by pitch (the owner, 2026-11-10: "assigning the pitches of
 *  the guitar parts to specific lasers actually is really cool in the intro, because there's a lot of note variation"). */
export const BY_TIME = 1.8;

/** A pitched lane's range: the 5th to the 95th percentile of its notes' pitches, at least an octave and a half; and how
 *  it plays over the whole song (BY_TIME; a summary: each passage decides for its own bars, partByIn). */
export function partOf(map: ReadableMap, lane: string | null): Part | null {
  if (!lane) return null;
  const notes = notesOf(map, lane);
  const pitches = notes.map((n) => n[2]);
  if (pitches.length < 8) return null;
  let lo = Math.round(percentile(pitches, 0.05)), hi = Math.round(percentile(pitches, 0.95));
  if (hi - lo < 18) { const mid = (lo + hi) / 2; lo = Math.round(mid - 9); hi = Math.round(mid + 9); }
  const reps: number[] = [];
  let j = 0;
  for (const b of map.grid.bars) {
    while (j < notes.length && notes[j][0] < b.start) j++;
    let n = 0; const seen = new Set<number>();
    for (let q = j; q < notes.length && notes[q][0] < b.end; q++) { n++; seen.add(Math.round(notes[q][2])); }
    if (n >= 4) reps.push(n / seen.size);
  }
  const repeats = reps.length ? Math.round(percentile(reps, 0.5) * 100) / 100 : 0;
  return { lane, lo, hi, by: repeats >= BY_TIME ? "time" : "pitch", repeats };
}

/** How a part plays over bars [bar, bar + bars): by time where, over the bars it plays four notes and more in, it plays
 *  BY_TIME notes and more for each pitch (the median), else by pitch (and by pitch where it plays too little to say). */
export function partByIn(map: ReadableMap, reading: Reading, part: Part, bar: number, bars: number): "pitch" | "time" {
  const notes = notesOf(map, part.lane);
  const reps: number[] = [];
  for (let k = bar; k < bar + bars; k++) {
    const b = reading.bars[k];
    if (!b || b.i !== k) continue;
    let n = 0; const seen = new Set<number>();
    for (const x of notes) if (x[0] >= b.start && x[0] < b.end) { n++; seen.add(Math.round(x[2])); }
    if (n >= 4) reps.push(n / seen.size);
  }
  if (reps.length < 2) return "pitch";
  return percentile(reps, 0.5) >= BY_TIME ? "time" : "pitch";
}

const LINES = new WeakMap<object, Map<string, [number, number, number, number][]>>();
/** Whether a map's parts are played as they are heard (the motion pass's `heard`): said by `songOf` for the show
 *  being written, so every count taken on a part's line is taken on the line the rig will play. */
const HEARING = new WeakMap<object, boolean>();
/** ... and whether its guitar is played as picked (the motion pass's `picking`), said the same way. */
const PICKING = new WeakMap<object, boolean>();
/** A lane's line (reading/signal.ts `lineOf`: the notes that start together are one), read once a map; where the
 *  show is written with `heard`, without the notes written into another's sounding (`heardNotes`); and with
 *  `picking`, a picked bar of the guitar's a note an onset, a stack's lowest (`pickedNotes`). What a part is played
 *  from, and what its speed and its phrases are counted on; the reading's own detectors read the lane. */
export function lineNotes(map: ReadableMap, lane: string): [number, number, number, number][] {
  let byLane = LINES.get(map);
  if (!byLane) LINES.set(map, (byLane = new Map()));
  const heard = HEARING.get(map) === true, picking = PICKING.get(map) === true && PICKED_LANES.includes(lane);
  const key = `${lane}${picking ? "~picked" : ""}${heard ? "~heard" : ""}`;
  let line = byLane.get(key);
  if (!line) {
    const notes = picking ? pickedNotes(notesOf(map, lane), map.grid?.bars ?? []) : notesOf(map, lane);
    byLane.set(key, (line = heard ? heardNotes(lineOf(notes)) : lineOf(notes)));
  }
  return line;
}

/** Onsets a second from which a part is fast: its line is then played on one projector at a time (below it each note
 *  keeps its own beam across the row, as One's intro does at 3 a second, which the owner likes). */
export const FAST_LINE = 4;
/** ... and notes a second, every stacked one counted: a part of few onsets and thick chords is as busy to the eye,
 *  drawn note by note (Enter Sandman's cellos: 4 onsets a second and 18 notes), so it is played as its line too. */
export const FAST_NOTES = 8;
/** A fast note is at half when the next starts and at a quarter at the one after: its release is this many of the
 *  line's gaps (1 / ln 2), so a run is a line moving and not a blink (the stabs were lit 40 to 80 ms in One's solos). */
export const TRAIL_GAPS = 1.44;
/** The steps behind the newest that still glow where a fast part steps along a fan by time. */
export const TRAIL_STEPS = 2;
/** A bar shorter than this many seconds is too short a stay: a projector then plays two bars (One's solos run at
 *  224 bpm, a bar a second). */
export const SHORT_BAR = 1.2;
/** (the figures) beats a note is held before it opens the fan; it reaches the whole fan at twice that. */
export const SWELL_BEATS = 1;
/** (the figures) onsets a second from which a run by pitch is too fast to read note by note: it is drawn as one beam
 *  gliding on its contour (One's solos play 9 to 12 a second). */
export const GLIDE_LINE = 9;
/** ... the beam's place weighs the notes of about this many gaps of the line. */
export const GLIDE_GAPS = 2;
/** (the note patterns) a passage's line is a run where this share of its moves step and it is not chords, a trill where
 *  this share of its notes go back to the note before last (reading/playing.ts `playingIn`) */
export const PLAY_RUN = { steps: 0.6, back: 0.4 };

/** Is the part fast over bars [bar, bar + bars), and how is it then played? Fast is FAST_LINE onsets a second and more
 *  of its line, or FAST_NOTES notes a second and more (each the median over the bars it plays two and more in). Null
 *  where it is not, where it plays too little to say, and where the song is written without the line (Song.line).
 *  `always`: how it is played as a line there, fast or not. */
export function fastLine(map: ReadableMap, reading: Reading, song: Pick<Song, "line" | "tempo"> & { figures?: boolean; patterns?: boolean; moves?: MoveOpts }, part: Part, bar: number, bars: number, always = false): FastLine | null {
  if (!song.line) return null;
  const notes = lineNotes(map, part.lane), every = notesOf(map, part.lane);
  const rates: number[] = [], thick: number[] = [], reps: number[] = [], pitches: number[] = [], lens: number[] = [], counts: number[] = [];
  let beats = 0, secs = 0;
  for (let k = bar; k < bar + bars; k++) {
    const b = reading.bars[k];
    if (!b || b.i !== k || !(b.end > b.start)) continue;
    let n = 0; const seen = new Set<number>();
    for (const x of notes) if (x[0] >= b.start && x[0] < b.end) { n++; seen.add(Math.round(x[2])); pitches.push(x[2]); }
    if (n >= 2) rates.push(n / (b.end - b.start));
    if (n >= 4) reps.push(n / seen.size);
    let all = 0; for (const x of every) if (x[0] >= b.start && x[0] < b.end) all++;
    if (all >= 2) thick.push(all / (b.end - b.start));
    if (b.beats > 0) { beats += b.beats; secs += b.end - b.start; lens.push(b.end - b.start); counts.push(b.beats); }
  }
  if (!rates.length || !counts.length) return null;
  const rate = percentile(rates, 0.5);
  // (`always`: a solo is one projector's line whatever its speed, the rules' solo.figures)
  if (!always && rate < FAST_LINE && !(thick.length && percentile(thick, 0.5) >= FAST_NOTES)) return null;
  let lo = Math.round(percentile(pitches, 0.02)), hi = Math.round(percentile(pitches, 0.98));
  if (hi - lo < 12) { const mid = (lo + hi) / 2; lo = Math.round(mid - 6); hi = Math.round(mid + 6); }
  const perSec = secs > 0 ? beats / secs : song.tempo / 60;
  const fast: FastLine = {
    by: reps.length >= 2 && percentile(reps, 0.5) >= BY_TIME ? "time" : "pitch", lo, hi,
    release: Math.min(1, Math.max(0.3, Math.round(((TRAIL_GAPS * perSec) / rate) * 100) / 100)),
    step: Math.max(1, Math.round(percentile(counts, 0.5))) * (percentile(lens, 0.5) < SHORT_BAR ? 2 : 1),
    ...(moves(song, "contour") ? { contour: true } : {}),
  };
  // (the figures) a run faster than the eye reads note by note is one beam gliding on its contour, however the part
  // would otherwise be played (a trill is then a shimmer in place, where the beam stepping along the fan marched on
  // whatever the notes did); and by pitch a held note opens the fan
  if (song.figures) {
    if (rate >= GLIDE_LINE) { fast.by = "pitch"; fast.glide = Math.max(0.2, Math.round(((GLIDE_GAPS * perSec) / rate) * 100) / 100); }
    if (fast.by === "pitch") fast.swell = SWELL_BEATS;
  }
  // (the note patterns) how the part is playing here (reading/playing.ts): a run (a line, not chords, stepping in
  // PLAY_RUN.steps of its moves) or a trill (PLAY_RUN.back of its notes back and forth) is one beam gliding on its
  // contour from FAST_LINE onsets a second, where the fastest alone glided: a run reads as travel, a trill as a
  // shimmer in place. (A riff keeps its shape without help: the same notes light the same beams, and a fast part walks
  // the row a bar at a time)
  if (song.figures && song.patterns && !fast.glide && rate >= FAST_LINE) {
    const how = playingIn(map, reading, part.lane, bar, bars);
    const kind = how.back >= PLAY_RUN.back ? "trill" : how.kind !== "chords" && how.steps >= PLAY_RUN.steps ? "run" : null;
    if (kind) { fast.by = "pitch"; fast.glide = Math.max(0.2, Math.round(((GLIDE_GAPS * perSec) / rate) * 100) / 100); fast.swell = SWELL_BEATS; fast.playing = kind; }
  }
  return fast;
}

/** The mask of a fast part: its line (`line`: the rig folds the notes that start together) on each projector's own
 *  fan (`each`: the whole keyboard on one fan, where the row was one keyboard), two beams a note, each fading into
 *  the next; a part that cycles a few notes steps along the fan and back with the steps behind it still glowing. */
export function fastMask(lane: string, fast: FastLine): Record<string, unknown> {
  // (the motion pass, `contour`: the beam walks the way the tune goes, where it went along the fan and back)
  if (fast.by === "time" && fast.contour) return { pattern: "chase", follow: lane, contour: true, width: 1, depth: 1, line: true, trail: TRAIL_STEPS, release: fast.release };
  if (fast.by === "time") return { pattern: "chase", follow: lane, order: "mirrored", width: 1, depth: 1, line: true, trail: TRAIL_STEPS, release: fast.release };
  return { pattern: "keys", lane, lo: fast.lo, hi: fast.hi, release: fast.release, width: 2, each: true, line: true, ...(fast.swell ? { swell: fast.swell } : {}), ...(fast.glide ? { glide: fast.glide } : {}) };
}

/** The mask a look's keys play a part with (emit.ts writes it into the look; a passage that turns the role to the kick
 *  where the part only repeats puts it back with the same). */
export function lookKeysMask(song: Pick<Song, "cls" | "seed"> & { moves?: MoveOpts }, lookId: string, part: Part, by: "pitch" | "time", fast?: FastLine | null): Record<string, unknown> {
  return partMask({ ...part, by }, { release: song.cls === "still" ? 1.5 : song.cls === "slow" ? 0.6 : 0.5, order: (["linear", "inside-out", "mirrored"] as const)[hashKey(song.seed, `keys:${lookId}`) % 3], fast, contour: moves(song, "contour") });
}

/** (the motion pass, `voiceline`) The voice's own line, outside the vocal designs. It was a beam a note that came up
 *  on the note's start and faded, on a row laid out as one keyboard: measured over 24 songs on 2026-11-21, 18 % of
 *  the voice's pitch steps jumped to the row's other projector (the two on the high truss stand 14 m apart; 35 % in
 *  Sk8er Boi, 44 % in Losing My Religion), and for 26 % of the time a note was being sung its beam had already gone.
 *  The owner: "worth fixing". It is the ribbon's vocabulary on the voice's one mount, thin: the whole range on each
 *  projector's own fan (every projector shows the note, the tune rising to the audience's right on each), one beam
 *  held while the note is sung, sliding to the next note's place, a long note opening a little, and each new note a
 *  small lift (the transcribed voice seldom rests: the syllables are the rhythm).
 *    spread, beams  the fan each projector plays on (the keyboard formation's is 10 degrees: a tone would be a degree)
 *    slide          the seconds in which the beam covers about two thirds of the way to a new note
 *    release        the beats it takes to go out once the voice rests
 *    swell, reach   the beats a note is held before it opens, and how much of the fan it opens to each side
 *    lift           how far a held note settles under the level it came in at */
export const VOICE_LINE = { spread: 28, beams: 16, slide: 0.2, release: 1, swell: 2, reach: 0.15, lift: 0.3 };
export function voiceLineMask(song: Pick<Song, "tempo">, voice: Part): Record<string, unknown> {
  const glide = Math.min(1, Math.max(0.2, Math.round(((VOICE_LINE.slide * song.tempo) / 60) * 100) / 100));
  return { pattern: "keys", lane: voice.lane, lo: voice.lo, hi: voice.hi, each: true, line: true, sustain: true, release: VOICE_LINE.release, width: 1, glide, swell: VOICE_LINE.swell, reach: VOICE_LINE.reach, lift: VOICE_LINE.lift };
}

/** (the motion pass, `phrases`) A phrase of a part: where it starts (bars into the span, the beat in that bar to
 *  the quarter at or before its first note) and how many beats it runs. */
export interface PartPhrase { k: number; beat: number; beats: number }
/** What ends a phrase of a part: a gap between two of its line's notes of `rest` beats and `times` its usual gap
 *  (a breath); and no phrase under `min` beats or over the class's `max` (cut on a bar line: a line that never rests
 *  is handed on every two bars in the busy classes, every four in the quiet ones). */
export const PHRASE = { rest: 1, times: 2, min: 4, max: { quiet: 16, busy: 8 } };
/** A part's phrases over bars [bar, bar + bars) (the first from the span's downbeat). */
export function phrasesIn(map: ReadableMap, reading: Reading, part: Part, bar: number, bars: number, max: number): PartPhrase[] {
  // the span's bars in beats from its first downbeat
  const rows: { k: number; at: number; beats: number; start: number; end: number }[] = [];
  let total = 0;
  for (let k = 0; k < bars; k++) {
    const b = reading.bars[bar + k];
    const n = b && b.i === bar + k ? Math.max(1, b.beats) : 4;
    rows.push({ k, at: total, beats: n, start: b?.start ?? 0, end: b && b.i === bar + k && b.end > b.start ? b.end : 0 });
    total += n;
  }
  if (!rows.length) return [];
  const beatOf = (t: number): number | null => { for (const r of rows) if (r.end > r.start && t >= r.start && t < r.end) return r.at + ((t - r.start) / (r.end - r.start)) * r.beats; return null; };
  const ons: number[] = [];
  for (const n of lineNotes(map, part.lane)) { const x = beatOf(n[0]); if (x !== null) ons.push(x); }
  const gaps = ons.slice(1).map((x, i) => x - ons[i]);
  const usual = gaps.length ? percentile(gaps, 0.5) : 0;
  // the breaths: a phrase starts on the note after one (to the quarter beat at or before it)
  const cuts: number[] = [0];
  for (let i = 0; i < gaps.length; i++) if (gaps[i] >= PHRASE.rest && gaps[i] >= PHRASE.times * usual) cuts.push(Math.floor(ons[i + 1] * 4 + 1e-6) / 4);
  // no phrase under the least: a cut too soon after the one before is dropped, and one too near the end
  const kept: number[] = [0];
  for (const c of cuts.slice(1)) if (c - kept[kept.length - 1] >= PHRASE.min && total - c >= PHRASE.min) kept.push(c);
  // none over the most: cut on the bar lines inside it
  const out: number[] = [];
  kept.forEach((c, i) => {
    out.push(c);
    const end = kept[i + 1] ?? total;
    let from = c;
    for (const r of rows) { if (r.at <= c + 1e-6 || r.at >= end - 1e-6) continue; if (r.at - from >= max - 1e-6 && end - r.at >= PHRASE.min) { out.push(r.at); from = r.at; } }
  });
  return out.map((c, i) => {
    const r = [...rows].reverse().find((x) => x.at <= c + 1e-6) ?? rows[0];
    return { k: r.k, beat: Math.round((1 + c - r.at) * 100) / 100, beats: Math.round(((out[i + 1] ?? total) - c) * 100) / 100 };
  });
}
/** The member chases that keep a part's playing on one projector for a phrase and hand it to the neighbour at the
 *  next (the owner, 2026-11-21, of the playing changing projector on a count of beats: "sounds like something to
 *  fix, but will need my eyes to judge"): one chase a phrase, standing on its place of the walk along the row (the
 *  rig's `start`; its rate is too slow to step, whatever a look's growth makes of it). */
export function phraseChases(phrases: PartPhrase[], from: "left" | "right"): { k: number; beat: number; action: string; params: Record<string, unknown>; duration_beats: number }[] {
  return phrases.map((p, j) => ({ k: p.k, beat: p.beat, action: "chase", params: { rate: 1 / 1024, order: from === "right" ? "fro-and-to" : "to-and-fro", width: 1, depth: 1, start: j }, duration_beats: p.beats }));
}

/** The member chase of a fast part: one projector plays, and the playing walks the row a neighbour at a time, there
 *  and back, a `step` of beats on each (the owner, 2026-11-12: "i'm wondering if we had them play closer together"). */
export function walkChase(step: number, beats: number, from: "left" | "right"): { action: string; params: Record<string, unknown>; duration_beats: number } {
  return { action: "chase", params: { rate: 1 / step, order: from === "right" ? "fro-and-to" : "to-and-fro", width: 1, depth: 1 }, duration_beats: beats };
}

/** The member orders a part's stabs travel the stage in, by phrase (asymmetry as a sequence: docs/TASTE.md). */
export const STAB_ORDERS = ["left-right", "right-left", "sides", "left-right", "random"] as const;

/** How many of the part's notes fall in a beat over bars [bar, bar + bars) (the median over bars it plays in), rounded
 *  to the member chase's rate: one, two or four a beat. `line`: counted on the part's line, a chord one note, and
 *  rounded down, so the travel never outruns what is heard (without it a strummed chord of six counted as six, and
 *  three notes in two beats travelled at two a beat). */
export function partRateIn(map: ReadableMap, reading: Reading, part: Part, bar: number, bars: number, line = false): 1 | 2 | 4 {
  const notes = line ? lineNotes(map, part.lane) : notesOf(map, part.lane);
  const per: number[] = [];
  for (let k = bar; k < bar + bars; k++) {
    const b = reading.bars[k];
    if (!b || b.i !== k) continue;
    let n = 0; for (const x of notes) if (x[0] >= b.start && x[0] < b.end) n++;
    if (n >= 2) per.push(n / Math.max(1, b.beats));
  }
  const r = per.length ? percentile(per, 0.5) : 1;
  if (line) return r >= 4 ? 4 : r >= 2 ? 2 : 1;
  return r >= 3 ? 4 : r >= 1.4 ? 2 : 1;
}

/** The member chase that makes a part's notes single stabs moving round the stage (the owner, 2026-11-10: "single laser
 *  asymmetrical notes, just that it moves around the stage and could have a pattern that matches the beat"): one member
 *  of the pairs lit at a time, travelling in `order` at the part's note rate, the others dark. */
export function stabChase(rate: number, order: string, beats: number): { action: string; params: Record<string, unknown>; duration_beats: number } {
  return { action: "chase", params: { rate, order, width: 1, depth: 1, ...(order === "random" ? { seed: 11 } : {}) }, duration_beats: beats };
}

/** The mask that plays a part on a fan: by pitch (the keys: each note its own beam by its pitch, released after
 *  `release` beats) or by time (a beam stepping across the fan on each of the part's notes, the rest dark). */
export function partMask(part: Part, o: { release: number; width?: number; order?: string; sustain?: boolean; /** the part is fast here (fastLine): its line on one projector */ fast?: FastLine | null; /** (the motion pass) by time, the beam walks the tune's contour */ contour?: boolean }): Record<string, unknown> {
  if (o.fast && !o.sustain) return fastMask(part.lane, o.fast);
  // (the motion pass, `contour`: the beam goes the way the tune goes, on the part's line, a chord one step)
  if (part.by === "time" && o.contour) return { pattern: "chase", follow: part.lane, contour: true, line: true, width: o.width ?? 1, depth: 1 };
  // (the owner, 2026-11-10: "when doing things like playing notes, it should be possible to light up ONLY the one laser
  // of a fan": a note lights its beam and the rest of the fan is dark, depth 1; a fan of dim beams under a stepping one
  // is the backing's look, kept for it)
  if (part.by === "time") return { pattern: "chase", follow: part.lane, order: o.order ?? "linear", width: o.width ?? 1, depth: 1 };
  return { pattern: "keys", lane: part.lane, lo: part.lo, hi: part.hi, release: o.release, width: o.width ?? 1, ...(o.sustain ? { sustain: true } : {}) };
}

const HANDED = new WeakMap<object, Map<string, Part | null>>();
/** The lead a passage is written with (reading/handover.ts): the part the lead is handed to where half the passage's
 *  bars and more lie in a hand-over; else the song's (`undefined`: no hand-over there). The owner, 2026-11-21, of
 *  Becoming Insane's bars 50 to 55: "there's a lot going on in the melody that i think would be fun to capture". */
export function handedLead(map: ReadableMap, reading: Pick<Reading, "lead">, bar: number, bars: number): Part | undefined {
  for (const h of reading.lead.handovers ?? []) {
    const shared = Math.min(bar + bars - 1, h.bars[1]) - Math.max(bar, h.bars[0]) + 1;
    if (shared < bars / 2) continue;
    let byLane = HANDED.get(map);
    if (!byLane) HANDED.set(map, (byLane = new Map()));
    if (!byLane.has(h.lane)) byLane.set(h.lane, partOf(map, h.lane));
    return byLane.get(h.lane) ?? undefined;
  }
  return undefined;
}

/** The song as the library sees it. `cls` overrides the reading's class (a showcase); `seed` defaults to the track's
 *  own hash, as the generative wall's does. */
export function songOf(map: ReadableMap, reading: Reading, opts: { seed?: number; cls?: Cls; palette?: PaletteForce; cover?: boolean; line?: boolean; figures?: boolean; patterns?: boolean; moves?: MoveOpts } = {}): Song {
  const tags: Record<string, number> = {};
  for (const group of Object.values(map.character?.song_tags ?? {})) for (const [t, s] of group) tags[t] = s;
  const seed = opts.seed ?? trackSeed(map.track.source_sha256, map.track.slug);
  const cls = opts.cls ?? reading.energy.class;
  const lanes = new Set<string>();
  for (const [k, p] of Object.entries(map.parts ?? {})) if ((p.events?.length ?? 0) > 0 || (p.notes?.length ?? 0) > 0) lanes.add(k);
  HEARING.set(map, opts.line !== false && opts.figures !== false && opts.moves?.heard !== false);
  PICKING.set(map, opts.line !== false && opts.figures !== false && opts.moves?.picking !== false);
  return {
    slug: map.track.slug, tempo: reading.tempo, cls, seed, tags,
    palette: songPalette(tags, cls, seed, opts.palette),
    face: faceFor(tags),
    lead: partOf(map, reading.lead.lane),
    voice: partOf(map, reading.voice.lane),
    lanes,
    hasKit: reading.bars.some((b) => b.kit),
    cover: !!opts.cover,
    line: opts.line !== false,
    figures: opts.line !== false && opts.figures !== false,
    patterns: opts.line !== false && opts.figures !== false && opts.patterns !== false,
    moves: Object.fromEntries(MOVES.map((m) => [m, opts.line !== false && opts.figures !== false && opts.moves?.[m] !== false])),
  };
}
