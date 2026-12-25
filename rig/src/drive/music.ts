// The band laid out for the city to play (the music pass, docs/DRIVE-MUSIC-PLAN.md): each part read from the song's map
// into the form its home takes, all of it worked out once at load and looked up by the song's time, so a seek lands on
// the same picture.
//   - the lead instrument (whichever leads, a handover's while it has it): its notes thinned to a line the eye can
//     follow, for the windows and the power lines;
//   - the bass: how hard it sounds, for the waves over the ground (a song with no bass part: the low notes of its piano
//     or of whatever else plays them);
//   - the pads and strings: how full they are, slowly, for the sky;
//   - where there are no drums: the street lamps swell on each bar;
//   - the kick, the snare, the hats and the guitar, for the lamps, the signs, their edges and the barriers;
//   - the music's own clock (`musicTime`), a beat's length a beat, quick off each one: whatever moves by itself in the
//     city (a billboard's loop, a searchlight, a ticker) moves by it, so all that moves can be heard (the owner,
//     2026-12-19: "everything that happens in the city that's dynamic is something that you can also hear");
//   - the builds' held breath, and the countdown to each drop.
// No three.js here: the page's and the shaders' side is city.ts's (the tape's texture, the lead's slots).
import type { Reading } from "../../../planner/src/reading/types.ts";
import { sAt, tAt, upper, type DriveMap, type Route } from "./route.ts";

/** The parts' curves' step (s). */
export const HOP = 1 / 64;
/** The tape: the last TAPE_N steps of the curves, the newest first, read by the shaders at a distance as a delay. */
export const TAPE_N = 192;
export const TAPE_S = TAPE_N * HOP;
/** How fast a bass note's wave runs out over the ground (m/s). */
export const WAVE_SPEED = 75;
/** How fast a strum's light runs down the barriers, and a drop's wave out over the city (m/s, from the car). (The kick and
 *  the snare have none since 2026-12-19: every lamp and every outline fires as they are heard. The kick ran down the row at
 *  170 m/s and was gone in a tenth of a second; the snare, at 340, peaked a fifth of a second late.) */
export const STRUM_SPEED = 120, FLOOD_SPEED = 420;
/** The street lamps on the kick: how long their light takes to fall (s, the time constant), and the gap between kicks (s)
 *  under which each fires weaker, down to THUMP_LEAST of its light: a double bass drum is no strobe. */
export const THUMP_FALL = 0.13, THUMP_GAP = 0.26, THUMP_LEAST = 0.4;
/** How long a drop's full power takes to go once its section is over (s). */
export const POWER_FALL = 1.6;
/** A drop's countdown (the owner's idea): this many numbers, one a bar, over the road before it. */
export const COUNT_FROM = 4;
/** The held breath: the picture dimmed over the last beat before a drop by this much, before a build lands elsewhere by
 *  that. */
export const BREATH_DROP = 0.72, BREATH_LAND = 0.45;
/** The lead's notes a window can hold at once, and how long one lingers after it ends (s, the fall's time constant). */
export const LEAD_SLOTS = 8;
export const LEAD_RELEASE = 0.15;
/** The lead's notes closer than this are thinned to the louder (s): a piano's kept nearly whole, a strummed or a picked
 *  part's to a line (4 to 7 notes a second in most songs, which would only flicker). */
export const LEAD_GAP = { piano: 0.09, other: 0.16 } as const;
/** A note at or under this (MIDI) is the bass's in a song with no bass part (the D under middle C's octave). */
export const LOW_NOTE = 50;
/** The power lines' lights sound this far ahead of the car (m): where the chase looks; in the opening, till the car
 *  passes the camera that looks back at it, beside the car. */
export const WIRE_AHEAD = 130, WIRE_BESIDE = 15;

export type MapNote = [number, number, number, number];
export interface LeadNote { t0: number; t1: number; pitch: number; gain: number; lane: string }
export interface BandMusic {
  lane: string | null;
  lead: LeadNote[];
  /** the curves, a value every HOP from t = 0 (0..1) */
  bass: Float32Array; pads: Float32Array; presence: Float32Array; drumless: Float32Array;
  kick: Float32Array; thump: Float32Array; snare: Float32Array; hats: Float32Array; guitar: Float32Array;
  /** how far the guitar's light has run (the sum of how hard it has played, s), and the water's and the steam's time (it
   *  runs by the song's loudness) */
  strummed: Float32Array; flow: Float32Array;
  /** the beats, for the music's clock; the length of one (s, the song's median) */
  beats: Float64Array; beat: number;
  /** where the picture holds its breath: the moment it lets go, and how deep */
  breaths: { t: number; depth: number }[];
  /** the numbers over the road: when the car passes under each, and the number */
  countdown: { t: number; n: number }[];
  /** the drops: when each lands and when the part it opens is over: the city at full power between (`powerAt`) */
  drops: { t: number; end: number }[];
  /** which part the bass's curve is read from */
  bassLane: string | null;
  bars: Float64Array;
  duration: number;
}

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
const quantile = (xs: number[], q: number): number => {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.max(0, Math.round(q * (s.length - 1))))];
};
const notesOf = (map: DriveMap, lane: string | null): MapNote[] =>
  lane ? (map.parts[lane]?.notes ?? []).filter((n) => n[1] > n[0]).map((n) => [n[0], n[1], n[2], n[3] ?? 1] as MapNote).sort((a, b) => a[0] - b[0]) : [];

/** A curve smoothed over `sigma` seconds either way (three box passes: a bell, near enough; nothing lags, the song being
 *  known ahead). */
export function smooth(x: Float32Array, sigma: number): Float32Array {
  const w = Math.max(1, Math.round(sigma / HOP));
  let a = x;
  for (let pass = 0; pass < 3; pass++) {
    const out = new Float32Array(a.length);
    let sum = 0;
    for (let i = -w; i < a.length; i++) {
      if (i + w < a.length) sum += a[i + w];
      if (i - w - 1 >= 0) sum -= a[i - w - 1];
      if (i >= 0) out[i] = sum / (2 * w + 1);
    }
    a = out;
  }
  return a;
}

/** A drum's hits as a light: up at once, away over `decay` seconds, as bright as the hit is hard (and as `byGap` of the
 *  time since the last). */
export function hitCurve(hits: [number, number][], n: number, decay: number, gain = 1, out: Float32Array = new Float32Array(n), byGap: (gap: number) => number = () => 1): Float32Array {
  const loud = Math.max(0.05, quantile(hits.map((h) => h[1]), 0.8));
  let last = -9;
  for (const [t0, vel] of hits) {
    const k = gain * clamp01(0.3 + 0.7 * (vel / loud)) * byGap(t0 - last);
    last = t0;
    for (let i = Math.max(0, Math.ceil(t0 / HOP)); i < n; i++) {
      const v = k * Math.exp(-(i * HOP - t0) / decay);
      if (v < 0.01) break;
      if (v > out[i]) out[i] = v;
    }
  }
  return out;
}

/** A part's notes as how hard it sounds: up at once, down to `hold` of it over `fall` seconds while a note is held, gone
 *  in a tenth after it. (A line of quick notes has to fall between them to be seen as notes: the bass of Sk8er Boi, its
 *  eighths held at a half, never went under three quarters and read as a lamp left on.) */
export function noteCurve(notes: MapNote[], n: number, hold = 0.5, fall = 0.3): Float32Array {
  const out = new Float32Array(n);
  const loud = Math.max(0.05, quantile(notes.map((x) => x[3]), 0.9));
  for (const [t0, t1, , vel] of notes) {
    const k = clamp01(0.35 + 0.65 * (vel / loud));
    const i0 = Math.max(0, Math.ceil(t0 / HOP)), i1 = Math.min(n - 1, Math.ceil((t1 + 0.5) / HOP));
    for (let i = i0; i <= i1; i++) {
      const t = i * HOP, held = Math.min(t, t1) - t0;
      const v = k * (hold + (1 - hold) * Math.exp(-held / fall)) * (t > t1 ? Math.exp(-(t - t1) / 0.1) : 1);
      if (v > out[i]) out[i] = v;
    }
  }
  return out;
}

/** The lead's line: from the part that leads (a handover's inside it), notes struck together as their top ones (three of
 *  a piano's, one of anything else's), thinned where they come faster than the eye follows, each at its height in the
 *  part's range in that section; a note while the part leads at full strength, under the voice a little less. */
function leadLine(map: DriveMap, reading: Reading, low: number): LeadNote[] {
  const main = reading.lead.lane;
  const over = (reading.lead.handovers ?? []).map((h) => ({ lane: h.lane, start: h.start, end: h.end }));
  // (where the lead rests for a bar or more and the keys and strings play on, they have the windows: a quarter of
  // Becoming Insane's bars and of In Da Club's)
  if (main && main !== "other" && map.parts.other) {
    const own = notesOf(map, main).filter((n) => n[2] > low).map((n) => n[0]), bars = reading.bars;
    for (const b of bars) {
      const end = b.start + (bars[1] ? bars[1].start - bars[0].start : 2);
      if (!own.some((t) => t >= b.start && t < end) && !over.some((h) => h.start < end && h.end > b.start)) over.push({ lane: "other", start: b.start, end });
    }
  }
  const out: LeadNote[] = [];
  for (const lane of new Set([main, ...over.map((h) => h.lane)])) {
    if (!lane) continue;
    const piano = lane === "piano";
    const all = notesOf(map, lane).filter((n) => {
      const h = over.find((x) => n[0] >= x.start && n[0] < x.end);
      return (h ? h.lane === lane : lane === main) && n[2] > low;
    });
    if (!all.length) continue;
    const loud = Math.max(0.05, quantile(all.map((n) => n[3]), 0.9));
    const from = out.length;
    const gap = piano ? LEAD_GAP.piano : LEAD_GAP.other, most = piano ? 3 : 1;
    let last: LeadNote[] = [];
    for (let i = 0; i < all.length;) {
      let j = i;
      while (j < all.length && all[j][0] - all[i][0] < 0.05) j++;
      const struck = all.slice(i, j).sort((a, b) => b[2] - a[2]).slice(0, most);
      i = j;
      const t0 = struck[0][0];
      const leads = reading.lead.leads.some((s) => t0 >= s.start && t0 < s.end) || over.some((h) => t0 >= h.start && t0 < h.end);
      // (a chord's lower notes well under its top one: the line is what is followed)
      const notes = struck.map((n, q) => ({ t0: n[0], t1: Math.max(n[1], n[0] + 0.1), pitch: n[2], gain: clamp01(0.5 + 0.5 * (n[3] / loud)) * (leads ? 1 : 0.75) * (q ? 0.4 : 1), lane }));
      if (last.length && t0 - last[0].t0 < gap) {
        // (too close on the last: the louder of the two stays)
        const a = Math.max(...last.map((n) => n.gain)), b = Math.max(...notes.map((n) => n.gain));
        if (b <= a * 1.15) continue;
        out.splice(out.length - last.length, last.length);
      }
      out.push(...notes);
      last = notes;
    }
    // (each note's height in its section's own range, seven semitones at the least, a floor each: over the whole song's, a verse's riff
    // sat on one floor near the top and never moved)
    const mine = out.slice(from), secs = reading.sections;
    const of = (t: number) => { let k = 0; while (k + 1 < secs.length && secs[k + 1].start <= t + 0.05) k++; return k; };
    for (const k of new Set(mine.map((n) => of(n.t0)))) {
      const here = mine.filter((n) => of(n.t0) === k), ps = here.map((n) => n.pitch);
      let lo = quantile(ps, 0.05), hi = quantile(ps, 0.95);
      if (hi - lo < 7) { const m = (lo + hi) / 2; lo = m - 3.5; hi = m + 3.5; }
      for (const n of here) n.pitch = clamp01((n.pitch - lo) / (hi - lo));
    }
  }
  return out.sort((a, b) => a.t0 - b.t0);
}

export function planMusic(map: DriveMap, reading: Reading): BandMusic {
  const duration = map.track.duration_s, n = Math.ceil(duration / HOP) + 1;

  // ---- the bass: its own part, or the low notes of the part that has the most of them
  let bassLane: string | null = null, low = -1;
  let bassNotes = notesOf(map, "bass");
  if (bassNotes.length >= 24) bassLane = "bass";
  else {
    // (a piano's left hand before the rest: the separation leaves its bleed in the others, more notes of it than its own)
    let best: MapNote[] = [];
    for (const lane of ["piano", "guitar", "other"]) {
      const l = notesOf(map, lane).filter((x) => x[2] <= LOW_NOTE);
      if (best.length < 60 && l.length > best.length) { best = l; bassLane = lane; }
    }
    bassNotes = best;
    low = LOW_NOTE;
  }
  const bass = noteCurve(bassNotes, n, 0.28, 0.14);

  // ---- the lead (with no bass part, its low notes left to the ground)
  const lead = leadLine(map, reading, low);
  const active = new Float32Array(n);
  for (const x of lead) for (let i = Math.max(0, Math.floor(x.t0 / HOP)); i <= Math.min(n - 1, Math.ceil((x.t1 + 0.4) / HOP)); i++) active[i] = 1;
  const presence = smooth(active, 0.7);

  // ---- the pads and strings: how many sound and how hard, slowly; between the song's own quiet and full
  const full = new Float32Array(n);
  for (const [t0, t1, , vel] of notesOf(map, "other")) for (let i = Math.max(0, Math.floor(t0 / HOP)); i <= Math.min(n - 1, Math.ceil(t1 / HOP)); i++) full[i] += vel;
  const pads = smooth(full, 0.6);
  {
    const xs: number[] = [];
    for (let i = 0; i < n; i += 16) xs.push(pads[i]);
    const a = quantile(xs, 0.08), b = quantile(xs, 0.95);
    for (let i = 0; i < n; i++) pads[i] = b > a ? clamp01((pads[i] - a) / (b - a)) : 0;
  }

  // ---- no drums: no kick and no snare within a bar and a half either way
  const bars = Float64Array.from(map.grid.bars, (b) => b.start);
  const barLen = bars.length > 2 ? quantile(Array.from(bars).slice(1).map((b, i) => b - bars[i]), 0.5) : 2;
  const hits = Float64Array.from([...(map.parts.kick?.events ?? []), ...(map.parts.snare?.events ?? []), ...(map.parts.toms?.events ?? [])].map((e) => e[0]).sort((a, b) => a - b));
  const quiet = new Float32Array(n), reach = barLen * 1.5;
  for (let i = 0; i < n; i++) { const t = i * HOP, k = upper(hits, t - reach); quiet[i] = k < hits.length && hits[k] <= t + reach ? 0 : 1; }
  const drumless = smooth(quiet, 0.35);

  // ---- the drums and the guitar (a song with no guitar part: its barriers stay still)
  const ev = (lane: string): [number, number][] => (map.parts[lane]?.events ?? []).map((e) => [e[0], e[1] ?? 1]);
  const kick = hitCurve(ev("toms"), n, 0.09, 0.8, hitCurve(ev("kick"), n, 0.09));
  // (the lamps': the kick and the toms, each as strong as its gap to the last one lets it be)
  const struck = [...ev("kick").map((h) => [h[0], h[1]] as [number, number]), ...ev("toms").map((h) => [h[0], h[1] * 0.8] as [number, number])].sort((a, b) => a[0] - b[0]);
  const thump = hitCurve(struck, n, THUMP_FALL, 1, undefined, (gap) => THUMP_LEAST + (1 - THUMP_LEAST) * clamp01(gap / THUMP_GAP));
  const snare = hitCurve(ev("snare"), n, 0.16), hatsC = hitCurve(ev("hihat"), n, 0.1);
  const guitar = noteCurve(notesOf(map, "guitar"), n, 0.4, 0.2);
  const strummed = new Float32Array(n), flow = new Float32Array(n);
  {
    let b = 0;
    for (let i = 1; i < n; i++) {
      while (b + 1 < reading.bars.length && reading.bars[b + 1].start <= i * HOP) b++;
      strummed[i] = strummed[i - 1] + guitar[i] * HOP;
      flow[i] = flow[i - 1] + (0.15 + 1.1 * (reading.bars[b]?.level ?? 0.5)) * HOP;
    }
  }

  // ---- the beats, the builds' breaths and the drops' countdowns
  const beats = Float64Array.from(map.grid.beats);
  const beat = beats.length > 2 ? quantile(Array.from(beats).slice(1).map((b, i) => b - beats[i]), 0.5) : 0.5;
  const drops = reading.drops.map((b) => reading.bars[b]?.start).filter((t): t is number => t !== undefined).sort((a, b) => a - b);
  const breaths = drops.map((t) => ({ t, depth: BREATH_DROP }));
  for (const b of reading.builds) if (!drops.some((d) => Math.abs(d - b.end) < beat * 8)) breaths.push({ t: b.end, depth: BREATH_LAND });
  breaths.sort((a, b) => a.t - b.t);
  const countdown: { t: number; n: number }[] = [];
  drops.forEach((d, i) => {
    const k = upper(bars, d + 0.05) - 1, from = i ? drops[i - 1] + barLen * 2 : 0;
    for (let c = COUNT_FROM; c >= 1; c--) if (k - c >= 0 && bars[k - c] > from) countdown.push({ t: bars[k - c], n: c });
  });

  // (a drop's part: the section it opens, on through any that follow as drops)
  const parts = drops.map((t) => {
    let k = reading.sections.findIndex((x) => t + 0.1 >= x.start && t + 0.1 < x.end);
    while (k >= 0 && k + 1 < reading.sections.length && reading.sections[k + 1].fn === "drop") k++;
    return { t, end: k >= 0 ? Math.max(reading.sections[k].end, t + barLen * 4) : t + barLen * 8 };
  });

  return { lane: reading.lead.lane, lead, bass, pads, presence, drumless, kick, thump, drops: parts, snare, hats: hatsC, guitar, strummed, flow, beats, beat, breaths, countdown, bassLane, bars, duration };
}

/** A curve's value at `t` (0 outside the song). */
export function at(x: Float32Array, t: number): number {
  const f = t / HOP, i = Math.floor(f);
  if (f < 0 || i + 1 >= x.length) return 0;
  return x[i] + (x[i + 1] - x[i]) * (f - i);
}

/** The music's clock at `t` (s): a beat's length further at each beat, most of the way in its first third, so what moves by
 *  it steps with the beat and never quite stops. */
export function musicTime(m: BandMusic, t: number): number {
  const k = upper(m.beats, t) - 1;
  if (k < 0) return 0;
  const next = k + 1 < m.beats.length ? m.beats[k + 1] : m.beats[k] + m.beat;
  const f = clamp01((t - m.beats[k]) / Math.max(0.1, next - m.beats[k]));
  return (k + 1 - (1 - f) ** 3) * m.beat;
}

/** A drop's full power at `t` (0 none, 1 from the moment it lands to the end of its part, gone POWER_FALL after it), and
 *  how long ago the last one landed (s; 999 before any). */
export function powerAt(m: BandMusic, t: number): { power: number; age: number } {
  let power = 0, age = 999;
  for (const d of m.drops) if (t >= d.t) { age = t - d.t; power = t < d.end ? 1 : Math.max(0, 1 - (t - d.end) / POWER_FALL); }
  return { power, age };
}

/** How deep the picture holds its breath at `t` (0 none): over the last beat before a drop or a build's landing. */
export function breathAt(m: BandMusic, t: number): number {
  for (const b of m.breaths) if (t >= b.t - m.beat && t < b.t) { const u = (t - (b.t - m.beat)) / m.beat; return b.depth * u * u * (3 - 2 * u); }
  return 0;
}

/** The traffic signals' clock at `t`: the plan's cycle of `cycle` seconds stretched to a whole number of bars each half,
 *  so (their offsets in whole bars: `signalOffset`) a light turns green on a downbeat. */
export function signalTime(m: BandMusic, t: number, cycle: number): number {
  const k = upper(m.bars, t) - 1;
  if (m.bars.length < 2) return t;
  const bar = signalBar(m, cycle);
  if (k < 0) return ((t - m.bars[0]) / Math.max(0.2, m.bars[1] - m.bars[0])) * bar;
  const end = k + 1 < m.bars.length ? m.bars[k + 1] : m.bars[k] + (m.bars[k] - m.bars[k - 1]);
  return (k + (t - m.bars[k]) / Math.max(0.2, end - m.bars[k])) * bar;
}
const signalBar = (m: BandMusic, cycle: number): number => { const bar = m.duration / Math.max(1, m.bars.length); return cycle / 2 / Math.max(1, Math.round(cycle / 2 / bar)); };
export const signalOffset = (m: BandMusic, offset: number, cycle: number): number => { const b = signalBar(m, cycle); return Math.round(offset / b) * b; };

/** The lamps' swell at `t`: highest on the bar's downbeat, lowest in its middle, only where there are no drums. */
export function swellAt(m: BandMusic, t: number): number {
  const k = upper(m.bars, t) - 1;
  if (k < 0 || k + 1 >= m.bars.length) return 0;
  const f = clamp01((t - m.bars[k]) / Math.max(0.2, m.bars[k + 1] - m.bars[k]));
  return (0.5 + 0.5 * Math.cos(2 * Math.PI * f)) ** 2 * at(m.drumless, t);
}

/** A lead note's light at `t`: up in 20 ms, easing to two thirds while it is held, then away. */
export function leadLight(n: LeadNote, t: number): number {
  if (t < n.t0) return 0;
  const held = Math.min(t, n.t1) - n.t0;
  return n.gain * Math.min(1, (t - n.t0) / 0.02) * (0.3 + 0.7 * Math.exp(-held / 0.35)) * (t > n.t1 ? Math.exp(-(t - n.t1) / LEAD_RELEASE) : 1);
}

/** The lead's notes alight at `t` into `out` (LEAD_SLOTS x 4: the pitch, the light, the note's own number, 0), the
 *  brightest first. */
export function leadSlots(m: BandMusic, starts: Float64Array, t: number, out: Float32Array): void {
  out.fill(0);
  const on: [number, number][] = [];
  // (no note is looked for further back than this: a long one's fall is over by then, or it is the bass's business)
  for (let k = upper(starts, t) - 1; k >= 0 && t - starts[k] < 12; k--) {
    const v = leadLight(m.lead[k], t);
    if (v > 0.02) on.push([v, k]);
  }
  on.sort((a, b) => b[0] - a[0]);
  for (let i = 0; i < Math.min(LEAD_SLOTS, on.length); i++) {
    out[i * 4] = m.lead[on[i][1]].pitch; out[i * 4 + 1] = on[i][0]; out[i * 4 + 2] = on[i][1] % 4096;
  }
}

/** The lead's colour in a section, [r, g, b] as given: the section's first colour, unless it is pale and warm, near enough
 *  the city's lit windows that a note would read as a room with its light on (Someone Like You's peach): its second then,
 *  the voice's, told apart by where it plays. At full strength. */
export function leadTint(primary: [number, number, number], secondary: [number, number, number]): [number, number, number] {
  const apart = ([r, g, b]: [number, number, number]) => {
    const hi = Math.max(r, g, b, 1e-4), lo = Math.min(r, g, b);
    const warm = b === lo && r > 0.7 * hi ? clamp01(1 - Math.abs(g / Math.max(r, 1e-4) - 0.75) / 0.5) : 0;
    return ((hi - lo) / hi) * (1 - 0.6 * warm);
  };
  // (deepened, as the bass's: at the windows' brightness a pale colour comes out white, a lit office)
  const c = apart(primary) >= 0.6 || apart(primary) >= apart(secondary) ? primary : secondary;
  return deepen(c).map((x) => 0.97 * x + 0.03) as [number, number, number];
}

/** The bass's colour: the section's first, deepened, so it lies on the road as a colour and not as a pale haze. */
export const bassTint = (c: [number, number, number]): [number, number, number] => deepen(c);
function deepen(c: [number, number, number]): [number, number, number] { const hi = Math.max(...c, 1e-4); return c.map((x) => (x / hi) ** 2.4) as [number, number, number]; }

/** The tape at `t` into `out` (TAPE_N x 4 bytes), the newest first: the bass, the guitar, the kick, the snare (those two read by nothing since the lamps and the outlines fire at once); `off` the
 *  parts left out. */
export function writeTape(m: BandMusic, t: number, out: Uint8Array, off?: Set<string>): void {
  (["bass", "guitar", "kick", "snare"] as const).forEach((part, c) => {
    const x = m[part], none = !!off?.has(part);
    for (let k = 0; k < TAPE_N; k++) out[k * 4 + c] = none ? 0 : Math.round(255 * clamp01(at(x, t - k * HOP)));
  });
}

/** Where along the road a lead note's light hangs on the power lines: WIRE_AHEAD of the car as it sounds; in the
 *  opening, beside the car till it has passed the camera. */
export function wirePlace(r: Route, t: number): number {
  const o = r.shots[0];
  let ahead = WIRE_AHEAD;
  if (o?.shot === "open" && o.plant !== undefined) {
    const u = clamp01((t - (tAt(r, o.plant) - 1)) / 2.5);
    ahead = WIRE_BESIDE + (WIRE_AHEAD - WIRE_BESIDE) * u * u * (3 - 2 * u);
  }
  return sAt(r, t) + ahead;
}
