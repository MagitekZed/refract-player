// The kit carried through a gap the analysis left (the owner, 2026-11-16, of According to You's bars 11 to 14: "the
// snare and cymbal kinds of drift out, even though they're still in the track"; then, of the drummer playing through
// it: "should we perhaps use this same method to carry over in the songs? rather than needing to reanalyze
// everything").
//
// The analysis marks a bar's kit out when its kick, snare and hi-hat lanes hold fewer than two hits, and a run of such
// bars a "pulse without kit" span (grid.no_kit_spans); now and then the drums stem plays on there at the kit's level
// and the transcriber has simply lost the hits. This reads the map with the groove carried through such a gap: each bar
// of it played as the bar or two before it, every kit hit at its place in the bar. The planner reads every map through
// it (rules/index.ts generateShow) and the rig reads its lanes through it (rig/src/cues.ts gridFromMap, the drummer
// page), so the show is planned and played on the same hits. Pure and idempotent: a gap carried is no gap any more.
//
// Which gaps (CARRY): `most` bars at the most, the kit read in the bar before it and the bar after it (the groove goes
// on both sides: not an intro, an ending or a break into something else), its drums stem within `db` of the bars round
// it (the two each side the kit is read in) and no more than `quiet` under the song's own kit (the median of the bars it
// is read in: Spirit in the Sky's intro, bars round it and all, is 28 dB under, a near silence or the guitar bleeding
// into the drums stem), and holding no more than `own` kit hits a bar of its own. The owner asked,
// 2026-11-16: "8 bars is probably too many, that could be legitimate changes? or are we also comparing the loudness of
// the drum track"; over the library the loudness let through Too Close's eight bars of toms, 2112's tom runs and fills
// in Hurricane and Clubbed to Death (gaps where the transcriber heard the drums, and they were playing something
// else), and against the song's whole level it read a gap in a quiet verse as quiet; against the bars round it every
// gap carried is within 2.6 dB of them and the nearest break left alone 5 dB under.

/** The kit's lanes, the ones carried. */
export const KIT_LANES = ["kick", "snare", "hihat", "toms", "cymbals"] as const;
export const CARRY = { db: 3, quiet: 10, most: 4, own: 1 };

/** A gap carried: its time and bars, and for each of its bars the bar it was played as. */
export interface CarriedSpan { start: number; end: number; bars: [number, number]; from: number[] }

type Hit = number[];
type Bar = { i: number; start: number; end: number; kit_active?: boolean };
type Span = { start: number; end: number; bars?: number[]; reason?: string };
type TrajBar = { i: number; parts?: Record<string, unknown>; drum_density?: number; drum_events?: number; kit_active?: boolean };
/** The slice of a song map the carry reads and writes (a planner SongMap, or the rig's own view of one). */
export interface CarryMap {
  grid: { bars: Bar[]; no_kit_spans?: Span[]; kit_absent?: boolean; kit_carried?: CarriedSpan[]; kit_refilled?: RefilledSpan[] };
  parts?: Record<string, { events?: Hit[] }>;
  trajectory?: TrajBar[];
  envelopes?: { hop_s?: number; db?: Record<string, number[]> } | null;
}

/** Two hits of one lane closer than this are one (a stray hit the gap kept beside a carried one). */
const SAME = 0.04;

/** The map with the groove carried through the gaps the analysis left (CARRY); the map itself when there are none.
 *  The carried bars' kit lanes, their trajectory's kit parts and drum counts are the bars they were played as; they
 *  are kit-active, out of `no_kit_spans`, and listed in `grid.kit_carried`. */
export function carryKit<M extends CarryMap>(map: M, opts: { log?: (s: string) => void; lost?: boolean } = {}): M {
  const spanned = carrySpans(map, opts);
  return opts.lost === false ? spanned : refillLost(spanned, opts);
}

function carrySpans<M extends CarryMap>(map: M, opts: { log?: (s: string) => void } = {}): M {
  const grid = map.grid;
  const drums = map.envelopes?.db?.drums;
  if (!grid?.bars?.length || !grid.no_kit_spans?.length || grid.kit_absent || !drums?.length) return map;
  const hop = map.envelopes?.hop_s ?? 0.1;
  const bars = [...grid.bars].sort((a, b) => a.i - b.i);
  const byI = new Map(bars.map((b) => [b.i, b]));
  const traj = new Map((map.trajectory ?? []).map((t) => [t.i, t]));
  const active = (b: Bar) => b.kit_active ?? traj.get(b.i)?.kit_active ?? false;
  const level = (a: number, z: number) => {
    const xs = drums.slice(Math.floor(a / hop), Math.ceil(z / hop)).filter((v) => Number.isFinite(v));
    return xs.length ? xs.reduce((s, v) => s + v, 0) / xs.length : -Infinity;
  };
  // the bars the analysis read the kit in (not those carried before: a second pass reads as the first did)
  const before = new Set((grid.kit_carried ?? []).flatMap((c) => Array.from({ length: c.bars[1] - c.bars[0] + 1 }, (_, n) => c.bars[0] + n)));
  const read = (i: number): Bar | undefined => { const b = byI.get(i); return b && active(b) && !before.has(i) ? b : undefined; };
  const events = (k: string): Hit[] => (Array.isArray(map.parts?.[k]?.events) ? map.parts![k].events! : []);
  const ownHits = (a: number, z: number) => KIT_LANES.reduce((n, k) => n + events(k).filter((e) => e[0] >= a && e[0] < z).length, 0);
  const kit = bars.filter((b) => read(b.i)).map((b) => level(b.start, b.end)).filter((v) => Number.isFinite(v)).sort((x, y) => x - y);
  if (!kit.length) return map;
  const song = kit[Math.floor(kit.length / 2)];

  const carried: CarriedSpan[] = [];
  for (const s of grid.no_kit_spans) {
    if (!s.bars || s.bars.length !== 2) continue;
    const [a, z] = s.bars;
    const len = z - a + 1;
    const ga = byI.get(a), gz = byI.get(z);
    if (!ga || !gz || len > CARRY.most || !read(a - 1) || !read(z + 1)) continue;
    // as loud as the bars round it, where the kit is read
    const round = [a - 2, a - 1, z + 1, z + 2].map(read).filter((b): b is Bar => !!b).map((b) => level(b.start, b.end)).filter((v) => Number.isFinite(v));
    if (!round.length) continue;
    const near = round.reduce((q, v) => q + v, 0) / round.length, lv = level(ga.start, gz.end);
    if (!(lv >= near - CARRY.db) || !(lv >= song - CARRY.quiet)) continue;
    if (ownHits(ga.start, gz.end) > CARRY.own * len) continue;
    // played as the bar or two before it
    const src = [read(a - 2), read(a - 1)].filter((b): b is Bar => !!b);
    const from: number[] = [];
    for (let i = a; i <= z; i++) from.push(src[(i - a) % src.length].i);
    carried.push({ start: ga.start, end: gz.end, bars: [a, z], from });
    opts.log?.(`kit carried through bars ${a}-${z} (drums stem ${(lv - near).toFixed(1)} dB off the bars round it) as bars ${[...new Set(from)].join(", ")}`);
  }
  if (!carried.length) return map;

  // the lanes: each carried bar gets its source bar's hits at their places in the bar
  const parts = { ...(map.parts ?? {}) };
  for (const k of KIT_LANES) {
    const part = map.parts?.[k], old = events(k);
    if (!part) continue;
    const add: Hit[] = [];
    for (const c of carried) {
      c.from.forEach((f, n) => {
        const g = byI.get(c.bars[0] + n)!, b = byI.get(f)!;
        for (const e of old) {
          if (e[0] < b.start || e[0] >= b.end) continue;
          const t = g.start + ((e[0] - b.start) / (b.end - b.start)) * (g.end - g.start);
          if (old.some((o) => Math.abs(o[0] - t) < SAME)) continue;
          add.push([+t.toFixed(4), ...e.slice(1)]);
        }
      });
    }
    if (add.length) parts[k] = { ...part, events: [...old, ...add].sort((x, y) => x[0] - y[0]) };
  }
  // the bars and the trajectory: the carried bars read as the bars they were played as
  const into = new Map<number, number>();
  for (const c of carried) c.from.forEach((f, n) => into.set(c.bars[0] + n, f));
  const gridBars = grid.bars.map((b) => (into.has(b.i) ? { ...b, kit_active: true } : b));
  const trajectory = map.trajectory?.map((t) => {
    const f = into.get(t.i);
    if (f === undefined) return t;
    const src = traj.get(f);
    if (!src) return { ...t, kit_active: true };
    const kitParts = Object.fromEntries(KIT_LANES.filter((k) => src.parts?.[k] !== undefined).map((k) => [k, src.parts![k]]));
    return { ...t, parts: { ...(t.parts ?? {}), ...kitParts }, drum_density: src.drum_density, drum_events: src.drum_events, kit_active: true };
  });
  const gone = new Set(carried.map((c) => `${c.bars[0]}-${c.bars[1]}`));
  return {
    ...map,
    grid: {
      ...grid,
      bars: gridBars,
      no_kit_spans: grid.no_kit_spans.filter((s) => !(s.bars && s.bars.length === 2 && gone.has(`${s.bars[0]}-${s.bars[1]}`))),
      kit_carried: [...(grid.kit_carried ?? []), ...carried],
    },
    parts,
    ...(trajectory ? { trajectory } : {}),
  };
}

/** The hits the transcriber lost inside a groove (the owner on 2026-12-03, of Welcome to the Black Parade at 0:30: the
 *  camera closes on the drummer "which makes sense because the snare is rising, but he doesn't actually start hitting
 *  the snare until around 0:36"). The analysis kept the bars' first and last hits, so they are no gap of the kit
 *  (`no_kit_spans`, above), but between them it has none for a bar and more while the drums stem plays on at the
 *  groove's level: Black Parade's march from 29.7 to 35.2 s (bars 10-11, a roll of 22 hits in the bar before and 18 in
 *  the bar after, the stem within a decibel of both). A stretch with no kit hit for `bars` bars and more, `most` at the
 *  most, the bar before it holding `dense` hits a beat and more and the bar after it `after`, its drums stem within
 *  `db` of those two, every bar it crosses one the kit is read in: it is played as the bar before it, each hit at its
 *  place in the bar, inside the stretch alone, and only in the lanes that play on both sides of it (the bar before and
 *  the bar's length after): Black Parade's snare, not the two kicks of the bar before, which the march does not play
 *  after the stretch (with them, the march read as a verse and lost its build and its close shot of the fill). Listed
 *  in `grid.kit_refilled`. */
export const LOST = { bars: 1, most: 4, dense: 2, after: 1, db: 3 };

/** A stretch refilled: its time, and the bar its hits were played from. */
export interface RefilledSpan { start: number; end: number; from: number; lanes: string[] }

function refillLost<M extends CarryMap>(map: M, opts: { log?: (s: string) => void } = {}): M {
  const grid = map.grid;
  const drums = map.envelopes?.db?.drums;
  if (!grid?.bars?.length || grid.kit_absent || !drums?.length) return map;
  const hop = map.envelopes?.hop_s ?? 0.1;
  const bars = [...grid.bars].sort((a, b) => a.start - b.start);
  const beatsOf = (b: Bar) => { const x = (b as { beats?: unknown[]; n_beats?: number }); return Array.isArray(x.beats) && x.beats.length ? x.beats.length : x.n_beats ?? 4; };
  const level = (a: number, z: number) => {
    const xs = drums.slice(Math.floor(a / hop), Math.ceil(z / hop)).filter((v) => Number.isFinite(v));
    return xs.length ? xs.reduce((s, v) => s + v, 0) / xs.length : -Infinity;
  };
  const events = (k: string): Hit[] => (Array.isArray(map.parts?.[k]?.events) ? map.parts![k].events! : []);
  const all = KIT_LANES.flatMap((k) => events(k).map((e) => e[0])).sort((x, y) => x - y);
  const count = (a: number, z: number) => all.filter((t) => t >= a && t < z).length;
  const barAt = (t: number) => bars.findIndex((b) => t >= b.start && t < b.end);
  const out: (RefilledSpan & { src: Bar })[] = [];
  for (let n = 0; n + 1 < all.length; n++) {
    const t0 = all[n], t1 = all[n + 1];
    const k0 = barAt(t0), k1 = barAt(t1);
    if (k0 < 0 || k1 < 0) continue;
    const b0 = bars[k0], len = b0.end - b0.start;
    if (t1 - t0 < LOST.bars * len || t1 - t0 > LOST.most * len) continue;
    // the groove before: the bar the stretch starts in where its hits run to its last quarter, else the bar before
    const src = t0 >= b0.start + 0.75 * len ? b0 : bars[k0 - 1];
    if (!src || count(src.start, src.end) < LOST.dense * beatsOf(src)) continue;
    // ... and after it
    const after = bars[k1];
    if (count(t1, t1 + (after.end - after.start)) < LOST.after * beatsOf(after)) continue;
    if (!bars.slice(k0, k1 + 1).every((b) => b.kit_active)) continue;
    const near = (level(src.start, src.end) + level(t1, t1 + (after.end - after.start))) / 2, lv = level(t0, t1);
    if (!(lv >= near - LOST.db)) continue;
    const span = after.end - after.start;
    const lanes = KIT_LANES.filter((k) => events(k).some((e) => e[0] >= src.start && e[0] < src.end) && events(k).some((e) => e[0] >= t1 && e[0] < t1 + span));
    if (!lanes.length) continue;
    out.push({ start: t0, end: t1, from: src.i, lanes, src });
    opts.log?.(`kit refilled from ${t0.toFixed(2)} to ${t1.toFixed(2)} s (drums stem ${(lv - near).toFixed(1)} dB off the groove round it) as bar ${src.i}: ${lanes.join(", ")}`);
  }
  if (!out.length) return map;
  const parts = { ...(map.parts ?? {}) };
  for (const k of KIT_LANES) {
    const part = map.parts?.[k], old = events(k);
    if (!part) continue;
    const add: Hit[] = [];
    for (const r of out) {
      if (!r.lanes.includes(k)) continue;
      const sl = r.src.end - r.src.start;
      for (const g of bars) {
        if (g.end <= r.start || g.start >= r.end) continue;
        for (const e of old) {
          if (e[0] < r.src.start || e[0] >= r.src.end) continue;
          const t = g.start + ((e[0] - r.src.start) / sl) * (g.end - g.start);
          if (t <= r.start + SAME || t >= r.end - SAME || old.some((o) => Math.abs(o[0] - t) < SAME)) continue;
          add.push([+t.toFixed(4), ...e.slice(1)]);
        }
      }
    }
    if (add.length) parts[k] = { ...part, events: [...old, ...add].sort((x, y) => x[0] - y[0]) };
  }
  const refilled = out.map(({ start, end, from, lanes }) => ({ start, end, from, lanes }));
  return { ...map, grid: { ...grid, kit_refilled: [...((grid as { kit_refilled?: RefilledSpan[] }).kit_refilled ?? []), ...refilled] }, parts };
}
