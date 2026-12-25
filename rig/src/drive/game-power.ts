// The night drive's game, the city's power (docs/DRIVE-GAME-PLAN.md, step 5): crashes drain it, dodges bring it back, the
// city's lights are its meter, and with none left the run is over. What it is worth to the picture is worked out here too:
// the city goes dark, and the car, the traffic and the road's lines stay as they are.
import { callOf, inOrder, type Call } from "./game-score.ts";
import { JUDGE, type Happened } from "./game.ts";

/** The power there is, what a crash takes of it, and what each row got by gives back.
 *  (Simulated drivers over the library's 70 songs: a careful one is out of it in 1 run in 100 on Expert and in none below, a
 *  slower one in 16, a poor one in 98 there, 20 on Hard and 3 on Easy. Four crashes in a few seconds do it, six over a song
 *  do not.) */
export const FULL = 100, CRASH = 30;
export const GIVES: Record<Call, number> = { razor: 6, close: 4, clean: 2 };
/** ... and driving in the lane beside roadworks, a second: beside those of a typical held note, two and a half seconds, about
 *  half a crash's. */
export const BESIDE_GIVES = 6;
/** One crash from the end: the meter says so. */
export const LOW = CRASH;

export class Power {
  level = FULL;
  /** when it first ran out (the song's time, s), null while it has not */
  out: number | null = null;
  /** What happened since the last step, taken in. */
  take(h: Pick<Happened, "crashes" | "rows"> & Partial<Pick<Happened, "beside">>): void {
    if (this.level > 0 && h.beside) this.level = Math.min(FULL, this.level + h.beside * JUDGE * BESIDE_GIVES);
    for (const x of inOrder(h)) {
      if ("got" in x) { if (x.got && this.level > 0) this.level = Math.min(FULL, this.level + GIVES[callOf(x.clear)]); continue; }
      this.level = Math.max(0, this.level - CRASH);
      if (!this.level) this.out ??= x.t;
    }
  }
  /** In practice it never ends the run: the lights come back with the next row got by. */
  spare(): void { if (!this.level) this.level = 1; }
}

// ---- the lights

/** The city's brightness as it is shown, as a share of its own at full power: down to DARK with the last of it. */
export const DARK = 0.25;
export const lightOf = (level: number): number => DARK + (1 - DARK) * Math.max(0, Math.min(1, level / FULL));
/** A crash's blackout: the lights cut, flare up once, sink and come back, over this long (s). (Two dips in 0.9 s, and crashes
 *  are 1.5 s apart at the least: under the three flashes a second that are safe to look at.) */
export const BLACKOUT = 0.9;
const smooth = (x: number): number => { const t = Math.max(0, Math.min(1, x)); return t * t * (3 - 2 * t); };
/** What is left of the lights `age` seconds after a crash (0..1). */
export function flicker(age: number): number {
  if (age < 0 || age >= BLACKOUT) return 1;
  if (age < 0.15) return 0.08;
  if (age < 0.26) return 0.08 + 0.62 * smooth((age - 0.15) / 0.03);
  if (age < 0.4) return 0.7 - 0.52 * smooth((age - 0.26) / 0.04);
  return 0.18 + 0.82 * smooth((age - 0.4) / (BLACKOUT - 0.4));
}

/** The song winding down like a tape as the last of the power goes: over this long (s), and how fast it still runs `age` seconds
 *  in; what is left of the city's lights and of the picture then. */
export const STOP = 2.4;
export const tapeAt = (age: number): number => (age <= 0 ? 1 : age >= STOP ? 0 : (1 - age / STOP) ** 2);
export const lastLight = (age: number): number => (1 - smooth(age / (STOP * 0.45))) * (age > 0.3 && age < 0.42 ? 0.3 : 1);
export const LAST_PICTURE = 0.12;
export const lastPicture = (age: number): number => 1 - (1 - LAST_PICTURE) * smooth((age - STOP * 0.5) / (STOP * 0.5));

/** What the page draws by for a city at `share` of its light as it is shown: the whole picture's own factor, `city`; how much
 *  brighter what stays lit is drawn for it, `stay` (the car, the traffic, the road's lines); and the bloom's threshold, `knee`
 *  with the lights on, which goes up with them, or they would glow the more the darker the city got. */
export function lights(share: number, knee: number): { city: number; stay: number; knee: number } {
  const city = Math.max(0.04, Math.min(1, share)) ** 1.45;
  return { city, stay: 1 / city, knee: knee / city };
}
