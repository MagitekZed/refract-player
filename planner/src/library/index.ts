// The show library: the catalogue (looks, programmes, formations, wall programmes, treatments), what each needs, and
// `writeShow`, the plumbing that writes a list of placed treatments into a sheet bound to a scene. Choosing and
// sequencing the placements for a whole song is step 3 (the rules); the showcase and the coverage test place them by
// hand or from the answer keys.
import type { Ctx, Treatment, Need, Cls, SectionFn, Fragment, Reading, ReadableMap, Song, RoleRef, Spend } from "./types.ts";
import { CLASSES } from "../reading/types.ts";
import { moves } from "./types.ts";
import { PASSAGES } from "./treatments/passages.ts";
import { LAYERS } from "./treatments/layers.ts";
import { kitShare, share, gapsIn, leadBars, fillsIn, pickupsIn, barsIn } from "./treatments/kit.ts";
import { LOOKS, LOOK_BY_ID } from "./looks.ts";
import { PROGRAMMES, PROGRAMME_BY_ID } from "./programmes.ts";
import { FORMATIONS } from "./formations.ts";
import { WALLS } from "./walls.ts";
import { songOf, handedLead } from "./song.ts";
import { emitSheet, LIBRARY_VERSION, type Emitted, type BandShotAsked } from "./emit.ts";
import { loadCast, type Cast } from "./cast.ts";
import type { PaletteForce } from "./palette.ts";
import { SWEEP_FNS } from "./sweeps.ts";
import { VOCAL_DESIGN_BY_ID, wearable, wearDesign } from "./vocals.ts";
import { BEAM_DESIGN_BY_ID, BEAM_DARK, wearBeams, beamsHome, beamsOut, clearBeams, lookTravel } from "./beams.ts";

export const TREATMENTS: Treatment[] = [...PASSAGES, ...LAYERS];
export const TREATMENT_BY_ID: Record<string, Treatment> = Object.fromEntries(TREATMENTS.map((t) => [t.id, t]));
export { LOOKS, LOOK_BY_ID, PROGRAMMES, PROGRAMME_BY_ID, FORMATIONS, WALLS, LIBRARY_VERSION, songOf, emitSheet, loadCast };
export type { Cast, Emitted };

/** The needs a treatment has that this passage does not meet (empty: it may be used here). */
export function unmet(t: { tags: { needs?: Need[] } }, ctx: Ctx): Need[] {
  const s = ctx.song;
  const has: Record<Need, () => boolean> = {
    kit: () => kitShare(ctx) >= 0.25,
    kick: () => s.lanes.has("kick") && share(ctx, (b) => b.kick) > 0,
    snare: () => s.lanes.has("snare"),
    hats: () => s.lanes.has("hihat"),
    toms: () => s.lanes.has("toms"),
    cymbals: () => s.lanes.has("cymbals"),
    bass: () => s.lanes.has("bass"),
    "no-kit": () => kitShare(ctx) < 0.25,
    voice: () => !!s.voice && share(ctx, (b) => b.voice === "sings") > 0,
    "voice-gaps": () => !!s.voice && gapsIn(ctx).length > 0,
    lead: () => !!s.lead,
    "lead-leads": () => !!s.lead && leadBars(ctx).leads.length > 0,
    "lead-repeats": () => !!s.lead && leadBars(ctx).repeats.length > 0,
    beatless: () => ctx.reading.untrusted.some((u) => u.reason === "beatless" && u.bars[0] <= ctx.bar + ctx.bars - 1 && u.bars[1] >= ctx.bar) || kitShare(ctx) === 0,
    signature: () => !!ctx.reading.signature?.hits.some((h) => h.bar >= ctx.bar && h.bar < ctx.bar + ctx.bars),
    fills: () => fillsIn(ctx).length > 0 || pickupsIn(ctx).length > 0,
    roll: () => barsIn(ctx).some((b) => b.roll >= 1.5),
    "next-drop": () => ctx.next === "drop",
    drop: () => ctx.reading.drops.length > 0,
    long: () => ctx.bars >= 12,
  };
  return (t.tags.needs ?? []).filter((n) => !has[n]());
}

/** Whether a treatment may write this passage: its class, its function and its needs. */
export function fits(t: Treatment, ctx: Ctx): boolean {
  return t.tags.classes.includes(ctx.cls) && (!t.tags.fns || t.tags.fns.includes(ctx.fn)) && unmet(t, ctx).length === 0;
}

/** The class nearest `cls` that the treatment allows. */
export function nearestClass(t: Treatment, cls: Cls): Cls {
  const i = CLASSES.indexOf(cls);
  return [...t.tags.classes].sort((a, b) => Math.abs(CLASSES.indexOf(a) - i) - Math.abs(CLASSES.indexOf(b) - i))[0];
}

/** A bar's length in seconds from the reading (the nominal tempo's where the reading has no such bar). */
export function barSeconds(reading: Reading, tempo: number): (bar: number) => number {
  return (b) => { const x = reading.bars[b]?.i === b ? reading.bars[b] : reading.bars.find((y) => y.i === b); return x ? x.end - x.start : (4 * 60) / Math.max(40, tempo); };
}

/** A treatment placed on a passage: its function, its bars, its return count, the nth drop or build, an optional
 *  class (a showcase playing an entry at its own class), the layers riding on it, and what it may spend of the song's
 *  dosage budget with its layers (the rules' ledger; none given, no limit). */
export interface Placement { treatment: string; fn: SectionFn; bar: number; bars: number; ret?: number; nth?: number; cls?: Cls; layers?: string[]; identity?: string; allow?: Partial<Spend>; /** how much the passage moves (Ctx.drive; the rules') */ drive?: number; /** the growth it wears at least and the gain on its looks' levels (Ctx.lift, Ctx.gain; the rules' size) */ lift?: number; gain?: number; /** it arrives out of a breath: its first look snaps in (Ctx.arrives; the rules' arrival) */ arrives?: boolean; /** a solo's layer plays the part on the lasers (Ctx.solo; the rules' solo.figures) */ solo?: boolean; /** the vocal design the passage wears in its lasers (vocals.ts; the rules' vocals.ts places them) */ vocal?: string; /** written at a class above the song's (`cls`), a step (the rules' steps.ts) */ stepped?: boolean; /** its lasers kept for a vocal design: no big laser design in it (Ctx.voiceFirst) */ voiceFirst?: boolean; /** the passage may wear a beam design on its first phrase (beams.ts `wearBeams`; the rules' beams.ts asks): the song's order of them, the next one not yet worn taken where the passage has room, `max` of them a song at the most */ beams?: { designs: string[]; max?: number } }

/** Write placed treatments into a sheet for a scene (the house by default). */
export function writeShow(map: ReadableMap, reading: Reading, placements: Placement[], opts: { seed?: number; cls?: Cls; cast?: Cast; comment?: string; bars?: [number, number]; palette?: PaletteForce; tour?: string; /** treatments beyond the library's (the rules' level moments) */ treatments?: Treatment[]; /** the crowd camera's one shot (the rules') */ crowd?: { bar: number; bars: number }; /** the rules' hand-over (Ctx.endRoom) */ endRoom?: number; /** frame each section by what carries it (EmitOptions.carriers; the rules') */ carriers?: boolean; /** the track has album art (Song.cover) */ cover?: boolean; /** a fast part as a line on one projector (Song.line) */ line?: boolean; /** the figures on top of the line (Song.figures) */ figures?: boolean; /** the motion pass's moves (Song.moves) */ moves?: import("./types.ts").MoveOpts; /** the band's shots (rules/shots.ts; EmitOptions.bandShots) */ bandShots?: BandShotAsked[]; /** the generated shows' camera turns and the wide shot's floor (EmitOptions.angles) */ angles?: boolean; /** a long hold broken (EmitOptions.holds) */ holds?: boolean; /** the bars the band drives (EmitOptions.driving) */ driving?: (bar: number) => boolean; /** a still picture travels, the caps HOLD's (EmitOptions.travel) */ travel?: boolean; /** a cutaway comes back somewhere new (EmitOptions.returns) */ returns?: boolean; /** the reveal after a drop lands (EmitOptions.reveal) */ reveal?: boolean; /** the balcony's corners (EmitOptions.corners) */ corners?: boolean } = {}): Emitted & { song: Song; fragments: Fragment[] } {
  const song = songOf(map, reading, { seed: opts.seed, cls: opts.cls, palette: opts.palette, cover: opts.cover, line: opts.line, figures: opts.figures, moves: opts.moves });
  const cast = opts.cast ?? loadCast("house");
  const sorted = [...placements].sort((a, b) => a.bar - b.bar);
  const frags: Fragment[] = [];
  let turn = 0;
  const memo: NonNullable<Ctx["memo"]> = { drops: [], lens: 0 };
  // the mounts of a vocal design the passage before wore, while nothing has taken them since
  let designed: RoleRef[] = [];
  // the passage before, with its layers (a beam design takes its rows from the end of it: beams.ts)
  let before: Fragment[] = [];
  sorted.forEach((p, i) => {
    const t = TREATMENT_BY_ID[p.treatment] ?? opts.treatments?.find((x) => x.id === p.treatment);
    if (!t) throw new Error(`no treatment "${p.treatment}"`);
    const cls = p.cls ?? song.cls;
    // what the passage and its layers may still spend: the passage writes first, its layers from what it left
    const left: Partial<Spend> | undefined = p.allow ? { ...p.allow } : undefined;
    const charge = (s: Spend) => { if (left) for (const k of Object.keys(left) as (keyof Spend)[]) left[k] = (left[k] ?? 0) - s[k]; };
    // (the lead handed over, reading/handover.ts: the passage is written with the part it is handed to)
    const handed = handedLead(map, reading, p.bar, p.bars);
    const ctx: Ctx = { song: { ...song, cls, ...(handed ? { lead: handed } : {}) }, reading, map, cls, fn: p.fn, bar: p.bar, bars: p.bars, ret: p.ret ?? 0, nth: p.nth ?? 0, prev: sorted[i - 1]?.fn, next: sorted[i + 1]?.fn, turn, memo, ...(p.identity ? { identity: p.identity } : {}), ...(left ? { allow: left } : {}), ...(opts.endRoom ? { endRoom: opts.endRoom } : {}), ...(p.drive !== undefined ? { drive: p.drive } : {}), ...(p.lift ? { lift: p.lift } : {}), ...(p.gain && p.gain !== 1 ? { gain: p.gain } : {}), ...(p.arrives ? { arrives: true } : {}), ...(p.solo ? { solo: true } : {}), ...(p.voiceFirst ? { voiceFirst: true } : {}) };
    if (SWEEP_FNS.includes(p.fn)) turn++;
    const f = t.write(ctx);
    charge(f.spend);
    frags.push(f);
    // a hold names the rows it dims and leaves every other as the passage before left it: after a vocal design that
    // would be the design's fans standing lit through a breath, so a hold takes down those of the design's mounts it
    // does not name itself (a layer's own set-up of one, merged below, still stands)
    const holds = f.sections.length > 0 && Object.values(f.looks).every((use) => LOOK_BY_ID[use.look]?.kind === "hold");
    if (designed.length) for (const use of Object.values(f.looks)) {
      const lib = LOOK_BY_ID[use.look];
      if (lib?.kind !== "hold") continue;
      const named = new Set([...Object.keys(lib.roles), ...Object.keys(use.roles ?? {})].map((ref) => ref.split(/[#:]/)[0]));
      for (const m of designed) if (!named.has(m)) use.roles = { ...(use.roles ?? {}), [m]: { level: 0 } };
    }
    if (!holds) designed = [];
    const layered: Fragment[] = [];
    const under = f.sections[0] ? f.looks[f.sections[0].look]?.look : undefined;
    // what the passage does itself, for a layer to leave alone: the roles whose level it changes inside its bars (a
    // programme or a cue on the intensity, a role it brings in later), and the roles it moves or runs a shape on
    const touched = new Set<RoleRef>(), shaped = new Set<RoleRef>(), coloured = new Set<RoleRef>();
    const note = (ref: RoleRef, action: string, params: Record<string, unknown>) => {
      if (action === "intensity" || (action === "laser" && params.intensity !== undefined)) touched.add(ref);
      if (action === "shape" || action === "aim") shaped.add(ref);
      if (action === "colour") coloured.add(ref);
    };
    for (const s of f.sections) for (const [ref, names] of Object.entries(s.programmes) as [RoleRef, string[]][]) for (const n of names) { const pr = f.programmes[n.replace(/@\d+$/, "")]; if (pr) note(ref, pr.action, pr.params); }
    for (const c of f.cues) if (Array.isArray(c.roles)) for (const ref of c.roles) note(ref, c.action, c.params);
    for (const use of Object.values(f.looks)) for (const ref of Object.keys(use.enter ?? {})) touched.add(ref as RoleRef);
    const told = { touched: [...touched], shaped: [...shaped], coloured: [...coloured], oneLook: f.sections.length === 1 };
    for (const l of p.layers ?? []) {
      const lt = TREATMENT_BY_ID[l] ?? opts.treatments?.find((x) => x.id === l);
      if (!lt) throw new Error(`no layer "${l}"`);
      const lf = lt.write({ ...ctx, under, ...told });
      charge(lf.spend);
      // a layer's notes go on the label of the section they fall in
      for (const m of lf.marks ?? []) { const s = f.sections.find((x) => m.bar >= x.bar && m.bar < x.bar + x.bars) ?? f.sections[0]; if (s) s.label += ` - ${m.text}`; }
      // a layer's set-up of a free role goes into the passage's looks, so it moves with the look's own arrival
      if (lf.lookRoles) for (const use of Object.values(f.looks)) use.roles = { ...(use.roles ?? {}), ...lf.lookRoles };
      frags.push(lf);
      layered.push(lf);
    }
    // the vocal design the passage wears takes its lasers, from the passage and from every layer on it
    const design = p.vocal ? VOCAL_DESIGN_BY_ID[p.vocal] : undefined;
    if (p.vocal && !design) throw new Error(`no vocal design "${p.vocal}"`);
    if (design && song.voice && wearable(f)) { wearDesign(f, layered, ctx, design, song.voice); designed = Object.keys(design.roles) as RoleRef[]; }
    // the beam design the passage may wear on its first phrase: the next of the song's order, where there is room
    let beams: ReturnType<typeof wearBeams> = null;
    const due = memo.beamZoom, leaving = memo.beamOut;
    if (p.beams?.designs.length && !p.vocal && (p.beams.max === undefined || (memo.beams ?? 0) < p.beams.max)) {
      const id = p.beams.designs[(memo.beams ?? 0) % p.beams.designs.length];
      const d = BEAM_DESIGN_BY_ID[id];
      if (!d) throw new Error(`no beam design "${id}"`);
      beams = wearBeams(f, layered, ctx, d, before, opts.crowd);
      if (beams) {
        memo.beams = (memo.beams ?? 0) + 1;
        const next = f.sections[0].bar + f.sections[0].bars;
        // the design has its section whole: its rows are due back at their own width with the next look (here, where
        // the passage goes on)
        if (beams.whole) { if (f.sections.length > 1) f.cues.push(beamsHome(next)); else memo.beamZoom = next; }
        if (beams.next !== undefined) memo.beamOut = beams.next;
      }
    }
    // rows a design before this passage left opened: back at their own width as this passage's look arrives (a design
    // worn here opens them itself)
    if (due !== undefined && f.sections[0] && f.sections[0].bar >= due) {
      if (!beams) f.cues.push(beamsHome(f.sections[0].bar));
      if (memo.beamZoom === due) memo.beamZoom = undefined;
    }
    // rows a design before this passage left for this passage's look to take: out before its aims leave, where that
    // is sooner than the design had them out (a design worn here has them out itself)
    if (leaving !== undefined && f.sections[0] && f.sections[0].bar >= leaving) {
      const travel = lookTravel(f.looks[f.sections[0].look]);
      if (!beams && f.sections[0].bar === leaving && travel > BEAM_DARK) {
        clearBeams(before, reading, leaving, travel + 0.5, 0);
        const out = beamsOut(reading, leaving, travel, "the beams out before the next look moves them");
        if (out) f.cues.push(out);
      }
      if (memo.beamOut === leaving) memo.beamOut = undefined;
    }
    before = [f, ...layered];
  });
  const first = sorted[0]?.bar ?? 0, last = sorted.length ? sorted[sorted.length - 1].bar + sorted[sorted.length - 1].bars - 1 : 0;
  const out = emitSheet(frags, song, cast, { leadAt: (bar, bars) => handedLead(map, reading, bar, bars), track: map.track.slug, map: `maps/${map.track.slug}.json`, bars: opts.bars ?? [first, last], comment: opts.comment, tour: opts.tour, crowd: opts.crowd, carriers: opts.carriers, bandShots: opts.bandShots, angles: opts.angles, holds: opts.holds, driving: opts.driving, travel: opts.travel, returns: opts.returns, reveal: opts.reveal, corners: opts.corners, beatsOf: (b) => reading.bars[b]?.beats ?? 4, secondsOf: barSeconds(reading, song.tempo) });
  // (the motion pass's `heard`: the rig plays each part as it is heard, rig/src/cues.ts; the sheet says so)
  if (moves(song, "heard")) (out.sheet as Record<string, unknown>).heard = true;
  // (and `slide`: the rig's SLIDE, on every mask that plays a line note by note)
  if (moves(song, "slide")) (out.sheet as Record<string, unknown>).slide = true;
  // (and `picking`: the rig plays a guitar's picked bars a note an onset, rig/src/cues.ts; the sheet says so)
  if (moves(song, "picking")) (out.sheet as Record<string, unknown>).picking = true;
  return { ...out, song, fragments: frags };
}
