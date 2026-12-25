// The camera's cuts on the music where the beat grid is not to be trusted (the owner on Indica's A Way Away,
// 2026-11-15: "in this super still song, it seems like some of the camera cuts don't quite line up with the bars very
// well?"; offered a cut moved to the nearest chord change where the grid is marked unreliable, 2026-11-16: "build the
// camera cuts"; and, as it was built, "i don't think we need to fix the timing issue on everything, just the big
// stuff").
//
// Measured on A Way Away: its grid runs in double time and wanders from the start to bar 150 (the reading's untrusted
// spans, "double" and "wobble"): its bars are 0.7 to 1.2 s where the chords change about every 2 s, and the cuts, every
// four or eight grid bars, fell on a chord change 3 times in 18 there (6 in 7 from bar 151, where the grid settles).
// Over every analysed track, 80 of 505 cuts fall in such spans, 43 of them on a chord change.
//
// The rule. A cut in an untrusted span (a beatless one aside: there is no grid to correct) is made at the nearest
// chord change within CUT.reach of a bar at the song's tempo (the reading's), unless one sits within CUT.on of it
// already. A chord change is where the chord read changes to one that holds CUT.least seconds or more. Only the big
// stuff moves: the cut, and the wall's change that waits for a dissolve to end (one beat after it). The lights keep
// their downbeat, so a hard cut where the lights change stays with them (the owner: a cut just after the lights change
// reads as two jumps); a cut moves where it dissolves (every cut of a still or a slow song) or where no section starts
// on its bar (the crowd camera's, a shot back), but not into a design that opens on its section (a beam design, a vocal
// design, a laser design: big lights of their own, which the shot they asked for frames from their first beat). A cut never comes within CUT.room seconds of another camera move, and
// never shortens a creep. Quantised to a sixteenth of the grid's beat. `cuts: false` writes the show without (the
// switch).
import type { ReadableMap, Reading } from "../reading/types.ts";

/** `soft`: the seconds of dissolve from which a cut is a soft one that may leave its lights (the quiet looks' 0.35);
 *  the quick dissolve between two head-on shots (0.2, library/emit.ts HEAD_ON) is a hard cut softened, and stays */
export const CUT = { least: 0.4, on: 0.1, reach: 0.55, room: 0.3, quantum: 4, soft: 0.3 };

export interface Moment { bar: number; beat: number; t: number; from: number }

/** The times the chord read changes to one that holds CUT.least seconds or more. */
export function chordChanges(map: ReadableMap): number[] {
  const chords = [...(map.harmony?.chords ?? [])].filter((c) => typeof c[0] === "number" && typeof c[1] === "number" && c[2] && c[2] !== "N").sort((a, b) => a[0] - b[0]);
  const out: number[] = [];
  let last = "";
  for (const [s, e, label] of chords) {
    if (e - s < CUT.least) continue;
    if (label !== last) out.push(s);
    last = label;
  }
  return out;
}

/** The grid of a map as one line of beats: a (bar, beat)'s time, a time's beat coordinate and back, and the bar and
 *  beat of a beat coordinate. */
export function gridOf(map: ReadableMap) {
  const bars = (map.grid?.bars ?? []).filter((b) => Array.isArray(b.beats) && b.beats.length > 0).sort((a, b) => a.start - b.start);
  const byIndex = new Map(bars.map((b) => [b.i, b]));
  const line = [...bars.flatMap((b) => b.beats), bars.length ? bars[bars.length - 1].end : 0];
  const firstBeat = new Map<number, number>();
  { let k = 0; for (const b of bars) { firstBeat.set(b.i, k); k += b.beats.length; } }
  const timeAt = (bar: number, beat: number): number => {
    const b = byIndex.get(bar);
    if (!b) return NaN;
    const k = Math.floor(beat - 1), frac = beat - 1 - k;
    const t0 = b.beats[k], t1 = k + 1 < b.beats.length ? b.beats[k + 1] : b.end;
    return t0 + frac * (t1 - t0);
  };
  const beatOf = (t: number): number => {
    let lo = 0, hi = line.length - 1;
    if (t <= line[0]) return 0;
    if (t >= line[hi]) return hi;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (line[m] <= t) lo = m; else hi = m; }
    return lo + (t - line[lo]) / (line[lo + 1] - line[lo]);
  };
  const timeOfBeat = (k: number): number => { const i = Math.max(0, Math.min(line.length - 2, Math.floor(k))); return line[i] + (k - i) * (line[i + 1] - line[i]); };
  /** the bar and beat of a beat coordinate, quantised to CUT.quantum a beat (`up`: never earlier) */
  const place = (k: number, up = false): { bar: number; beat: number } | undefined => {
    const q = up ? Math.ceil(k * CUT.quantum - 1e-6) / CUT.quantum : Math.round(k * CUT.quantum) / CUT.quantum;
    for (let i = bars.length - 1; i >= 0; i--) {
      const f = firstBeat.get(bars[i].i)!;
      if (q >= f - 1e-9) return q - f < bars[i].beats.length ? { bar: bars[i].i, beat: 1 + q - f } : undefined;
    }
    return undefined;
  };
  return { bars, byIndex, timeAt, beatOf, timeOfBeat, place };
}

/** Where a cut on a bar's downbeat goes on the music (undefined: it stays). */
export function cutMoments(map: ReadableMap, reading: Reading): (bar: number) => Moment | undefined {
  const spans = reading.untrusted ?? [];
  const beatless = spans.filter((u) => u.reason === "beatless");
  const changes = chordChanges(map);
  const grid = gridOf(map);
  const reach = (CUT.reach * 4 * 60) / (reading.tempo > 0 ? reading.tempo : 120);
  const inside = (bar: number, us: typeof spans) => us.some((u) => bar >= u.bars[0] && bar <= u.bars[1]);
  return (bar: number) => {
    // (a beatless bar has no grid to correct, whatever span it lies in besides)
    if (!inside(bar, spans) || inside(bar, beatless)) return undefined;
    const b = grid.byIndex.get(bar);
    if (!b) return undefined;
    let d = Infinity;
    for (const c of changes) if (Math.abs(c - b.start) < Math.abs(d)) d = c - b.start;
    if (!(Math.abs(d) <= reach) || Math.abs(d) < CUT.on) return undefined;
    const at = grid.place(grid.beatOf(b.start + d));
    if (!at || (at.bar === bar && at.beat === 1)) return undefined;
    return { ...at, t: grid.timeAt(at.bar, at.beat), from: b.start };
  };
}

type Cue = { bar: number; beat: number; params?: Record<string, unknown>; duration_beats?: number; note?: string };
type Sec = { bar: number; bars: number; label?: string; programmes?: Record<string, string[]> };
type Prog = { action: string; params: Record<string, unknown>; beat?: number; duration_beats?: number };

/** Moves a written sheet's cuts onto the music where the grid is not trusted (in place); returns how many moved. */
export function onTheMusic(sheet: { sections?: Sec[]; camera?: Cue[]; programmes?: Record<string, Prog> }, map: ReadableMap, reading: Reading, log?: string[]): number {
  const moment = cutMoments(map, reading);
  const grid = gridOf(map);
  const timeOf = (c: { bar: number; beat: number }) => grid.timeAt(c.bar, c.beat);
  const camera = sheet.camera ?? [];
  const cut = (c: Cue) => c.params?.move === "cut";
  const creep = (c: Cue) => !cut(c) && (c.duration_beats ?? 0) > 0;
  /** when a camera move leaves: a cut at its time, a creep its beats before its arrival */
  const leaves = (c: Cue): number => (creep(c) ? grid.timeOfBeat(grid.beatOf(timeOf(c)) - c.duration_beats!) : timeOf(c));
  const starts = new Map((sheet.sections ?? []).map((s) => [s.bar, s]));
  let moved = 0;
  const done = new Set<Cue>();
  for (const c of [...camera].sort((a, b) => timeOf(a) - timeOf(b))) {
    if (!cut(c) || done.has(c) || c.beat !== 1) continue;
    // (a section's shot and a shot asked for its phrase may both cut on one downbeat: they go together)
    const cs = camera.filter((x) => cut(x) && x.bar === c.bar && x.beat === 1);
    cs.forEach((x) => done.add(x));
    const sec = starts.get(c.bar);
    const dissolves = cs.some((x) => ((x.params?.dissolve as number) ?? 0) >= CUT.soft);
    if (sec && !dissolves) continue;   // a hard cut where the lights change stays with them
    // and so does a dissolve into a design that opens there (a beam design's rows coming in, a vocal design, a laser
    // design: big lights of their own, framed by the shot they asked for)
    if (sec && new RegExp(`\\b(?:beams|design) [a-z-]+(?: back)? @${sec.bar}\\b`).test(sec.label ?? "")) continue;
    const m = moment(c.bar);
    if (!m) continue;
    const from = timeOf(c);
    // nothing else of the camera's within room of the cut's way, before or after it; a creep after it leaves room
    // after its new place (never shortened)
    const lo = Math.min(from, m.t) - CUT.room, hi = Math.max(from, m.t) + CUT.room;
    const clash = camera.some((o) => !cs.includes(o) && (creep(o) ? (timeOf(o) > lo && leaves(o) < hi) : timeOf(o) > lo && timeOf(o) < hi));
    if (clash) { log?.push(`${c.bar}: ${m.bar}.${m.beat} (the camera)`); continue; }
    // and no shot shorter than a bar either side of its new place (the Seatbelts' Rain, 2026-11-17: a section's
    // dissolve moved half a bar back toward the crowd camera's cut back, a shot of 0.8 s between)
    const bar = grid.timeAt(m.bar + 1, 1) - grid.timeAt(m.bar, 1);
    const others = camera.filter((o) => cut(o) && !cs.includes(o)).map(timeOf);
    const before = Math.max(-Infinity, ...others.filter((t) => t <= m.t)), after = Math.min(Infinity, ...others.filter((t) => t >= m.t));
    if (m.t - before < bar - 1e-6 || after - m.t < bar - 1e-6) { log?.push(`${c.bar}: ${m.bar}.${m.beat} (a shot under a bar)`); continue; }
    // the wall's change after a dissolve: one beat after the cut's new place, inside the section
    let wall: [string, string][] = [];
    if (sec && dissolves) {
      const after = grid.place(grid.beatOf(m.t) + 1, true);
      const n = after ? after.bar - sec.bar : -1;
      if (!after || n >= sec.bars) { log?.push(`${c.bar}: ${m.bar}.${m.beat} (its wall)`); continue; }
      const at = n < 0 ? { bar: sec.bar, beat: 1 } : after;
      wall = (sec.programmes?.wall ?? []).filter((e) => sheet.programmes?.[e.replace(/@\d+$/, "")]?.beat === 2 && !/@\d+$/.test(e)).map((e) => {
        const p = sheet.programmes![e]!;
        const name = `${e}~${Math.round(at.beat * CUT.quantum)}`;
        sheet.programmes![name] = { ...p, beat: at.beat };
        return [e, at.bar > sec.bar ? `${name}@${at.bar - sec.bar}` : name];
      });
    }
    for (const x of cs) { x.bar = m.bar; x.beat = m.beat; }
    for (const [old, now] of wall) sec!.programmes!.wall = sec!.programmes!.wall.map((e) => (e === old ? now : e));
    log?.push(`${c.bar}: ${m.bar}.${m.beat}`);
    moved += cs.length;
  }
  // a programme no section names any more is the sheet's no longer
  if (sheet.programmes) {
    const named = new Set((sheet.sections ?? []).flatMap((s) => Object.values(s.programmes ?? {}).flat().map((e) => e.replace(/@\d+$/, ""))));
    for (const n of Object.keys(sheet.programmes)) if (n.startsWith("wall-after-") && !named.has(n)) delete sheet.programmes[n];
  }
  camera.sort((a, b) => a.bar - b.bar || a.beat - b.beat);
  return moved;
}
