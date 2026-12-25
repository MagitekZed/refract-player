// The camera's shot list across a song (step 3's; docs/SHOW-LANGUAGE.md section 7, item 5: "a show built as a good laser
// show reads from any camera, and the extreme shots are spent like strobes, rarely and on purpose"). The emitter cuts
// with the looks, creeps inside a shot, pushes in through a build and pulls back on a drop; the rules spend the one
// extreme shot: the crowd camera looking up at the full rig, once a song, on the climax. All six target sheets did
// exactly this: the last chorus's or the last drop's second half (Someone Like You 141, Losing My Religion 121,
// Children 185, Sk8er Boi 111, Sandstorm 116, Becoming Insane 237), for four bars (eight in the frantic class).
import type { Cls, Treatment } from "../library/types.ts";
import { Frag } from "../library/treatments/kit.ts";
import type { Reading } from "../reading/types.ts";
import type { Passage } from "./passages.ts";

/** The song that builds past its last chorus to a louder end (the owner on 2026-12-03, of my review of Run Boy Run:
 *  "Build it"): its climax is that end. Run Boy Run's second chorus (2:05, 11 bars, -7.5 LUFS) wore the climax (its look
 *  fully grown, the blinders' hit, the crowd camera) while the finale it climbs to (3:01, 15 bars, -6.5) wore none of
 *  it. A later instrumental, chorus or drop of `bars` bars and more, `louder` LU and more over the last chorus or drop,
 *  is the climax (the loudest of them). `ending` false: the last chorus or drop, as before 2026-12-03. */
export const ENDING = { bars: 8, louder: 1, fns: ["instrumental", "chorus", "drop"] as Passage["fn"][] };

/** The climax: the song's last chorus or drop of eight bars or more (or the louder end it builds to: `ENDING`); else its loudest passage of six bars or more that
 *  is the music at full (a chorus, a drop, an instrumental, a verse: never an intro, a breakdown or an outro, where the
 *  crowd camera would look up at a dark rig). The crowd camera cuts in on the phrase at its middle and leaves a phrase
 *  later, a bar at least before the passage ends. */
export function climaxOf(passages: Passage[], _reading?: Reading, opts: { ending?: boolean } = {}): Passage | null {
  const high = passages.filter((p) => p.bars >= 8 && (p.fn === "chorus" || p.fn === "drop"));
  if (high.length) {
    const last = high[high.length - 1];
    // ... unless the song builds on past it to a louder end (`ENDING`)
    const end = opts.ending === false ? [] : passages.filter((p) => p.bar > last.bar && p.bars >= ENDING.bars && ENDING.fns.includes(p.fn) && p.lufs >= last.lufs + ENDING.louder);
    return end.length ? [...end].sort((a, b) => b.lufs - a.lufs || b.bar - a.bar)[0] : last;
  }
  const full = passages.filter((p) => p.bars >= 6 && ["chorus", "drop", "instrumental", "verse", "bridge"].includes(p.fn));
  return [...full].sort((a, b) => b.lufs - a.lufs || b.bar - a.bar)[0] ?? null;
}

export function crowdShot(passages: Passage[], cls: Cls, reading: Reading, opts: { ending?: boolean } = {}): { bar: number; bars: number } | null {
  const climax = climaxOf(passages, reading, opts);
  if (!climax) return null;
  const bars = cls === "frantic" && climax.bars >= 20 ? 8 : 4;
  const at = climax.bar + Math.floor(climax.bars / 2 / 4) * 4;
  if (at + bars > climax.bar + climax.bars - 1) return climax.bars >= bars + 3 ? { bar: climax.bar + climax.bars - 1 - bars, bars } : null;
  return { bar: at, bars };
}

/** The climax's hit: the blinders into the lens, on the climax's downbeat (Children's 177), or where the climax is a drop
 *  (which has hit its own downbeat) as the crowd camera cuts in (Sk8er Boi's 111); the busy classes and the mid (Children's
 *  one blinder), from the passage's allowance. */
export const CLIMAX_HIT: Treatment = {
  id: "climax.hit", kind: "layer",
  tags: { classes: ["mid", "fast", "frantic"], fns: ["chorus", "drop", "instrumental"], from: [{ sheet: "children", looks: ["lift"], bars: [[177, 177]] }, { sheet: "sk8er-boi", looks: ["chorus"], bars: [[111, 111]] }], note: "the climax's hit: the blinders on its downbeat, or on the phrase the crowd camera cuts in on where the climax is a drop" },
  write(ctx) {
    const b = new Frag(ctx, "climax.hit");
    const at = ctx.fn === "drop" ? ctx.bar + Math.floor(ctx.bars / 2 / 4) * 4 : ctx.bar;
    if (at < ctx.bar + ctx.bars && b.may("blinders")) { b.cueProg(["blinders"], at, 1, "blinder-hit"); b.cueProg(["blinders"], at, 1, "blinder-off"); b.spend({ blinders: 1 }); b.mark(at, "the climax"); }
    return b.done();
  },
};
