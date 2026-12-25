// The night drive's game, its boards (docs/DRIVE-GAME-PLAN.md, step 6): billboards beside the road that say how many rows in
// a row have been got by, and light up as the streak's multiplier rises; until there is a streak they are billboards like
// the city's others. What they say and where they stand is worked out here; city.ts builds and draws them.
import { sAt, sectionAt, upper, type Route } from "./route.ts";
import { STAR, timesAt, type StarPower } from "./game-score.ts";

/** A board (m): how wide and high, how far its middle is from the road's and its foot over it. Its two lines, as shares of its
 *  height from the bottom: the small one between `foot` and `split`, less `gap`, the large one from there to `top` under the
 *  top. And the letters a line may have. */
export const BOARD = { wide: 5.8, high: 4.6, lat: 9.9, up: 7.4, turn: 0.35, foot: 0.12, split: 0.37, gap: 0.03, top: 0.1, letters: 16 } as const;
/** Every letter they use, for the signs' font. */
export const BOARD_GLYPHS = "0123456789XINAROWSTPE";

/** What they say: the two lines, their colour (linear) and how bright they are. */
export interface BoardSays { big: string; small: string; colour: readonly [number, number, number]; glow: number }
/** From how many in a row they say so. */
export const SAYS_FROM = 5;
/** How long they show a new multiplier (s), and how bright they are, then and otherwise. */
export const RISE_S = 1.6, GLOW = 1.5, FLARE = 2.4;
/** Their colour by the multiplier: the score's own over the picture (drive.html), as light. */
const COLOURS: Record<number, readonly [number, number, number]> = { 1: [0.42, 0.72, 1], 2: [1, 1, 1], 3: [1, 0.65, 0.15], 4: [1, 0.25, 0.047] };

/** What they say at the song's time `t` with `streak` rows in a row, the multiplier last risen at `rose` (s), and the star power there is; null: nothing. */
export function boardSays(streak: number, t: number, rose: number, star: StarPower | null = null): BoardSays | null {
  if (star) return { big: `X${timesAt(streak) * STAR}`, small: "STAR POWER", colour: [1, 0.62, 0.16], glow: GLOW + FLARE * Math.exp(-Math.max(0, t - star.from) / 0.8) };
  if (streak < SAYS_FROM) return null;
  const by = timesAt(streak), age = t - rose, colour = COLOURS[by] ?? COLOURS[1];
  if (by > 1 && age >= 0 && age < RISE_S) return { big: `X${by}`, small: `${streak} IN A ROW`, colour, glow: GLOW + FLARE * Math.exp(-age / 0.5) };
  return { big: String(streak), small: "IN A ROW", colour, glow: GLOW };
}

/** How often one comes by (s), how many lamps either way of its moment it may stand, and how far apart two lamps are at the least
 *  for one between them (m): the gates stand at the lamps. */
export const EVERY_S = 7, LAMPS_OFF = 4, ROOM = 10;
/** Where they stand: one to EVERY_S of driving, half way between two lamps, on the right and the left in turn where `clear` says
 *  there is room, on the other side or further along where there is not; none in a tunnel. */
export function boardPlaces(r: Route, clear: (s: number, side: -1 | 1) => boolean): { s: number; side: -1 | 1 }[] {
  const out: { s: number; side: -1 | 1 }[] = [], at = r.lamps.map((l) => l.s).filter(Number.isFinite).sort((a, b) => a - b);
  let side: -1 | 1 = 1;
  for (let t = r.sound.first + 5; t < r.sound.last - 1; t += EVERY_S) {
    const i = upper(at, sAt(r, t)) - 1;
    search: for (let d = 0; d <= LAMPS_OFF; d++) for (const k of d ? [i + d, i - d] : [i]) {
      if (k < 0 || k + 1 >= at.length || at[k + 1] - at[k] < ROOM) continue;
      const s = (at[k] + at[k + 1]) / 2;
      if (sectionAt(r, s).district === "tunnel" || out.some((o) => Math.abs(o.s - s) < 60)) continue;
      const on: -1 | 1 | undefined = ([side, -side] as (-1 | 1)[]).find((x) => clear(s, x));
      if (!on) continue;
      out.push({ s, side: on });
      side = on === 1 ? -1 : 1;
      break search;
    }
  }
  return out;
}
