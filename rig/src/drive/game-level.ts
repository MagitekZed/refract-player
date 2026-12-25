// The night drive game's levels and the settings kept for it, apart from the game itself: the player (src/player/main.ts)
// and the server (server/scores.ts) ask for these, and need none of the rest.

export type Level = "easy" | "normal" | "hard" | "expert";
export const LEVELS: readonly Level[] = ["easy", "normal", "hard", "expert"];
export const isLevel = (x: unknown): x is Level => (LEVELS as readonly unknown[]).includes(x);
/** A level's name as shown. */
export const levelName = (l: Level): string => l[0].toUpperCase() + l.slice(1);

/** The game's settings: the level, how thick the traffic, how long a lane's change takes (s), the camera's height (m),
 *  whether the run goes on with the lights out, how loud the cars passed close by are (a share of their own loudness), and
 *  whether a gamepad rumbles, and how large the picture is drawn (a share of the window's size each way: smaller, it is
 *  drawn quicker and looks softer). */
export interface Dials { level: Level; thick: number; change: number; up: number; practice: boolean; air: number; rumble: boolean; pic: number }
/** The passing cars' loudness as it is shown. */
export const airSays = (x: number): string => (x > 0 ? `${Math.round(x * 100)} %` : "off");
/** Where they are kept in the browser. */
export const DIALS_STORE = "refract.drive.game";
/** The level first offered. */
export const FIRST_LEVEL: Level = "normal";

/** The settings as kept: whatever is there, unchecked but that it is an object. */
export function dialsKept(store: Pick<Storage, "getItem"> = localStorage): Partial<Record<keyof Dials, unknown>> {
  try { const d = JSON.parse(store.getItem(DIALS_STORE) ?? "{}") as unknown; return d && typeof d === "object" ? (d as Partial<Record<keyof Dials, unknown>>) : {}; } catch { return {}; }
}
/** The level last chosen. */
export const levelKept = (store?: Pick<Storage, "getItem">): Level => { const { level } = dialsKept(store); return isLevel(level) ? level : FIRST_LEVEL; };
