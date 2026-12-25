// The scorer: the reading against an answer key transcribed from a hand-written target show's song map
// (planner/answer-keys/<slug>.json). Everything is compared on times, so a key keyed to the sheet's own grid
// (Sandstorm) or to lead-in bars before the map's grid (Children) scores the same way as the others.
import type { Reading, SectionFn, ReadableMap } from "./types.ts";
import { notesOf } from "./signal.ts";
import { FAMILY } from "./sections.ts";

export interface KeySection { bars: [number, number]; fn: SectionFn; alt?: SectionFn[]; music: string; what?: string }
export interface AnswerKey {
  slug: string; sheet: string; class: Reading["energy"]["class"];
  sections: KeySection[];
  phrases: number[];
  drops: number[]; drops_optional?: number[];
  builds: [number, number][]; builds_optional?: [number, number][];
  holes: number[]; holes_optional?: number[];
  lead: { lane: string; alt?: string[]; leads: [number, number][]; repeats: [number, number][] };
  voice: { lane: string; gaps: [number, number][]; sung: [number, number][] } | null;
  untrusted: { core: [number, number][]; allowed: [number, number][] };
  signature: { what: string; hits: [number, number][] } | null;
  /** where the sheet marks a solo or a lead break (none marked: no solo anywhere), and spans neither credited nor charged */
  solos?: [number, number][]; solos_optional?: [number, number][];
}

/** A sheet bar's place in time. */
export type Clock = (bar: number) => { start: number; end: number };

export interface SheetGridSpec { bpm: number; anchors: { bar: number; t: number; beats?: number }[]; last_bar: number }

/** The clock of a sheet's bars: its own grid when it carries one (rig/src/cues.ts `regrid`), else the map's bars
 *  with lead-in bars extended backward from the first at its beat length (`withLeadIn`). */
export function sheetClock(map: ReadableMap, grid?: SheetGridSpec | null): Clock {
  if (grid && grid.anchors?.length) {
    const anchors = [...grid.anchors].sort((a, b) => a.bar - b.bar);
    const beat = 60 / grid.bpm;
    const anchorOf = (n: number) => { let a = anchors[0]; for (const x of anchors) if (x.bar <= n) a = x; return a; };
    const startOf = (n: number) => { const a = anchorOf(n); return a.t + (n - a.bar) * (a.beats ?? 4) * beat; };
    return (n) => {
      const next = anchors.find((x) => x.bar === n + 1);
      const start = startOf(n);
      return { start, end: next ? next.t : start + (anchorOf(n).beats ?? 4) * beat };
    };
  }
  const bars = map.grid.bars.filter((b) => b.beats?.length);
  const byI = new Map(bars.map((b) => [b.i, b]));
  const first = bars[0];
  const beat = (first.end - first.start) / Math.max(1, first.beats.length);
  return (n) => {
    const b = byI.get(n);
    if (b) return { start: b.start, end: b.end };
    if (n < first.i) { const end = first.start - (first.i - n - 1) * 4 * beat; return { start: Math.max(0, end - 4 * beat), end }; }
    const last = bars[bars.length - 1];
    const len = last.end - last.start;
    return { start: last.end + (n - last.i - 1) * len, end: last.end + (n - last.i) * len };
  };
}


export interface Scores {
  slug: string;
  boundaries: { precision: number; recall: number; f1: number; key: number; read: number };
  functions: { bySection: number; byBar: number; family: number };
  class: { key: string; read: string; score: number };
  drops: { precision: number; recall: number; f1: number; key: number[]; read: number[] };
  builds: { precision: number; recall: number; f1: number };
  holes: { precision: number; recall: number; f1: number };
  lead: { lane: number; leads: number; key: string; read: string | null };
  voice: { recall: number; precision: number; f1: number };
  untrusted: { precision: number; recall: number; f1: number };
  returns: { precision: number; recall: number; f1: number; pairs: number };
  phrases: { recall: number };
  signature: { recall: number; precision: number } | null;
  /** the solos by time (not in the overall, which stays comparable with the scores before 2026-11-10) */
  solos: { precision: number; recall: number; f1: number; key: [number, number][]; read: [number, number][] };
  overall: number;
}

const f1 = (p: number, r: number) => (p + r > 0 ? (2 * p * r) / (p + r) : 0);
const r3 = (x: number) => Math.round(x * 1000) / 1000;

export function scoreReading(reading: Reading, key: AnswerKey, clock: Clock, map: ReadableMap): Scores {
  const kStart = clock(key.sections[0].bars[0]).start, kEnd = clock(key.sections[key.sections.length - 1].bars[1]).end;
  const keyBars: { start: number; end: number }[] = [];
  for (let n = key.sections[0].bars[0]; n <= key.sections[key.sections.length - 1].bars[1]; n++) keyBars.push(clock(n));
  /** the length of the key's bar at time t: "within a bar" is measured on the sheet's own bars */
  const barLen = (t: number) => { let lo = 0, hi = keyBars.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (keyBars[m].start <= t) lo = m; else hi = m - 1; } return keyBars[lo].end - keyBars[lo].start; };
  const mid = (n: number) => { const c = clock(n); return (c.start + c.end) / 2; };
  const sectionAt = (t: number) => reading.sections.find((s) => t >= s.start && t < s.end) ?? (t < (reading.sections[0]?.start ?? 0) ? reading.sections[0] : reading.sections[reading.sections.length - 1]);

  // section boundaries within a bar
  const kb = key.sections.slice(1).map((s) => clock(s.bars[0]).start);
  const rb = reading.sections.slice(1).map((s) => s.start).filter((t) => t > kStart + 0.5 && t < kEnd - 0.5);
  const match = (a: number[], b: number[], tol: (t: number) => number) => {
    const used = new Set<number>(); let m = 0;
    for (const t of a) { let best = -1, bd = Infinity; b.forEach((u, j) => { const d = Math.abs(u - t); if (!used.has(j) && d <= tol(t) + 0.05 && d < bd) { bd = d; best = j; } }); if (best >= 0) { used.add(best); m++; } }
    return m;
  };
  const mB = match(kb, rb, barLen);
  const boundaries = { precision: rb.length ? mB / rb.length : 1, recall: kb.length ? mB / kb.length : 1, f1: 0, key: kb.length, read: rb.length };
  boundaries.f1 = f1(boundaries.precision, boundaries.recall);

  // functions per key bar, then per key section and per family
  let barsOk = 0, barsN = 0, famOk = 0; const secScores: number[] = [];
  for (const s of key.sections) {
    let ok = 0, n = 0;
    for (let b = s.bars[0]; b <= s.bars[1]; b++) {
      const fn = sectionAt(mid(b))?.fn;
      const good = fn === s.fn || (!!fn && !!s.alt?.includes(fn));
      ok += good ? 1 : 0; n++;
      famOk += good || (fn && FAMILY[fn] === FAMILY[s.fn]) ? 1 : 0;
    }
    barsOk += ok; barsN += n; secScores.push(ok / n);
  }
  const functions = { bySection: secScores.reduce((a, x) => a + x, 0) / secScores.length, byBar: barsOk / barsN, family: famOk / barsN };

  // the class
  const order = ["still", "slow", "mid", "fast", "frantic"];
  const dc = Math.abs(order.indexOf(key.class) - order.indexOf(reading.energy.class));
  const cls = { key: key.class, read: reading.energy.class, score: dc === 0 ? 1 : dc === 1 ? 0.5 : 0 };

  // drops and holes: within a bar, the optional ones neither credited nor charged
  const pointScore = (keyBars: number[], optional: number[], readTimes: number[]) => {
    const kt = keyBars.map((b) => clock(b).start), ot = optional.map((b) => clock(b).start);
    const inWin = readTimes.filter((t) => t >= kStart - 0.5 && t < kEnd);
    const near = (t: number, list: number[]) => list.some((u) => Math.abs(u - t) <= barLen(u) + 0.05);
    const tp = kt.filter((t) => inWin.some((u) => Math.abs(u - t) <= barLen(t) + 0.05)).length;
    const counted = inWin.filter((u) => near(u, kt) || !near(u, ot));
    const fp = counted.filter((u) => !near(u, kt)).length;
    const precision = counted.length ? (counted.length - fp) / counted.length : 1, recall = kt.length ? tp / kt.length : 1;
    return { precision: r3(precision), recall: r3(recall), f1: r3(kt.length || counted.length ? f1(precision, recall) : 1) };
  };
  const barStart = (i: number) => reading.bars.find((b) => b.i === i)?.start ?? 0;
  const dropsS = pointScore(key.drops, key.drops_optional ?? [], reading.drops.map(barStart));
  const drops = { ...dropsS, key: key.drops, read: reading.drops };
  const holes = pointScore(key.holes, key.holes_optional ?? [], reading.holes.map(barStart));

  // builds: a key build is found where a reading build covers half of it (or two bars of it)
  const spanT = (s: [number, number]) => [clock(s[0]).start, clock(s[1]).end] as [number, number];
  const ov = (a: [number, number], b: [number, number]) => Math.max(0, Math.min(a[1], b[1]) - Math.max(a[0], b[0]));
  const rbld = reading.builds.map((b) => [b.start, b.end] as [number, number]).filter((b) => b[1] > kStart && b[0] < kEnd);
  const kbld = key.builds.map(spanT), obld = (key.builds_optional ?? []).map(spanT);
  const found = kbld.filter((k) => rbld.some((r) => ov(k, r) >= Math.min(0.5 * (k[1] - k[0]), 2 * barLen(k[0])))).length;
  const countedB = rbld.filter((r) => kbld.some((k) => ov(k, r) > 0) || !obld.some((o) => ov(o, r) > 0));
  const goodB = countedB.filter((r) => kbld.some((k) => ov(k, r) >= Math.min(barLen(k[0]), 0.5 * (r[1] - r[0])))).length;
  const bP = countedB.length ? goodB / countedB.length : 1, bR = kbld.length ? found / kbld.length : 1;
  const builds = { precision: r3(bP), recall: r3(bR), f1: r3(kbld.length || countedB.length ? f1(bP, bR) : 1) };

  // the lead: the lane (or the same part in another lane), then where it leads
  const samePart = (a: string, b: string) => {
    const A = notesOf(map, a), B = notesOf(map, b);
    if (!A.length || !B.length) return false;
    let j = 0, hit = 0;
    for (const n of A) { while (j < B.length && B[j][0] < n[0] - 0.05) j++; for (let q = j; q < B.length && B[q][0] <= n[0] + 0.05; q++) if (B[q][2] % 12 === n[2] % 12) { hit++; break; } }
    return hit / A.length >= 0.5;
  };
  const rl = reading.lead.lane;
  const laneOk = !!rl && (rl === key.lead.lane || !!key.lead.alt?.includes(rl) || samePart(key.lead.lane, rl));
  let lOk = 0, lN = 0;
  const leadsAt = (t: number) => reading.bars.find((b) => t >= b.start && t < b.end)?.leads ?? false;
  // (the key says where the song's lead leads and where it only repeats; a bar the reading hands to another part,
  // handover.ts, is that part's, and is not scored against it)
  const handed = (bar: number) => (reading.lead.handovers ?? []).some((h) => bar >= h.bars[0] && bar <= h.bars[1]);
  for (const [list, want] of [[key.lead.leads, true], [key.lead.repeats, false]] as const) for (const [a, z] of list) for (let b = a; b <= z; b++) { if (handed(b)) continue; lN++; if (leadsAt(mid(b)) === want) lOk++; }
  const lead = { lane: laneOk ? 1 : 0, leads: r3(lN ? lOk / lN : 1), key: key.lead.lane, read: rl };

  // the voice's gaps
  let voice: Scores["voice"];
  if (!key.voice) voice = reading.voice.lane ? { recall: 0, precision: 0, f1: 0 } : { recall: 1, precision: 1, f1: 1 };
  else {
    const rg = reading.voice.gaps.map((g) => [g.start, g.end] as [number, number]);
    const beat = (t: number) => barLen(t) / 4;
    const kg = key.voice.gaps.map(spanT);
    const hit = kg.filter((k) => rg.reduce((a, r) => a + ov(k, r), 0) >= Math.min(0.5 * (k[1] - k[0]), 2 * beat(k[0]) - 0.05)).length;
    const sung = key.voice.sung.map(spanT);
    const long = rg.filter((r) => r[1] - r[0] >= 4 * beat(r[0]) - 0.05);
    let inGap = 0, inSung = 0;
    for (const r of long) { inGap += kg.reduce((a, k) => a + ov(k, r), 0); inSung += sung.reduce((a, s) => a + ov(s, r), 0); }
    const precision = inGap + inSung > 0 ? inGap / (inGap + inSung) : 1, recall = kg.length ? hit / kg.length : 1;
    voice = { recall: r3(recall), precision: r3(precision), f1: r3(f1(precision, recall)) };
  }

  // the untrusted spans, by time: the core must be flagged, the allowed may be
  const clip = (s: [number, number]) => [Math.max(kStart, s[0]), Math.min(kEnd, s[1])] as [number, number];
  const ru = reading.untrusted.map((u) => clip([u.start, u.end])).filter((s) => s[1] > s[0]);
  const core = key.untrusted.core.map(spanT).map(clip), allowed = [...core, ...key.untrusted.allowed.map(spanT).map(clip)];
  const union = (spans: [number, number][], with_: [number, number][]) => spans.reduce((a, s) => a + overlapUnion(s, with_), 0);
  // the false flags are weighed against the core or eight bars, whichever is longer: a key with nothing to distrust
  // would otherwise score a single doubtful bar as zero
  const coreLen = core.reduce((a, s) => a + (s[1] - s[0]), 0), rLen = ru.reduce((a, s) => a + (s[1] - s[0]), 0);
  const falseLen = rLen - union(ru, allowed);
  const uR = coreLen > 0 ? union(core, ru) / coreLen : 1, uP = Math.max(0, 1 - falseLen / Math.max(coreLen, 8 * barLen(kStart)));
  const untrusted = { precision: r3(uP), recall: r3(uR), f1: r3(f1(uP, uR)) };

  // returns: pairs of key sections that are the same music, against the reading's letters (by majority of time)
  const letterOf = (s: KeySection) => {
    const span = spanT(s.bars); const tally = new Map<string, number>();
    for (const r of reading.sections) { const o = ov(span, [r.start, r.end]); if (o > 0) tally.set(r.music, (tally.get(r.music) ?? 0) + o); }
    return [...tally.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "?";
  };
  const letters = key.sections.map(letterOf);
  let tp = 0, keySame = 0, readSame = 0, pairs = 0;
  for (let i = 0; i < key.sections.length; i++) for (let j = i + 1; j < key.sections.length; j++) {
    const a = key.sections[i].music, b = key.sections[j].music;
    if (a !== b && a[0] === b[0]) continue;
    pairs++;
    const ks = a === b, rs = letters[i] === letters[j];
    if (ks) keySame++; if (rs) readSame++; if (ks && rs) tp++;
  }
  const rP = readSame ? tp / readSame : 1, rR = keySame ? tp / keySame : 1;
  const returns = { precision: r3(rP), recall: r3(rR), f1: r3(f1(rP, rR)), pairs };

  // phrase starts (the key's sections and its named phrases), found within a bar
  const kp = [...key.sections.map((s) => s.bars[0]), ...key.phrases].map((b) => clock(b).start).filter((t) => t > kStart + 0.5);
  const rp = [...reading.phrases.map((p) => p.start), ...reading.sections.map((s) => s.start)];
  const phrases = { recall: r3(kp.length ? kp.filter((t) => rp.some((u) => Math.abs(u - t) <= barLen(t) + 0.05)).length / kp.length : 1) };

  // the signature's hits, within a beat
  let signature: Scores["signature"] = null;
  if (key.signature) {
    const kt = key.signature.hits.map(([b, beat]) => { const c = clock(b); return c.start + ((beat - 1) * (c.end - c.start)) / 4; });
    const rt = reading.signature?.hits.map((h) => h.time) ?? [];
    const near = (t: number, list: number[]) => list.some((u) => Math.abs(u - t) <= barLen(t) / 4 + 0.05);
    signature = { recall: r3(kt.length ? kt.filter((t) => near(t, rt)).length / kt.length : 1), precision: r3(rt.length ? rt.filter((t) => near(t, kt)).length / rt.length : 0) };
  }

  // the solos, by time: the key's must be read, nothing else may be (the optional spans neither way); a key with no
  // solo weighs a false one against eight bars, as the untrusted spans do
  const ks = (key.solos ?? []).map(spanT).map(clip), ko = (key.solos_optional ?? []).map(spanT).map(clip);
  const rs = reading.solos.map((s) => clip([s.start, s.end])).filter((s) => s[1] > s[0]);
  const keyLen = ks.reduce((a, s) => a + (s[1] - s[0]), 0);
  const readLen = rs.reduce((a, s) => a + (s[1] - s[0]) - overlapUnion(s, ko), 0);
  const hitLen = union(rs, ks);
  const sP = keyLen > 0 ? (readLen > 0 ? hitLen / readLen : 1) : Math.max(0, 1 - (readLen - hitLen) / (8 * barLen(kStart)));
  const sR = keyLen > 0 ? union(ks, rs) / keyLen : 1;
  const solos = { precision: r3(sP), recall: r3(sR), f1: r3(keyLen > 0 ? f1(sP, sR) : sP), key: key.solos ?? [], read: reading.solos.map((s) => s.bars) };

  const overall = (boundaries.f1 + functions.bySection + cls.score + drops.f1 + builds.f1 + holes.f1 + (lead.lane + lead.leads) / 2 + voice.f1 + untrusted.f1 + returns.f1) / 10;
  return {
    slug: key.slug,
    boundaries: { ...boundaries, precision: r3(boundaries.precision), recall: r3(boundaries.recall), f1: r3(boundaries.f1) },
    functions: { bySection: r3(functions.bySection), byBar: r3(functions.byBar), family: r3(functions.family) },
    class: cls, drops, builds, holes, lead, voice, untrusted, returns, phrases, signature, solos, overall: r3(overall),
  };
}

/** Length of s covered by the union of `spans`. */
function overlapUnion(s: [number, number], spans: [number, number][]): number {
  const cut = spans.map((x) => [Math.max(s[0], x[0]), Math.min(s[1], x[1])] as [number, number]).filter((x) => x[1] > x[0]).sort((a, b) => a[0] - b[0]);
  let tot = 0, cs = -Infinity, ce = -Infinity;
  for (const [a, z] of cut) { if (a > ce) { if (ce > cs) tot += ce - cs; cs = a; ce = z; } else ce = Math.max(ce, z); }
  if (ce > cs) tot += ce - cs;
  return tot;
}

/** The owner's notes (planner/answer-keys/owner-notes.json): map bars and the function they should read as. */
export interface OwnerNote { slug: string; bars: [number, number]; fn: SectionFn; alt?: SectionFn[]; said: string }

/** The share of each note's bars the reading gets right. */
export function scoreNotes(reading: Reading, notes: OwnerNote[]): { note: OwnerNote; right: number; read: string }[] {
  return notes.filter((n) => n.slug === reading.slug).map((note) => {
    let ok = 0; const seen = new Set<string>();
    for (let b = note.bars[0]; b <= note.bars[1]; b++) {
      const fn = reading.sections.find((s) => b >= s.bars[0] && b <= s.bars[1])?.fn;
      if (fn) seen.add(fn);
      if (fn === note.fn || (!!fn && !!note.alt?.includes(fn))) ok++;
    }
    return { note, right: Math.round((ok / (note.bars[1] - note.bars[0] + 1)) * 1000) / 1000, read: [...seen].join("/") };
  });
}
