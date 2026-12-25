// Transitions into a moment (the owner on the generated Children, 2026-11-10: "there's an opportunity for a good
// transition in bar 33-34, but everything just abruptly shifts to a new scene without a transition ... the top truss
// lasers spinning and then they just shut off to a nearly static scene for a bar"). A hole or a break wears a hold look
// that drops the lasers at once (the glimmer: every laser at 0, no fade); the passage before it now winds into it over
// its last bar: its lit fans slow their turn on the downbeat, stop it two beats from the end and fade out over those
// two, so the moment arrives as the end of a gesture rather than a cut. (They do not gather to a point: the next
// look's hold puts their spread back, which the slow class's fans cannot travel in a beat.) Not after a build (the riser has its own
// way into the hole: black on the last beat), and not into a moment that is itself a stop on the downbeat.
import type { Treatment, RoleRef, RoleLook } from "../library/types.ts";
import { LASER_ROLES } from "../library/types.ts";
import { Frag, growthOf } from "../library/treatments/kit.ts";
import { LOOK_BY_ID } from "../library/looks.ts";

export const TRANSITION_WIND: Treatment = {
  id: "transition.wind", kind: "layer",
  tags: { classes: ["slow", "mid", "fast", "frantic"], fns: ["intro", "verse", "chorus", "drop", "instrumental", "bridge", "breakdown", "outro"], from: [{ sheet: "children", looks: ["float", "tide"], bars: [[33, 34]] }, { sheet: "sk8er-boi", looks: ["riser"], bars: [[100, 101]] }], note: "the wind into a moment: the lit fans slow their turn, stop it and fade out over the passage's last bar, into the hole or the break after it" },
  write(ctx) {
    const b = new Frag(ctx, "transition.wind");
    const look = ctx.under ? LOOK_BY_ID[ctx.under] : undefined;
    if (!look || ctx.bars < 2) return b.done();
    const g = growthOf(ctx);
    const isLaser = (ref: string) => (LASER_ROLES as readonly string[]).includes(ref.split(/[#:]/)[0]);
    // the fans the look lights, and those the passage brings in itself (a breakdown's high fans joining halfway)
    const lit = [...new Set([
      ...(Object.entries(look.roles) as [RoleRef, RoleLook][]).filter(([ref, r]) => r.level > 0 && (r.from ?? 0) <= g && isLaser(ref)).map(([ref]) => ref),
      ...(ctx.touched ?? []).filter((ref) => !ref.startsWith("@") && isLaser(ref)),
    ])];
    if (!lit.length) return b.done();
    const last = ctx.bar + ctx.bars - 1;
    const n = ctx.reading.bars[last]?.beats ?? 4;
    b.cue({ bar: last, beat: 1, roles: lit, action: "laser", params: { roll_rate: 6 }, duration_beats: 0, note: "winding into the moment: the turn slows" });
    b.cue({ bar: last, beat: Math.max(1, n - 1), roles: lit, action: "laser", params: { roll_rate: 0 }, duration_beats: 0 });
    b.cueProg(lit, last, Math.max(1, n - 1), "laser-out", { beats: 2 });
    return b.mark(last, "winding in").done();
  },
};
