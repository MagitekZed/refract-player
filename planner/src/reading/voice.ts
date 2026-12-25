// The voice and its gaps. Where the voice is silent for a beat or two the accompaniment is exposed, and a small
// sequence there plays the music the ear is hearing (section 4, "Bar"); the vocal lane's rests find them. A song
// without a vocal lane (the map leaves it out when the stem is bleed: Children's airy pad) has no voice.
import type { ReadableMap, VoiceReading } from "./types.ts";
import type { BarFacts } from "./bars.ts";
import { envDb, lowerBound, notesOf, percentile } from "./signal.ts";

/** Two beats without a sung note is a gap; the song's start and end count. */
export const GAP_BEATS = 2;
/** A voice stands out of the band: where the vocal stem's notes sit, at the median, this many dB and more under the
 *  other stem, what the stem holds is a lead bleeding into it, and the song has no voice. The Black Mages' Battle Theme
 *  and J-E-N-O-V-A (2026-11-17), instrumentals the analysis heard a voice in on 15 % and 7 % of their bars: -6.6 and
 *  -6.9 dB; every sung song in the library -2.5 dB and up (the analysis's own gate is against the mix, where these
 *  sit as loud as a sung passage). */
export const VOICE_UNDER = -4.5;

export function readVoice(map: ReadableMap, facts: BarFacts[]): VoiceReading & { sungSpans: [number, number][] } {
  let notes = notesOf(map, "vocals");
  if (!notes.length || !facts.length) return { lane: null, gaps: [], sungSpans: [] };
  // the lane's bleed: a note whose stem level sits 25 dB under the sung level is not the voice
  const levels = notes.map((n) => envDb(map, "vocals", n[0], Math.max(n[1], n[0] + 0.1)));
  const ref = percentile(levels, 0.5);
  if (Number.isFinite(ref)) notes = notes.filter((_, k) => !Number.isFinite(levels[k]) || levels[k] >= ref - 25);
  // the lane under the band: a lead's bleed, no voice (VOICE_UNDER)
  const over = percentile(notes.map((n) => envDb(map, "vocals", n[0], Math.max(n[1], n[0] + 0.1)) - envDb(map, "other", n[0], Math.max(n[1], n[0] + 0.1))).filter(Number.isFinite), 0.5);
  if (Number.isFinite(over) && over <= VOICE_UNDER) return { lane: null, gaps: [], sungSpans: [] };
  const beat = (t: number) => { const k = Math.max(0, lowerBound(facts, t, (f) => f.end)); const f = facts[Math.min(k, facts.length - 1)]; return f.dur / f.beats; };
  // sung spans: notes joined across rests shorter than half a beat (a breath between syllables)
  const spans: [number, number][] = [];
  for (const n of notes) {
    const last = spans[spans.length - 1];
    if (last && n[0] - last[1] < 0.5 * beat(n[0])) last[1] = Math.max(last[1], n[1]);
    else spans.push([n[0], n[1]]);
  }
  const t0 = facts[0].start, t1 = facts[facts.length - 1].end;
  const gaps: VoiceReading["gaps"] = [];
  let cur = t0;
  for (const [a, z] of [...spans, [t1, t1] as [number, number]]) {
    if (a - cur >= GAP_BEATS * beat(cur) * 0.98) {
      const bars: [number, number] = [barAt(facts, cur), barAt(facts, Math.max(cur, a - 1e-3))];
      gaps.push({ start: cur, end: a, bars, beats: (a - cur) / beat(cur) });
    }
    cur = Math.max(cur, z);
  }
  return { lane: "vocals", gaps, sungSpans: spans };
}

export function barAt(facts: BarFacts[], t: number): number {
  const k = Math.min(facts.length - 1, Math.max(0, lowerBound(facts, t, (f) => f.end) ));
  const f = facts[k];
  return t < f.start && k > 0 ? facts[k - 1].i : f.i;
}

/** Each bar's voice: "sings", "gap" where a gap of two beats or more covers half the bar or more (a phrase's
 *  opening rest of two beats counts), "none" in a song without a voice. */
export function voiceByBar(facts: BarFacts[], v: VoiceReading): ("sings" | "gap" | "none")[] {
  if (!v.lane) return facts.map(() => "none");
  return facts.map((f) => {
    let silent = 0;
    for (const g of v.gaps) { const a = Math.max(f.start, g.start), z = Math.min(f.end, g.end); if (z > a) silent += z - a; }
    return silent >= 0.5 * f.dur - 1e-6 ? "gap" : "sings";
  });
}
