// The cue sheet and its execution model.
//
// A cue is { bar, beat, fixtures, action, params, duration_beats, easing } keyed to a beat grid: the song map's
// own bars (maps/<slug>.json, the planner's sheets) or the pilot-grid fixture the hand-written sheets were keyed
// to (src/data/one.grid.json). Mechanical actions (aim, zoom, laser pan/tilt/spread, camera creep) ARRIVE on
// their beat: the move starts duration_beats earlier, and if the class slew limit needs longer than that, the
// start is pulled earlier still ("inertia extends durations; it never delays an arrival"). Electronic actions
// (intensity, colour, pulse, accent, texture, wall, haze, camera cut) FIRE on their beat and fade over
// duration_beats (0 = snap).
//
// Fixtures are named by the planner's roles (the scene's `roles` block maps them to clusters), by cluster (the
// scene file's names; `lane:` is the spike's word for the same thing) or by class, and every name is bound
// against the loaded scene before the show is built (bindSheet): an unknown name is an error listing the scene's
// roles and clusters. An `aim`/`laser` cue may ask for a `job` instead of pan/tilt (rig/scenes/README.md, "Jobs");
// the rig resolves it per pair against the cluster's aim family.
import {
  PAIRS, LANE_PAIRS, CLUSTERS, ROLE_MAP, SLEW, RIG, FIXTURE_CLASSES, JOBS, JOB_FAMILIES, CAMERA_PRESETS, SELECTOR_GROUPS, SELECTOR_FORMS, LASER_MAX_BEAMS,
  jobAim, jobOf, focusPoints, resolveSelector, selectPairs, UnknownFixtureError, cameraPlace,
  type PairDef, type Job, type JobName, type CameraPreset,
  fanWeight, tiltWeight, FAN_PROFILES, TILT_PROFILES, type AimShape, type FanProfile, type TiltProfile,
} from "./rig";
import { CHASE_ORDERS, chaseSteps, fanChaseSteps, chaseLit, memberChaseSteps, isMemberOrder, shapeWave, shapePeakSpeed, seededShuffle, hsv, type ChaseOrder, type ShapeWave } from "./patterns";
import { WALL_PROGRAMMES, type WallProgramme, type WallProgrammeName } from "./wall";
import { expandSections, type SheetWithLooks } from "./looks";
import { carryKit, type CarryMap } from "../../planner/src/kit-carry.ts";
import { heardNotes, pickedNotes, PICKED_LANES } from "../../planner/src/reading/signal.ts";
import type { Band } from "../../planner/src/rules/band.ts";
import type { BandLight as BandLightSheet } from "../../planner/src/rules/band-light.ts";
import type { CrowdSheet } from "../../planner/src/rules/crowd.ts";
import { Calls } from "./crowd";
import type { SheetDrums } from "../../planner/src/rules/drums.ts";
import { stageSet } from "./stage";
import { closeCameras } from "./band-cameras";

export { CAMERA_PRESETS, selectPairs, resolveSelector, UnknownFixtureError };
export type { CameraPreset };

export type Easing = "linear" | "inout" | "in" | "out";
export interface Cue {
  bar: number;
  beat: number;                 // 1-based, fractional allowed (1.5 = the "and" of 1)
  fixtures: string[];
  action: string;
  params: Record<string, unknown>;
  duration_beats?: number;
  easing?: Easing;
  note?: string;
  layer?: string;               // the planner layer that wrote it (structure, pulse, camera); informational
}
export interface HazeNoiseLook { amount?: number; scale?: number; wind?: [number, number, number] }
export interface CueSheet {
  track: string;
  /** the grid the sheet is keyed to: `maps/<slug>.json` (a schema 1.0 map) or `one.medium` (the pilot fixture) */
  map: string;
  bars: [number, number];       // the window (inclusive bar indices): the loop range's default
  /** `dissolve`: the seconds every camera cut in the sheet crossfades over unless the cut gives its own (0: a jump) */
  look?: { haze?: number; haze_noise?: HazeNoiseLook; bloom?: number; exposure?: number; power?: number; laser_power?: number; phase_g?: number; dissolve?: number };
  cues: Cue[];
  /** the planner keeps the camera track apart from the fixture cues; the rig plays both */
  camera?: Cue[];
  schema_version?: string;
  planner?: { name: string; version: string; seed: number };
  /** the scene the sheet is written for (rig/scenes/<name>.json): the page's scene when the URL gives none */
  scene?: string;
  /** the rig's show version the sheet was made and judged for (src/shows.ts): the show picker lists the current ones */
  show_version?: number;
  /** the sheet's own beat grid where the map's is wrong (`regrid`): the sheet's bars are this grid's */
  grid?: SheetGrid;
  /** how each pitched lane is playing, a letter a bar from bar `from` (the planner's reading, planner/src/reading/
   *  playing.ts: a arpeggio, r run, c chords, t trill, l a line, "." too little to say): a keys mask's notes struck in
   *  an arpeggio's bar ring on as strings (RING) */
  playing?: Record<string, { from: number; kinds: string }>;
  /** the band on the stage (planner/src/rules/band.ts): who plays, the gear's class, a DJ booth, the drums' riser; the
   *  rig draws its set (src/stage.ts) */
  band?: Band;
  /** the band's follow spots, passage by passage (planner/src/rules/band-light.ts): their level, colour and accents,
   *  and the breaths they dip in; without it the rig drives them as it did (src/band-spots.ts) */
  band_light?: BandLightSheet;
  /** the crowd's energy, passage by passage (planner/src/rules/crowd.ts; crowdShowOf) */
  crowd?: CrowdSheet;
  /** where the toms carry the groove (planner/src/rules/drums.ts): the rig makes the lanes its follows name from it
   *  (`drumLanes`) */
  drums?: SheetDrums;
}
export type { BandLightSheet, SheetDrums, CrowdSheet };
export interface GridBar { i: number; start: number; end: number; beats: number[]; n_beats: number; tempo_bpm?: number | null }
/** The hits of a lane of the map ([time, velocity], sorted), for pulses and accents that `follow` a player: a kit
 *  lane's events (kick, snare, ...) or a pitched lane's note onsets (piano, vocals, other, ...; a chord is one hit). */
export type LaneHits = [number, number][];
/** The notes of a pitched lane: [onset, end, pitch (MIDI), velocity], sorted by onset (a laser `keys` mask plays them
 *  by pitch; the wall's `roll` draws them). */
export type LaneNotes = [number, number, number, number][];
/** Notes that start within this many seconds of each other are one event to the ear (a chord, a strum, a harmonic's
 *  double); the planner reads a part's line with the same window (planner/src/reading/signal.ts). */
export const LINE_WINDOW = 0.04;
/** A lane's line: the notes that start together (within `window` of the first of them) are one note, the highest, as
 *  loud as the loudest and as long as the longest. Sultans of Swing's guitar holds 26 to 32 notes a second through its
 *  solos and about 5 onsets: played note by note, every heard note was five flashes. `notes` sorted by onset. */
export function lineOf(notes: readonly (readonly [number, number, number, number])[], window = LINE_WINDOW): LaneNotes {
  const out: LaneNotes = [];
  for (const n of notes) {
    const last = out[out.length - 1];
    if (last && n[0] - last[0] < window) { if (n[2] > last[2]) last[2] = n[2]; if (n[1] > last[1]) last[1] = n[1]; if (n[3] > last[3]) last[3] = n[3]; }
    else out.push([n[0], n[1], n[2], n[3]]);
  }
  return out;
}
export interface GridData {
  bars: GridBar[];
  kick?: LaneHits; snare?: LaneHits;
  /** every lane the map carries hits for, by the part's name */
  lanes?: Record<string, LaneHits>;
  /** the pitched lanes' notes, by the part's name */
  notes?: Record<string, LaneNotes>;
  source?: string;
  /** the track's length in seconds (the map's `track.duration_s`) where it runs at least a second past the last bar:
   *  a sheet that runs to the grid's last bar plays on to here, so a ring-out past the last beat is heard out */
  end?: number;
  /** the track's length in seconds (the map's `track.duration_s`), for a sheet's own grid to place its ring-out */
  duration?: number;
}

/** The beat grid of a schema 1.0 song map: its bars that have beats, in time order. The planner's sheets are keyed
 *  to these bar indices, so a sheet and the grid agree by construction. The lanes are read with the kit carried
 *  through the gaps the analysis left (planner/src/kit-carry.ts), as the planner reads them; `carry: false` reads
 *  them as the analysis left them. */
export function gridFromMap(raw: { grid: { bars: GridBar[] }; parts?: Record<string, { events?: unknown; notes?: unknown }>; track?: { duration_s?: number } }, source?: string, opts: { carry?: boolean } = {}): GridData {
  const map = opts.carry === false ? raw : (carryKit(raw as unknown as CarryMap) as unknown as typeof raw);
  const bars = map.grid.bars.filter((b) => Array.isArray(b.beats) && b.beats.length > 0).map((b) => ({ i: b.i, start: b.start, end: b.end, beats: b.beats, n_beats: b.n_beats ?? b.beats.length, tempo_bpm: b.tempo_bpm ?? null }));
  if (!bars.length) throw new Error("the map has no bar with beats");
  // every lane's hits ride along, for pulses and accents that follow a player rather than the grid: a kit lane's
  // events are [time, velocity]; a pitched lane's notes are [start, end, pitch, velocity] and a note's onset is its
  // hit, the notes of one chord (onsets within 30 ms) folded into one hit at the loudest velocity, so a six-note
  // chord is one event rather than six accents (Someone Like You: the piano and the voice are the drummer there)
  const lanes: Record<string, LaneHits> = {};
  const notes: Record<string, LaneNotes> = {};
  for (const [name, part] of Object.entries(map.parts ?? {})) {
    let hits: LaneHits = [];
    if (Array.isArray(part?.events)) {
      hits = (part.events as unknown[]).filter((e): e is [number, number] => Array.isArray(e) && typeof e[0] === "number").map((e) => [e[0], typeof e[1] === "number" ? e[1] : 1] as [number, number]).sort((a, b) => a[0] - b[0]);
    } else if (Array.isArray(part?.notes)) {
      const list = (part.notes as unknown[]).filter((n): n is number[] => Array.isArray(n) && typeof n[0] === "number" && typeof n[2] === "number");
      notes[name] = list.map((n) => [n[0], typeof n[1] === "number" ? n[1] : n[0], n[2], typeof n[3] === "number" ? n[3] : 1] as [number, number, number, number]).sort((a, b) => a[0] - b[0]);
      const onsets = list.map((n) => [n[0], typeof n[3] === "number" ? n[3] : 1] as [number, number]).sort((a, b) => a[0] - b[0]);
      for (const h of onsets) { const last = hits[hits.length - 1]; if (last && h[0] - last[0] < 0.03) last[1] = Math.max(last[1], h[1]); else hits.push([h[0], h[1]]); }
    } else continue;
    if (hits.length) lanes[name] = hits;
  }
  // the ring-out: only where the track runs on for at least a second past the last bar (a grid that ends on the
  // track's last sample is not extended, so the older sheets' windows are unchanged)
  const end = typeof map.track?.duration_s === "number" && map.track.duration_s > bars[bars.length - 1].end + 1 ? map.track.duration_s : undefined;
  const duration = typeof map.track?.duration_s === "number" ? map.track.duration_s : undefined;
  return { bars, source, kick: lanes.kick, snare: lanes.snare, lanes, notes, end, duration };
}

/** A sheet's own beat grid, for a song whose map's grid is wrong where the sheet needs it (Sandstorm, 2026-11-08: the
 *  map reads the riff-only intro at 99-550 bpm and the kick-less breakdown in three-beat bars, while the record runs
 *  at a steady 136.06 bpm with one splice of the radio edit). The bars run at `bpm` from each anchor, `beats` to the
 *  bar (4), until the next anchor, which sets its bar's start outright: the bar before it keeps its beats, spread
 *  evenly over whatever length that leaves (a five-beat bar at a splice is an anchor with `beats: 5` and the next
 *  anchor). The sheet's bar indices are this grid's; the map's lanes (seconds) are kept as they are. */
export interface SheetGrid { bpm: number; anchors: { bar: number; t: number; beats?: number }[]; last_bar: number; note?: string }

export function regrid(grid: GridData, spec: SheetGrid): GridData {
  const anchors = [...(spec.anchors ?? [])].sort((a, b) => a.bar - b.bar);
  if (!anchors.length) throw new Error("the sheet's grid has no anchors");
  if (!(spec.bpm > 0)) throw new Error("the sheet's grid needs a bpm");
  const beat = 60 / spec.bpm;
  const startOf = (n: number): number => {
    let a = anchors[0];
    for (const x of anchors) if (x.bar <= n) a = x;
    return a.t + (n - a.bar) * (a.beats ?? 4) * beat;
  };
  const beatsOf = (n: number): number => { let a = anchors[0]; for (const x of anchors) if (x.bar <= n) a = x; return Math.max(1, Math.round(a.beats ?? 4)); };
  const bars: GridBar[] = [];
  for (let n = anchors[0].bar; n <= spec.last_bar; n++) {
    const start = startOf(n), next = anchors.find((x) => x.bar === n + 1);
    const nb = beatsOf(n);
    const end = next ? next.t : start + nb * beat;
    if (!(end > start)) throw new Error(`the sheet's grid: bar ${n} ends before it starts (${start.toFixed(3)} -> ${end.toFixed(3)} s)`);
    bars.push({ i: n, start, end, beats: Array.from({ length: nb }, (_, k) => start + (k * (end - start)) / nb), n_beats: nb, tempo_bpm: (60 * nb) / (end - start) });
  }
  const lastEnd = bars[bars.length - 1].end;
  const end = grid.duration !== undefined && grid.duration > lastEnd + 1 ? grid.duration : undefined;
  return { ...grid, bars, end, source: `${grid.source ?? "map"} (the sheet's grid: ${spec.bpm} bpm, ${anchors.length} anchors)` };
}

/** Lead-in bars before a map's grid, for a sheet whose window starts below the grid's first bar (Children: the beat
 *  tracker finds no beat before 29.8 s, the beatless opening, and a show must still play it; 2026-11-08). The grid is
 *  extended backward from its first bar at that bar's beat length, four beats a bar counted back from it and numbered
 *  -1, -2, ..., the earliest bar keeping only the beats that start at or after the track's start (0 s), so it may be
 *  shorter. Bars are added only down to `firstBar`; a sheet that starts on the grid gets the grid unchanged. */
export function withLeadIn(bars: GridBar[], firstBar: number): GridBar[] {
  const first = bars[0];
  if (!first || firstBar >= first.i) return bars;
  const beat = (first.end - first.start) / Math.max(1, first.beats.length);
  const lead: GridBar[] = [];
  let end = first.start;
  for (let i = first.i - 1; i >= firstBar && end - beat >= -1e-9; i--) {
    const beats: number[] = [];
    for (let k = 4; k >= 1; k--) { const t = end - k * beat; if (t >= -1e-9) beats.push(Math.max(0, t)); }
    lead.unshift({ i, start: beats[0], end, beats, n_beats: beats.length, tempo_bpm: 60 / beat });
    end = beats[0];
  }
  return [...lead, ...bars];
}

/** How many hits of a lane fall in [t0, t1] (binary search on the sorted lane). */
export function hitsBetween(events: readonly [number, number][], t0: number, t1: number): number {
  const first = (x: number) => { let lo = 0, hi = events.length; while (lo < hi) { const m = (lo + hi) >> 1; if (events[m][0] < x) lo = m + 1; else hi = m; } return lo; };
  return Math.max(0, first(t1 + 1e-9) - first(t0));
}

/** The index of the first hit of a lane at or after t (the lane's length where there is none), by binary search. */
export function firstHitAt(events: readonly [number, number][], t: number): number {
  let lo = 0, hi = events.length;
  while (lo < hi) { const m = (lo + hi) >> 1; if (events[m][0] < t) lo = m + 1; else hi = m; }
  return lo;
}
/** The last hit of a lane at or before t (null before the first), by binary search. */
export function lastHit(events: readonly [number, number][], t: number): [number, number] | null {
  let lo = 0, hi = events.length - 1, found = -1;
  while (lo <= hi) { const m = (lo + hi) >> 1; if (events[m][0] <= t) { found = m; lo = m + 1; } else hi = m - 1; }
  return found >= 0 ? events[found] : null;
}
/** The hits of a lane in [t0, t1). */
export function hitsIn(events: readonly [number, number][], t0: number, t1: number): [number, number][] {
  return events.filter((e) => e[0] >= t0 && e[0] < t1);
}

// ---------------------------------------------------------------------------------------------------------
// Beat grid: a continuous beat coordinate over the window, piecewise linear between the map's beat times.

export class BeatGrid {
  private times: number[] = [];       // beat boundary times, last entry = end of the last bar
  private byIndex = new Map<number, GridBar>();
  private starts: number[] = [];      // bar start times, for locate()
  constructor(public bars: GridBar[]) {
    for (const b of bars) {
      this.byIndex.set(b.i, b);
      this.starts.push(b.start);
      for (const t of b.beats) this.times.push(t);
    }
    this.times.push(bars[bars.length - 1].end);
  }
  bar(i: number): GridBar {
    const b = this.byIndex.get(i);
    if (!b) throw new Error(`cue sheet refers to bar ${i}, outside the grid (bars ${this.bars[0].i}-${this.bars[this.bars.length - 1].i})`);
    return b;
  }
  has(i: number): boolean { return this.byIndex.has(i); }
  /** Absolute time of (bar, beat), beat 1-based and fractional. */
  timeAt(bar: number, beat: number): number {
    const b = this.bar(bar);
    const x = beat - 1;
    const k = Math.floor(x);
    const frac = x - k;
    if (k < 0 || k >= b.beats.length) throw new Error(`bar ${bar} has ${b.beats.length} beats, cue asked for beat ${beat}`);
    const t0 = b.beats[k];
    const t1 = k + 1 < b.beats.length ? b.beats[k + 1] : b.end;
    return t0 + frac * (t1 - t0);
  }
  /** Continuous beat coordinate of a time (beats since the window start). */
  beatOf(t: number): number {
    const T = this.times;
    const last = T.length - 1;
    if (t <= T[0]) return (t - T[0]) / (T[1] - T[0]);
    if (t >= T[last]) return last - 1 + (t - T[last - 1]) / (T[last] - T[last - 1]);
    let lo = 0, hi = last;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (T[m] <= t) lo = m; else hi = m; }
    return lo + (t - T[lo]) / (T[lo + 1] - T[lo]);
  }
  timeOfBeat(b: number): number {
    const T = this.times;
    const last = T.length - 1;
    if (b <= 0) return T[0] + b * (T[1] - T[0]);
    if (b >= last) return T[last] + (b - last) * (T[last] - T[last - 1]);
    const k = Math.floor(b);
    return T[k] + (b - k) * (T[k + 1] - T[k]);
  }
  /** Move a time by a number of beats along the grid. */
  walk(t: number, deltaBeats: number): number { return this.timeOfBeat(this.beatOf(t) + deltaBeats); }
  /** Which bar/beat a time falls in (for display and for the pulse phase). */
  locate(t: number): { bar: GridBar | null; beat: number; beatFrac: number } {
    const S = this.starts;
    if (!S.length || t < S[0]) return { bar: null, beat: 0, beatFrac: 0 };
    let lo = 0, hi = S.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (S[m] <= t) lo = m; else hi = m; }
    const b = S[hi] <= t ? this.bars[hi] : this.bars[lo];
    if (t >= b.end) return { bar: null, beat: 0, beatFrac: 0 };
    let k = b.beats.length - 1;
    while (k > 0 && b.beats[k] > t) k--;
    const t0 = b.beats[k];
    const t1 = k + 1 < b.beats.length ? b.beats[k + 1] : b.end;
    return { bar: b, beat: k + 1, beatFrac: (t - t0) / (t1 - t0) };
  }
}

// ---------------------------------------------------------------------------------------------------------
// Tracks: piecewise segments with monotonic easings (no overshoot, by construction).

export function ease(kind: Easing, x: number): number {
  x = x < 0 ? 0 : x > 1 ? 1 : x;
  switch (kind) {
    case "linear": return x;
    case "in": return x * x * x;
    case "out": return 1 - Math.pow(1 - x, 3);
    default: return 0.5 - 0.5 * Math.cos(Math.PI * x);   // inout: zero velocity at both ends
  }
}

interface Seg<T> { t0: number; t1: number; v0: T; v1: T; easing: Easing }

abstract class Track<T> {
  protected segs: Seg<T>[] = [];
  constructor(public initial: T) {}
  protected abstract lerp(a: T, b: T, x: number): T;
  valueAt(t: number): T {
    const segs = this.segs;
    let lo = -1;
    for (let i = segs.length - 1; i >= 0; i--) { if (segs[i].t0 <= t) { lo = i; break; } }
    if (lo < 0) return this.initial;
    const s = segs[lo];
    if (t >= s.t1 || s.t1 <= s.t0) return s.v1;
    return this.lerp(s.v0, s.v1, ease(s.easing, (t - s.t0) / (s.t1 - s.t0)));
  }
  lastArrival(): number { return this.segs.length ? this.segs[this.segs.length - 1].t1 : -Infinity; }
  lastTarget(): T { return this.segs.length ? this.segs[this.segs.length - 1].v1 : this.initial; }
  /** The scheduled segments, in start order (read-only: the blinder job reads the camera's). */
  segments(): readonly Readonly<Seg<T>>[] { return this.segs; }
  /** Whether anything has been scheduled yet (a preset may still set the initial value). */
  untouched(): boolean { return this.segs.length === 0; }
  /** Electronic: starts at t0, reaches the target at t0 + dur. */
  addStart(t0: number, target: T, dur: number, easing: Easing = "linear"): void {
    const v0 = this.valueAt(t0);
    this.segs.push({ t0, t1: t0 + Math.max(0, dur), v0, v1: target, easing });
    this.segs.sort((a, b) => a.t0 - b.t0);
  }
  /** Mechanical: arrives at tArrive; starts max(dur, minDur) earlier; never earlier than the previous arrival. */
  addArrival(tArrive: number, target: T, dur: number, minDur: number, easing: Easing, warn: (m: string) => void, label: string): void {
    const wanted = Math.max(dur, minDur);
    let t0 = tArrive - wanted;
    const prev = this.lastArrival();
    // a start on the previous arrival is allowed (a creep that leaves the moment its cut lands); the microsecond
    // covers the beat grid's round trip from a duration in beats back to a time
    if (t0 < prev - 1e-6) {
      warn(`${label}: wants ${wanted.toFixed(2)} s of travel but only ${(tArrive - prev).toFixed(2)} s since the previous arrival; the class slew limit will be exceeded`);
      t0 = prev;
    }
    this.segs.push({ t0, t1: tArrive, v0: this.lastTarget(), v1: target, easing });
  }
}

export class ScalarTrack extends Track<number> {
  protected lerp(a: number, b: number, x: number): number { return a + (b - a) * x; }
}
export type RGB = [number, number, number];
export class Vec3Track extends Track<RGB> {
  protected lerp(a: RGB, b: RGB, x: number): RGB { return [a[0] + (b[0] - a[0]) * x, a[1] + (b[1] - a[1]) * x, a[2] + (b[2] - a[2]) * x]; }
}
/** A track that switches at the end of its segment (for values that do not interpolate: beam counts, palettes). */
export class StepTrack<T> extends Track<T> {
  protected lerp(a: T, b: T, x: number): T { return x >= 1 ? b : a; }
}

/** The beat pump: intensity decays from the hit (instant attack, electronic), the fan breathes with a
 *  smooth bump (zero velocity at both ends, mechanical). `subdivision` hits per beat. */
/** `follow` names a lane of the map: the pulse then decays from each of that lane's hits instead of each grid
 *  subdivision (the kick on 1, 1-and, 3, 3-and in a pop-punk verse reads as boom-boom, not four even pumps; a piano's
 *  arpeggio or the voice's syllables where there is no kit), and with `velocity` (default on while following) a soft
 *  hit lifts the level only part of the way. */
export type FollowLane = string;
export interface Pulse { t0: number; t1: number; channel: "intensity" | "fan"; subdivision: number; depth: number; decay: number; follow?: FollowLane; velocity?: boolean }
export class PulseTrack {
  pulses: Pulse[] = [];
  add(p: Pulse): void { this.pulses.push(p); this.pulses.sort((a, b) => a.t0 - b.t0); }
  active(t: number, channel: Pulse["channel"]): Pulse | null {
    let found: Pulse | null = null;
    for (const p of this.pulses) if (p.channel === channel && p.t0 <= t) found = p;
    return found && t < found.t1 ? found : null;
  }
}

export function pulsePhase(grid: BeatGrid, t: number, subdivision: number): number {
  const { beatFrac } = grid.locate(t);
  const x = beatFrac * subdivision;
  return x - Math.floor(x);
}

/** A snare accent (the planner's `accent` action): the lit level times (1 + gain) at the hit, the gain released to
 *  0 over the cue's duration with its easing. Electronic: it fires on its beat. Overlapping accents do not add up;
 *  the loudest one shows (two hits a beat apart on a half-beat release never overlap anyway). */
export interface Accent { t0: number; t1: number; gain: number; easing: Easing }
export class AccentTrack {
  accents: Accent[] = [];
  add(a: Accent): void { this.accents.push(a); this.accents.sort((x, y) => x.t0 - y.t0); }
  /** The gain in force at t (0 when none). */
  gainAt(t: number): number {
    const A = this.accents;
    if (!A.length || t < A[0].t0) return 0;
    let lo = 0, hi = A.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (A[m].t0 <= t) lo = m; else hi = m; }
    const last = A[hi].t0 <= t ? hi : lo;
    let g = 0;
    for (let i = last; i >= 0 && i > last - 4; i--) {
      const a = A[i];
      if (t >= a.t1) continue;
      const x = a.t1 > a.t0 ? (t - a.t0) / (a.t1 - a.t0) : 1;
      g = Math.max(g, a.gain * (1 - ease(a.easing, x)));
    }
    return g;
  }
}

/** A dip: the lit level x `to` (0..1) from the cue's beat for its duration, then as it was. The breath before an
 *  arrival (planner/src/rules/arrival.ts, 2026-11-11): everything a cue names pulled down together for a beat, whatever
 *  each fixture was doing (a pulse, a chase, a level a programme gave it), and back by itself, so a dip can never
 *  leave the rig dim. Relative, where `intensity` is absolute; a dark fixture stays dark. */
export interface Dip { t0: number; t1: number; to: number }
export class DipTrack {
  dips: Dip[] = [];
  add(d: Dip): void { this.dips.push(d); this.dips.sort((x, y) => x.t0 - y.t0); }
  /** The gain in force at t (1 when none; the deepest of those that overlap). */
  gainAt(t: number): number {
    let g = 1;
    for (const d of this.dips) { if (d.t0 > t) break; if (t < d.t1) g = Math.min(g, d.to); }
    return g;
  }
}

/** A chase across the pairs of each cluster (docs/SHOW-LANGUAGE.md 3.3): at `rate` hits per beat from the cue's
 *  beat, the pairs of one step of the `order` (patterns.ts chaseSteps; `width` steps at once) hold their level and
 *  the others dip by `depth`. A pair is one object, so a pair-order chase is exactly mirrored; the member orders
 *  (`left-right`, `right-left`, `sides`; patterns.ts) run over the members instead and tell the sides apart in
 *  brightness alone (PairState.side), the aim still mirrored. The hits sit on the beat grid, so it is a pattern,
 *  not jitter. The planner's `texture` (the hats' rate on the wash) is the linear chase of width 1 on this path.
 *  With `follow` the chase steps on each hit of that lane instead of `rate` a beat, as a laser's stepping beam does
 *  (2026-11-15, the beams' steps: one shaft at a time walking the row on the kit's own hits): the first step shows
 *  from the cue's beat and every hit after the first moves it on; before the lane has first played in the song, no step
 *  shows (OPENING: a song starts dark). */
export interface Chase { t0: number; t1: number; rate: number; depth: number; beat0: number; order: ChaseOrder; seed: number; width: number; follow?: FollowLane;
  /** the step it stands on at its cue (0: the order's first): a chase too slow to step holds that place */
  start?: number }
export class ChaseTrack {
  chases: Chase[] = [];
  add(x: Chase): void { this.chases.push(x); this.chases.sort((a, b) => a.t0 - b.t0); }
  active(t: number): Chase | null {
    let found: Chase | null = null;
    for (const x of this.chases) if (x.t0 <= t) found = x;
    return found && t < found.t1 ? found : null;
  }
}
/** A colour pattern across a cluster's members (docs/SHOW-LANGUAGE.md 3.4): a `chase` runs `colours` along the
 *  members in `order` at `rate` hits per beat (member k in the order wears colour (k + hit) mod n), a `rainbow` runs
 *  the hue along the row, one full turn across the cluster, advancing a turn every `speed` beats. Over the cue's
 *  duration (0 = to the end of the window) the pattern replaces the colour track's value; after it the track's own
 *  colour shows again. */
export interface ColourPattern { t0: number; t1: number; beat0: number; kind: "chase" | "rainbow"; colours: RGB[]; rate: number; order: ChaseOrder; seed: number; speed: number; saturation: number }
export class ColourPatternTrack {
  patterns: ColourPattern[] = [];
  add(p: ColourPattern): void { this.patterns.push(p); this.patterns.sort((a, b) => a.t0 - b.t0); }
  active(t: number): ColourPattern | null {
    let found: ColourPattern | null = null;
    for (const p of this.patterns) if (p.t0 <= t) found = p;
    return found && t < found.t1 ? found : null;
  }
}
/** A strobe (docs/SHOW-LANGUAGE.md 3.3): on and off at `rate` Hz (a time rate, not a beat rate) from the cue's
 *  beat, on for `duty` of each period, over the cue's duration. On, the level is the lit level times `gain`, or
 *  `level` outright when given (a dark fixture, a strobe cell, is lit by the strobe alone); off, it is dark. */
export interface Strobe { t0: number; t1: number; rate: number; duty: number; gain: number; level: number | null }
export class StrobeTrack {
  strobes: Strobe[] = [];
  add(s: Strobe): void { this.strobes.push(s); this.strobes.sort((a, b) => a.t0 - b.t0); }
  active(t: number): Strobe | null {
    let found: Strobe | null = null;
    for (const s of this.strobes) if (s.t0 <= t) found = s;
    return found && t < found.t1 ? found : null;
  }
}

/** A per-beam intensity mask on a laser fan (docs/SHOW-LANGUAGE.md 3.5: single-beam activation, beam chases,
 *  the fan filling in beam by beam). `all` lights every beam; `odd` / `even` the beams of one parity; `beam` the
 *  one at `index`; `chase` one step of `width` beams at a time at `rate` hits per beat in `order` (patterns.ts),
 *  the others dimmed by `depth` (1 = dark); `fill` lights the beams one step at a time in `order` over `beats`
 *  beats and keeps them lit. The hits sit on the beat grid, so a mask is a pattern, never jitter. */
export type MaskPattern = "all" | "odd" | "even" | "beam" | "chase" | "fill" | "keys" | "set";
export const MASK_PATTERNS: readonly MaskPattern[] = ["all", "odd", "even", "beam", "chase", "fill", "keys", "set"];
/** `set` lights chosen beams of the fan, WHICH ones and not only how many (the old app's spoke language; the owner
 *  there: "when there are 2 on, it could be laser 2 and 15, not just 8 and 9 in the middle"). `at` places them by
 *  where they sit in the fan, whatever its beam count: 0 the outer edge, 1 the middle, each lit with its mirror beam
 *  (`fold`, on by default), so [0] is the outer pair, [1] the inner pair, [0, 0.5, 1] a six-spoke star; `beams` names
 *  beam indices outright. `steps` is a list of such selections stepped in turn, `rate` a beat or on each hit of the
 *  lane it `follow`s: apparent motion with no metal moving. The rest dip by `depth` (1 = dark). */
/** `keys` plays a pitched lane's notes on the beams of a cluster laid out as one keyboard across the stage: the
 *  cluster's members from the audience's left to its right (left members outer first, the centre, the right members
 *  inner first), each member's beams from its left to its right, so pitch `lo` is the leftmost beam of the leftmost
 *  projector and `hi` the rightmost of the rightmost. Each note lights its beam at its velocity on its onset and the
 *  beam decays over `release` beats (from the note's end with `sustain`, held while the note sounds); notes outside
 *  [lo, hi] are not played (the bass of a left hand stays out of a right hand's keyboard). The two members of a pair
 *  get their own beams (the asymmetry is in brightness; the aim stays one, mirrored). */
export interface MaskSpec { pattern: MaskPattern; index: number; rate: number; order: ChaseOrder; seed: number; width: number; depth: number; beats: number; lane: string; lo: number; hi: number; release: number; sustain: boolean;
  /** a `set`: beams by index, beams by place (0 edge .. 1 middle), selections stepped in turn, each beam with its mirror */
  beams: number[]; at: number[]; steps: number[][]; fold: boolean;
  /** a chase that steps on each hit of this lane (the kick, the snare, a pitched lane's onsets) instead of `rate` a beat ("" = the rate) */
  follow: string;
  /** play the lane's line (`lineOf`: the notes that start together are one, the highest): a keys mask's lane, a
   *  chase's `follow` */
  line: boolean;
  /** a keys mask: the whole keyboard on each projector's own fan (`lo` its leftmost beam, `hi` its rightmost, a pitch
   *  outside them on the edge beam), where the row is otherwise one keyboard; a member chase then says which projector
   *  plays, so a part can stay on one */
  each: boolean;
  /** a chase: this many of the steps behind the lit one still glow, each fading over `release` beats from the moment
   *  it was left (a line moving along the fan, where a lone beam at a solo's speed is a blink) */
  trail: number;
  /** a keys mask with `each`: a note held longer than this many beats opens the fan from its key, reaching the whole
   *  fan at twice that and staying while it sounds (0 = no note opens; the owner's list, 2026-11-12: "a held note
   *  opening the whole fan") */
  swell: number;
  /** a keys mask with `each`: the notes are drawn as one beam gliding along the fan, travelling toward each note's key
   *  as it is played and covering about two thirds of the way in this many beats, `width` beams to each side of it
   *  fading out: the rise and fall of a run too fast to read note by note (0 = each note its own beam) */
  glide: number;
  /** a chase that follows a pitched lane: the beam walks the tune's contour (`contourWalk`: right as it rises, left
   *  as it falls, as far as the step is of the range played in the section, a repeated note one beam on), where it
   *  stepped one place in its `order` whatever the note */
  contour: boolean;
  /** a keys mask with `sustain`: a held note stands at 1 less this much, having come in at 1 and settled over
   *  LIFT_BEATS (each new note a small lift: a sung line's syllables) */
  lift: number;
  /** a set mask stepping through `steps`: the beats a beam the new selection brings in takes to come up, and the
   *  beats one it drops takes to go out (0: at once, as it was) */
  fadeIn: number; fadeOut: number;
  /** a keys mask with `swell`: how much of the fan a held note opens to each side of its key (1: the whole fan) */
  reach: number;
  /** the stand-ins (the planner's `rest`): where the lane the mask plays or follows rests REST.bars bars and more, the
   *  first of these that plays there, until it comes back (`restLane`) */
  rest: string[] }
/** The time-keyed part of a laser fan's formation: the roll's spin, the ripple's motion, the colour chase and the
 *  mask, each counted in beats from the cue that set it (`beat0`). `rollBase` carries the spin accumulated by the
 *  segments before, so a change of rate never jumps the fan. */
export interface LaserPattern { t0: number; beat0: number; mask: MaskSpec | null; rollRate: number; rollBase: number; ripple: { speed: number; phase: number } | null; colourRate: number;
  /** (a contour mask) the walk of the stretch this segment's mask plays over, made the first time it is drawn */
  walk?: { nb: number; from: number; first: number; beams: Int16Array } }
export class LaserPatternTrack {
  segs: LaserPattern[] = [];
  add(p: LaserPattern): void { this.segs.push(p); this.segs.sort((a, b) => a.t0 - b.t0); }
  /** The stretch a segment's mask plays over: from the first of the segments before it that carry the same mask (a
   *  cue that turns the fan or ripples it carries the mask on) to the first after it that carries another (Infinity
   *  where none does). */
  stretch(p: LaserPattern): [number, number] {
    const i = this.segs.indexOf(p);
    if (i < 0) return [p.t0, Infinity];
    let a = i, z = i;
    while (a > 0 && this.segs[a - 1].mask === p.mask) a--;
    while (z + 1 < this.segs.length && this.segs[z + 1].mask === p.mask) z++;
    return [this.segs[a].t0, z + 1 < this.segs.length ? this.segs[z + 1].t0 : Infinity];
  }
  active(t: number): LaserPattern | null {
    for (let i = this.segs.length - 1; i >= 0; i--) if (this.segs[i].t0 <= t) return this.segs[i];
    return null;
  }
}

/** A shape on a head channel (docs/SHOW-LANGUAGE.md 3.2, the console's effect engine): a waveform of `size`
 *  (degrees on pan, tilt and zoom; a fraction of the lit level on intensity) over `speed` beats per cycle, riding
 *  on whatever the channel's track holds (so it re-centres wherever the base aim goes), with this pair's `phase`
 *  (cycles) from the cue's phase per member. The amplitude ramps in and out over the class's acceleration time
 *  (`env` seconds), so a shape starts and ends at rest: no twitch. `circle` is a pan sine and a tilt sine a quarter
 *  cycle apart (`sizeTilt` on the tilt); `can-can` a tilt sine with the odd members half a cycle behind the even. */
export type ShapeKind = ShapeWave | "circle" | "can-can";
export type ShapeChannel = "pan" | "tilt" | "zoom" | "intensity" | "ring";
export const SHAPE_KINDS: readonly string[] = ["sine", "saw", "triangle", "circle", "can-can", "ballyhoo", "path"];
export const SHAPE_CHANNELS: readonly ShapeChannel[] = ["pan", "tilt", "zoom", "intensity", "ring"];
/** The slew a shape's channel is held to: a laser's ring is as quick as its spread. */
const slewOn = (cls: PairDef["cls"], channel: Exclude<ShapeChannel, "intensity">): number => SLEW[cls][channel === "ring" ? "zoom" : channel];
export interface Shape { t0: number; t1: number; beat0: number; wave: ShapeWave; channel: ShapeChannel; speed: number; size: number; phase: number; env: number; quarter: boolean;
  /** a `path`: offsets (degrees) at beats from the cue's beat, joined straight and held past the ends, instead of a wave
   *  (the owner, 2026-11-10: lights that move along with a voice's pitch, slowly, always adjusting to the coming notes) */
  path?: [number, number][] }
export class ShapeTrack {
  shapes: Shape[] = [];
  add(s: Shape): void { this.shapes.push(s); this.shapes.sort((a, b) => a.t0 - b.t0); }
  /** The shape in force on `channel` at t: the latest one started, if it has not ended. */
  active(t: number, channel: ShapeChannel): Shape | null {
    let found: Shape | null = null;
    for (const s of this.shapes) if (s.channel === channel && s.t0 <= t) found = s;
    return found && t < found.t1 ? found : null;
  }
}
const smooth01 = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
/** The offset a shape adds at t, given the beat coordinate of t: size x wave(phase) x the start/end envelope. */
export function shapeOffset(s: Shape, t: number, beat: number): number {
  const env = s.env > 0 ? smooth01((t - s.t0) / s.env) * smooth01((s.t1 - t) / s.env) : 1;
  if (s.path) return s.size * pathAt(s.path, beat - s.beat0) * env;
  const phase = (beat - s.beat0) / s.speed + s.phase + (s.quarter ? 0.25 : 0);
  return s.size * shapeWave(s.wave, phase) * env;
}
/** A path's offset at `b` beats from its start: straight between its points, held past its ends. */
export function pathAt(path: readonly [number, number][], b: number): number {
  if (!path.length) return 0;
  if (b <= path[0][0]) return path[0][1];
  if (b > path[path.length - 1][0]) return path[path.length - 1][1];
  // (the first point at or after b, by halving: a follower's path holds four points a beat, a chorus some hundreds)
  let lo = 1, hi = path.length - 1;
  while (lo < hi) { const m = (lo + hi) >> 1; if (path[m][0] < b) lo = m + 1; else hi = m; }
  const [b0, v0] = path[lo - 1], [b1, v1] = path[lo];
  return b1 > b0 ? v0 + ((b - b0) / (b1 - b0)) * (v1 - v0) : v1;
}

// ---------------------------------------------------------------------------------------------------------
// The show: one channel set per pair, plus wall, haze and camera.

/** A front travelling across the stage (docs/TASTE.md, amended 2026-11-09: the aim may be lopsided while a travel is
 *  in flight, and is mirrored again when it lands). A pair stays one object with one aim; while a front that crosses
 *  from one side of the stage to the other runs through it, the member the front reaches later follows that aim
 *  `delay` seconds late: it holds the pose the move left from until its own turn, makes the same move, and lands
 *  `delay` after its partner. From `t0` (the pair's move begins) to `t1` (the late member lands); outside a segment
 *  both members point as one. */
export interface SideLate { t0: number; t1: number; side: 0 | 1; delay: number }
export class SideLateTrack {
  segs: SideLate[] = [];
  add(x: SideLate): void { this.segs.push(x); this.segs.sort((a, b) => a.t0 - b.t0); }
  active(t: number): SideLate | null {
    let found: SideLate | null = null;
    for (const x of this.segs) if (x.t0 <= t) found = x;
    return found && t < found.t1 ? found : null;
  }
  /** when the last front through this pair has passed (-Infinity if none ever ran) */
  until(): number { return this.segs.reduce((m, x) => Math.max(m, x.t1), -Infinity); }
}

export interface PairChannels {
  pair: PairDef;
  pan: ScalarTrack; tilt: ScalarTrack; zoom: ScalarTrack;
  /** a front crossing the stage: which member follows the aim late, and by how long */
  late: SideLateTrack;
  intensity: ScalarTrack; colour: Vec3Track; pulse: PulseTrack;
  accent: AccentTrack; chase: ChaseTrack; strobe: StrobeTrack; colourPattern: ColourPatternTrack;
  /** a dip of the lit level for a stretch (the breath before an arrival) */
  dip: DipTrack;
  /** laser fans: beams per fan, beam radius (m), per-beam palette (null = the colour channel) */
  beams: StepTrack<number>; width: ScalarTrack; palette: StepTrack<RGB[] | null>;
  /** laser formation: the ring's half-angle (0 = a flat fan), the roll's static angle, the ripple's amplitude
   *  (degrees), and the time-keyed pattern (spin, ripple, mask, colour chase) */
  ring: ScalarTrack; roll: ScalarTrack; rippleAmp: ScalarTrack; laserPattern: LaserPatternTrack;
  /** a sheet laser: each beam drawn as a flat blade this many degrees wide in the fan's plane (0 = a line) */
  blade: ScalarTrack;
  /** the head shape engine: waveforms riding on the pan, tilt, zoom and intensity tracks */
  shape: ShapeTrack;
}
export interface Show {
  grid: BeatGrid;
  window: { start: number; end: number; firstBar: number; lastBar: number };
  /** every lane's hits from the grid's map ([time, velocity], sorted): the kit's events and the pitched lanes' note
   *  onsets, for pulses and accents that follow a player (`follow: "kick" | "snare" | "piano" | "vocals" | ...`) */
  lanes: Record<FollowLane, LaneHits>;
  pairs: Map<string, PairChannels>;
  /** the LED wall: its intensity, colour and the procedural pattern blend, the programme in force (wall.ts; null =
   *  the procedural pattern) and its light into the haze (0..1, lights.ts) */
  wall: { intensity: ScalarTrack; colour: Vec3Track; pattern: ScalarTrack; programme: StepTrack<WallProgramme | null>; light: ScalarTrack };
  haze: ScalarTrack;
  /** structured haze: amount (0 = uniform), noise scale in metres, wind in m/s */
  hazeNoise: { amount: ScalarTrack; scale: ScalarTrack; wind: Vec3Track };
  /** the picture's grade, where a sheet moves it (the `grade` action): the lasers' power, the bloom's strength and
   *  the exposure, each starting at the sheet's `look` value. The page applies each as a share of that value, under
   *  its own slider: a sheet with no grade cue is drawn exactly as its look and the sliders say */
  grade: { laser: ScalarTrack; bloom: ScalarTrack; exposure: ScalarTrack };
  /** `cuts`: the camera's cuts that dissolve (the time of the cut and the crossfade's length in seconds), sorted */
  /** `roll`: the picture tilted about the view axis (degrees; a dutch roll: 0 is level) */
  /** `shots`: the time of every cut, dissolving or not, sorted: where each shot starts (shotStart) */
  camera: { pos: Vec3Track; look: Vec3Track; fov: ScalarTrack; roll: ScalarTrack; cuts: CameraCut[]; shots: number[] };
  /** the pitched lanes' notes from the grid's map, for `keys` masks */
  notes: Record<string, LaneNotes>;
  /** the sheet's `playing`, and for each lane the keys play, which of its notes ring on (read once, `ringsOf`) */
  playing: Record<string, { from: number; kinds: string }>;
  rings: Record<string, Uint8Array>;
  /** the sheet's `heard` (the planner's motion pass): the masks play each part as it is heard (`heardNotes`) */
  heard: boolean;
  /** the sheet's `slide` (the planner's motion pass): a mask that plays a line reaches a note that slides in by
   *  travelling to it (SLIDE); and for each lane, which of its notes slide in (read once, `slidesOf`) */
  slide: boolean;
  slides: Record<string, Uint8Array>;
  /** the sheet's `picking` (the planner's motion pass): the masks play a guitar's picked bars a note an onset, a
   *  stack's lowest (`pickedNotes`) */
  picking: boolean;
  /** the sheet's `band_light` as tracks (bandLightOf); null where the sheet has none */
  bandLight: BandLightShow | null;
  /** the sheet's `crowd` as tracks (crowdShowOf); null where the sheet has none (the rig moves the crowd from the map) */
  crowd: CrowdShow | null;
  warnings: string[];
}
/** A part's big hits, a beat at a time: in each of the grid's beats its loudest hit, where that is as loud as the
 *  part's middle velocity and more, never two nearer than `every` seconds (a march's accent falls where it falls in
 *  the beat; a steady run of equal hits keeps one a beat). */
export const BIG_HITS = { every: 0.25 };
export function bigHits(hits: LaneHits, grid: Pick<BeatGrid, "beatOf">, o: typeof BIG_HITS = BIG_HITS): LaneHits {
  if (!hits.length) return [];
  const vs = hits.map((h) => h[1]).sort((a, b) => a - b), mid = vs[Math.floor(0.5 * (vs.length - 1))];
  const byBeat = new Map<number, [number, number]>();
  for (const h of hits) { const k = Math.floor(grid.beatOf(h[0] + 0.03)); const b = byBeat.get(k); if (!b || h[1] > b[1]) byBeat.set(k, [h[0], h[1]]); }
  const out: LaneHits = [];
  for (const h of [...byBeat.values()].sort((a, b) => a[0] - b[0])) if (h[1] >= mid && (!out.length || h[0] - out[out.length - 1][0] >= o.every)) out.push(h);
  return out;
}
/** The lanes a sheet's tom grooves name (planner/src/rules/drums.ts; the owner, 2026-11-28, of Run Boy Run's march on
 *  the toms): `kick~toms`, the kick's hits and in every groove the toms' too (a chase on the kick marches with the
 *  toms there); `kick~toms:thin`, the same in the grooves over a thin kick alone (a pump takes the toms only where the
 *  kick under them hardly plays); `toms~accents`, the toms' big hits in the grooves (`bigHits` over each groove's own
 *  hits: the loudest in each beat). Hits within 30 ms are
 *  one, at the louder velocity. Nothing where the sheet has no grooves or the map no toms. */
export function drumLanes(show: Pick<Show, "lanes" | "grid">, drums: SheetDrums | undefined): void {
  const toms = show.lanes.toms;
  if (!drums?.toms?.length || !toms?.length) return;
  const spanOf = (g: SheetDrums["toms"][number]): [number, number] | null => {
    const last = g.bar + g.bars - 1;
    return show.grid.has(g.bar) && show.grid.has(last) ? [show.grid.bar(g.bar).start - 0.03, show.grid.bar(last).end - 0.03] : null;
  };
  const merged = (gs: SheetDrums["toms"]): LaneHits => {
    const spans = gs.map(spanOf).filter((x): x is [number, number] => !!x);
    const all = [...(show.lanes.kick ?? []), ...toms.filter((h) => spans.some(([a, b]) => h[0] >= a && h[0] < b))].sort((x, y) => x[0] - y[0]);
    const out: LaneHits = [];
    for (const h of all) { const l = out[out.length - 1]; if (l && h[0] - l[0] < 0.03) l[1] = Math.max(l[1], h[1]); else out.push([h[0], h[1]]); }
    return out;
  };
  show.lanes["kick~toms"] = merged(drums.toms);
  show.lanes["kick~toms:thin"] = merged(drums.toms.filter((g) => g.thin));
  // (each groove's big hits against its own hits: a groove softer than the song's toms elsewhere still has its big ones)
  show.lanes["toms~accents"] = drums.toms.map(spanOf).filter((x): x is [number, number] => !!x).flatMap(([a, b]) => bigHits(toms.filter((h) => h[0] >= a && h[0] < b), show.grid)).sort((x, y) => x[0] - y[0]);
}
/** The band's follow spots as the sheet asks them (planner/src/rules/band-light.ts): the level (0 to 1) and colour
 *  every spot stands at, the spans each accent runs over, and the breaths (a dip: the level times `to`). The rig
 *  aims them and brings a player's spot up on its moments (src/band-spots.ts). */
export interface BandLightShow {
  level: ScalarTrack; colour: Vec3Track;
  accents: { t0: number; t1: number; style: "flash" | "strobe"; depth: number }[];
  dips: DipTrack;
}
/** The sheet's band light on the show's grid: each cue holds from its beat until the next, its level and colour faded
 *  in over its `fade_beats`; an accent runs to the next cue. Cues off the grid are passed over with a warning. */
export function bandLightOf(sheet: BandLightSheet | undefined, grid: BeatGrid, end: number, warn: (m: string) => void): BandLightShow | null {
  if (!sheet || !Array.isArray(sheet.cues) || !sheet.cues.length) return null;
  const timed = sheet.cues.map((c) => { let t = NaN; try { t = grid.timeAt(c.bar, c.beat ?? 1); } catch { /* off the grid */ } return { c, t }; }).filter((x) => { if (!Number.isFinite(x.t)) warn(`band light bar ${x.c.bar}: off the grid`); return Number.isFinite(x.t); }).sort((a, b) => a.t - b.t);
  if (!timed.length) return null;
  const first = timed[0].c;
  const out: BandLightShow = { level: new ScalarTrack(first.level), colour: new Vec3Track(hexToRgb(first.hex)), accents: [], dips: new DipTrack() };
  timed.forEach(({ c, t }, k) => {
    const fade = Math.max(0, grid.walk(t, c.fade_beats ?? 0) - t);
    out.level.addStart(t, Math.max(0, Math.min(1, c.level)), fade, "inout");
    out.colour.addStart(t, hexToRgb(c.hex), fade, "inout");
    if (c.accent && c.accent.depth > 0) out.accents.push({ t0: t, t1: timed[k + 1]?.t ?? end, style: c.accent.style, depth: Math.min(1, c.accent.depth) });
  });
  for (const d of sheet.dips ?? []) {
    let t = NaN; try { t = grid.timeAt(d.bar, d.beat ?? 1); } catch { /* off the grid */ }
    if (!Number.isFinite(t) || !(d.duration_beats > 0)) continue;
    out.dips.add({ t0: t, t1: grid.walk(t, d.duration_beats), to: Math.max(0, Math.min(1, d.to)) });
  }
  return out;
}
/** The crowd's energy as the sheet asks it (planner/src/rules/crowd.ts): how hard the room moves, the share of hands
 *  up, the claps, the phones held up (`lighters`: lighters, the sheet's `lights`); the rig turns them into motion on
 *  the beat (crowd.ts CrowdMusic). */
export interface CrowdShow { energy: ScalarTrack; hands: Calls; clap: Calls; phones: Calls; lighters: boolean }
/** The least a change of the room's energy takes (beats): a drop's snap still moves a bouncing body into a jump, not
 *  through the floor. */
export const CROWD_LEAST_BEATS = 0.5;
/** The sheet's crowd on the show's grid: each cue holds from its beat until the next, its energy reached over its
 *  `fade_beats` (its `ease`, "inout" by default; CROWD_LEAST_BEATS at the least); its hands, its claps and its phones calls to
 *  the room on its beat (crowd.ts RAISE: each arm goes on its own). Cues off the grid are passed over with a
 *  warning. */
export function crowdShowOf(sheet: CrowdSheet | undefined, grid: BeatGrid, warn: (m: string) => void): CrowdShow | null {
  if (!sheet || !Array.isArray(sheet.cues) || !sheet.cues.length) return null;
  const timed = sheet.cues.map((c) => { let t = NaN; try { t = grid.timeAt(c.bar, c.beat ?? 1); } catch { /* off the grid */ } return { c, t }; }).filter((x) => { if (!Number.isFinite(x.t)) warn(`crowd bar ${x.c.bar}: off the grid`); return Number.isFinite(x.t); }).sort((a, b) => a.t - b.t);
  if (!timed.length) return null;
  const c0 = timed[0].c, clamp01 = (x: number | undefined) => Math.max(0, Math.min(1, x ?? 0));
  const energy = new ScalarTrack(clamp01(c0.energy));
  for (const { c, t } of timed) energy.addStart(t, clamp01(c.energy), Math.max(0, grid.walk(t, Math.max(CROWD_LEAST_BEATS, c.fade_beats ?? 0)) - t), c.ease ?? "inout");
  return { energy, hands: new Calls(timed.map(({ c, t }) => ({ t, v: clamp01(c.hands) }))), clap: new Calls(timed.map(({ c, t }) => ({ t, v: clamp01(c.clap) }))), phones: new Calls(timed.map(({ c, t }) => ({ t, v: clamp01(c.phones) }))), lighters: sheet.lights === "lighters" };
}
/** A song starts dark (the owner, 2026-11-21: "we want to make sure that we aren't loading in to a song with a random
 *  laser or two already lit, it should always start dark (okay to have the LED screen lit though)"): every light and
 *  laser is held dark until the song's first sound (the earliest hit of any of its lanes; the first bar's downbeat
 *  where it has none) and comes up from it over the song's first bar (OPENING: `least` to `most` seconds), the stage's
 *  lights up as the music starts rather than on at once. The wall, the booth's screen and its LEDs are not held. On main then, all 57 of the library's shows lit a laser or two on the first downbeat, before a note: a line or
 *  a stepping chase that follows a lane stood on its first beam before the lane had played (see `quiet`). */
export const OPENING = { least: 1, most: 2.5 };
/** When the song's first sound is (seconds). */
export function openingOf(show: Show): number {
  let first = Infinity;
  for (const hits of Object.values(show.lanes)) if (hits?.length && hits[0][0] < first) first = hits[0][0];
  return Number.isFinite(first) ? first : show.window.start;
}
/** How long the lights take to come up from the song's first sound: its first bar, OPENING.least to OPENING.most s. */
export function openingFade(show: Show): number {
  const first = show.grid.has(show.window.firstBar) ? show.grid.bar(show.window.firstBar) : null;
  return Math.max(OPENING.least, Math.min(OPENING.most, first ? first.end - first.start : OPENING.least));
}
/** The lights' level at t against the song's opening: 0 before its first sound, rising smoothly to 1 over `fade` s. */
export function openingLevel(opening: number, fade: number, t: number): number {
  if (t <= opening) return 0;
  const x = Math.min(1, (t - opening) / Math.max(1e-6, fade));
  return x * x * (3 - 2 * x);
}
/** Whether a lane has not yet played at t (its first hit after t): a light that follows it stays dark till then. */
const quiet = (hits: readonly (readonly number[])[] | undefined, t: number): boolean => !!hits?.length && t < hits[0][0] - 0.02;

/** A camera cut that crossfades from the outgoing shot over `dissolve` seconds (the renderer draws both shots). */
export interface CameraCut { t: number; dissolve: number }
/** The dissolving cut in force at t (the latest whose crossfade has not finished), or null. */
export function dissolveAt(cuts: readonly CameraCut[], t: number): CameraCut | null {
  for (let i = cuts.length - 1; i >= 0; i--) { const c = cuts[i]; if (c.t <= t) return t < c.t + c.dissolve ? c : null; }
  return null;
}
/** A dissolve's outgoing shot (the owner's list, 2026-11-20: "fixing spikes"). While a cut dissolved, both shots were
 *  drawn every frame, the whole show twice: the slowest frames the show has (14 to 16 ms on Someone Like You's bars
 *  32-33, where every other frame is 9). The outgoing shot is fading out under the incoming one for a fifth to a third
 *  of a second (the planner's dissolves), too short for a held picture to be seen as held: so it is drawn on the
 *  dissolve's first frame and kept, and drawn again only if the dissolve outlasts `keep` seconds. */
export const DISSOLVE = { keep: 0.5 };
/** Whether the outgoing shot's picture must be drawn this frame: `held` is the cut it was last drawn for and the
 *  time (null: never); `exact`: every frame (an export, a still picture). */
export function outgoingDue(cut: CameraCut, t: number, held: { cut: number; t: number } | null, exact = false): boolean {
  return exact || !held || held.cut !== cut.t || t < held.t || t - held.t > DISSOLVE.keep;
}
/** Where the shot a time is in starts: the latest cut at or before it (`shots`: Show.camera.shots), or `first` (the
 *  show's start) before any. What a shot decides once is decided there and held through the shot's own moves, a
 *  push-in or a pull-back: the stage's small detail (src/prop-geo.ts fineFrom). */
export function shotStart(shots: readonly number[], t: number, first = 0): number {
  for (let i = shots.length - 1; i >= 0; i--) if (shots[i] <= t) return shots[i];
  return first;
}
/** The camera's place where the shot a time is in started: its cut's landing, a millisecond in (a cut is instant). */
export const shotCamera = (camera: Show["camera"], t: number, first = 0): [number, number, number] => camera.pos.valueAt(shotStart(camera.shots, t, first) + 1e-3) as [number, number, number];

export const CAMERA_SPEED = 1.5;   // m/s: the camera is mechanical too (creep); cuts are editorial and instant

function hexToRgb(hex: string): RGB {
  const h = hex.replace("#", "");
  return [parseInt(h.slice(0, 2), 16) / 255, parseInt(h.slice(2, 4), 16) / 255, parseInt(h.slice(4, 6), 16) / 255];
}
function colourParam(p: Record<string, unknown>): RGB | null {
  if (Array.isArray(p.rgb)) return [Number(p.rgb[0]), Number(p.rgb[1]), Number(p.rgb[2])];
  if (typeof p.hex === "string") return hexToRgb(p.hex);
  return null;
}
/** `colours`: a list of hex strings or rgb triples, cycled along a laser fan (per-beam colour). */
function paletteParam(p: Record<string, unknown>): RGB[] | null | undefined {
  if (!("colours" in p) && !("colors" in p)) return undefined;
  const v = p.colours ?? p.colors;
  if (v === null) return null;
  if (!Array.isArray(v)) return undefined;
  const out: RGB[] = [];
  for (const c of v) {
    if (typeof c === "string") out.push(hexToRgb(c));
    else if (Array.isArray(c)) out.push([Number(c[0]), Number(c[1]), Number(c[2])]);
  }
  return out.length ? out : null;
}
function num(v: unknown): number | undefined { return typeof v === "number" ? v : undefined; }
function vec3Param(v: unknown): RGB | undefined { return Array.isArray(v) && v.length === 3 ? [Number(v[0]), Number(v[1]), Number(v[2])] : undefined; }
/** The name of a lane's line in a show (`lineOf`), made the first time a cue asks for it: its notes for a keys mask,
 *  their onsets for a chase that follows it. A lane with no notes (a kit lane) is its own line. */
function lineLane(show: { notes: Record<string, LaneNotes>; lanes: Record<string, LaneHits>; heard?: boolean; picking?: boolean; grid?: { bars: readonly { start: number; end: number }[] } }, lane: string): string {
  const notes = show.notes[lane];
  if (!notes?.length) return lane;
  const name = `${lane}~line`;
  // (a sheet written with `heard`: the line without the notes written into another's sounding, the planner's
  // `heardNotes`, which the planner counted the part's speed and phrases on; with `picking`, a guitar's picked bars
  // a note an onset, a stack's lowest, the planner's `pickedNotes`, before the line is drawn)
  if (!show.notes[name]) { const played = pickingOf(show, lane) ? pickedNotes(notes, show.grid?.bars ?? []) : notes; const line = show.heard ? heardNotes(lineOf(played)) : lineOf(played); show.notes[name] = line; show.lanes[name] = line.map((n) => [n[0], n[3]] as [number, number]); }
  return name;
}
/** Whether a sheet plays a lane as picked (`picking`, PICKED_LANES: the guitar's). */
const pickingOf = (show: { picking?: boolean }, lane: string): boolean => show.picking === true && PICKED_LANES.includes(lane);
/** The name of a lane as it is heard (`heardNotes` on its own notes, a chord's kept), for a keys mask that plays the
 *  lane and not its line in a sheet written with `heard`; and in one written with `picking`, a guitar's picked bars a
 *  note an onset (`pickedNotes`), heard or not. Made the first time a cue asks for it; the lane itself where neither
 *  applies. */
function heardLane(show: { notes: Record<string, LaneNotes>; lanes: Record<string, LaneHits>; heard?: boolean; picking?: boolean; grid?: { bars: readonly { start: number; end: number }[] } }, lane: string): string {
  const notes = show.notes[lane];
  if (!notes?.length || lane.includes("~")) return lane;
  const picking = pickingOf(show, lane);
  if (!show.heard && !picking) return lane;
  const name = `${lane}~heard`;
  if (!show.notes[name]) { const played = picking ? pickedNotes(notes, show.grid?.bars ?? []) : notes; const heard = show.heard ? heardNotes(played) : played; show.notes[name] = heard; show.lanes[name] = heard.map((n) => [n[0], n[3]] as [number, number]); }
  return name;
}
/** A follow's stand-ins (the planner's `rest`, planner/src/rules/rests.ts; the owner, 2026-11-21, of Becoming Insane:
 *  "there seem to be a lot of sounds/notes that are basically ignored by the show"). Where the lane a light follows
 *  rests `bars` bars and more (from a note's end, or a hit, to the next; before its first and after its last), the
 *  light takes on the first of its stand-ins that plays there at `density` onsets a bar and more, from `pad` beats into
 *  the rest to `pad` beats before the lane comes back. Where a light plays notes by pitch, a stand-in's notes are put
 *  in the lane's own range (each lane's 5th to 95th percentile of pitch), so they fall on the same beams. */
export const REST = { bars: 2, pad: 0.5, density: 1 };
const pctile = (xs: number[], q: number) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.min(s.length - 1, Math.max(0, Math.round(q * (s.length - 1))))] : 0; };
/** The rests of a lane, as [start, end] times inside the show's window (REST.bars bars and more). */
export function restsOf(show: Pick<Show, "grid" | "window" | "notes" | "lanes">, lane: string): [number, number][] {
  const notes = show.notes[lane], hits = show.lanes[lane] ?? [];
  const ev: [number, number][] = (notes?.length ? notes.map((n) => [n[0], n[1]] as [number, number]) : hits.map((h) => [h[0], h[0]] as [number, number])).sort((a, b) => a[0] - b[0]);
  const { grid, window: w } = show;
  const out: [number, number][] = [];
  const add = (a: number, b: number) => {
    if (!(b > a)) return;
    const bar = grid.bars.find((x) => x.start <= a && a < x.end) ?? grid.bars[0];
    if (grid.beatOf(b) - grid.beatOf(a) >= REST.bars * (bar?.beats.length || 4)) out.push([a, b]);
  };
  let from = w.start;
  for (const [on, end] of ev) { if (on > from) add(from, on); from = Math.max(from, end); }
  add(from, w.end);
  return out;
}
/** The lane a light follows with its stand-ins (`REST`): made the first time a cue asks for it. */
function restLane(show: Show, lane: string, standIns: readonly string[]): string {
  const cands = standIns.filter((l) => l !== lane && (show.lanes[l]?.length ?? 0) > 0);
  if (!cands.length || !show.lanes[lane]) return lane;
  const name = `${lane}~rest:${cands.join(",")}`;
  if (show.lanes[name]) return name;
  const { grid } = show;
  const mine = show.notes[lane];
  const range = (ns: LaneNotes) => [pctile(ns.map((n) => n[2]), 0.05), pctile(ns.map((n) => n[2]), 0.95)] as const;
  const [mlo, mhi] = mine?.length ? range(mine) : [0, 0];
  const addNotes: LaneNotes[number][] = [], addHits: [number, number][] = [];
  for (const [a, b] of restsOf(show, lane)) {
    const first = a <= show.window.start;
    const a1 = first ? a : grid.timeOfBeat(grid.beatOf(a) + REST.pad), b1 = grid.timeOfBeat(grid.beatOf(b) - REST.pad);
    if (!(b1 > a1)) continue;
    const bars = (grid.beatOf(b1) - grid.beatOf(a1)) / 4;
    for (const c of cands) {
      const hits = show.lanes[c].filter((h) => h[0] >= a1 && h[0] < b1);
      if (hits.length < REST.density * bars) continue;
      const theirs = show.notes[c];
      if (mine?.length && theirs?.length) {
        const [clo, chi] = range(theirs);
        const put = (p: number) => Math.round(mlo + ((p - clo) * (mhi - mlo)) / Math.max(1, chi - clo));
        for (const n of theirs) if (n[0] >= a1 && n[0] < b1) addNotes.push([n[0], Math.min(n[1], b1), put(n[2]), n[3]] as LaneNotes[number]);
      } else addHits.push(...hits.map((h) => [h[0], h[1]] as [number, number]));
      break;
    }
  }
  if (mine?.length) {
    const notes = [...mine, ...addNotes].sort((x, y) => x[0] - y[0]);
    show.notes[name] = notes;
    show.lanes[name] = notes.map((n) => [n[0], n[3]] as [number, number]);
  } else show.lanes[name] = [...show.lanes[lane], ...addHits].sort((x, y) => x[0] - y[0]);
  return name;
}
/** A pulse's, an accent's or a chase's `follow` with its stand-ins (`rest`), where it has them. */
function withRest(show: Show, follow: string | undefined, rest: unknown): string | undefined {
  const r = restParam(rest);
  return follow && r.length ? restLane(show, follow, r) : follow;
}
const restParam = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && !!x) : typeof v === "string" && v ? [v] : []);
/** `follow`: the name of a lane the grid's map carries hits for (kick, snare, piano, vocals, other, ...). */
function laneParam(v: unknown, lanes: Record<string, LaneHits>, warn: (m: string) => void, label: string): FollowLane | undefined {
  if (v === undefined) return undefined;
  if (typeof v === "string" && lanes[v]) return v;
  const known = Object.keys(lanes);
  warn(`${label}: unknown lane to follow ${JSON.stringify(v)} (${known.length ? `the map has ${known.join(", ")}` : "the map has no lanes"}); the grid's beats taken`);
  return undefined;
}
function orderParam(v: unknown, warn: (m: string) => void, label: string): ChaseOrder {
  if (v === undefined) return "linear";
  if (typeof v === "string" && (CHASE_ORDERS as readonly string[]).includes(v)) return v as ChaseOrder;
  warn(`${label}: unknown order ${JSON.stringify(v)} (orders: ${CHASE_ORDERS.join(", ")}); linear taken`);
  return "linear";
}
/** `mask`: "all" | "odd" | "even" | a beam index | { pattern, index, rate, order, seed, width, depth, beats }.
 *  undefined = not given; null is "all". */
function maskParam(v: unknown, warn: (m: string) => void, label: string): MaskSpec | undefined {
  if (v === undefined) return undefined;
  const base: MaskSpec = { pattern: "all", index: 0, rate: 1, order: "linear", seed: 1, width: 1, depth: 1, beats: 4, lane: "", lo: 48, hi: 72, release: 1, sustain: false, follow: "", beams: [], at: [], steps: [], fold: true, line: false, each: false, trail: 0, swell: 0, glide: 0, contour: false, lift: 0, fadeIn: 0, fadeOut: 0, reach: 1, rest: [] };
  if (v === null || v === "all") return base;
  if (typeof v === "number") return { ...base, pattern: "beam", index: Math.max(0, Math.floor(v)) };
  if (typeof v === "string") {
    if (v === "odd" || v === "even") return { ...base, pattern: v };
    if (v === "outer" || v === "inner") return { ...base, pattern: "set", at: [v === "outer" ? 0 : 1] };
    warn(`${label}: unknown mask "${v}" (all, odd, even, outer, inner, a beam index, or { pattern: chase | fill | set | beam | odd | even | all, ... })`);
    return base;
  }
  if (typeof v !== "object") { warn(`${label}: mask must be a name, a beam index or an object`); return base; }
  const o = v as Record<string, unknown>;
  const pattern = typeof o.pattern === "string" && (MASK_PATTERNS as readonly string[]).includes(o.pattern) ? (o.pattern as MaskPattern) : undefined;
  if (!pattern) { warn(`${label}: mask pattern must be one of ${MASK_PATTERNS.join(", ")} (got ${JSON.stringify(o.pattern)})`); return base; }
  const spec: MaskSpec = { ...base, pattern, index: Math.max(0, Math.floor(num(o.index) ?? 0)), rate: num(o.rate) ?? 1, order: orderParam(o.order, warn, label), seed: num(o.seed) ?? 1, width: Math.max(1, Math.floor(num(o.width) ?? 1)), depth: Math.min(1, Math.max(0, num(o.depth) ?? 1)), beats: num(o.beats) ?? 4, lane: typeof o.lane === "string" ? o.lane : "", lo: num(o.lo) ?? 48, hi: num(o.hi) ?? 72, release: num(o.release) ?? 1, sustain: o.sustain === true, follow: typeof o.follow === "string" ? o.follow : "",
    beams: numList(o.beams), at: numList(o.at), steps: Array.isArray(o.steps) ? o.steps.map(numList) : [], fold: o.fold !== false,
    line: o.line === true, each: o.each === true, trail: Math.max(0, Math.min(4, Math.floor(num(o.trail) ?? 0))),
    swell: Math.max(0, num(o.swell) ?? 0), glide: Math.max(0, num(o.glide) ?? 0),
    contour: o.contour === true, lift: Math.max(0, Math.min(1, num(o.lift) ?? 0)), fadeIn: Math.max(0, num(o.fade_in) ?? 0), fadeOut: Math.max(0, num(o.fade_out) ?? 0), reach: Math.max(0, Math.min(1, num(o.reach) ?? 1)), rest: restParam(o.rest) };
  if (spec.contour && (pattern !== "chase" || !spec.follow)) { warn(`${label}: a contour is a chase that follows a lane's notes ("pattern": "chase", "follow": "guitar"); stepped in its order`); spec.contour = false; }
  if (pattern === "set" && !spec.beams.length && !spec.at.length && !spec.steps.length) { warn(`${label}: a set mask needs the beams it lights ("at": [0, 1], "beams": [2, 9] or "steps": [[0], [1]])`); return base; }
  if (pattern === "keys") {
    if (!spec.lane) warn(`${label}: a keys mask needs the lane whose notes it plays ("lane": "piano")`);
    if (spec.hi <= spec.lo) { warn(`${label}: a keys mask needs hi above lo (got ${spec.lo}..${spec.hi})`); spec.hi = spec.lo + 24; }
    if (spec.release <= 0) { warn(`${label}: a keys mask's release must be positive`); spec.release = 1; }
  }
  if (spec.rate <= 0) { warn(`${label}: mask rate must be positive`); spec.rate = 1; }
  if (spec.beats <= 0) { warn(`${label}: mask beats must be positive`); spec.beats = 4; }
  return spec;
}
const numList = (v: unknown): number[] => (Array.isArray(v) ? v.filter((x): x is number => typeof x === "number" && Number.isFinite(x)) : []);
/** The shape of an aim along its row, from a cue's parameters: `profile` (how the `fan` is laid: linear, zig, weave,
 *  wave, scatter) with `cycles`, `phase` and `seed`; `tilt_fan` degrees in a `tilt_profile` (dome, ridge, ripple);
 *  `twin` metres between a focus point and each side's own. Undefined when the cue asks for none of them. */
function aimShapeParam(p: Record<string, unknown>, warn: (m: string) => void, label: string): AimShape | undefined {
  if (p.profile === undefined && p.tilt_fan === undefined && p.twin === undefined) return undefined;
  let profile: FanProfile = "linear";
  if (p.profile !== undefined) {
    if (typeof p.profile === "string" && (FAN_PROFILES as readonly string[]).includes(p.profile)) profile = p.profile as FanProfile;
    else warn(`${label}: unknown profile ${JSON.stringify(p.profile)} (${FAN_PROFILES.join(", ")}); linear taken`);
  }
  let tiltProfile: TiltProfile = "dome";
  if (p.tilt_profile !== undefined) {
    if (typeof p.tilt_profile === "string" && (TILT_PROFILES as readonly string[]).includes(p.tilt_profile)) tiltProfile = p.tilt_profile as TiltProfile;
    else warn(`${label}: unknown tilt_profile ${JSON.stringify(p.tilt_profile)} (${TILT_PROFILES.join(", ")}); dome taken`);
  }
  let cycles = num(p.cycles) ?? 1;
  if (cycles <= 0) { warn(`${label}: cycles must be positive`); cycles = 1; }
  if (profile !== "linear" && num(p.fan) === undefined) warn(`${label}: a ${profile} profile shapes the fan, and the cue has none`);
  if (p.twin !== undefined && !(typeof p.job === "string" && p.job.startsWith("focus:"))) warn(`${label}: twin splits a focus point; the cue's job is ${JSON.stringify(p.job ?? null)}`);
  return { profile, cycles, phase: num(p.phase) ?? 0, seed: num(p.seed) ?? 1, twin: num(p.twin) ?? 0, tiltFan: num(p.tilt_fan) ?? 0, tiltProfile };
}
/** `ripple`: { amplitude (deg), speed (beats per cycle), phase (cycles along the fan) } or null to clear. */
function rippleParam(v: unknown, warn: (m: string) => void, label: string): { amplitude: number; speed: number; phase: number } | null | undefined {
  if (v === undefined) return undefined;
  if (v === null) return null;
  if (typeof v !== "object") { warn(`${label}: ripple must be { amplitude, speed, phase } or null`); return undefined; }
  const o = v as Record<string, unknown>;
  const r = { amplitude: num(o.amplitude) ?? 0, speed: num(o.speed) ?? 2, phase: num(o.phase) ?? 1 };
  if (r.speed <= 0) { warn(`${label}: ripple speed must be positive beats per cycle`); r.speed = 2; }
  return r.amplitude === 0 ? null : r;
}
/** A ballyhoo's walk among `jobs`: a seeded shuffle, re-shuffled each round so that the first of a round never
 *  repeats the last of the one before (no job twice running). `last` is the index of the job just taken (-1 at the
 *  start). */
function rngJobs(jobs: JobName[], seed: number): (last: number) => JobName {
  let order: number[] = [];
  let round = 0;
  return (last: number) => {
    if (!order.length) {
      order = seededShuffle(jobs.length, seed + round++);
      if (order[0] === last && jobs.length > 1) order.push(order.shift()!);
    }
    return jobs[order.shift()!];
  };
}
/** Fill `mask` (one multiplier per beam of an n-beam fan) from a mask spec at `beat` (beats since the window start),
 *  the spec counted from `beat0`. */
export function applyMask(mask: Float32Array, spec: MaskSpec | null, n: number, beat: number, beat0: number, step?: number, ages?: readonly number[]): void {
  const dim = spec ? 1 - spec.depth : 0;
  if (!spec || spec.pattern === "all") { mask.fill(1, 0, n); return; }
  switch (spec.pattern) {
    case "odd": for (let b = 0; b < n; b++) mask[b] = b % 2 === 1 ? 1 : dim; return;
    case "even": for (let b = 0; b < n; b++) mask[b] = b % 2 === 0 ? 1 : dim; return;
    case "beam": for (let b = 0; b < n; b++) mask[b] = b === spec.index ? 1 : dim; return;
    case "chase": {
      const steps = fanChaseSteps(n, spec.order, spec.seed);
      // `step`: a chase that follows a lane counts the hits since its cue (the first lights step 0); else the rate
      const hit = step ?? Math.floor((beat - beat0) * spec.rate + 1e-9);
      const lit = chaseLit(steps, hit, spec.width);
      for (let b = 0; b < n; b++) mask[b] = lit.has(b) ? 1 : dim;
      // `trail`: the steps just left still glow, each fading from the moment it was left (`ages`: the beats since, for
      // a chase that follows a lane; at a rate, the step w back was left when the step after it began)
      const m = steps.length;
      for (let w = 1; w <= Math.min(spec.trail, hit, m - 1); w++) {
        const age = ages ? ages[w - 1] : beat - beat0 - (hit - w + 1) / spec.rate;
        if (age === undefined || !(age >= 0)) break;
        const lv = Math.exp(-age / spec.release);
        for (const b of steps[(((hit - w) % m) + m) % m]) if (b < n && !lit.has(b) && lv > mask[b]) mask[b] = lv;
      }
      return;
    }
    case "set": {
      mask.fill(dim, 0, n);
      const light = (b: number, lv = 1) => { if (b >= 0 && b < n) { if (lv > mask[b]) mask[b] = lv; if (spec.fold && lv > mask[n - 1 - b]) mask[n - 1 - b] = lv; } };
      // stepped selections: the hit count of the lane it follows, else `rate` a beat
      const k = step ?? Math.floor((beat - beat0) * spec.rate + 1e-9);
      const pick = (i: number) => spec.steps[((i % spec.steps.length) + spec.steps.length) % spec.steps.length];
      const place = (a: number) => Math.round(Math.max(0, Math.min(1, a)) * ((n - 1) / 2));
      const at = spec.steps.length ? pick(k) : spec.at;
      // `fade_in`, `fade_out`: the beams a step brings in come up over the first, the beams it drops go out over the
      // second, from the moment the step was taken (`ages[0]`, a mask that follows a lane; at a rate, the step's own
      // beat). The first selection of a cue stands as it is: what was lit before it is another cue's.
      const age = ages ? ages[0] : beat - beat0 - k / spec.rate;
      if (spec.steps.length && k > 0 && (spec.fadeIn > 0 || spec.fadeOut > 0) && age !== undefined && age >= 0) {
        const was = pick(k - 1).map(place), now = at.map(place);
        const up = spec.fadeIn > 0 ? Math.min(1, age / spec.fadeIn) : 1, down = spec.fadeOut > 0 ? Math.max(0, 1 - age / spec.fadeOut) : 0;
        for (const b of spec.beams) light(Math.floor(b));
        for (const b of now) light(b, was.includes(b) ? 1 : Math.max(dim, up));
        for (const b of was) if (!now.includes(b)) light(b, Math.max(dim, down));
        return;
      }
      for (const b of spec.beams) light(Math.floor(b));
      for (const a of at) light(place(a));
      return;
    }
    case "fill": {
      const steps = fanChaseSteps(n, spec.order, spec.seed);
      const k = Math.floor(((beat - beat0) / spec.beats) * steps.length + 1e-9);   // steps lit so far (the first on the cue's beat)
      mask.fill(dim, 0, n);
      for (let s = 0; s <= Math.min(k, steps.length - 1); s++) for (const b of steps[s]) if (b < n) mask[b] = 1;
      return;
    }
  }
}

/** The least range (semitones) a contour's walk is laid on: a riff on three notes a tone apart does not cross the fan. */
export const CONTOUR_SPAN = 12;
/** The beams a line walks along a fan of `nb` beams, one for each of `pitches` in turn (0 the audience's left): the
 *  owner, 2026-11-21, of a beam that stepped one place a note whatever the note was (over 24 songs it went the
 *  tune's way on 31 % of its pitch steps and against it on 31 %): "what if we did something like... figure out the
 *  range of notes over the course of the section and then it moves left to right an amount proportional to the pitch
 *  change relative to the total pitch range?". So: the first note stands where its pitch is in [lo, hi]; every note
 *  after it moves the beam right as the tune rises and left as it falls, as many beams as the step is of the range
 *  (one at the least: a new note is never the beam before's); a repeated note goes one beam on the way the tune last
 *  went, so the same beam never flares twice running (the owner on Losing My Religion, 2026-11-08). Where the whole
 *  walk is no wider than the fan it is slid to lie inside it, and every step keeps its way; where it is wider, a
 *  step that would leave the fan comes back off its edge. */
export function contourWalk(pitches: readonly number[], lo: number, hi: number, nb: number): Int16Array {
  const out = new Int16Array(pitches.length), top = nb - 1;
  if (!pitches.length || top <= 0) return out;
  const unit = top / Math.max(1, hi - lo);
  const key = (p: number) => Math.round((Math.min(hi, Math.max(lo, p)) - lo) * unit);
  const stepOf = (i: number, dir: number) => { const dp = pitches[i] - pitches[i - 1]; return dp === 0 ? dir : Math.sign(dp) * Math.max(1, Math.round(Math.abs(dp) * unit)); };
  // the walk with no edges: if it fits the fan, slid inside it
  const first = key(pitches[0]), start = first * 2 < top ? 1 : -1;
  let b = first, dir = start, low = first, high = first;
  const free = new Int32Array(pitches.length);
  free[0] = first;
  for (let i = 1; i < pitches.length; i++) { const s = stepOf(i, dir); dir = Math.sign(s); b += s; free[i] = b; if (b < low) low = b; if (b > high) high = b; }
  if (high - low <= top) { const shift = low < 0 ? -low : high > top ? top - high : 0; for (let i = 0; i < free.length; i++) out[i] = free[i] + shift; return out; }
  // wider than the fan: off the edges
  b = first; dir = start; out[0] = b;
  for (let i = 1; i < pitches.length; i++) {
    const s = stepOf(i, dir);
    let x = b + s;
    if (x > top) x = top - (x - top);
    if (x < 0) x = -x;
    x = Math.max(0, Math.min(top, x));
    if (x === b) x = s > 0 ? (b < top ? top : b - 1) : b > 0 ? 0 : 1;
    dir = x > b ? 1 : -1; b = x; out[i] = b;
  }
  return out;
}
/** A contour mask's walk for a segment: the lane's hits from the start of the stretch its mask plays over (a cue
 *  that only turns the fan carries the walk on), each on its beam; the range is what the lane plays in that stretch
 *  (the section's own), CONTOUR_SPAN at the least. Made once a segment and a beam count. */
function walkOf(show: Show, track: LaserPatternTrack, lp: LaserPattern, nb: number): NonNullable<LaserPattern["walk"]> {
  if (lp.walk && lp.walk.nb === nb) return lp.walk;
  const lane = lp.mask!.follow, hits = show.lanes[lane], notes = show.notes[lane] ?? [];
  const [a, z] = track.stretch(lp);
  const from = a - 0.02, first = firstHitAt(hits, from);
  const pitches: number[] = [];
  let lo = Infinity, hi = -Infinity;
  for (let i = first; i < hits.length && hits[i][0] < z; i++) {
    const n = notes[i] && Math.abs(notes[i][0] - hits[i][0]) < 1e-6 ? notes[i] : notes[Math.min(notes.length - 1, firstNoteFrom(notes, hits[i][0] - 1e-6))];
    const p = n ? n[2] : 60;
    pitches.push(p); if (p < lo) lo = p; if (p > hi) hi = p;
  }
  if (!pitches.length) { lo = 54; hi = 66; }
  if (hi - lo < CONTOUR_SPAN) { const mid = (lo + hi) / 2; lo = mid - CONTOUR_SPAN / 2; hi = mid + CONTOUR_SPAN / 2; }
  return (lp.walk = { nb, from, first, beams: contourWalk(pitches, lo, hi, nb) });
}
/** A contour mask at t for one pair: the beam of the lane's newest note lit, the `trail` beams it left fading over
 *  `release` beats from the moment each was left, the rest at the mask's depth; the right member mirrored, so the
 *  tune rises toward the audience's right on both (as a keys mask's does). Before the stretch's first note the first
 *  note's beam stands lit, as a stepping chase's first step does; but not before the lane has first played in the song
 *  (OPENING: a song starts dark). */
function applyContour(show: Show, track: LaserPatternTrack, pair: PairDef, lp: LaserPattern, L: LaserPatternState, nb: number, t: number): void {
  const spec = lp.mask!, dim = 1 - spec.depth;
  L.mask.fill(dim, 0, nb); L.maskRight.fill(dim, 0, nb); L.split = !pair.centre;
  const w = walkOf(show, track, lp, nb);
  if (!w.beams.length) return;
  const hits = show.lanes[spec.follow];
  const step = Math.min(w.beams.length - 1, Math.max(0, hitsBetween(hits, w.from, t) - 1));
  const put = (k: number, lv: number) => {
    if (k < 0 || k > nb - 1) return;
    if (lv > L.mask[k]) L.mask[k] = lv;
    if (!pair.centre) { const m = nb - 1 - k; if (lv > L.maskRight[m]) L.maskRight[m] = lv; }
  };
  const at = w.beams[step], wide = Math.min(nb, Math.max(1, spec.width)), base = Math.min(at, nb - wide);
  // (the slide: the note before's beam to this one's, where the note slides in)
  const slides = show.slide && spec.line ? slidesOf(show, spec.follow) : null, hit = w.first + step;
  const u = slides && step > 0 && slides[hit] && hits[hit] && hits[hit][0] <= t ? slideAt(hits[hit][0], hits[hit - 1][0], hits[hit + 1]?.[0] ?? Infinity, t) : 1;
  if (u < 1) drawSlide(put, Math.min(w.beams[step - 1], nb - wide), base, u, 1, wide, 0, () => 1);
  else for (let k = 0; k < wide; k++) put(base + k, 1);
  const beat = show.grid.beatOf(t);
  for (let q = 1; q <= Math.min(spec.trail, step); q++) {
    const left = hits[w.first + step - q + 1];
    if (!left) break;
    put(w.beams[step - q], Math.exp(-(beat - show.grid.beatOf(left[0])) / spec.release));
  }
}

/** The first note whose onset is at or after t (notes.length if none), by binary search. */
function firstNoteFrom(notes: LaneNotes, t: number): number {
  let lo = 0, hi = notes.length;
  while (lo < hi) { const m = (lo + hi) >> 1; if (notes[m][0] < t) lo = m + 1; else hi = m; }
  return lo;
}
/** The keys a pitch plays on a keyboard of `members` projectors of `nb` beams each: [member position from the
 *  audience's left, beam from that projector's left], or null outside [lo, hi]. */
export function keyOf(pitch: number, lo: number, hi: number, members: number, nb: number): [number, number] | null {
  if (pitch < lo || pitch > hi) return null;
  const k = Math.round(((pitch - lo) / (hi - lo)) * (members * nb - 1));
  return [Math.floor(k / nb), k % nb];
}
/** A note struck in an arpeggio rings on as a string (the owner, 2026-11-16, of a pattern for each way a part plays:
 *  "lets try it out"): once its own release has taken it under `level` it holds there, fading over `beats` beats, so
 *  the chord the part is breaking shows on the fan as its notes are played (a harp's strings), and only the beams it
 *  played: the rest of the fan stays dark. */
export const RING = { level: 0.3, beats: 4 };
/** The beats over which a held key settles from 1 to 1 less its mask's `lift`. */
export const LIFT_BEATS = 0.5;
/** The slide (the owner, 2026-11-21, of the suggestion that a note running straight into the next could be reached by
 *  the light travelling to it: "lets look at the slide?"). Which notes slide in: one that starts no more than `gap`
 *  seconds after the note before it ends (the transcription writes 83 % of a guitar's steps and 72 % of a piano's
 *  touching the next, so this screens out little but a real break), `semis` semitones from it at the most (a leap
 *  still jumps), and not in a bar the sheet's `playing` reads as chords or an arpeggio (a strum's top note or a
 *  broken chord is not a line moving). How: from the note before's place to its own, the head of the light easing
 *  out (quick to leave, gentle to arrive) over `secs` seconds, or `of` the time from the note before's start, or `of`
 *  the time to the next note's, whichever is shortest, so it has always arrived before the next note sets off (first
 *  0.12 s and four tenths; the owner, having watched it: "lengthen the slide a bit, it's too subtle"); the beams it passes glowing at `wake` of the
 *  note's level, fading as it arrives. */
export const SLIDE = { gap: 0.06, semis: 5, secs: 0.2, of: 0.6, wake: 0.4 };
/** Which notes of a lane (as the mask plays it) slide in (SLIDE), 1 a note; read once a lane. */
function slidesOf(show: Show, lane: string): Uint8Array | null {
  const had = show.slides[lane];
  if (had) return had.length ? had : null;
  const notes = show.notes[lane];
  if (!notes?.length) { show.slides[lane] = new Uint8Array(0); return null; }
  const how = show.playing[lane.split("~")[0]];
  const out = new Uint8Array(notes.length);
  for (let i = 1; i < notes.length; i++) {
    const p = notes[i - 1], n = notes[i], step = Math.abs(n[2] - p[2]);
    if (n[0] - p[1] > SLIDE.gap || step < 1 || step > SLIDE.semis) continue;
    if (how) { const at = show.grid.locate(n[0]).bar; const kind = at ? how.kinds[at.i - how.from] : undefined; if (kind === "c" || kind === "a") continue; }
    out[i] = 1;
  }
  show.slides[lane] = out;
  return out;
}
/** How far through its slide a note is at t (0 at its start .. 1 arrived), from its start `on`, the note before's
 *  start `was` and the next note's `next` (Infinity for none); 1 where it has arrived. */
export function slideAt(on: number, was: number, next: number, t: number): number {
  const d = Math.min(SLIDE.secs, SLIDE.of * Math.max(0, on - was), SLIDE.of * Math.max(0, next - on));
  return d > 0 ? Math.min(1, Math.max(0, (t - on) / d)) : 1;
}
/** A note's light on its way along a fan: from beam `from` to beam `to`, `u` of the way through its slide (eased
 *  out), its shape (`weight(j)` for the j-th of its `w` beams, the j-th at `pos - below + j`) at a place between two
 *  beams shared between them, and the beams it has passed glowing at SLIDE.wake of `lv`, fading as it arrives. At u
 *  1 it is the note's own shape on its own key. */
function drawSlide(put: (k: number, lv: number) => void, from: number, to: number, u: number, lv: number, w: number, below: number, weight: (j: number) => number): void {
  const e = 1 - (1 - u) * (1 - u), pos = from + (to - from) * e;
  if (e < 1) { const a = Math.min(from, pos), z = Math.max(from, pos); for (let k = Math.ceil(a - 1e-9); k <= Math.floor(z + 1e-9); k++) put(k, lv * SLIDE.wake * (1 - e)); }
  for (let j = 0; j < w; j++) {
    const x = pos - below + j, k = Math.floor(x + 1e-9), f = Math.max(0, x - k), g = lv * weight(j);
    put(k, g * (1 - f));
    if (f > 1e-9) put(k + 1, g * f);
  }
}

/** Which notes of a lane (as the keys play it: its line, `name~line`, read as the lane) were struck in a bar the
 *  sheet's `playing` reads as an arpeggio; read once a lane. */
function ringsOf(show: Show, lane: string): Uint8Array | null {
  const had = show.rings[lane];
  if (had) return had.length ? had : null;
  const how = show.playing[lane.split("~")[0]], notes = show.notes[lane];
  if (!how || !notes?.length || !how.kinds.includes("a")) { show.rings[lane] = new Uint8Array(0); return null; }
  const out = new Uint8Array(notes.length);
  notes.forEach((n, i) => { const at = show.grid.locate(n[0]).bar; if (at && how.kinds[at.i - how.from] === "a") out[i] = 1; });
  show.rings[lane] = out;
  return out;
}

/** A `keys` mask at t for one pair: its left (or centre) member's beams in L.mask, its right member's in
 *  L.maskRight. A left member's beam 0 is its outer, leftmost beam (a positive pan turns inward); the right
 *  member is mirrored, so its beam 0 is the rightmost. */
export function applyKeys(show: Show, pair: PairDef, spec: MaskSpec, L: LaserPatternState, nb: number, t: number): void {
  const dim = 1 - spec.depth;
  L.mask.fill(dim, 0, nb); L.maskRight.fill(dim, 0, nb); L.split = !pair.centre;
  const notes = show.notes[spec.lane];
  if (!notes?.length) return;
  const lanePairs = LANE_PAIRS.get(pair.lane) ?? [pair];
  const n = lanePairs.length;
  const order = memberChaseSteps(n, lanePairs.some((p) => p.centre), "left-right").flat();
  const posL = order.indexOf(pair.index), posR = pair.centre ? -1 : order.indexOf(pair.index + n);
  const beatNow = show.grid.beatOf(t);
  // the notes that can still glow: onsets within the last eight releases (and, sustained, the last eight seconds; and
  // ringing, two of its fades)
  const rings = ringsOf(show, spec.lane);
  const from = Math.min(show.grid.walk(t, -8 * spec.release), spec.sustain ? t - 8 : Infinity, rings ? show.grid.walk(t, -2 * RING.beats) : Infinity);
  /** a note's level at its age: its release, or where it rings, the string's hold */
  const ringing = (i: number, level: number, vel: number, age: number) => (rings && rings[i] ? Math.max(level, vel * RING.level * Math.exp(-age / RING.beats)) : level);
  // `width`: the beams one note lights, centred on its key and running on across the keyboard into the next
  // projector where it must (a fuller note where an instrument plays alone; the owner, 2026-11-08: "utilize more per
  // note sometimes, depending on how solo that instrument is"), the neighbours at four fifths
  const w = Math.max(1, spec.width), below = Math.floor((w - 1) / 2), total = order.length * nb;
  if (spec.each) {
    // the whole keyboard on this pair's own fans: every projector could play the part alone, and a member chase says
    // which does (the owner, 2026-11-12: at a solo's speed the notes were "each ... on a fully different emitter")
    const put = (k: number, lv: number) => {
      if (k < 0 || k > nb - 1) return;
      if (lv > L.mask[k]) L.mask[k] = lv;
      if (!pair.centre) { const b = nb - 1 - k; if (lv > L.maskRight[b]) L.maskRight[b] = lv; }
    };
    // (the notes that can still show: a glide weighs them over eight of its beats, a held note sounds as long as it does)
    const back = Math.min(from, spec.glide > 0 ? show.grid.walk(t, -8 * spec.glide) : Infinity, spec.swell > 0 ? t - 8 : Infinity);
    let gliding = false, gFrom = 0, gTo = 0, gSince = 0, glow = 0;
    // (the slide: a line played note by note, not one that glides)
    const slides = show.slide && spec.line && spec.glide === 0 ? slidesOf(show, spec.lane) : null;
    for (let i = firstNoteFrom(notes, back); i < notes.length && notes[i][0] <= t; i++) {
      const [on, off, pitch, vel] = notes[i];
      const p = Math.min(spec.hi, Math.max(spec.lo, pitch)), beatOn = show.grid.beatOf(on), age = beatNow - beatOn;
      // (`lift`: a held note comes in at 1 and settles a little under it, so each new note of a held line is a small
      // lift; it fades from where it stood)
      const settle = spec.sustain && spec.lift > 0 ? 1 - spec.lift * (1 - Math.exp(-(Math.min(beatNow, show.grid.beatOf(off)) - beatOn) / LIFT_BEATS)) : 1;
      const level = vel * settle * (spec.sustain && t < off ? 1 : Math.exp(-(beatNow - show.grid.beatOf(spec.sustain ? off : on)) / spec.release));
      const k0 = keyOf(p, spec.lo, spec.hi, 1, nb)![1];
      // a held note opens the fan from its key, and closes over the release once it ends (it is held until it stops
      // or the line's next note starts: a chord's long note under a moving line is not a held note)
      if (spec.swell > 0) {
        const end = Math.min(off, i + 1 < notes.length ? notes[i + 1][0] : Infinity);
        const beatOff = show.grid.beatOf(end), held = Math.min(beatNow, beatOff) - beatOn;
        if (held > spec.swell) {
          const reach = Math.min(1, (held - spec.swell) / spec.swell) * (nb - 1) * spec.reach, fade = t < end ? 1 : Math.exp(-(beatNow - beatOff) / spec.release);
          if (vel * fade > 0.02) for (let k = Math.ceil(k0 - reach); k <= Math.floor(k0 + reach); k++) put(k, vel * settle * fade * (k === k0 ? 1 : 0.8));
        }
      }
      if (spec.glide > 0) {
        // the contour: the fan's one beam leaves for this note's key from wherever it had got to
        const key = ((p - spec.lo) / (spec.hi - spec.lo)) * (nb - 1);
        gFrom = gliding ? gTo + (gFrom - gTo) * Math.exp(-(beatOn - gSince) / spec.glide) : key;
        gTo = key; gSince = beatOn; gliding = true;
        if (level > glow) glow = level;
        continue;
      }
      if (on < from) continue;   // (older than a plain note shows: it was read for the swell alone)
      const lv = ringing(i, level, vel, age);
      if (slides && slides[i]) {
        const u = slideAt(on, notes[i - 1][0], i + 1 < notes.length ? notes[i + 1][0] : Infinity, t);
        if (u < 1) { drawSlide(put, keyOf(Math.min(spec.hi, Math.max(spec.lo, notes[i - 1][2])), spec.lo, spec.hi, 1, nb)![1], k0, u, lv, w, below, (j) => (j === below ? 1 : 0.8)); continue; }
      }
      for (let k = Math.max(0, k0 - below); k <= Math.min(nb - 1, k0 - below + w - 1); k++) put(k, k === k0 ? lv : lv * 0.8);
    }
    if (gliding) {
      const at = gTo + (gFrom - gTo) * Math.exp(-(beatNow - gSince) / spec.glide), half = Math.max(1, w);
      for (let k = Math.max(0, Math.floor(at - half)); k <= Math.min(nb - 1, Math.ceil(at + half)); k++) put(k, glow * Math.max(0, 1 - Math.abs(k - at) / half));
    }
    return;
  }
  for (let i = firstNoteFrom(notes, from); i < notes.length && notes[i][0] <= t; i++) {
    const [on, off, pitch, vel] = notes[i];
    const key = keyOf(pitch, spec.lo, spec.hi, order.length, nb);
    if (!key) continue;
    const k0 = key[0] * nb + key[1];
    const level = ringing(i, vel * (spec.sustain && t < off ? 1 : Math.exp(-(beatNow - show.grid.beatOf(spec.sustain ? off : on)) / spec.release)), vel, beatNow - show.grid.beatOf(on));
    for (let k = Math.max(0, k0 - below); k <= Math.min(total - 1, k0 - below + w - 1); k++) {
      const m = Math.floor(k / nb), j = k % nb;
      if (m !== posL && m !== posR) continue;
      const lv = k === k0 ? level : level * 0.8;
      if (m === posL) { if (lv > L.mask[j]) L.mask[j] = lv; }
      else { const b = nb - 1 - j; if (lv > L.maskRight[b]) L.maskRight[b] = lv; }
    }
  }
}

/** What a sheet's `look` leaves unsaid of the grade (the lasers' power, the bloom's strength, the exposure). */
export const GRADE_DEFAULTS = { laser: 20, bloom: 0.5, exposure: 1 };
/** A `grade` cue's exposure: the least beats it may take to arrive, and the range it is held to. */
export const EXPOSURE_MIN_BEATS = 4, EXPOSURE_RANGE: readonly [number, number] = [0.7, 1.4];

/** The actions whose `fixtures` name fixtures (the others address the wall, the haze, the grade or the camera). */
const FIXTURE_ACTIONS = new Set(["aim", "zoom", "laser", "intensity", "colour", "color", "pulse", "accent", "texture", "shape", "strobe", "chase", "dip"]);
/** The actions that may carry a job (`shape` only as a ballyhoo's `jobs` list, checked in bindSheet). */
const JOB_ACTIONS = new Set(["aim", "zoom", "laser"]);

/** The loaded scene's vocabulary, for binding errors. */
export function describeScene(): string {
  const clusters = [...CLUSTERS.values()].map((c) => `${c.name} (${c.cls}; ${c.jobs.join(", ") || "no jobs"})`);
  const roles = ROLE_MAP.size
    ? `Roles: ${[...ROLE_MAP.values()].map((r) => `${r.role} -> ${r.clusters.join(", ")}`).join("; ")}.`
    : "No role map: the planner's roles bind by cluster and class names.";
  return `scene "${RIG.name}" has clusters: ${clusters.join("; ")}. ${roles} Classes: ${FIXTURE_CLASSES.join(", ")}. Groups: ${SELECTOR_GROUPS.join(", ")}. Selector forms: ${SELECTOR_FORMS}.`;
}

/** A cue sheet that names fixtures or jobs the loaded scene does not have. */
export class BindError extends Error {
  constructor(public sheetName: string, public unknown: string[], public problems: string[]) {
    super(
      `cue sheet "${sheetName}" does not bind to scene "${RIG.name}": ${problems.length} problem${problems.length === 1 ? "" : "s"}.` +
      (unknown.length ? `\nunknown fixtures: ${unknown.join(", ")}` : "") +
      `\n${problems.slice(0, 24).map((p) => `  ${p}`).join("\n")}${problems.length > 24 ? `\n  ... and ${problems.length - 24} more` : ""}` +
      `\n${describeScene()}`,
    );
    this.name = "BindError";
  }
}

/** Every cue of a sheet in time order: the fixture cues and the planner's separate camera track. */
function allCues(sheet: CueSheet): Cue[] { return [...sheet.cues, ...(sheet.camera ?? [])]; }

/** Resolve every fixture name and job of a sheet against the loaded scene; throws BindError listing all the
 *  problems at once (unknown names, clusters named outright and asked for a job they do not do). Returns the
 *  warnings: clusters reached through a ROLE that do not list a job asked of the role hold their aim instead
 *  (the scene's role map put them there, not the sheet; the design doc names no substitute job, and guessing one
 *  would move a mount somewhere the planner did not ask for). The check buildShow runs first. */
export function bindSheet(sheet: CueSheet): string[] {
  const unknown: string[] = [];
  const problems: string[] = [];
  const warnings: string[] = [];
  const held = new Set<string>();
  for (const c of allCues(sheet)) {
    if (!FIXTURE_ACTIONS.has(c.action)) continue;
    const where = `bar ${c.bar} beat ${c.beat} ${c.action}`;
    const job = c.params?.job;
    if (job !== undefined && !JOB_ACTIONS.has(c.action)) problems.push(`${where}: only aim, zoom and laser cues take a job`);
    // a job name is one of the jobs or a focus point the scene declares (focus:<name>)
    const checkJob = (j: unknown, what: string): string | null => {
      if (typeof j !== "string" || !jobOf(j)) { problems.push(`${where}: ${what} must be one of ${JOBS.join(", ")} or focus:<name> (got ${JSON.stringify(j)})`); return null; }
      if (j === "focus") { problems.push(`${where}: ${what} "focus" names its point: focus:<name> (scene "${RIG.name}" has ${focusPoints().join(", ") || "none"})`); return null; }
      if (j.startsWith("focus:") && !JOB_FAMILIES[j]) { problems.push(`${where}: no focus point "${j.slice(6)}" in scene "${RIG.name}" (it has ${focusPoints().join(", ") || "none"})`); return null; }
      return j;
    };
    const jobsAsked: string[] = [];
    if (job !== undefined) { const j = checkJob(job, "job"); if (j) jobsAsked.push(j); }
    // a ballyhoo's jobs are checked like a job cue's, each of them
    if (c.action === "shape" && c.params?.kind === "ballyhoo") {
      const list = c.params.jobs;
      if (!Array.isArray(list) || list.length < 2) problems.push(`${where}: a ballyhoo needs a jobs list of two or more`);
      else for (const j of list) { const ok = checkJob(j, "ballyhoo job"); if (ok) jobsAsked.push(ok); }
    }
    for (const sel of c.fixtures) {
      let selection;
      try { selection = resolveSelector(sel); } catch (e) {
        if (!(e instanceof UnknownFixtureError)) throw e;
        if (!unknown.includes(sel)) unknown.push(sel);
        problems.push(`${where}: ${e.message}`);
        continue;
      }
      if (jobsAsked.length && (JOB_ACTIONS.has(c.action) || c.action === "shape")) for (const jn of jobsAsked) {
        const j = jobOf(jn)!;
        for (const name of new Set(selection.pairs.map((p) => p.lane))) {
          const cluster = CLUSTERS.get(name)!;
          if (cluster.jobs.includes(j)) continue;
          const jobs = cluster.jobs.join(", ") || "none";
          if (selection.role) {
            const key = `${selection.role}|${name}|${j}`;
            if (!held.has(key)) { held.add(key); warnings.push(`role "${selection.role}" asked for job "${j}" (first at ${where}): cluster "${name}" does not do it (its jobs: ${jobs}) and holds its aim`); }
          } else problems.push(`${where} ${sel}: cluster "${name}" does not do job "${j}" (its jobs: ${jobs})`);
        }
      }
    }
  }
  if (problems.length) throw new BindError(sheet.track ?? "sheet", unknown, problems);
  return warnings;
}

/** The selectors that address lasers in the loaded scene (the laser clusters, the roles that map to them, the
 *  group and the class), for the looks' expansion. */
function laserSelectors(): Set<string> {
  const s = new Set<string>(["lasers", "laser", "class:laser"]);
  for (const c of CLUSTERS.values()) if (c.cls === "laser") { s.add(c.name); s.add(`cluster:${c.name}`); }
  for (const [role, d] of ROLE_MAP) if (d.cls === "laser") { s.add(role); s.add(`role:${role}`); }
  return s;
}

/** A sheet with its sections expanded into flat cues (looks.ts), the expanded cues first so a flat cue at the same
 *  beat wins; a sheet without sections comes back as it is. */
export function flattenSheet(sheet: CueSheet, grid: BeatGrid): CueSheet {
  const withLooks = sheet as SheetWithLooks;
  if (!withLooks.sections?.length) return sheet;
  return { ...sheet, cues: [...expandSections(withLooks, grid, laserSelectors()), ...sheet.cues] };
}

export function buildShow(rawSheet: CueSheet, gridData: GridData): Show {
  if (!CAMERA_PRESETS.wide) throw new Error(`scene "${RIG.name}" has no "wide" camera preset (the show starts on it)`);
  // a sheet may start before the map's first bar (lead-in bars over a beatless opening; withLeadIn)
  const grid = new BeatGrid(withLeadIn(gridData.bars, rawSheet.bars[0]));
  const sheet = flattenSheet(rawSheet, grid);
  const bindWarnings = bindSheet(sheet);
  const warnings: string[] = [...bindWarnings];
  /** the band's close shots from the sheet's band, when a cue names one the scene's presets do not hold */
  let closeShots: Record<string, { pos: RGB; look: RGB; fov?: number }> | null = null;
  const bandCameras = () => (closeShots ??= rawSheet.band ? closeCameras(stageSet(rawSheet.band), CAMERA_PRESETS.mid ?? CAMERA_PRESETS.wide) : {});
  const warn = (m: string) => warnings.push(m);
  const first = grid.bar(sheet.bars[0]);
  const last = grid.bar(sheet.bars[1]);

  const pairs = new Map<string, PairChannels>();
  for (const pair of PAIRS) {
    pairs.set(pair.id, {
      pair,
      pan: new ScalarTrack(pair.home.pan), tilt: new ScalarTrack(pair.home.tilt), zoom: new ScalarTrack(pair.home.zoom), late: new SideLateTrack(),
      intensity: new ScalarTrack(0), colour: new Vec3Track([1, 1, 1]), pulse: new PulseTrack(),
      accent: new AccentTrack(), chase: new ChaseTrack(), strobe: new StrobeTrack(), colourPattern: new ColourPatternTrack(), dip: new DipTrack(),
      beams: new StepTrack<number>(pair.laser?.beams ?? 1), width: new ScalarTrack(pair.laser?.width ?? 0.05), palette: new StepTrack<RGB[] | null>(null),
      ring: new ScalarTrack(0), roll: new ScalarTrack(0), rippleAmp: new ScalarTrack(0), laserPattern: new LaserPatternTrack(), blade: new ScalarTrack(0),
      shape: new ShapeTrack(),
    });
  }
  const noise = sheet.look?.haze_noise ?? {};
  const show: Show = {
    grid,
    // a sheet that runs to the grid's last bar plays on to the track's end (the ring-out past the last beat, over
    // which the grid extrapolates its last beat's length), so a ballad's final chord is heard out
    window: { start: first.start, end: last.i === grid.bars[grid.bars.length - 1].i ? Math.max(last.end, gridData.end ?? 0) : last.end, firstBar: first.i, lastBar: last.i },
    lanes: { ...(gridData.lanes ?? {}), ...(gridData.kick && !gridData.lanes?.kick ? { kick: gridData.kick } : {}), ...(gridData.snare && !gridData.lanes?.snare ? { snare: gridData.snare } : {}) },
    pairs,
    wall: { intensity: new ScalarTrack(0), colour: new Vec3Track([1, 0.2, 0.1]), pattern: new ScalarTrack(0), programme: new StepTrack<WallProgramme | null>(null), light: new ScalarTrack(0) },
    haze: new ScalarTrack(sheet.look?.haze ?? 0.05),
    hazeNoise: { amount: new ScalarTrack(noise.amount ?? 0), scale: new ScalarTrack(noise.scale ?? 7), wind: new Vec3Track(noise.wind ?? [0.6, 0.15, 0.3]) },
    grade: { laser: new ScalarTrack(sheet.look?.laser_power ?? GRADE_DEFAULTS.laser), bloom: new ScalarTrack(sheet.look?.bloom ?? GRADE_DEFAULTS.bloom), exposure: new ScalarTrack(sheet.look?.exposure ?? GRADE_DEFAULTS.exposure) },
    camera: { pos: new Vec3Track(CAMERA_PRESETS.wide.pos), look: new Vec3Track(CAMERA_PRESETS.wide.look), fov: new ScalarTrack(CAMERA_PRESETS.wide.fov ?? 48), roll: new ScalarTrack(0), cuts: [], shots: [] },
    // (the show's own record: a lane's line is added to it where a cue asks, `lineLane`, and the grid stays as it was)
    notes: { ...(gridData.notes ?? {}) },
    playing: sheet.playing ?? {},
    rings: {},
    heard: (rawSheet as { heard?: unknown }).heard === true,
    slide: (rawSheet as { slide?: unknown }).slide === true,
    slides: {},
    picking: (rawSheet as { picking?: unknown }).picking === true,
    bandLight: null,
    crowd: null,
    warnings,
  };
  show.bandLight = bandLightOf((rawSheet as { band_light?: BandLightSheet }).band_light, grid, show.window.end, warn);
  show.crowd = crowdShowOf((rawSheet as { crowd?: CrowdSheet }).crowd, grid, warn);
  drumLanes(show, rawSheet.drums);

  // the camera track is built first (its cues are independent of the fixtures), so the blinder job can read where
  // the camera is and will be at any time; then the fixture, wall and haze cues in time order
  const sorted = allCues(sheet).map((c, i) => ({ c, i, t: grid.timeAt(c.bar, c.beat) })).sort((a, b) => a.t - b.t || a.i - b.i);
  const cues = [...sorted.filter((x) => x.c.action === "camera"), ...sorted.filter((x) => x.c.action !== "camera")];

  // The blinder job: a pair aimed at the camera keeps following it until its next aim. Each camera event inside
  // that window (a cut: the heads leave at the cut and arrive as fast as the slew allows; a creep: they track it
  // over its duration) becomes a move on the pair's pan and tilt. The window closes when a later cue re-aims the
  // pair, or at the end of the show.
  const blinding = new Map<string, { from: number; fan: number; label: string }>();
  const cameraAt = (time: number): RGB => show.camera.pos.valueAt(time);
  const closeBlinder = (pair: PairDef, ch: PairChannels, until: number) => {
    const open = blinding.get(pair.id);
    if (!open) return;
    blinding.delete(pair.id);
    const slew = SLEW[pair.cls];
    for (const seg of show.camera.pos.segments()) {
      if (seg.t0 <= open.from + 1e-9 || seg.t0 >= until - 1e-9) continue;
      // (a creep still running when the next aim takes the pair back is not tracked: the heads hold where they look,
      // and the aim leaves from there in its own time. Tracked to its end, the follow arrived after the aim's move had
      // to leave, and the aim warned of no travel time: Blackstar at seed 1234, a lens stare at 119 under a creep from
      // 122 to 126)
      if (seg.t1 > until + 1e-9) continue;
      const aim = jobAim(pair, "blinder", open.fan, seg.v1);
      const panDur = Math.abs(aim.pan - ch.pan.lastTarget()) / slew.pan + slew.accelTime;
      const tiltDur = Math.abs(aim.tilt - ch.tilt.lastTarget()) / slew.tilt + slew.accelTime;
      const creep = Math.max(0, seg.t1 - seg.t0);
      ch.pan.addStart(seg.t0, aim.pan, Math.max(creep, panDur), "inout");
      ch.tilt.addStart(seg.t0, aim.tilt, Math.max(creep, tiltDur), "inout");
    }
  };

  /** where the camera's shot has travelled (its preset, how far along its track, how far up its crane): a move that
   *  names neither keeps it */
  let travel = { preset: "wide", track: 0, lift: 0 };
  for (const { c, t } of cues) {
    const durBeats = c.duration_beats ?? 0;
    const easing: Easing = c.easing ?? "inout";
    const p = c.params ?? {};
    const label = `cue bar ${c.bar} beat ${c.beat} ${c.action}`;
    const fadeEnd = grid.walk(t, durBeats);
    // a laser cue's mechanical move may take its own time (`move_beats`), apart from its fades: a look that snaps
    // its light in on the downbeat can still let the fans travel there over the beats before it (the owner,
    // 2026-11-09: large groups of lasers snapping at a look change moved too fast)
    const moveBeats = c.action === "laser" ? num(p.move_beats) : undefined;
    const moveDur = t - grid.walk(t, -(moveBeats !== undefined && moveBeats >= 0 ? moveBeats : durBeats));

    switch (c.action) {
      case "aim": case "zoom": case "laser": {
        const pan = num(p.pan), fan = num(p.fan), tilt = num(p.tilt);
        const job = typeof p.job === "string" ? (p.job as JobName) : undefined;
        const preset = p.preset === true;
        if (job && (pan !== undefined || tilt !== undefined)) warn(`${label}: pan/tilt ignored, the job "${job}" sets them (fan is the spread)`);
        // the laser formation's pattern parameters, parsed once per cue (their warnings are the cue's, not a pair's)
        const ripple = c.action === "laser" ? rippleParam(p.ripple, warn, label) : undefined;
        const mask = c.action === "laser" ? maskParam(p.mask, warn, label) : undefined;
        // `line`: the lane's line stands in for the lane
        if (mask?.line) { if (mask.pattern === "keys") mask.lane = lineLane(show, mask.lane); else if (mask.follow) mask.follow = lineLane(show, mask.follow); }
        else if ((show.heard || show.picking) && mask?.pattern === "keys" && mask.lane) mask.lane = heardLane(show, mask.lane);
        // `rest`: where the lane rests, its stand-ins (each read as the lane is: its line, as heard)
        if (mask?.rest.length) {
          const as = (l: string) => (mask.line ? lineLane(show, l) : (show.heard || show.picking) && mask.pattern === "keys" ? heardLane(show, l) : l);
          if (mask.pattern === "keys" && mask.lane) mask.lane = restLane(show, mask.lane, mask.rest.map(as));
          else if (mask.follow) mask.follow = restLane(show, mask.follow, mask.rest.map(as));
        }
        if (mask?.pattern === "keys" && mask.lane && !show.notes[mask.lane]?.length) warn(`${label}: the keys play "${mask.lane}" but the grid's map has no notes for it (it has ${Object.keys(show.notes).join(", ") || "none"})`);
        // `stagger` (beats): each cluster's pairs arrive one after another instead of together, a step apart, in
        // `stagger_order` (outside-in by default, inside-out, or random with `seed`): a front running along the truss
        // (the old app's zipper and sunrise; the owner, 2026-11-08: "we haven't unlocked the full range of motion").
        // A pair is one object, so the mirror stays exact; the first pair arrives on the cue's beat.
        // the aim's shape along the row (a comb, a wave, a scatter of the fan; a tilt profile; a twin focus)
        const shape = aimShapeParam(p, warn, label);
        const stagger = num(p.stagger) ?? 0;
        const sOrder = p.stagger_order === "inside-out" || p.stagger_order === "random" || p.stagger_order === "left-right" || p.stagger_order === "right-left" ? p.stagger_order : "outside-in";
        if (p.stagger_order !== undefined && !["outside-in", "inside-out", "random", "left-right", "right-left"].includes(String(p.stagger_order))) warn(`${label}: unknown stagger_order ${JSON.stringify(p.stagger_order)} (outside-in, inside-out, random, left-right, right-left)`);
        let warnedFront = false;
        for (const sel of c.fixtures) for (const pair of selectPairs(sel)) {
          const ch = pairs.get(pair.id)!;
          // a role's cluster that does not do the job holds (bindSheet reported it); a cluster named outright failed binding
          if (job && !CLUSTERS.get(pair.lane)!.jobs.includes(jobOf(job)!)) continue;
          const slew = SLEW[pair.cls];
          const minDur = (delta: number, vmax: number) => Math.abs(delta) / vmax + slew.accelTime;
          // a `move_beats` travel is as long as the room allows: where the pair's last move landed later than that, it
          // leaves from there (a look's glide is a wish, not a claim on the beats before it)
          const fit = (track: { lastArrival(): number }, at: number) => (moveBeats !== undefined ? Math.min(moveDur, Math.max(0, at - track.lastArrival())) : moveDur);
          const angle = num(p.angle) ?? num(p.spread);
          // `preset: true` (the planner's first aim of a class): the pose the rig takes before the song starts, so
          // it is the pair's initial pose, not a move; a preset after the pair has already moved is a plain arrival
          const canPreset = preset && ch.pan.untouched() && ch.tilt.untouched() && (angle === undefined || ch.zoom.untouched());
          if (preset && !canPreset) warn(`${label}: preset after ${pair.id} has already moved; taken as an arrival`);
          // a new aim ends a blinder's camera tracking (the camera moves up to here are scheduled first)
          if (job || pan !== undefined || fan !== undefined || tilt !== undefined) closeBlinder(pair, ch, t);
          let ta = t;
          // a front across the stage: when this pair's later member lands, and which member that is
          let lateAt: number | null = null;
          if (stagger > 0 && !canPreset && (sOrder === "left-right" || sOrder === "right-left")) {
            // the members one at a time from one side of the stage to the other (the old app's zipper and diagonal;
            // the owner, 2026-11-09): the near side's members outer first, the centre head, the far side's inner
            // first. This pair's nearer member is at place `index` of the row, its farther one at the mirror place;
            // the pair's aim arrives with the nearer member and the farther follows it late (SideLateTrack)
            const lane = LANE_PAIRS.get(pair.lane) ?? [pair];
            const nPairs = lane.filter((q) => !q.centre).length;
            const members = 2 * nPairs + (lane.some((q) => q.centre) ? 1 : 0);
            const near = pair.centre ? nPairs : pair.index, far = pair.centre ? nPairs : members - 1 - pair.index;
            const shift = p.stagger_end === true ? -(members - 1) : 0;
            ta = grid.timeOfBeat(grid.beatOf(t) + (near + shift) * stagger);
            if (!pair.centre) lateAt = grid.timeOfBeat(grid.beatOf(t) + (far + shift) * stagger);
          } else if (stagger > 0 && !canPreset) {
            const n = LANE_PAIRS.get(pair.lane)?.length ?? 1;
            const k = sOrder === "inside-out" ? n - 1 - pair.index : sOrder === "random" ? seededShuffle(n, num(p.seed) ?? 1).indexOf(pair.index) : pair.index;
            // `stagger_end`: the front ENDS on the cue's beat (the last pair lands there, the others a step apart
            // before it), so two fronts can meet on a downbeat (the old app's Collide)
            ta = grid.timeOfBeat(grid.beatOf(t) + (p.stagger_end === true ? k - (n - 1) : k) * stagger);
          }
          const aims = job !== undefined || pan !== undefined || fan !== undefined || tilt !== undefined;
          // a pair is busy until a front through it has passed: a move that leaves sooner would jump its late member
          if (aims && !canPreset && ta - moveDur < ch.late.until() - 1e-6 && !warnedFront) { warnedFront = true; warn(`${label}: ${pair.id} moves again ${(ch.late.until() - (ta - moveDur)).toFixed(2)} s before the front crossing the stage has passed it; its far member will jump`); }

          if (job) {
            // a job: the cluster's aim family resolved per pair (bound in bindSheet, so this cannot throw for a listed job);
            // a blinder aims at the camera where it is at this beat and follows it from here
            const aim = jobAim(pair, job, fan ?? 0, job === "blinder" ? cameraAt(t) : undefined, shape);
            if (canPreset) { ch.pan.initial = aim.pan; ch.tilt.initial = aim.tilt; }
            else {
              ch.pan.addArrival(ta, aim.pan, fit(ch.pan, ta), minDur(aim.pan - ch.pan.lastTarget(), slew.pan), easing, warn, `${label} pan ${pair.id}`);
              ch.tilt.addArrival(ta, aim.tilt, fit(ch.tilt, ta), minDur(aim.tilt - ch.tilt.lastTarget(), slew.tilt), easing, warn, `${label} tilt ${pair.id}`);
            }
            if (job === "blinder") blinding.set(pair.id, { from: t, fan: fan ?? 0, label });
          } else {
            if (pan !== undefined || fan !== undefined) {
              // The centre head IS the mirror axis: its pan stays 0 so the lane stays exactly symmetric.
              const target = pair.centre ? 0 : (pan ?? 0) + (fan ?? 0) * fanWeight(pair, shape);
              if (canPreset) ch.pan.initial = target;
              else ch.pan.addArrival(ta, target, fit(ch.pan, ta), minDur(target - ch.pan.lastTarget(), slew.pan), easing, warn, `${label} pan ${pair.id}`);
            }
            if (tilt !== undefined) {
              const lifted = tilt + (shape?.tiltFan ? shape.tiltFan * tiltWeight(pair, shape) : 0);
              if (canPreset) ch.tilt.initial = lifted;
              else ch.tilt.addArrival(ta, lifted, fit(ch.tilt, ta), minDur(lifted - ch.tilt.lastTarget(), slew.tilt), easing, warn, `${label} tilt ${pair.id}`);
            }
          }
          if (aims && lateAt !== null) {
            // the far member waits from where the pair's move begins: the earlier of the pan's and the tilt's own
            // starts (the class's slew may have them leave before the cue's duration asks)
            const began = (track: ScalarTrack) => { const segs = track.segments(); for (let i = segs.length - 1; i >= 0; i--) if (Math.abs(segs[i].t1 - ta) < 1e-9) return segs[i].t0; return ta; };
            ch.late.add({ t0: Math.min(began(ch.pan), began(ch.tilt), ta), t1: lateAt, side: sOrder === "left-right" ? 1 : 0, delay: lateAt - ta });
          }
          if (angle !== undefined) {
            if (canPreset) ch.zoom.initial = angle;
            else ch.zoom.addArrival(t, angle, fit(ch.zoom, t), minDur(angle - ch.zoom.lastTarget(), slew.zoom), easing, warn, `${label} zoom ${pair.id}`);
          }
          if (c.action === "laser") {
            const v = num(p.intensity); if (v !== undefined) ch.intensity.addStart(t, v, fadeEnd - t, "linear");
            // one colour (hex/rgb) sets the colour channel and clears any palette; `colours` sets the per-beam palette
            const col = colourParam(p); if (col) { ch.colour.addStart(t, col, fadeEnd - t, "linear"); ch.palette.addStart(t, null, 0); }
            const pal = paletteParam(p); if (pal !== undefined) ch.palette.addStart(t, pal, 0);
            const beams = num(p.beams); if (beams !== undefined) ch.beams.addStart(t, beams, 0);
            const width = num(p.width); if (width !== undefined) ch.width.addStart(t, width, fadeEnd - t, "linear");
            // `blade` (degrees): each beam a flat blade of light that wide in the fan's plane, a sheet laser (the
            // owner's reference photo, 2026-11-08); it opens and closes over the cue's duration like the width
            const blade = num(p.blade); if (blade !== undefined) ch.blade.addStart(t, Math.max(0, Math.min(60, blade)), fadeEnd - t, "linear");
            // the formation: a ring's half-angle and the roll's static angle are mechanical (galvo-fast), the
            // ripple's amplitude fades in; the spin rate, the ripple's motion, the mask and the colour chase are a
            // pattern segment counted in beats from this cue
            const ring = num(p.ring); if (ring !== undefined) ch.ring.addArrival(t, ring, fit(ch.ring, t), minDur(ring - ch.ring.lastTarget(), slew.zoom), easing, warn, `${label} ring ${pair.id}`);
            // `roll` is where the formation sits when the cue lands, whatever it spun before: the spin accumulated so
            // far is folded into the move, which takes the short way round (at most half a turn), so a fan that spun
            // as a windmill or a tunnel lands level when it goes flat, with no jump (until 2026-11-08 a spin's angle
            // stayed in the fan after `roll: 0`, leaving the flat fans tilted)
            const roll = num(p.roll);
            if (roll !== undefined) {
              const prev = ch.laserPattern.active(t);
              const spinNow = prev ? prev.rollBase + prev.rollRate * (grid.beatOf(t) - prev.beat0) : 0;
              const s0 = ch.roll.lastTarget();
              let target = roll - spinNow;
              target += 360 * Math.round((s0 - target) / 360);
              ch.roll.addArrival(t, target, fit(ch.roll, t), minDur(target - s0, slew.pan), easing, warn, `${label} roll ${pair.id}`);
            }
            if (ripple !== undefined) ch.rippleAmp.addStart(t, ripple ? ripple.amplitude : 0, fadeEnd - t, "linear");
            if (ripple !== undefined || mask !== undefined || p.roll_rate !== undefined || p.colour_rate !== undefined) {
              const prev = ch.laserPattern.active(t);
              const beat = grid.beatOf(t);
              ch.laserPattern.add({
                t0: t, beat0: beat,
                mask: mask !== undefined ? mask : prev?.mask ?? null,
                rollRate: num(p.roll_rate) ?? prev?.rollRate ?? 0,
                rollBase: prev ? prev.rollBase + prev.rollRate * (beat - prev.beat0) : 0,
                ripple: ripple !== undefined ? (ripple ? { speed: ripple.speed, phase: ripple.phase } : null) : prev?.ripple ?? null,
                colourRate: num(p.colour_rate) ?? prev?.colourRate ?? 0,
              });
            }
          }
        }
        break;
      }
      case "intensity": {
        const v = num(p.value) ?? 1;
        for (const sel of c.fixtures) for (const pair of selectPairs(sel)) pairs.get(pair.id)!.intensity.addStart(t, v, fadeEnd - t, c.easing ?? "linear");
        break;
      }
      case "dip": {
        // the lit level x `to` for duration_beats, then as it was (the breath before an arrival)
        const to = num(p.to);
        if (to === undefined || to < 0 || to > 1) { warn(`${label}: a dip needs \`to\` between 0 and 1`); break; }
        if (!(fadeEnd > t)) { warn(`${label}: a dip needs a duration`); break; }
        for (const sel of c.fixtures) for (const pair of selectPairs(sel)) pairs.get(pair.id)!.dip.add({ t0: t, t1: fadeEnd, to });
        break;
      }
      case "colour": case "color": {
        // one colour fades the colour track; `chase` { colours, rate, order, seed } or `rainbow` { speed, saturation }
        // runs a pattern across each cluster's members for duration_beats (0 = to the end of the window)
        const col = colourParam(p);
        const chaseSpec = p.chase, rainbowSpec = p.rainbow;
        if (!col && chaseSpec === undefined && rainbowSpec === undefined) { warn(`${label}: no colour given`); break; }
        if (col) for (const sel of c.fixtures) for (const pair of selectPairs(sel)) pairs.get(pair.id)!.colour.addStart(t, col, fadeEnd - t, "linear");
        let pattern: ColourPattern | null = null;
        const t1 = durBeats > 0 ? fadeEnd : show.window.end;
        if (chaseSpec !== undefined) {
          const o = typeof chaseSpec === "object" && chaseSpec !== null ? (chaseSpec as Record<string, unknown>) : {};
          const colours = paletteParam(o) ?? null;
          if (!colours || colours.length < 2) warn(`${label}: a colour chase needs two or more colours`);
          else pattern = { t0: t, t1, beat0: grid.beatOf(t), kind: "chase", colours, rate: num(o.rate) ?? 1, order: orderParam(o.order, warn, label), seed: num(o.seed) ?? 1, speed: 1, saturation: 1 };
          if (pattern && pattern.rate <= 0) { warn(`${label}: colour chase rate must be positive`); pattern.rate = 1; }
        } else if (rainbowSpec !== undefined) {
          const o = typeof rainbowSpec === "object" && rainbowSpec !== null ? (rainbowSpec as Record<string, unknown>) : {};
          const speed = num(o.speed) ?? 8;
          if (speed === 0) warn(`${label}: rainbow speed is beats per turn (0 holds the rainbow still)`);
          pattern = { t0: t, t1, beat0: grid.beatOf(t), kind: "rainbow", colours: [], rate: 0, order: "linear", seed: 1, speed, saturation: Math.min(1, Math.max(0, num(o.saturation) ?? 1)) };
        }
        if (pattern) for (const sel of c.fixtures) for (const pair of selectPairs(sel)) pairs.get(pair.id)!.colourPattern.add({ ...pattern });
        break;
      }
      case "pulse": {
        const channel = (p.channel === "fan" ? "fan" : "intensity") as Pulse["channel"];
        const follow = withRest(show, laneParam(p.follow, show.lanes, warn, label), p.rest);
        if (follow && !show.lanes[follow].length) warn(`${label}: follows the ${follow} but the grid's map has no ${follow} hits; the grid's beats drive it`);
        const pulse: Pulse = { t0: t, t1: durBeats > 0 ? fadeEnd : show.window.end, channel, subdivision: num(p.subdivision) ?? 1, depth: num(p.depth) ?? 0.5, decay: num(p.decay) ?? 4, follow: follow && show.lanes[follow].length ? follow : undefined, velocity: p.velocity !== false };
        for (const sel of c.fixtures) for (const pair of selectPairs(sel)) pairs.get(pair.id)!.pulse.add({ ...pulse });
        break;
      }
      case "accent": {
        // a snare hit: the lit level x (1 + gain) at the beat, released over duration_beats (planner/README.md); with
        // `follow` an accent on every hit of that lane inside the cue's window, each released over `release`
        // beats (0.5) and scaled by the hit's velocity unless `velocity: false`
        const gain = num(p.gain);
        if (gain === undefined) { warn(`${label}: no gain given`); break; }
        const follow = withRest(show, laneParam(p.follow, show.lanes, warn, label), p.rest);
        if (follow) {
          const hits = hitsIn(show.lanes[follow], t, fadeEnd);
          if (!hits.length) warn(`${label}: follows the ${follow} but there is no ${follow} hit in its window`);
          const release = num(p.release) ?? 0.5;
          for (const [time, v] of hits) {
            const accent: Accent = { t0: time, t1: grid.walk(time, release), gain: gain * (p.velocity === false ? 1 : v), easing: c.easing ?? "out" };
            for (const sel of c.fixtures) for (const pair of selectPairs(sel)) pairs.get(pair.id)!.accent.add({ ...accent });
          }
          break;
        }
        const accent: Accent = { t0: t, t1: fadeEnd, gain, easing: c.easing ?? "out" };
        for (const sel of c.fixtures) for (const pair of selectPairs(sel)) pairs.get(pair.id)!.accent.add({ ...accent });
        break;
      }
      case "texture": case "chase": {
        // a chase across each cluster's pairs at `rate` hits per beat in an `order`, `width` steps lit at once, the
        // resting pairs dipped by `depth`, over duration_beats (0 = to the end of the window); `texture` (the
        // planner's hats' rate on a class) is the linear chase of width 1 at depth 0.3
        const isTexture = c.action === "texture";
        // `follow`: a step on each hit of a lane (a chase alone; an unknown lane warns and the rate is taken)
        const follow = isTexture ? undefined : withRest(show, laneParam(p.follow, show.lanes, warn, label), p.rest);
        const rate = num(p.rate) ?? (follow ? 1 : undefined);
        if (rate === undefined || rate <= 0) { warn(`${label}: no rate given`); break; }
        const chase: Chase = {
          t0: t, t1: durBeats > 0 ? fadeEnd : show.window.end, rate, depth: num(p.depth) ?? (isTexture ? 0.3 : 1), beat0: grid.beatOf(t),
          order: isTexture ? "linear" : orderParam(p.order, warn, label), seed: num(p.seed) ?? 1, width: Math.max(1, Math.floor(num(p.width) ?? 1)),
          ...(follow ? { follow } : {}),
          // `start`: the step the chase stands on at its cue (a part's phrase kept on one projector of the row)
          ...(!isTexture && (num(p.start) ?? 0) > 0 ? { start: Math.floor(num(p.start)!) } : {}),
        };
        for (const sel of c.fixtures) for (const pair of selectPairs(sel)) pairs.get(pair.id)!.chase.add({ ...chase });
        break;
      }
      case "strobe": {
        // on/off at `rate` Hz with `duty` on, over duration_beats (default one beat); on, the lit level x `intensity`,
        // or `level` outright (a dark fixture lit by the strobe alone)
        const rate = num(p.rate) ?? 10;
        if (rate <= 0) { warn(`${label}: strobe rate must be positive Hz`); break; }
        const duty = Math.min(0.95, Math.max(0.05, num(p.duty) ?? 0.5));
        const level = num(p.level);
        const strobe: Strobe = { t0: t, t1: durBeats > 0 ? fadeEnd : grid.walk(t, 1), rate, duty, gain: num(p.intensity) ?? 1, level: level !== undefined ? level : null };
        for (const sel of c.fixtures) for (const pair of selectPairs(sel)) pairs.get(pair.id)!.strobe.add({ ...strobe });
        break;
      }
      case "shape": {
        // the shape engine: a waveform on a channel riding on the base aim, with a phase across the cluster's
        // members; a circle (pan and tilt a quarter cycle apart); a can-can (odd and even members half a cycle
        // apart); a ballyhoo (a seeded walk among jobs with an arrival every `rate` beats, expanded into aims)
        const kind = typeof p.kind === "string" ? p.kind : "sine";
        if (!SHAPE_KINDS.includes(kind)) { warn(`${label}: unknown shape kind "${kind}" (${SHAPE_KINDS.join(", ")})`); break; }
        const t1 = durBeats > 0 ? fadeEnd : show.window.end;
        const beat0 = grid.beatOf(t);
        const beatSeconds = grid.timeOfBeat(beat0 + 1) - t;
        if (kind === "ballyhoo") {
          const jobs = (Array.isArray(p.jobs) ? p.jobs : []).filter((j): j is JobName => typeof j === "string" && !!jobOf(j) && j !== "focus");
          if (jobs.length < 2) { warn(`${label}: a ballyhoo needs two or more jobs`); break; }
          const rate = num(p.rate) ?? 1;
          if (rate <= 0) { warn(`${label}: ballyhoo rate must be positive beats per arrival`); break; }
          const seed = num(p.seed) ?? 1;
          const fan = num(p.fan) ?? 0;
          const warnedAccel = new Set<string>();
          // the arrivals' slew shortfalls, summed up per class into one line (a ballyhoo makes dozens of arrivals)
          const short = new Map<string, { n: number; of: number; worst: number }>();
          let pairNo = 0;
          for (const sel of c.fixtures) for (const pair of selectPairs(sel)) {
            const ch = pairs.get(pair.id)!;
            const cluster = CLUSTERS.get(pair.lane)!;
            const doable = jobs.filter((j) => cluster.jobs.includes(jobOf(j)!));
            if (doable.length < 2) continue;   // a role's cluster that cannot do them holds (bindSheet said so)
            closeBlinder(pair, ch, t);
            const slew = SLEW[pair.cls];
            if (rate * beatSeconds < 2 * slew.accelTime && !warnedAccel.has(pair.cls)) { warnedAccel.add(pair.cls); warn(`${label}: an arrival every ${rate} beat${rate === 1 ? "" : "s"} (${(rate * beatSeconds).toFixed(2)} s) is inside the ${pair.cls} class's acceleration time twice over (${(2 * slew.accelTime).toFixed(2)} s); the moves will reverse before they settle`); }
            const tally = short.get(pair.cls) ?? { n: 0, of: 0, worst: 0 };
            short.set(pair.cls, tally);
            const count = (m: string) => { tally.n++; const w = /wants ([\d.]+) s of travel but only ([\d.]+) s/.exec(m); if (w) tally.worst = Math.max(tally.worst, Number(w[1]) - Number(w[2])); };
            // this pair's own walk: a seeded shuffle restarted with a rotation each round, never the same job twice running
            const next = rngJobs(doable, seed + 7919 * pairNo++);
            let last = -1;
            for (let k = 1; ; k++) {
              const ta = grid.timeOfBeat(beat0 + k * rate);
              if (ta > t1 - 1e-6) break;   // the last interval is left for whatever aim follows the ballyhoo
              const j = next(last); last = doable.indexOf(j);
              const aim = jobAim(pair, j, fan, j === "blinder" ? cameraAt(ta) : undefined);
              const dur = Math.min(grid.timeOfBeat(beat0 + k * rate) - grid.timeOfBeat(beat0 + (k - 1) * rate), ta - ch.pan.lastArrival());
              tally.of += 2;
              ch.pan.addArrival(ta, aim.pan, dur, Math.abs(aim.pan - ch.pan.lastTarget()) / slew.pan + slew.accelTime, "inout", count, `${label} pan ${pair.id}`);
              ch.tilt.addArrival(ta, aim.tilt, dur, Math.abs(aim.tilt - ch.tilt.lastTarget()) / slew.tilt + slew.accelTime, "inout", count, `${label} tilt ${pair.id}`);
            }
          }
          for (const [cls, s] of short) if (s.n) warn(`${label}: ${s.n} of ${s.of} ballyhoo moves on the ${cls} class want more travel than ${rate} beat${rate === 1 ? "" : "s"} allow (up to ${s.worst.toFixed(2)} s more); the class slew limit will be exceeded`);
          break;
        }
        const channel = kind === "circle" ? "pan" : kind === "can-can" ? "tilt" : typeof p.channel === "string" && (SHAPE_CHANNELS as readonly string[]).includes(p.channel) ? (p.channel as ShapeChannel) : "tilt";
        if (kind === "path") {
          // `points`: [beat from the cue, degrees] pairs, beats rising; the steepest stretch is held to the class's slew
          const raw = Array.isArray(p.points) ? (p.points as unknown[]) : [];
          const path = raw.filter((x): x is [number, number] => Array.isArray(x) && x.length === 2 && Number.isFinite(x[0]) && Number.isFinite(x[1])).sort((a, b) => a[0] - b[0]);
          if (path.length < 2) { warn(`${label}: a path needs two points or more ([beat, degrees])`); break; }
          if (channel === "intensity") { warn(`${label}: a path rides on pan, tilt, zoom or a laser's ring`); break; }
          const warnedPath = new Set<string>();
          for (const sel of c.fixtures) for (const pair of selectPairs(sel)) {
            if (channel === "ring" && pair.cls !== "laser") continue;   // (a ring is a laser's)
            const limit = slewOn(pair.cls, channel);
            let steep = 0;
            for (let i = 1; i < path.length; i++) { const dt = grid.timeOfBeat(beat0 + path[i][0]) - grid.timeOfBeat(beat0 + path[i - 1][0]); if (dt > 0) steep = Math.max(steep, Math.abs(path[i][1] - path[i - 1][1]) / dt); }
            if (steep > limit && !warnedPath.has(pair.cls)) { warnedPath.add(pair.cls); warn(`${label}: the path moves ${steep.toFixed(0)} deg/s on ${channel}, over the ${pair.cls} class's ${limit} deg/s; the heads cannot follow it`); }
            pairs.get(pair.id)!.shape.add({ t0: t, t1, beat0, wave: "sine", channel, speed: 1, size: 1, phase: 0, env: SLEW[pair.cls].accelTime, quarter: false, path });
          }
          break;
        }
        if (typeof p.channel === "string" && !(SHAPE_CHANNELS as readonly string[]).includes(p.channel)) warn(`${label}: unknown channel "${p.channel}" (${SHAPE_CHANNELS.join(", ")}); tilt taken`);
        const wave: ShapeWave = kind === "saw" || kind === "triangle" ? kind : "sine";
        const speed = num(p.speed) ?? 4;
        if (speed <= 0) { warn(`${label}: speed must be positive beats per cycle`); break; }
        const size = num(p.size) ?? (channel === "intensity" ? 0.5 : 10);
        const sizeTilt = num(p.size_tilt) ?? size;
        const direction = (num(p.direction) ?? 1) < 0 ? -1 : 1;
        const phaseTotal = num(p.phase_total);
        const phasePer = num(p.phase) ?? 0;
        const warnedSlew = new Set<string>();
        for (const sel of c.fixtures) for (const pair of selectPairs(sel)) {
          const ch = pairs.get(pair.id)!;
          const n = LANE_PAIRS.get(pair.lane)?.length ?? 1;
          const per = phaseTotal !== undefined ? (n > 1 ? phaseTotal / (n - 1) : 0) : phasePer;
          const phase = kind === "can-can" ? (pair.index % 2) * 0.5 : (direction * per * pair.index) / 360;
          const slew = SLEW[pair.cls];
          const env = slew.accelTime;
          const gate = (chn: ShapeChannel, amp: number) => {
            if (chn === "intensity") return;
            const limit = slewOn(pair.cls, chn);
            const peak = shapePeakSpeed(wave, amp, speed * beatSeconds);
            const key = `${pair.cls}|${chn}`;
            if (peak > limit && !warnedSlew.has(key)) { warnedSlew.add(key); warn(`${label}: a ${wave} of ${amp} deg over ${speed} beats peaks at ${peak.toFixed(0)} deg/s on ${chn}, over the ${pair.cls} class's ${limit} deg/s; the heads cannot follow it`); }
          };
          if (kind === "circle") {
            gate("pan", size); gate("tilt", sizeTilt);
            ch.shape.add({ t0: t, t1, beat0, wave, channel: "pan", speed, size, phase, env, quarter: false });
            ch.shape.add({ t0: t, t1, beat0, wave, channel: "tilt", speed, size: sizeTilt, phase, env, quarter: true });
          } else {
            gate(channel, size);
            ch.shape.add({ t0: t, t1, beat0, wave, channel, speed, size, phase, env, quarter: false });
          }
        }
        break;
      }
      case "wall": {
        const v = num(p.intensity); if (v !== undefined) show.wall.intensity.addStart(t, v, fadeEnd - t, "linear");
        const col = colourParam(p); if (col) show.wall.colour.addStart(t, col, fadeEnd - t, "linear");
        const pat = num(p.pattern); if (pat !== undefined) show.wall.pattern.addStart(t, pat, 0, "linear");
        // the wall as a light: `light` 0..1 fades like the intensity
        const light = num(p.light); if (light !== undefined) show.wall.light.addStart(t, Math.min(1, Math.max(0, light)), fadeEnd - t, "linear");
        // the wall as a display: `programme` names one (wall.ts) and the rest of the params are its own; `in` and
        // `out` are its fades in beats, `beats` how long it holds (absent = until the next programme); null clears it
        if (p.programme === null) show.wall.programme.addStart(t, null, 0);
        else if (p.programme !== undefined) {
          const name = p.programme;
          if (typeof name !== "string" || !(WALL_PROGRAMMES as readonly string[]).includes(name)) { warn(`${label}: unknown wall programme ${JSON.stringify(name)} (${WALL_PROGRAMMES.join(", ")})`); break; }
          const params: Record<string, unknown> = {};
          for (const [k, val] of Object.entries(p)) if (!["programme", "intensity", "hex", "rgb", "pattern", "light", "in", "out", "beats"].includes(k)) params[k] = val;
          const beats = num(p.beats);
          if (beats !== undefined && beats <= 0) warn(`${label}: wall beats must be positive (absent = until the next programme)`);
          const t1 = beats !== undefined && beats > 0 ? grid.walk(t, beats) : Infinity;
          const fadeIn = Math.max(0, grid.walk(t, num(p.in) ?? 0) - t);
          const fadeOut = Math.max(0, grid.walk(t, num(p.out) ?? 0) - t);
          // the crossfade: a programme with an `in` fade dissolves out the one it replaces (if that one was still
          // showing), each drawn at its own level while the wall's intensity moves between them
          const prev = show.wall.programme.valueAt(t - 1e-6) ?? null;
          show.wall.programme.addStart(t, { name: name as WallProgrammeName, params, t0: t, t1, fadeIn, fadeOut, beat0: grid.beatOf(t), bar0: grid.locate(t + 1e-6).bar?.i, level: v, levelUntil: Math.max(fadeEnd, t + fadeIn), prev: prev && prev.t1 > t ? prev : null }, 0);
        }
        if (v === undefined && !col && pat === undefined && light === undefined && p.programme === undefined) warn(`${label}: no wall parameter given`);
        break;
      }
      case "haze": {
        // density (sigma_t per metre), and the structure: `structure` 0..1, `scale` metres, `wind` [x, y, z] m/s
        const d = num(p.density); if (d !== undefined) show.haze.addStart(t, d, fadeEnd - t, "linear");
        const s = num(p.structure); if (s !== undefined) show.hazeNoise.amount.addStart(t, s, fadeEnd - t, "linear");
        const sc = num(p.scale); if (sc !== undefined) show.hazeNoise.scale.addStart(t, sc, fadeEnd - t, "linear");
        const w = vec3Param(p.wind); if (w) show.hazeNoise.wind.addStart(t, w, fadeEnd - t, "linear");
        if (d === undefined && s === undefined && sc === undefined && !w) warn(`${label}: no haze parameter given`);
        break;
      }
      case "grade": {
        // the picture's grade: `laser_power`, `bloom` (its strength) and `exposure`, each fading over the cue's
        // length. Exposure moves the whole picture, the wall and the stage with the beams, so it is a slow ramp
        // only: four beats and more, inside EXPOSURE_RANGE (docs/TASTE.md: no veil over the picture on the beat)
        const lp = num(p.laser_power); if (lp !== undefined) show.grade.laser.addStart(t, Math.max(0, lp), fadeEnd - t, "linear");
        const bl = num(p.bloom); if (bl !== undefined) show.grade.bloom.addStart(t, Math.max(0, bl), fadeEnd - t, "linear");
        const ex = num(p.exposure);
        if (ex !== undefined) {
          if (durBeats < EXPOSURE_MIN_BEATS) warn(`${label}: exposure moves in ${durBeats} beats (a slow ramp only: ${EXPOSURE_MIN_BEATS} and more)`);
          else {
            if (ex < EXPOSURE_RANGE[0] || ex > EXPOSURE_RANGE[1]) warn(`${label}: exposure ${ex} held to ${EXPOSURE_RANGE[0]}..${EXPOSURE_RANGE[1]}`);
            show.grade.exposure.addStart(t, Math.min(EXPOSURE_RANGE[1], Math.max(EXPOSURE_RANGE[0], ex)), fadeEnd - t, "linear");
          }
        }
        if (lp === undefined && bl === undefined && ex === undefined) warn(`${label}: no grade parameter given`);
        break;
      }
      case "camera": {
        // (a close shot of a player the scene does not hold: placed from the sheet's band, as the page places it,
        // src/band-cameras.ts)
        const preset = typeof p.preset === "string" ? CAMERA_PRESETS[p.preset] ?? bandCameras()[p.preset] : undefined;
        if (typeof p.preset === "string" && !preset) warn(`${label}: unknown camera preset "${p.preset}"`);
        // a creep names its preset and `toward`, the fraction of the way from the preset toward its look point
        // (positions never appear in a planner sheet: the scene's preset decides); `to`/`look`/`fov` coordinates
        // stay the hand-written sheets' business. And where the preset travels (rig.ts CameraPreset): `track`, how far
        // along its dolly track (-1 to 1), and `lift`, how far up its crane (0 to 1). A cut lands where it names, at the
        // preset's own place where it names neither; a move that names neither keeps the shot's (a push in from where
        // the track has taken it)
        const toward = num(p.toward);
        const lookPt = preset?.look;
        const same = typeof p.preset === "string" && p.preset === travel.preset && p.move !== "cut";
        const track = num(p.track) ?? (same ? travel.track : 0), lift = num(p.lift) ?? (same ? travel.lift : 0);
        if (typeof p.preset === "string" && preset) travel = { preset: p.preset, track, lift };
        const travels = track !== 0 || lift !== 0;
        const crept: RGB | undefined = preset && lookPt && (toward !== undefined || travels) ? cameraPlace(preset, toward ?? 0, track, lift) as RGB : undefined;
        const to = (Array.isArray(p.to) ? (p.to as RGB) : crept ?? preset?.pos) ?? show.camera.pos.lastTarget();
        const look = (Array.isArray(p.look) ? (p.look as RGB) : preset?.look) ?? show.camera.look.lastTarget();
        const fov = num(p.fov) ?? preset?.fov ?? show.camera.fov.lastTarget();
        // `roll` (degrees): the picture tilted about the view axis (the old app's dutch roll, 2026-11-09). A cut lands
        // at the roll it names, level if it names none; a creep that names one turns to it as it travels
        const roll = num(p.roll);
        if (p.move === "cut") {
          show.camera.pos.addStart(t, to, 0); show.camera.look.addStart(t, look, 0); show.camera.fov.addStart(t, fov, 0);
          show.camera.roll.addStart(t, roll ?? 0, 0);
          show.camera.shots.push(t); show.camera.shots.sort((a, b) => a - b);
          // a dissolve: the outgoing shot crossfades into this one over that many seconds (the sheet's look.dissolve
          // is the default for every cut; 0 is the jump cut). A cut at the window's start has nothing to dissolve from.
          const d = num(p.dissolve) ?? sheet.look?.dissolve ?? 0;
          if (d > 0 && t > show.window.start + 1e-6) { show.camera.cuts.push({ t, dissolve: d }); show.camera.cuts.sort((a, b) => a.t - b.t); }
        } else {
          const from = show.camera.pos.lastTarget();
          const dist = Math.hypot(to[0] - from[0], to[1] - from[1], to[2] - from[2]);
          show.camera.pos.addArrival(t, to, moveDur, dist / CAMERA_SPEED, easing, warn, `${label} creep`);
          show.camera.look.addArrival(t, look, moveDur, 0, easing, warn, `${label} creep look`);
          show.camera.fov.addArrival(t, fov, moveDur, 0, easing, warn, `${label} creep fov`);
          if (roll !== undefined) show.camera.roll.addArrival(t, roll, moveDur, 0, easing, warn, `${label} creep roll`);
        }
        break;
      }
      default:
        warn(`${label}: unknown action`);
    }
  }
  // blinders still open follow the camera to the end of the show
  for (const [id] of [...blinding]) { const ch = pairs.get(id)!; closeBlinder(ch.pair, ch, show.window.end + 1); }
  return show;
}

/** A laser fan's formation at time t, beyond pan/tilt/spread: the ring's half-angle (0 = a flat fan), the roll
 *  about the aim axis (degrees), the ripple (amplitude in degrees, its phase at t in radians, its cycles along the
 *  fan), one intensity multiplier per beam, and how far the palette has run along the fan. */
export interface LaserPatternState { ring: number; roll: number; rippleAmp: number; ripplePhase: number; rippleAlong: number; mask: Float32Array; paletteShift: number;
  /** each beam a flat blade this many degrees wide (0 = a line) */
  blade: number;
  /** a `keys` mask gives the right member of a pair its own beams (`split`); otherwise both members wear `mask` */
  maskRight: Float32Array; split: boolean }
/** The resolved state of one pair at time t. */
/** `side` is the brightness gain of the pair's left (or centre) and right member, 1 and 1 unless a member-order
 *  chase (left-right, right-left, sides) is telling them apart; the renderer multiplies each head's intensity by it. */
export interface PairState { pan: number; tilt: number; zoom: number; intensity: number; colour: RGB; beams: number; width: number; palette: RGB[] | null; laser: LaserPatternState; side: [number, number]; /** each member's aim (the left, the right): the pair's own, but for a front crossing the stage */ sidePan: [number, number]; sideTilt: [number, number] }
export function blankState(): PairState {
  return { pan: 0, tilt: 0, zoom: 0, intensity: 0, colour: [1, 1, 1], beams: 1, width: 0.05, palette: null, laser: { ring: 0, roll: 0, rippleAmp: 0, ripplePhase: 0, rippleAlong: 1, blade: 0, mask: new Float32Array(LASER_MAX_BEAMS).fill(1), paletteShift: 0, maskRight: new Float32Array(LASER_MAX_BEAMS).fill(1), split: false }, side: [1, 1], sidePan: [0, 0], sideTilt: [0, 0] };
}

const AGES: number[] = [];
export function evalPair(show: Show, ch: PairChannels, t: number, out: PairState): PairState {
  const pan0 = ch.pan.valueAt(t), tilt0 = ch.tilt.valueAt(t);
  out.pan = pan0;
  out.tilt = tilt0;
  out.zoom = ch.zoom.valueAt(t);
  out.intensity = ch.intensity.valueAt(t);
  out.colour = ch.colour.valueAt(t);
  out.beams = ch.beams.valueAt(t);
  out.width = ch.width.valueAt(t);
  out.palette = ch.palette.valueAt(t);
  if (ch.pair.cls === "laser") {
    const L = out.laser;
    L.ring = ch.ring.valueAt(t); L.roll = ch.roll.valueAt(t); L.rippleAmp = ch.rippleAmp.valueAt(t); L.blade = ch.blade.valueAt(t);
    L.ripplePhase = 0; L.rippleAlong = 1; L.paletteShift = 0; L.split = false;
    const lp = ch.laserPattern.active(t);
    if (lp) {
      const beat = show.grid.beatOf(t);
      L.roll += lp.rollBase + lp.rollRate * (beat - lp.beat0);
      if (lp.ripple) { L.ripplePhase = (2 * Math.PI * (beat - lp.beat0)) / lp.ripple.speed; L.rippleAlong = lp.ripple.phase; }
      if (lp.colourRate) L.paletteShift = Math.floor((beat - lp.beat0) * lp.colourRate + 1e-9);
      const nb = Math.max(1, Math.min(LASER_MAX_BEAMS, Math.round(out.beams)));
      if (lp.mask?.pattern === "keys") applyKeys(show, ch.pair, lp.mask, L, nb, t);
      else if ((lp.mask?.pattern === "chase" || lp.mask?.pattern === "set") && lp.mask.follow && show.lanes[lp.mask.follow]?.length) {
        // a chase that steps on a lane's hits (the owner, 2026-11-08, on Losing My Religion: the deck's lasers playing
        // every eighth of the guitar's chords flared the same beams over and over; a beam stepping along the fan on
        // each kick follows the drummer and never lights the same beam twice running)
        const t0 = show.grid.timeOfBeat(lp.beat0);
        const hits = show.lanes[lp.mask.follow];
        const step = Math.max(0, hitsBetween(hits, t0 - 0.02, t) - 1);
        // (until the lane first plays in the song, no beam stands waiting for it: the song starts dark, OPENING)
        if (quiet(hits, t)) { L.mask.fill(1 - lp.mask.depth, 0, nb); L.maskRight.fill(1 - lp.mask.depth, 0, nb); L.split = false; }
        else {
        // (a trail: the beats since each of the steps behind was left, that is since the hit that took the beam on)
        AGES.length = 0;
        if (lp.mask.trail > 0 && step > 0) {
          const first = firstHitAt(hits, t0 - 0.02);
          for (let w = 1; w <= Math.min(lp.mask.trail, step); w++) { const h = hits[first + step - w + 1]; if (!h) break; AGES.push(beat - show.grid.beatOf(h[0])); }
        }
        // (a set that fades its beams in and out: the beats since the hit that took this step)
        const fading = lp.mask.pattern === "set" && (lp.mask.fadeIn > 0 || lp.mask.fadeOut > 0);
        if (fading) { const h = hits[firstHitAt(hits, t0 - 0.02) + step]; AGES.length = 0; AGES.push(h && h[0] <= t ? beat - show.grid.beatOf(h[0]) : beat - lp.beat0); }
        // (a contour: the beam walks the tune, on the notes of the stretch the mask plays over)
        if (lp.mask.pattern === "chase" && lp.mask.contour && show.notes[lp.mask.follow]?.length) applyContour(show, ch.laserPattern, ch.pair, lp, L, nb, t);
        else applyMask(L.mask, lp.mask, nb, beat, lp.beat0, step, lp.mask.trail > 0 || fading ? AGES : undefined);
        }
      } else applyMask(L.mask, lp.mask, nb, beat, lp.beat0);
    } else L.mask.fill(1);
  }
  const ip = ch.pulse.active(t, "intensity");
  if (ip) {
    if (ip.follow) {
      // from the last hit of the lane: the level lifts to the hit's velocity and decays toward the floor until the next
      const hit = lastHit(show.lanes[ip.follow], t);
      const phase = hit ? show.grid.beatOf(t) - show.grid.beatOf(hit[0]) : 1e9;
      const v = hit && ip.velocity !== false ? hit[1] : 1;
      out.intensity *= 1 - ip.depth * (1 - v * Math.exp(-phase * ip.decay));
    } else {
      const phase = pulsePhase(show.grid, t, ip.subdivision);
      out.intensity *= 1 - ip.depth * (1 - Math.exp(-phase * ip.decay));
    }
  }
  const fp = ch.pulse.active(t, "fan");
  if (fp && !ch.pair.centre) {
    let phase: number;
    if (fp.follow) { const hit = lastHit(show.lanes[fp.follow], t); phase = hit ? Math.min(1, show.grid.beatOf(t) - show.grid.beatOf(hit[0])) : 1; }
    else phase = pulsePhase(show.grid, t, fp.subdivision);
    const bump = Math.sin(Math.PI * phase) ** 2;   // 0 at the hit, smooth, 0 at the next hit: no twitch
    out.pan += fp.depth * ch.pair.w * bump;
  }
  // a colour pattern across the cluster replaces the colour track's value while it runs
  const cp = ch.colourPattern.active(t);
  if (cp) {
    const n = LANE_PAIRS.get(ch.pair.lane)?.length ?? 1;
    const beat = show.grid.beatOf(t);
    if (cp.kind === "chase") {
      const steps = chaseSteps(n, cp.order, cp.seed);
      let pos = 0;
      for (let k = 0; k < steps.length; k++) if (steps[k].includes(ch.pair.index)) { pos = k; break; }
      const hit = Math.floor((beat - cp.beat0) * cp.rate + 1e-9);
      const m = cp.colours.length;
      out.colour = cp.colours[(((pos + hit) % m) + m) % m];
    } else {
      const turn = cp.speed !== 0 ? (beat - cp.beat0) / cp.speed : 0;
      out.colour = hsv((n > 1 ? ch.pair.index / n : 0) + turn, cp.saturation, 1);
    }
  }
  // the shape engine: offsets riding on the base tracks (a pan shape leaves a centre head alone: it is the axis)
  if (ch.shape.shapes.length) {
    const beat = show.grid.beatOf(t);
    const sp = ch.shape.active(t, "pan"); if (sp && !ch.pair.centre) out.pan += shapeOffset(sp, t, beat);
    const st = ch.shape.active(t, "tilt"); if (st) out.tilt += shapeOffset(st, t, beat);
    const sz = ch.shape.active(t, "zoom"); if (sz) out.zoom += shapeOffset(sz, t, beat);
    // (a laser's ring breathes: the cone's half-angle, never under a flat fan's 0)
    const sr = ch.pair.cls === "laser" ? ch.shape.active(t, "ring") : null; if (sr) out.laser.ring = Math.max(0, out.laser.ring + shapeOffset(sr, t, beat));
    const si = ch.shape.active(t, "intensity");
    if (si) { const w = shapeOffset(si, t, beat) / (si.size || 1); out.intensity *= 1 - si.size * (0.5 - 0.5 * w); }
  }
  // the accent is a gain on the lit level: a dark class stays dark
  const g = ch.accent.gainAt(t);
  if (g > 0) out.intensity *= 1 + g;
  out.side[0] = 1; out.side[1] = 1;
  const cx = ch.chase.active(t);
  if (cx) {
    const lanePairs = LANE_PAIRS.get(ch.pair.lane);
    const n = lanePairs?.length ?? 1;
    const lane = cx.follow ? show.lanes[cx.follow] : undefined;
    const hit = (cx.start ?? 0) + (lane?.length ? Math.max(0, hitsBetween(lane, cx.t0 - 0.02, t) - 1) : Math.floor((show.grid.beatOf(t) - cx.beat0) * cx.rate + 1e-9));
    // (until the lane first plays in the song, no step stands lit waiting for it: the song starts dark, OPENING)
    if (quiet(lane, t)) { out.intensity *= 1 - cx.depth; }
    else if (isMemberOrder(cx.order)) {
      // a member order tells the sides apart: the pair's aim stays mirrored, each member's brightness follows its own step
      const centre = lanePairs?.some((p) => p.centre) ?? false;
      const lit = chaseLit(memberChaseSteps(n, centre, cx.order), hit, cx.width);
      const leftId = ch.pair.index, rightId = ch.pair.centre ? ch.pair.index : ch.pair.index + n;
      out.side[0] = lit.has(leftId) ? 1 : 1 - cx.depth;
      out.side[1] = lit.has(rightId) ? 1 : 1 - cx.depth;
    } else if (n > 1) {
      if (!chaseLit(chaseSteps(n, cx.order, cx.seed), hit, cx.width).has(ch.pair.index)) out.intensity *= 1 - cx.depth;
    }
  }
  // the strobe: a time rate from the cue's beat; off phases are dark, on phases the lit level x gain or the level given
  const sb = ch.strobe.active(t);
  if (sb) {
    const phase = (t - sb.t0) * sb.rate;
    out.intensity = phase - Math.floor(phase) < sb.duty ? (sb.level !== null ? sb.level : out.intensity * sb.gain) : 0;
  }
  // a dip takes whatever is lit down together (a strobe's flashes and a chase's steps with the rest)
  const dp = ch.dip.gainAt(t);
  if (dp < 1) out.intensity *= dp;
  // the two members' aims: one, but while a front crossing the stage runs through the pair its far member follows late
  // (it replays the pair's own move, so whatever rides on the aim, a shape or a pump, rides on both alike)
  out.sidePan[0] = out.sidePan[1] = out.pan;
  out.sideTilt[0] = out.sideTilt[1] = out.tilt;
  const late = ch.late.active(t);
  if (late) {
    const tl = Math.max(late.t0, t - late.delay);
    out.sidePan[late.side] = out.pan - pan0 + ch.pan.valueAt(tl);
    out.sideTilt[late.side] = out.tilt - tilt0 + ch.tilt.valueAt(tl);
  }
  return out;
}
