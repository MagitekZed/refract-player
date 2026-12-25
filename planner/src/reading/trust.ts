// Where the beat grid cannot be trusted: nothing beat-counted should run across these spans (Children's breakdown
// at double time and wobbling, Sandstorm's riff-only intro read at 99 to 550 bpm and its splice, Becoming Insane's
// loose breakdown). Read from the grid's own bars: their tempo against the song's, their beat count against its
// meter, and the spans the map already says have no grid.
import type { ReadableMap, Untrusted } from "./types.ts";
import type { BarFacts } from "./bars.ts";
import { median } from "./signal.ts";

/** The song's tempo: the median bar tempo where the kit plays (the grid locks onto the kit there), else overall. */
export function songTempo(map: ReadableMap, facts: BarFacts[]): number {
  const bpm = (i: number) => map.grid.bars[i]?.tempo_bpm ?? NaN;
  const withKit = facts.map((f, k) => (f.kit && f.gridded ? bpm(k) : NaN)).filter(Number.isFinite);
  const all = facts.map((f, k) => (f.gridded ? bpm(k) : NaN)).filter(Number.isFinite);
  const t = median(withKit.length >= 8 ? withKit : all);
  return Number.isFinite(t) ? t : map.grid.tempo_global_bpm ?? 120;
}

type Why = Untrusted["reason"];

/** How unevenly a bar's beats are spaced (the spread of its beat intervals over their mean): a steady bar sits under
 *  5 % (Sk8er Boi's 99th percentile is 6.6 %); a loose grid inside a steady bar tempo shows here (Becoming Insane's
 *  first breakdown, 9 to 36 %). */
export function beatSpread(b: { beats?: number[]; end: number }): number {
  const t = b.beats ?? [];
  if (t.length < 2) return 0;
  const d = t.slice(1).map((x, k) => x - t[k]);
  d.push(b.end - t[t.length - 1]);
  const m = d.reduce((a, x) => a + x, 0) / d.length;
  return m > 0 ? Math.sqrt(d.reduce((a, x) => a + (x - m) * (x - m), 0) / d.length) / m : 0;
}

/** The tempo each bar is held to. A song may change tempo for real (One's heavy half): a run of sixteen bars or more
 *  at one tempo (within 5 %) with the kit playing in most of it is a section's tempo, and its bars are held to it;
 *  every other bar is held to the nearest such run's tempo, or the song's. Children's ten bars at double time in its
 *  beatless breakdown are no run (no kit), so they read against the groove's 133 bpm around them. */
export function referenceTempi(map: ReadableMap, facts: BarFacts[], tempo: number): number[] {
  const n = facts.length;
  const T = facts.map((f, k) => (f.gridded ? map.grid.bars[k]?.tempo_bpm ?? NaN : NaN));
  const ref: number[] = new Array(n).fill(NaN);
  let k = 0;
  while (k < n) {
    if (!Number.isFinite(T[k])) { k++; continue; }
    const run = [T[k]];
    let e = k;
    while (e + 1 < n && Number.isFinite(T[e + 1]) && Math.abs(T[e + 1] / median(run) - 1) < 0.05) { e++; run.push(T[e]); }
    const kitShare = facts.slice(k, e + 1).filter((f) => f.kit).length / (e - k + 1);
    if (e - k + 1 >= 16 && kitShare >= 0.5) { const m = median(run); for (let j = k; j <= e; j++) ref[j] = m; }
    k = e + 1;
  }
  // the bars outside a run take the nearest run's tempo (before or after, the nearer one), else the song's
  const out = ref.slice();
  for (let j = 0; j < n; j++) {
    if (Number.isFinite(out[j])) continue;
    let a = j - 1; while (a >= 0 && !Number.isFinite(ref[a])) a--;
    let z = j + 1; while (z < n && !Number.isFinite(ref[z])) z++;
    out[j] = a < 0 && z >= n ? tempo : a < 0 ? ref[z] : z >= n ? ref[a] : j - a <= z - j ? ref[a] : ref[z];
  }
  return out;
}

/** Each bar's doubt, or null where the grid reads steady. */
export function barDoubts(map: ReadableMap, facts: BarFacts[], tempo: number): (Why | null)[] {
  const meter = map.grid.meter_beats_per_bar ?? 4;
  const bars = map.grid.bars;
  const n = facts.length;
  const why: (Why | null)[] = new Array(n).fill(null);
  const ref = referenceTempi(map, facts, tempo);
  for (let k = 0; k < n; k++) {
    const b = bars[k], f = facts[k];
    if (!f.gridded) { why[k] = "beatless"; continue; }
    const r = (b.tempo_bpm ?? ref[k]) / ref[k];
    if (Math.abs(r - 2) < 0.15 || Math.abs(r - 0.5) < 0.05 || Math.abs(r - 4) < 0.3) why[k] = "double";
    else if (Math.abs(r - 1) > 0.07) why[k] = "wobble";
    else if (b.n_beats !== meter && !b.pickup && k > 0 && k < n - 1) why[k] = "meter";
    else if ((b.confidence ?? 1) < 0.5 || beatSpread(b) > 0.08) why[k] = "wobble";
  }
  // a song whose odd bars are common changes meter for real (One's riffs in three): its odd bars are music, not doubt
  const gridded = facts.filter((f) => f.gridded).length || 1;
  // (counted where the tempo holds: an odd bar inside a wobble is the wobble's)
  const odd = bars.filter((b, k) => facts[k].gridded && b.n_beats !== meter && !b.pickup && why[k] === "meter").length;
  if (odd / gridded > 0.05) for (let k = 0; k < n; k++) if (why[k] === "meter") why[k] = null;
  // an odd bar or two between steady stretches of four bars each is a splice (a radio edit's cut), not a meter
  const steady = (a: number, z: number) => { for (let j = a; j <= z; j++) if (j < 0 || j >= n || why[j]) return false; return true; };
  for (let k = 0; k < n; k++) {
    if (why[k] !== "meter" && why[k] !== "wobble") continue;
    let e = k;
    if (e + 1 < n && (why[e + 1] === "meter" || why[e + 1] === "wobble")) e++;
    if (e + 1 < n && why[e + 1]) { while (e + 1 < n && why[e + 1]) e++; k = e; continue; }
    if (steady(k - 4, k - 1) && steady(e + 1, e + 4)) for (let j = k; j <= e; j++) why[j] = "splice";
    k = e;
  }
  // a radio edit's cut is rare: more than two lone odd bars are the song's own (One's bars of two at a phrase's end)
  const splices = why.filter((w, k) => w === "splice" && why[k - 1] !== "splice").length;
  if (splices > 2) for (let k = 0; k < n; k++) if (why[k] === "splice") why[k] = null;
  return why;
}

export function untrustedSpans(map: ReadableMap, facts: BarFacts[], tempo: number): Untrusted[] {
  const meter = map.grid.meter_beats_per_bar ?? 4;
  const why = barDoubts(map, facts, tempo);
  const n = facts.length;
  const out: Untrusted[] = [];
  // the beatless opening before the grid's first bar (Children's 29.8 s), when it is longer than a bar
  const first = facts[0];
  if (first && first.start > meter * (60 / tempo)) out.push({ start: 0, end: first.start, bars: [first.i, first.i], reason: "beatless" });
  let k = 0;
  while (k < n) {
    if (!why[k]) { k++; continue; }
    let e = k;
    if (why[k] === "splice") { while (e + 1 < n && why[e + 1] === "splice") e++; }
    else {
      // a span runs on through a single steady bar between doubtful ones (a wobbling grid rarely doubts every bar)
      for (;;) {
        if (e + 1 < n && why[e + 1] && why[e + 1] !== "splice") { e++; continue; }
        if (e + 2 < n && !why[e + 1] && why[e + 2] && why[e + 2] !== "splice") { e += 2; continue; }
        break;
      }
    }
    const kinds = why.slice(k, e + 1).filter((x): x is Why => !!x);
    const counts = new Map<Why, number>();
    for (const r of kinds) counts.set(r, (counts.get(r) ?? 0) + 1);
    const major = [...counts.entries()].sort((a, b) => b[1] - a[1])[0][0];
    const strong = kinds.some((r) => r === "splice" || r === "double" || r === "beatless");
    // a lone wobbling or odd bar is the tracker's noise; the ring-out after the last beat is no grid to distrust
    const tail = e === n - 1 && kinds.every((r) => r === "beatless");
    if ((e > k || strong) && !tail) out.push({ start: facts[k].start, end: facts[e].end, bars: [facts[k].i, facts[e].i], reason: kinds.includes("splice") ? "splice" : major });
    k = e + 1;
  }
  return out;
}
