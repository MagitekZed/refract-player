// The lead handed over: where the voice is out and the song's lead has stopped moving (a chord or a note struck
// again and again, or nothing), while another part carries a moving line, loud among the parts, the tune is that
// part's there. The owner, 2026-11-21, of Becoming Insane's bars 50 to 55: "there's a lot going on in the melody that
// i think would be fun to capture in the show some how, that we still don't. can you see what's different about that
// part?". There the `guitar` lane, the song's lead (lead.ts reads one for the whole song), turns into one chord, A2 E3
// G4 B4, struck every beat, while a synth riff comes in in `other`: sixteenths, a low A3 under B4, E4 and G4, its stem
// 20 dB louder from bar 49. The show followed the kick alone through bars 49 to 64.
//
// The survey (70 songs, the reading's sections with the voice out, 7,731 s): the song's lead stuck and another part
// loud, busy and moving, unfollowed, 1,125 s in 34 songs, nearly all `other` (2112, Sultans of Swing, Armin van Buuren,
// Enter Sandman, Sandstorm, Yellow, Pendulum, Get Lucky, Children, Delain, Becoming Insane).
//
// Read by section (sections.ts): the voice sings in under `sung` of its bars; the lead's line plays in under `cover`
// of them or moves (a note's pitch not the one before's) on under `stuck` of its steps; and another pitched part
// plays in `cover` of them and more, at `rate` onsets a beat and more, moving on `motion` of its steps and more, its
// stem within `loud` dB of the loudest of the pitched parts' stems there. Of those the part that plays most (cover
// x rate) takes the lead; sections handed to the same part no more than `join` bars apart are one hand-over, the bars
// between with it (Becoming Insane's riff runs on under the sung bars 52 and 62).
import type { ReadableMap, ReadSection, Span } from "./types.ts";
import type { BarFacts } from "./bars.ts";
import { lanesOf, lineOf, notesOf } from "./signal.ts";

export const HANDOVER = { sung: 0.3, stuck: 0.3, cover: 0.6, rate: 1, motion: 0.5, loud: 6, bars: 2, join: 2 };
/** The parts that may take the lead, and the stem each is heard in (map.envelopes). Not the bass: a busy bass is the
 *  groove (Sandstorm's rolling one would have taken the lead for thirty bars), and the show follows it already. */
const STEMS: Record<string, string> = { guitar: "guitar", piano: "piano", other: "other" };

export interface HandOver extends Span { lane: string; why: string }

interface LineStats { cover: number; rate: number; motion: number; db: number }

function lineStats(line: readonly (readonly number[])[], facts: BarFacts[], db: number): LineStats {
  let active = 0, onsets = 0, beats = 0, moves = 0, steps = 0;
  let j = 0;
  for (const f of facts) {
    while (j < line.length && line[j][0] < f.start - 0.03) j++;
    let k = j; const ps: number[] = [];
    while (k < line.length && line[k][0] < f.end - 0.03) { ps.push(line[k][2]); k++; }
    if (ps.length >= 2) { active++; onsets += ps.length; beats += f.beats; for (let q = 1; q < ps.length; q++) { steps++; if (ps[q] !== ps[q - 1]) moves++; } }
  }
  return { cover: facts.length ? active / facts.length : 0, rate: beats ? onsets / beats : 0, motion: steps ? moves / steps : 0, db };
}

/** The sections where the lead is handed to another part (none where the song has no lead to hand over). */
export function readHandovers(map: ReadableMap, facts: BarFacts[], sections: ReadSection[], voice: ("sings" | "gap" | "none")[], lead: string | null, h: typeof HANDOVER = HANDOVER): HandOver[] {
  if (!lead) return [];
  const { pitched } = lanesOf(map);
  const cands = Object.keys(STEMS).filter((l) => l !== lead && pitched.includes(l));
  if (!cands.length) return [];
  const lines: Record<string, number[][]> = Object.fromEntries([lead, ...cands].map((l) => [l, lineOf(notesOf(map, l)) as number[][]]));
  const env = map.envelopes;
  const stemDb = (lane: string, t0: number, t1: number): number => {
    const xs = env?.db?.[STEMS[lane] ?? ""];
    if (!env || !xs?.length) return -Infinity;
    let s = 0, n = 0;
    for (let i = Math.max(0, Math.floor(t0 / env.hop_s)); i < Math.min(xs.length, Math.ceil(t1 / env.hop_s)); i++) { s += xs[i]; n++; }
    return n ? s / n : -Infinity;
  };
  const out: HandOver[] = [];
  for (const s of sections) {
    const fs = facts.filter((f) => f.i >= s.bars[0] && f.i <= s.bars[1]);
    if (fs.length < h.bars) continue;
    if (fs.filter((f) => voice[f.i] === "sings").length / fs.length >= h.sung) continue;
    const t0 = fs[0].start, t1 = fs[fs.length - 1].end;
    const mine = lineStats(lines[lead], fs, stemDb(lead, t0, t1));
    if (mine.cover >= h.stuck && mine.motion >= h.stuck) continue;
    const stats = cands.map((l) => ({ l, ...lineStats(lines[l], fs, stemDb(l, t0, t1)) }));
    const top = Math.max(...stats.map((x) => x.db).filter(Number.isFinite));
    const fit = stats.filter((x) => x.cover >= h.cover && x.rate >= h.rate && x.motion >= h.motion && Number.isFinite(x.db) && x.db >= top - h.loud);
    if (!fit.length) continue;
    const best = fit.sort((a, b) => b.cover * b.rate - a.cover * a.rate)[0];
    const why = `the lead (${lead}) ${mine.cover < h.stuck ? `plays in ${Math.round(mine.cover * 100)} % of the bars` : `moves on ${Math.round(mine.motion * 100)} % of its steps`}; ${best.l} plays in ${Math.round(best.cover * 100)} %, ${best.rate.toFixed(1)} onsets a beat, moving on ${Math.round(best.motion * 100)} %, its stem ${(best.db - top).toFixed(1)} dB from the loudest`;
    const last = out[out.length - 1];
    if (last && last.lane === best.l && s.bars[0] - last.bars[1] - 1 <= h.join) { last.bars = [last.bars[0], s.bars[1]]; last.end = s.end; continue; }
    out.push({ start: s.start, end: s.end, bars: [s.bars[0], s.bars[1]], lane: best.l, why });
  }
  return out;
}

/** The lead's bars where it is handed over, read on the part that takes it (in place): it plays there where that part
 *  has two onsets and more in the bar, alone where neither the kit nor the voice is in it, and it leads (it is the
 *  tune there: the voice is out); and the spans where the lead leads, read again. */
export function handLead(byBar: { lead: "alone" | "under" | "out"; leads: boolean }[], facts: BarFacts[], voice: ("sings" | "gap" | "none")[], handovers: HandOver[]): Span[] {
  for (const ho of handovers) for (let k = 0; k < facts.length; k++) {
    const f = facts[k];
    if (f.i < ho.bars[0] || f.i > ho.bars[1]) continue;
    const plays = (f.onsets[ho.lane] ?? 0) >= 2;
    byBar[k] = plays ? { lead: !f.kit && voice[k] !== "sings" ? "alone" : "under", leads: voice[k] !== "sings" } : { lead: "out", leads: false };
  }
  const leads: Span[] = [];
  for (let k = 0; k < facts.length; k++) {
    if (!byBar[k].leads) continue;
    let e = k; while (e + 1 < facts.length && byBar[e + 1].leads) e++;
    leads.push({ start: facts[k].start, end: facts[e].end, bars: [facts[k].i, facts[e].i] });
    k = e;
  }
  return leads;
}
