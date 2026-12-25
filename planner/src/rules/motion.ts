// The motion scheme (the owner on the generated Amaranth and Sk8er Boi, 2026-11-09: "we really aren't utilizing
// everything that we have to offer. most of the song is relatively static as far are rotation and motion goes. i think
// we need to come up with a much more dynamic and lively design scheme"). Measured (rig/scripts/motion.ts), the first
// generated Amaranth stood still (under a fifth of what was lit moving) for three quarters of the song and its lasers
// turned a fourteenth of their lit time; the hand-written sheets were little livelier, so the bar is past them.
//
// Every passage of the mid class and up gets a drive (Ctx.drive, 0..1) from its class, its function and its level:
// the library's lasers then feature more mounts at once on quicker clocks, every backing fan turns or ripples while its
// beams step, more rows of heads take a shape each phrase, and a hard-driven passage lands a sweep every fourth bar.
// And the rows of heads a passage leaves idle (a verse's treatment shapes few) take shapes of their own phrase by phrase
// (`motion.heads`). The slow class gets a gentle drive (its heads drift, sway and circle slowly; its lasers stay as the
// library has them, one mount at a time), the still class none (Someone Like You's stillness is its design).
import type { Treatment, RoleRef, RoleLook, Cls, SectionFn } from "../library/types.ts";
import { HEAD_ROLES, LASER_ROLES } from "../library/types.ts";
import { Frag, growthOf, overSlew, shortestBeat, slewsOf } from "../library/treatments/kit.ts";
import { make } from "../library/programmes.ts";
import { LOOK_BY_ID } from "../library/looks.ts";
import { hashKey } from "../library/rng.ts";
import type { Passage } from "./passages.ts";

/** The drive of a class at a passage of middling level and function. */
export const BASE_DRIVE: Partial<Record<Cls, number>> = { slow: 0.3, mid: 0.6, fast: 0.72, frantic: 0.85 };
/** What a function adds to it: the big passages up, the quiet ones down. */
const FN_DRIVE: Record<SectionFn, number> = { chorus: 0.25, drop: 0.3, instrumental: 0.2, verse: 0, bridge: -0.1, build: 0.1, breakdown: -0.25, intro: -0.25, outro: -0.2, break: 0, hole: 0 };

/** A passage's drive (undefined in the quiet classes: the library as judged there). */
export function driveOf(p: Passage, cls: Cls): number | undefined {
  const base = BASE_DRIVE[cls];
  if (base === undefined) return undefined;
  const d = base + FN_DRIVE[p.fn] + 0.3 * (p.level - 0.5);
  return Math.round(Math.max(0.15, Math.min(1, d)) * 100) / 100;
}

const base = (r: string) => r.split(/[#:]/)[0];
/** The shapes a row of heads may take by class: waves, circles, pan swings, can-cans, scissors (the library's); in a
 *  passage of low drive (an intro, a breakdown) the slow ones (a tilt wave over four bars, drifts, halos, sways). */
const GENTLE: Partial<Record<Cls, { id: string; args?: Record<string, number> }[]>> = {
  slow: [{ id: "drift-tilt" }, { id: "halo" }, { id: "sway" }],
  mid: [{ id: "drift-tilt" }, { id: "halo" }, { id: "sway" }, { id: "tilt-wave", args: { beats: 16 } }],
  fast: [{ id: "tilt-wave", args: { beats: 16 } }, { id: "pan-wave" }, { id: "tilt-wave", args: { beats: 8 } }],
  frantic: [{ id: "tilt-wave", args: { beats: 8 } }, { id: "pan-wave" }, { id: "circle" }],
};
const MENU: Partial<Record<Cls, string[]>> = {
  slow: ["drift-tilt", "halo", "sway"],
  mid: ["tilt-wave", "circle", "pan-wave", "halo", "scissors"],
  fast: ["tilt-wave", "circle", "pan-wave", "can-can", "scissors"],
  frantic: ["circle", "can-can", "tilt-wave", "pan-wave", "scissors"],
};
/** The fastest a shape on a row of heads may peak (degrees a second): four fifths of the spot class's tilt slew (the
 *  rig's 160), measured on the bar's own beats (a double-time stretch halves them: Sandstorm's). */
const PEAK = 128;

/** A shape's peak speed on the bar it starts in (degrees a second), from the programme it makes. */
function peakOf(ctx: import("../library/types.ts").Ctx, id: string, args: Record<string, number>, bar: number): number {
  const p = make(id, { cls: ctx.cls, tempo: ctx.song.tempo, ...args });
  if (p.action !== "shape" || p.params.channel === "intensity") return 0;
  const x = ctx.reading.bars[bar];
  const beat = x ? (x.end - x.start) / Math.max(1, x.beats) : 60 / Math.max(40, ctx.song.tempo);
  const size = Math.max(Number(p.params.size ?? 0), Number(p.params.size_tilt ?? 0));
  return (2 * Math.PI * size) / (Number(p.params.speed ?? 4) * beat);
}
/** Whether a row's heads can follow a shape from the downbeat of `bar` for `beats` beats: under PEAK on that bar's own
 *  beats, and never past their class's slew on any beat it runs over (the rig turns a cycle every `speed` beats of the
 *  map's grid however long each beat is: Sandstorm's build at 16 ran into bar 19's short beats at 260 degrees a second
 *  on pan, Becoming Insane's at 68 into bar 70's at 175 on tilt). */
function follows(ctx: import("../library/types.ts").Ctx, row: RoleRef, id: string, args: Record<string, number>, bar: number, beats: number): boolean {
  if (peakOf(ctx, id, args, bar) > PEAK) return false;
  const p = make(id, { cls: ctx.cls, tempo: ctx.song.tempo, ...args });
  if (p.action !== "shape") return true;
  return !overSlew(p.params, 60 / shortestBeat(ctx.map, bar, 1, beats), 1, slewsOf(row));
}

/** Rows that do not wave: the singer's spot and the wash on the band. */
const STILL_ROWS = new Set(["spot", "wash"]);

export const MOTION_HEADS: Treatment = {
  id: "motion.heads", kind: "layer",
  tags: { classes: ["slow", "mid", "fast", "frantic"], fns: ["verse", "chorus", "drop", "instrumental", "bridge", "breakdown", "intro", "outro", "build"], from: [{ sheet: "sk8er-boi", programmes: ["tilt-wave", "circle", "can-can", "pan-wave", "scissors"] }, { sheet: "becoming-insane", programmes: ["circle", "can-can"] }, { sheet: "sandstorm", programmes: ["circle-4", "tilt-wave-4"] }], note: "the motion scheme's heads: the lit rows a passage leaves idle take a shape each phrase, as many rows as its drive says, in turn" },
  write(ctx) {
    const b = new Frag(ctx, "motion.heads");
    const look = ctx.under ? LOOK_BY_ID[ctx.under] : undefined;
    const menu = MENU[ctx.cls];
    if (!look || !menu || ctx.drive === undefined || ctx.bars < 4) return b.done();
    const gentle = ctx.drive < 0.4 ? GENTLE[ctx.cls]! : null;
    const g = growthOf(ctx);
    const shaped = ctx.shaped ?? [];
    const free = (ref: string) => !shaped.some((t) => t.startsWith("@") || t === ref || base(t) === ref || t === base(ref));
    const rows = (Object.entries(look.roles) as [RoleRef, RoleLook][]).filter(([ref, r]) => r.level > 0 && (r.from ?? 0) <= g && (HEAD_ROLES as readonly string[]).includes(base(ref)) && !STILL_ROWS.has(base(ref)) && free(ref)).map(([ref]) => ref);
    if (!rows.length) return b.done();
    // (as many rows as the drive says; from a drive of 0.6 every idle row)
    const n = Math.max(1, Math.min(rows.length, ctx.drive >= 0.6 ? rows.length : Math.round(ctx.drive * rows.length * 1.25)));
    const s0 = hashKey(ctx.song.seed, `motion:${ctx.bar}`);
    for (let k = 0, p = 0; k <= ctx.bars - 2; k += 4, p++) {
      for (let i = 0; i < n; i++) {
        const row = rows[(p * n + i + s0) % rows.length];
        const dur = Math.min(16, (ctx.bars - k) * 4);
        const choices = gentle ?? menu.map((id) => ({ id, args: undefined as Record<string, number> | undefined }));
        // the shape the turn asks for, or the next one the heads can follow on this bar, or a tilt wave slowed until
        // they can
        let pickd: { id: string; args?: Record<string, number> } | null = null;
        for (let t = 0; t < choices.length && !pickd; t++) { const c = choices[(s0 + p * 3 + i + t) % choices.length]; if (follows(ctx, row, c.id, c.args ?? {}, ctx.bar + k, dur)) pickd = c; }
        for (let beats = 8; !pickd && beats <= 64; beats *= 2) if (follows(ctx, row, "tilt-wave", { beats }, ctx.bar + k, dur)) pickd = { id: "tilt-wave", args: { beats } };
        if (pickd) b.cueProg([row], ctx.bar + k, 1, pickd.id, { ...(pickd.args ?? {}), duration: dur });
      }
    }
    return b.done();
  },
};

/** The laser mounts a passage's lit set may turn over to (not the side walls': the owner's, for good), and where each is
 *  aimed when it comes in. */
const SET_ROLES: RoleRef[] = ["centre-lasers", "stage-lasers", "pillar-lasers", "high-lasers", "house-lasers", "deck-lasers", "bar-lasers"];
const SET_JOB: Record<string, "over-crowd" | "sky" | "at-stage" | "cross-room" | "floor"> = { "stage-lasers": "over-crowd", "high-lasers": "sky", "house-lasers": "at-stage", "deck-lasers": "sky", "bar-lasers": "over-crowd", "centre-lasers": "over-crowd", "pillar-lasers": "cross-room" };

/** Where the centre truss's row is aimed when the hand-over brings it into a passage (the owner on the emitters tour,
 *  2026-11-11: "i didn't see the center truss lasers pointing down very often, which could add more of another
 *  dimension"): two passages in three it comes in pointing down, onto the middle of the house (its own `floor`) where
 *  the rules drive the passage hard, onto the deck in front of the band (`at-stage`) where they drive it gently; every
 *  third straight out over the heads, as it always came. The passages it is brought into take the turns, in song order. */
export function centreJob(ctx: import("../library/types.ts").Ctx): "over-crowd" | "floor" | "at-stage" {
  const n = ctx.memo ? (ctx.memo.centre = (ctx.memo.centre ?? 0) + 1) - 1 : 0;
  if (n % 3 === 2) return "over-crowd";
  return (ctx.drive ?? 0) >= CENTRE_FLOOR ? "floor" : "at-stage";
}
/** The drive from which the hand-over brings the centre row down onto the crowd rather than the deck. */
export const CENTRE_FLOOR = 0.6;
/** The formation a mount brought in wears: the bar its small fans, the pillars their upright gate (flat, from the house
 *  they read as two lines), the rest a fan. */
const SET_FORM: Record<string, "bar-fan" | "gate" | "fan"> = { "bar-lasers": "bar-fan", "pillar-lasers": "gate" };

/** The backing motions the lasers of a passage with no laser routine of its own take in turn (as laserMotion's own:
 *  a turn, a sway across the stage, a ripple, a nod). */
const BACKING = ["turn", "sway", "ripple", "nod"] as const;

/** The lasers of a driven passage whose treatment runs no laser routine (the owner, 2026-11-10, on One's bars 15 to 30
 *  under breakdown.night: "the same action for 15 bars", and on another seed "the spinning lasers for the whole time,
 *  just slower": the look's formation kept its own ripple or spin for the passage). Every lit fan, the look's and the
 *  ones the passage brings in, changes its motion at every fourth bar, the mounts out of step with each other; a fan
 *  that plays a part only sways and nods (its beams are on the notes). The mid class and up. */
export const MOTION_LASERS: Treatment = {
  id: "motion.lasers", kind: "layer",
  tags: { classes: ["mid", "fast", "frantic"], fns: ["intro", "verse", "chorus", "drop", "instrumental", "bridge", "breakdown", "outro"], from: [{ sheet: "sandstorm", programmes: ["turn-slow", "lens-sweep"] }, { sheet: "becoming-insane", programmes: ["scan-wave", "sheet-spin"] }, { sheet: "children", programmes: ["canopy-ripple"] }], note: "the motion scheme's lasers where the passage runs none of its own: every lit fan turns, sways, ripples or nods by phrase, the mounts out of step" },
  write(ctx) {
    const b = new Frag(ctx, "motion.lasers");
    const look = ctx.under ? LOOK_BY_ID[ctx.under] : undefined;
    if (!look || ctx.drive === undefined || ctx.bars < 2) return b.done();
    const g = growthOf(ctx);
    const isLaser = (ref: string) => (LASER_ROLES as readonly string[]).includes(base(ref)) && base(ref) !== "side-lasers";
    const roles = look.roles as Partial<Record<RoleRef, RoleLook>>;
    const lit = [...new Set([
      ...(Object.entries(roles) as [RoleRef, RoleLook][]).filter(([ref, r]) => r.level > 0 && (r.from ?? 0) <= g && isLaser(ref)).map(([ref]) => ref),
      ...(ctx.touched ?? []).filter((ref) => !ref.startsWith("@") && isLaser(ref)),
    ])];
    const s0 = hashKey(ctx.song.seed, `motion.lasers:${ctx.bar}`);
    const drive = ctx.drive;
    // the lit set turns over (the owner, 2026-11-10: "it's still not great to have those same lasers on constantly for
    // 15 bars. it should switch to another set"): every fourth bar half the lit mounts (those longest lit) hand over to
    // those longest dark, which arrive set up and aimed; a mount playing a part stays
    const period = 4;
    const fixed = lit.filter((r) => !!roles[r]?.keys);
    let set = lit.filter((r) => !fixed.includes(r));
    const dark = SET_ROLES.filter((r) => !lit.includes(r) && !lit.some((x) => base(x) === r));
    const on = new Map<RoleRef, [number, number][]>();   // each mount's lit stretches, in bars from the passage's start
    for (const r of lit) on.set(r, [[0, ctx.bars]]);
    const level = Math.round((0.35 + 0.25 * drive) * 100) / 100;
    // (the centre row's aim for the passage, taken once, the first time it is brought in)
    let centre: ReturnType<typeof centreJob> | null = null;
    if (set.length && dark.length) for (let k = period; k <= ctx.bars - 3; k += period) {
      const swaps = Math.min(dark.length, Math.max(1, Math.ceil(set.length / 2)));
      const handed: string[] = [];
      for (let x = 0; x < swaps; x++) {
        const out = set.shift()!, inn = dark.shift()!;
        set.push(inn); dark.push(out);
        const o = on.get(out)!; o[o.length - 1][1] = k;
        (on.get(inn) ?? on.set(inn, []).get(inn)!).push([k, ctx.bars]);
        const job = base(inn) === "centre-lasers" ? (centre ??= centreJob(ctx)) : SET_JOB[base(inn)] ?? "over-crowd";
        if (!(roles[inn]?.level ?? 0)) b.setUp(inn, { level: 0, job, formation: [SET_FORM[base(inn)] ?? "fan"], slots: ["primary", "secondary"] });
        b.cueProg([out], ctx.bar + k, 1, "laser-out", { beats: 2 });
        b.cueProg([inn], ctx.bar + k, 1, "laser-in", { value: level, beats: 2 });
        handed.push(`${base(out)} to ${base(inn)}${base(inn) === "centre-lasers" && job !== "over-crowd" ? (job === "floor" ? " (down onto the house)" : " (down onto the deck)") : ""}`);
      }
      b.mark(ctx.bar + k, `the lasers hand over (${handed.join(", ")})`);
    }
    // (a mount brought in for the passage goes out with it, so the next look finds it as the look left it)
    for (const [r, spans] of on) if (!lit.includes(r) && spans.some(([, z]) => z === ctx.bars)) b.cueProg([r], ctx.bar + ctx.bars - 1, 3, "laser-out", { beats: 2 });
    const lit2 = [...on.keys()];
    lit2.forEach((r, i) => {
      const keys = !!roles[r]?.keys;
      const sign = i % 2 ? -1 : 1;
      for (let k = 0, t = 0; k <= ctx.bars - 2; k += 4, t++) {
        if (!on.get(r)!.some(([a, z]) => k >= a && k < z)) continue;
        let kind: (typeof BACKING)[number] = BACKING[(s0 + i + t) % BACKING.length];
        if (keys && (kind === "turn" || kind === "ripple")) kind = kind === "turn" ? "sway" : "nod";
        const dur = Math.min(16, (ctx.bars - k) * 4);
        if (kind === "turn") b.cueProg([r], ctx.bar + k, 2, "fan-turn", { value: Math.round(sign * (10 + 40 * drive) * 10) / 10 });
        else if (kind === "ripple") b.cueProg([r], ctx.bar + k, 2, "fan-ripple", {});
        else {
          b.cueProg([r], ctx.bar + k, 2, "fan-calm", {});
          // (a sway or a nod the fans can follow on this bar: slowed by octaves on a double-time stretch)
          let beats = 8; while (beats < 64 && peakOf(ctx, kind === "sway" ? "fan-sway" : "fan-nod", { beats }, ctx.bar + k) > PEAK) beats *= 2;
          b.cueProg([r], ctx.bar + k, 2, kind === "sway" ? "fan-sway" : "fan-nod", { beats, duration: dur });
        }
      }
    });
    return b.done();
  },
};
