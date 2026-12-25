// The colour turns at the phrase (the owner on the first generated Sk8er Boi, 2026-11-09: "a little boring"; the rule
// from the Sk8er Boi target show's first watch, 2026-11-08: "the section is the frame; the phrase is where the content
// changes"). The library moves the lasers and the heads' shapes at the phrase turns; where nothing else recolours a long
// passage, its colours stood still for sixteen or thirty bars (the hand-written Sk8er Boi changed colour five times as
// often as the first generated one). So in the busy classes and the mid, at every eighth bar of a passage of ten bars
// or more, the heads wearing the look's two colours trade them over two beats, and trade back at the next eighth bar:
// the picture holds, its colours answer each other by phrase (the hook's call and response, chorus.full's trade, as a
// rule over every passage). Not on a passage that develops (layer.develop has its own flip), a turn, an intro or an
// outro, and never on a row the passage colours itself.
import type { Treatment, RoleRef, RoleLook, Cls } from "../library/types.ts";
import { HEAD_ROLES } from "../library/types.ts";
import { Frag, growthOf } from "../library/treatments/kit.ts";
import { LOOK_BY_ID } from "../library/looks.ts";
import { FAMILY } from "../reading/sections.ts";

const base = (r: string) => r.split(/[#:]/)[0];
const QUIET = (c: Cls) => c === "still" || c === "slow";

export const PHRASE_COLOUR: Treatment = {
  id: "phrase.colour", kind: "layer",
  tags: { classes: ["mid", "fast", "frantic"], fns: ["verse", "chorus", "drop", "instrumental", "bridge", "breakdown"], from: [{ sheet: "sk8er-boi", looks: ["chorus"], programmes: ["trade-pink", "trade-white"] }, { sheet: "children", looks: ["lift"] }], note: "the colour turns at the phrase: every eighth bar of a long passage the heads wearing the look's two colours trade them, and trade back at the next" },
  write(ctx) {
    const b = new Frag(ctx, "phrase.colour");
    const look = ctx.under ? LOOK_BY_ID[ctx.under] : undefined;
    if (!look || QUIET(ctx.cls) || ctx.bars < 10) return b.done();
    const g = growthOf(ctx);
    const dyed = ctx.coloured ?? [];
    const free = (ref: string) => !dyed.some((t) => t.startsWith("@") || t === ref || base(t) === ref || t === base(ref));
    const rows = (Object.entries(look.roles) as [RoleRef, RoleLook][]).filter(([ref, r]) => r.level > 0 && (r.from ?? 0) <= g && (r.slot === "primary" || r.slot === "secondary") && (HEAD_ROLES as readonly string[]).includes(base(ref)) && free(ref));
    if (rows.length < 2 || !rows.some(([, r]) => r.slot === "primary") || !rows.some(([, r]) => r.slot === "secondary")) return b.done();
    const c = ctx.song.palette.scene(look.id, FAMILY[look.tags.fns?.[0] ?? "verse"] ?? "mid");
    let traded = false;
    for (let k = 8; k <= ctx.bars - 2; k += 8) {
      traded = !traded;
      for (const [ref, r] of rows) {
        const own = r.slot === "primary" ? c.primary : c.secondary, other = r.slot === "primary" ? c.secondary : c.primary;
        b.cueProg([ref], ctx.bar + k, 1, "tint", { hex: traded ? other : own, beats: 2 });
      }
      b.mark(ctx.bar + k, traded ? "colours trade" : "colours back");
    }
    return b.done();
  },
};
