// A candidate for the song's signature sound: a hit that recurs outside the groove and rings. Sandstorm's double
// boom (a sub hit ringing a bar and a half) is the labelled example. Since schema 1.1 the map carries a `sub` lane
// (the mix below 60 Hz: its onsets, each with how long it rings, cut at the next onset; the owner's go-ahead,
// 2026-11-09), so a boom is read directly: a strong sub onset that rings more than a beat where the kick plays no
// pattern. A map without the lane (schema 1.0) falls back to the drums stem's ring after the hit. A candidate only:
// what the show does with it is the planner's call.
import type { ReadableMap, Signature } from "./types.ts";
import type { BarFacts } from "./bars.ts";
import { hitsOf, lowerBound } from "./signal.ts";
import { locate } from "./levels.ts";

/** A sub onset strong and long enough to be a boom: its velocity, and its ring in beats. */
export const BOOM = { strength: 0.6, ringBeats: 1.15 };

export function readSignature(map: ReadableMap, facts: BarFacts[]): Signature | null {
  const kicks = hitsOf(map, "kick");
  if (!kicks.length || !facts.length) return null;
  const sub = map.parts?.sub as { events?: [number, number][]; ring_s?: number[] } | undefined;
  const subOn = sub?.events?.length && sub.ring_s?.length === sub.events.length ? sub.events.map((e, k) => [e[0], e[1], sub.ring_s![k]] as [number, number, number]) : null;
  const env = map.envelopes?.db?.drums ?? map.envelopes?.db?.mix;
  const hop = map.envelopes?.hop_s ?? 0.1;
  if (!subOn && !env) return null;
  const beatAt = (t: number) => { const p = locate(facts, t); const f = facts.find((x) => x.i === p.bar)!; return f.dur / f.beats; };
  /** the kick plays no pattern around t: at most two hits within four beats either side, the one at t aside */
  const noPattern = (t: number, beat: number) => {
    const a = lowerBound(kicks, t - 4 * beat, (h) => h[0]), z = lowerBound(kicks, t + 4 * beat, (h) => h[0]);
    return z - a <= 3;
  };
  const hits: Signature["hits"] = [];
  const push = (t: number, ring: number, beat: number) => {
    // the second of a double is the same boom
    if (hits.length && t - hits[hits.length - 1].time < 1.25 * beat) return;
    const p = locate(facts, t);
    hits.push({ time: Math.round(t * 1000) / 1000, bar: p.bar, beat: p.beat, strength: Math.round(Math.min(1, ring / (6 * beat)) * 100) / 100 });
  };
  if (subOn) {
    // the sub lane: a strong onset ringing over a beat where the kick plays no pattern (a kick on every beat cuts
    // every ring at the next one; a long bass note under a groove is inside the kick's pattern)
    for (const [t, v, ring] of subOn) {
      const beat = beatAt(t);
      if (v >= BOOM.strength && ring >= BOOM.ringBeats * beat && noPattern(t, beat)) push(t, ring, beat);
    }
  } else {
    for (const [t, v] of kicks) {
      if (v < 0.4) continue;
      const beat = beatAt(t);
      if (!noPattern(t, beat)) continue;
      // the drums stem stays within 12 dB of its peak for more than a beat after the hit
      const i = Math.round(t / hop);
      const peak = Math.max(...env!.slice(i, i + 3));
      let j = i; while (j < env!.length && env![j] >= peak - 12) j++;
      const ring = (j - i) * hop;
      if (ring >= beat) push(t, ring, beat);
    }
  }
  // a signature recurs: three bars or more, spread over eight bars or more (not one ring-out's tail)
  const bars = [...new Set(hits.map((h) => h.bar))];
  if (bars.length < 3 || bars[bars.length - 1] - bars[0] < 8) return null;
  return subOn
    ? { what: "a strong sub onset ringing over a beat where the kick plays no pattern", lane: "sub", hits }
    : { what: "a strong low hit where the kick plays no pattern, ringing for more than a beat", lane: "kick (the drums stem's ring)", hits };
}
