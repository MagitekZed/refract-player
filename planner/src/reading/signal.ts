// Small numeric helpers over the map's lanes and envelopes, shared by the reading's detectors.
import type { ReadableMap } from "./types.ts";

export function percentile(values: number[], p: number): number {
  const v = values.filter((x) => Number.isFinite(x)).sort((a, b) => a - b);
  if (!v.length) return NaN;
  const k = Math.min(v.length - 1, Math.max(0, (v.length - 1) * p));
  const lo = Math.floor(k), hi = Math.ceil(k);
  return v[lo] + (v[hi] - v[lo]) * (k - lo);
}

export const median = (v: number[]) => percentile(v, 0.5);
export const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
export const mean = (v: number[]) => (v.length ? v.reduce((a, b) => a + b, 0) / v.length : NaN);

/** Power mean in dB of a 10 Hz envelope over [t0, t1); NaN where the lane has no envelope. */
export function envDb(map: ReadableMap, lane: string, t0: number, t1: number): number {
  const e = map.envelopes?.db?.[lane];
  const hop = map.envelopes?.hop_s ?? 0.1;
  if (!e || !e.length) return NaN;
  const i0 = Math.max(0, Math.floor(t0 / hop)), i1 = Math.min(e.length, Math.max(i0 + 1, Math.ceil(t1 / hop)));
  let s = 0, n = 0;
  for (let i = i0; i < i1; i++) { const x = e[i]; if (Number.isFinite(x)) { s += Math.pow(10, x / 10); n++; } }
  return n ? 10 * Math.log10(s / n) : NaN;
}

/** Momentary loudness (LUFS, 400 ms window every hop) as a plain array with gaps filled at -70. */
export function momentary(map: ReadableMap): { hop: number; lufs: number[] } {
  const hop = map.loudness?.hop_s ?? 0.1;
  const lufs = (map.loudness?.momentary_lufs ?? []).map((x) => (typeof x === "number" && Number.isFinite(x) ? Math.max(-70, x) : -70));
  return { hop, lufs };
}

/** Power mean of the momentary loudness over [t0, t1). */
export function lufsOver(m: { hop: number; lufs: number[] }, t0: number, t1: number): number {
  const i0 = Math.max(0, Math.floor(t0 / m.hop)), i1 = Math.min(m.lufs.length, Math.max(i0 + 1, Math.ceil(t1 / m.hop)));
  let s = 0, n = 0;
  for (let i = i0; i < i1; i++) { s += Math.pow(10, m.lufs[i] / 10); n++; }
  return n ? 10 * Math.log10(s / n) : -70;
}

/** The hits of a kit lane, [time, velocity], sorted. */
export function hitsOf(map: ReadableMap, lane: string): [number, number][] {
  const ev = map.parts?.[lane]?.events;
  if (!Array.isArray(ev)) return [];
  return ev.filter((e) => Array.isArray(e) && typeof e[0] === "number").map((e) => [e[0], typeof e[1] === "number" ? e[1] : 1] as [number, number]).sort((a, b) => a[0] - b[0]);
}

/** The notes of a pitched lane, [onset, offset, midi, velocity], sorted by onset. */
export function notesOf(map: ReadableMap, lane: string): [number, number, number, number][] {
  const nn = map.parts?.[lane]?.notes;
  if (!Array.isArray(nn)) return [];
  return nn.filter((n) => Array.isArray(n) && typeof n[0] === "number" && typeof n[2] === "number")
    .map((n) => [n[0], typeof n[1] === "number" && n[1] > n[0] ? n[1] : n[0] + 0.05, n[2], typeof n[3] === "number" ? n[3] : 1] as [number, number, number, number])
    .sort((a, b) => a[0] - b[0]);
}

/** Index of the first element whose time (key) is >= t, by binary search. */
export function lowerBound<T>(arr: T[], t: number, key: (x: T) => number): number {
  let lo = 0, hi = arr.length;
  while (lo < hi) { const m = (lo + hi) >> 1; if (key(arr[m]) < t) lo = m + 1; else hi = m; }
  return lo;
}

/** Onsets of a pitched lane with a chord's notes (onsets within 30 ms) folded into one. */
export function onsetsOf(notes: [number, number, number, number][]): number[] {
  const out: number[] = [];
  for (const n of notes) if (!out.length || n[0] - out[out.length - 1] >= 0.03) out.push(n[0]);
  return out;
}

/** Least-squares slope of y over its index. */
export function slopeOf(y: number[]): number {
  const n = y.length;
  if (n < 2) return 0;
  const mx = (n - 1) / 2, my = mean(y);
  let sxy = 0, sxx = 0;
  for (let i = 0; i < n; i++) { sxy += (i - mx) * (y[i] - my); sxx += (i - mx) * (i - mx); }
  return sxx ? sxy / sxx : 0;
}

export const PITCHED = ["bass", "guitar", "piano", "other", "vocals"];
export const KIT = ["kick", "snare", "hihat", "toms", "cymbals"];

/** The lanes the map carries (absent parts left out), in a fixed order. */
export function lanesOf(map: ReadableMap): { kit: string[]; pitched: string[] } {
  const has = (l: string) => !!map.parts?.[l] && (Array.isArray(map.parts[l].events) || Array.isArray(map.parts[l].notes));
  return { kit: KIT.filter(has), pitched: PITCHED.filter(has) };
}

/** Notes that start within this many seconds of each other are one event to the ear: a chord, a strum, a harmonic's
 *  double. (A sixteenth at 224 bpm is 67 ms: the fastest playing in the eval set stays apart.) */
export const LINE_WINDOW = 0.04;

/** What makes a note of a lane a part of another's sounding and not a note of its own (`heardNotes`): it is no longer
 *  than `maxLen` seconds and `ofHost` of its host's length, and no more than `weaker` of its host's loudness, where
 *  the host is the loudest of the notes that began at least `apart` before it and still sound as it starts, or
 *  stopped no more than `after` before. Where it is also a bend (within `bend` semitones of the host, starting from
 *  `leaving` before the host's end) it is the host's own leaving, and the host lasts as long as it did. A lane
 *  written at one loudness (the transcribed voice's notes are all 1) has no weaker note, and is left as it is. */
export const HEARD = { maxLen: 0.35, ofHost: 0.5, apart: 0.04, after: 0.06, weaker: 0.8, bend: 2, leaving: 0.12 };

/** A lane's notes as they are heard: without the ones the transcriber wrote into another note's sounding. The owner,
 *  2026-11-21, of the melody's lasers on Rain's first twenty bars: "sometimes the notes detect a small pitch change
 *  when a note is leaving, but it's not really another note, just a bit of a bend/fade type thing, so it causes the
 *  melody lasers to be a little over active". Seen in the lanes: Rain's organ line is a note a beat, 0.8 s long at a
 *  loudness of 0.5 to 0.7, and between those the lane holds notes of 0.1 to 0.3 s at 0.25 to 0.45, begun while the
 *  long one still sounds, on its own pitch, a step from it or octaves away (108 of the 322 notes of its line in bars
 *  0 to 20). Such a note is dropped. The rule needs the lane's loudness: the voice's lane has none, and there a short
 *  note a step away as a long one ends is as often a sung passing note as a bend (Someone Like You's verse steps
 *  down through one), so the voice is left as transcribed. `notes` sorted by onset (a lane, or its line); the notes
 *  kept are copies. */
export function heardNotes(notes: readonly (readonly [number, number, number, number])[], h: typeof HEARD = HEARD): [number, number, number, number][] {
  const out: [number, number, number, number][] = [];
  for (const n of notes) {
    const len = n[1] - n[0];
    if (len <= h.maxLen) {
      let host: [number, number, number, number] | null = null;
      for (let i = out.length - 1; i >= 0 && i >= out.length - 12; i--) {
        const x = out[i];
        if (x[0] > n[0] - h.apart || x[1] <= n[0] - h.after) continue;
        if (!host || x[3] > host[3] || (x[3] === host[3] && x[1] - x[0] > host[1] - host[0])) host = x;
      }
      if (host && len <= h.ofHost * (host[1] - host[0]) && n[3] <= h.weaker * host[3]) {
        if (Math.abs(n[2] - host[2]) <= h.bend && n[0] >= host[1] - h.leaving && n[1] > host[1]) host[1] = n[1];
        continue;
      }
    }
    out.push([n[0], n[1], n[2], n[3]]);
  }
  return out;
}

/** A part as the line the ear follows: the notes that start together (within `window` of the first of them) are one
 *  note, the highest of them, as loud as the loudest and as long as the longest. Sultans of Swing's guitar lane holds
 *  26 to 32 notes a second through its solos and about 5 onsets; One's solos 20 and 9 to 11. `notes` sorted by onset. */
export function lineOf(notes: readonly (readonly [number, number, number, number])[], window = LINE_WINDOW): [number, number, number, number][] {
  const out: [number, number, number, number][] = [];
  for (const n of notes) {
    const last = out[out.length - 1];
    if (last && n[0] - last[0] < window) { if (n[2] > last[2]) last[2] = n[2]; if (n[1] > last[1]) last[1] = n[1]; if (n[3] > last[3]) last[3] = n[3]; }
    else out.push([n[0], n[1], n[2], n[3]]);
  }
  return out;
}

/** The lanes played as picked (`pickedNotes`): the guitar's. The owner, 2026-11-21: "its not as big a deal in songs
 *  with piano i don't think". */
export const PICKED_LANES: readonly string[] = ["guitar"];
/** What makes a bar of a lane picked (`pickedNotes`): at least `onsets` onsets in it (an eighth-note pattern; the
 *  notes that start within LINE_WINDOW of each other are one) and at least `singles` of them a single note. Wonderboy's
 *  picked bars hold 8 to 12 onsets, 4 to 9 of them single; its strummed ones 5 to 9, none to 2 single. A stack in it
 *  that reaches more than `under` semitones below the bar's lowest single note is a chord under the picking, not the
 *  picking's (Losing My Religion's strum on the downbeat under the mandolin's line, its lowest note two octaves and
 *  more below the line's): it is left whole, as it was. */
export const PICKED = { onsets: 6, singles: 3, under: 12 };

/** A lane's picking as it is played, one string at a time. The owner, 2026-11-21, with a tab of Wonderboy's first
 *  verse: "i think we're still getting some extra notes in the lane for some melodies"; then "lets do a test in a few
 *  songs with a lot of guitar picking". Seen against the tab: where the guitar picks one string at a time, the
 *  transcription stacks notes on the picked one (the open D string's third harmonic, strings left ringing written as
 *  struck again, a second guitar's strum over it), and a part's line took the stack's top, its keys every note of it.
 *  The picked note is the lowest of the stack: over eight bars of the tab's eighths it was 56 times in 64, the top
 *  50. So in a bar the lane picks (PICKED) a stack is its lowest note, struck where the stack is (its first note's
 *  onset, as `lineOf` has it: the line's onsets stay as they were); a bar of chords is left as it is, and so is a
 *  chord under the picking (PICKED.under). `notes` sorted by onset; `bars` the grid's, in order (a note a little early
 *  for its bar, inside LINE_WINDOW, is the bar's; one before the first bar is the first's). The notes kept are copies. */
export function pickedNotes(notes: readonly (readonly [number, number, number, number])[], bars: readonly { start: number; end: number }[], p: typeof PICKED = PICKED, window = LINE_WINDOW): [number, number, number, number][] {
  // the onsets: the notes that start within `window` of the first of them, and the bar each falls in
  const groups: { from: number; to: number; bar: number }[] = [];
  let b = 0;
  for (let i = 0; i < notes.length; i++) {
    const last = groups[groups.length - 1];
    if (last && notes[i][0] - notes[last.from][0] < window) { last.to = i + 1; continue; }
    while (b + 1 < bars.length && notes[i][0] >= bars[b + 1].start - window) b++;
    groups.push({ from: i, to: i + 1, bar: b });
  }
  const onsets = new Map<number, number>(), singles = new Map<number, number>(), lowest = new Map<number, number>();
  for (const g of groups) {
    onsets.set(g.bar, (onsets.get(g.bar) ?? 0) + 1);
    if (g.to - g.from === 1) { singles.set(g.bar, (singles.get(g.bar) ?? 0) + 1); lowest.set(g.bar, Math.min(lowest.get(g.bar) ?? Infinity, notes[g.from][2])); }
  }
  const picked = (bar: number) => bars.length > 0 && (onsets.get(bar) ?? 0) >= p.onsets && (singles.get(bar) ?? 0) >= p.singles;
  const out: [number, number, number, number][] = [];
  for (const g of groups) {
    let low = g.from;
    for (let i = g.from + 1; i < g.to; i++) if (notes[i][2] < notes[low][2]) low = i;
    if (g.to - g.from > 1 && picked(g.bar) && notes[low][2] >= (lowest.get(g.bar) ?? Infinity) - p.under) out.push([notes[g.from][0], notes[low][1], notes[low][2], notes[low][3]]);
    else for (let i = g.from; i < g.to; i++) out.push([notes[i][0], notes[i][1], notes[i][2], notes[i][3]]);
  }
  return out;
}
