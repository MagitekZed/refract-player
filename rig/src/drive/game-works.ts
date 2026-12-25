// The night drive's game, its roadworks (docs/DRIVE-GAME-PLAN.md, step 6): one of the road's outer lanes shut for as long as a
// note is held. (The owner, 2026-12-24, of the convoy that was planned: "instead of the convoy, we could do that as the road
// works? then we aren't putting in MORE cars, it's a section blocked by road constructions?") The player's nose reaches
// its first board as the note begins, and their tail clears its last as it ends, so how long it is on the road is how long
// the note is, to be seen from far off. Which notes and which lane is worked out here; game-plan.ts lays the traffic round
// them, game.ts says who drives into one, and who beside it.
//
// An outer lane only: with an inner one shut the lane outside it would be a place with no way out and nothing to dodge.
import { hashKey } from "../../../planner/src/library/rng.ts";
import type { Reading } from "../../../planner/src/reading/types.ts";
import { sAt, sectionAt, stream, type DriveMap, type Route } from "./route.ts";
import { FORGIVE, HERO_SIZE, KIND_SIZE, LANES, gainAt, laneLat } from "./game-types.ts";

/** One of them: from when to when it shuts its lane (s: the note's own), which, and who holds the note. */
export interface Works { t: number; gone: number; lane: number; src: string }

/** A note held long enough, and heard. */
export interface Held { t: number; end: number; src: string; /** how much it is the song's own just then (0..1) */ w: number; /** how high, in the range of those of its kind (0..1) */ high: number }

/** How long a note is held at the least for there to be works, and how long those are at the most (s). */
export const HELD_LEAST = 1.5, WORKS_MOST = 5;
/** Two sung notes one after the other are one where they are this near in time (s) and in pitch (semitones): a held note that
 *  wavers is told as several. */
const JOIN_S = 0.09, JOIN_PITCH = 1.01;
/** ... and the longest of those is at least this long (s), or they are so many syllables sung on one pitch. */
const ONE_LEAST = 0.75;
/** How far under the whole mix the part may be over the note (dB) and still be heard in it: the voice, and the others' (the
 *  stem they are in has more than one of them). And how much of itself a note may lose from its beginning to its end: a piano's
 *  that is written down as held has long died away. */
const HEARD = { voice: 11, rest: 7 } as const, FADES = 8;
/** What a held note is worth by whose it is: the voice's before the rest. */
const WORTH: Record<string, number> = { voice: 1, lead: 0.8, rest: 0.6 };

interface Notes { notes?: [number, number, number, number][] }
type Heard = DriveMap & { envelopes?: { hop_s: number; db: Record<string, number[]> } };

/** The song's held notes, in time order: of those that begin together the longest. */
export function heldOf(song: { map: DriveMap; reading: Reading }): Held[] {
  const map = song.map as Heard, { reading } = song, env = map.envelopes, out: (Held & { pitch: number })[] = [];
  const mean = (stem: string, a: number, b: number): number | null => {
    const x = env?.db[stem];
    if (!env || !x) return null;
    let sum = 0, n = 0;
    for (let i = Math.max(0, Math.round(a / env.hop_s)); i < Math.min(x.length, Math.max(Math.round(a / env.hop_s) + 1, Math.round(b / env.hop_s))); i++) { sum += x[i]; n++; }
    return n ? sum / n : null;
  };
  const take = (lane: string, src: string, stem: string, under: number) => {
    const ns = ((map.parts[lane] as Notes | undefined)?.notes ?? []).filter((n) => n[1] > n[0]).map((n) => [...n] as [number, number, number, number]).sort((a, b) => a[0] - b[0]);
    const long: { t: number; end: number; pitch: number; one: number }[] = [];
    if (src === "voice") for (const [t, end, pitch] of ns) {
      const last = long[long.length - 1];
      if (last && t - last.end < JOIN_S && Math.abs(pitch - last.pitch) < JOIN_PITCH) { last.end = Math.max(last.end, end); last.pitch = pitch; last.one = Math.max(last.one, end - t); } else long.push({ t, end, pitch, one: end - t });
    } else for (const [t, end, pitch] of ns) long.push({ t, end, pitch, one: end - t });
    const kept = long.filter((n) => n.end - n.t >= HELD_LEAST && n.one >= ONE_LEAST);
    const ps = kept.map((n) => n.pitch).sort((a, b) => a - b), lo = ps[0] ?? 0, hi = ps[ps.length - 1] ?? 0;
    for (const n of kept) {
      const till = Math.min(n.end, n.t + WORKS_MOST), here = mean(stem, n.t + 0.1, till), all = mean("mix", n.t + 0.1, till);
      if (here !== null && all !== null && here < all - under) continue;
      const first = mean(stem, n.t + 0.05, n.t + 0.6), last = mean(stem, till - 0.5, till - 0.05);
      if (first !== null && last !== null && last < first - FADES) continue;
      out.push({ t: n.t, end: till, src, pitch: n.pitch, high: hi > lo ? (n.pitch - lo) / (hi - lo) : 0.5, w: WORTH[src] * Math.min(1, 0.5 + (till - n.t) / 5) });
    }
  };
  const voice = reading.voice.lane, lead = reading.lead.lane;
  if (voice) take(voice, "voice", "vocals", HEARD.voice);
  for (const lane of ["guitar", "piano", "other"]) if (lane !== voice) take(lane, lane === lead ? "lead" : "rest", "other", HEARD.rest);
  out.sort((a, b) => a.t - b.t || b.w - a.w);
  const kept: Held[] = [];
  for (const { pitch: _p, ...h } of out) {
    const last = kept[kept.length - 1];
    if (!last || h.t - last.t > 0.12) kept.push(h);
    else if (h.w > last.w) kept[kept.length - 1] = h;
  }
  return kept;
}

/** The song's roadworks, in time order: the held notes worth the most, none nearer than `apart` seconds to the one before (from
 *  its end to its beginning), from `start` on, wholly within the song, none in the stretches of `keep` (the drops, the builds) or in a tunnel.
 *  The lane by how high the note is, the right one for a high one, as the way through goes with the tune; and in turn where
 *  that says little. */
export function worksOf(song: { map: DriveMap; reading: Reading; route: Route; seed: number }, o: { start: number; end: number; apart: number; keep: readonly (readonly [from: number, till: number])[] }): Works[] {
  if (!(o.apart > 0)) return [];
  const r = song.route, held = heldOf(song), dark = (t: number) => sectionAt(r, sAt(r, t)).district === "tunnel";
  const may = held.filter((h) => h.t >= o.start && h.end <= o.end - 0.5 && !o.keep.some(([a, b]) => h.t < b && h.end > a) && !dark(h.t - 0.5) && !dark(h.end + 0.5) && !dark((h.t + h.end) / 2));
  const kept: Held[] = [];
  for (const h of [...may].sort((a, b) => b.w - a.w || a.t - b.t)) if (kept.every((k) => h.t >= k.end + o.apart || h.end + o.apart <= k.t)) kept.push(h);
  kept.sort((a, b) => a.t - b.t);
  const rnd = stream(hashKey(song.seed, "drive:game:works"));
  let last = rnd() < 0.5;
  return kept.map((h) => {
    last = h.high > 0.62 ? true : h.high < 0.38 ? false : !last;
    return { t: h.t, gone: h.end, lane: last ? LANES - 1 : 0, src: h.src };
  });
}

/** Where they are along the road (m): from the first board, at the player's nose as the note begins, to the last, at their tail
 *  as it ends. */
export const worksSpan = (r: Route, w: Works): [number, number] => [sAt(r, w.t) + HERO_SIZE[1] / 2, sAt(r, w.gone) - HERO_SIZE[1] / 2];
/** When a car met at `t` (s) in the lane of works that are over by then has left them behind on the road: the traffic is slower
 *  than the player and drives through them long before they are there. (Its tail's place is the player's nose's at `t`, less
 *  what it has still to go till then.) */
export function outOf(r: Route, w: Works, t: number): number {
  const end = worksSpan(r, w)[1] + 1, tail = (x: number) => sAt(r, x) + HERO_SIZE[1] / 2 + gainAt(r, t) - gainAt(r, x);
  let lo = t - 60, hi = t;
  if (tail(lo) >= end) return -Infinity;
  for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (tail(m) >= end) hi = m; else lo = m; }
  return hi;
}
/** The first moment a car may be met in the lane again (s): one that is out of them `seen` seconds before. */
export function openFrom(r: Route, w: Works, seen: number): number {
  for (let t = w.gone + 0.1; t < w.gone + 6; t += 0.05) if (outOf(r, w, t) <= t - seen) return t;
  return w.gone + 6;
}
/** The last moment a car this long may be met in the lane before them (s), with `room` metres to their first board. */
export function openTill(r: Route, w: Works, long: number, room: number): number {
  const most = gainAt(r, w.t) - room - long;
  let lo = w.t - 6, hi = w.t;
  for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (gainAt(r, m) <= most) lo = m; else hi = m; }
  return lo;
}
/** How wide they are: a truck's width in the lane's middle, so whoever is out of a truck's way is out of theirs; and whether the
 *  player at `lat` is in them. */
export const WORKS_WIDE = KIND_SIZE.truck[0];
export const inWorks = (w: Works, lat: number): boolean => Math.abs(lat - laneLat(w.lane)) < (HERO_SIZE[0] + WORKS_WIDE) / 2 - FORGIVE;
/** The open lane beside them. */
export const besideLane = (w: Works): number => (w.lane === 0 ? 1 : LANES - 2);
