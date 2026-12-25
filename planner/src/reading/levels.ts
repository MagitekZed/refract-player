// Level rules: moments read off the signal itself rather than the section labels (decision 15). The loudness jumping
// or dropping into a bar, near silence inside the song, the loudness crossing the song's loud or quiet line and
// holding there, and a lane (the kit, the voice, the bass, the lead) coming in or going out and staying.
import type { LevelMoment, ReadableMap } from "./types.ts";
import type { BarFacts } from "./bars.ts";
import { lowerBound, mean, momentary, percentile } from "./signal.ts";

/** LU into a bar against the two before it that make a surge or a fall. */
export const JUMP_LU = 5;

export function readLevels(map: ReadableMap, facts: BarFacts[], lanes: Record<string, boolean[]>): LevelMoment[] {
  const out: LevelMoment[] = [];
  const n = facts.length;
  if (!n) return out;
  const at = (t: number) => locate(facts, t);
  // surges and falls, bar against the two bars before it
  for (let k = 2; k < n; k++) {
    const before = mean([facts[k - 2].lufs, facts[k - 1].lufs]);
    const d = facts[k].lufs - before;
    if (d >= JUMP_LU && facts[k].level >= 0.4) out.push({ type: "surge", time: facts[k].start, bar: facts[k].i, beat: 1, value: round(d) });
    else if (-d >= JUMP_LU && facts[k - 1].level >= 0.3) out.push({ type: "fall", time: facts[k].start, bar: facts[k].i, beat: 1, value: round(-d) });
  }
  // near silence inside the music: the momentary loudness under the song's floor for a quarter second or more
  const m = momentary(map);
  const floor = Math.max(-45, percentile(facts.map((f) => f.lufs), 0.05) - 8);
  const t0 = facts[0].start + 1, t1 = facts[n - 1].end - 1;
  for (let i = Math.ceil(t0 / m.hop); i < Math.floor(t1 / m.hop); i++) {
    if (m.lufs[i] > floor) continue;
    let j = i; while (j + 1 < m.lufs.length && m.lufs[j + 1] <= floor) j++;
    const dur = (j - i + 1) * m.hop;
    if (dur >= 0.25 && (j + 1) * m.hop < t1) { const p = at(i * m.hop); out.push({ type: "silence", time: round(i * m.hop), bar: p.bar, beat: p.beat, value: round(dur) }); }
    i = j;
  }
  // the loud and quiet lines, crossed and held for two bars
  const loud = percentile(facts.map((f) => f.lufs), 0.8), quiet = percentile(facts.map((f) => f.lufs), 0.25);
  for (let k = 2; k + 1 < n; k++) {
    const L = (j: number) => facts[j].lufs;
    if (L(k - 1) < loud && L(k - 2) < loud && L(k) >= loud && L(k + 1) >= loud) out.push({ type: "up", time: facts[k].start, bar: facts[k].i, beat: 1, value: round(L(k) - loud) });
    if (L(k - 1) > quiet && L(k - 2) > quiet && L(k) <= quiet && L(k + 1) <= quiet) out.push({ type: "down", time: facts[k].start, bar: facts[k].i, beat: 1, value: round(quiet - L(k)) });
  }
  // a lane in or out, two bars of each state either side
  for (const [lane, on] of Object.entries(lanes)) {
    for (let k = 2; k + 1 < n; k++) {
      if (on[k - 2] === on[k - 1] && on[k] === on[k + 1] && on[k - 1] !== on[k]) out.push({ type: on[k] ? "enter" : "leave", time: facts[k].start, bar: facts[k].i, beat: 1, lane, value: 1 });
    }
  }
  return out.sort((a, b) => a.time - b.time || a.type.localeCompare(b.type));
}

export function locate(facts: BarFacts[], t: number): { bar: number; beat: number } {
  const k = Math.min(facts.length - 1, Math.max(0, lowerBound(facts, t, (f) => f.end)));
  const f = facts[k];
  const beat = 1 + Math.max(0, Math.min(f.beats - 1e-6, ((t - f.start) / f.dur) * f.beats));
  return { bar: f.i, beat: Math.round(beat * 4) / 4 };
}

const round = (x: number) => Math.round(x * 100) / 100;
