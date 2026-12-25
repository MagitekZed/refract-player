// Sections, their functions and their returns, read from what plays rather than from the map's labels.
//
// 1. Each bar becomes a vector of what plays: the loudness within the song's range, the kit and its pieces, the
//    voice, every pitched lane's activity, the density and the harmony over the phrase around it.
// 2. A segmentation picks the boundaries that make the stretches between them most uniform, paying a fixed price
//    per section, with a bonus where something marks a boundary: the map's own section and phrase boundaries (the
//    map's boundaries are measured; its labels are not), a crash on the downbeat, a lane coming in or going out, and
//    a section length in whole phrases (four bars).
// 3. Each section gets a function from its place and its contents (the grammar's: an intro before the band arrives,
//    a build rising into something louder, the hole just before a drop, a drop arriving with a surge out of a build,
//    a breakdown that subtracts mid-song, an outro after the last full section, verse- and chorus-like for the rest
//    by their level), and a letter by what it sounds like, so the same music returning gets the same letter and its
//    return count (the growth of its look).
import type { ReadSection, SectionFn, Span, ReadableMap, Phrase, EnergyClass } from "./types.ts";
import type { BarFacts } from "./bars.ts";
import { clamp01, hitsOf, lowerBound, mean, notesOf, percentile } from "./signal.ts";

const BAND = ["bass", "guitar", "piano", "other"];
/** the price of a section in the segmentation, in squared (song-scaled) feature units; the bonuses below are
 *  fractions of it */
export const SECTION_PRICE = 8;
const BONUS = { mapBoundary: 0.4, mapNear: 0.15, crash: 0.2, laneChange: 0.25, phrase: 0.2 };

export interface BarContext {
  voice: ("sings" | "gap" | "none")[];
  /** the voice silent through the bar (three quarters of it or more) */
  voiceOut: boolean[];
  /** the vocal lane's notes, for the register of a section */
  vocals: [number, number, number, number][];
  /** the map's own section label at each bar: a hint, one vote of three in the verse-or-chorus call, never alone */
  labels: string[];
  untrusted: boolean[];
  /** the energy class: a still or slow song has no drop (section 5) */
  energy: EnergyClass;
  /** false: a long climb whole, its arrival with it (`climbs`), as before 2026-11-18 */
  arrivals?: boolean;
  /** false: the band's arrival read by the main check alone, the singer over the drums before it an intro
   *  (`SINGER`), as before 2026-12-03 */
  singer?: boolean;
  /** false: a climb whose top is the band's landing dropped where that landing does not roll (`climbs` `landing`),
   *  as before 2026-12-03 */
  ending?: boolean;
  /** false: every short voiceless stretch of a sung song a breakdown, however loud (`BURST`), as before 2026-12-03 */
  burst?: boolean;
}

/** The per-bar vector the segmentation compares. Each feature is scaled by its spread over this song (with a floor,
 *  so a feature that barely moves is not blown up into noise): a ballad's small steps between verse and chorus
 *  count as much as a rock song's kit coming in, and one price per section serves every song. */
function vectors(facts: BarFacts[], ctx: BarContext): number[][] {
  const lanes = BAND.filter((l) => facts.some((f) => (f.onsets[l] ?? 0) > 0));
  // the harmony over the phrase around the bar (four bars), so a chord cycle inside a section reads as one colour
  const smooth = facts.map((_, k) => {
    const acc = new Array(12).fill(0);
    for (let j = Math.max(0, k - 2); j <= Math.min(facts.length - 1, k + 1); j++) facts[j].chroma.forEach((c, p) => (acc[p] += c));
    const n = Math.hypot(...acc);
    return n > 0 ? acc.map((c) => c / n) : acc;
  });
  // [weight, floor of the spread] per scalar feature; the harmony is one block
  const scalars: [number, number, (f: BarFacts, k: number) => number][] = [
    [1.3, 0.12, (f) => f.lufs / 10],
    [0.8, 0.3, (f) => (f.kit ? 1 : 0)], [0.5, 0.3, (f) => (f.kick ? 1 : 0)], [0.4, 0.3, (f) => (f.snare ? 1 : 0)],
    [0.4, 0.2, (f) => f.act.hihat ?? 0], [0.6, 0.2, (f) => clamp01(f.roll / 2)],
    // the voice over three bars: a breath between two lines is not a section
    [0.9, 0.3, (_f, k) => mean([k - 1, k, k + 1].filter((j) => j >= 0 && j < facts.length).map((j) => (ctx.voice[j] === "sings" ? 1 : 0)))],
    ...lanes.map((l) => [0.6, 0.2, (f: BarFacts) => f.act[l] ?? 0] as [number, number, (f: BarFacts, k: number) => number]),
    [0.5, 0.12, (f) => f.densityN],
  ];
  const cols = scalars.map(([w, floor, get]) => {
    const v = facts.map((f, k) => get(f, k));
    const m = mean(v), sd = Math.sqrt(mean(v.map((x) => (x - m) * (x - m))));
    return v.map((x) => (w * (x - m)) / Math.max(sd, floor));
  });
  const chromaSpread = Math.sqrt(mean(smooth.map((c, k) => (k ? c.reduce((a, x, p) => a + (x - smooth[k - 1][p]) ** 2, 0) : 0)))) || 1;
  const cw = 0.9 / Math.max(0.15, chromaSpread * 2);
  return facts.map((_, k) => [...cols.map((c) => c[k]), ...smooth[k].map((c) => cw * c)]);
}

/** LU a bar (or two) must fall under the bars either side to stand as an event of its own. */
export const DIP_LU = 4;

/** One- and two-bar events the segmentation would smooth over: a breath, a hole, a stop, a turnaround, a break bar
 *  with the band out. A bar (or a pair) is one when its loudness falls 4 LU or more under the two bars either side,
 *  or the band all but stops in it. Returns [first, last] index pairs. */
export function shortEvents(facts: BarFacts[]): [number, number][] {
  const out: [number, number][] = [];
  const named = ["bass", "guitar", "piano"].filter((l) => facts.some((x) => (x.onsets[l] ?? 0) > 0));
  // the named lanes (the `other` stem catches everything else, a pad's ring included, so it hides a stop)
  const lanes = named.length ? named : ["other"];
  const band = (x: BarFacts) => lanes.reduce((a, l) => a + (x.onsets[l] ?? 0), 0);
  const side = (a: number, z: number) => facts.slice(Math.max(0, a), Math.min(facts.length, z + 1));
  // a dip counts where it comes down from the song's substantial music (a quiet intro's own ebbs are not breaths)
  const floor = percentile(facts.map((x) => x.lufs), 0.3);
  const isEvent = (k: number, e: number) => {
    const inner = side(k, e), before = side(k - 2, k - 1), after = side(e + 1, e + 2);
    if (before.length < 1 || after.length < 1) return false;
    const lu = mean(inner.map((x) => x.lufs));
    const around = Math.min(mean(before.map((x) => x.lufs)), mean(after.map((x) => x.lufs)));
    const dip = around >= floor && lu <= around - DIP_LU;
    const nb = Math.min(mean(before.map(band)), mean(after.map(band)));
    const stop = nb >= 6 && mean(inner.map(band)) <= 0.35 * nb;
    // a beat or more of near silence inside a single bar: the hole after a hit
    const hush = e === k && facts[k].floorLufs <= Math.min(mean(before.map((x) => x.lufs)), mean(after.map((x) => x.lufs))) - 12;
    return dip || stop || hush;
  };
  for (let k = 1; k + 1 < facts.length; k++) {
    if (isEvent(k, k)) { const two = k + 2 < facts.length && isEvent(k + 1, k + 1); out.push([k, two ? k + 1 : k]); if (two) k++; continue; }
    if (k + 2 < facts.length && !isEvent(k + 1, k + 1) && isEvent(k, k + 1)) { out.push([k, k + 1]); k++; }
  }
  return out;
}

/** Where something marks a boundary at the start of bar k (a bonus against the section price). */
function boundaryBonus(map: ReadableMap, facts: BarFacts[], ctx: BarContext): number[] {
  const n = facts.length;
  const bonus = new Array(n).fill(0);
  const idx = new Map(facts.map((f, k) => [f.i, k]));
  const marks = new Set<number>();
  for (const s of [...(map.structure?.sections ?? []), ...(map.structure?.phrases ?? [])]) { const k = idx.get(s.bar_start); if (k !== undefined) marks.add(k); }
  for (const k of marks) { bonus[k] += BONUS.mapBoundary * SECTION_PRICE; if (k > 0 && !marks.has(k - 1)) bonus[k - 1] += BONUS.mapNear * SECTION_PRICE; if (k + 1 < n && !marks.has(k + 1)) bonus[k + 1] += BONUS.mapNear * SECTION_PRICE; }
  const crashes = hitsOf(map, "cymbals").filter((h) => h[1] >= 0.3).map((h) => h[0]);
  let c = 0;
  for (let k = 0; k < n; k++) {
    const f = facts[k], beat = f.dur / f.beats;
    while (c < crashes.length && crashes[c] < f.start - 0.25 * beat) c++;
    if (c < crashes.length && crashes[c] <= f.start + 0.25 * beat) bonus[k] += BONUS.crash * SECTION_PRICE;
  }
  // a lane coming in or going out and staying two bars: the kit, the voice, the bass
  const state = (k: number) => [facts[k].kit ? 1 : 0, ctx.voice[k] === "sings" ? 1 : 0, (facts[k].onsets.bass ?? 0) >= 2 ? 1 : 0];
  for (let k = 2; k + 1 < n; k++) {
    const a = state(k - 2), b = state(k - 1), x = state(k), y = state(k + 1);
    for (let j = 0; j < a.length; j++) if (a[j] === b[j] && x[j] === y[j] && b[j] !== x[j]) { bonus[k] += BONUS.laneChange * SECTION_PRICE; break; }
  }
  return bonus;
}

/** The segmentation: section starts (indices into facts) minimising the spread inside each section plus a price
 *  per section, less the bonuses where a section starts and for lengths in whole phrases. */
export function segment(map: ReadableMap, facts: BarFacts[], ctx: BarContext): number[] {
  const X = vectors(facts, ctx);
  const n = X.length, d = X[0]?.length ?? 0;
  if (!n) return [];
  const S = [new Array(d).fill(0)], Q = [0];
  for (let k = 0; k < n; k++) {
    const s = S[k].slice(); let q = Q[k];
    for (let j = 0; j < d; j++) { s[j] += X[k][j]; q += X[k][j] * X[k][j]; }
    S.push(s); Q.push(q);
  }
  const cost = (a: number, b: number) => { const L = b - a; let c = Q[b] - Q[a]; for (let j = 0; j < d; j++) { const m = S[b][j] - S[a][j]; c -= (m * m) / L; } return c; };
  const bonus = boundaryBonus(map, facts, ctx);
  const best = new Array(n + 1).fill(Infinity), from = new Array(n + 1).fill(0);
  best[0] = 0;
  for (let b = 1; b <= n; b++) {
    for (let a = Math.max(0, b - 48); a <= b - 2 || (a === 0 && b === 1); a++) {
      // two bars at least (the one-bar events below stand alone by their own evidence); a two-bar section pays half
      // as much again
      const L = b - a;
      const phrase = (L % 4 === 0 ? BONUS.phrase : 0) * SECTION_PRICE;
      const v = best[a] + cost(a, b) + SECTION_PRICE * (L <= 2 ? 1.5 : 1) - (a > 0 ? bonus[a] : 0) - phrase;
      if (v < best[b]) { best[b] = v; from[b] = a; }
    }
  }
  const starts = new Set<number>();
  for (let b = n; b > 0; b = from[b]) starts.add(from[b]);
  // the short events stand as sections of their own
  for (const [k, e] of shortEvents(facts)) { starts.add(k); if (e > k) starts.delete(e); if (e + 1 < n) starts.add(e + 1); }
  // and so does the voice leaving for three bars or more between sung bars (Get Lucky's three bars of the band
  // alone before its second verse, Sk8er Boi's guitar break): a line's rest is shorter
  for (const [k, e] of voiceOutStretches(ctx)) { starts.add(k); if (e + 1 < n) starts.add(e + 1); }
  return [...starts].sort((a, b) => a - b);
}

/** Runs of three bars or more with the voice out, with a sung bar within two before and after. */
export function voiceOutStretches(ctx: BarContext): [number, number][] {
  const out: [number, number][] = [];
  const n = ctx.voiceOut.length;
  const sings = (j: number) => j >= 0 && j < n && ctx.voice[j] === "sings";
  for (let k = 0; k < n; k++) {
    if (!ctx.voiceOut[k]) continue;
    let e = k; while (e + 1 < n && ctx.voiceOut[e + 1]) e++;
    if (e - k + 1 >= 3 && (sings(k - 1) || sings(k - 2)) && (sings(e + 1) || sings(e + 2))) out.push([k, e]);
    k = e;
  }
  return out;
}

export interface Seg {
  a: number; z: number; L: number;
  level: number; lufs: number; kit: number; kick: number; voice: number; density: number; band: number; roll: number; rollEnd: number;
  /** a roll's hits per second over the section and in its last two bars: six a second and up is a real roll on any
   *  grid (a fill at a phrase's end is less; a double-time grid halves the per-beat count but not this) */
  rollRate: number; rollEndRate: number;
  /** LU from the first two bars to the last two; the density and the band likewise */
  rise: number; firstLufs: number; lastLufs: number; densityRise: number; bandRise: number;
  chroma: number[]; lanes: number[];
  /** the voice's register: the mean pitch of the middle half of its notes in the section (NaN under four notes) */
  register: number;
  /** the vocal stem's level over the section (power mean, dBFS) */
  vocalsDb: number;
  /** the low end: the bass stem's level over the section, over its first two bars and over its last two (power
   *  means, dBFS; NaN where the map has no envelope of the stem) */
  low: number; firstLow: number; lastLow: number;
  /** the voice's notes per bar, and the map's label over most of the section (a hint) */
  vpb: number; label: string;
  fn?: SectionFn; music?: string;
  /** read as the band's burst (`BURST`): an instrumental that takes its music letter as the breakdown it was read as */
  burst?: boolean;
}

const bandOf = (f: BarFacts) => mean(BAND.map((l) => f.act[l] ?? 0));

function describe(facts: BarFacts[], ctx: BarContext, a: number, z: number): Seg {
  const bars = facts.slice(a, z + 1);
  const L = bars.length;
  const chroma = new Array(12).fill(0);
  for (const f of bars) f.chroma.forEach((c, p) => (chroma[p] += c));
  const cn = Math.hypot(...chroma);
  const lanesOf = (f: BarFacts) => [f.kit ? 1 : 0, f.kick ? 1 : 0, f.snare ? 1 : 0, f.act.hihat ?? 0, ...BAND.map((l) => f.act[l] ?? 0), ctx.voice[f.i] === "sings" ? 1 : 0];
  const lanes = lanesOf(bars[0]).map((_, j) => mean(bars.map((f) => lanesOf(f)[j])));
  const lv = bars.map((f) => f.level), lu = bars.map((f) => f.lufs);
  const head = mean(lu.slice(0, Math.min(2, L))), tail = mean(lu.slice(Math.max(0, L - 2)));
  return {
    a, z, L,
    level: mean(lv), lufs: mean(lu),
    kit: mean(bars.map((f) => (f.kit ? 1 : 0))), kick: mean(bars.map((f) => (f.kick ? 1 : 0))),
    voice: mean(bars.map((f) => (ctx.voice[f.i] === "sings" ? 1 : 0))),
    density: mean(bars.map((f) => f.densityN)),
    band: mean(bars.map((f) => mean(BAND.map((l) => f.act[l] ?? 0)))),
    roll: mean(bars.map((f) => f.roll)), rollEnd: Math.max(...bars.slice(Math.max(0, L - 2)).map((f) => f.roll)),
    rollRate: mean(bars.map((f) => (f.roll * f.beats) / f.dur)), rollEndRate: Math.max(...bars.slice(Math.max(0, L - 2)).map((f) => (f.roll * f.beats) / f.dur)),
    rise: tail - head, firstLufs: lu[0], lastLufs: lu[L - 1],
    densityRise: L >= 4 ? mean(bars.slice(L - 2).map((f) => f.densityN)) - mean(bars.slice(0, 2).map((f) => f.densityN)) : 0,
    bandRise: L >= 4 ? mean(bars.slice(L - 2).map(bandOf)) - mean(bars.slice(0, 2).map(bandOf)) : 0,
    chroma: cn > 0 ? chroma.map((c) => c / cn) : chroma, lanes,
    register: registerOf(ctx, facts[a].start, facts[z].end, bars.map((f) => ctx.voice[f.i] === "sings")),
    vocalsDb: powerMean(bars.map((f) => f.vocalsDb)),
    low: powerMean(bars.map((f) => f.bassDb)), firstLow: powerMean(bars.slice(0, Math.min(2, L)).map((f) => f.bassDb)), lastLow: powerMean(bars.slice(Math.max(0, L - 2)).map((f) => f.bassDb)),
    vpb: ctx.vocals.filter((nn) => nn[0] >= facts[a].start && nn[0] < facts[z].end).length / L,
    label: majority(bars.map((f) => ctx.labels[f.i] ?? "")),
  };
}

function majority(xs: string[]): string {
  const c = new Map<string, number>();
  for (const x of xs) c.set(x, (c.get(x) ?? 0) + 1);
  return [...c.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]?.[0] ?? "";
}

function powerMean(db: number[]): number {
  const v = db.filter(Number.isFinite);
  return v.length ? 10 * Math.log10(mean(v.map((x) => Math.pow(10, x / 10)))) : NaN;
}

function registerOf(ctx: BarContext, t0: number, t1: number, _sung: boolean[]): number {
  // the mean of the middle half of its notes: steadier than the median between a melody's two commonest pitches, and
  // deaf to a lane that doubles the voice at the octave now and then
  const p = ctx.vocals.filter((nn) => nn[0] >= t0 && nn[0] < t1).map((nn) => nn[2]).sort((x, y) => x - y);
  if (p.length < 4) return NaN;
  return mean(p.slice(Math.floor(p.length / 4), Math.ceil((3 * p.length) / 4)));
}

/** The thresholds in LU, scaled to the song's own swing between its quiet and loud bars (Sk8er Boi moves 2.7 LU
 *  from verse to last chorus, Children 13 from breakdown to drop), within fixed bounds. */
function thresholds(segs: Seg[]) {
  const lu = segs.flatMap((s) => new Array(s.L).fill(s.lufs) as number[]);
  const swing = percentile(lu, 0.95) - percentile(lu, 0.1);
  const within = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));
  return { louder: within(0.3 * swing, 1.5, 3), rise: within(0.25 * swing, 1.5, 2.5), surge: within(0.3 * swing, 2.5, 3.5), subtract: within(0.4 * swing, 2, 4), climb: within(0.5 * swing, 3, 6) };
}

/** The low end back in (Nero's Doomsday, 2026-11-19: its risers are as loud as the drops they land on, half an LU
 *  between them, so nothing surged and the reading found no drop in the song; its two drops sat under a build's
 *  look, a chorus's and a verse's). A build strips the bass and its drop brings it back: the bass stem `LOW_SLAM` dB
 *  and more over where the build left it (that counted no lower than `LOW_FLOOR`: in a song with hardly any bass,
 *  from one silence to a quieter one is no slam), and within `LOW_NEAR` of the level the stem has in the song's bassy
 *  sections (a bass coming back weak is none either). It speaks only where the loudness cannot: the build at the
 *  song's level already. */
export const LOW_SLAM = 10, LOW_FLOOR = -50, LOW_NEAR = 6;
/** The turn of a drop's phrase: this many bars of other music and fewer, before the pause the drop comes back from. */
export const DROP_TURN = 4;

/** The band's burst (the owner on 2026-12-03, of my review of Run Boy Run: "lets move to the next fix"). In a sung
 *  song the band without the voice for under five bars is a breakdown (Get Lucky's three bars before its second verse,
 *  Amaranth's 83, the owner's looks of 2026-11-09), and so Run Boy Run's 1:44 (bars 54-57: the full band and the kit,
 *  -7.1 LUFS, 1.8 LU over the song and its loudest stretch before the second chorus) wore a breakdown's quiet look at
 *  its peak. A short voiceless stretch `lu` LU and more over the song, the kit on where the song has one, is an
 *  instrumental: the burst. Get Lucky's (at the song's level) and Amaranth's (0.6 over) stay breakdowns. */
export const BURST = { lu: 1.5 };

/** The singer over the drums starts the song (the owner on 2026-12-03, of my review of Run Boy Run: "lets move on to
 *  the next one!"). The main check (`assignFunctions` isMain) asks of the band's arrival a band at the song's level, not
 *  rolling; a song that opens on the voice over a driving kit fails it, and its sung opening read as an intro under
 *  the title card: Run Boy Run's first 32 bars (the voice and the drums alone, the band's onsets 0.14, the toms a
 *  roll), Welcome to the Black Parade's 47 (the snare's march a roll), Innen alles neu's 20 (its first verse 4.6 LU
 *  under the song), the Phantom of the Opera's 18, At Least We Tried's 8. A section of three bars and more where the
 *  lead voice sings over the kit (in half its bars and more) and its kick (likewise), no more than `lu` LU under the
 *  song, opens it; every section over the kit and its kick so near the song's level from there to where the main check
 *  found the band is a verse where the voice sings, an instrumental where it rests (not a breakdown for the band
 *  thinned: in these songs the voice and the drums are the band). Only the opening:
 *  the main check is asked as before everywhere else (a wider one, a tom groove as no roll, cost Too Close's,
 *  Shattered's and Amaranth's tom builds their reading, 2026-11-28). */
export const SINGER = { kit: 0.5, kick: 0.5, lu: 6 };

/** Functions by the grammar's rules over the sections' contents and places. Levels are compared in LU (the song's
 *  own scale would make a 3 LU song's verse and chorus look a world apart). */
export function assignFunctions(segs: Seg[], hasVoice: boolean, hasKit: boolean, drops: boolean, singer = true, bursts = true): boolean {
  const n = segs.length;
  if (!n) return false;
  const T = thresholds(segs);
  const long = segs.filter((s) => s.L >= 3);
  const medianBand = percentile(long.flatMap((s) => new Array(s.L).fill(s.band) as number[]), 0.5);
  const songLufs = long.reduce((a, s) => a + s.lufs * s.L, 0) / Math.max(1, long.reduce((a, s) => a + s.L, 0));
  const mainLufs = percentile(long.flatMap((s) => new Array(s.L).fill(s.lufs)), 0.6);
  const topLufs = Math.max(...long.map((s) => s.lufs));
  // the main material: the band and (where the song has them) the kit, at the song's level or near it, not rolling
  // all through (that is a build); the first main section of a sung song is the first the voice sings in (an
  // instrumental opening on the full band is still the intro: Sk8er Boi's riff, Losing My Religion's mandolin)
  const isMain = (s: Seg) => s.L >= 3 && (!hasKit || s.kit >= 0.5) && s.lufs >= songLufs - 3 && s.band >= 0.2 && s.rollRate < 4;
  // ... but an intro is short: where the voice comes later than sixteen bars and a sixth of the song into the music,
  // the first main section on the band stands (Becoming Insane's voice is a sample until its second half)
  const total = segs.reduce((a, s) => a + s.L, 0);
  const startOf = (k: number) => segs.slice(0, k).reduce((a, s) => a + s.L, 0);
  // (the voice sung near its own level: a choir or a synth line in the vocal stem 8 dB under the lead voice does not
  // end the intro, Amaranth's opening)
  const leadDb = percentile(segs.filter((s) => s.voice >= 0.5).map((s) => s.vocalsDb), 0.5);
  const leadSung = (s: Seg) => s.voice >= 0.3 && (!Number.isFinite(leadDb) || !Number.isFinite(s.vocalsDb) || s.vocalsDb >= leadDb - 6);
  let firstMain = segs.findIndex((s) => isMain(s) && (!hasVoice || leadSung(s)));
  if (firstMain < 0 || startOf(firstMain) > Math.max(16, total / 6)) firstMain = segs.findIndex(isMain);
  // ... and the singer over the drums starts the song before that (`SINGER`): the sections from the first the lead
  // voice sings over the kit and its kick to where the main check found the band are no intro, and those of them
  // over the kit and its kick are its verse where the voice sings, an instrumental where it rests, however thin the
  // band, however the kit rolls, however quiet it is
  const drives = (s: Seg) => singer && hasKit && hasVoice && s.L >= 3 && s.kit >= SINGER.kit && s.kick >= SINGER.kick && s.lufs >= songLufs - SINGER.lu;
  const sings = (s: Seg) => drives(s) && leadSung(s);
  const mainRead = firstMain;
  const opened = segs.findIndex(sings);
  if (opened >= 0 && (firstMain < 0 || opened < firstMain)) firstMain = opened;
  let lastMain = -1; for (let k = n - 1; k >= 0; k--) if (isMain(segs[k])) { lastMain = k; break; }

  // a sung song: the voice in three fifths of its own span or more, from its first sung section to its last (the sung
  // songs cover 65 to 97 % of their span, Becoming Insane's sampled voice 51 %)
  const firstSung = segs.findIndex((s) => s.voice >= 0.5);
  let lastSung = -1; for (let k = n - 1; k >= 0; k--) if (segs[k].voice >= 0.5) { lastSung = k; break; }
  const span = firstSung >= 0 ? segs.slice(firstSung, lastSung + 1) : [];
  const sungShare = span.reduce((a, s) => a + s.voice * s.L, 0) / Math.max(1, span.reduce((a, s) => a + s.L, 0));
  const songIsSung = hasVoice && firstSung >= 0 && sungShare >= 0.6;

  // the low end (LOW_SLAM): the bass stem back in at a section's start, over where the one before left it
  const songLow = percentile(long.flatMap((s) => new Array(s.L).fill(s.low) as number[]), 0.75);
  const slams = (before: Seg, s: Seg) => Number.isFinite(s.firstLow) && Number.isFinite(before.lastLow) && s.firstLow >= songLow - LOW_NEAR && s.firstLow - Math.max(before.lastLow, LOW_FLOOR) >= LOW_SLAM;
  /** the next long section if the low end slams back in on it, where this one is at the song's level already (a
   *  riser as loud as its drop: `louderAhead` sees nothing there): on the kick, at the song's level */
  const lowAhead = (k: number) => {
    if (!hasKit || !(segs[k].lufs >= songLufs)) return -1;
    for (let j = k + 1; j < Math.min(n, k + 3); j++) { const s = segs[j]; if (s.L >= 3) return s.kit >= 0.5 && s.kick >= 0.5 && s.lufs >= songLufs && slams(segs[k], s) ? j : -1; }
    return -1;
  };
  /** the next long section if it is louder than this one by `by` LU and has the kit (where the song has one) */
  const louderAhead = (k: number, by: number) => {
    for (let j = k + 1; j < Math.min(n, k + 3); j++) { const s = segs[j]; if (s.L >= 3) return s.lufs >= segs[k].lufs + by && (!hasKit || s.kit >= 0.5) ? j : -1; }
    return -1;
  };
  const quietBar = (k: number) => {
    const s = segs[k], prev = segs[k - 1], next = segs[k + 1];
    const around = Math.min(prev?.lufs ?? 0, next?.lufs ?? 0);
    return s.lufs <= around - T.subtract || s.band <= 0.5 * Math.min(prev?.band ?? 1, next?.band ?? 1) || (hasKit && s.kit < 0.5 && (prev?.kit ?? 0) >= 0.5 && (next?.kit ?? 0) >= 0.5);
  };
  // rising: the loudness, a roll at the end, the density or the band growing over the section, or the kit there
  // without its kick (the snare and the hats climbing alone)
  // (a real roll, six hits a second: a fill at a phrase's end is not a rise)
  const rises = (s: Seg) => s.rise >= T.rise || s.rollEndRate >= 6 || s.densityRise >= 0.12 || s.bandRise >= 0.15 || (hasKit && s.kick < 0.4 && s.lanes[2] + s.lanes[3] >= 0.6);

  for (let k = 0; k < n; k++) {
    const s = segs[k];
    if (firstMain >= 0 && k < firstMain) {
      // before the band arrives: an intro, unless it rises into the arrival (a build) or is the gap just before it
      const target = louderAhead(k, T.surge);
      if (k > 0 && s.L <= 2 && target >= 0 && target <= k + 2 && quietBar(k)) s.fn = "hole";
      else if (k > 0 && k >= firstMain - 2 && ((louderAhead(k, 1) >= 0 && rises(s)) || (k === firstMain - 1 && s.rollEndRate >= 6))) s.fn = "build";
      else s.fn = "intro";
      continue;
    }
    if (lastMain >= 0 && k > lastMain && (s.kit < 0.5 || s.lufs <= segs[lastMain].lufs - 3 || k === n - 1)) { s.fn = "outro"; continue; }
    if (k < mainRead && drives(s)) { s.fn = leadSung(s) ? "verse" : "instrumental"; continue; }
    const next = segs[k + 1];
    if (s.L <= 2) {
      // (the low end back in after the pause a build ends on: measured from the build, which stripped the bass, not
      // from the pause; a bass-out bar inside a groove, or a bar's rest of the bass under a fill, is a break)
      const built = k > 0 && segs[k - 1].L >= 3 && segs[k - 1].fn === "build" ? lowAhead(k - 1) : -1;
      const louder = louderAhead(k, T.louder), target = louder >= 0 ? louder : built > k ? built : -1;
      // a hole opens onto different music; the same pause between two stretches of one groove is a break bar
      // (Becoming Insane's bass-out bar every eight bars)
      const prevLong = segs.slice(0, k).reverse().find((x) => x.L >= 3);
      const arrives = target >= 0 && segs[target].lufs >= mainLufs - 1 && (!prevLong || prevLong.music !== segs[target].music);
      if (target >= 0 && s.rollEnd >= 1.5 && !quietBar(k)) s.fn = "build";
      else if (arrives && target <= k + 2 && quietBar(k)) s.fn = "hole";
      else s.fn = "break";
      continue;
    }
    // subtracting: the kit or its kick gone, the loudness well under the song's, or the band thinned to half
    // (Someone Like You's hush: the voice as loud as ever over one chord a bar)
    const subtracts = (hasKit && s.kit <= 0.3 && s.lufs <= songLufs) || s.lufs <= songLufs - T.subtract || (hasKit && s.kick <= 0.2 && s.lufs <= songLufs - 1.5) || s.band <= 0.5 * medianBand;
    const target = louderAhead(k, T.louder);
    // a pre-drop: the low end slams back in after it, and it is the kick out with the snare and the hats climbing, or
    // the top of the build before it. A build, though its loudness is the drop's already and its band thin under the
    // riser (which reads as subtracting, below)
    const kickOut = hasKit && s.kick < 0.4 && s.lanes[2] + s.lanes[3] >= 0.6;
    const top = k > 0 && segs[k - 1].L >= 3 && segs[k - 1].fn === "build";
    if (lowAhead(k) >= 0 && (kickOut || top) && s.L <= 32) { s.fn = "build"; continue; }
    // a climb that ends in a roll into a hole is a build even when the hole is followed by something quieter
    const intoHole = s.rollEnd >= 2 && !!next && next.L <= 2 && quietBar(k + 1);
    // a real roll at the end (six hits a second and up) into a louder section on the kit, or into one where the roll
    // stops dead (a riser may peak louder than the drop it lands on: Sandstorm's)
    const rollsIn = s.rollEndRate >= 6 && !!next && next.L >= 3 && (next.lufs > s.lufs || next.rollRate <= 1.5) && (!hasKit || next.kit >= 0.5);
    // a short climb out of a breakdown into something louder, its loudness or its band between the two (Losing My
    // Religion's four bars from the hushed break into the third verse; Someone Like You's build back out of the hush)
    const prevLong = segs.slice(0, k).reverse().find((x) => x.L >= 3);
    const between = s.L <= 8 && target >= 0 && !!prevLong && (prevLong.fn === "breakdown" || prevLong.fn === "break")
      && (prevLong.lufs <= s.lufs - 1.5 || prevLong.band <= s.band - 0.1);
    // subtraction wins over a mild rise: a hushed break that swells a little is still the break
    if (subtracts && !(s.rollEndRate >= 6 || s.rise >= 2 * T.rise)) { s.fn = "breakdown"; continue; }
    if (((target >= 0 && rises(s)) || intoHole || rollsIn || between) && s.L <= 32) { s.fn = "build"; continue; }
    if (subtracts) { s.fn = "breakdown"; continue; }
  }
  // drops: a section that arrives with a surge out of a build, a hole or a breakdown, on the kick, at the song's level
  for (let k = 1; k < n; k++) {
    const s = segs[k];
    if (s.fn || s.L < 3) continue;
    const before = segs[k - 1];
    const lead = ["build", "hole", "breakdown"].includes(before.fn ?? "") || (k >= 2 && before.fn === "break" && ["build", "breakdown"].includes(segs[k - 2].fn ?? ""));
    // the surge: the loudness jumping (out of the build's last bar or its whole), or the band slamming back in
    const surge = Math.max(s.firstLufs - before.lastLufs, s.lufs - before.lufs) >= T.surge
      || (before.fn === "hole" && (s.firstLufs >= before.lufs + 2 || s.band >= before.band + 0.4))
      || (before.fn === "build" && (s.band >= before.band + 0.25 || (s.kick >= 0.8 && before.kick <= 0.4)))
      // or the build's roll stopping dead on the downbeat (Sandstorm's third drop lands no louder than its riser)
      || (before.fn === "build" && before.rollEndRate >= 6 && s.rollRate <= 1.5)
      // or the low end slamming back in out of a build, or over the hole it ended on (Doomsday's, both)
      || (before.fn === "build" && slams(before, s)) || (before.fn === "hole" && k >= 2 && slams(segs[k - 2], s));
    // the first arrival of the main material is a drop only at the song's top (Sandstorm's first drop sits 1.2 LU
    // under its loudest; Becoming Insane's first groove 4.4 LU under its final drop, a verse); no kick, no drop (a
    // ballad's chorus after its breath is a chorus), and none in a still or slow song
    const top = k > firstMain || s.lufs >= topLufs - 2.5;
    // in a sung song the drop is sung: a voiceless arrival there is a break in the song (Amaranth's 83)
    const sungEnough = !songIsSung || s.voice >= 0.5;
    if (drops && lead && surge && top && sungEnough && s.lufs >= songLufs && hasKit && s.kick >= 0.5) s.fn = "drop";
  }
  // the approach: the section just before a hole that opens a drop is its build, rising or not (Sk8er Boi's quiet
  // pre-chorus, where the show brings an element back every two bars toward the hole)
  for (let k = 0; k + 2 < n; k++) {
    if (segs[k].L >= 3 && segs[k + 1].fn === "hole" && segs[k + 2].fn === "drop" && (!segs[k].fn || segs[k].fn === "breakdown")) segs[k].fn = "build";
  }
  // a drop goes on over its break bars: the same music after a bar's pause is still the drop; and over the turn of
  // its phrase before that pause, DROP_TURN bars and fewer of other music that nothing else has named (Doomsday's
  // first drop: twelve bars, three of a turn, a bar's pause, and the twelve again)
  for (let k = 1; k < n; k++) {
    const s = segs[k];
    if (s.fn || s.L < 3) continue;
    let j = k - 1; while (j >= 0 && segs[j].fn === "break") j--;
    const paused = j < k - 1;
    if (paused && j >= 1 && !segs[j].fn && segs[j].L >= 3 && segs[j].L <= DROP_TURN && segs[j - 1].fn === "drop") j--;
    if (j >= 0 && paused && segs[j].fn === "drop" && segs[j].music === s.music) s.fn = "drop";
  }
  // in a sung song the band without the voice after the first sung section is an instrumental (five bars and up:
  // Sk8er Boi's guitar break, One's instrumental, which runs on to the end) or a breakdown (shorter: Get Lucky's three
  // bars before its second verse, Amaranth's 83); the owner's looks, 2026-11-09. A section's voice is gone where its
  // lane falls silent or its stem sits 10 dB under the song's sung level (Sk8er Boi's break keeps a few bleed notes)
  const voiceless = (s: Seg) => s.voice < 0.25 || (Number.isFinite(leadDb) && s.vocalsDb <= leadDb - 10);
  // (and in a voiced song outside the drop grammar, however little it sings: Once Upon a Time sings under half its
  // span and its voiceless stretches are instrumentals to the owner; Becoming Insane's grooves around its sampled
  // voice belong to its builds and drops)
  if (songIsSung || (hasVoice && firstSung >= 0 && !segs.some((s) => s.fn === "drop"))) {
    for (let k = firstSung + 1; k < n; k++) {
      const s = segs[k];
      if (s.fn || !voiceless(s) || s.L < 3 || s.band < 0.2) continue;
      if (k > lastSung && s.L < 5) continue;
      // (a short one at full, the kit on and `BURST.lu` over the song, is no breakdown: the band's burst, `BURST`)
      const burst = bursts && s.lufs >= songLufs + BURST.lu;
      s.fn = (s.L >= 5 || burst) && (!hasKit || s.kit >= 0.5) ? "instrumental" : "breakdown";
      if (s.L < 5 && s.fn === "instrumental") s.burst = true;
    }
  }
  // the rest: verse- or chorus-like. Where the voice sings, by its register: every sung target show and the songs the
  // owner checked put the chorus two to eight semitones over the verse, while the loudness does not tell them apart
  // (Get Lucky climbs into its chorus louder than the chorus itself; Sk8er Boi's third verse is as loud as a chorus)
  const rest = segs.filter((s) => !s.fn);
  // (a section is sung from a third of its bars: Get Lucky's verse lines are short, with long rests between)
  const sung = rest.filter((s) => s.voice >= 0.3 && Number.isFinite(s.register));
  // (the verse's register is the low tenth of the sung material, weighted by bars, so a song may open on its chorus
  // or repeat it far more often than its verse, as Get Lucky does; chorus-like is two semitones or more over it.)
  // The register is one vote of three: the voice denser than the verse's (its notes a bar 1.4 times the low tenth of
  // the sung bars': Sk8er Boi's and Get Lucky's choruses sing twice the verse's syllables) is the second, and the
  // map's own label saying chorus the third, a hint that never decides alone. Two votes make a chorus (Once Upon a
  // Time sings its verse and its chorus in one register, its chorus denser; the owner's third look, 2026-11-09)
  const byBars = sung.flatMap((s) => new Array(s.L).fill(s.register) as number[]);
  const verseReg = percentile(byBars, 0.1);
  const regCut = verseReg + 2;
  const verseVpb = percentile(sung.flatMap((s) => new Array(s.L).fill(s.vpb) as number[]), 0.1);
  const chorusVotes = (s: Seg) => (s.register >= regCut ? 1 : 0) + (verseVpb > 0 && s.vpb >= 1.4 * verseVpb ? 1 : 0) + (s.label === "chorus" ? 1 : 0);
  const byRegister = hasVoice && sung.length >= 2;
  // elsewhere (no voice, or one register): by the loudness and the density, split where they part most
  // (the voice's share is no guide: Losing My Religion's choruses rest the voice more than its verses)
  const e = (s: Seg) => s.lufs / 3 + 0.5 * s.density;
  const vals = [...new Set(rest.map(e))].sort((x, y) => x - y);
  let cut = Infinity, gapBest = 0;
  for (let j = 1; j < vals.length; j++) {
    // the split that leaves the most separated groups, weighted against lopsided splits of a lone outlier
    const lo = vals.slice(0, j), hi = vals.slice(j);
    const g = (mean(hi) - mean(lo)) * Math.sqrt(Math.min(lo.length, hi.length) / vals.length);
    if (g > gapBest) { gapBest = g; cut = vals[j]; }
  }
  for (const s of rest) {
    if (byRegister && sung.includes(s)) s.fn = chorusVotes(s) >= 2 ? "chorus" : "verse";
    else s.fn = gapBest >= 0.12 && e(s) >= cut ? "chorus" : "verse";
  }
  // a pre-chorus: music heard twice or more that leads straight into another chorus-like music every time is the
  // build into it (Get Lucky's climb, three times, into its chorus)
  const leadsIn = new Map<string, { n: number; into: number }>();
  for (let k = 0; k < n; k++) {
    if (segs[k].fn !== "chorus") continue;
    const m = leadsIn.get(segs[k].music!) ?? { n: 0, into: 0 };
    m.n++;
    const next = segs[k + 1];
    if (next && next.fn === "chorus" && next.music !== segs[k].music) m.into++;
    leadsIn.set(segs[k].music!, m);
  }
  for (const s of segs) { const m = leadsIn.get(s.music!); if (s.fn === "chorus" && m && m.n >= 2 && m.into === m.n) s.fn = "build"; }
  return songIsSung;
}

/** A bridge: sung music heard once (its letter nowhere else), after the song's second chorus-like section and before
 *  a later one, in the song's back half, where the reading had a verse or a chorus (the owner's second look,
 *  2026-11-09: Amaranth's 87; Someone Like You's sheet names its bridge so too). One stretch per song, and only in a
 *  sung song: a rap's verses never repeat their melody, so "heard once" says nothing there before the back half, and
 *  a sampled voice (Becoming Insane) sings no bridge. Read once the letters are final. */
function bridges(segs: Seg[], sung: boolean): void {
  if (!sung) return;
  const count = new Map<string, number>();
  for (const s of segs) count.set(s.music!, (count.get(s.music!) ?? 0) + 1);
  const total = segs.reduce((a, s) => a + s.L, 0);
  const high = (s: Seg) => s.fn === "chorus" || s.fn === "drop";
  const candidate = (k: number) => {
    const s = segs[k];
    if ((s.fn !== "chorus" && s.fn !== "verse") || s.voice < 0.5 || s.L < 4 || count.get(s.music!) !== 1) return false;
    if (s.a < 0.45 * total) return false;
    return segs.slice(0, k).filter(high).length >= 2 && segs.slice(k + 1).some(high);
  };
  for (let k = 0; k < segs.length; k++) {
    if (!candidate(k)) continue;
    for (let j = k; j < segs.length && candidate(j); j++) segs[j].fn = "bridge";
    return;
  }
}

/** A climb's top section is the arrival, not more of the build, where it is at this much of the song's range of
 *  loudness and more (the sections the climb rule had swallowed sat at 0.80 to 0.99; a build's own quiet steps under
 *  0.6). */
export const ARRIVED = 0.75;

/** A long climb: consecutive sections each louder than the last, rising by the song's climb over all, that end in a
 *  roll or a hole, are one build however they were cut (Becoming Insane's thirty-one-bar anthem). Songs with a kit.
 *
 *  A climb leads somewhere (the owner, 2026-11-18, of The Metal's bars 35 to 55: "this song is intense and the guitar
 *  and drums are driving. we shouldn't be sitting on the same shot so long, and there feels like a lot of guitar and
 *  drums that we aren't hitting": a quiet sung interlude and then the full band landing 9 LU up at bar 39 were one
 *  build of 36 s, the riff played under the build's sparse look and no cut on its landing). The climb's top section,
 *  where it is the song's main material at the song's level (`ARRIVED`, the kit in it) and nothing arrives after it
 *  (no roll into a pause, no pause and then the band, no surge into the next section, no roll stopping dead on its
 *  downbeat), is the arrival itself: it keeps the function it had (a drop, a chorus, a verse), and so the next under
 *  it. What is left of the climb is a build where it still rises by the song's climb, ending now on that arrival;
 *  the rule only takes from a climb the sections made one, it makes none of its own. Over the library
 *  the rule had made builds of sixteen such sections in ten songs (Move Along's last chorus, Dream On's two, the 46 s
 *  that close Tonight and the Rest of My Life, most of Thnks fr th Mmrs: one build of 132 s); Becoming Insane's
 *  anthem, whose top runs into a break bar and the last drop, stands. `arrivals` false: every climb whole, as before
 *  2026-11-18.
 *
 *  A climb that rolls into the band's landing (`landing`; the owner on 2026-12-03, of my review of Run Boy Run's last
 *  minute: "Build it"). The rule asked the roll of the climb's very top, and where the climb rises on into the band's
 *  landing that top is the landing (Run Boy Run's finale at 3:01, which rolls into nothing: the song ends), so the
 *  climb was dropped whole and 2:25 to 3:01 read build, verse, build (the show rose, fell back to a verse's look at
 *  2:47, and rose again). Where the climb's top sections are the band's landing (the arrivals taken off its top), the
 *  roll is asked of the section the climb now ends on: a roll into the landing. Only climbs the rule dropped are made:
 *  every climb it made before reads as before; and this route makes a build neither of a drop at the climb's top (a
 *  landing of its own) nor of a breakdown at its foot (a quiet stretch it sets out from). `landing` false: as before
 *  2026-12-03. */
export function climbs(segs: Seg[], hasKit: boolean, arrivals = true, landing = true): void {
  if (!hasKit) return;
  const T = thresholds(segs);
  /** something arrives after section e: its roll runs into a pause (a hole, a break bar: the build's own end,
   *  whatever follows), a pause and then the band at about its level or over, a surge into the next section, or its
   *  roll stopping dead on the next one's downbeat */
  const arrivesAfter = (e: number): boolean => {
    const s = segs[e];
    let j = e + 1, paused = false;
    while (j < segs.length && segs[j].L <= 2) { paused = true; j++; }
    if (paused && s.rollEnd >= 1.5) return true;
    const next = segs[j];
    if (!next || next.fn === "outro" || next.kit < 0.5) return false;
    if (paused) return next.lufs >= s.lufs - T.louder;
    return Math.max(next.firstLufs - s.lastLufs, next.lufs - s.lufs) >= T.surge || (s.rollEndRate >= 6 && next.rollRate <= 1.5);
  };
  for (let k = 0; k < segs.length; k++) {
    if (segs[k].L < 3 || ["intro", "outro"].includes(segs[k].fn ?? "")) continue;
    let e = k;
    while (e + 1 < segs.length && segs[e + 1].L >= 3 && segs[e + 1].lufs >= segs[e].lufs + 0.8 && segs[e + 1].fn !== "outro") e++;
    if (!(e > k && segs[e].lufs - segs[k].lufs >= T.climb)) continue;
    const next = segs[e + 1];
    // the climb, less the sections at its top the band has landed on
    let top = e;
    if (arrivals) while (top > k && segs[top].level >= ARRIVED && segs[top].kit >= 0.5 && !arrivesAfter(top)) top--;
    // it ends in a roll or a hole; or, where the band lands at its top (`landing`), it rolls into that landing (a
    // drop is a landing of its own: this route never makes a build of one, Heavyweight's kick back at 6:10)
    const rolls = segs[e].rollEnd >= 1.5 || (!!next && next.fn === "hole");
    let foot = k;
    if (!rolls) {
      if (landing && arrivals) while (top > k && segs[top].fn === "drop") top--;
      if (!(landing && arrivals && top < e && segs[top].rollEnd >= 1.5)) continue;
      // (nor of a breakdown at its foot: a quiet stretch of its own the climb sets out from, December's near silence
      // at 2:53, which the first cut took into the build and so under a verse's look in a slow song)
      while (foot < top && segs[foot].fn === "breakdown") foot++;
      if (!(top > foot && segs[top].lufs - segs[foot].lufs >= T.climb)) continue;
    }
    e = top;
    if (e > foot && segs[e].lufs - segs[foot].lufs >= T.climb) for (let j = foot; j <= e; j++) segs[j].fn = "build";
  }
}


/** What a bar sounds like for the repeat test: the band's chord, the voice's notes, which lanes play. */
export interface BarSound { chroma: number[]; melody: number[]; lanes: number[]; lufs: number }

export function barSounds(map: ReadableMap, facts: BarFacts[], ctx: BarContext): BarSound[] {
  const notes = notesOf(map, "vocals");
  return facts.map((f, k) => {
    const melody = new Array(12).fill(0);
    if (ctx.voice[k] === "sings") {
      for (let j = lowerBound(notes, f.start - 8, (n) => n[0]); j < notes.length && notes[j][0] < f.end; j++) {
        const n = notes[j], a = Math.max(f.start, n[0]), z = Math.min(f.end, n[1] ?? n[0]);
        if (z > a) melody[Math.round(n[2]) % 12] += z - a;
      }
      const m = Math.hypot(...melody); if (m > 0) for (let p = 0; p < 12; p++) melody[p] /= m;
    }
    const lanes = [f.kit ? 1 : 0, f.kick ? 1 : 0, f.snare ? 1 : 0, f.hats ? f.act.hihat ?? 0 : 0, ctx.voice[k] === "sings" ? 1 : 0, ...BAND.map((l) => f.act[l] ?? 0)];
    return { chroma: f.chroma, melody, lanes, lufs: f.lufs };
  });
}

const dot = (a: number[], b: number[]) => a.reduce((s, x, p) => s + x * b[p], 0);

/** A pitch-class profile `t` semitones up. */
const transposed = (a: number[], t: number) => (t ? a.map((_, p) => a[(p - t + 12) % 12]) : a);

/** How alike two stretches sound, bar against bar from their starts (the best of a bar's slip either way): the same
 *  music returning repeats its chords in order, its melody and its lanes, whatever its loudness this time.
 *  `shifts` are the semitones the later stretch may sit above the earlier one, one shift held over the whole stretch
 *  (a last chorus a key up is the same chorus: Amaranth's reads 0.68 as it stands and 0.87 two semitones down);
 *  `detail.melody` receives the melody's own likeness at the best match, over the bars both stretches sing (0 where
 *  they sing under half of them). */
export function musicSimilarity(S: BarSound[], a1: number, z1: number, a2: number, z2: number, shifts: number[] = [0], detail?: { melody: number }): number {
  const L = Math.min(z1 - a1, z2 - a2) + 1;
  let best = 0;
  for (const up of shifts) for (const off of [0, -1, 1]) {
    let s = 0, n = 0, melody = 0, sungN = 0;
    for (let i = 0; i < L; i++) {
      const p = a1 + i, q = a2 + i + off;
      if (q < a2 || q > z2 || p > z1) continue;
      const x = S[p], y = S[q];
      const sung = x.melody.some((v) => v > 0) && y.melody.some((v) => v > 0);
      const band = dot(transposed(x.chroma, up), y.chroma), mel = sung ? dot(transposed(x.melody, up), y.melody) : band;
      if (sung) { melody += mel; sungN++; }
      // the arrangement counts as much as the chords: a trance song's sections share one riff and differ by what
      // plays under it (Children); the loudness may grow on a return, but not by a different arrangement's 6 LU
      const lanes = 1 - mean(x.lanes.map((v, j) => Math.abs(v - y.lanes[j])));
      const loud = 1 - Math.min(1, Math.abs(x.lufs - y.lufs) / 6);
      s += 0.3 * band + 0.2 * mel + 0.35 * lanes + 0.15 * loud; n++;
    }
    // (the melody's likeness counts only where both stretches are sung through half their bars: two unsung
    // stretches have no melody to repeat)
    if (n >= Math.max(1, L - 1) && s / n > best) { best = s / n; if (detail) detail.melody = sungN * 2 >= n ? melody / sungN : 0; }
  }
  return best;
}

/** Same music, the same letter. */
export const SAME_MUSIC = 0.86;

/** What a function is for the purpose of returns: the same music arriving as a drop and heard as a verse before it
 *  wears two looks (every target show did so), while a chorus and a drop may be one look growing. */
export const FAMILY: Record<SectionFn, string> = { intro: "low", outro: "low", breakdown: "low", verse: "mid", instrumental: "mid", bridge: "mid", chorus: "high", drop: "high", build: "turn", hole: "turn", break: "turn" };

/** A drop heard again is the song's hook coming back (every drop of Becoming Insane and Sandstorm wore one look):
 *  against an earlier drop the bar may differ more than two stretches of a verse may, since the producer varies the
 *  hook's top line between drops while the kit, the bass and the arrangement hold. */
export const SAME_DROP = 0.74;

/** A chorus or a drop heard again may sit a key up (the last chorus's lift): compared as it stands and one to three
 *  semitones down. Only the high family, and only upward: a verse and a bridge that happen to match under some
 *  transposition are not one music. */
export const KEY_UP = [0, 1, 2, 3];

/** A sung chorus heard again is the hook coming back, and a sung verse the verse: where the melody itself repeats,
 *  the bar is lower than `SAME_MUSIC`, since a distorted band's chords transcribe noisily while the voice's line
 *  holds (One's three choruses read 0.76 to 0.81 against each other with the melody at 0.63 to 0.75, its two verses
 *  0.85 with the melody at 0.82). Without the melody the bar stands: In Da Club's rapped stretches share their
 *  chords and their lanes and read 0.79 with a melody of 0.19, and are not one chorus. */
export const SAME_HOOK = 0.76, HOOK_MELODY = 0.55;
export const SAME_VERSE = 0.82, VERSE_MELODY = 0.7;

/** Letters by what the sections sound like, bar by bar (and, once the functions are read, within a family).
 *  With the functions read, three rules follow the grammar rather than the sound (planner rules, step 3: the
 *  returns are what growth on return depends on, and they were the reading's weakest score):
 *  - the turns (builds, holes, breaks) return by function: a riser is a riser and a hole a hole whatever plays in it
 *    (every target sheet wore one look on each), a run of builds one climb, so its parts share one letter and a climb
 *    returns where another of a like length (within 2.5 times) came before;
 *  - a drop is compared with the earlier drops first, at SAME_DROP, and over its best-matching stretch of a longer one
 *    (a short drop is the head of a long one returning);
 *  - a section of the high family (a chorus, a drop) may be the head of a longer one returning: the length test
 *    compares it with the other's first bars, not the other's whole length;
 *  - and (the audit of 2026-11-11) a section of the high family is also compared a key up (`KEY_UP`), and a sung
 *    chorus or verse whose melody repeats an earlier one's returns at a lower bar (`SAME_HOOK`, `SAME_VERSE`). */
function assignMusic(segs: Seg[], S: BarSound[], byFamily = false): void {
  let next = 0;
  const letter = (k: number) => String.fromCharCode(65 + (k % 26)) + (k >= 26 ? String(Math.floor(k / 26) + 1) : "");
  const TURN = new Set<SectionFn>(["build", "hole", "break"]);
  // a run of builds (a hole between two builds included) is one climb: its length, for the turn rule
  const climbOf = new Map<number, { first: number; L: number }>();
  if (byFamily) for (let k = 0; k < segs.length; k++) {
    if (segs[k].fn !== "build" || climbOf.has(k)) continue;
    let e = k; while (e + 1 < segs.length && (segs[e + 1].fn === "build" || (segs[e + 1].fn === "hole" && segs[e + 2]?.fn === "build"))) e++;
    const L = segs.slice(k, e + 1).reduce((a, s) => a + s.L, 0);
    for (let j = k; j <= e; j++) if (segs[j].fn === "build") climbOf.set(j, { first: k, L });
  }
  for (let k = 0; k < segs.length; k++) {
    const s = segs[k];
    if (byFamily && TURN.has(s.fn!)) {
      const c = climbOf.get(k);
      if (c && c.first < k) { s.music = segs[c.first].music; continue; }
      const L = c?.L ?? s.L;
      const like = segs.slice(0, k).findIndex((o, j) => o.fn === s.fn && (climbOf.get(j)?.first ?? j) === j && Math.max(L, climbOf.get(j)?.L ?? o.L) / Math.min(L, climbOf.get(j)?.L ?? o.L) <= 2.5);
      s.music = like >= 0 ? segs[like].music! : letter(next++);
      continue;
    }
    // two measures: the plain one (the music as it stands, the drops' lower bar), and the wider one the audit of
    // 2026-11-11 added (a key up, the hook's and the verse's lower bars where the melody repeats)
    let plainJ = -1, plainS = 0, wideJ = -1, wideS = 0;
    // (a burst is matched as the breakdown it was read as: finding it a return of an earlier instrumental freed its
    // letter and renamed every new music after it, and the planner's draws are keyed by the letters, so One's looks
    // after 5:04 were drawn again; `BURST`)
    const fam = (x: Seg) => (x.burst ? FAMILY.breakdown : FAMILY[x.fn!]);
    const high = byFamily && fam(s) === "high";
    for (let j = 0; j < k; j++) {
      const o = segs[j];
      if ((s.L <= 2) !== (o.L <= 2)) continue;
      if (byFamily && fam(s) !== fam(o)) continue;
      // the head of a longer high section returning, or a longer one opening with a shorter one's music: compare the
      // two over the shorter's length from their starts
      const oz = high && o.L > s.L ? Math.min(o.z, o.a + s.L - 1) : o.z;
      const sz = high && s.L > o.L ? Math.min(s.z, s.a + o.L - 1) : s.z;
      const oL = oz - o.a + 1, sL = sz - s.a + 1;
      if (Math.max(sL, oL) / Math.min(sL, oL) > 2.5) continue;
      const here = { melody: 0 };
      const v0 = musicSimilarity(S, o.a, oz, s.a, sz, [0], here);
      // a drop against an earlier drop: the hook returning, at a lower bar
      const drops = byFamily && s.fn === "drop" && o.fn === "drop" ? SAME_MUSIC - SAME_DROP : 0;
      if (v0 + drops > plainS) { plainS = v0 + drops; plainJ = j; }
      if (!byFamily) continue;
      // a key up (the high family), and a sung chorus or verse against an earlier one, the melody repeating
      const up = { melody: here.melody };
      const v = high ? musicSimilarity(S, o.a, oz, s.a, sz, KEY_UP, up) : v0;
      let wide = v + drops;
      if (s.fn === o.fn && s.fn === "chorus" && v >= SAME_HOOK && up.melody >= HOOK_MELODY) wide = Math.max(wide, v + (SAME_MUSIC - SAME_HOOK));
      if (s.fn === o.fn && s.fn === "verse" && v >= SAME_VERSE && up.melody >= VERSE_MELODY) wide = Math.max(wide, v + (SAME_MUSIC - SAME_VERSE));
      if (wide > wideS) { wideS = wide; wideJ = j; }
    }
    // The plain measure decides wherever it finds the music (so nothing it read before the audit moves); the wider one
    // only adds returns the plain one misses. A return found that way leaves the letter it would have taken unused:
    // the letters after it keep their names, and the planner's draws are keyed by them (rules/sequence.ts, `pick:`),
    // so finding that One's second chorus is its first does not re-roll the looks of everything after it.
    if (plainJ >= 0 && plainS >= SAME_MUSIC) s.music = segs[plainJ].music!;
    else if (wideJ >= 0 && wideS >= SAME_MUSIC) { s.music = segs[wideJ].music!; next++; }
    else s.music = letter(next++);
  }
}

/** A break where the music holds (the owner on 2026-11-29, after Run Boy Run's breaths in its loudest stretch: "Build
 *  it"): a bar or two of new material is read as a break (`assignFunctions`), and the show darkens for a break (a breath,
 *  a glimmer); but where nothing stops it is no pause: as loud as the louder of the long sections either side, within
 *  `lu` LU, the kit playing on where it played before it, the bass not out (`low` dB and more under the long sections
 *  either side, where they have it), the notes as many (the density `density` of the long sections' either side and
 *  more: where the band stops and the drums play on, as in Sk8er Boi's breaks, the notes fall to 0.6 of it).
 *  As loud, the kit and the bass on, but the notes thinned, the band stops (`stops`): Sk8er Boi's drum breaks,
 *  Welcome to the Black Parade's stabs at 23-24 (2026-12-03): no pause either, and the show plays it lit. In the library half the breaks were so (77 of 161 in 36 songs, 2026-11-29); every gap the target shows were
 *  drawn from dips 3 LU and more (Someone Like You's breaths, Becoming Insane's bass-out bars, Children's gaps). */
export const HOLDS = { lu: 1.5, low: 10, density: 0.75 };

/** Each break's reading against the music either side: "the music holds (...)", "the band stops (...)" or "a pause
 *  (...)". */
function holding(segs: Seg[], hasKit: boolean, h = HOLDS): Map<number, string> {
  const out = new Map<number, string>();
  segs.forEach((s, k) => {
    if (s.fn !== "break") return;
    let a = k - 1; while (a >= 0 && segs[a].L < 3) a--;
    let b = k + 1; while (b < segs.length && segs[b].L < 3) b++;
    const prev = segs[a], next = segs[b];
    const sides = [prev, next].filter((x): x is Seg => !!x);
    if (!sides.length) return;
    const louder = Math.max(...sides.map((x) => x.lufs));
    const lu = s.lufs - louder;
    const lows = [prev?.lastLow, next?.firstLow].filter((x): x is number => Number.isFinite(x) && x! > LOW_FLOOR);
    const low = Number.isFinite(s.low) && lows.length ? s.low - Math.max(...lows) : 0;
    const dense = s.density / Math.max(1e-6, mean(sides.map((x) => x.density)));
    const kitOut = hasKit && (prev?.kit ?? 0) >= 0.5 && s.kit < 0.5;
    const facts = `${lu >= 0 ? "+" : ""}${lu.toFixed(1)} LU against the louder side, the bass ${low >= 0 ? "+" : ""}${low.toFixed(0)} dB, the notes x${dense.toFixed(2)}${kitOut ? ", the kit out" : ""}`;
    const loud = lu >= -h.lu && !kitOut && low > -h.low;
    out.set(k, `${loud && dense >= h.density ? "the music holds" : loud ? "the band stops" : "a pause"} (${facts})`);
  });
  return out;
}

/** The share of a song's bars the kit plays in from which it is the song's main material (sections' functions). */
export const KIT_MAIN = 0.25;
/** Whether the kit is a song's main material: it plays in KIT_MAIN of its bars and more. */
export const kitIsMain = (facts: Pick<BarFacts, "kit">[]): boolean => facts.length > 0 && facts.filter((f) => f.kit).length >= KIT_MAIN * facts.length;

export function readSections(map: ReadableMap, facts: BarFacts[], ctx: BarContext): { sections: ReadSection[]; phrases: Phrase[]; drops: number[]; builds: Span[]; holes: number[] } {
  if (!facts.length) return { sections: [], phrases: [], drops: [], builds: [], holes: [] };
  const starts = segment(map, facts, ctx);
  const segs = starts.map((a, k) => describe(facts, ctx, a, (starts[k + 1] ?? facts.length) - 1));
  const hasVoice = ctx.voice.some((v) => v !== "none");
  // the kit is the song's main material where it plays a quarter of the song or more (the share under which the
  // song's class is still, energy.ts); a kit that plays a sliver of it is an event in it, and the band's arrival is
  // read as in a song without one (Indica's A Way Away: the kit in 7 % of the bars, a late interlude, the voice from
  // bar 17; with the kit as its main material the reading made 158 bars of intro before it, 41 of outro after)
  const hasKit = kitIsMain(facts);
  assignMusic(segs, barSounds(map, facts, ctx));
  const sung = assignFunctions(segs, hasVoice, hasKit, ctx.energy !== "still" && ctx.energy !== "slow", ctx.singer !== false, ctx.burst !== false);
  climbs(segs, hasKit, ctx.arrivals !== false, ctx.ending !== false);
  const sounds = barSounds(map, facts, ctx);
  assignMusic(segs, sounds, true);
  bridges(segs, sung);
  const held = holding(segs, hasKit);
  const seen = new Map<string, number>();
  const hintOf = (i: number) => map.structure?.sections?.find((s) => i >= s.bar_start && i <= s.bar_end)?.label ?? "";
  const sections: ReadSection[] = segs.map((s, k) => {
    const ret = seen.get(s.music!) ?? 0;
    seen.set(s.music!, ret + 1);
    const a = facts[s.a], z = facts[s.z];
    return {
      start: a.start, end: z.end, bars: [a.i, z.i], fn: s.fn!, music: s.music!, ret,
      level: round(s.level), lufs: round(s.lufs), hint: hintOf(a.i),
      why: `kit ${(s.kit * 100).toFixed(0)} %, voice ${(s.voice * 100).toFixed(0)} %, band ${s.band.toFixed(2)}, rise ${s.rise.toFixed(1)} LU, density ${s.densityRise >= 0 ? "+" : ""}${s.densityRise.toFixed(2)}, band ${s.bandRise >= 0 ? "+" : ""}${s.bandRise.toFixed(2)}${s.rollEnd >= 1.5 ? ", a roll at its end" : ""}${held.has(k) ? `; ${held.get(k)}` : ""}`,
      ...(held.get(k)?.startsWith("the music holds") ? { holds: true as const } : held.get(k)?.startsWith("the band stops") ? { stops: true as const } : {}),
    };
  });
  // phrases: every four bars from each section's start (eight in a double-time stretch), the eight-bar ones major
  const phrases: Phrase[] = [];
  for (const s of segs) {
    let step = 0;
    for (let k = s.a; k <= s.z; ) {
      const f = facts[k];
      phrases.push({ bar: f.i, start: f.start, major: step % 2 === 0 });
      k += ctx.untrusted[k] ? 8 : 4;
      step++;
    }
  }
  const drops = sections.filter((s) => s.fn === "drop").map((s) => s.bars[0]);
  const holes = sections.filter((s) => s.fn === "hole").flatMap((s) => range(s.bars[0], s.bars[1]));
  const builds: Span[] = [];
  for (let k = 0; k < sections.length; k++) {
    if (sections[k].fn !== "build") continue;
    let e = k; while (e + 1 < sections.length && (sections[e + 1].fn === "build" || (sections[e + 1].fn === "hole" && sections[e + 2]?.fn === "build"))) e++;
    builds.push({ start: sections[k].start, end: sections[e].end, bars: [sections[k].bars[0], sections[e].bars[1]] });
    k = e;
  }
  return { sections, phrases, drops, builds, holes };
}

const range = (a: number, z: number) => Array.from({ length: z - a + 1 }, (_, k) => a + k);
const round = (x: number) => Math.round(x * 100) / 100;
