// Section by section (planner rules, step 3 of the rebuild; the owner's defaults, 2026-11-09): the reading's function
// picks among the treatments that fit the passage; a returning passage keeps its treatment and grows; the seed breaks
// ties, and neighbouring passages never share a treatment; the nth drop gets its own treatment and identity. Layers
// ride on passages by their needs, at most two at once. The planner reads only the song: nothing here reads the answer
// keys or the hand-written sheets, and no entry is preferred because it was distilled from the same song.
import type { Ctx, Cls, Treatment, SectionFn, Song } from "../library/types.ts";
import type { Reading, ReadableMap } from "../reading/types.ts";
import { CLASSES } from "../reading/types.ts";
import { TREATMENTS, fits, unmet, nearestClass, type Placement } from "../library/index.ts";
import { handedLead } from "../library/song.ts";
import { leadBars, gapsIn, kitShare, fillsIn } from "../library/treatments/kit.ts";
import { hashKey, chance } from "../library/rng.ts";
import { musicKey, lit, type Passage } from "./passages.ts";
import { lookOf, lookSize, LEAN } from "./size.ts";

const PASSAGES = TREATMENTS.filter((t) => t.kind !== "layer");
const LAYERS = TREATMENTS.filter((t) => t.kind === "layer");

/** Where a function has no treatment at the song's class, the functions whose treatments may stand in, nearest first
 *  (a hole in a still song is a breath; a drop the class cannot carry is its chorus). */
const STAND_IN: Record<SectionFn, SectionFn[]> = {
  intro: ["breakdown", "verse"], verse: ["instrumental", "intro"], chorus: ["drop", "instrumental", "verse"], bridge: ["breakdown", "verse"],
  build: ["verse"], hole: ["break", "build"], drop: ["chorus", "instrumental"], breakdown: ["bridge", "intro", "verse"],
  break: ["hole", "breakdown", "build"], instrumental: ["verse", "chorus"], outro: ["breakdown", "intro"],
};

/** The drops' treatments in turn (section 4: a strobe or a blinder on the first, fast movement on the second, never
 *  the same twice; the last drop everything). The class decides which it carries. */
function dropTreatment(nth: number, count: number, cls: Cls, ok: (id: string) => boolean, seed: number): string[] {
  // a song's only drop is its first and its last: the seed says which it is
  if (count === 1) return roll(seed, "drop:only") < 0.5 ? ["drop.strobe", "drop.everything", "chorus.full"] : ["drop.everything", "drop.strobe", "chorus.full"];
  const last = count > 1 && nth === count - 1;
  if (last) return ["drop.everything", "drop.strobe", "chorus.full"];
  if (nth === 0) return ["drop.strobe", "drop.everything", "chorus.full"];
  // the middle drops: fast movement where the class carries it, then whatever the drops before did not wear
  return nth % 2 === 1 ? ["drop.movement", "chorus.lift", "chorus.full", "drop.strobe"] : ["drop.strobe", "chorus.full", "chorus.lift", "drop.movement"].filter(ok);
}

export interface Choice { placement: Placement; why: string }

/** The context a treatment writes a passage in (the rules' view of it; writeShow builds its own). */
export function ctxOf(song: Song, reading: Reading, map: ReadableMap, p: Passage, cls: Cls, prev?: SectionFn, next?: SectionFn): Ctx {
  return { song: { ...song, cls }, reading, map, cls, fn: p.fn, bar: p.bar, bars: p.bars, ret: p.ret, nth: p.nth, prev, next };
}

/** How well a treatment suits a passage, before the seed: one written first for this function (then second), one
 *  whose needs the passage meets more specifically (a treatment that needs the lead says more about this music), and
 *  a build by what it builds to (the riser into a drop or a hole, the pre-chorus into a sung chorus). */
function suit(t: Treatment, fn: SectionFn, next?: SectionFn): number {
  const i = t.tags.fns?.indexOf(fn) ?? -1;
  let s = (i === 0 ? 4 : i === 1 ? 2 : 1) + 0.5 * (t.tags.needs?.length ?? 0);
  if (fn === "build") s += t.id === "build.riser" ? (next === "drop" || next === "hole" ? 2 : 0) : t.id === "build.pre" ? (next === "chorus" ? 2 : 0) : 0;
  return s;
}

/** The seed's weight for a treatment on a passage of `fn`: three where it was written first for the function, two
 *  where second, one where it also serves it; a build's by what it builds to, four times (the riser into a drop or a
 *  hole, the pre-chorus into a sung chorus). Needs met are the gate, not a preference. */
function weight(t: Treatment, fn: SectionFn, next?: SectionFn): number {
  const i = t.tags.fns?.indexOf(fn) ?? -1;
  let w = i === 0 ? 3 : i === 1 ? 2 : 1;
  if (fn === "build" && ((t.id === "build.riser" && (next === "drop" || next === "hole")) || (t.id === "build.pre" && next === "chorus"))) w *= 4;
  return w;
}

/** The rules' draw for a key: the seed hashed once more first, so the seeds the owner types (7, 1234, a run of
 *  neighbours) spread as evenly as the tracks' own hashes do. */
export const roll = (seed: number, key: string): number => chance(hashKey(seed, "rules"), key);

/** One of the items, drawn by the weights at `r` in [0, 1). */
function draw<T>(items: T[], w: (x: T) => number, r: number): T | undefined {
  const ws = items.map(w), sum = ws.reduce((a, b) => a + b, 0);
  let x = r * sum;
  for (let k = 0; k < items.length; k++) { x -= ws[k]; if (x < 0) return items[k]; }
  return items[items.length - 1];
}

/** The bars a build may hold its breath for. */
export const BREATH_BARS = 4;

/** Where a treatment belongs in a song beyond its tags (what each was distilled for): the title stage opens the song
 *  and the endings close it; a drop's treatment is a drop's (its punctuation is spent on drops); the anti-drop is a
 *  climb landing on the lead alone, so it follows a build or a hole; the anthem is a long climb; the beatless opening
 *  one slow motion over eight bars at least. */
/** The dark moments: everything down to a floor, a glimmer or black. */
const DARK = new Set(["moment.breath", "break.glimmer", "moment.hole"]);

export function belongs(id: string, i: number, n: number, p: Pick<Passage, "fn" | "bars" | "level"> & { sections?: Passage["sections"] }, prev: Pick<Passage, "fn" | "level"> | undefined, song: Pick<Song, "voice">): boolean {
  // a break the music does not drop out of (it holds, or the band stops at the music's level: the reading's `holds`,
  // `stops`, reading/sections.ts HOLDS) is no dark moment (2026-11-29, 2026-12-03: Sk8er Boi's drum breaks are lit;
  // Welcome to the Black Parade's stabs as the band comes in fell to a glimmer)
  if (DARK.has(id) && !!p.sections?.length && p.sections.every(lit)) return false;
  // the strings' canopy plays the voice's melody on the high lasers: a song with a voice (Children's look had none)
  if (id === "verse.canopy") return !!song.voice;
  // a frame look re-aims every head: not for one bar (One's one-bar break between two looks outran the heads)
  if (id === "bridge.white") return p.bars >= 2;
  if (id === "intro.title") return i === 0;
  if (id === "outro.gather" || id === "outro.hit") return i === n - 1;
  if (id.startsWith("drop.")) return p.fn === "drop";
  if (id === "instrumental.red") return prev?.fn === "build" || prev?.fn === "hole";
  if (id === "climb.anthem") return p.bars >= 12;
  if (id === "intro.beatless") return i === 0 && p.bars >= 8;
  // a build holds its breath only where the music does: a few bars, quieter than the passage before it. Where it
  // climbs out of that passage (the kit coming in after a beatless opening, a riff carrying on), a breath takes down
  // a part that has just begun while nothing in the music has changed (the owner on Livin' on a Prayer, 2026-11-15:
  // "the note stabs start and then stop, but the music doesn't change, so it's abrupt and looks poorly crafted"); and
  // a breath is not held for eleven bars (Hells Bells' opening riff) or thirty (Like a Stone's long build)
  if (id === "moment.breath" && p.fn === "build") return !!prev && p.level < prev.level && p.bars <= BREATH_BARS;
  return true;
}

/** `lean`: how far a passage's fresh pick leans to the fuller looks (0..1; the rules' size, size.ts `leanOf`).
 *  `clsOf`: the class a passage is written at where it is not the song's (a passage stepped up: steps.ts). */
export function sequence(song: Song, reading: Reading, map: ReadableMap, passages: Passage[], opts: { lean?: (p: Passage) => number; clsOf?: (p: Passage) => Cls | undefined } = {}): Choice[] {
  const out: Choice[] = [];
  const byMusic = new Map<string, string>();          // music key -> the treatment it first wore
  const usedFor = new Map<SectionFn, Set<string>>();  // what each function has worn (another letter takes another)
  const drops = passages.filter((p) => p.fn === "drop").length;
  passages.forEach((p, i) => {
    const prevT = out[i - 1]?.placement.treatment;
    const stepped = opts.clsOf?.(p);
    const cls = stepped ?? song.cls;
    const ctx = ctxOf(song, reading, map, p, cls, passages[i - 1]?.fn, passages[i + 1]?.fn);
    // (the lead handed over, reading/handover.ts: the passage is there to play the part it is handed to, so it wears a
    // look that plays the lead's keys where one fits; Becoming Insane's riff at bar 49 drew the kick-and-bass strip. Not
    // a passage the song builds to, a chorus, a drop, an instrumental: it keeps its own large look and the breath into
    // it, arrival.ts, where Sandstorm's handed chorus drew the lead's smaller look and lost both)
    const handed = ["chorus", "drop", "instrumental"].includes(p.fn) ? undefined : handedLead(map, reading, p.bar, p.bars);
    const hctx: Ctx = handed ? { ...ctx, song: { ...ctx.song, lead: handed } } : ctx;
    const playsLead = (id: string): boolean => { const t = PASSAGES.find((x) => x.id === id); const look = t ? lookOf(t, hctx) : undefined; return !!look && Object.values(look.roles).some((r) => (r as { keys?: string }).keys === "lead" && (r as { level: number }).level > 0); };
    const mk = (treatment: string, why: string, over: Partial<Placement> = {}): void => {
      out.push({ placement: { treatment, fn: p.fn, bar: p.bar, bars: p.bars, ret: p.ret, nth: p.nth, ...(stepped ? { cls: stepped, stepped: true } : {}), ...over }, why });
      (usedFor.get(p.fn) ?? usedFor.set(p.fn, new Set()).get(p.fn)!).add(treatment);
      const key = musicKey(p.fn, p.music);
      if (!byMusic.has(key)) byMusic.set(key, treatment);
    };
    const fitting = PASSAGES.filter((t) => fits(t, ctx) && belongs(t.id, i, passages.length, p, passages[i - 1], song));
    const ok = (id: string) => fitting.some((t) => t.id === id);
    // the drops: each its own treatment, in turn
    if (p.fn === "drop") {
      const want = dropTreatment(p.nth, drops, cls, ok, song.seed).find((id) => ok(id) && id !== prevT);
      if (want) return mk(want, `drop ${p.nth + 1} of ${drops}`);
    }
    // the song's first passage and its last: the title stage, the ending
    if (i === 0 && p.fn === "intro") {
      const beatless = ok("intro.beatless") && kitShare(ctx) === 0 && p.bars >= 8;
      return mk(beatless ? "intro.beatless" : "intro.title", beatless ? "the opening, beatless" : "the opening: the title");
    }
    if (p.fn === "outro" && i === passages.length - 1) {
      const lastBar = reading.bars[p.bar + p.bars - 1];
      const hits = ok("outro.hit") && !!lastBar?.kit && (lastBar?.level ?? 0) >= 0.45;
      return mk(hits ? "outro.hit" : "outro.gather", hits ? "the song ends on a hit" : "the ending");
    }
    // a solo (the owner, 2026-11-10: "if we can figure out how to identify guitar solos from instrumentals and somehow
    // play something along with them"): an instrumental the reading's solos cover for half its bars and more wears the
    // lead's own treatment, its notes across the house, unless the passage before just wore it. (Until 2026-11-10 it
    // was where the lead leads for half the bars, which an instrumental's riff does too: One's machine gun and its
    // closing riff wore the solo's look and its floor stabs.)
    if (p.fn === "instrumental" && ctx.song.lead && soloShare(reading, p) >= 0.5 && ok("instrumental.lead") && prevT !== "instrumental.lead")
      return mk("instrumental.lead", "a solo");
    // a return keeps its look, grown (while it still fits here)
    const kept = byMusic.get(musicKey(p.fn, p.music));
    if (p.ret > 0 && kept && ok(kept) && (!handed || playsLead(kept) || !fitting.some((t) => playsLead(t.id)))) return mk(kept, `return ${p.ret} of ${p.music}`);
    // a hole: black, where the budget allows (the rules swap it for a glimmer where it does not: allocate())
    // the rest: the function's treatments that fit, those written for it first, another letter of the same function
    // another treatment, never the neighbour's; the seed breaks ties
    // a weighted draw by the seed (the owner on the first generated Sk8er Boi, 2026-11-09: "even with totally different
    // seeds, it keeps getting a very similar result"): those written first for the function weigh most, those that
    // also serve it less, one another letter of the function wore a third, a build by what it builds to four times
    const used = usedFor.get(p.fn) ?? new Set<string>();
    let pool = fitting.filter((t) => t.id !== prevT && t.tags.fns?.includes(p.fn));
    if (handed) { const leading = pool.filter((t) => playsLead(t.id)); if (leading.length) pool = leading; }
    // a loud passage leans to the fuller looks (size.ts): each treatment's weight times its look's size over the
    // largest in the pool, to a power that grows with the passage's level
    const lean = opts.lean?.(p) ?? 0;
    const sizes = lean > 0 ? pool.map((t) => { const look = lookOf(t, ctx); return look ? lookSize(look) : 0; }) : null;
    const largest = sizes ? Math.max(...sizes, 1e-6) : 1;
    const fuller = (t: Treatment) => (sizes ? Math.pow(Math.max(0.05, sizes[pool.indexOf(t)] / largest), LEAN * lean) : 1);
    const best = draw(pool, (t) => weight(t, p.fn, passages[i + 1]?.fn) * (used.has(t.id) ? 0.35 : 1) * fuller(t), roll(song.seed, `pick:${p.fn}:${p.music}`));
    if (best) return mk(best.id, `${p.fn}${p.ret ? ` (return ${p.ret}, new look)` : ""}${lean > 0 ? ` (loud: leaning to the fuller looks, ${lean})` : ""}${handed ? ` (the lead handed to the ${handed.lane})` : ""}`);
    // nothing written for this function at this class: a stand-in function's treatment, then the nearest class
    for (const alt of STAND_IN[p.fn]) {
      const c2 = { ...ctx, fn: alt };
      const t = [...PASSAGES.filter((x) => fits(x, c2) && x.id !== prevT && belongs(x.id, i, passages.length, { ...p, fn: alt }, passages[i - 1], song))].sort((a, b) => suit(b, alt) - suit(a, alt))[0];
      if (t) return mk(t.id, `${p.fn} as ${alt}`, { fn: alt });
    }
    const near = PASSAGES.filter((t) => t.tags.fns?.includes(p.fn) && t.id !== prevT && belongs(t.id, i, passages.length, p, passages[i - 1], song)).map((t) => ({ t, c: nearestClass(t, cls) })).filter(({ t, c }) => unmet(t, { ...ctx, cls: c, song: { ...song, cls: c } }).length === 0)
      .sort((a, b) => Math.abs(CLASSES.indexOf(a.c) - CLASSES.indexOf(cls)) - Math.abs(CLASSES.indexOf(b.c) - CLASSES.indexOf(cls)))[0];
    if (near) return mk(near.t.id, `${p.fn} at the ${near.c} class`, { cls: near.c });
    // only the neighbour's own fits: it wears it again (one look held over two passages)
    const same = fitting.find((t) => t.tags.fns?.includes(p.fn));
    if (same) return mk(same.id, `${p.fn} (the only fit: the neighbour's look held)`);
    mk("verse.columns", `${p.fn}: the plainest frame`, { cls: cls === "still" || cls === "slow" || cls === "mid" ? cls : "mid" });
  });
  return out;
}

/** The layers a passage carries, by its needs, at most two: the song's signature where it sounds, the lead note by
 *  note where it leads, the voice's gaps, the kit's hits, the voice's line, and development where the passage is long
 *  enough; the voice's line and the lead's keys never together (each wants a free mount note by note). */
export function layersFor(song: Song, reading: Reading, map: ReadableMap, pl: Placement, prev?: SectionFn, next?: SectionFn): string[] {
  const cls = pl.cls ?? song.cls;
  const handed = handedLead(map, reading, pl.bar, pl.bars);
  const ctx: Ctx = { song: { ...song, cls, ...(handed ? { lead: handed } : {}) }, reading, map, cls, fn: pl.fn, bar: pl.bar, bars: pl.bars, ret: pl.ret ?? 0, nth: pl.nth ?? 0, prev, next };
  const lb = song.lead ? leadBars(ctx) : { leads: [], repeats: [], alone: [] };
  const weights: Record<string, number> = {
    "layer.signature": 6,
    "layer.keys": 2 + 4 * (lb.leads.length / Math.max(1, pl.bars)),
    "layer.gaps": 2 + Math.min(2, gapsIn(ctx).length / 2),
    "layer.hits": 2 + Math.min(2, fillsIn(ctx).length / 2),
    "layer.voice": 2.5,
    "layer.develop": pl.bars >= 16 ? 4.5 : 2,
  };
  const ok = LAYERS.filter((l) => fits(l, ctx)).map((l) => ({ id: l.id, w: (weights[l.id] ?? 1) + roll(song.seed, `layer:${pl.bar}:${l.id}`) * 1.5 })).sort((a, b) => b.w - a.w);
  const out: string[] = [];
  for (const { id } of ok) {
    if (out.length >= 2) break;
    if ((id === "layer.voice" && out.includes("layer.keys")) || (id === "layer.keys" && out.includes("layer.voice"))) continue;
    out.push(id);
  }
  return out;
}

/** The share of a passage's bars the reading's solos cover. */
export function soloShare(reading: Reading, p: { bar: number; bars: number }): number {
  let n = 0;
  for (const s of reading.solos) n += Math.max(0, Math.min(p.bar + p.bars - 1, s.bars[1]) - Math.max(p.bar, s.bars[0]) + 1);
  return p.bars > 0 ? n / p.bars : 0;
}
