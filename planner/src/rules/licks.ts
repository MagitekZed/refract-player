// A lick's statement (the owner, 2026-11-15, on the short punchy guitar licks of Orianthi's According to You: "a quick
// version of a guitar solo"; and of how it should play: "even more aggressively/loudly (more lasers/energy/etc.) than
// in a solo, if it's three bars or less. it can be a statement piece").
//
// The reading says where a lick is (reading/solos.ts `readLicks`: a fast, loud run of a part over its own ceiling,
// three bars at the most). A solo is drawn as its line on two laser rows (kit.ts `solo.figures`). A lick is louder
// than that, for its few bars and no longer, and its line is the brightest thing in the room:
//
//   - the line: the first laser row the passage leaves dark (the stage's, else the centre truss's, the high row, the
//     house's, the deck's, and where all five are the passage's, the side pillars' or the lighting bar's) plays the
//     lick itself at full, white, its beams stepping on the lick's own notes (two a note, across the fan and back, the
//     steps behind it trailing off). No library look lights the centre truss's row, so the line is there unless the
//     passage brings that row in itself;
//   - the highlight: every other row the passage leaves dark comes in white too, but low and thin (its outer and inner
//     beams, at LICK.around), and the rows the passage itself lights are taken down while the lick plays (a dip, which
//     gives them back), further than that (LICK.under), since they stand as whole fans: a frantic drop's own lasers
//     outnumbered the line seven to one at the highlight's level (Becoming Insane's bar 96);
//   - everything lit answers each note: an accent on the lick's notes on every lit spot and laser, so the highlight
//     pulses with the line;
//   - the lasers' power is lifted for it (the dials read the passage's label, where the lick is named as the laser
//     design it is; a beam design keeps clear of it for the same reason);
//   - and it is over with the lick: the rows that came in for it go out on its last beat.
//
// The owner watched the first cut on Rebel Yell (2026-11-15): "it looks pretty good, but there's one issue that the
// laser that plays the actual note is drowned out by the other lights. i like the bright intense direction, but i think
// it's just a little too strong. it should be a bright highlight that compliments the laser playing the lick, not that
// is so bright, you can't see the lick (the pulsing is well in time though and looks good)". Measured there, the line
// carried 7 to 22 % of the lasers' light and a lit beam of it was no brighter than one of the rest; in Sultans of Swing
// and Another Woman no row played the notes at all (the stage's row was the look's, and only it could be the line).
//
// It is a layer on whatever passage the lick falls in (a drum break, a chorus's last bar, a one-bar hold), in the busy
// classes only: a quiet song spends nothing. Where a lick runs over two passages each plays its own bars of it.
import type { Ctx, RoleLook, RoleRef, Treatment } from "../library/types.ts";
import { LASER_ROLES } from "../library/types.ts";
import type { Lick } from "../reading/types.ts";
import { Frag } from "../library/treatments/kit.ts";
import { LOOK_BY_ID } from "../library/index.ts";
import { RESTED } from "../library/cast.ts";
import { notesOf } from "../reading/signal.ts";

/** The laser rows a lick may bring in, in the order the line is given to the first of them the passage leaves dark,
 *  and where each is set up. */
export const LICK_ROWS: { ref: RoleRef; set: Partial<RoleLook> }[] = [
  { ref: "stage-lasers", set: { level: 0, job: "over-crowd", formation: ["keyboard"], slots: ["white"] } },
  { ref: "centre-lasers", set: { level: 0, job: "over-crowd", formation: ["fan"], slots: ["white"] } },
  { ref: "high-lasers", set: { level: 0, job: "over-crowd", formation: ["fan"], slots: ["white"] } },
  { ref: "house-lasers", set: { level: 0, job: "at-stage", formation: ["fan"], slots: ["white"] } },
  { ref: "deck-lasers", set: { level: 0, job: "sky", formation: ["fan"], slots: ["white"] } },
];
/** Rows that may carry the line where the five are all the passage's own, never the highlight. */
export const LINE_ONLY: { ref: RoleRef; set: Partial<RoleLook> }[] = [
  { ref: "pillar-lasers", set: { level: 0, job: "cross-room", formation: ["fan"], slots: ["white"] } },
  { ref: "bar-lasers", set: { level: 0, job: "over-crowd", formation: ["fan"], slots: ["white"] } },
];
/** The line's level, the highlight's (the rows that come in around it), and what the rows the passage lights are
 *  taken down to; the beams of a highlight row that are lit (the outer and the inner: `set` places, 0 the edge, 1 the
 *  middle);
 *  the accent each note puts on what is lit (a gain, falling in under half a beat). A solo's rows come in at 0.6. */
export const LICK = {
  line: 1, around: 0.4, under: 0.25, beams: [0, 1], gain: 1.2, release: 0.4,
  classes: ["mid", "fast", "frantic"] as Ctx["cls"][],
};

/** The licks that have a bar in a passage. */
export const licksIn = (licks: Lick[] | undefined, p: { bar: number; bars: number }): Lick[] => (licks ?? []).filter((x) => x.bars[0] <= p.bar + p.bars - 1 && x.bars[1] >= p.bar);

export const lickTag = (lick: Pick<Lick, "lane" | "notes">, bar: number, line?: RoleRef) => `design lick @${bar}: the ${lick.lane}'s lick (${lick.notes} notes)${line ? `, played on the ${line}` : ""}, a highlight around it`;

export const LICK_STATEMENT: Treatment = {
  id: "lick.statement", kind: "layer",
  tags: { classes: LICK.classes, fns: ["verse", "chorus", "drop", "instrumental", "bridge", "breakdown", "break", "build", "hole"], from: [{ sheet: "sk8er-boi", looks: ["chorus"], programmes: ["v-hit", "seq-lr-b2", "seq-rl-b4"] }, { sheet: "becoming-insane", looks: ["guitar"] }], note: "a lick's statement: for a lick's one to three bars one free laser row plays its notes at full, white, the rest of the lasers a lower, thinner highlight around it pulsing on each note; louder than a solo, and over with the lick" },
  write(ctx) {
    const b = new Frag(ctx, "lick.statement");
    if (!LICK.classes.includes(ctx.cls)) return b.done();
    const look = ctx.under ? LOOK_BY_ID[ctx.under] : undefined;
    const barOf = (i: number) => ctx.reading.bars.find((x) => x.i === i);
    // the rows the passage leaves dark: its look does not light them and it neither brings them in nor changes them
    const base = (r: string) => r.split(/[#:]/)[0];
    const lit = (r: RoleRef) => look?.kind === "frame" && (look.roles[r]?.level ?? 0) > 0;
    const open = (row: { ref: RoleRef }) => !lit(row.ref) && !(ctx.touched ?? []).some((r) => base(r) === row.ref);
    const line = [...LICK_ROWS, ...LINE_ONLY].find(open);
    const free = [...LICK_ROWS.filter(open).filter((row) => row !== line), ...(line ? [line] : [])].sort((x, y) => (x === line ? -1 : y === line ? 1 : 0));
    for (const lick of licksIn(ctx.reading.licks, ctx)) {
      const k0 = Math.max(lick.bars[0], ctx.bar), k1 = Math.min(lick.bars[1], ctx.bar + ctx.bars - 1);
      const b0 = barOf(k0), b1 = barOf(k1);
      if (!b0 || !b1) continue;
      // from its first note, where it starts in this passage (on the quarter beat at or before it)
      const first = lick.bars[0] >= ctx.bar && lick.start > b0.start ? Math.max(1, 1 + Math.floor(((lick.start - b0.start) / (b0.end - b0.start)) * b0.beats * 4 + 1e-6) / 4) : 1;
      let beats = 1 - first; for (let k = k0; k <= k1; k++) beats += barOf(k)?.beats ?? 4;
      // (the part must play in these bars of it: a lick's last bar in another passage may hold none of its notes, and
      // an accent with no hit to follow is a warning)
      const from = b0.start + ((first - 1) / b0.beats) * (b0.end - b0.start);
      if (!notesOf(ctx.map, lick.lane).some((n) => n[0] >= from - 0.02 && n[0] < b1.end)) continue;
      const ends = lick.bars[1] <= k1;                       // it ends in this passage (else the next one carries it on)
      const notes = { pattern: "chase", follow: lick.lane, order: "mirrored", width: 2, depth: 1, line: true, trail: 2, release: 0.5 };
      for (const row of free) {
        const isLine = row === line;
        b.setUp(row.ref, row.set);
        b.cue({ bar: k0, beat: first, roles: [row.ref], action: "laser", params: { intensity: isLine ? LICK.line : LICK.around, mask: isLine ? notes : { pattern: "set", at: LICK.beams }, hex: "#ffffff" }, duration_beats: 0, note: isLine ? "the lick: its line, on its notes" : "the lick: a highlight row in, low and thin" });
        if (ends) b.cue({ bar: k1, beat: b1.beats, roles: [row.ref], action: "laser", params: { intensity: 0 }, duration_beats: 1 });
      }
      // the rows the passage lights itself are taken down to the highlight's level while the lick plays (a dip gives
      // them back; on a dark row it does nothing)
      const others = (LASER_ROLES as readonly RoleRef[]).filter((r) => !(RESTED as readonly string[]).includes(r) && !free.some((x) => x.ref === r));
      if (others.length) b.cue({ bar: k0, beat: first, roles: others, action: "dip", params: { to: LICK.under }, duration_beats: beats, note: "the lick: the passage's own lasers down to a highlight while it plays" });
      b.cue({ bar: k0, beat: first, roles: ["@spots", "@lasers"], action: "accent", params: { follow: lick.lane, gain: LICK.gain, release: LICK.release }, duration_beats: beats, note: "the lick: everything lit lifts on each of its notes" });
      b.mark(k0, lickTag(lick, k0, line?.ref));
    }
    return b.done();
  },
};
