// Where a beam design may be worn (the owner, 2026-11-15, having watched the six designs of
// planner/src/library/beams.ts on their tour: "lets keep all six, they look good").
//
// The rule:
//
//   - a busy song (mid, fast, frantic): each of its big passages (a chorus, a drop, an instrumental) of eight bars and
//     more may wear a design on its first phrase, but not a solo's passage (there the lasers play the solo and the
//     picture is theirs). Its designs are the busy classes' five (pillars, tent, weave, crown, steps; the steps only
//     where the song has a kick), in an order drawn from the seed.
//   - a quiet song (still, slow): a verse after the song's first, a bridge or an instrumental of eight bars and more
//     may, two of them a song at the most. Its designs are the quiet classes' (the searchlights, which are theirs alone, first;
//     then the crown, and in a slow song the pillars), and never on a passage that wears a vocal design: there the
//     lasers follow the voice and the picture is theirs.
//   - which design a passage wears is not decided here but as the show is written (the library's writeShow): the next
//     of the song's order not yet worn, where the passage turns out to have room (its first section runs the eight
//     bars and holds no laser design's phrase; beams.ts `beamRoom`). So a song shows each design once before any comes
//     round again, and a passage the lasers' own design has taken wears none.
//   - everywhere else the beams are where their looks have them, as they were.
//
// What a design does to the passage it is worn on is the library's (beams.ts `wearBeams`): the two rows for eight
// bars, out of the dark and handed back, the wide shot, and nothing else.
import type { Cls, SectionFn, Song } from "../library/types.ts";
import type { Placement } from "../library/index.ts";
import { BEAM_BARS, BEAM_DESIGNS } from "../library/beams.ts";
import { shuffle } from "../library/rng.ts";

export const BEAMS = {
  busy: { classes: ["mid", "fast", "frantic"] as Cls[], fns: ["chorus", "drop", "instrumental"] as SectionFn[] },
  /** a quiet song's: a verse only after the song's first, and so many a song at the most */
  quiet: { classes: ["still", "slow"] as Cls[], fns: ["verse", "bridge", "instrumental"] as SectionFn[], max: 2, first: "searchlights" },
  bars: BEAM_BARS,
};

/** The song's order of beam designs: those of its class whose lane it carries, drawn by the seed; a quiet song's
 *  own first. */
export function beamOrder(song: Pick<Song, "cls" | "seed" | "lanes">): string[] {
  const mine = BEAM_DESIGNS.filter((d) => d.classes.includes(song.cls) && (!d.needs || song.lanes.has(d.needs))).map((d) => d.id);
  const order = shuffle(song.seed, "beam designs", mine);
  if (!BEAMS.quiet.classes.includes(song.cls) || !order.includes(BEAMS.quiet.first)) return order;
  return [BEAMS.quiet.first, ...order.filter((id) => id !== BEAMS.quiet.first)];
}

/** What each placement may wear (undefined: nothing), in the placements' order. */
export function beamPlaces(song: Pick<Song, "cls" | "seed" | "lanes">, placements: Pick<Placement, "fn" | "bar" | "bars" | "cls" | "vocal" | "solo">[]): (NonNullable<Placement["beams"]> | undefined)[] {
  const designs = beamOrder(song);
  if (!designs.length) return placements.map(() => undefined);
  const quiet = BEAMS.quiet.classes.includes(song.cls);
  const kind = quiet ? BEAMS.quiet : BEAMS.busy;
  const firstVerse = placements.filter((p) => p.fn === "verse").reduce((m, p) => Math.min(m, p.bar), Infinity);
  return placements.map((p) => {
    if (!kind.classes.includes(p.cls ?? song.cls) || !kind.fns.includes(p.fn) || p.bars < BEAMS.bars || p.vocal || p.solo) return undefined;
    if (quiet && p.fn === "verse" && p.bar === firstVerse) return undefined;
    return quiet ? { designs, max: BEAMS.quiet.max } : { designs };
  });
}
