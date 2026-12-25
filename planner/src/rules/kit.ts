// The kit's own moments (the owner on the generated One, 2026-11-10): "at bar 15 (where the first kicks come in),
// there's not really any specific action that goes with those kicks, when there should be. just a general transition"
// and "if we could get something to go along with the machine gun kicks around bar 130+ that would be a cool impact".
//  - kit.entry: where the kit comes in after four bars or more without it (the reading's level moment `enter` on the
//    kit; not in a drop), its kicks over the first two bars are hit one by one: the white shafts and the legs flash on each kick
//    and fall away in a beat and a half, the wall lifts on the first (Sandstorm's booms flash the frame and throw the
//    shafts; Sk8er Boi's hits on the kit where the drums play alone);
//  - drum.run: where the kick runs at three hits a beat and more for two bars or more (One's double-kick runs, Becoming
//    Insane's rolls), or the snare does with the kick all but out (One's machine-gun snare: "we should also be able to
//    do it when there's near solo machine gun snare like bar 150 or bar 162"), the lit heads take every hit as an accent
//    and the lit lasers fire a beam across their fans on every hit, for the run's length: the machine gun through the rig.
// Both ride on the passage the moment starts in, beside its two layers, from the class mid up.
import type { Treatment, Ctx, RoleRef, RoleLook } from "../library/types.ts";
import { HEAD_ROLES, moves } from "../library/types.ts";
import { Frag, growthOf, walkFrom } from "../library/treatments/kit.ts";
import { LOOK_BY_ID } from "../library/looks.ts";
import { hashKey } from "../library/rng.ts";
import { partMask, partByIn, partRateIn, stabChase, STAB_ORDERS, partOf, fastLine, walkChase, fastMask, lineNotes } from "../library/song.ts";
import { percentile } from "../reading/signal.ts";
import type { ReadableMap } from "../reading/types.ts";

/** The kick lane's hits on the map's clock. */
const kicks = (map: ReadableMap): [number, number][] => ((map.parts?.kick as { events?: [number, number][] } | undefined)?.events ?? []);

/** Where a time falls: its bar and beat on the reading's bars (null outside them). */
function at(ctx: Ctx, t: number): { bar: number; beat: number } | null {
  const x = ctx.reading.bars.find((b) => t >= b.start && t < b.end);
  if (!x) return null;
  return { bar: x.i, beat: Math.round((1 + ((t - x.start) / (x.end - x.start)) * x.beats) * 4) / 4 };
}

/** The bar the kit comes in after four bars or more without it, inside the passage, or null; not in a drop (whose
 *  downbeat has its own hit). */
export function kitEntry(ctx: Ctx): number | null {
  if (ctx.fn === "drop") return null;
  const e = ctx.reading.levels.find((l) => l.type === "enter" && l.lane === "kit" && l.bar >= ctx.bar && l.bar < ctx.bar + ctx.bars
    && [1, 2, 3, 4].every((d) => ctx.reading.bars[l.bar - d] && !ctx.reading.bars[l.bar - d].kit));
  return e ? e.bar : null;
}

/** A lane's hits on the map's clock. */
const hitsOf = (map: ReadableMap, lane: string): [number, number][] => ((map.parts?.[lane] as { events?: [number, number][] } | undefined)?.events ?? []);

/** The drum runs: two bars or more where the kick runs at three hits a beat and up (One's double kicks), or the snare at
 *  three and up, or at two and up with the kick all but out (One's machine-gun snare at 150 and 162: "near solo"); a
 *  one-bar gap inside a run is bridged. The lane each runs on. */
export function drumRuns(reading: Ctx["reading"], map: ReadableMap): { lane: "kick" | "snare"; a: number; z: number }[] {
  const ks = hitsOf(map, "kick"), ss = hitsOf(map, "snare");
  const count = (hs: [number, number][], b: { start: number; end: number }) => { let n = 0; for (const [t] of hs) if (t >= b.start && t < b.end) n++; return n; };
  const out: { lane: "kick" | "snare"; a: number; z: number }[] = [];
  for (const lane of ["kick", "snare"] as const) {
    const fast = reading.bars.map((b) => {
      const per = count(lane === "kick" ? ks : ss, b) / Math.max(1, b.beats);
      return lane === "kick" ? per >= 3 : per >= 3 || (per >= 2 && count(ks, b) <= 1);
    });
    for (let k = 0; k < fast.length; k++) {
      if (!fast[k]) continue;
      let z = k;
      while (z + 1 < fast.length && (fast[z + 1] || (z + 2 < fast.length && fast[z + 2]))) z++;
      if (z - k + 1 >= 2) out.push({ lane, a: reading.bars[k].i, z: reading.bars[z].i });
      k = z;
    }
  }
  return out.sort((x, y) => x.a - y.a);
}

/** The kick's runs (drumRuns on the kick), as bar spans. */
export function kickRuns(reading: Ctx["reading"], map: ReadableMap): [number, number][] {
  return drumRuns(reading, map).filter((r) => r.lane === "kick").map((r) => [r.a, r.z]);
}

export const KIT_ENTRY: Treatment = {
  id: "kit.entry", kind: "layer",
  tags: { classes: ["mid", "fast", "frantic"], fns: ["intro", "verse", "chorus", "drop", "instrumental", "bridge", "breakdown", "build", "outro"], from: [{ sheet: "sandstorm", looks: ["intro"], bars: [[7, 8], [11, 12]] }, { sheet: "sk8er-boi", looks: ["chorus"], bars: [[33, 34], [68, 69]] }], note: "the kit coming in: its kicks over the first two bars hit one by one on the white shafts and the legs, the wall lifting on the first" },
  write(ctx) {
    const b = new Frag(ctx, "kit.entry");
    const bar = kitEntry(ctx);
    if (bar === null || bar <= 0) return b.done();
    const from = ctx.reading.bars[bar]?.start, to = ctx.reading.bars[bar + 2]?.start ?? ctx.reading.bars[ctx.reading.bars.length - 1]?.end;
    if (from === undefined || to === undefined) return b.done();
    const hits = kicks(ctx.map).filter(([t]) => t >= from - 0.05 && t < to).slice(0, 12);
    hits.forEach(([t], i) => {
      const p = at(ctx, t);
      if (!p) return;
      b.cue({ bar: p.bar, beat: p.beat, roles: ["shafts", "legs"], action: "intensity", params: { value: 0.95 }, duration_beats: 0, note: i === 0 ? "the kit comes in: every kick hit" : undefined });
      b.cue({ bar: p.bar, beat: p.beat + 0.25, roles: ["shafts", "legs"], action: "intensity", params: { value: 0.04 }, duration_beats: 1.5 });
      if (i === 0) b.cue({ bar: p.bar, beat: p.beat, roles: "wall", action: "wall", params: { lift: 0.5 }, duration_beats: 4, note: "the wall takes the kit's entry" });
    });
    return b.mark(bar, "the kit comes in").done();
  },
};

export const DRUM_RUN: Treatment = {
  id: "drum.run", kind: "layer",
  tags: { classes: ["mid", "fast", "frantic"], fns: ["intro", "verse", "chorus", "drop", "instrumental", "bridge", "breakdown", "build", "outro"], from: [{ sheet: "becoming-insane", looks: ["build"], bars: [[196, 202]] }, { sheet: "sandstorm", programmes: ["roll-run"] }], note: "the machine gun: where the kick (or a near-solo snare) runs at a machine gun's rate, a stab along the lasers' fans on every hit, only the stabbing beam lit (a fan brought in where none is lit), the fans flashing with it where the run is intense, the heads' accent under it" },
  write(ctx) {
    const b = new Frag(ctx, "drum.run");
    for (const run of drumRuns(ctx.reading, ctx.map)) {
      // (a snare run in a build too: One's 162, which the reading hears rising into the solo, is the owner's own example)
      // (the part of a run inside this passage: a run may cross several)
      const a = Math.max(run.a, ctx.bar), end = Math.min(run.z, ctx.bar + ctx.bars - 1);
      if (end < a) continue;
      let beats = 0, lv = 0, nb = 0; for (let k = a; k <= end; k++) { beats += ctx.reading.bars[k]?.beats ?? 4; lv += ctx.reading.bars[k]?.level ?? 0; nb++; }
      // the machine gun is a stab along the fan on every hit, only the stabbing beam lit (the owner, 2026-11-10: "before,
      // it was done like an actual machine gun, doing stabs along a fan ... maybe we can get the best of both?"), on the
      // lasers: a fan is brought in for the run where the passage lights none ("something with the lasers would be better
      // if it's intense enough"); an intense run flashes the fans on every hit with the heads under them, a soft one
      // keeps the heads' accent as it was. The kick's stabs run along the fan, the snare's sweep back and forth.
      const intense = lv / Math.max(1, nb) >= 0.45;
      const look = ctx.under ? LOOK_BY_ID[ctx.under] : undefined;
      const lit = !!look && Object.entries(look.roles).some(([ref, r]) => (r?.level ?? 0) > 0 && ref.includes("lasers") && !ref.startsWith("side"));
      const fans: RoleRef[] = lit ? ["@lasers"] : ["stage-lasers"];
      if (!lit) { b.setUp("stage-lasers", { level: 0, job: "over-crowd", formation: ["fan"], slots: ["white"] }); b.cue({ bar: a, beat: 1, roles: fans, action: "laser", params: { intensity: 0.7 }, duration_beats: 0 }); }
      b.cue({ bar: a, beat: 1, roles: fans, action: "laser", params: { mask: { pattern: "chase", follow: run.lane, order: run.lane === "kick" ? "linear" : "mirrored", width: 1, depth: 1 } }, duration_beats: 0, note: `the machine gun: a stab along the fans on every ${run.lane} hit` });
      if (intense) b.cue({ bar: a, beat: 1, roles: fans, action: "accent", params: { follow: run.lane, gain: 2.5, release: 0.2 }, duration_beats: beats });
      b.cue({ bar: a, beat: 1, roles: ["@spots"], action: "accent", params: { follow: run.lane, gain: intense ? 1.4 : 2.2, release: 0.25 }, duration_beats: beats });
      // (after the run the fans are whole again, or the brought-in fan goes out)
      if (end + 1 < ctx.bar + ctx.bars) b.cue({ bar: end + 1, beat: 1, roles: fans, action: "laser", params: lit ? { mask: "all" } : { intensity: 0 }, duration_beats: lit ? 0 : 1 });
      else if (!lit) b.cue({ bar: end, beat: 3, roles: fans, action: "laser", params: { intensity: 0 }, duration_beats: 2 });
      b.mark(a, `${run.lane} run ${a}-${end}`);
    }
    return b.done();
  },
};

/** The kit's pulse where the kit plays and the passage follows none of it (the owner on One's intro, 2026-11-10: "there's
 *  kicks at 15 that trigger, but then they don't trigger much for many bars of that intro"; the rule of Losing My
 *  Religion's first watch: the kit drives the rig even when slow): the lit rows of heads pump on the kick lane's hits
 *  for the passage. Added where the passage's own writing has no pulse or accent on the kick. */
export const PULSE_KIT: Treatment = {
  id: "pulse.kit", kind: "layer",
  tags: { classes: ["slow", "mid", "fast", "frantic"], fns: ["intro", "verse", "chorus", "drop", "instrumental", "bridge", "breakdown", "outro"], needs: ["kick"], from: [{ sheet: "losing-my-religion", programmes: ["kick-pump", "kick-soft"] }, { sheet: "sk8er-boi", programmes: ["kick-pump"] }], note: "the kit's pulse where the passage has none: the lit rows of heads pump on the kick for the passage" },
  write(ctx) {
    const b = new Frag(ctx, "pulse.kit");
    const look = ctx.under ? LOOK_BY_ID[ctx.under] : undefined;
    if (!look) return b.done();
    const g = growthOf(ctx);
    const rows = (Object.entries(look.roles) as [RoleRef, RoleLook][]).filter(([ref, r]) => r.level > 0 && (r.from ?? 0) <= g && (HEAD_ROLES as readonly string[]).includes(ref.split(/[#:]/)[0]) && ref.split(/[#:]/)[0] !== "spot").map(([ref]) => ref);
    if (!rows.length) return b.done();
    let beats = 0; for (let k = 0; k < ctx.bars; k++) beats += ctx.reading.bars[ctx.bar + k]?.beats ?? 4;
    b.cueProg(rows, ctx.bar, 1, "kick-pump", { duration: beats });
    return b.mark(ctx.bar, "the kit's pulse").done();
  },
};

/** The floor's stabs in a solo (the owner on One's solos, 2026-11-10: "it would be cool to play with the floor laser
 *  stabs"): the deck's fans play the lead's notes as single stabs travelling the stage (each note a single beam stepping
 *  along the fan, one member of the pairs lit at a time in a travelling order at the notes' rate), set up to the sky
 *  where the look leaves them dark. Since 2026-11-10 it rides on the solos the reading finds (reading/solos.ts), playing the
 *  solo's own lane. */
export const SOLO_STABS: Treatment = {
  id: "solo.stabs", kind: "layer",
  tags: { classes: ["mid", "fast", "frantic"], fns: ["instrumental"], needs: ["lead"], from: [{ sheet: "sk8er-boi", looks: ["chorus"], programmes: ["v-hit", "seq-lr-b2", "seq-rl-b4"] }, { sheet: "becoming-insane", looks: ["guitar"] }], note: "a solo on the floor: the deck's fans play the lead's notes, by pitch (a single beam a note on a single fixture, the keyboard across the stage) where the solo varies, as stabs travelling the stage where it cycles a few notes" },
  write(ctx) {
    const b = new Frag(ctx, "solo.stabs");
    // the solo's own part where the reading names one in another lane (Sk8er Boi's guitar break is in `other`, over the
    // rhythm guitars of the `guitar` lane, the song's lead)
    const solo = ctx.reading.solos?.find((s) => s.bars[0] <= ctx.bar + ctx.bars - 1 && s.bars[1] >= ctx.bar);
    const lead = solo && solo.lane !== ctx.song.lead?.lane ? partOf(ctx.map, solo.lane) ?? ctx.song.lead : ctx.song.lead;
    const look = ctx.under ? LOOK_BY_ID[ctx.under] : undefined;
    if (!lead || !look) return b.done();
    const lit = (look.roles["deck-lasers"]?.level ?? 0) > 0;
    if (!lit) b.setUp("deck-lasers", { level: 0, job: "sky", formation: ["fan"], slots: ["white"] });
    // (the owner, 2026-11-10: "single lasers assigned pitches and then 'play' it": a solo that varies plays by pitch, a
    // single beam per note on a single fixture of the row, the keyboard laid across the stage; one that cycles a few
    // notes plays as stabs travelling the stage)
    // (a fast solo, song.ts `fastLine`: its line on one projector of the floor at a time, the playing walking the row a
    // neighbour at a time; the owner, 2026-11-12: at a solo's speed the stabs "really just look like strobes")
    const fast = fastLine(ctx.map, ctx.reading, ctx.song, lead, ctx.bar, ctx.bars);
    const by = fast ? fast.by : partByIn(ctx.map, ctx.reading, lead, ctx.bar, ctx.bars);
    b.cue({ bar: ctx.bar, beat: 1, roles: ["deck-lasers"], action: "laser", params: { ...(lit ? {} : { intensity: 0.6 }), mask: partMask({ ...lead, by }, { release: 0.3, width: 1, fast, contour: moves(ctx.song, "contour") }) }, duration_beats: 0, note: fast ? "the solo's line on one projector of the floor at a time" : by === "pitch" ? "the solo played on the floor, a beam a note by its pitch" : "the solo's notes as stabs from the floor" });
    if (fast) {
      let beats = 0; for (let j = 0; j < ctx.bars; j++) beats += ctx.reading.bars[ctx.bar + j]?.beats ?? 4;
      const c = walkChase(fast.step, beats, walkFrom(ctx));
      b.cue({ bar: ctx.bar, beat: 1, roles: ["deck-lasers"], action: c.action, params: c.params, duration_beats: c.duration_beats, note: "the playing walks the row" });
    }
    const rate = partRateIn(ctx.map, ctx.reading, lead, ctx.bar, ctx.bars, ctx.song.line);
    for (let k = 0, p = 0; !fast && by === "time" && k < ctx.bars; k += 4, p++) {
      let beats = 0; for (let j = k; j < Math.min(ctx.bars, k + 4); j++) beats += ctx.reading.bars[ctx.bar + j]?.beats ?? 4;
      const c = stabChase(rate, STAB_ORDERS[(hashKey(ctx.song.seed, `solo:${ctx.bar}`) + p) % STAB_ORDERS.length], beats);
      b.cue({ bar: ctx.bar + k, beat: 1, roles: ["deck-lasers"], action: c.action, params: c.params, duration_beats: c.duration_beats });
    }
    if (!lit) b.cue({ bar: ctx.bar + ctx.bars - 1, beat: 3, roles: ["deck-lasers"], action: "laser", params: { intensity: 0 }, duration_beats: 2 });
    return b.mark(ctx.bar, "the floor stabs the solo").done();
  },
};

/** Bars to a phrase of a solo: its figure changes on each. */
export const SOLO_PHRASE = 4;
export type SoloFigure = "floor" | "top" | "answer" | "trade" | "both";
/** The figures a solo takes in turn after its first phrase on the floor (the seed says where the turn begins). */
export const SOLO_TURNS: readonly SoloFigure[] = ["top", "answer", "trade", "floor"];
const FIGURE_NOTE: Record<SoloFigure, string> = { floor: "the solo on the floor", top: "the solo on the top", answer: "the solo side to side", trade: "the solo, the floor then the top", both: "the solo on every projector" };

/** A solo's phrases and the figure each takes (the owner, 2026-11-12: "i'm wondering if we had them ... not going as
 *  LONG without changing to a different action"; a solo ran 13 to 22 bars on one figure). It opens on the floor (the
 *  owner on One's solos, 2026-11-10: "it would be cool to play with the floor laser stabs"); the phrase whose line
 *  climbs highest, past the first, is every projector's (`both`: the peak); the others take turns, never the same
 *  twice running: the top row, the two sides of the floor answering each other, the floor then the top. */
export function soloFigures(ctx: Pick<Ctx, "map" | "reading" | "song" | "bar" | "bars">, lane: string): { k: number; bars: number; figure: SoloFigure }[] {
  const phrases: { k: number; bars: number; figure: SoloFigure }[] = [];
  for (let k = 0; k < ctx.bars; k += SOLO_PHRASE) phrases.push({ k, bars: Math.min(SOLO_PHRASE, ctx.bars - k), figure: "floor" });
  if (phrases.length > 1 && phrases[phrases.length - 1].bars < 2) { const last = phrases.pop()!; phrases[phrases.length - 1].bars += last.bars; }
  const line = lineNotes(ctx.map, lane);
  const tops = phrases.map((p) => {
    const a = ctx.reading.bars[ctx.bar + p.k]?.start, z = ctx.reading.bars[ctx.bar + p.k + p.bars - 1]?.end;
    const ps = a === undefined || z === undefined ? [] : line.filter((x) => x[0] >= a && x[0] < z).map((x) => x[2]);
    return ps.length >= 4 ? percentile(ps, 0.9) : -Infinity;
  });
  let peak = -1;
  if (phrases.length >= 3) for (let i = 1; i < phrases.length; i++) if (tops[i] > -Infinity && (peak < 0 || tops[i] > tops[peak])) peak = i;
  const start = hashKey(ctx.song.seed, `figures:${ctx.bar}`) % SOLO_TURNS.length;
  for (let i = 1, turn = 0; i < phrases.length; i++) {
    if (i === peak) { phrases[i].figure = "both"; continue; }
    let f = SOLO_TURNS[(start + turn++) % SOLO_TURNS.length];
    if (f === phrases[i - 1].figure || (f === "trade" && phrases[i].bars < 2)) f = SOLO_TURNS[(start + turn++) % SOLO_TURNS.length];
    phrases[i].figure = f;
  }
  return phrases;
}

/** A solo as a sequence of figures (the figures, Song.figures): the solo's line on the floor's and the top's lasers,
 *  one part on both (where the solo is in another lane than the song's lead the lead layer used to play the rhythm
 *  part above it), each phrase its figure (`soloFigures`). A row that does not play a phrase is dark for it. A solo
 *  that is not fast is the floor's stabs, as before. */
export const SOLO_FIGURES: Treatment = {
  id: "solo.figures", kind: "layer",
  tags: { classes: ["mid", "fast", "frantic"], fns: ["instrumental"], needs: ["lead"], from: [{ sheet: "sk8er-boi", looks: ["chorus"], programmes: ["v-hit", "seq-lr-b2", "seq-rl-b4"] }, { sheet: "becoming-insane", looks: ["guitar"] }], note: "a solo in figures: its line on one projector of the floor, on the top row, from one side of the floor to the other, on the floor and then the top, and at its peak on every projector, a phrase each" },
  write(ctx) {
    const solo = ctx.reading.solos?.find((s) => s.bars[0] <= ctx.bar + ctx.bars - 1 && s.bars[1] >= ctx.bar);
    const lead = solo && solo.lane !== ctx.song.lead?.lane ? partOf(ctx.map, solo.lane) ?? ctx.song.lead : ctx.song.lead;
    const look = ctx.under ? LOOK_BY_ID[ctx.under] : undefined;
    const fast = lead && look ? fastLine(ctx.map, ctx.reading, ctx.song, lead, ctx.bar, ctx.bars, true) : null;
    if (!lead || !look || !fast) return { ...SOLO_STABS.write(ctx), treatment: "solo.figures" };
    const b = new Frag(ctx, "solo.figures");
    const beatsOf = (k: number, n: number) => { let x = 0; for (let j = k; j < k + n; j++) x += ctx.reading.bars[ctx.bar + j]?.beats ?? 4; return x; };
    const mask = fastMask(lead.lane, fast);
    const rows: { ref: RoleRef; set: Partial<RoleLook> }[] = [
      { ref: "deck-lasers", set: { level: 0, job: "sky", formation: ["fan"], slots: ["white"] } },
      { ref: "stage-lasers", set: { level: 0, job: "over-crowd", formation: ["keyboard"], slots: ["primary"] } },
    ];
    for (const row of rows) {
      const lit = (look.roles[row.ref]?.level ?? 0) > 0;
      if (!lit) b.setUp(row.ref, row.set);
      b.cue({ bar: ctx.bar, beat: 1, roles: [row.ref], action: "laser", params: { ...(lit ? {} : { intensity: 0.6 }), mask }, duration_beats: 0, note: "the solo's line, on each projector's own fan" });
      if (!lit) b.cue({ bar: ctx.bar + ctx.bars - 1, beat: 3, roles: [row.ref], action: "laser", params: { intensity: 0 }, duration_beats: 2 });
    }
    const first = walkFrom(ctx) === "right" ? 1 : 0;
    const play = (ref: RoleRef, k: number, n: number, how: "walk" | "sides" | "all", from: "left" | "right") => {
      const beats = beatsOf(k, n);
      const c = how === "walk" ? walkChase(fast.step, beats, from)
        : how === "sides" ? { action: "chase", params: { rate: 2 / beats, order: "sides", width: 1, depth: 1 }, duration_beats: beats }
        : { action: "chase", params: { rate: 1, order: "linear", width: 1, depth: 0 }, duration_beats: beats };
      b.cue({ bar: ctx.bar + k, beat: 1, roles: [ref], action: c.action, params: c.params, duration_beats: c.duration_beats });
    };
    const dark = (ref: RoleRef, k: number, n: number) => b.cue({ bar: ctx.bar + k, beat: 1, roles: [ref], action: "dip", params: { to: 0 }, duration_beats: beatsOf(k, n) });
    // (the line's mask again on each phrase, and after a drum run in the passage: the run takes the fans for its machine
    // gun and leaves them whole, drum.run)
    const again = (k: number) => b.cue({ bar: ctx.bar + k, beat: 1, roles: rows.map((r) => r.ref), action: "laser", params: { mask }, duration_beats: 0 });
    const runs = drumRuns(ctx.reading, ctx.map).filter((run) => run.z >= ctx.bar && run.a < ctx.bar + ctx.bars);
    for (const run of runs) { const after = Math.min(run.z, ctx.bar + ctx.bars - 1) + 1 - ctx.bar; if (after < ctx.bars) again(after); }
    soloFigures(ctx, lead.lane).forEach((p, i) => {
      // (a phrase that starts inside a run leaves the fans to the run: the line comes back after it)
      if (i > 0 && !runs.some((run) => ctx.bar + p.k >= run.a && ctx.bar + p.k <= run.z)) again(p.k);
      const from = (first + i) % 2 ? "right" : "left";
      if (p.figure === "floor") { play("deck-lasers", p.k, p.bars, "walk", from); dark("stage-lasers", p.k, p.bars); }
      else if (p.figure === "top") { play("stage-lasers", p.k, p.bars, "walk", from); dark("deck-lasers", p.k, p.bars); }
      else if (p.figure === "answer") { play("deck-lasers", p.k, p.bars, "sides", from); dark("stage-lasers", p.k, p.bars); }
      else if (p.figure === "trade") {
        const h = Math.max(1, Math.floor(p.bars / 2));
        play("deck-lasers", p.k, h, "walk", from); dark("stage-lasers", p.k, h);
        play("stage-lasers", p.k + h, p.bars - h, "walk", from); dark("deck-lasers", p.k + h, p.bars - h);
      } else { play("deck-lasers", p.k, p.bars, "all", from); play("stage-lasers", p.k, p.bars, "all", from); }
      b.mark(ctx.bar + p.k, `${FIGURE_NOTE[p.figure]} @${ctx.bar + p.k}`);
    });
    return b.done();
  },
};

/** The laser roles that play a part somewhere: every role a look gives keys, and the two the layers mount them on. */
const PART_ROLES: RoleRef[] = [...new Set<string>([...Object.values(LOOK_BY_ID).flatMap((l) => Object.entries(l.roles).filter(([, r]) => !!(r as { keys?: string } | undefined)?.keys).map(([ref]) => ref.split(/[#:]/)[0])), "deck-lasers", "stage-lasers"])] as RoleRef[];

/** A hold takes the lasers that play a part down with it (the figures). A hold's look names the rows of heads it dims
 *  and no laser, so the lasers stayed as the passage before left them: where that passage played a part on them, they
 *  played on through the hold on every projector (Enter Sandman's bars 59 to 81). `keep`: the roles left as they are
 *  (the deck, where the lead's own layer plays through a long hold). */
function holdLasers(id: string, keep: readonly string[]): Treatment {
  return {
    id, kind: "layer",
    tags: { classes: ["still", "slow", "mid", "fast", "frantic"], fns: ["break", "build", "hole", "bridge", "breakdown"], from: [{ sheet: "someone-like-you", looks: ["breath"] }], note: "a hold takes the lasers down with it: everything but the singer's light dims" },
    write(ctx) {
      const b = new Frag(ctx, id);
      let beats = 0; for (let j = 0; j < ctx.bars; j++) beats += ctx.reading.bars[ctx.bar + j]?.beats ?? 4;
      b.cue({ bar: ctx.bar, beat: 1, roles: PART_ROLES.filter((r) => !keep.includes(r)), action: "dip", params: { to: 0 }, duration_beats: beats, note: "the hold takes the lasers down with it" });
      return b.done();
    },
  };
}
/** Bars from which a hold is long: the lead's own line may play through it. */
export const HOLD_LONG = 4;
/** The layers a hold takes (the figures): its lasers down (`hold.lasers`); through a long hold the lead leads in for
 *  half its bars, the lead's own layer on the deck, which is then left up (`hold.lasers.keep` and `layer.keys`), where
 *  the passage has room for it (two of the library's layers a passage, and never the voice's line with the lead's). */
export function holdLayers(p: { treatment: string; bars: number }, leadShare: number, layers: readonly string[]): string[] {
  if (p.treatment !== "moment.breath") return [];
  const room = layers.includes("layer.keys") || (layers.filter((l) => l.startsWith("layer.")).length < 2 && !layers.includes("layer.voice"));
  if (!(p.bars >= HOLD_LONG && leadShare >= 0.5 && room)) return ["hold.lasers"];
  return ["hold.lasers.keep", ...(layers.includes("layer.keys") ? [] : ["layer.keys"])];
}
export const HOLD_LASERS = holdLasers("hold.lasers", []);
export const HOLD_LASERS_KEEP = holdLasers("hold.lasers.keep", ["deck-lasers"]);
