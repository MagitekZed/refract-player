// The automatic judge of the generated shows (step 3's; decision 15: "judged in two stages: automatically, the plan
// against each golden sheet; by eye, the planner's show beside the hand-written one"). The planner never reads what is
// below; the judge does, after the fact, as the verifier:
//  - each target song's generated show against its hand-written sheet, through the sheet's song map as transcribed in
//    planner/answer-keys/: where the passages start (within a bar of the sheet's sections), the drop bars, where looks
//    return (pairs of the sheet's sections that wore one look: does the generated show give them one treatment?), and
//    the dosage counted against the sheet's own ledger (SHEET_LEDGER);
//  - every analysed track generates (the rig's test plays each with no warning: rig/src/generated.test.ts, and the
//    report script there adds the count and the bench's numbers: rig/scripts/judge-generated.ts).
import type { Spend, Cls } from "../library/types.ts";
import { NO_SPEND } from "../library/types.ts";
import { loadKey, loadMap, KEYED, UNSEEN, REPO } from "../reading/keys.ts";
import type { KeySection } from "../reading/score.ts";
import { generateShow, type Generated } from "./index.ts";
import { KINDS } from "./budget.ts";
import fs from "node:fs";
import path from "node:path";

/** The six sheets' ledgers as counts (their `ledger` blocks read; budget.ts derives the per-minute rates from them):
 *  the crowd camera is `extremeCamera`, a stare into the lens `lens`, a travelling front across the rig `sweeps`. */
export const SHEET_LEDGER: Record<string, Spend> = {
  "someone-like-you": { strobes: 0, beamStrobes: 0, blinders: 0, blackouts: 0, fullLaser: 0, extremeCamera: 1, sweeps: 0, lens: 0 },
  "losing-my-religion": { strobes: 0, beamStrobes: 0, blinders: 0, blackouts: 0, fullLaser: 0, extremeCamera: 1, sweeps: 0, lens: 0 },
  children: { strobes: 2, beamStrobes: 4, blinders: 1, blackouts: 0, fullLaser: 2, extremeCamera: 1, sweeps: 4, lens: 0 },
  "sk8er-boi": { strobes: 4, beamStrobes: 6, blinders: 2, blackouts: 1, fullLaser: 2, extremeCamera: 1, sweeps: 0, lens: 0 },
  sandstorm: { strobes: 6, beamStrobes: 3, blinders: 3, blackouts: 0, fullLaser: 1, extremeCamera: 1, sweeps: 5, lens: 1 },
  "becoming-insane": { strobes: 11, beamStrobes: 4, blinders: 3, blackouts: 3, fullLaser: 4, extremeCamera: 1, sweeps: 2, lens: 2 },
};

export interface F1 { precision: number; recall: number; f1: number }
export interface SongJudge {
  slug: string;
  cls: Cls;
  seed: number;
  passages: number;
  minutes: number;
  /** the binder's report (empty: nothing left out) */
  report: number;
  budget: Spend;
  spent: Spend;
  /** against the hand-written sheet (the six target songs) */
  sheet?: {
    boundaries: F1;
    drops: F1 & { key: number[]; gen: number[] };
    returns: F1 & { pairs: number };
    ledger: Spend;
    /** spent less the sheet's, per kind */
    dosage: Spend;
    /** the crowd camera's bars, the sheet's and the generated */
    crowd: { gen: [number, number] | null };
  };
}
export interface Judgement { rules: string; when: string; songs: SongJudge[]; mean?: { boundaries: number; drops: number; returns: number } }

const f1 = (p: number, r: number) => (p + r > 0 ? (2 * p * r) / (p + r) : 0);
const r3 = (x: number) => Math.round(x * 1000) / 1000;

/** Points matched within a tolerance (each point once): precision and recall. */
function match(gen: number[], key: number[], tol: (t: number) => number): F1 {
  const used = new Set<number>();
  let hit = 0;
  for (const g of gen) { const j = key.findIndex((k, i) => !used.has(i) && Math.abs(k - g) <= tol(k)); if (j >= 0) { used.add(j); hit++; } }
  const p = gen.length ? hit / gen.length : 1, r = key.length ? hit / key.length : 1;
  return { precision: r3(p), recall: r3(r), f1: r3(gen.length || key.length ? f1(p, r) : 1) };
}

export function judgeSong(slug: string, out?: Generated): SongJudge {
  const map = loadMap(slug)!;
  out ??= generateShow(map);
  const { plan } = out;
  const bars = plan.reading.bars;
  const minutes = bars.length ? (bars[bars.length - 1].end - bars[0].start) / 60 : 0;
  const j: SongJudge = { slug, cls: plan.song.cls, seed: plan.song.seed, passages: plan.passages.length, minutes: r3(minutes), report: out.report.length, budget: plan.budget, spent: out.spend };
  if (!KEYED.includes(slug)) return j;
  const { key, clock } = loadKey(slug);
  const clk = clock(map);
  const startOf = (b: number) => bars.find((x) => x.i === b)?.start ?? clk(b).start;
  const kStart = clk(key.sections[0].bars[0]).start;
  const barLen = (t: number) => { const k = key.sections.flatMap((s) => [s.bars[0], s.bars[1]]); let best = 2; for (let n = Math.min(...k); n <= Math.max(...k); n++) { const c = clk(n); if (t >= c.start - 1e-6 && t < c.end) { best = c.end - c.start; break; } } return best; };
  // where the passages start against where the sheet's sections start (the song's own start left out)
  const genStarts = plan.placements.map((p) => startOf(p.bar)).filter((t) => t > kStart + 0.5);
  const keyStarts = key.sections.map((s) => clk(s.bars[0]).start).filter((t) => t > kStart + 0.5);
  const boundaries = match(genStarts, keyStarts, barLen);
  // the drops: the generated passages written as drops against the sheet's drop bars
  const genDrops = plan.placements.filter((p) => p.fn === "drop").map((p) => p.bar);
  const drops = { ...match(genDrops.map(startOf), key.drops.map((b) => clk(b).start), barLen), key: key.drops, gen: genDrops };
  // returns: the sheet's pairs of sections that wore one look, against one library look in the generated show (the
  // look each passage's treatment wears, by the larger part of each section's time: the three drops' treatments wear
  // one look, each its own identity); pairs of variants of one music (D and D2) are left out, as the reading's scorer
  // leaves them
  const lookAt: { a: number; z: number; look: string }[] = [];
  for (const f of out.fragments) for (const s of f.sections) lookAt.push({ a: startOf(s.bar), z: bars.find((x) => x.i === s.bar + s.bars - 1)?.end ?? startOf(s.bar), look: f.looks[s.look]?.look ?? s.look });
  const treatmentOf = (s: KeySection) => {
    const a = clk(s.bars[0]).start, z = clk(s.bars[1]).end;
    const tally = new Map<string, number>();
    for (const x of lookAt) { const o = Math.min(z, x.z) - Math.max(a, x.a); if (o > 0) tally.set(x.look, (tally.get(x.look) ?? 0) + o); }
    return [...tally.entries()].sort((x, y) => y[1] - x[1])[0]?.[0] ?? "?";
  };
  const looks = key.sections.map(treatmentOf);
  let tp = 0, keySame = 0, genSame = 0, pairs = 0;
  for (let a = 0; a < key.sections.length; a++) for (let b = a + 1; b < key.sections.length; b++) {
    const x = key.sections[a].music, y = key.sections[b].music;
    if (x !== y && x[0] === y[0]) continue;
    pairs++;
    const ks = x === y, gs = looks[a] === looks[b];
    if (ks) keySame++; if (gs) genSame++; if (ks && gs) tp++;
  }
  const rp = genSame ? tp / genSame : 1, rr = keySame ? tp / keySame : 1;
  const ledger = SHEET_LEDGER[slug] ?? { ...NO_SPEND };
  const dosage = { ...NO_SPEND };
  for (const k of KINDS) dosage[k] = out.spend[k] - ledger[k];
  j.sheet = { boundaries, drops, returns: { precision: r3(rp), recall: r3(rr), f1: r3(f1(rp, rr)), pairs }, ledger, dosage, crowd: { gen: plan.crowd ? [plan.crowd.bar, plan.crowd.bar + plan.crowd.bars - 1] : null } };
  return j;
}

export async function judgeAll(): Promise<Judgement> {
  const songs = [...KEYED, ...UNSEEN].filter((s) => fs.existsSync(path.join(REPO, "maps", `${s}.json`))).map((s) => judgeSong(s));
  const keyed = songs.filter((s) => s.sheet);
  const mean = (f: (s: SongJudge) => number) => r3(keyed.reduce((a, s) => a + f(s), 0) / Math.max(1, keyed.length));
  return { rules: "rules-0.1", when: new Date().toISOString().slice(0, 10), songs, mean: { boundaries: mean((s) => s.sheet!.boundaries.f1), drops: mean((s) => s.sheet!.drops.f1), returns: mean((s) => s.sheet!.returns.f1) } };
}

/** The judgement as a table. */
export function formatJudge(j: Judgement): string {
  const lines: string[] = [];
  const pct = (x: number) => `${Math.round(x * 100)}`.padStart(4);
  lines.push("song                  class    passages  bound  drops  returns | spent / budget (strobes, beam strobes, blinders, blackouts, full laser, crowd, sweeps, lens)");
  for (const s of j.songs) {
    const sp = KINDS.map((k) => `${s.spent[k]}/${s.budget[k]}`).join(" ");
    lines.push(`${s.slug.padEnd(22)}${s.cls.padEnd(9)}${String(s.passages).padStart(8)}  ${s.sheet ? `${pct(s.sheet.boundaries.f1)}   ${pct(s.sheet.drops.f1)}    ${pct(s.sheet.returns.f1)}` : "    -      -       -"}   | ${sp}`);
    if (s.sheet) lines.push(`${"".padEnd(40)}the sheet's ledger: ${KINDS.map((k) => s.sheet!.ledger[k]).join(" ")}   drops: sheet ${s.sheet.drops.key.join(",") || "none"}, generated ${s.sheet.drops.gen.join(",") || "none"}   crowd ${s.sheet.crowd.gen?.join("-") ?? "none"}`);
  }
  if (j.mean) lines.push(`mean over the six: boundaries ${pct(j.mean.boundaries)}, drops ${pct(j.mean.drops)}, returns ${pct(j.mean.returns)}`);
  return lines.join("\n");
}
