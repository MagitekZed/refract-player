// The passages a show is written over: the reading's sections, joined where the show designer would wear one look
// over them (planner rules, step 3 of the rebuild, 2026-11-09). The reading cuts a song where its sound changes; a
// show changes its look where the music's function or its material changes, so:
//  - the states (an intro, a breakdown, a climb of builds, a bridge, an outro) are one passage each however their sound
//    moves inside them (the library's long-passage treatments and layer.develop carry the change), an intro up to
//    sixteen bars and the others up to thirty-two;
//  - the material (a verse, a chorus, a drop, an instrumental) joins the section before it where it repeats
//    it (the same music) or is a sliver of it (under four bars), up to thirty-two bars;
//  - two turns side by side (a break and the hole after it) are one moment, a hole if either is;
//  - a lone bar of a passage function after a turn (the bar the reading calls an intro between a hole and the verse it
//    opens onto) is the turn's: the hole runs until the music arrives.
// Each passage keeps its function, its music letter, its level, and its return count over passages (how many earlier
// passages wore the same music: the growth of its look).
import type { Reading, ReadSection, SectionFn } from "../reading/types.ts";

export interface Passage {
  fn: SectionFn;
  bar: number;
  bars: number;
  music: string;
  /** earlier passages of the same music: the growth of its look */
  ret: number;
  /** the nth passage of this function (0-based): the nth drop its own treatment */
  nth: number;
  level: number;
  lufs: number;
  sections: ReadSection[];
}

const TURNS = new Set<SectionFn>(["build", "hole", "break"]);
const STATES = new Set<SectionFn>(["intro", "breakdown", "build", "outro", "bridge"]);
/** How long a passage may grow by joining (an intro is short: the title must not wait). */
const CAP: Partial<Record<SectionFn, number>> = { intro: 16 };
const MAX = 32;
const len = (s: ReadSection) => s.bars[1] - s.bars[0] + 1;

/** The music key a passage's returns count by: a chorus and a drop may be one look growing (the reading's families). */
export const musicKey = (fn: SectionFn, music: string) => `${fn === "drop" || fn === "chorus" ? "high" : fn}:${music}`;

/** A break the music does not drop out of: it holds, or the band stops at the music's level (the reading's `holds`,
 *  `stops`): never a dark moment (sequence.ts `belongs`). */
export const lit = (s: Pick<ReadSection, "holds" | "stops">): boolean => !!(s.holds || s.stops);

/** How far past MAX a passage may run to take in the breaks the music holds through (the reading's `holds`). */
const HELD_OVER = 2;

/** `cuts`: bars a passage must begin at (a section starting there never joins the passage before it: the band's
 *  arrival in a still song, steps.ts). `held`: a break the music holds through (the reading's `holds`, sections.ts
 *  HOLDS) joins the passage before it, which plays on through it, rather than darkening for it (a breath, a glimmer);
 *  false, every break its own passage, as before 2026-11-29. */
export function passagesOf(reading: Reading, cuts: Set<number> = new Set(), held = true): Passage[] {
  const out: { fn: SectionFn; music: string; sections: ReadSection[] }[] = [];
  const lenOf = (p: { sections: ReadSection[] }) => p.sections.reduce((a, x) => a + len(x), 0);
  for (const s of reading.sections) {
    const p = out[out.length - 1];
    const L = len(s), pL = p ? lenOf(p) : 0;
    const room = pL + L <= (CAP[s.fn] ?? MAX) && !cuts.has(s.bars[0]);
    // (the music held through a break: the passage before plays on, whatever its function, a turn's excepted)
    if (held && s.holds && p && !TURNS.has(p.fn) && p.fn !== "intro" && !cuts.has(s.bars[0]) && pL + L <= MAX + HELD_OVER) { p.sections.push(s); continue; }
    // (a turn joins its own kind, but a pause never a break the music does not drop out of: `lit`)
    const apart = held && TURNS.has(s.fn) && !!p && lit(p.sections[p.sections.length - 1]) !== lit(s);
    if (p && p.fn === s.fn && room && !apart && (STATES.has(s.fn) || p.music === s.music || L < 4 || pL < 4)) { p.sections.push(s); continue; }
    // (breaks and holes run together up to four bars; not a pause with a break the music does not drop out of: the
    // one is dark, the other lit)
    if (p && !cuts.has(s.bars[0]) && (p.fn === "break" || p.fn === "hole") && (s.fn === "break" || s.fn === "hole") && pL + L <= 4 && !apart) { p.sections.push(s); if (s.fn === "hole") p.fn = "hole"; continue; }
    if (p && !cuts.has(s.bars[0]) && L === 1 && !TURNS.has(s.fn) && (p.fn === "hole" || p.fn === "break")) { p.sections.push(s); continue; }
    out.push({ fn: s.fn, music: s.music, sections: [s] });
  }
  const seen = new Map<string, number>(), nth = new Map<SectionFn, number>();
  return soloCuts(out, reading).map((p) => {
    const bars = p.z - p.a + 1;
    const key = musicKey(p.fn, p.music);
    const ret = seen.get(key) ?? 0; seen.set(key, ret + 1);
    const n = nth.get(p.fn) ?? 0; nth.set(p.fn, n + 1);
    // each section weighed by the bars it shares with the passage
    const w = (x: ReadSection) => Math.max(0, Math.min(p.z, x.bars[1]) - Math.max(p.a, x.bars[0]) + 1) / bars;
    return { fn: p.fn, bar: p.a, bars, music: p.music, ret, nth: n, level: p.sections.reduce((t, x) => t + x.level * w(x), 0), lufs: p.sections.reduce((t, x) => t + x.lufs * w(x), 0), sections: p.sections };
  });
}

/** A solo is new material, so the look changes where it starts and where it ends (the reading's solos, 2026-11-10):
 *  an instrumental passage holding SOLO_MIN bars and more of a solo is cut into the stretch before it, the solo and the
 *  stretch after (a sliver under SOLO_MIN bars joins the solo), and the pieces of one solo that the reading's sections
 *  divide are one passage (One's 166-190 over two sections), up to MAX bars. The solo's piece wears its own music
 *  letter (a solo is not a return of the riff around it); the stretch after it returns to the stretch before. */
const SOLO_MIN = 4;
type Group = { fn: SectionFn; music: string; sections: ReadSection[] };
function soloCuts(groups: Group[], reading: Reading): (Group & { a: number; z: number })[] {
  const out: (Group & { a: number; z: number; solo?: number })[] = [];
  for (const g of groups) {
    const a = g.sections[0].bars[0], z = g.sections[g.sections.length - 1].bars[1];
    const k = g.fn === "instrumental" ? reading.solos.findIndex((s) => Math.min(z, s.bars[1]) - Math.max(a, s.bars[0]) + 1 >= SOLO_MIN) : -1;
    if (k < 0) { out.push({ ...g, a, z }); continue; }
    const s = reading.solos[k];
    let sa = Math.max(a, s.bars[0]), sz = Math.min(z, s.bars[1]);
    if (sa - a < SOLO_MIN) sa = a;
    if (z - sz < SOLO_MIN) sz = z;
    const prev = out[out.length - 1];
    if (sa > a) out.push({ ...g, a, z: sa - 1 });
    const piece = { ...g, music: `${g.music}/solo`, a: sa, z: sz, solo: k };
    if (sa === a && prev && prev.solo === k && prev.z === a - 1 && sz - prev.a + 1 <= MAX) { prev.z = sz; prev.sections = [...prev.sections, ...g.sections]; }
    else out.push(piece);
    if (sz < z) out.push({ ...g, a: sz + 1, z });
  }
  return out;
}

/** The bars before the map's first, back to the top of the track, as the rig makes them (rig/src/cues.ts withLeadIn:
 *  four-beat bars at the first bar's beat), whole bars only. One's war intro (21 s) and Children's
 *  beatless opening (30 s) come before their grids' first beat; a show that started on bar 0 left them out (the owner on
 *  One, 2026-11-10: "does it just cut out the war intro completely?"). Under two seconds of lead-in is none. */
export function leadInBars(map: { grid: { bars: { start: number; end: number; beats?: unknown }[] } }): number {
  const first = map.grid.bars[0];
  if (!first || first.start < 2) return 0;
  const nb = Array.isArray(first.beats) ? Math.max(1, first.beats.length) : 4;
  const beat = (first.end - first.start) / nb;
  // (whole bars only: the rig cuts the earliest short at the track's start, and a bar of one beat has no beat 2 for a
  // cue; what is lost is under a bar of the track's first second or so)
  return Math.floor((first.start + 1e-9) / (4 * beat));
}

/** The passages with the lead-in before the first bar: the opening intro reaches back over it, or, where the song opens
 *  on something else, an intro of its own takes it (the title over the track's first sounds). */
export function withLeadIn(passages: Passage[], lead: number): Passage[] {
  if (!lead || !passages.length) return passages;
  const [p0, ...rest] = passages;
  if (p0.fn === "intro") return [{ ...p0, bar: p0.bar - lead, bars: p0.bars + lead }, ...rest];
  return [{ fn: "intro", bar: p0.bar - lead, bars: lead, music: "lead-in", ret: 0, nth: 0, level: 0, lufs: p0.lufs - 12, sections: [] }, ...passages];
}
