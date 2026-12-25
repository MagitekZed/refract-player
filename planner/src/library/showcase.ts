// The showcase: a reel that plays the library's treatments one after another over a song, for the owner to judge the
// library by eye. It walks the song's reading section by section and gives each the next treatment not yet shown that
// may write it (its function, its needs), at the song's class when the treatment allows it and otherwise at the
// treatment's nearest class, with every layer whose needs the passage meets. It is not a show: no rules choose for
// taste, a treatment is shown once where it can be, and the sheet carries no show_version (the picker is for shows).
// The rig's transport names each section's treatment as it plays.
import type { Ctx, Cls, Treatment } from "./types.ts";
import type { Reading, ReadableMap } from "../reading/types.ts";
import { TREATMENTS, TREATMENT_BY_ID, fits, songOf, writeShow, emitSheet, loadCast, barSeconds, type Placement } from "./index.ts";
import { Frag } from "./treatments/kit.ts";
import { placeSweep, placeDesign, laserMotion } from "./treatments/passages.ts";
import { SWEEPS } from "./sweeps.ts";
import { DROPS } from "./drops.ts";
import { DESIGNS, DOWN_DESIGNS } from "./designs.ts";
import { VOCAL_DESIGNS, wearDesign } from "./vocals.ts";
import { BEAM_DESIGNS, BEAM_POSES, beamTag, designRoles, placeBeams, poseRoles, rigPose } from "./beams.ts";
import { LOOK_BY_ID } from "./looks.ts";
import type { Fragment, RoleLook, RoleRef } from "./types.ts";
import { expressTarget } from "./coverage.ts";
import { CLASSES } from "../reading/types.ts";
import type { Family } from "./palette.ts";

export function reel(map: ReadableMap, reading: Reading, seed?: number): { placements: Placement[]; shown: string[]; unshown: string[] } {
  const song = songOf(map, reading, { seed });
  const shown = new Set<string>();
  const nth: Record<string, number> = {};
  const passages = TREATMENTS.filter((t) => t.kind !== "layer");
  const layers = TREATMENTS.filter((t) => t.kind === "layer");
  const placements: Placement[] = [];
  const sections = reading.sections.map((s, i) => ({ ...s, fn: i === reading.sections.length - 1 && !reading.sections.some((x) => x.fn === "outro") ? ("outro" as const) : s.fn }));
  sections.forEach((s, i) => {
    const n = nth[s.fn] ?? 0; nth[s.fn] = n + 1;
    const base: Ctx = { song, reading, map, cls: song.cls, fn: s.fn, bar: s.bars[0], bars: s.bars[1] - s.bars[0] + 1, ret: s.ret, nth: n, prev: sections[i - 1]?.fn, next: sections[i + 1]?.fn };
    const at = (t: Treatment, cls: Cls): Ctx => ({ ...base, cls, song: { ...song, cls } });
    // the treatments for this function: those it is the first function of before the others, the rarer (more needs)
    // before the plainer, so the reel shows what only this passage can show
    const rank = (t: Treatment) => (t.tags.fns?.[0] === s.fn ? 0 : 10) - (t.tags.needs?.length ?? 0);
    const mine = passages.filter((t) => t.tags.fns?.includes(s.fn)).sort((a, b) => rank(a) - rank(b));
    // the class the passage sounds like: one quieter on the song's quietest passages (tried first there), one louder on
    // its loudest (tried after the song's own), so an entry the song's class cannot show plays where it belongs
    const ci = CLASSES.indexOf(song.cls);
    const quieter = s.level <= 0.35 && ci > 0 ? CLASSES[ci - 1] : null;
    const louder = s.level >= 0.8 && ci < CLASSES.length - 1 ? CLASSES[ci + 1] : null;
    const order: Cls[] = [...(quieter ? [quieter] : []), song.cls, ...(louder ? [louder] : [])];
    let pick: Treatment | undefined;
    let cls: Cls = song.cls;
    for (const c of order) { pick = mine.find((t) => !shown.has(t.id) && t.tags.classes.includes(c) && fits(t, at(t, c))); if (pick) { cls = c; break; } }
    if (!pick) pick = mine.find((t) => fits(t, base));
    if (!pick) return;
    shown.add(pick.id);
    const ctx = at(pick, cls);
    const ls = layers.filter((l) => fits(l, ctx)).map((l) => l.id);
    for (const l of ls) shown.add(l);
    placements.push({ treatment: pick.id, fn: s.fn, bar: base.bar, bars: base.bars, ret: s.ret, nth: n, cls, layers: ls });
  });
  return { placements, shown: [...shown], unshown: TREATMENTS.map((t) => t.id).filter((id) => !shown.has(id)) };
}

/** The palette a showcase wears where the owner picked one: Amaranth's tags read as metal (the blood family), which
 *  the owner found acceptable, but of four families rendered side by side the deep blue, lilac and aqua was the
 *  favourite (2026-11-09). A showcase only; the tags still decide a song's family. */
export const SHOWCASE_PALETTE: Record<string, { family: Family }> = { amaranth: { family: "dream" } };

/** The showcase sheet for a song: the reel written on the house. */
export function showcaseSheet(map: ReadableMap, reading: Reading, seed?: number, palette?: { family?: Family; way?: number }) {
  palette ??= SHOWCASE_PALETTE[map.track.slug];
  const r = reel(map, reading, seed);
  const first = r.placements[0]?.bar ?? 0;
  const out = writeShow(map, reading, r.placements, {
    seed, palette, tour: "Library: the reel",
    comment: `The show library's showcase (planner/src/library, the planner rebuild's step 2): the library's treatments one after another over ${map.track.title ?? map.track.slug}, section by section of the song's reading, each the next treatment not yet shown that may write it, with the layers whose needs it meets. Not a show: nothing here is chosen for taste, and it carries no show_version. The transport names each section's treatment. Shown: ${r.shown.join(", ")}. Not shown on this song: ${r.unshown.join(", ") || "none"}.`,
    bars: [Math.min(first, 0), r.placements.length ? r.placements[r.placements.length - 1].bar + r.placements[r.placements.length - 1].bars - 1 : 0],
  });
  return { ...out, reel: r };
}

/** The sweep tour: every sweep of the library over eight bars of the song from its first chorus on, each landing twice
 *  (its own way on the section's third bar, the other way round on its seventh), on a lit rig with every laser mount
 *  but the side walls' in (the owner found those chaotic, 2026-11-09) and stepping a beam on the kick between them. A sweep the song's class does not carry plays at its own. For the
 *  owner to judge each sweep by eye: not a show, and no show_version. */
export function sweepTourSheet(map: ReadableMap, reading: Reading, seed?: number, palette?: { family?: Family; way?: number }) {
  palette ??= SHOWCASE_PALETTE[map.track.slug];
  const song = songOf(map, reading, { seed, palette });
  const start = reading.sections.find((s) => s.fn === "chorus" || s.fn === "drop")?.bars[0] ?? 0;
  const lastBar = reading.bars.length - 1;
  const frags = [];
  const shown: string[] = [];
  for (const w of SWEEPS) {
    const bar = start + shown.length * 8;
    if (bar + 7 > lastBar) break;
    const cls: Cls = w.classes.includes(song.cls) ? song.cls : w.classes[0];
    const ctx: Ctx = { song: { ...song, cls }, reading, map, cls, fn: "drop", bar, bars: 8, ret: 1, nth: shown.length };
    const b = new Frag(ctx, `sweep.${w.id}`).wear("drop", bar, 8, 1, { roles: { "rear-lasers": { level: 0.4, job: "at-stage", formation: ["fan"], slots: ["secondary"] } } });
    b.on(["frame", "pipes"], "kick-pump");
    const pool = b.lasers().lit;
    const step = (r: (typeof pool)[number], k: number) => { b.on(r, "beam-step", { order: k ? "inside-out" : "outside-in", width: 1 }, k); };
    for (const r of pool) step(r, 0);
    // (a sweep that needs two bars' run-up lands a bar later, so its wind-up is not on the section's first bar)
    placeSweep(b, ctx, w, pool, w.lead + 1, false, step);
    placeSweep(b, ctx, w, pool, 6, true);
    frags.push(b.done());
    shown.push(w.id);
  }
  const out = emitSheet(frags, song, loadCast("house"), {
    track: map.track.slug, map: `maps/${map.track.slug}.json`, bars: [start, start + shown.length * 8 - 1], beatsOf: (i) => reading.bars[i]?.beats ?? 4, secondsOf: barSeconds(reading, song.tempo), tour: "Library: sweeps",
    comment: `The show library's sweep tour (planner/src/library/sweeps.ts): the big laser motions one after another over ${map.track.title ?? map.track.slug}, eight bars each from bar ${start}, landing on the section's third bar and, the other way round, on its seventh. Not a show: it carries no show_version. The transport names each sweep. Shown: ${shown.join(", ")}.`,
  });
  return { ...out, song, shown };
}

/** The drop tour: every drop identity of the library (drops.ts) over eight bars of the song from its first chorus,
 *  each written by the first drop's treatment with that identity asked for. An identity the song's class does not
 *  carry plays at its own. For the owner to judge each by eye: not a show, and no show_version. */
export function dropTourSheet(map: ReadableMap, reading: Reading, seed?: number, palette?: { family?: Family; way?: number }) {
  palette ??= SHOWCASE_PALETTE[map.track.slug];
  const song = songOf(map, reading, { seed, palette });
  const start = reading.sections.find((s) => s.fn === "chorus" || s.fn === "drop")?.bars[0] ?? 0;
  const lastBar = reading.bars.length - 1;
  const placements: Placement[] = [];
  for (const d of DROPS.filter((x) => !x.late)) {
    const bar = start + placements.length * 8;
    if (bar + 7 > lastBar) break;
    placements.push({ treatment: "drop.strobe", fn: "drop", bar, bars: 8, ret: 1, nth: placements.length, cls: d.classes.includes(song.cls) ? song.cls : d.classes[0], identity: d.id });
  }
  const shown = placements.map((p) => p.identity!);
  const out = writeShow(map, reading, placements, {
    seed, palette, bars: [start, start + placements.length * 8 - 1], tour: "Library: drops",
    comment: `The show library's drop tour (planner/src/library/drops.ts): the drop identities one after another over ${map.track.title ?? map.track.slug}, eight bars each from bar ${start}, each written by the first drop's treatment. Not a show: it carries no show_version. The transport names each identity. Shown: ${shown.join(", ")}.`,
  });
  return { ...out, shown };
}

/** The emitters tour (the owner, 2026-11-10: laser emitters on the centre truss and the side pillars, and big designs
 *  beyond the spinning top fans): over eight bars each from the song's first chorus, the new mounts on their own (the
 *  centre truss's row straight ahead over the crowd, the pillars' upright gate across the stage, moving as a driven
 *  verse moves its lasers), then each big design taking the middle phrase of a lit chorus (the look's own lasers stepping
 *  back for it and coming back after), then the drop made on them (`crossfire`). Framed by what carries each section
 *  (the generated shows' camera). For the owner to judge by eye: not a show, and no show_version. */
export function emittersTourSheet(map: ReadableMap, reading: Reading, seed?: number, palette?: { family?: Family; way?: number }) {
  palette ??= SHOWCASE_PALETTE[map.track.slug];
  const song = songOf(map, reading, { seed, palette });
  const start = reading.sections.find((s) => s.fn === "chorus" || s.fn === "drop")?.bars[0] ?? 0;
  const cls: Cls = DESIGNS[0].classes.includes(song.cls) ? song.cls : "fast";
  const frags: Fragment[] = [];
  const shown: string[] = [];
  const ctxAt = (bar: number, fn: Ctx["fn"], drive?: number): Ctx => ({ song: { ...song, cls }, reading, map, cls, fn, bar, bars: 8, ret: 1, nth: 0, ...(drive !== undefined ? { drive } : {}) });
  let bar = start;
  // the new mounts on their own: everything else dark but the frame, moving as a driven verse moves its lasers
  {
    const ctx = ctxAt(bar, "verse", 0.65);
    const dark: Partial<Record<RoleRef, Partial<RoleLook>>> = { "stage-lasers": { level: 0 }, "high-lasers": { level: 0 }, "house-lasers": { level: 0 }, "deck-lasers": { level: 0 }, "bar-lasers": { level: 0 }, "rear-lasers": { level: 0 } };
    const b = new Frag(ctx, "emitters").wear("drop", bar, 8, 1, { roles: { ...dark, "centre-lasers": { level: 0.7, job: "over-crowd", formation: ["fan"], slots: ["white", "secondary"] }, "pillar-lasers": { level: 0.8, job: "cross-room", formation: ["gate"], slots: ["primary", "white"] } } });
    b.on(["frame", "pipes"], "kick-pump");
    laserMotion(b, ctx);
    frags.push(b.done());
    shown.push("emitters");
    bar += 8;
  }
  // each design on a lit chorus, taking its middle phrase
  for (const d of DESIGNS) {
    if (bar + 7 > reading.bars.length - 1) break;
    const ctx = ctxAt(bar, "chorus");
    const b = new Frag(ctx, `design.${d.id}`).wear("drop", bar, 8, 1);
    b.on(["frame", "pipes"], "kick-pump");
    const lit = b.lasers().lit;
    for (const r of lit) b.on(r, "beam-step", { order: "outside-in", width: 1 });
    placeDesign(b, ctx, d, 2, lit, false);
    for (const r of lit) b.on(r, "beam-step", { order: "inside-out", width: 1 }, 6);
    frags.push(b.done());
    shown.push(d.id);
    bar += 8;
  }
  // the drop made on the new mounts
  if (bar + 7 <= reading.bars.length - 1) {
    frags.push(TREATMENT_BY_ID["drop.strobe"].write({ ...ctxAt(bar, "drop"), identity: "crossfire" }));
    shown.push("crossfire");
    bar += 8;
  }
  const out = emitSheet(frags, song, loadCast("house"), {
    track: map.track.slug, map: `maps/${map.track.slug}.json`, bars: [start, bar - 1], beatsOf: (i) => reading.bars[i]?.beats ?? 4, secondsOf: barSeconds(reading, song.tempo), tour: "Library: emitters and designs", carriers: true,
    comment: `The new laser emitters and the big designs (the owner, 2026-11-10: lasers on the centre truss and the side pillars, and big top-truss patterns beyond the spinning fans; planner/src/library/designs.ts) over ${map.track.title ?? map.track.slug}, eight bars each from bar ${start}: the centre truss's row and the pillars on their own, then each design taking a lit chorus's middle phrase, then the drop made on them. Not a show: it carries no show_version. The transport names each. Shown: ${shown.join(", ")}.`,
  });
  return { ...out, song, shown };
}

/** The centre row pointing down (the owner on the emitters tour, 2026-11-11: "i didn't see the center truss lasers
 *  pointing down very often, which could add more of another dimension"): over eight bars each from the song's first
 *  chorus, the row on its own (everything else dark but the frame) brought down onto the deck in front of the band and
 *  then onto the middle of the house, as the rules' hand-over brings it in (a turn, then a nod; a nod, then a turn); the
 *  two down designs on a lit chorus's middle phrase, each both ways round (the look's own lasers stepping back for it and
 *  coming back after); and a build the rules drive, the row rising from the deck through the crowd to over the heads.
 *  Framed as the generated shows are. For the owner to judge by eye: not a show, and no show_version. */
export function centreDownTourSheet(map: ReadableMap, reading: Reading, seed?: number, palette?: { family?: Family; way?: number }) {
  palette ??= SHOWCASE_PALETTE[map.track.slug];
  const song = songOf(map, reading, { seed, palette });
  const start = reading.sections.find((s) => s.fn === "chorus" || s.fn === "drop")?.bars[0] ?? 0;
  const cls: Cls = DOWN_DESIGNS[0].classes.includes(song.cls) ? song.cls : "fast";
  const frags: Fragment[] = [];
  const shown: string[] = [];
  const ctxAt = (bar: number, fn: Ctx["fn"], drive?: number): Ctx => ({ song: { ...song, cls }, reading, map, cls, fn, bar, bars: 8, ret: 1, nth: 0, ...(drive !== undefined ? { drive } : {}) });
  const room = (bar: number) => bar + 7 <= reading.bars.length - 1;
  let bar = start;
  // the row on its own, down onto the deck and onto the house, moving as the hand-over moves it
  const dark: Partial<Record<RoleRef, Partial<RoleLook>>> = { "stage-lasers": { level: 0 }, "high-lasers": { level: 0 }, "house-lasers": { level: 0 }, "deck-lasers": { level: 0 }, "bar-lasers": { level: 0 }, "rear-lasers": { level: 0 } };
  for (const [job, motions] of [["at-stage", ["fan-turn", "fan-nod"]], ["floor", ["fan-nod", "fan-turn"]]] as const) {
    if (!room(bar)) break;
    const ctx = ctxAt(bar, "verse", 0.65);
    const b = new Frag(ctx, `centre.${job === "floor" ? "house" : "deck"}`).wear("drop", bar, 8, 1, { roles: { ...dark, "centre-lasers": { level: 0.6, job, formation: ["fan"], slots: ["primary", "secondary"] } } });
    b.on(["frame", "pipes"], "kick-pump");
    motions.forEach((m, i) => {
      if (m === "fan-turn") b.on("centre-lasers", "fan-turn", { beat: 2, value: (i ? -1 : 1) * 36 }, i * 4);
      else { b.on("centre-lasers", "fan-calm", { beat: 2 }, i * 4); b.on("centre-lasers", "fan-nod", { beat: 2, duration: 16 }, i * 4); }
    });
    b.tag(job === "floor" ? "the centre row down onto the house (the hand-over, driven hard)" : "the centre row down onto the deck (the hand-over, driven gently)");
    frags.push(b.done());
    shown.push(job === "floor" ? "house" : "deck");
    bar += 8;
  }
  // each down design on a lit chorus, taking its middle phrase, both ways round
  for (const d of DOWN_DESIGNS) for (const back of [false, true]) {
    if (!room(bar)) break;
    const ctx = ctxAt(bar, "chorus");
    const b = new Frag(ctx, `design.${d.id}`).wear("drop", bar, 8, 1);
    b.on(["frame", "pipes"], "kick-pump");
    const lit = b.lasers().lit;
    for (const r of lit) b.on(r, "beam-step", { order: "outside-in", width: 1 });
    placeDesign(b, ctx, d, 2, lit, back);
    for (const r of lit) b.on(r, "beam-step", { order: "inside-out", width: 1 }, 6);
    frags.push(b.done());
    shown.push(`${d.id}${back ? " back" : ""}`);
    bar += 8;
  }
  // a build the rules drive: the row rising from the deck to over the heads, landing on the last bar
  if (room(bar)) {
    frags.push(TREATMENT_BY_ID["build.riser"].write({ ...ctxAt(bar, "build", 0.7), next: "drop" }));
    shown.push("build rise");
    bar += 8;
  }
  const out = emitSheet(frags, song, loadCast("house"), {
    track: map.track.slug, map: `maps/${map.track.slug}.json`, bars: [start, bar - 1], beatsOf: (i) => reading.bars[i]?.beats ?? 4, secondsOf: barSeconds(reading, song.tempo), tour: "Library: the centre row down", carriers: true,
    comment: `The centre truss's row pointing down (the owner, 2026-11-11, on the emitters tour: the centre row was rarely seen pointing down; planner/src/library/designs.ts DOWN_DESIGNS and the rules' hand-over) over ${map.track.title ?? map.track.slug}, eight bars each from bar ${start}: the row on its own onto the deck and onto the house, the down designs on a lit chorus's middle phrase both ways round, and a driven build rising from the deck. Not a show: it carries no show_version. The transport names each. Shown: ${shown.join(", ")}.`,
  });
  return { ...out, song, shown };
}

/** The bars each item of the vocal tour runs: long enough for several phrases of a ballad. */
export const VOCAL_TOUR_BARS = 16;

/** The vocal tour (the owner, 2026-11-15: "on slow songs with heavy vocals, we should sometimes have a robust design in
 *  the lasers or something, that follows along with the vocals more than the wave or stabs now"): over sixteen bars each
 *  from the song's first chorus, first the voice as it is drawn today (the quiet chorus's look with the voice's melody
 *  a beam a note on one spare mount: the stabs), then each vocal design (vocals.ts) on the same look with the rest of
 *  the lasers dark, written from the voice's own notes and breaths in those bars. Framed by what carries each section.
 *  For the owner to judge by eye: not a show, and no show_version. */
export function vocalTourSheet(map: ReadableMap, reading: Reading, seed?: number, palette?: { family?: Family; way?: number }) {
  palette ??= SHOWCASE_PALETTE[map.track.slug];
  const song = songOf(map, reading, { seed, palette });
  if (!song.voice) throw new Error(`${map.track.slug} has no voice to follow`);
  const voice = song.voice;
  const start = reading.sections.find((s) => s.fn === "chorus")?.bars[0] ?? reading.sections.find((s) => s.fn === "verse")?.bars[0] ?? 0;
  // (the designs are the quiet classes'; a busier song is shown them as a slow one)
  const cls: Cls = VOCAL_DESIGNS[0].classes.includes(song.cls) ? song.cls : "slow";
  const frags: Fragment[] = [];
  const shown: string[] = [];
  const n = VOCAL_TOUR_BARS;
  const ctxAt = (bar: number): Ctx => ({ song: { ...song, cls }, reading, map, cls, fn: "chorus", bar, bars: n, ret: 1, nth: 0 });
  const room = (bar: number) => bar + n - 1 <= reading.bars.length - 1;
  let bar = start;
  // today: the look's own lasers, and the voice a beam a note on one spare mount high over the house
  if (room(bar)) {
    const b = new Frag(ctxAt(bar), "vocal.today").wear("bloom", bar, n, 1, { roles: { "high-lasers": { level: 0.18, job: "over-crowd", formation: ["keyboard"], slots: ["warm"], keys: "voice" } } });
    b.tag("the voice today: a beam a note on one spare mount (the stabs), the look's own lasers under it");
    frags.push(b.done());
    shown.push("today");
    bar += n;
  }
  for (const d of VOCAL_DESIGNS) {
    if (!room(bar)) break;
    const ctx = ctxAt(bar);
    // (the design takes the look's lasers, as it does in a generated show: vocals.ts `wearDesign`)
    const f = new Frag(ctx, `vocal.${d.id}`).wear("bloom", bar, n, 1).done();
    wearDesign(f, [], ctx, d, voice);
    frags.push(f);
    shown.push(d.id);
    bar += n;
  }
  const out = emitSheet(frags, song, loadCast("house"), {
    track: map.track.slug, map: `maps/${map.track.slug}.json`, bars: [start, bar - 1], beatsOf: (i) => reading.bars[i]?.beats ?? 4, secondsOf: barSeconds(reading, song.tempo), tour: "Library: vocal designs", carriers: true,
    comment: `Vocal designs (the owner, 2026-11-15: a robust design in the lasers that follows the vocals more than the wave or the stabs; planner/src/library/vocals.ts) over ${map.track.title ?? map.track.slug}, ${n} bars each from bar ${start}: the voice as it is drawn today, then each design on the same look, the rest of the lasers dark, written from the voice's notes and breaths in those bars. Not a show: it carries no show_version. The transport names each. Shown: ${shown.join(", ")}.`,
  });
  return { ...out, song, shown };
}

/** The bars each design of the beam tour runs, and its walk through the poses (two bars a pose). */
export const BEAM_TOUR_BARS = 8;
export const BEAM_POSE_BARS = 2;

/** The beam tour (the owner, 2026-11-15, on the proposal of new aims and six designs for the house's sixteen shafts:
 *  "Yes, build the tour"): from the song's first chorus, eight bars of the beams as the shows have them (the stage
 *  row to the sky, the house row across the room, the spots' shapes waving them); then a walk through the poses, a new
 *  one every two bars arriving on the downbeat (beams.ts `BEAM_POSES`); then each design for eight bars (`BEAM_DESIGNS`).
 *  Everything else is taken down so the shafts are the picture: the room's darkest driven look (the frame's columns on
 *  the deck, a wash on the band, both dim), its lasers and its legs dark, seen from the wide shot (the house trusses are out of every
 *  other frame), at no growth, so a pose is shown as it is written. For the owner to judge by eye: not a show, no
 *  show_version, and nothing here is in a generated show. */
export function beamTourSheet(map: ReadableMap, reading: Reading, seed?: number, palette?: { family?: Family; way?: number }) {
  palette ??= SHOWCASE_PALETTE[map.track.slug];
  const song = songOf(map, reading, { seed, palette });
  const cls: Cls = song.cls === "mid" || song.cls === "fast" || song.cls === "frantic" ? song.cls : "mid";
  const n = BEAM_TOUR_BARS, walk = BEAM_POSE_BARS * BEAM_POSES.length;
  const total = n + walk + n * BEAM_DESIGNS.length;
  const last = reading.bars.length - 1;
  const chorus = reading.sections.find((s) => s.fn === "chorus" || s.fn === "drop")?.bars[0] ?? 0;
  const start = Math.max(0, Math.min(chorus, last - total + 1));
  const frags: Fragment[] = [];
  const shown: string[] = [];
  const missed: string[] = [];
  const ctxAt = (bar: number, bars = n): Ctx => ({ song: { ...song, cls }, reading, map, cls, fn: "chorus", bar, bars, ret: 1, nth: 0 });
  const room = (bar: number, bars = n) => bar + bars - 1 <= last;
  // (the look's own columns of light on the deck are taken down too: beside them a white column of the beams is lost)
  const quiet: Partial<Record<RoleRef, Partial<RoleLook>>> = { legs: { level: 0 }, "deck-lasers": { level: 0 }, "stage-lasers": { level: 0 }, frame: { level: 0.3 }, wash: { level: 0.3 } };
  const wide = { preset: "wide" as const };
  let bar = start;
  // today: where the shows have the beams, moved as the shows move them
  if (room(bar)) {
    const ctx = ctxAt(bar);
    // (the two rows as the drop's look writes them: its levels, its aims, the class's own beam)
    const drop = LOOK_BY_ID.drop.roles;
    const b = new Frag(ctx, "beams.today").wear("strip", bar, n, 0, { roles: { ...quiet, shafts: { ...drop.shafts }, "house-shafts": { ...drop["house-shafts"] } }, camera: wide });
    b.on("frame", "kick-pump");
    b.on("shafts", "tilt-wave").on("shafts", "circle", {}, 4).on("house-shafts", "pan-wave").on("house-shafts", "tilt-wave", {}, 4);
    if (song.lanes.has("snare")) b.on("shafts", "snare-hits");
    b.tag("the beams today: the stage row to the sky, the house row across the room, the spots' shapes waving them");
    frags.push(b.done());
    shown.push("today");
    bar += n;
  }
  // the poses: a new one every two bars, each row arriving on the downbeat over the two beats before it
  if (room(bar, walk)) {
    const ctx = ctxAt(bar, walk);
    const level = { shafts: 0.75, house: 0.6 };
    const b = new Frag(ctx, "beams.poses").wear("strip", bar, walk, 0, { roles: { ...quiet, ...poseRoles(BEAM_POSES[0], level) }, camera: wide });
    b.on("frame", "kick-pump").on(["shafts", "house-shafts"], "kick-soft");
    b.mark(bar, `pose ${BEAM_POSES[0].id}: ${BEAM_POSES[0].label}`);
    BEAM_POSES.slice(1).forEach((p, i) => {
      const k = BEAM_POSE_BARS * (i + 1);
      b.on("shafts", "aim-pose", { pose: rigPose(p.shafts), beats: 2 }, k);
      if (!b.placed) missed.push(`pose ${p.id}: the stage row`);
      if (p.house) { b.on("house-shafts", "aim-pose", { pose: rigPose(p.house), beats: 2 }, k); if (!b.placed) missed.push(`pose ${p.id}: the house row`); }
      else b.on("house-shafts", "out", { beats: 2 }, k);
      b.mark(bar + k, `pose ${p.id}: ${p.label}`);
    });
    b.tag(`the poses, ${BEAM_POSE_BARS} bars each: ${BEAM_POSES.map((p) => p.id).join(", ")}`);
    frags.push(b.done());
    shown.push("poses");
    bar += walk;
  }
  for (const d of BEAM_DESIGNS) {
    if (!room(bar)) break;
    const ctx = ctxAt(bar);
    const b = new Frag(ctx, `beams.${d.id}`).wear("strip", bar, n, 0, { roles: { ...quiet, ...designRoles(d) }, camera: wide });
    b.on("frame", "kick-pump");
    missed.push(...placeBeams(b, ctx, d));
    b.tag(beamTag(d, bar));
    frags.push(b.done());
    shown.push(d.id);
    bar += n;
  }
  const out = emitSheet(frags, song, loadCast("house"), {
    track: map.track.slug, map: `maps/${map.track.slug}.json`, bars: [start, bar - 1], beatsOf: (i) => reading.bars[i]?.beats ?? 4, secondsOf: barSeconds(reading, song.tempo), tour: "Library: beam aims and designs",
    comment: `The beams' aims and designs (the owner, 2026-11-15: "Yes, build the tour"; planner/src/library/beams.ts) over ${map.track.title ?? map.track.slug} from bar ${start}: ${n} bars of the beams as the shows have them, a walk through the poses (${BEAM_POSE_BARS} bars each: ${BEAM_POSES.map((p) => p.id).join(", ")}), then each design for ${n} bars (${BEAM_DESIGNS.map((d) => d.id).join(", ")}). Everything else is taken down so the shafts are the picture, from the wide shot. Not a show: the library's tour, for judging by eye.`,
  });
  return { ...out, song, shown, missed };
}

/** The development tour: a stretch of long passages of a target song (Children's two verses and its long chorus, bars
 *  36 to 98), written from its answer key with every layer that fits, so the development inside a passage can be judged
 *  by eye where the passages are long enough to have one: the trades, the entries and the features, each named in the
 *  transport at its bar. Not a show: no show_version. */
export function developTourSheet(slug = "children", range: [number, number] = [36, 98]) {
  const e = expressTarget(slug);
  const placements = e.placements.filter((p) => p.bar >= range[0] && p.bar + p.bars - 1 <= range[1]);
  const out = writeShow(e.map, e.reading, placements, {
    cls: e.cls, bars: range, tour: "Library: development",
    comment: `The show library's development tour (planner/src/library/treatments/layers.ts, layer.develop): bars ${range[0]}-${range[1]} of ${e.map.track.title ?? slug} written from the song's answer key with every layer that fits, to judge what changes inside a long passage: a row of heads stepping back as another comes in (a trade), a row joining where the music has grown (an entry), a supporting row lifting for two bars (a feature). The transport names each at its bar. Not a show: it carries no show_version.`,
  });
  return { ...out, placements };
}
