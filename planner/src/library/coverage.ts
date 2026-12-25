// Coverage: can the six target sheets be said with the library? Three checks, each against the sheets as committed:
//  1. every section of every answer key (the sheet's own song map) has a treatment that may write it at the song's
//     class, preferring one distilled from that very passage; `expressTarget` writes the whole song that way (the rig's
//     test binds those six sheets on the house);
//  2. every feature of every programme and flat cue the sheets wrote (an action and the knobs that make it what it is:
//     a pulse that follows a kit lane, a laser mask that steps on a lane, a spin, a stare...) is produced by some
//     library programme or cue at some class;
//  3. every look of every sheet is cited by a library look or treatment as where it came from.
import fs from "node:fs";
import path from "node:path";
import type { Cls, SectionFn, Ctx } from "./types.ts";
import { SHEETS, SHEET_CLASS } from "./types.ts";
import { TREATMENTS, PROGRAMMES, LOOKS, FORMATIONS, WALLS, fits, songOf, type Placement } from "./index.ts";
import { loadKey, loadMap, REPO } from "../reading/keys.ts";
import { readSong } from "../reading/index.ts";
import type { ReadableMap, Reading } from "../reading/types.ts";

export interface SheetJson { map: string; grid?: unknown; looks: Record<string, unknown>; programmes: Record<string, { action: string; params: Record<string, unknown> }>; sections: { bar: number; bars: number; look: string }[]; cues: { action: string; params: Record<string, unknown>; fixtures: string[] }[] }
export const loadSheet = (slug: string): SheetJson => JSON.parse(fs.readFileSync(path.join(REPO, "rig", "cues", `target-${slug}-house.json`), "utf-8")) as SheetJson;

/** The features of one programme or cue: what it does, in the vocabulary's terms. */
export function features(action: string, p: Record<string, unknown>): string[] {
  const kitLanes = new Set(["kick", "snare", "hihat", "toms", "cymbals"]);
  const lane = (l: unknown) => (typeof l === "string" ? (kitLanes.has(l) ? "kit" : "pitched") : "grid");
  const out: string[] = [];
  switch (action) {
    case "pulse": out.push(p.channel === "fan" ? "pulse:fan" : `pulse:${lane(p.follow)}`); break;
    case "accent": out.push(p.follow ? `accent:${lane(p.follow)}` : "accent:beat"); break;
    case "shape": out.push(`shape:${p.kind}${p.kind === "sine" || p.kind === "saw" || p.kind === "triangle" ? `:${p.channel}` : ""}`); break;
    case "chase": out.push(["left-right", "right-left", "sides"].includes(String(p.order)) ? "chase:members" : "chase:pairs"); break;
    case "aim": out.push(typeof p.job === "string" && p.job.startsWith("focus:") ? "aim:focus" : p.job === "blinder" ? "aim:blinder" : "aim:job"); if (p.stagger) out.push("aim:stagger"); break;
    case "colour": out.push(p.chase ? "colour:chase" : p.rainbow ? "colour:rainbow" : "colour:hex"); break;
    case "strobe": out.push(p.level !== undefined ? "strobe:level" : "strobe:intensity"); break;
    case "intensity": out.push("intensity"); break;
    case "haze": out.push("haze"); break;
    case "wall": out.push(`wall:${p.programme ?? "level"}`); break;
    case "camera": out.push("camera"); break;
    case "laser": {
      const mask = p.mask as Record<string, unknown> | string | number | undefined;
      if (mask !== undefined && mask !== "all") out.push(typeof mask === "object" ? `laser:mask:${mask.pattern}${mask.follow ? ":follow" : ""}` : typeof mask === "number" ? "laser:mask:beam" : `laser:mask:${mask}`);
      if (typeof p.ring === "number" && p.ring > 0) out.push("laser:ring");
      if (typeof p.roll_rate === "number" && p.roll_rate > 0) out.push("laser:spin");
      if (typeof p.roll === "number" && p.roll !== 0) out.push("laser:roll");
      if (p.ripple) out.push("laser:ripple");
      if (typeof p.job === "string") out.push(p.job === "blinder" ? "laser:stare" : p.job.startsWith("focus:") ? "laser:focus" : "laser:job");
      if (p.tilt !== undefined || p.pan !== undefined) out.push("laser:lean");
      if (typeof p.blade === "number" && p.blade > 0) out.push("laser:blade");
      if (typeof p.colour_rate === "number" && p.colour_rate > 0) out.push("laser:colour-run");
      if (p.stagger) out.push("laser:stagger");
      if (p.intensity !== undefined) out.push("laser:level");
      if (p.hex !== undefined || p.colours !== undefined) out.push("laser:colour");
      if (p.spread !== undefined) out.push("laser:spread");
      break;
    }
    default: out.push(action);
  }
  return out;
}

/** Features the sheets use that the library leaves out on purpose, with the reason. */
export const LEFT_OUT: Record<string, string> = {
  "wall:chords": "the owner had the chords programme taken off Children's wall (2026-11-08)",
};

/** Everything the library can produce: its programmes at every class, its looks' formations, its walls, its flat cues. */
export function libraryFeatures(): Set<string> {
  const out = new Set<string>();
  const classes: Cls[] = ["still", "slow", "mid", "fast", "frantic"];
  for (const p of PROGRAMMES) for (const cls of classes) for (const extra of [{}, { job: "focus:air-front" as const }, { job: "blinder" as const }, { sustain: true }]) {
    const made = p.make({ cls, tempo: 120, ...extra });
    for (const f of features(made.action, made.params)) out.add(f);
  }
  for (const f of Object.values(FORMATIONS)) for (const v of f.variants) for (const x of features("laser", { ...v, ...(f.job ? { job: f.job } : {}) })) out.add(x);
  for (const k of Object.keys(WALLS)) out.add(`wall:${k === "frame" ? "mask" : k === "bars" || k === "rings" ? "geometric" : k === "roll-lead" ? "roll" : k}`);
  // the treatments' own flat cues (the layers' setups, the signature, the hole)
  for (const x of ["laser:job", "laser:level", "laser:colour", "laser:spread", "laser:mask:beam", "laser:mask:keys", "laser:mask:chase:follow", "laser:mask:fill", "laser:spin", "laser:ring", "intensity", "wall:title", "laser:mask:all", "wall:level"]) out.add(x);
  out.add("camera"); out.add("haze"); out.add("aim:blinder");
  return out;
}

/** The features of one target sheet that the library cannot produce (LEFT_OUT excepted). */
export function missingFeatures(slug: string): string[] {
  const sheet = loadSheet(slug);
  const lib = libraryFeatures();
  const need = new Set<string>();
  for (const p of Object.values(sheet.programmes ?? {})) for (const f of features(p.action, p.params ?? {})) need.add(f);
  for (const c of sheet.cues ?? []) for (const f of features(c.action, c.params ?? {})) need.add(f);
  for (const l of Object.values(sheet.looks ?? {}) as { wall?: Record<string, unknown> }[]) if (l.wall?.programme) need.add(`wall:${l.wall.programme}`);
  return [...need].filter((f) => !lib.has(f) && !LEFT_OUT[f]).sort();
}

/** The looks of a target sheet that no library look or treatment cites. */
export function uncitedLooks(slug: string): string[] {
  const sheet = loadSheet(slug);
  const cited = new Set<string>();
  for (const e of [...LOOKS, ...TREATMENTS, ...PROGRAMMES]) for (const f of e.tags.from) if (f.sheet === slug) for (const l of f.looks ?? []) cited.add(l);
  return Object.keys(sheet.looks ?? {}).filter((l) => !cited.has(l));
}

export interface Expression { slug: string; cls: Cls; map: ReadableMap; reading: Reading; placements: Placement[]; unexpressed: string[] }

/** One target song re-expressed with library treatments from its answer key: each key section on the map's bars (a
 *  sheet with its own grid is converted by time), its return count from the key's music letters, the drops and
 *  builds counted, a treatment that may write it at the song's class (one distilled from that passage first), and
 *  the layers whose needs the passage meets. */
export function expressTarget(slug: string): Expression {
  const map = loadMap(slug)!;
  const reading = readSong(map);
  const { key, clock } = loadKey(slug);
  const sheet = loadSheet(slug);
  const cls = SHEET_CLASS[slug as (typeof SHEETS)[number]];
  const song = songOf(map, reading, { cls });
  const clk = clock(map);
  const bars = map.grid.bars;
  const toMap = (kb: number, end: boolean): number => {
    if (!sheet.grid) return kb;
    const t = end ? clk(kb).end - 1e-3 : clk(kb).start + 1e-3;
    const i = bars.findIndex((b) => t >= b.start && t < b.end);
    return i >= 0 ? bars[i].i : t < bars[0].start ? bars[0].i : bars[bars.length - 1].i;
  };
  const seen = new Map<string, number>();
  const nth: Record<string, number> = {};
  const placements: Placement[] = [];
  const unexpressed: string[] = [];
  const passages = TREATMENTS.filter((t) => t.kind !== "layer");
  const layers = TREATMENTS.filter((t) => t.kind === "layer");
  // on another grid two key sections may land on one map bar: each starts after the one before it ends
  const secs: { s: (typeof key.sections)[number]; bar: number; end: number }[] = [];
  for (const s of key.sections) {
    const bar = Math.max(toMap(s.bars[0], false), (secs[secs.length - 1]?.end ?? -Infinity) + 1), end = toMap(s.bars[1], true);
    if (end >= bar) secs.push({ s, bar, end });
  }
  secs.forEach(({ s, bar, end }, i) => {
    const bars = Math.max(1, end - bar + 1);
    const ret = seen.get(s.music) ?? 0; seen.set(s.music, ret + 1);
    const n = nth[s.fn] ?? 0; nth[s.fn] = n + 1;
    const ctx: Ctx = { song, reading, map, cls, fn: s.fn as SectionFn, bar, bars, ret, nth: n, prev: secs[i - 1]?.s.fn as SectionFn, next: secs[i + 1]?.s.fn as SectionFn };
    // the treatments that may write it, those whose first function is this one first
    const ok = passages.filter((t) => fits(t, ctx)).sort((a, b) => (a.tags.fns?.[0] === s.fn ? 0 : 1) - (b.tags.fns?.[0] === s.fn ? 0 : 1));
    const overlaps = (t: (typeof ok)[number]) => t.tags.from.some((f) => f.sheet === slug && f.bars?.some(([a, b]) => a <= s.bars[1] && b >= s.bars[0]));
    const best = ok.find(overlaps) ?? ok.find((t) => t.tags.from.some((f) => f.sheet === slug)) ?? ok[0];
    if (!best) { unexpressed.push(`${s.fn} ${s.bars.join("-")} (${s.what ?? ""})`); return; }
    const under = ctx;
    placements.push({ treatment: best.id, fn: s.fn as SectionFn, bar, bars, ret, nth: n, layers: layers.filter((l) => fits(l, under)).map((l) => l.id) });
  });
  return { slug, cls, map, reading, placements, unexpressed };
}
