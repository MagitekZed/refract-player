// The night drive's game, its slaloms (docs/DRIVE-GAME-PLAN.md, step 6): the player taken right across the road in three quick
// steps, on three of the notes of a run: to the right as the tune climbs, to the left as it falls, either way on a drum fill.
// (The owner, 2026-12-24: "the slalom sounds pretty interesting, we might be able to make that a thing that can come from drum
// fills OR solos, or other things. gotta be playable though.") Which runs and which of their notes is worked out here;
// game-plan.ts lays the traffic, one lane shutting behind the player at each step and the next one opening.
//
// Three notes and no more: they are felt as one figure, "one, two, three", however many the run has. A step is a time a
// hand can tap to, the three as even as the music has them, and each on a note that is heard: where the run is quicker than
// that they fall on its beats and half beats, never on every third note of it.
import type { Reading } from "../../../planner/src/reading/types.ts";
import { upper, type DriveMap } from "./route.ts";
import { LANES } from "./game-types.ts";

/** The steps of one, edge to edge. */
export const STEPS = LANES - 1;
/** One that may be: when each step is (s), which way (0: either), whose notes, and what it is worth. */
export interface Run3 { ts: number[]; way: -1 | 0 | 1; src: string; w: number }

/** The longest a step may take (s), and as a share of the least where that is more: over it the three are no figure but three
 *  dodges. */
const STEP_MOST = 0.58, MOST_OVER = 1.4;
/** How uneven two steps may be (the longer to the shorter). */
const EVEN = 1.22;
/** Whether three moments are steps of one: each `least` long at the least (s), and even. (Asked again of where they are laid: a
 *  note goes to a drum struck with it, up to 0.06 s off, and of two notes each to its own the step between was 0.23 s for 0.31.) */
export const evenly = ([a, b, c]: readonly number[], least: number): boolean => Math.min(b - a, c - b) >= least - 1e-9 && Math.max(b - a, c - b) <= EVEN * Math.min(b - a, c - b);
/** How far the tune must go over the three notes (semitones), each step the same way; and how far it may turn back between them. */
const CLIMB = 4, BACK = 1.5;
/** A drum struck softer than this, as a share of its loud ones, is not heard as a hit of a fill: the last step of some landed on a tom
 *  a tenth as loud as the song's own, or one there was no sound to be found of. */
const STRUCK = 0.25;
/** A fill's hits are no further apart than this (s), and it is no longer than this (a longer one is a groove; s). */
const FILL_GAP = 0.36, FILL_MOST = 3.2;
/** How far under the whole mix a part may be (dB) and be heard in it: the voice, the drums and the others'. */
const HEARD = { voice: 11, drums: 9, rest: 8 } as const;
/** What a run is worth by whose it is. */
const RUN_WORTH: Record<string, number> = { fill: 1, solo: 1.05, lick: 1.05, lead: 0.8, voice: 0.75, rest: 0.55 };

type Heard = DriveMap & { envelopes?: { hop_s: number; db: Record<string, number[]> } };
interface Tone { t: number; pitch: number }

/** Whether a stem is heard over the whole mix from `a` to `b` (s): `under` dB under it at the most. */
const hearing = (map: Heard) => {
  const env = map.envelopes, mean = (stem: string, a: number, b: number): number | null => {
    const x = env?.db[stem];
    if (!env || !x) return null;
    const i0 = Math.max(0, Math.round(a / env.hop_s)), i1 = Math.min(x.length, Math.max(i0 + 1, Math.round(b / env.hop_s)));
    let sum = 0;
    for (let i = i0; i < i1; i++) sum += x[i];
    return i1 > i0 ? sum / (i1 - i0) : null;
  };
  return (stem: string, a: number, b: number, under: number): boolean => { const x = mean(stem, a, b), all = mean("mix", a, b); return x === null || all === null || x >= all - under; };
};
/** How well a moment sits on the beat or the half beat: 1 on it, 0 a quarter of a beat off (a half where there is none). */
const placing = (band: { beats: ArrayLike<number>; beat: number }) => (t: number): number => {
  const k = upper(band.beats, t) - 1, a = band.beats[k], b = band.beats[k + 1];
  if (a === undefined || b === undefined || b - a > 2 * band.beat) return 0.5;
  const u = ((t - a) / (b - a)) * 2, off = Math.abs(u - Math.round(u));
  return Math.max(0, 1 - off / 0.5);
};
/** Which half beat of the song a moment is on, null where it is on none (0.2 of a beat off it, or more). */
const halfBeats = (band: { beats: ArrayLike<number>; beat: number }) => (t: number): number | null => {
  const k = upper(band.beats, t) - 1, a = band.beats[k], b = band.beats[k + 1];
  if (a === undefined || b === undefined || b - a > 2 * band.beat) return null;
  const u = ((t - a) / (b - a)) * 2, near = Math.round(u);
  return Math.abs(u - near) < 0.2 ? 2 * k + near : null;
};
/** A part's line: of notes struck together the top one. */
const topLine = (map: DriveMap, lane: string): Tone[] => {
  const ns = (map.parts[lane]?.notes ?? []).filter((n) => n[1] > n[0]).sort((a, b) => a[0] - b[0]), top: Tone[] = [];
  for (const n of ns) { const last = top[top.length - 1]; if (last && n[0] - last.t < 0.05) last.pitch = Math.max(last.pitch, n[2]); else top.push({ t: n[0], pitch: n[2] }); }
  return top;
};

/** The song's runs a slalom could be driven to, best first of those that share a moment; a step no shorter than `least` (s). */
export function runsOf(song: { map: DriveMap; reading: Reading; band: { beats: ArrayLike<number>; beat: number } }, least: number): Run3[] {
  const map = song.map as Heard, { reading } = song, heard = hearing(map), placed = placing(song.band), out: Run3[] = [], most = Math.max(STEP_MOST, MOST_OVER * least);
  /** The best three of these moments that make steps, by how even they are and how they sit; `fits` says which way, and what more they are worth. */
  const three = (ts: readonly number[], src: string, fits: (i: number, j: number, k: number) => { way: Run3["way"]; w: number } | null): void => {
    for (let i = 0; i < ts.length; i++) for (let j = i + 1; j < ts.length && ts[j] - ts[i] <= most; j++) {
      const d1 = ts[j] - ts[i];
      if (d1 < least) continue;
      for (let k = j + 1; k < ts.length && ts[k] - ts[j] <= most; k++) {
        const d2 = ts[k] - ts[j], uneven = Math.max(d1, d2) / Math.min(d1, d2);
        if (!evenly([ts[i], ts[j], ts[k]], least)) continue;
        // (every note of the run, or on its beats and half beats)
        const each = j === i + 1 && k === j + 1, sits = (placed(ts[i]) + placed(ts[j]) + placed(ts[k])) / 3;
        if (!each && sits < 0.7) continue;
        const f = fits(i, j, k);
        if (f) out.push({ ts: [ts[i], ts[j], ts[k]], way: f.way, src, w: RUN_WORTH[src] * f.w * (1 - 1.2 * (uneven - 1)) * (0.75 + 0.25 * sits) * (each ? 1.08 : 1) });
      }
    }
  };

  // the drums: hits close together down the toms, or a roll on the snare, that are no groove
  const grooves = reading.drums?.toms ?? [], all = ["toms", "snare"].flatMap((lane) => {
    const es = map.parts[lane]?.events ?? [], by = es.map((e) => e[1] ?? 1).sort((a, b) => a - b), loud = Math.max(0.05, by[Math.round(0.8 * (by.length - 1))] ?? 1);
    return es.map(([t, v]) => ({ t, v: Math.min(1, (v ?? 1) / loud), lane })).filter((x) => x.v >= STRUCK);
  }).sort((a, b) => a.t - b.t);
  for (let a = 0; a < all.length;) {
    let b = a + 1;
    while (b < all.length && all[b].t - all[b - 1].t <= FILL_GAP) b++;
    const own = all.slice(a, b), from = own[0].t, till = own[own.length - 1].t, toms = own.filter((x) => x.lane === "toms").length;
    a = b;
    if (own.length < 4 || till - from < 2 * least || till - from > FILL_MOST || toms < 3) continue;
    if (grooves.some((g) => from < g.end && till > g.start) || !heard("drums", from, till + 0.1, HEARD.drums)) continue;
    const ts: number[] = [], hard: number[] = [];
    for (const x of own) if (!ts.length || x.t - ts[ts.length - 1] > 0.05) { ts.push(x.t); hard.push(x.v); } else hard[hard.length - 1] = Math.max(hard[hard.length - 1], x.v);
    // (the later in it the better: a fill runs into what it leads to)
    three(ts, "fill", (i, j, k) => ({ way: 0, w: (0.75 + 0.25 * Math.min(1, toms / 6)) * (0.8 + 0.2 * ((ts[k] - from) / (till - from))) * (0.6 + 0.4 * Math.min(hard[i], hard[j], hard[k])) }));
  }

  // the tunes: a solo's and a lick's, the lead's, the voice's, and the other parts'
  const spans = [...reading.solos.map((s) => ({ ...s, src: "solo" })), ...reading.licks.map((s) => ({ ...s, src: "lick" }))];
  const voice = reading.voice.lane;
  for (const lane of new Set([voice, reading.lead.lane, ...spans.map((s) => s.lane), "guitar", "piano", "other"])) {
    if (!lane) continue;
    const L = topLine(map, lane), ts = L.map((x) => x.t), stem = lane === voice ? "vocals" : "other", under = lane === voice ? HEARD.voice : HEARD.rest;
    const by = (src: string, from = -Infinity, till = Infinity) => {
      const i0 = upper(ts, from - 0.01), i1 = upper(ts, till), part = ts.slice(i0, i1);
      three(part, src, (i, j, k) => {
        const p = [i, j, k].map((x) => L[i0 + x].pitch), way = Math.sign(p[1] - p[0]) as Run3["way"], far = Math.abs(p[2] - p[0]);
        if (!way || Math.sign(p[2] - p[1]) !== way || far < CLIMB) return null;
        // (the notes between go the same way, or nearly)
        let high = -Infinity;
        for (let x = i0 + i; x <= i0 + k; x++) { const y = way * L[x].pitch; if (y < high - BACK) return null; high = Math.max(high, y); }
        if (high > way * p[2] + BACK || !heard(stem, part[i], part[k] + 0.15, under)) return null;
        return { way, w: 0.7 + 0.3 * Math.min(1, (far - CLIMB) / 8) };
      });
    };
    for (const s of spans) if (s.lane === lane) by(s.src, s.start, s.end);
    by(lane === voice ? "voice" : lane === reading.lead.lane ? "lead" : "rest");
  }
  return out.sort((a, b) => b.w - a.w || a.ts[0] - b.ts[0]);
}

// ---- the long ones

/** A weave: a lane a note along a passage of a tune, turning where the tune turns. (The owner, 2026-12-24, of the slaloms: "they
 *  aren't hard to hit, but it's kinda like star power from guitar hero. are there any that are long that go back and forth?")
 *  When each step is (s); and which way each goes, by whether the lane the player comes to it in is an even one or an odd one
 *  (each step is one lane, so which of the two it can be hangs on what came before): null where there is none good enough. */
export interface Weave3 { ts: number[]; goes: readonly [even: number[] | null, odd: number[] | null]; src: string; w: number }
/** How many steps it has, and how long it goes on at the most (s); how often it turns at the least, and what share of its steps goes
 *  the way of the tune. */
export const WEAVE_STEPS = [7, 13] as const, WEAVE_LONG = 7.5, TURNS = 2;
const WITH = 0.7;
/** How often it may turn at one step after another. */
const FRO_MOST = 5;
/** The longest a step of one may take (s: a beat at 80 a minute), and how much two one after another may
 *  differ (the longer to the shorter). */
const WEAVE_STEP = 0.92, WEAVE_EVEN = 1.25, WEAVE_DRIFT = 1.3;
/** What a passage is worth by whose it is: the solos' and licks' first. */
const WEAVE_WORTH: Record<string, number> = { solo: 1.35, lick: 1.3, lead: 1, voice: 0.8, rest: 0.65 };
/** The steps a passage is tried with (s), beside the level's least: the quickest its notes allow may be too quick to turn at. */
const PACES = [0.42, 0.48, 0.55, 0.62, 0.7, 0.8];
/** A step longer than this is worth less, the more the longer (s): two beats of a fast song, slower than the road round it. */
const BRISK = 0.62;
/** A note this far under another of its line (semitones) and this near it (s) is its accompaniment, and no note of the tune. */
const UNDER_TUNE = 10, WITH_TUNE = 0.2;

/** The way each step goes, from a lane of this parity: with the tune (`up`: 1, -1, or 0 where it says nothing) wherever the road
 *  allows; it turns at a step only where that is long enough for the car just left to have gone by (`turns`). Null where too
 *  few go with the tune, or it hardly turns. */
function steered(up: readonly number[], turns: readonly boolean[], odd: number): number[] | null {
  type State = { gain: number; prev: State | null; go: number };
  const n = up.length;
  let at: (State | null)[] = new Array(LANES * 2).fill(null);
  for (let j = 0; j < n; j++) {
    const next: (State | null)[] = new Array(LANES * 2).fill(null);
    for (let l = 0; l < LANES; l++) for (const d of j ? [0, 1] : [0]) {
      const was = j ? at[l * 2 + d] : (l & 1) === odd ? { gain: 0, prev: null, go: 0 } : null;
      if (!was) continue;
      for (const e of [0, 1]) {
        const go = e ? 1 : -1, to = l + go;
        if (to < 0 || to >= LANES || (j > 0 && e !== d && !turns[j])) continue;
        // (on the way it goes a little sooner than back, where the tune says nothing: of ten steps to and fro between two lanes none is a line)
        const gain = was.gain + (up[j] === 0 ? 0.35 : up[j] === go ? 1 : -0.6) + (j > 0 && e === d ? 0.12 : 0), q = to * 2 + e;
        if (!next[q] || gain > next[q]!.gain) next[q] = { gain, prev: j ? was : null, go };
      }
    }
    at = next;
  }
  let end = at.reduce<State | null>((a, b) => (b && (!a || b.gain > a.gain) ? b : a), null);
  if (!end) return null;
  const goes: number[] = [];
  for (; end; end = end.prev) goes.unshift(end.go);
  const told = up.filter((u) => u).length, along = up.filter((u, j) => u && u === goes[j]).length;
  // (nor long to and fro between the same two lanes, though the tune be: that is no way across the road)
  let lane = 0, low = 0, high = 0, fro = 0;
  for (const [j, g] of goes.entries()) {
    lane += g; low = Math.min(low, lane); high = Math.max(high, lane);
    fro = j > 0 && g !== goes[j - 1] ? fro + 1 : 0;
    if (fro > FRO_MOST) return null;
  }
  return along >= WITH * told && goes.filter((g, j) => j > 0 && g !== goes[j - 1]).length >= TURNS && high - low >= 2 ? goes : null;
}

/** The song's passages a weave could be driven to, the best first. `snap`: where a note's row is laid (a drum struck with it); `turn`:
 *  how long a step must be to go back into the lane just left at `t` (s). */
export function weavesOf(song: { map: DriveMap; reading: Reading; band: { beats: ArrayLike<number>; beat: number } }, least: number, snap: (t: number) => number, turn: (t: number) => number): Weave3[] {
  const map = song.map as Heard, { reading } = song, heard = hearing(map), halfBeat = halfBeats(song.band), out: Weave3[] = [], most = WEAVE_STEP, voice = reading.voice.lane;
  const spans = [...reading.solos.map((s) => ({ ...s, src: "solo" })), ...reading.licks.map((s) => ({ ...s, src: "lick" }))];
  for (const lane of new Set([voice, reading.lead.lane, ...spans.map((s) => s.lane), "guitar", "piano", "other"])) {
    if (!lane) continue;
    const L: Tone[] = [];
    const whole = topLine(map, lane), tune = whole.filter((x, i) => {
      for (const d of [-1, 1]) for (let k = i + d; whole[k] && Math.abs(whole[k].t - x.t) < WITH_TUNE; k += d) if (whole[k].pitch - x.pitch >= UNDER_TUNE) return false;
      return true;
    });
    for (const x of tune) { const t = snap(x.t), last = L[L.length - 1]; if (!last || t - last.t > 0.05) L.push({ t, pitch: x.pitch }); }
    // (the longest even chain of notes that ends at each: every note of the line; or on its beats, or half a beat on
    // each time: a step of one and a half puts every other row between the beats, whole ones begun there every row, and the pulse is gone)
    const on = L.map((x) => halfBeat(x.t)), beaten = (a: number | null, b: number | null): boolean => a !== null && b !== null && (b - a === 1 || (a % 2 === 0 && b % 2 === 0)), src0 = lane === voice ? "voice" : lane === reading.lead.lane ? "lead" : "rest";
    for (const low of [least, ...PACES.filter((x) => x > least + 0.02)]) {
      const best = L.map(() => ({ n: 1, prev: -1, step: 0, least: Infinity, most: 0, moved: 0, way: 0 }));
      for (let i = 1; i < L.length; i++) for (let j = i - 1; j >= 0 && L[i].t - L[j].t <= most; j--) {
        const step = L[i].t - L[j].t, b = best[j], up = Math.abs(L[i].pitch - L[j].pitch) < 1 ? 0 : Math.sign(L[i].pitch - L[j].pitch);
        if (step < low || (j < i - 1 && !beaten(on[j], on[i])) || (b.step && (Math.max(step, b.step) > WEAVE_EVEN * Math.min(step, b.step) || Math.max(step, b.most) > WEAVE_DRIFT * Math.min(step, b.least))) || (up && up === -b.way && step < turn(L[j].t))) continue;
        const n = b.n + 1, moved = b.moved + Number(up !== 0);
        if (n > best[i].n || (n === best[i].n && moved > best[i].moved)) best[i] = { n, prev: j, step, least: Math.min(step, b.least), most: Math.max(step, b.most), moved, way: up || b.way };
      }
      for (let i = 0; i < L.length; i++) {
        if (best[i].n < WEAVE_STEPS[0]) continue;
        const own: number[] = [];
        for (let k = i; k >= 0 && own.length < WEAVE_STEPS[1] && L[i].t - L[k].t <= WEAVE_LONG; k = best[k].prev) own.unshift(k);
        if (own.length < WEAVE_STEPS[0]) continue;
        const ts = own.map((k) => L[k].t), a = ts[0], z = ts[ts.length - 1];
        // (a passage that hardly moves is none: a third of its steps on one pitch at the most)
        const before = own[0] > 0 && a - L[own[0] - 1].t < 1 ? L[own[0] - 1].pitch : L[own[0]].pitch;
        const up = own.map((k, j) => { const d = L[k].pitch - (j ? L[own[j - 1]].pitch : before); return Math.abs(d) < 1 ? 0 : Math.sign(d); });
        if (up.filter((u) => !u).length > ts.length / 3 || !heard(lane === voice ? "vocals" : "other", a, z + 0.15, lane === voice ? HEARD.voice : HEARD.rest)) continue;
        const turns = ts.map((t, j) => !j || t - ts[j - 1] >= turn(ts[j - 1])), goes = [steered(up, turns, 0), steered(up, turns, 1)] as const;
        if (!goes[0] && !goes[1]) continue;
        const src = spans.find((s) => s.lane === lane && Math.min(z, s.end) - Math.max(a, s.start) >= (z - a) / 2)?.src ?? src0, pace = (z - a) / (ts.length - 1), share = (f: (g: number[], j: number) => boolean) => Math.max(...goes.map((g) => (g ? g.filter((_, j) => f(g, j)).length / ts.length : 0)));
        // (with the tune, across the road in lines before to and fro between two lanes, and on the beat)
        out.push({ ts, goes, src, w: WEAVE_WORTH[src] * (0.6 + 0.4 * Math.min(1, ts.length / 11)) * (0.5 + 0.5 * share((g, j) => up[j] === g[j])) * (0.75 + 0.5 * share((g, j) => j > 0 && g[j] === g[j - 1])) * Math.min(1, 1 - 1.4 * (pace - BRISK)) * (0.6 + 0.4 * (own.filter((k) => on[k] !== null && on[k]! % 2 === 0).length / ts.length)) });
      }
    }
  }
  return out.sort((a, b) => b.w - a.w || a.ts[0] - b.ts[0]);
}

/** Those of them that are to be driven, in time order: the best first, none nearer than `apart` seconds to another, none that
 *  touches a stretch of `keep` (the roadworks, the drops, the builds), and no more than `most`. */
export function chosenOf<T extends { ts: number[] }>(runs: readonly T[], o: { start: number; end: number; apart: number; most?: number; keep: readonly (readonly [from: number, till: number])[] }): T[] {
  const kept: T[] = [], end = (x: T): number => x.ts[x.ts.length - 1];
  for (const x of runs) {
    const a = x.ts[0], b = end(x);
    if (kept.length >= (o.most ?? Infinity)) break;
    if (a < o.start || b > o.end || o.keep.some(([from, till]) => a < till && b > from) || kept.some((k) => a < end(k) + o.apart && b > k.ts[0] - o.apart)) continue;
    kept.push(x);
  }
  return kept.sort((a, b) => a.ts[0] - b.ts[0]);
}
