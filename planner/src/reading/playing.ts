// How a part is playing, bar by bar: the figure its notes make (the owner, 2026-11-15: "is it possible to break down those
// sections musically? like... can we algorithmically understand if it's playing a pentatonic scale, or arpeggios, or
// whatever, so that we can have even better patterns for those sections?"; offered a reader of the figure's shape and
// a pattern for each, 2026-11-16: "i like your different ideas for how we handle notes when being 'played' by a laser.
// lets try it out").
//
// Measured first on the transcribed notes (the scale the owner asked about is the weakest: the song has one key read,
// a modulation sinks the fit, and the chord's own tones are pentatonic anyway; and the eye sees the shape of what is
// played, not its scale): Someone Like You's piano moves between the chord of the moment's own tones in 74 to 98 % of
// its verses' and choruses' moves (an arpeggio); According to You's solo at bar 73 moves by single steps in 61 % (a
// run); A Way Away's piano choruses 64 to 84 % arpeggio. A guitar in a full band is transcribed as chords on nearly
// every onset (Sultans of Swing, two guitars on one stem), so chords there are the transcription's as much as the
// player's: the owner, 2026-11-16, of the stage's instruments, "doesn't have to be perfect".
//
// Per bar of a lane, on its onsets (notes that start within PLAYING.together of each other are one onset) and its line
// (each onset's top note), PLAYING.onsets onsets at the least:
//   - chords: PLAYING.chords of its onsets strike PLAYING.notes notes and more;
//   - trill: PLAYING.trill of its line's notes go back to the note before last, the one between them within three
//     semitones;
//   - run: PLAYING.steps of its line's moves are a tone or a semitone, PLAYING.streak of them running one way;
//   - arpeggio: PLAYING.arp of its line's moves leap (three to twelve semitones) between two tones of the chord the
//     harmony reads at the time;
//   - line: anything else it plays;
// and whether it repeats: its line is the bar before's, or the
// one before that, PLAYING.repeat alike (its pitches in their order; the period, one bar or two).
import type { ReadableMap, Reading } from "./types.ts";
import { notesOf } from "./signal.ts";

export const PLAYING = { together: 0.04, onsets: 4, notes: 3, chords: 0.6, trill: 0.6, steps: 0.6, streak: 4, arp: 0.5, repeat: 0.7 };
export type PlayKind = "chords" | "trill" | "run" | "arpeggio" | "line";
export interface PlayBar { i: number; kind: PlayKind | null; onsets: number; repeats: 0 | 1 | 2; /** its line's moves, and those a tone or a semitone, and those back to the note before last */ moves: number; steps: number; back: number; why: string }

const PC: Record<string, number> = { C: 0, "C#": 1, Db: 1, D: 2, "D#": 3, Eb: 3, E: 4, F: 5, "F#": 6, Gb: 6, G: 7, "G#": 8, Ab: 8, A: 9, "A#": 10, Bb: 10, B: 11 };

/** The chord the harmony reads at each time, as its three tones' pitch classes (major or minor). */
function chordTones(map: ReadableMap): { s: number; e: number; tones: number[] }[] {
  const out: { s: number; e: number; tones: number[] }[] = [];
  for (const c of map.harmony?.chords ?? []) {
    const m = /^([A-G][#b]?)(m?)(?![a-z])/.exec(c[2] ?? "");
    if (!m || PC[m[1]] === undefined) continue;
    const root = PC[m[1]];
    out.push({ s: c[0], e: c[1], tones: [root, (root + (m[2] ? 3 : 4)) % 12, (root + 7) % 12] });
  }
  return out.sort((a, b) => a.s - b.s);
}

const MEMO = new WeakMap<object, Map<string, PlayBar[]>>();

/** How a lane is playing in each bar of the reading (memoised per map and lane). */
export function playingOf(map: ReadableMap, reading: Reading, lane: string): PlayBar[] {
  let byLane = MEMO.get(map);
  if (!byLane) MEMO.set(map, (byLane = new Map()));
  const had = byLane.get(lane);
  if (had) return had;
  const notes = notesOf(map, lane);
  const chords = chordTones(map);
  const chordAt = (t: number) => chords.find((c) => c.s <= t && t < c.e);
  const lines: ([number, number][] | null)[] = [];
  let k0 = 0;
  const out: PlayBar[] = reading.bars.map((b) => {
    // (the bars and the notes both in time order: a pointer walks them)
    while (k0 < notes.length && notes[k0][0] < b.start) k0++;
    let k1 = k0;
    while (k1 < notes.length && notes[k1][0] < b.end) k1++;
    const ns = notes.slice(k0, k1);
    const onsets: { t: number; ps: number[] }[] = [];
    for (const n of ns) { const last = onsets[onsets.length - 1]; if (last && n[0] - last.t < PLAYING.together) last.ps.push(n[2]); else onsets.push({ t: n[0], ps: [n[2]] }); }
    const len = b.end - b.start;
    const line = onsets.map((o) => ({ t: o.t, p: Math.round(Math.max(...o.ps)) }));
    lines.push(onsets.length >= PLAYING.onsets && len > 0 ? line.map((x) => [Math.round(((x.t - b.start) / len) * 16), x.p] as [number, number]) : null);
    if (onsets.length < PLAYING.onsets) return { i: b.i, kind: null, onsets: onsets.length, repeats: 0 as const, moves: 0, steps: 0, back: 0, why: `${onsets.length} onsets` };
    const chordy = onsets.filter((o) => new Set(o.ps.map((p) => Math.round(p))).size >= PLAYING.notes).length / onsets.length;
    let moves = 0, steps = 0, arps = 0, streak = 0, best = 0, dir = 0, back = 0;
    for (let k = 1; k < line.length; k++) {
      const d = line[k].p - line[k - 1].p;
      if (k >= 2 && line[k].p === line[k - 2].p && d !== 0 && Math.abs(d) <= 3) back++;
      if (d === 0) continue;
      moves++;
      if (Math.abs(d) <= 2) { steps++; streak = Math.sign(d) === dir ? streak + 1 : 1; dir = Math.sign(d); best = Math.max(best, streak); }
      else { streak = 0; dir = 0; }
      if (Math.abs(d) >= 3 && Math.abs(d) <= 12) {
        const c = chordAt(line[k].t);
        if (c && c.tones.includes(((line[k].p % 12) + 12) % 12) && c.tones.includes(((line[k - 1].p % 12) + 12) % 12)) arps++;
      }
    }
    const trill = line.length > 2 ? back / (line.length - 2) : 0;
    const st = moves ? steps / moves : 0, ar = moves ? arps / moves : 0;
    const pc = (x: number) => `${Math.round(100 * x)} %`;
    const kind: PlayKind = chordy >= PLAYING.chords ? "chords" : trill >= PLAYING.trill ? "trill" : st >= PLAYING.steps && best + 1 >= PLAYING.streak ? "run" : ar >= PLAYING.arp ? "arpeggio" : "line";
    return { i: b.i, kind, onsets: onsets.length, repeats: 0 as const, moves, steps, back, why: `chords ${pc(chordy)}, back and forth ${pc(trill)}, steps ${pc(st)} (${best + 1} one way), chord tones ${pc(ar)}` };
  });
  // repeats: the line the bar before (or the one before that) played, its pitches in their order (the longest run
  // the two have in common, against the longer; the transcription's timing wanders by a sixteenth and more)
  const alike = (a: [number, number][], b: [number, number][]) => {
    const x = a.map((n) => n[1]), y = b.map((n) => n[1]);
    if (Math.min(x.length, y.length) < 0.75 * Math.max(x.length, y.length)) return 0;
    const L = Array.from({ length: x.length + 1 }, () => new Array<number>(y.length + 1).fill(0));
    for (let i = 1; i <= x.length; i++) for (let j = 1; j <= y.length; j++) L[i][j] = x[i - 1] === y[j - 1] ? L[i - 1][j - 1] + 1 : Math.max(L[i - 1][j], L[i][j - 1]);
    return L[x.length][y.length] / Math.max(x.length, y.length);
  };
  out.forEach((s, k) => {
    const me = lines[k];
    if (!me || !s.kind) return;
    for (const p of [1, 2] as const) { const o = lines[k - p]; if (o && alike(me, o) >= PLAYING.repeat) { s.repeats = p; break; } }
  });
  byLane.set(lane, out);
  return out;
}

/** How a lane is playing over bars [bar, bar + bars): the kind most of its playing bars have (half of them at the
 *  least, two bars at the least; else null), and the period it repeats at where half of them repeat. */
export function playingIn(map: ReadableMap, reading: Reading, lane: string, bar: number, bars: number): { kind: PlayKind | null; repeats: 0 | 1 | 2; share: number; steps: number; back: number } {
  const all = playingOf(map, reading, lane).filter((s) => s.i >= bar && s.i < bar + bars && s.kind);
  if (all.length < 2) return { kind: null, repeats: 0, share: 0, steps: 0, back: 0 };
  // (over the whole stretch: the share of its line's moves that step, and of its notes that go back and forth)
  const moves = all.reduce((a, s) => a + s.moves, 0), notes = all.reduce((a, s) => a + Math.max(0, s.onsets - 2), 0);
  const steps = moves ? Math.round((100 * all.reduce((a, s) => a + s.steps, 0)) / moves) / 100 : 0;
  const back = notes ? Math.round((100 * all.reduce((a, s) => a + s.back, 0)) / notes) / 100 : 0;
  const count = new Map<PlayKind, number>();
  for (const s of all) count.set(s.kind!, (count.get(s.kind!) ?? 0) + 1);
  const [kind, n] = [...count.entries()].sort((a, b) => b[1] - a[1])[0];
  const rep = all.filter((s) => s.repeats > 0);
  const period = rep.length * 2 >= all.length ? (rep.filter((s) => s.repeats === 1).length * 2 >= rep.length ? 1 : 2) : 0;
  return { kind: n * 2 >= all.length ? kind : null, repeats: period as 0 | 1 | 2, share: Math.round((100 * n) / all.length) / 100, steps, back };
}

/** A letter per kind, for the sheet's `playing` (the rig reads it: rig/src/cues.ts) */
export const PLAY_CODE: Record<PlayKind, string> = { arpeggio: "a", run: "r", chords: "c", trill: "t", line: "l" };

/** How each pitched lane but the voice is playing, a letter a bar from bar `from` ("." where it plays too little to
 *  say): the sheet's `playing`, which the rig's keys read (an arpeggio's notes ring on as strings). */
export function playingSheet(map: ReadableMap, reading: Reading): Record<string, { from: number; kinds: string }> {
  const out: Record<string, { from: number; kinds: string }> = {};
  if (!reading.bars.length) return out;
  const from = reading.bars[0].i, to = reading.bars[reading.bars.length - 1].i;
  for (const lane of Object.keys(map.parts ?? {}).sort()) {
    if (lane === "vocals" || !notesOf(map, lane).length) continue;
    const by = new Map(playingOf(map, reading, lane).map((b) => [b.i, b.kind]));
    let kinds = "";
    for (let i = from; i <= to; i++) { const k = by.get(i); kinds += k ? PLAY_CODE[k] : "."; }
    if (/[a-z]/.test(kinds)) out[lane] = { from, kinds };
  }
  return out;
}
