// Layers: treatments that ride on top of a passage, written as flat cues so they win over the passage's own at the
// same beat (rig/src/looks.ts). They play what the ear hears in the music's details: the voice's gaps, the lead where it
// leads, the kit's fills and pickups, the song's signature sound. Each reads `ctx.under`, the look the passage wears,
// to know which lasers are lit and which are free.
import type { Ctx, Treatment, RoleRef, Cls, Order, RoleLook, JobName, Slot } from "../types.ts";
import { HEAD_ROLES, moves } from "../types.ts";
import { lookScale } from "../emit.ts";
import { FAMILY } from "../../reading/sections.ts";
import { partMask, partByIn, partRateIn, stabChase, STAB_ORDERS, fastLine, walkChase, phrasesIn, phraseChases, PHRASE } from "../song.ts";
import { Frag, gapsIn, fillsIn, pickupsIn, barsIn, runs, leadBars, rotation, STEP_ORDERS, litLasers, growthOf, walkFrom } from "./kit.ts";
import { LOOK_BY_ID } from "../looks.ts";
import { WALLS } from "../walls.ts";
import { hashKey } from "../rng.ts";

const QUIET = (c: Cls) => c === "still" || c === "slow";
const BUSY = (c: Cls) => c === "fast" || c === "frantic";
const lit = (ctx: Ctx) => litLasers(ctx.under ? LOOK_BY_ID[ctx.under] : undefined, growthOf(ctx));
/** The laser role that plays a passage's keys: the look's own keys mount, else the deck. */
function keysMount(ctx: Ctx): { mount: RoleRef; own: boolean } | null {
  const look = ctx.under ? LOOK_BY_ID[ctx.under] : undefined;
  const own = look ? (Object.entries(look.roles) as [RoleRef, { keys?: string; level: number; from?: number }][]).find(([, r]) => r.keys === "lead" && r.level > 0 && (r.from ?? 0) <= growthOf(ctx)) : undefined;
  if (own) return { mount: own[0], own: true };
  // no keys in the look: the deck plays them only if the look leaves it dark (a lit deck is the look's own motion)
  return lit(ctx).includes("deck-lasers") ? null : { mount: "deck-lasers", own: false };
}
/** The rows a passage leads with: a development never trades them away (the frame's pulse, the singer, the wash). */
const LEADS = ["frame", "spot", "wash"];
/** Where a row of heads stands when a development brings it in from the dark: its place, its width, its colour. In
 *  the order they are called on. */
const BENCH: { role: RoleRef; job: JobName; fan: number; zoom: number; slot: Slot }[] = [
  // the rows every shot frames first (the deck, the towers, the upstage trusses), the house trusses after them (the far
  // ones are over the camera: the owner, 2026-11-09, on emitters out of frame in all but the wide shot)
  { role: "pipes", job: "sky", fan: 12, zoom: 9, slot: "primary" },
  { role: "backlight", job: "sky", fan: 12, zoom: 9, slot: "secondary" },
  { role: "legs", job: "at-stage", fan: 0, zoom: 9, slot: "secondary" },
  { role: "upper", job: "over-crowd", fan: 16, zoom: 10, slot: "white" },
  { role: "house#1", job: "at-stage", fan: 10, zoom: 10, slot: "white" },
  { role: "house#2", job: "over-crowd", fan: 10, zoom: 10, slot: "secondary" },
  { role: "house#3", job: "over-crowd", fan: 10, zoom: 10, slot: "primary" },
];
/** How bright a laser playing a part sits by class (Someone Like You's keys at a seventh to a quarter of full). */
const PART_LEVEL: Record<Cls, number> = { still: 0.18, slow: 0.26, mid: 0.35, fast: 0.4, frantic: 0.45 };

export const LAYERS: Treatment[] = [
  {
    id: "layer.gaps", kind: "layer",
    tags: { classes: ["still", "slow", "mid", "fast", "frantic"], fns: ["verse", "chorus", "bridge", "build", "intro"], needs: ["voice-gaps"], from: [{ sheet: "sk8er-boi", looks: ["verse"], programmes: ["gate-b1-2", "seq-fb-b1", "seq-lr-b2", "seq-rl-b4", "seq-rnd-b4"] }, { sheet: "losing-my-religion", programmes: ["ans-in-b1", "ans-in-b3", "ans-out-b1", "keys-up-b3", "keys-down-b3"] }, { sheet: "someone-like-you", looks: ["turn"] }], note: "the voice's gaps are cue points: in the quiet classes the lead's answer leaps out over the crowd for the beats the voice rests; in the busy ones single fans fire in sequence on the eighths or sixteenths (front to back, across the stage, back, scattered), gated from dark, one sequence a gap" },
    write(ctx) {
      const b = new Frag(ctx, "layer.gaps");
      const gaps = gapsIn(ctx).filter((g) => g.beats >= 1.5 && g.beats <= 12);
      const used = new Set<number>();
      const pick = gaps.filter((g) => { if (used.has(g.k)) return false; used.add(g.k); return true; });
      if (!pick.length) return b.done();
      const top = ctx.bar, cs = ctx.song.palette.scene(ctx.under ?? "gaps", "mid");
      if (QUIET(ctx.cls)) {
        if (!ctx.song.lead) return b.done();
        // the answer: the lead's keys set up over the crowd, dark, and lit for each rest
        const mount: RoleRef = "stage-lasers";
        const litAlready = lit(ctx).includes(mount);
        if (!litAlready) b.setUp(mount, { level: 0, job: "over-crowd", formation: ["keyboard"], slots: ["secondary"], keys: "lead" });
        for (const g of pick) {
          const end = g.beat + Math.min(g.beats, 8);
          const endBar = top + g.k + Math.floor((end - 1) / 4), endBeat = ((end - 1) % 4) + 1;
          b.cue({ bar: top + g.k, beat: g.beat, roles: [mount], action: "laser", params: { intensity: litAlready ? 0.6 : 0.45 }, duration_beats: litAlready ? 0.5 : 0, note: "the voice rests: the lead's answer over the crowd" });
          if (endBar < top + ctx.bars) b.cue({ bar: endBar, beat: endBeat, roles: [mount], action: "laser", params: { intensity: litAlready ? 0.4 : 0 }, duration_beats: 0.5, note: "the voice is back" });
        }
        return b.done();
      }
      // the busy classes: staccato sequences, a gap each, alternating the front-to-back mount and the stage's fans
      const free = (r: RoleRef) => !lit(ctx).includes(r);
      if (free("house-lasers")) b.setUp("house-lasers", { level: 0, job: "at-stage", formation: ["single"], slots: ["accent"] });
      if (free("stage-lasers")) b.setUp("stage-lasers", { level: 0, job: "over-crowd", formation: ["fan"], slots: ["accent"] });
      const orders: Order[] = ["left-right", "right-left", "random", "left-right", "right-left"];
      pick.forEach((g, i) => {
        const front = i % 2 === 0 && g.beat <= 1.5;
        const mount: RoleRef = front ? "house-lasers" : "stage-lasers";
        const beats = Math.min(2, g.beats, 5 - g.beat);
        if (beats < 0.75) return;
        const order: Order = front ? "linear" : orders[i % orders.length];
        if (free(mount)) b.cueProg([mount], top + g.k, g.beat, "gate", { beats, value: 0.55 });
        b.cueProg([mount], top + g.k, g.beat, "seq", { order, width: front ? 2 : 4, beats, seed: 11 + i });
      });
      return b.done();
    },
  },
  {
    id: "layer.voice", kind: "layer",
    tags: { classes: ["still", "slow", "mid", "fast", "frantic"], fns: ["verse", "bridge", "build", "breakdown", "intro"], needs: ["voice"], from: [{ sheet: "losing-my-religion", looks: ["strings", "verse"], programmes: ["spot-in", "voice-in"] }, { sheet: "becoming-insane", looks: ["anthem"], programmes: ["voice-keys", "voice-keys-1", "wall-anthem"] }, { sheet: "someone-like-you", looks: ["chorus"], programmes: ["voice-breathe"] }], note: "where the voice carries the passage: its melody note by note on a free laser mount high over the house, the singer in a spotlight from behind the audience breathing with every sung note, and in a verse, a bridge or a breakdown the voice's line on the wall as a piano roll" },
    write(ctx) {
      const b = new Frag(ctx, "layer.voice");
      const voice = ctx.song.voice;
      const sung = barsIn(ctx).filter((x) => x.voice === "sings" && x.sung >= 0.5);
      if (!voice || sung.length < Math.max(2, ctx.bars / 2)) return b.done();
      const look = ctx.under ? LOOK_BY_ID[ctx.under] : undefined;
      const lookHas = (r: RoleRef) => !!look && Object.entries(look.roles).some(([ref, x]) => ref.split(/[#:]/)[0] === r && (x as { level: number }).level > 0);
      // the melody on the first free mount of high, rear, stage (never one the passage lights)
      const mount = (["high-lasers", "rear-lasers", "stage-lasers"] as RoleRef[]).find((r) => !lit(ctx).includes(r) && !lookHas(r));
      if (mount) b.setUp(mount, { level: PART_LEVEL[ctx.cls], job: "over-crowd", formation: ["keyboard"], slots: ["warm"], keys: "voice" });
      if (!lookHas("spot")) b.setUp("spot", { level: 0.45, job: "at-stage", fan: 0, zoom: 5, slot: "warm" });
      const first = sung[0].k;
      b.cueProg(["spot"], ctx.bar + first, 1, "voice-breathe", { lane: voice.lane, duration: (ctx.bars - first) * 4 });
      // the voice's line on the wall in a verse, a bridge or a breakdown (as the note says: a build keeps its riser's
      // frantic wall, decision 11, and an intro its title), as a piano roll or a ribbon by the look (2026-11-10, the
      // third set), and only where the look's own pool draws nothing of the voice (its pick is the wall's then)
      const pool = look?.wall ?? [];
      if (["verse", "bridge", "breakdown"].includes(ctx.fn) && !pool.includes("roll") && !pool.includes("ribbon")) {
        const c = ctx.song.palette.scene(ctx.under ?? "voice", "mid");
        const level = ctx.cls === "still" || ctx.cls === "slow" ? 0.7 : 0.6;
        const kind = hashKey(ctx.song.seed, `voice-wall:${ctx.under ?? ""}`) % 2 ? "ribbon" : "roll";
        b.cue({ bar: ctx.bar, beat: 1, roles: "wall", action: "wall", params: Object.fromEntries(Object.entries(WALLS[kind].make(ctx.song, c, level, 0)).filter(([, v]) => v !== undefined)), duration_beats: 0, note: kind === "roll" ? "the voice's line on the wall" : "the voice's ribbon on the wall" });
      }
      return b.done();
    },
  },
  {
    id: "layer.develop", kind: "layer",
    tags: { classes: ["still", "slow", "mid", "fast", "frantic"], fns: ["verse", "chorus", "bridge", "breakdown", "instrumental"], needs: ["long"], from: [{ sheet: "prism", looks: ["within-section development: the trade, the entry, the showcase"] }, { sheet: "becoming-insane", looks: ["anthem"], bars: [[172, 202]] }, { sheet: "children", looks: ["lift"], bars: [[68, 98]] }, { sheet: "someone-like-you", looks: ["verse"], bars: [[8, 31]] }], note: "development inside a long passage: what is on stage changes at the phrase turns while how much light there is follows the music. Every eight bars (sixteen in the quiet classes) a TRADE: a row of heads steps back to a glow as a dark row comes in at its level, so the picture changes at constant energy; where the music has grown since the last turn, an ENTRY instead (a row comes in and nothing steps back; two at most, never in the quiet classes); halfway between two turns a FEATURE: a supporting row lifts and plays a shape of its own for two bars, then steps back; and in a passage of twenty bars or more a FLIP: the rows wearing the look's two colours trade them. The rows the passage leads with (the frame, the singer's spot, the wash) and the rows it changes itself are left alone" },
    write(ctx) {
      const b = new Frag(ctx, "layer.develop");
      const look = ctx.under ? LOOK_BY_ID[ctx.under] : undefined;
      // (not under a drop's look, whatever the passage is called: a drop has its identity, its motif and its sweeps)
      if (!look || look.kind !== "frame" || look.tags.fns?.[0] === "drop" || ctx.oneLook === false || ctx.bars < 12) return b.done();
      const g = growthOf(ctx);
      const scale = lookScale(look, ctx.cls) * (ctx.gain ?? 1) * (1 + 0.15 * g);
      const base = (ref: string) => ref.split(/[#:]/)[0];
      const touched = ctx.touched ?? [];
      // a row is free if the passage neither leads with it nor changes its level itself (a truss named alone and the
      // trusses named together count as each other)
      const free = (ref: RoleRef) => !LEADS.includes(base(ref)) && !touched.some((t) => t.startsWith("@") || t === ref || t === base(ref) || base(t) === ref);
      const rows = (Object.entries(look.roles) as [RoleRef, RoleLook][]).filter(([ref]) => (HEAD_ROLES as readonly string[]).includes(base(ref)) && !ref.includes(":"));
      const named = new Set(rows.map(([ref]) => ref));
      // on stage: the look's lit rows that may step back, the dimmest first (the brightest is the picture's own)
      const on: { ref: RoleRef; level: number }[] = rows.filter(([ref, r]) => r.level > 0 && (r.from ?? 0) <= g && free(ref)).map(([ref, r]) => ({ ref, level: Math.min(1, r.level * scale) })).sort((x, y) => x.level - y.level);
      // off stage: the rows the look leaves dark, each with the place a development gives it (set up in the look, dark)
      const off: { ref: RoleRef; level?: number }[] = [];
      for (const x of BENCH) {
        if (named.has(x.role) || named.has(base(x.role) as RoleRef) || [...named].some((n) => base(n) === x.role) || !free(x.role)) continue;
        b.setUp(x.role, { level: 0, job: x.job, fan: x.fan, zoom: x.zoom, slot: x.slot });
        off.push({ ref: x.role });
      }
      const cadence = QUIET(ctx.cls) ? 16 : 8;
      const fade = ctx.cls === "still" ? 16 : ctx.cls === "slow" ? 8 : ctx.cls === "mid" ? 4 : 2;
      const bars = barsIn(ctx);
      const loud = (a: number, z: number) => { const xs = bars.filter((x) => x.k >= a && x.k < z); return xs.length ? xs.reduce((m, x) => m + x.level, 0) / xs.length : 0; };
      const kicked = (k: number) => ctx.song.lanes.has("kick") && bars.some((x) => x.k >= k && x.kick);
      const typical = () => (on.length ? on.reduce((m, x) => m + x.level, 0) / on.length : 0.45 * scale);
      const bring = (ref: RoleRef, level: number, k: number, fresh: boolean) => {
        b.cueProg([ref], ctx.bar + k, 1, "lit", { value: Math.round(level * 100) / 100, beats: fade });
        // a row that comes in from the dark moves with the drummer like the rest of the rig (a row coming back keeps
        // what the passage gave it)
        if (fresh && !QUIET(ctx.cls) && kicked(k)) b.cueProg([ref], ctx.bar + k, 1, "kick-pump", { duration: (ctx.bars - k) * 4 });
      };
      const recede = (x: { ref: RoleRef; level: number }, k: number) => b.cueProg([x.ref], ctx.bar + k, 1, "lit", { value: Math.round(x.level * 0.25 * 100) / 100, beats: fade });
      // the turns: every eight bars in the busy classes; in the quiet ones every sixteen, or once at the middle of a
      // passage too short for that (one change a section)
      const turns: number[] = [];
      if (QUIET(ctx.cls) && ctx.bars < 24) turns.push(Math.max(4, Math.round(ctx.bars / 8) * 4));
      else for (let k = cadence; k <= ctx.bars - 4; k += cadence) turns.push(k);
      let entries = 0, moved = 0;
      // the rows that stepped back on a full stage, waiting to come forward again
      const resting: { ref: RoleRef; level: number }[] = [];
      for (const k of turns) {
        const grew = loud(k, Math.min(ctx.bars, k + cadence)) - loud(Math.max(0, k - cadence), k) >= 0.12;
        const inn = off.shift() ?? null;
        if (inn && grew && entries < 2 && !QUIET(ctx.cls)) {
          const level = inn.level ?? typical();
          bring(inn.ref, level, k, inn.level === undefined);
          on.push({ ref: inn.ref, level });
          entries++; moved++;
          b.mark(ctx.bar + k, `entry ${inn.ref} @${ctx.bar + k}`);
          continue;
        }
        // nothing dark to bring in and the music is growing: nothing steps back
        if (!inn && grew) continue;
        if (on.length < (inn ? 1 : 2)) { if (inn) off.unshift(inn); break; }
        const out = on.shift()!;
        recede(out, k);
        if (inn) {
          // the trade: the row that has been on longest steps back to a glow, the dark row takes its level
          bring(inn.ref, inn.level ?? out.level, k, inn.level === undefined);
          on.push({ ref: inn.ref, level: inn.level ?? out.level });
          off.push({ ref: out.ref, level: out.level });
          b.mark(ctx.bar + k, `trade ${out.ref} for ${inn.ref} @${ctx.bar + k}`);
        } else {
          // a full stage (the look lights every row): the row that stepped back last comes forward again as this one
          // steps back, so the dark place moves round the rig
          const back = resting.shift();
          if (back) { bring(back.ref, back.level, k, false); on.push(back); b.mark(ctx.bar + k, `trade ${out.ref} for ${back.ref} @${ctx.bar + k}`); }
          else b.mark(ctx.bar + k, `step back ${out.ref} @${ctx.bar + k}`);
          resting.push(out);
        }
        moved++;
      }
      // the feature: halfway between the first turn and the next, a supporting row the passage runs no shape on lifts
      // and plays one of its own for two bars (not in the still class, which keeps to slow trades)
      const at = (turns[0] ?? cadence) + cadence / 2;
      const shaped = ctx.shaped ?? [];
      const support = on.find((x) => !shaped.some((t) => t.startsWith("@") || t === x.ref || t === base(x.ref) || base(t) === x.ref));
      const featured = moved && ctx.cls !== "still" && ctx.bars >= 16 && at + 2 <= ctx.bars - 2 && support ? at : -1;
      // the texture flip (Prism's midpoint flip): halfway past a later turn, in the busy classes, the rows on stage that
      // wear the look's two colours trade them over a bar; the picture and its light stay, its colours change places
      const flipAt = [...turns].reverse().map((k) => k + cadence / 2).find((k) => k <= ctx.bars - 4 && k !== featured);
      if (!QUIET(ctx.cls) && ctx.bars >= 16 && flipAt !== undefined) {
        const colours = ctx.song.palette.scene(look.id, FAMILY[look.tags.fns?.[0] ?? "verse"] ?? "mid") as unknown as Record<string, string>;
        const dyed = ctx.coloured ?? [];
        const wearing = rows.filter(([ref, r]) => r.level > 0 && (r.from ?? 0) <= g && free(ref) && r.slot && !dyed.some((t) => t.startsWith("@") || t === ref || t === base(ref) || base(t) === ref));
        // the two colours most of those rows wear
        const count = new Map<string, number>();
        for (const [, r] of wearing) count.set(r.slot!, (count.get(r.slot!) ?? 0) + 1);
        const [one, two] = [...count.entries()].sort((x, y) => y[1] - x[1]).map(([slot]) => slot);
        if (one && two && colours[one] && colours[two]) {
          for (const [ref, r] of wearing) if (r.slot === one || r.slot === two) b.cueProg([ref], ctx.bar + flipAt, 1, "tint", { hex: colours[r.slot === one ? two : one], beats: 4 });
          b.mark(ctx.bar + flipAt, `flip ${one} and ${two} @${ctx.bar + flipAt}`);
        }
      }
      if (moved && ctx.cls !== "still" && ctx.bars >= 16 && at + 2 <= ctx.bars - 2 && support) {
        const shape = ctx.cls === "slow" ? "drift-tilt" : ctx.cls === "mid" ? "tilt-wave" : "can-can";
        b.cueProg([support.ref], ctx.bar + at, 1, "lit", { value: Math.round(Math.min(1, support.level * 1.4) * 100) / 100, beats: 1 });
        b.cueProg([support.ref], ctx.bar + at, 1, shape, { duration: 8 });
        b.cueProg([support.ref], ctx.bar + at + 2, 1, "lit", { value: Math.round(support.level * 100) / 100, beats: 2 });
        b.mark(ctx.bar + at, `feature ${support.ref} @${ctx.bar + at}`);
      }
      return b.done();
    },
  },
  {
    id: "layer.keys", kind: "layer",
    tags: { classes: ["still", "slow", "mid", "fast", "frantic"], fns: ["intro", "verse", "chorus", "instrumental", "breakdown", "bridge", "outro"], needs: ["lead"], from: [{ sheet: "losing-my-religion", programmes: ["kick-walk-oi", "kick-walk-rnd", "kick-walk-io"], looks: ["verse", "chorus"] }, { sheet: "children", looks: ["riff", "beat", "lift"] }, { sheet: "someone-like-you", looks: ["verse"] }, { sheet: "sandstorm", programmes: ["riff-oi", "riff-turn"] }, { sheet: "becoming-insane", programmes: ["curtain-keys-1", "riff-keys"] }], note: "the lead's part note by note only where it leads (two beams a note where it plays alone); where it only repeats under the kit, a beam steps along the same fans on every kick instead, its path changing each phrase, so the same beams never flare over and over" },
    write(ctx) {
      const b = new Frag(ctx, "layer.keys");
      const lead = ctx.song.lead;
      if (!lead) return b.done();
      const km = keysMount(ctx);
      if (!km) return b.done();
      const mount = km.mount;
      if (!km.own) b.setUp(mount, { level: PART_LEVEL[ctx.cls], job: "sky", formation: ["keys-low"], slots: ["secondary"], keys: "lead" });
      const kitBars = new Set(barsIn(ctx).filter((x) => x.kit).map((x) => x.k));
      const lb = leadBars(ctx);
      const alone = new Set(lb.alone);
      const state: ("keys" | "keys2" | "step" | "dim")[] = [];
      for (let k = 0; k < ctx.bars; k++) state.push(lb.leads.includes(k) ? (alone.has(k) ? "keys2" : "keys") : lb.repeats.includes(k) && kitBars.has(k) ? "step" : lb.repeats.includes(k) ? "keys" : "dim");
      // (a fast lead: its line on one projector at a time, the playing walking the row; song.ts `fastLine`)
      const fast = fastLine(ctx.map, ctx.reading, ctx.song, lead, ctx.bar, ctx.bars);
      let last = "";
      for (let k = 0; k < ctx.bars; k++) {
        const s = state[k];
        const phraseStart = k % 4 === 0;
        if (s === last && !(s === "step" && phraseStart)) continue;
        if (s === "dim") { last = s; continue; }
        const params = s === "step"
          ? { mask: { pattern: "chase", follow: "kick", order: rotation(ctx, "keys-step", STEP_ORDERS, Math.floor(k / 4)), width: 1, depth: 0.88 } }
          : { mask: partMask({ ...lead, by: partByIn(ctx.map, ctx.reading, lead, ctx.bar, ctx.bars) }, { release: ctx.cls === "still" ? 1.5 : ctx.cls === "slow" ? 0.6 : 0.5, width: s === "keys2" ? 2 : 1, order: rotation(ctx, "keys-time", ["linear", "inside-out", "mirrored", "outside-in"] as const, Math.floor(k / 4)), fast, contour: moves(ctx.song, "contour") }) };
        b.cue({ bar: ctx.bar + k, beat: 1, roles: [mount], action: "laser", params, duration_beats: 0, note: s === "step" ? "the lead only repeats: a beam steps on the kick" : s === "keys2" ? "the lead plays alone: two beams a note" : "the lead leads: its part note by note" });
        // (the lead played by time: its stabs travel the stage, a member at a time, to the next change; a fast lead:
        // one projector plays it and the playing walks the row)
        if (s !== "step" && (fast || partByIn(ctx.map, ctx.reading, lead, ctx.bar, ctx.bars) === "time")) {
          let e = k + 1; while (e < ctx.bars && state[e] === s) e++;
          let beats = 0; for (let j = k; j < e; j++) beats += ctx.reading.bars[ctx.bar + j]?.beats ?? 4;
          // (the motion pass, `phrases`: a projector plays a phrase, the playing handed to its neighbour at the breath)
          if (moves(ctx.song, "phrases")) {
            for (const c of phraseChases(phrasesIn(ctx.map, ctx.reading, lead, ctx.bar + k, e - k, QUIET(ctx.cls) ? PHRASE.max.quiet : PHRASE.max.busy), walkFrom(ctx))) b.cue({ bar: ctx.bar + k + c.k, beat: c.beat, roles: [mount], action: c.action, params: c.params, duration_beats: c.duration_beats, note: "the lead's phrase on one projector, the next on its neighbour" });
            last = s;
            continue;
          }
          const c = fast ? walkChase(fast.step, beats, walkFrom(ctx)) : stabChase(partRateIn(ctx.map, ctx.reading, lead, ctx.bar, ctx.bars, ctx.song.line), STAB_ORDERS[(k / 4 | 0) % STAB_ORDERS.length], beats);
          b.cue({ bar: ctx.bar + k, beat: 1, roles: [mount], action: c.action, params: c.params, duration_beats: c.duration_beats, note: fast ? "the lead's line on one projector, the playing walking the row" : "the lead's stabs travel the stage" });
        }
        last = s;
      }
      return b.done();
    },
  },
  {
    id: "layer.hits", kind: "layer",
    tags: { classes: ["slow", "mid", "fast", "frantic"], fns: ["verse", "chorus", "drop", "instrumental", "intro", "build"], needs: ["fills"], from: [{ sheet: "sk8er-boi", looks: ["chorus"], programmes: ["v-hit"] }, { sheet: "children", programmes: ["fill-run", "fill-flash"] }, { sheet: "losing-my-religion", programmes: ["tom-in-b4", "tom-run", "tom-out-b1"] }, { sheet: "becoming-insane", looks: ["drop"] }], note: "hits on the kit: a fill walks a run across the frame onto the downbeat with the lit fans flashing on its sixteenths, and the bar after it lands at double; a tom pickup fires three single beams front to back on its triplets" },
    write(ctx) {
      const b = new Frag(ctx, "layer.hits");
      const top = ctx.bar;
      if (!QUIET(ctx.cls)) for (const k of fillsIn(ctx)) {
        b.cueProg(["frame"], top + k, 3, "fill-run", { beats: 2 });
        if (lit(ctx).length && b.may("beamStrobes")) { b.cueProg(["@lasers"], top + k, 3, "beam-strobe", { beats: 2 }); b.spend({ beamStrobes: 1 }); }
        if (BUSY(ctx.cls) && k + 1 < ctx.bars) b.cueProg(["@spots"], top + k + 1, 1, "land");
      }
      if (ctx.cls !== "frantic") {
        const free = !lit(ctx).includes("house-lasers");
        const ks = pickupsIn(ctx);
        if (free && ks.length) b.setUp("house-lasers", { level: 0, job: "at-stage", formation: ["single"], slots: ["warm"] });
        for (const k of ks) {
          if (free) b.cueProg(["house-lasers"], top + k, 4, "laser-in", { value: 0.45, beats: 0 });
          b.cueProg(["house-lasers"], top + k, 4, "seq", { order: "linear", width: 3, beats: 1 });
          if (free && k + 1 < ctx.bars + 1) b.cue({ bar: top + k + 1, beat: 1, roles: ["house-lasers"], action: "laser", params: { intensity: 0 }, duration_beats: 1, note: "the pickup lands and fades" });
        }
      }
      return b.done();
    },
  },
  {
    id: "layer.signature", kind: "layer",
    tags: { classes: ["mid", "fast", "frantic"], fns: ["intro", "breakdown", "build", "drop", "verse", "chorus"], needs: ["signature"], from: [{ sheet: "sandstorm", programmes: [], bars: [[7, 8], [11, 12], [63, 64], [71, 72], [52, 54]] }], note: "the song's signature sound gets a gesture of its own, used nowhere else: the laser bar to the sky in white on the pickup with one flash of the strobe bar, every free mount bursting to the sky on the downbeat, the beams fading as it rings out and sinking back over the crowd" },
    write(ctx) {
      const b = new Frag(ctx, "layer.signature");
      const sig = ctx.reading.signature;
      if (!sig) return b.done();
      const hits = sig.hits.filter((h) => h.bar >= ctx.bar && h.bar < ctx.bar + ctx.bars);
      const c = ctx.song.palette.base;
      const busy = lit(ctx);
      const free = (["high-lasers", "stage-lasers", "house-lasers"] as RoleRef[]).filter((r) => !busy.includes(r));
      let lastBar = -10;
      for (const h of hits) {
        if (h.bar - lastBar < 2) continue;   // one gesture per boom pair
        lastBar = h.bar;
        const pickup = h.beat >= 3.5;
        const down = pickup ? { bar: h.bar + 1, beat: 1 } : { bar: h.bar, beat: Math.floor(h.beat) };
        if (pickup) {
          b.cue({ bar: h.bar, beat: 4, roles: ["bar-lasers"], action: "laser", params: { job: "sky", fan: 22, intensity: 1, colours: [c.white, c.primary], mask: "all", ring: 0, roll: 0, roll_rate: 0, spread: 28, beams: 6 }, duration_beats: 0, note: "the signature: the bar to the sky on the pickup" });
          if (b.may("strobes")) { b.cueProg(["strobes#1"], h.bar, 4, "flash"); b.spend({ strobes: 1 }); }
          b.cue({ bar: down.bar, beat: 2, roles: ["bar-lasers"], action: "laser", params: { intensity: 0 }, duration_beats: 7 });
          if (down.bar + 2 < ctx.bar + ctx.bars) b.cue({ bar: down.bar + 1, beat: 3, roles: ["bar-lasers"], action: "laser", params: { job: "over-crowd", fan: 0 }, duration_beats: 6, note: "the bar sinks back over the crowd as the boom rings out" });
        }
        if (down.bar >= ctx.bar + ctx.bars + 1) continue;
        // on the passage's own downbeat the look is arriving: the burst is a flash where the mounts stand
        const onDownbeat = (down.bar === ctx.bar && down.beat === 1) || down.bar >= ctx.bar + ctx.bars;
        for (const r of free) {
          b.cue({ bar: down.bar, beat: down.beat, roles: [r], action: "laser", params: onDownbeat ? { intensity: 1, colours: [c.white, c.primary], mask: "all" } : { job: r === "side-lasers" || r === "house-lasers" ? "over-crowd" : "sky", fan: 0, intensity: 1, colours: [c.white, c.primary], mask: "all", ring: 0, roll: 0, roll_rate: 0, ripple: null, blade: 0, spread: 50 }, duration_beats: 0, note: "every free mount bursts on the downbeat" });
          b.cue({ bar: down.bar, beat: down.beat + 1 > 4 ? 4 : down.beat + 1, roles: [r], action: "laser", params: { intensity: 0 }, duration_beats: 7 });
        }
        b.cue({ bar: down.bar, beat: down.beat, roles: ["shafts"], action: "intensity", params: { value: 0.9 }, duration_beats: 0 });
        b.cue({ bar: down.bar, beat: down.beat + 0.25, roles: ["shafts"], action: "intensity", params: { value: 0.05 }, duration_beats: 8 });
      }
      return b.done();
    },
  },
];

export { runs };
