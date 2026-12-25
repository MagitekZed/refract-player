// The title card at the start (docs/SHOW-LANGUAGE.md section 7, item 6: "the title card at the start and the end"): the
// intro treatments bring it (the title stage, the beatless opening's second half), but a song that starts straight into
// its verse has no intro to carry it. Then the first passage carries it as a layer: the title in the song's face on the
// wall from its second beat, for that passage (the next look brings its own wall). Every target sheet opened on its title.
import type { Treatment } from "../library/types.ts";
import { Frag } from "../library/treatments/kit.ts";
import { coverTitle } from "../library/walls.ts";

export const TITLE_CARD: Treatment = {
  id: "title.card", kind: "layer",
  tags: { classes: ["still", "slow", "mid", "fast", "frantic"], fns: ["verse", "chorus", "drop", "instrumental", "breakdown", "build", "bridge", "break", "hole", "outro", "intro"], from: [{ sheet: "sk8er-boi", looks: ["intro"] }, { sheet: "someone-like-you", looks: ["intro"] }, { sheet: "children", programmes: ["title-in"] }], note: "the title card on a song that starts with no intro: the title in the song's face on the wall over its first passage" },
  write(ctx) {
    const b = new Frag(ctx, "title.card");
    const f = ctx.song.face;
    b.cue({ bar: ctx.bar, beat: 2, roles: "wall", action: "wall", params: { programme: "title", text: "$title", font: f.font, ...(f.weight ? { weight: f.weight } : {}), ...(f.style ? { style: f.style } : {}), size: 0.4, ...coverTitle(ctx.song), intensity: 1, hex: ctx.song.palette.base.secondary, light: 0.06, in: 4, out: 6 }, duration_beats: 0, note: ctx.song.cover ? "the title, the album art first: the song starts with no intro" : "the title: the song starts with no intro" });
    return b.mark(ctx.bar, "the title").done();
  },
};
