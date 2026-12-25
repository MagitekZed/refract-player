// The lead instrument and where it leads. The lead is the pitched part the ear follows when the voice rests: it
// plays through most of the song, it is exposed (alone at the start, in the voice's rests, in the breakdowns) and
// it plays a figure (a riff, an arpeggio) rather than held pads. The lanes are named by the model that heard them,
// so the reading never trusts the name: Losing My Religion's mandolin and Children's piano both sit in the
// `guitar` lane, Sandstorm's riff in `other` (the target shows' finding).
//
// Where it leads: its part is played note by note where it is exposed (the voice silent) and either nothing else
// carries the bar (no kit) or its figure is still new; where it only repeats under the voice, or the same figure
// runs on under the kit past a phrase, the show follows the voice or the kick instead (Losing My Religion, the
// owner's second watch; Children's long groove).
import type { LeadReading, ReadableMap, Span } from "./types.ts";
import type { BarFacts } from "./bars.ts";
import { lanesOf } from "./signal.ts";

const CANDIDATES = ["guitar", "piano", "other", "bass"];

export function readLead(map: ReadableMap, facts: BarFacts[], voice: ("sings" | "gap" | "none")[]): LeadReading & { byBar: { lead: "alone" | "under" | "out"; leads: boolean }[] } {
  const { pitched } = lanesOf(map);
  const music = facts.filter((f) => f.level > 0.05 || f.voices > 0);
  const firstMusic = music[0]?.i ?? 0;
  const ranked: LeadReading["ranked"] = [];
  for (const lane of CANDIDATES.filter((l) => pitched.includes(l))) {
    const active = facts.filter((f) => (f.onsets[lane] ?? 0) >= 2);
    if (!active.length || !music.length) continue;
    const coverage = active.length / music.length;
    const exposedBars = active.filter((f) => voice[f.i] !== "sings");
    const exposed = exposedBars.length / active.length;
    // a figure: onsets at a beat's rate or more, its bar's pattern heard in one of the four bars before
    const rate = active.reduce((a, f) => a + f.onsets[lane] / f.beats, 0) / active.length;
    let rep = 0;
    for (const f of active) { for (let d = 1; d <= 4; d++) { const p = facts[f.i - d]; if (p && p.pattern[lane] && overlap(p.pattern[lane], f.pattern[lane]) >= 0.6) { rep++; break; } } }
    const figure = rep / active.length;
    // the part heard first, in the opening bars, has the ear before anything else does
    const opening = facts.filter((f) => f.i >= firstMusic && f.i < firstMusic + 8);
    const first = opening.length ? opening.filter((f) => (f.onsets[lane] ?? 0) >= 2).length / opening.length : 0;
    // the bass rarely leads; the `other` lane is the catch-all stem (every part that is not the drums, the bass or
    // the voice), so it plays nearly everywhere and its coverage flatters it: a named lane carrying the figure is
    // the more specific reading (Becoming Insane's guitar, Sandstorm's riff heard in both)
    const lanePrior = lane === "bass" ? 0.5 : lane === "other" ? 0.85 : 1;
    const score = lanePrior * coverage * (0.4 + exposed) * (0.4 + Math.min(1, rate / 2)) * (0.5 + figure) * (1 + 0.5 * first);
    ranked.push({ lane, score: round(score), coverage: round(coverage), exposed: round(exposed) });
  }
  ranked.sort((a, b) => b.score - a.score);
  const lane = ranked[0]?.lane ?? null;

  const byBar = facts.map((f) => {
    if (!lane || (f.onsets[lane] ?? 0) < 2) return { lead: "out" as const, leads: false };
    const alone = !f.kit && voice[f.i] !== "sings";
    return { lead: alone ? ("alone" as const) : ("under" as const), leads: false };
  });
  if (lane) {
    // how long the same figure has run under the kit: a phrase (eight bars) and it only repeats
    let run = 0;
    for (let k = 0; k < facts.length; k++) {
      const f = facts[k], b = byBar[k];
      if (b.lead === "out") { run = 0; continue; }
      // the same figure: half its pitch classes and about its rate, a bar, two, four or eight back (a riff round a
      // chord cycle repeats on the cycle, and a model's transcription jitters the exact sixteenths of what it heard)
      const same = k > 0 && [1, 2, 4, 8].some((d) => { const p = facts[k - d]; return !!p && pcOverlap(p.pattern[lane], f.pattern[lane]) >= 0.5 && Math.abs((p.onsets[lane] ?? 0) - (f.onsets[lane] ?? 0)) <= Math.max(2, 0.3 * (f.onsets[lane] ?? 0)); });
      run = f.kit && same ? run + 1 : 0;
      b.leads = voice[k] !== "sings" && (b.lead === "alone" || run < 8);
    }
  }
  const leads: Span[] = [];
  for (let k = 0; k < facts.length; k++) {
    if (!byBar[k].leads) continue;
    let e = k; while (e + 1 < facts.length && byBar[e + 1].leads) e++;
    leads.push({ start: facts[k].start, end: facts[e].end, bars: [facts[k].i, facts[e].i] });
    k = e;
  }
  return { lane, ranked, leads, byBar };
}

/** Jaccard overlap of the pitch classes two bar patterns use. */
export function pcOverlap(a: string | undefined, b: string | undefined): number {
  if (!a || !b) return 0;
  const pcs = (x: string) => new Set(x.split(",").map((e) => e.split(":")[1]));
  const A = pcs(a), B = pcs(b);
  let i = 0; for (const x of A) if (B.has(x)) i++;
  return i / (A.size + B.size - i);
}

/** Jaccard overlap of two bar patterns ("slot:pitchclass" lists). */
export function overlap(a: string | undefined, b: string | undefined): number {
  if (!a || !b) return 0;
  const A = new Set(a.split(",")), B = new Set(b.split(","));
  let i = 0; for (const x of A) if (B.has(x)) i++;
  return i / (A.size + B.size - i);
}

const round = (x: number) => Math.round(x * 1000) / 1000;
