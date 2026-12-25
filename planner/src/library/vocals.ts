// Vocal designs: a big picture in the lasers, made by several mounts at once, that follows the voice. The owner,
// 2026-11-15, on what the slow songs want: "on slow songs with heavy vocals, we should sometimes have a robust design
// in the lasers or something, that follows along with the vocals more than the wave or stabs now". Today the voice's
// melody is one beam a note on one spare mount at a fifth of the level (the stabs: treatments/layers.ts `layer.voice`)
// while the look's own lasers ripple to nothing in particular (the wave); the heads glide with the voice's pitch
// (rules/voice.ts) and nothing large in the lasers is shaped by it.
//
// Three designs, each written from the voice's own notes and breaths over a span of bars:
//
//   ribbon   the voice as a broad band of beams on every roof fan at once: its pitch places the band along each fan,
//            the band glides from note to note instead of jumping, and a held note opens the fan from it
//   bloom    each sung phrase one gesture on the mounts that face the house: one beam at its first note, a pair more
//            with each note up to the full fan at the phrase's highest, folding back to one beam at its last
//   halo     a ring of beams turning slowly that swells with every sung note, and is larger for a phrase where the
//            song is louder (the voice's own notes carry no loudness in the maps)
//
// There were four. The fourth, the tide (the whole ceiling of fans tilting with the melody, the fans opening on a
// phrase's held note), the owner kept with the others on the tour ("Keep all four") and then watched in shows through
// three cuts of its motion: "that just back and forth movement that is a little jerky because of how it stops moving
// on held notes"; of a smooth cut, "you can't really tell that it's following the vocals"; of one that went with the
// notes again, "that's better... but i'm thinking that maybe i just don't like tide as one of the designs for vocals.
// the others were better, so maybe we can just cut tide out". It is cut (2026-11-15); its last form is commit a52be34.
//
// A design's follows say `rest: false`: it is the voice's own, and rests when the voice rests (no stand-in plays it
// through the singer's rests, rules/rests.ts).
// Everything is the rig's existing vocabulary (rig/README.md): the `keys` mask's line, glide and swell; the `set`
// mask stepping on a lane's hits; a pulse that follows a lane; a ring. The tour (showcase.ts
// `vocalTourSheet`) shows each over sung bars; the rules place them on a quiet song's sung choruses (rules/vocals.ts),
// where a design takes the passage's lasers (`wearDesign`, below).
import type { Cls, Ctx, Fragment, Part, RoleLook, RoleRef } from "./types.ts";
import { LASER_ROLES, moves } from "./types.ts";
import { followLine } from "./follow.ts";
import { RESTED } from "./cast.ts";
import { LOOK_BY_ID } from "./looks.ts";
import { Frag } from "./treatments/kit.ts";
import { wallKey } from "./emit.ts";
import { notesOf, lineOf } from "../reading/signal.ts";

/** A sung note inside a span: its time, its place in beats from the span's first downbeat, its length in beats. */
export interface VoiceNote { t: number; end: number; pitch: number; vel: number; beat: number; beats: number }
/** A phrase: the notes between two breaths, and the beats of rest before it (Infinity for the span's first). */
export interface Phrase { notes: VoiceNote[]; rest: number }

/** A phrase ends at a breath: a rest of this many beats in the voice's line. The transcribed line seldom shows one (a
 *  note is written through to the next: of 280 rests in eighty bars of Someone Like You, 271 are under a quarter beat
 *  and nine are half a beat or more), so a phrase also ends where it would run past PHRASE_BEATS, counted from the
 *  span's first downbeat: four bars, a sung line of a ballad. */
export const BREATH = 0.5, PHRASE_BEATS = 16;

/** The beats from the span's first downbeat to time t (bars of any length; before the span negative, after it the
 *  span's whole length). */
export function beatsAt(ctx: Pick<Ctx, "reading" | "bar" | "bars">, t: number): number {
  let at = 0;
  for (let k = 0; k < ctx.bars; k++) {
    const b = ctx.reading.bars[ctx.bar + k];
    if (!b || b.i !== ctx.bar + k) { at += 4; continue; }
    const len = (b.end - b.start) / Math.max(1, b.beats);
    if (k === 0 && t < b.start) return (t - b.start) / len;
    if (t < b.end) return at + (t - b.start) / len;
    at += b.beats;
  }
  return at;
}

/** The bar and the beat (1-based, to the quarter beat at or before it) that lie `beats` from the span's first
 *  downbeat; held inside the span. */
export function placeOf(ctx: Pick<Ctx, "reading" | "bar" | "bars">, beats: number): { bar: number; beat: number } {
  let left = Math.max(0, Math.floor(beats * 4 + 1e-6) / 4);
  for (let k = 0; k < ctx.bars; k++) {
    const n = ctx.reading.bars[ctx.bar + k]?.beats ?? 4;
    if (left < n || k === ctx.bars - 1) return { bar: ctx.bar + k, beat: 1 + Math.min(left, n - 0.25) };
    left -= n;
  }
  return { bar: ctx.bar, beat: 1 };
}

/** The time the rig gives a bar and a beat (rig/src/cues.ts `timeAt`: between the map's own beats, which do not sit
 *  evenly in a bar); the reading's even beats where the map has no such bar. */
export function cueTime(ctx: Pick<Ctx, "reading" | "map">, bar: number, beat: number): number {
  const g = (ctx.map as { grid?: { bars?: { i: number; end: number; beats?: number[] }[] } }).grid?.bars?.find((x) => x.i === bar);
  const x = beat - 1, k = Math.floor(x);
  if (g?.beats && k >= 0 && k < g.beats.length) return g.beats[k] + (x - k) * ((k + 1 < g.beats.length ? g.beats[k + 1] : g.end) - g.beats[k]);
  const b = ctx.reading.bars[bar];
  return b ? b.start + x * ((b.end - b.start) / Math.max(1, b.beats)) : 0;
}
/** How long before a cue the rig begins to count a lane's hits for a mask that steps on them (rig/src/cues.ts). */
export const HIT_LEAD = 0.02;

/** The span's length in beats. */
export function spanBeats(ctx: Pick<Ctx, "reading" | "bar" | "bars">): number {
  let n = 0;
  for (let k = 0; k < ctx.bars; k++) n += ctx.reading.bars[ctx.bar + k]?.beats ?? 4;
  return n;
}

/** The voice's line inside the span: its notes that start there, those that start together counted as one (the
 *  rig's own reading of a lane's hits, which a mask that follows the lane steps on: rig/src/cues.ts `lineOf`). */
export function voiceNotes(ctx: Pick<Ctx, "reading" | "map" | "bar" | "bars">, voice: Part): VoiceNote[] {
  const first = ctx.reading.bars[ctx.bar], last = ctx.reading.bars[ctx.bar + ctx.bars - 1];
  if (!first || !last) return [];
  const out: VoiceNote[] = [];
  for (const [t, end, pitch, vel] of lineOf(notesOf(ctx.map, voice.lane))) {
    if (t < first.start) continue;
    if (t >= last.end) break;
    const beat = beatsAt(ctx, t);
    out.push({ t, end, pitch, vel, beat, beats: Math.max(0.05, beatsAt(ctx, Math.min(end, last.end)) - beat) });
  }
  return out;
}

/** The notes as phrases: a new one after every breath, and at every PHRASE_BEATS of the span. */
export function phrasesOf(notes: VoiceNote[]): Phrase[] {
  const out: Phrase[] = [];
  let prevEnd = -Infinity, unit = -1;
  for (const n of notes) {
    const rest = n.beat - prevEnd, u = Math.floor((n.beat + 1e-6) / PHRASE_BEATS);
    if (!out.length || rest >= BREATH || u !== unit) out.push({ notes: [n], rest: out.length ? Math.max(0, rest) : Infinity });
    else out[out.length - 1].notes.push(n);
    unit = u;
    prevEnd = Math.max(prevEnd, n.beat + n.beats);
  }
  return out;
}

/** The song's level (the reading's, 0..1) over the bars a phrase is sung in. */
export function levelOver(ctx: Pick<Ctx, "reading" | "bar" | "bars">, ph: Phrase): number {
  const a = placeOf(ctx, ph.notes[0].beat).bar, last = ph.notes[ph.notes.length - 1], z = placeOf(ctx, last.beat + last.beats).bar;
  let sum = 0, n = 0;
  for (let i = a; i <= z; i++) { const b = ctx.reading.bars[i]; if (b && b.i === i) { sum += b.level; n++; } }
  return n ? sum / n : 0;
}

/** The selections a phrase's notes step a fan through (the rig's `set` mask, `at` places with their mirror beams: 1
 *  the middle pair, 0 the outer): one pair at its first note, a pair more with each note up to all `pairs` at its
 *  highest, back to one at its last. */
export function bloomSteps(phrase: Phrase, pairs: number): number[][] {
  const n = phrase.notes.length;
  let peak = 0;
  phrase.notes.forEach((x, i) => { if (x.pitch > phrase.notes[peak].pitch) peak = i; });
  // (a phrase of one note or two has no way up and down: it opens half way)
  const open = (i: number) => (n < 3 ? 0.5 : i <= peak ? (peak === 0 ? 1 : i / peak) : (n - 1 - i) / Math.max(1, n - 1 - peak));
  return phrase.notes.map((_, i) => {
    const count = Math.max(1, Math.min(pairs, 1 + Math.round((pairs - 1) * open(i))));
    return Array.from({ length: count }, (_x, j) => Math.round((1 - j / Math.max(1, pairs - 1)) * 100) / 100);
  });
}
/** The steps as the mask is given them: the last selection again a few times, so a hit the rig counts that the
 *  line did not (a note inside the 40 ms that make two one) holds the phrase's last picture and does not start it
 *  over. */
export const BLOOM_HOLD = 4;
export const heldSteps = (steps: number[][]): number[][] => (steps.length ? [...steps, ...Array.from({ length: BLOOM_HOLD }, () => steps[steps.length - 1])] : steps);
/** A phrase's steps as the rig will count them from its cue at time `t0`. The rig steps on every hit of the lane from
 *  just before the cue: a hit there that is not the phrase's (a note begun a moment before the span, the last of the
 *  phrase before inside the same quarter beat) takes a step, so the first picture is given once more for each; and a
 *  note of the phrase the cue comes too late for (the map's beats do not sit evenly, the cue is placed on even ones)
 *  takes none, so its picture is left out. `line`: the lane's line, the hits the rig counts. */
export function countedSteps(phrase: Phrase, steps: number[][], line: readonly (readonly number[])[], t0: number): number[][] {
  if (!steps.length) return steps;
  const first = phrase.notes[0].t;
  const early = line.filter(([t]) => t >= t0 - HIT_LEAD && t < first - 1e-6).length;
  const missed = phrase.notes.filter((n) => n.t < t0 - HIT_LEAD).length;
  return [...Array.from({ length: early }, () => steps[0]), ...steps.slice(Math.min(missed, steps.length - 1))];
}

export const RIBBON = { spread: 44, width: 2, glide: 1, swell: 2, release: 1.5 };
/** `fadeIn`, `fadeOut` (the motion pass, `petals`): the beats a pair of beams takes to come up and to go out (the
 *  owner, 2026-11-21, of the pairs switching on and off with each note: "sounds worth a look"). */
export const BLOOM = { spread: 48, pairs: 6, fadeIn: 0.25, fadeOut: 1 };
/** `breath` (the motion pass, `breath`): the degrees the ring widens at the top of the voice's range and narrows at
 *  its bottom, on top of the phrase's size (the owner, 2026-11-21, of the ring turning and changing size at once:
 *  "the halo can be an exception to some rules"). */
export const HALO = { small: 8, large: 18, turn: 360 / 64, depth: 0.7, decay: 2, move: 2, clear: 4, breath: 4 };

export interface VocalDesign {
  id: string;
  classes: Cls[];
  /** the mounts, and how each stands in the look the passage wears (the rest of the lasers go dark for it) */
  roles: Partial<Record<RoleRef, Partial<RoleLook>>>;
  /** the level each mount is lit at (the design is the passage's picture, not a part under it) */
  levels: Partial<Record<RoleRef, number>>;
  /** what the transport says of it */
  label: string;
  /** written from the voice over the fragment's span */
  write(b: Frag, ctx: Ctx, voice: Part): void;
  note: string;
}

const mounts = (d: Pick<VocalDesign, "roles">) => Object.keys(d.roles) as RoleRef[];
/** The beats a design's mounts take to move from the look's pose into the design's as the span begins. */
export const SET_UP = 2;
/** Each mount as the span begins: its level and what plays on its beams from the downbeat (`light`: the mask), and
 *  its pose (`pose`: the spread, a ring, a turn) travelled to over the first SET_UP beats, since the look it wears has
 *  just aimed it and a second move on the same downbeat would be a jump. */
function setUp(b: Frag, ctx: Ctx, d: Pick<VocalDesign, "roles" | "levels">, light: Record<string, unknown>, pose: Record<string, unknown>, note: string): void {
  const at = placeOf(ctx, SET_UP);
  for (const role of mounts(d)) {
    b.cue({ bar: ctx.bar, beat: 1, roles: [role], action: "laser", params: { ripple: null, blade: 0, colour_rate: 0, ...light, intensity: d.levels[role] ?? 0.5 }, duration_beats: SET_UP, note });
    b.cue({ bar: at.bar, beat: at.beat, roles: [role], action: "laser", params: { ...pose, move_beats: SET_UP }, duration_beats: 0, note: `${note} (its pose, over the first ${SET_UP} beats)` });
  }
}

export const VOCAL_DESIGNS: VocalDesign[] = [
  {
    id: "ribbon", classes: ["still", "slow"], label: "the voice as a band gliding along every roof fan",
    roles: {
      "stage-lasers": { level: 0.5, job: "over-crowd", formation: ["fan"], slots: ["primary", "white"] },
      "house-lasers": { level: 0.5, job: "over-crowd", formation: ["fan"], slots: ["primary", "white"] },
      "rear-lasers": { level: 0.4, job: "over-crowd", formation: ["fan"], slots: ["secondary"] },
    },
    levels: { "stage-lasers": 0.6, "house-lasers": 0.55, "rear-lasers": 0.4 },
    write(b, ctx, voice) {
      setUp(b, ctx, this, { mask: { pattern: "keys", lane: voice.lane, lo: voice.lo, hi: voice.hi, each: true, line: true, sustain: true, release: RIBBON.release, width: RIBBON.width, glide: RIBBON.glide, swell: RIBBON.swell, rest: false } }, { spread: RIBBON.spread },
        "the ribbon: the voice as a band of beams on every roof fan, gliding from note to note, a held note opening the fan");
    },
    note: "the voice as a broad band of beams on every roof fan at once: its pitch places the band along each fan, it glides between notes, and a held note opens the fan from it",
  },
  {
    id: "bloom", classes: ["still", "slow"], label: "each phrase opens the fans a pair a note and folds them back",
    roles: {
      "centre-lasers": { level: 0.5, job: "over-crowd", formation: ["fan"], slots: ["white", "primary"] },
      "pillar-lasers": { level: 0.45, job: "over-crowd", formation: ["fan"], slots: ["primary"] },
      "stage-lasers": { level: 0.4, job: "over-crowd", formation: ["fan"], slots: ["secondary"] },
    },
    levels: { "centre-lasers": 0.6, "pillar-lasers": 0.5, "stage-lasers": 0.4 },
    write(b, ctx, voice) {
      const roles = mounts(this);
      setUp(b, ctx, this, { mask: { pattern: "set", at: [1], fold: true, depth: 1 } }, { spread: BLOOM.spread }, "the bloom: one beam of every fan, before the phrase");
      const line = lineOf(notesOf(ctx.map, voice.lane));
      for (const ph of phrasesOf(voiceNotes(ctx, voice))) {
        const at = placeOf(ctx, ph.notes[0].beat);
        const steps = countedSteps(ph, bloomSteps(ph, BLOOM.pairs), line, cueTime(ctx, at.bar, at.beat));
        b.cue({ bar: at.bar, beat: at.beat, roles, action: "laser", params: { mask: { pattern: "set", steps: heldSteps(steps), follow: voice.lane, fold: true, depth: 1, rest: false, ...(moves(ctx.song, "petals") ? { fade_in: BLOOM.fadeIn, fade_out: BLOOM.fadeOut } : {}) } }, duration_beats: 0, note: `the bloom: a phrase of ${ph.notes.length} notes opens the fans a pair a note to its highest and folds them back` });
      }
    },
    note: "each sung phrase one gesture on the mounts that face the house: one beam at its first note, a pair more with each note up to the full fan at its highest, folding back to one beam at its last",
  },
  {
    id: "halo", classes: ["still", "slow"], label: "a turning ring that swells with each sung note",
    roles: {
      "centre-lasers": { level: 0.5, job: "over-crowd", formation: ["fan"], slots: ["white", "secondary"] },
      "stage-lasers": { level: 0.45, job: "over-crowd", formation: ["fan"], slots: ["primary"] },
    },
    levels: { "centre-lasers": 0.65, "stage-lasers": 0.5 },
    write(b, ctx, voice) {
      const roles = mounts(this);
      const phrases = phrasesOf(voiceNotes(ctx, voice));
      // how loud each phrase is: the song's level over the bars it is sung in (the voice's own notes carry no
      // loudness: every velocity in the maps is 1)
      const loud = phrases.map((ph) => levelOver(ctx, ph));
      const lo = Math.min(...loud), hi = Math.max(...loud);
      const size = (i: number) => Math.round(HALO.small + (HALO.large - HALO.small) * (hi > lo ? (loud[i] - lo) / (hi - lo) : 0.5));
      setUp(b, ctx, this, { mask: "all" }, { ring: phrases.length ? size(0) : HALO.small, spread: 0, roll_rate: HALO.turn }, "the halo: a ring of beams, turning slowly");
      b.cue({ bar: ctx.bar, beat: 1, roles, action: "pulse", params: { follow: voice.lane, depth: HALO.depth, decay: HALO.decay, rest: false }, duration_beats: spanBeats(ctx), note: "the halo swells with every sung note" });
      // the ring's size for each phrase, by how loud the song is in it: travelled to over the two beats before it
      // (and none in the span's last bar: what follows needs the time to take the mounts to its own pose)
      const total = spanBeats(ctx) - HALO.clear;
      // (the motion pass, `breath`) the ring breathes with the tune: wider as it climbs, narrower as it falls, on the
      // follower's travel (no jolt, and with the notes); from the pose's arrival, and back to the phrase's own size
      // over the beats before the span's last bar
      if (moves(ctx.song, "breath") && total - SET_UP >= 8) {
        const points = followLine(ctx, voice).filter(([beat]) => beat >= SET_UP && beat <= total).map(([beat, y]) => [Math.round((beat - SET_UP) * 100) / 100, Math.round(y * HALO.breath * Math.min(1, (beat - SET_UP) / HALO.move, (total - beat) / HALO.clear) * 100) / 100] as [number, number]);
        const at = placeOf(ctx, SET_UP);
        if (points.length >= 2) b.cue({ bar: at.bar, beat: at.beat, roles, action: "shape", params: { kind: "path", channel: "ring", points }, duration_beats: total - SET_UP, note: "the halo breathes with the tune: wider as it climbs, narrower as it falls" });
      }
      let was = phrases.length ? size(0) : HALO.small;
      phrases.forEach((ph, i) => {
        const start = ph.notes[0].beat;
        if (i === 0 || start < SET_UP + HALO.move || start > total || size(i) === was) return;
        const at = placeOf(ctx, start);
        b.cue({ bar: at.bar, beat: at.beat, roles, action: "laser", params: { ring: size(i), move_beats: HALO.move }, duration_beats: 0, note: `the halo: ${size(i)} degrees for this phrase, by how loud the song is in it` });
        was = size(i);
      });
    },
    note: "a ring of beams turning slowly that swells with every sung note, and is larger where the song is louder",
  },
];

export const VOCAL_DESIGN_BY_ID: Record<string, VocalDesign> = Object.fromEntries(VOCAL_DESIGNS.map((d) => [d.id, d]));

// A design takes a passage's lasers. It is the passage's picture in the lasers, not a part under the look's own: its
// mounts stand as the design says on every projector, every other laser is dark, and nothing the passage or its
// layers wrote for a laser plays under it (a look's part walking its row one projector at a time, the lead's keys, a
// laser routine). On the tour the owner watched on 2026-11-15 the look's own walk was left running on the stage's row
// under all four, so that row showed each design on one of its five projectors at a time; a design owns its mounts
// since, in a generated show and on the tour alike.

/** The bars a section must have for a design to be written over it: its set-up takes two beats, its phrases are four
 *  bars. */
export const MIN_SPAN = 4;
const laserRef = (ref: string) => ref === "@lasers" || (LASER_ROLES as readonly string[]).includes(ref.split(/[#:]/)[0]);
/** A role's standing with nothing of the look under it left: an override is merged onto the look's own role, which
 *  would keep what the override does not name (the part the look plays on the mount, the growth it enters at, its
 *  lean). */
const BARE: Partial<RoleLook> = { job: undefined, fan: undefined, zoom: undefined, slot: undefined, slots: undefined, from: undefined, formation: undefined, keys: undefined, alt: undefined, tilt: undefined, profile: undefined, tiltFan: undefined, tiltProfile: undefined };

/** Whether a design can be worn over a passage as it is written: every section long enough for it, none that
 *  already shows a big design of the laser library (its label names it: `design orbit @85`), and no look that names
 *  the lasers as one group (a blackout's: the group and the mounts would be set against each other). */
export function wearable(f: Pick<Fragment, "sections" | "looks">): boolean {
  if (!f.sections.length || f.sections.some((s) => s.bars < MIN_SPAN || /\bdesign [a-z-]+(?: back)? @/.test(s.label))) return false;
  return !Object.values(f.looks).some((use) => Object.keys(LOOK_BY_ID[use.look]?.roles ?? {}).some((ref) => ref.startsWith("@") && laserRef(ref)));
}

/** Wear a design over a written passage (`passage`: its own fragment; `layers`: its layers' fragments, written
 *  after it): the lasers in its looks become the design's, what was written for a laser is taken out (a dip stays: it
 *  takes down whatever is lit and gives it back), and the design is written from the voice over each section. The
 *  passage and its layers are written first as they would be without the design and nothing but their lasers is
 *  touched: the heads, the wall and the singer's light are the passage's own (each look's use is held to what it was
 *  to the wall, `wallAs`, so the wall wears the picture it would have had). */
export function wearDesign(passage: Fragment, layers: Fragment[], ctx: Ctx, d: VocalDesign, voice: Part): void {
  const own: Partial<Record<RoleRef, Partial<RoleLook>>> = {};
  for (const r of LASER_ROLES) if (!(RESTED as readonly string[]).includes(r)) own[r] = { ...BARE, level: 0 };
  for (const [ref, rl] of Object.entries(d.roles) as [RoleRef, Partial<RoleLook>][]) own[ref] = { ...BARE, ...rl };
  for (const use of Object.values(passage.looks)) {
    use.wallAs ??= wallKey(use);
    const kept = Object.fromEntries(Object.entries(use.roles ?? {}).filter(([ref]) => !laserRef(ref)));
    use.roles = { ...kept, ...own };
    // (no laser enters later: the design is there from the passage's first beat)
    if (use.enter) { for (const ref of Object.keys(use.enter)) if (laserRef(ref)) delete use.enter[ref as RoleRef]; if (!Object.keys(use.enter).length) delete use.enter; }
  }
  for (const s of passage.sections) for (const ref of Object.keys(s.programmes)) if (laserRef(ref)) delete s.programmes[ref as RoleRef];
  for (const f of [passage, ...layers]) {
    f.cues = f.cues.flatMap((c) => {
      if (!Array.isArray(c.roles) || c.action === "dip") return [c];
      const roles = c.roles.filter((r) => !laserRef(r));
      return roles.length === c.roles.length ? [c] : roles.length ? [{ ...c, roles }] : [];
    });
    if (f.lookRoles) for (const ref of Object.keys(f.lookRoles)) if (laserRef(ref)) delete f.lookRoles[ref as RoleRef];
    // (a shot asked for a laser routine that is gone: the camera frames the design by what carries the section)
    delete f.shots;
  }
  for (const s of passage.sections) {
    const span: Ctx = { ...ctx, bar: s.bar, bars: s.bars };
    const b = new Frag(span, passage.treatment);
    d.write(b, span, voice);
    passage.cues.push(...b.done().cues);
    s.label += ` - ${designTag(d, s.bar)}`;
  }
}
/** What a section's label says of the design it wears (the transport shows it; the judges find the design by it). */
export const designTag = (d: Pick<VocalDesign, "id" | "label">, bar: number) => `vocal design ${d.id} @${bar}: ${d.label}`;
/** The design a section's label names, if any. */
export const designIn = (label: string | undefined): string | undefined => /\bvocal design ([a-z]+) @-?\d+/.exec(label ?? "")?.[1];
