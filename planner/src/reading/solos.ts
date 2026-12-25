// Solos: where a pitched part takes the song over with a line of its own (docs/SHOW-LANGUAGE.md, "Remaining
// questions" 7; the owner on One, 2026-11-10: "identify guitar solos from instrumentals and somehow play something
// along with them"). The lead reading says where the lead is exposed or new, which an instrumental's riff is too
// (One's machine gun, its galloping interludes): a solo is told from a riff by the line itself, against the same
// part where it accompanies the voice, bar by bar:
//
// - its register: a solo climbs over the part's ceiling under the voice (the bar's upper notes, so a lead laid over
//   the rhythm guitars of the same stem shows: Sk8er Boi's guitar break puts a quarter of the `other` lane's notes
//   over G4, where the rest of the song puts none to four in a hundred; One's solos sit 10-30 semitones over the
//   guitar's sung bars, its riffs an octave under);
// - its new high notes: the share of the bar's notes over that ceiling;
// - its range: a line spans more in a bar than the part does as accompaniment;
// - its density: it plays more notes than the part does under the voice;
// - above the band: its upper notes are the highest of the candidate parts', or nearly;
// - where the voice is out, past the intro and before the outro (a lead in the opening is the intro's own look), with
//   the kit playing on under it for half the run;
// - not a figure: a part repeating its bar (an arpeggio, a riff: Becoming Insane's sixteenths at 48-64 repeat their
//   bar 0.85 of the time, One's solos about 0.3) is no solo however high it sits.
//
// Each bar gets an evidence (0..1) from the first four, smoothed over three bars; a solo is a run of SOLO_BARS bars
// and more at SOLO_EVIDENCE, its `sure` the run's mean evidence times its variety. A song with no voice measures a
// part against every bar it plays. The model's lanes are named by what heard them, so every pitched lane but the bass
// and the voice is a candidate (One's solos are in `guitar`, Sk8er Boi's in `other`, a keyboard's would be in either).
import type { Lick, ReadableMap, ReadSection, Solo } from "./types.ts";
import type { BarFacts } from "./bars.ts";
import { clamp01, envDb, lanesOf, lowerBound, median, notesOf, percentile } from "./signal.ts";
import { overlap } from "./lead.ts";

export const SOLO_LANES = ["guitar", "piano", "other"];
/** a bar's evidence from which it counts toward a solo, the least run, and the least `sure` a solo is read at */
export const SOLO_EVIDENCE = 0.4;
export const SOLO_BARS = 4;
export const SOLO_SURE = 0.4;
/** the bars of a dip a run bridges */
const BRIDGE = 2;
/** the bar's upper notes: this percentile of its pitches */
const UPPER = 0.9;
/** semitones over the part's ceiling before the register counts, and where it counts in full */
const LIFT_FROM = 2, LIFT_FULL = 12;
/** the share of a bar's notes over the ceiling where the new high notes count in full */
const HIGH_FULL = 0.5;
/** semitones of range over the part's own where the range counts in full */
const RANGE_FULL = 15;
/** a run repeating its bars this much (the mean best overlap with the bars 1, 2 and 4 back) is a figure; under REPEAT_OK
 *  it is a line in full */
const REPEAT_FIGURE = 0.6, REPEAT_OK = 0.35;

interface LaneBar { n: number; notes: number[]; upper: number; range: number }

export function readSolos(map: ReadableMap, facts: BarFacts[], ctx: { voiceOut: boolean[]; voice: ("sings" | "gap" | "none")[]; sections: ReadSection[] }): Solo[] {
  const { pitched } = lanesOf(map);
  const lanes = SOLO_LANES.filter((l) => pitched.includes(l));
  if (!lanes.length || facts.length < SOLO_BARS) return [];
  const per: Record<string, LaneBar[]> = {};
  for (const l of lanes) per[l] = laneBars(notesOf(map, l), facts);
  const sung = facts.map((_, k) => ctx.voice[k] === "sings");
  const hasVoice = sung.filter(Boolean).length >= 8;
  const fnAt = (i: number) => ctx.sections.find((s) => i >= s.bars[0] && i <= s.bars[1])?.fn;

  // each part as accompaniment (under the voice; everywhere in a song without one): its ceiling, range and rate
  const ref: Record<string, { upper: number; range: number; n: number }> = {};
  for (const l of lanes) {
    const own = per[l].filter((b, k) => b.n >= 2 && (!hasVoice || sung[k]));
    ref[l] = { upper: percentile(own.flatMap((b) => b.notes), UPPER), range: median(own.map((b) => b.range)), n: median(own.map((b) => b.n)) };
  }

  // the evidence per bar: the best part's, where the bar may hold a solo at all
  const ev = facts.map(() => 0), laneOf = facts.map(() => "");
  facts.forEach((f, k) => {
    const fn = fnAt(f.i);
    // the voice out: its rest, its stem gone, or a section the reading calls instrumental (the voice's lane may keep a
    // few bleed notes there: Sk8er Boi's 70, 71 and 76)
    const open = (!hasVoice || ctx.voiceOut[k] || ctx.voice[k] !== "sings" || fn === "instrumental") && fn !== "intro" && fn !== "outro" && f.level > 0.15;
    if (!open) return;
    const uppers = lanes.filter((l) => per[l][k].n >= 2).map((l) => per[l][k].upper);
    for (const l of lanes) {
      const b = per[l][k], r = ref[l];
      if (b.n < 2 || !Number.isFinite(r.upper)) continue;
      if (b.upper < Math.max(...uppers) - 2) continue;   // under another part: not the line the ear follows
      const e = evidenceOf(b, r);
      if (e > ev[k]) { ev[k] = e; laneOf[k] = l; }
    }
  });
  // smoothed over three bars (a solo breathes: a held bend, a bar on the low strings)
  const sm = ev.map((_, k) => median(ev.slice(Math.max(0, k - 1), k + 2)));

  const solos: Solo[] = [];
  for (let k = 0; k < facts.length; k++) {
    if (sm[k] < SOLO_EVIDENCE) continue;
    // the run goes on over a dip of up to BRIDGE bars where the line picks up again (the band's stop at Sk8er Boi's
    // 73, a bar of rhythm playing)
    let e = k;
    for (;;) {
      let next = -1;
      for (let d = 1; d <= BRIDGE + 1 && e + d < facts.length; d++) if (sm[e + d] >= SOLO_EVIDENCE) { next = e + d; break; }
      if (next < 0) break;
      e = next;
    }
    const at = k; k = e;
    if (e - at + 1 < SOLO_BARS) continue;
    const ks = Array.from({ length: e - at + 1 }, (_, j) => at + j);
    // the band plays on under a solo: the kit through half of it (a part alone over pads is a breakdown's: Children's
    // high piano at 122-129)
    if (ks.filter((j) => facts[j].kit).length < ks.length / 2) continue;
    const tally = new Map<string, number>();
    for (const j of ks) if (laneOf[j]) tally.set(laneOf[j], (tally.get(laneOf[j]) ?? 0) + 1);
    const lane = [...tally.entries()].sort((a, b) => b[1] - a[1])[0][0];
    // a figure or a line: how much the part repeats its bars through the run
    const repeat = ks.reduce((a, j) => a + Math.max(...[1, 2, 4].map((d) => (facts[j - d] ? overlap(facts[j - d].pattern[lane], facts[j].pattern[lane]) : 0))), 0) / ks.length;
    const variety = clamp01((REPEAT_FIGURE - repeat) / (REPEAT_FIGURE - REPEAT_OK));
    const sure = (ks.reduce((a, j) => a + ev[j], 0) / ks.length) * variety;
    if (sure < SOLO_SURE) continue;
    const lb = ks.map((j) => per[lane][j]).filter((b) => b.n >= 2);
    const lift = median(lb.map((b) => b.upper)) - ref[lane].upper, range = median(lb.map((b) => b.range));
    solos.push({
      start: facts[at].start, end: facts[e].end, bars: [facts[at].i, facts[e].i], lane, sure: r2(sure), lift: r2(lift), range: r2(range),
      why: `the ${lane}'s upper notes ${lift >= 0 ? `${Math.round(lift)} semitones over` : `${Math.round(-lift)} under`} its ceiling ${hasVoice ? "under the voice" : "elsewhere"}, ${Math.round(range)} semitones a bar, repeating ${r2(repeat)}`,
    });
  }
  return solos;
}

/** A bar's evidence that a part plays a line of its own: its register over the part's ceiling as accompaniment, its
 *  share of new high notes, its range and its rate (the first four of the list at the head of this file). */
function evidenceOf(b: LaneBar, r: { upper: number; range: number; n: number }): number {
  const high = b.notes.filter((p) => p > r.upper + 1).length / b.notes.length;
  return 0.4 * clamp01((b.upper - r.upper - LIFT_FROM) / (LIFT_FULL - LIFT_FROM)) + 0.25 * clamp01(high / HIGH_FULL)
    + 0.2 * clamp01((b.range - r.range) / RANGE_FULL) + 0.15 * clamp01(b.n / Math.max(1, r.n) - 1);
}

/** Per bar of one part: its onsets (a chord one), its notes' pitches, its upper notes (UPPER), its range. */
function laneBars(nn: [number, number, number, number][], facts: BarFacts[]): LaneBar[] {
  let j = 0;
  return facts.map((f) => {
    while (j < nn.length && nn[j][0] < f.start) j++;
    const notes: number[] = [];
    let n = 0, last = -1;
    for (let q = j; q < nn.length && nn[q][0] < f.end; q++) {
      notes.push(nn[q][2]);
      if (nn[q][0] - last >= 0.03) { n++; last = nn[q][0]; }
    }
    return { n, notes, upper: notes.length ? percentile(notes, UPPER) : NaN, range: notes.length ? Math.max(...notes) - Math.min(...notes) : 0 };
  });
}

const r2 = (x: number) => Math.round(x * 100) / 100;

// ---------------------------------------------------------------- licks
//
// A lick: a solo too short to be one (the owner on Orianthi's According to You, 2026-11-15: "there are some very short
// and punchy guitar licks, like at bar 33 and 49 ... a quick version of a guitar solo"). The solo detector hears them,
// a bar of evidence at 0.78 and 0.80, and drops them: a solo runs four bars, and its evidence is smoothed over three.
//
// A first rule (the same evidence over one to three bars, four notes over the ceiling, the voice mostly out) found
// both and 63 more in 51 songs; the owner listened to five of those and turned four down ("quiet synths", "a guitar
// key change for a bar ... not much", "it's keys not a guitar"), keeping one as "yeah, kinda". Measured against the
// two they named, what the four lack is what "short and punchy" says:
//
//   - many notes: 14 and 19 onsets over the part's ceiling, where the four have 4 or 5;
//   - fast: 5 and 6 of them inside one beat, where the four have 2 or 3;
//   - loud: the bar at 0.7 and 0.8 of the song's own range and the part's stem in the top fifth of its own level,
//     where the quiet synths sit at 0.2 and at the stem's median.
//
// So a lick is a run of one to LICK.bars bars of that evidence (unsmoothed, and not gated by the voice bar by bar: a
// lick ends as the voice comes back in), outside the intro, the outro and any solo, with LICK.notes onsets over the
// ceiling, LICK.burst of them within a beat, a bar at LICK.loud, the part's stem (where the map has its envelope) at
// LICK.stem of its own level, the voice sounding under LICK.sung of the run, and not a figure (a part repeating its
// bar, as the solos' own test has it). The one the owner called "kinda" (four notes, two a beat) does not pass: by
// these measures it is the same as the keys they turned down. Over the owner's library and the eval tracks the rule
// keeps 12 runs in 11 of 51 songs, both of According to You's among them.
export const LICK = { bars: 3, peak: 0.5, join: 0.2, notes: 8, burst: 4, loud: 0.5, stem: 0.6, sung: 0.6 };

export function readLicks(map: ReadableMap, facts: BarFacts[], ctx: { voice: ("sings" | "gap" | "none")[]; sections: ReadSection[] }, solos: Pick<Solo, "bars">[]): Lick[] {
  const { pitched } = lanesOf(map);
  const lanes = SOLO_LANES.filter((l) => pitched.includes(l));
  if (!lanes.length) return [];
  const sung = facts.map((_, k) => ctx.voice[k] === "sings");
  const hasVoice = sung.filter(Boolean).length >= 8;
  const fnAt = (i: number) => ctx.sections.find((s) => i >= s.bars[0] && i <= s.bars[1])?.fn;
  const inSolo = (i: number) => solos.some((s) => i >= s.bars[0] && i <= s.bars[1]);
  const notes: Record<string, [number, number, number, number][]> = {}, per: Record<string, LaneBar[]> = {}, ref: Record<string, { upper: number; range: number; n: number }> = {};
  for (const l of lanes) {
    notes[l] = notesOf(map, l);
    per[l] = laneBars(notes[l], facts);
    const own = per[l].filter((b, k) => b.n >= 2 && (!hasVoice || sung[k]));
    ref[l] = { upper: percentile(own.flatMap((b) => b.notes), UPPER), range: median(own.map((b) => b.range)), n: median(own.map((b) => b.n)) };
  }
  // the evidence per bar, the best part's, wherever a lick may be (the voice is judged over the run, not the bar)
  const ev = facts.map(() => 0), laneOf = facts.map(() => "");
  facts.forEach((f, k) => {
    const fn = fnAt(f.i);
    if (fn === "intro" || fn === "outro" || !(f.level > 0.15) || inSolo(f.i)) return;
    const uppers = lanes.filter((l) => per[l][k].n >= 2).map((l) => per[l][k].upper);
    for (const l of lanes) {
      const b = per[l][k], r = ref[l];
      if (b.n < 2 || !Number.isFinite(r.upper) || b.upper < Math.max(...uppers) - 2) continue;
      const e = evidenceOf(b, r);
      if (e > ev[k]) { ev[k] = e; laneOf[k] = l; }
    }
  });
  const licks: Lick[] = [];
  for (let k = 0; k < facts.length; k++) {
    if (ev[k] < LICK.join) continue;
    let e = k;
    while (e + 1 < facts.length && ev[e + 1] >= LICK.join) e++;
    const ks = Array.from({ length: e - k + 1 }, (_, j) => k + j);
    const at = k; k = e;
    if (ks.length > LICK.bars) continue;                    // longer is the solo detector's to judge
    const peakBar = ks.reduce((m, j) => (ev[j] > ev[m] ? j : m), ks[0]);
    if (ev[peakBar] < LICK.peak) continue;
    const lane = laneOf[peakBar];
    // the part's onsets over its ceiling through the run (a chord one), and the most of them inside one beat
    const t0 = facts[at].start, t1 = facts[e].end;
    const high: number[] = [];
    for (const n of notes[lane]) { if (n[0] < t0) continue; if (n[0] >= t1) break; if (n[2] > ref[lane].upper + 1 && (!high.length || n[0] - high[high.length - 1] >= 0.02)) high.push(n[0]); }
    if (high.length < LICK.notes) continue;
    const beat = (t1 - t0) / ks.reduce((a, j) => a + facts[j].beats, 0);
    let burst = 0;
    for (let i = 0, j = 0; i < high.length; i++) { while (high[i] - high[j] >= beat) j++; burst = Math.max(burst, i - j + 1); }
    if (burst < LICK.burst) continue;
    if (Math.max(...ks.map((j) => facts[j].level)) < LICK.loud) continue;
    if (hasVoice && ks.reduce((a, j) => a + facts[j].sung, 0) / ks.length >= LICK.sung) continue;
    // the part's own stem, where the map carries its envelope: how loud it is through the lick against its bars
    const here = envDb(map, lane, high[0], high[high.length - 1] + 0.2);
    const own = facts.map((f) => envDb(map, lane, f.start, f.end)).filter(Number.isFinite);
    const stem = Number.isFinite(here) && own.length ? own.filter((x) => x <= here).length / own.length : NaN;
    if (Number.isFinite(stem) && stem < LICK.stem) continue;
    // not a figure: a part repeating its bar (an arpeggio, a riff) is no lick however high and fast
    const repeat = Math.max(...ks.map((j) => Math.max(...[1, 2, 4].map((d) => (facts[j - d] ? overlap(facts[j - d].pattern[lane], facts[j].pattern[lane]) : 0)))));
    if (repeat >= REPEAT_FIGURE) continue;
    licks.push({
      start: high[0], end: Math.min(t1, high[high.length - 1] + beat), bars: [facts[at].i, facts[e].i], lane, notes: high.length, burst, peak: r2(ev[peakBar]),
      why: `the ${lane}: ${high.length} notes over its ceiling in ${ks.length} bar${ks.length > 1 ? "s" : ""}, ${burst} of them inside a beat${Number.isFinite(stem) ? `, its stem at ${Math.round(stem * 100)} % of its own level` : ""}`,
    });
  }
  return licks;
}

// ---------------------------------------------------------------- fills
//
// A fill: a lick too small to be one (the owner on Tenacious D's Wonderboy, 2026-11-18: "Bar 42 has a really short high
// guitar lick that would be cool to pick up if we can make a rule to catch things like that that don't catch too much
// else"). Seven single notes in eighths over a held chord, the voice out for three bars and back the bar after: under
// a lick's eight notes, and nowhere four of them inside a beat (a lick is a flurry; this is a line).
//
// What it is, measured against the four the owner turned down in the licks' review and the 786 runs of four high
// onsets and more the guitar lanes of the library hold:
//
//   - a line: FILL.notes onsets whose top note sits over the part's ceiling (the licks' own: the upper notes of the
//     bars it plays under the voice), each within FILL.gap beats of the last, over FILL.beats beats at the most;
//   - of single notes that move (FILL.single of its onsets one note, FILL.moves changes of pitch and as many different
//     pitches): Smokin's bar 154, "it's keys not a guitar", is six chords;
//   - high: its top FILL.lift semitones and more over that ceiling, and where FILL.rare of the part's notes in the
//     whole song, at the most, sit as high as its middle note;
//   - in a gap of the voice: a song the voice sings, the voice sounding under FILL.sung of the line, and singing
//     within FILL.voice bars before it or after (a fill answers the voice; a part that is the tune of a song without
//     one, The Black Mages' guitar, plays no fills);
//   - the guitar's (FILL.lane: the lane the model names so): the owner's ear is on guitars here, and turned down keys;
//   - heard once: no other run of the part begins with its first four notes (a hook comes round again);
//   - outside the intro and the outro, and not in or beside a solo or a lick (One's bar 165 is its solo's pickup).
//
// Rebel Yell's 55 and 63 ("quiet synths"), Sultans of Swing's 35 ("a guitar key change for a bar") and Welcome to the
// Black Parade's 98 ("yeah, kinda") hold no such line at all. Over the library's 70 songs the rule finds five fills in
// four: Wonderboy 42, Rebel Yell 139 and 151 (the hush of its middle), Midnight Runner 33, 2112's 94. A fill is read as
// a lick (`Lick.fill`), so the rules play it as one (rules/licks.ts: its line on a laser row, a highlight around it).
export const FILL = { lane: "guitar", notes: [5, 12] as [number, number], gap: 1.25, beats: 8, lift: 7, single: 0.6, moves: 3, rare: 0.08, sung: 0.2, voice: 2, beside: 1 };

export function readFills(map: ReadableMap, facts: BarFacts[], ctx: { voice: ("sings" | "gap" | "none")[]; sections: ReadSection[] }, taken: { bars: [number, number] }[]): Lick[] {
  const nn = notesOf(map, FILL.lane);
  const sung = facts.map((_, k) => ctx.voice[k] === "sings");
  if (nn.length < 20 || sung.filter(Boolean).length < 8) return [];
  const vocals = notesOf(map, "vocals");
  const barAt = (t: number) => { let lo = 0, hi = facts.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (facts[m].start <= t) lo = m; else hi = m - 1; } return t >= facts[lo].start && t < facts[lo].end ? lo : -1; };
  const fnAt = (i: number) => ctx.sections.find((s) => i >= s.bars[0] && i <= s.bars[1])?.fn;
  // the part's ceiling where it accompanies the voice, and its pitches over the song (how rare a register is)
  const own = nn.filter((n) => { const k = barAt(n[0]); return k >= 0 && sung[k]; });
  const ceiling = percentile((own.length >= 20 ? own : nn).map((n) => n[2]), UPPER);
  const pitches = nn.map((n) => n[2]).sort((a, b) => a - b);
  // its onsets: the notes within 30 ms of each other, the top one the line's
  const ons: { t: number; end: number; top: number; n: number }[] = [];
  for (const n of nn) {
    const last = ons[ons.length - 1];
    if (last && n[0] - last.t < 0.03) { last.n++; last.end = Math.max(last.end, n[1]); last.top = Math.max(last.top, n[2]); }
    else ons.push({ t: n[0], end: n[1], top: n[2], n: 1 });
  }
  const fills: Lick[] = [];
  for (let i = 0; i < ons.length; i++) {
    if (!(ons[i].top > ceiling + 1)) continue;
    const k0 = barAt(ons[i].t);
    if (k0 < 0) continue;
    const beat = (facts[k0].end - facts[k0].start) / facts[k0].beats;
    let j = i;
    while (j + 1 < ons.length && ons[j + 1].top > ceiling + 1 && ons[j + 1].t - ons[j].t <= FILL.gap * beat) j++;
    const run = ons.slice(i, j + 1);
    i = j;
    if (run.length < FILL.notes[0] || run.length > FILL.notes[1]) continue;
    const last = run[run.length - 1], start = run[0].t, end = Math.max(last.t + beat / 2, Math.min(last.end, last.t + beat));
    if ((end - start) / beat > FILL.beats) continue;
    const fn = fnAt(facts[k0].i);
    if (fn === "intro" || fn === "outro") continue;
    const tops = run.map((o) => o.top);
    const lift = Math.max(...tops) - ceiling;
    if (lift < FILL.lift) continue;
    if (run.filter((o) => o.n === 1).length < FILL.single * run.length) continue;
    if (new Set(tops).size < FILL.moves || tops.filter((p, q) => q > 0 && p !== tops[q - 1]).length < FILL.moves) continue;
    const mid = [...tops].sort((a, b) => a - b)[tops.length >> 1];
    if (pitches.length - lowerBound(pitches, mid, (p) => p) > FILL.rare * pitches.length) continue;
    // the voice: out through the line, and singing within FILL.voice bars of it
    let under = 0;
    for (const v of vocals) under += Math.max(0, Math.min(end, v[1]) - Math.max(start, v[0]));
    if (under > FILL.sung * (end - start)) continue;
    const kz = Math.max(k0, barAt(last.t));
    const from = facts[Math.max(0, k0 - FILL.voice)].start, to = facts[Math.min(facts.length - 1, kz + FILL.voice)].end;
    if (!vocals.some((v) => (v[0] >= from && v[0] < start) || (v[0] >= end && v[0] < to))) continue;
    if (taken.some((s) => facts[kz].i >= s.bars[0] - FILL.beside && facts[k0].i <= s.bars[1] + FILL.beside)) continue;
    // heard once: no other run of the part begins with its first four notes
    const key = tops.slice(0, 4).join(",");
    let again = false;
    for (let q = 0; q + 3 < ons.length && !again; q++) again = Math.abs(ons[q].t - start) > 2 * beat && ons[q].top === tops[0] && ons.slice(q, q + 4).map((o) => o.top).join(",") === key;
    if (again) continue;
    let burst = 0;
    for (let a = 0, b = 0; a < run.length; a++) { while (run[a].t - run[b].t >= beat) b++; burst = Math.max(burst, a - b + 1); }
    fills.push({
      start, end: Math.min(facts[kz].end, end), bars: [facts[k0].i, facts[kz].i], lane: FILL.lane, notes: run.length, burst, peak: r2(clamp01((lift - LIFT_FROM) / (LIFT_FULL - LIFT_FROM))), fill: true,
      why: `the ${FILL.lane}: a fill, ${run.length} notes over ${r2((end - start) / beat)} beats in a gap of the voice, its top ${Math.round(lift)} semitones over the part's ceiling`,
    });
  }
  return fills;
}
