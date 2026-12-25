// A show view: a page the player holds in a frame and runs on its own clock (src/player/main.ts). There are two of them
// since 2026-12-19, the concert (rig.html, src/main.ts) and the night drive (drive.html, src/drive/main.ts), each asked
// for with `?embed=1`; the owner: "we just want to have an easy and seamless way to switch between concert and night
// drive and have it all look good". What the player gives such a page is here (RigHost), and what the page gives back
// (ShowHandle), so the player's camera menu, its notes and its links work on whichever is up. A third since 2026-12-23,
// the game (drive.html with `&game=1`, docs/DRIVE-GAME-PLAN.md, step 7), which has more of the player's to itself
// (GameSeat): it starts the song, ends it early, and slows it down as it does.
import type { Dials, Level } from "./drive/game-level.ts";
import type { Run } from "../server/scores.ts";

export interface RigHost {
  /** where the song is. `seeks` moves whenever its place is moved by hand, however little (the seek bar, a restart), and
   *  `ended` is its file's end: the game must know either from the song's own going on */
  clock(): { t: number; playing: boolean; seeks?: number; ended?: boolean };
  ready(info: { track: string; start: number; end: number; seed: number | null; label: string }): void;
  failed(message: string): void;
  key(e: ShowKey): boolean;
  /** the player's debug mode: null while it is off, else how far the player's own chrome covers the stage on each
   *  side (px), so this page's readouts and dials are drawn clear of it */
  debug?(): { top: number; right: number; bottom: number; left: number } | null;
  /** the frame rate to hold: 0 for every frame the screen offers. The player asks for fewer while it has an import
   *  running (pace.ts), and of a show that is fading out */
  fps?(): number;
  /** a count that moves whenever the player's page is asked something (a key, a click, a dial): any of them may have
   *  changed the picture, so a paused show at rest is drawn again when it moves (pace.ts: Rest) */
  touched?(): number;
  /** a press anywhere on the show: the player's open menu closes, as a press anywhere on its own page closes it (the
   *  owner, 2026-12-04: a menu "stuck open until you select something") */
  pointer?(): void;
  /** how far the player's own chrome covers the stage on each side just now (px): what a page draws over its picture is
   *  kept clear of it */
  cover?(): Cover;
  /** what the game has of the player's; nothing it asks is done unless it is the show in front */
  game?: GameSeat;
}
export interface ShowKey { code: string; key: string; shiftKey: boolean; ctrlKey: boolean; altKey: boolean; metaKey: boolean; /** held down: the same press again */ repeat?: boolean }
export interface Cover { top: number; right: number; bottom: number; left: number }

/** The player's sound and transport, as the game has them. */
export interface GameSeat {
  /** whether any of it is the game's just now: it is the show in front, and the one asked for. (A gamepad is read by the
   *  game's own page, which may be loaded behind another.) */
  mine(): boolean;
  play(on: boolean): void;
  seek(t: number): void;
  /** the speed the song runs at (1 its own; its pitch goes with it), and how loud, as a share of the player's volume */
  tape(rate: number, loud: number): void;
  /** the song's sound, for its place (game-sound.ts); and how loud the player has it (0..1): 0 while it is muted, and once
   *  the song is another view's */
  song: HTMLAudioElement;
  volume(): number;
  /** the song after this one on the play queue, by name (null: none), and on to it */
  next(): string | null;
  skip(): void;
  /** something of the game's that the player shows has changed: its level, a setting, the run over */
  changed(): void;
}
/** The game, as the player has it (`ShowHandle.game`). */
export interface GameHandle {
  /** a key the player was given: true where it is the game's */
  key(e: ShowKey): boolean;
  /** a setting changed, a level chosen, the autopilot on or off */
  set(d: Partial<Dials> & { auto?: boolean }): void;
  /** the settings as the game first has them, the level and practice left as they are */
  reset(): void;
  /** the song's start again, playing */
  again(): void;
  now(): GameNow;
}
export interface GameNow {
  dials: Readonly<Dials>;
  auto: boolean;
  /** each level: how hard the song is on it (null: not worked out yet) and its best run */
  levels: { id: Level; stars: number | null; best: Run | null }[];
  /** a setting that makes it easier or harder stands where the game has not put it: no run is kept as a best */
  moved: boolean;
  /** the song is over, or the lights are out: its result is up */
  over: boolean;
  /** how far the settings that slide go */
  ranges: Record<"thick" | "up" | "change" | "air" | "pic", DialRange>;
  /** a gamepad is there */
  pad: boolean;
}
/** The limits of the settings that slide, and their steps. */
export interface DialRange { min: number; max: number; step: number }

/** The player's side: two frames may be up at once while one show gives way to the other, so each asks for the host
 *  that is its own. */
export interface HostDoor { of(frame: Element | null): RigHost | null }

/** The player, when this page is its show view (`?embed=1`, held in a frame by the player's page, index.html): it owns
 *  the audio and the transport; null for a page of its own. */
export const hostOf = (): RigHost | null => {
  if (new URLSearchParams(location.search).get("embed") !== "1") return null;
  try { return (window.parent as unknown as { __refractHost?: HostDoor }).__refractHost?.of(window.frameElement) ?? null; } catch { return null; }
};

/** The shot on screen: its camera's name, the planner's word for it, and whether it is held by hand. */
export interface ShotNow { preset: string | null; note: string | null; held: boolean }
/** Where a show is: the time, the bar (from 0) and beat, the seed, what wrote it, the shot on screen. */
export interface Moment { t: number; bar: number | null; beat: number | null; seed: number | null; planner: string | null; shot: ShotNow }
