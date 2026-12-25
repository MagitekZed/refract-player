// What the player can show a song as (the owner, 2026-12-19: "we just want to have an easy and seamless way to switch
// between concert and night drive and have it all look good"): the concert (rig.html) and the night drive (drive.html),
// each a page in a frame on the player's clock (src/show-view.ts). One is chosen on the top bar, or V goes to the
// other, and it is kept from song to song. The song's seed is the same in both. Since 2026-12-23 a third, the night drive
// as a game (docs/DRIVE-GAME-PLAN.md, step 7: R, or its place on the bar), whose song waits for the player on a card:
// `clockOf`, below.
//
// A switch while a show is up: the other is loaded in a second frame behind it, the music and the show in front going
// on, and when it is up the one in front fades off it. The one that was left stays where it is, out of sight and not
// drawn, till the song changes: a switch back has it at once. Where there is no show up to hide the load behind, or the
// analysis is at work (it needs the card's memory, and two shows at once take the most of it), the frame in front is
// the one that is loaded, under the card, and none is kept.

export type View = "concert" | "drive" | "game";
/** The two that are watched. */
export type Watched = Exclude<View, "game">;

export interface ViewInfo {
  id: View;
  name: string;
  /** its icon's name (dom.ts) */
  icon: string;
  /** what its button says it is */
  what: string;
}

export const VIEWS: readonly ViewInfo[] = [
  { id: "concert", name: "Concert", icon: "stage", what: "The song as a concert, the band on stage in a hall" },
  { id: "drive", name: "Night drive", icon: "car", what: "The song as a drive through a neon city" },
  { id: "game", name: "Game", icon: "wheel", what: "The night drive to play: weave through traffic that comes on the song's hits" },
];
export const isView = (v: unknown): v is View => VIEWS.some((x) => x.id === v);
export const viewOf = (v: View): ViewInfo => VIEWS.find((x) => x.id === v) ?? VIEWS[0];
/** Where V goes: to the other of the two that are watched, and from the game back to the one watched last. */
export const otherView = (v: View, last: Watched = "concert"): Watched => (v === "concert" ? "drive" : v === "drive" ? "concert" : last);

/** A show asked for: the track (its id here, its slug for the page), the seed ("" for the track's own), the planner's
 *  switches (`&held=0`), the view. */
export interface Ask { id: string; slug: string; seed: string; ask: string; view: View }

/** The ask as its view takes it: the planner writes the concert and not the drive, so the drive has no switches (and
 *  one with other switches is the same drive), nor has the game. */
export const askAs = (a: Ask): Ask => (a.view !== "concert" && a.ask ? { ...a, ask: "" } : a);

/** The page that shows it, in the player's frame. */
export function frameSrc(a: Ask): string {
  const seed = /^\d+$/.test(a.seed) ? `&seed=${a.seed}` : "";
  const track = encodeURIComponent(a.slug);
  return a.view !== "concert" ? `/drive.html?track=${track}${seed}${a.view === "game" ? "&game=1" : ""}&embed=1` : `/rig.html?scene=house&track=${track}&gen=1&embed=1${seed}${a.ask}`;
}

/** A show in a frame, as far as the choice below reads it. */
export interface Held { id: string; seed: string; ask: string; view: View; state: "loading" | "ready" | "failed" }
const holds = (s: Held | null, a: Ask): boolean => !!s && s.state !== "failed" && s.id === a.id && s.seed === a.seed && s.ask === a.ask && s.view === a.view;

/** What the frame behind holds: the show coming up in it, or the one left in it. */
export type Behind = { what: "coming" | "kept"; show: Held } | null;

/** What is done for the show wanted: nothing ("keep": it is the one in front, or the one already coming up behind it),
 *  the one left behind had "back", loaded "behind" the one in front to take over from it, or loaded in the frame in
 *  "front". `drop`: what is behind is not wanted after all. `room` is whether two shows may be up at once. */
export function changeover(front: Held | null, behind: Behind, want: Ask, room: boolean): { do: "keep" | "back" | "behind" | "front"; drop: boolean } {
  // (one kept for a switch back stays kept while the one in front is the one wanted)
  if (holds(front, want)) return { do: "keep", drop: behind?.what === "coming" };
  const over = !!front && front.state === "ready" && front.id === want.id && front.view !== want.view;
  if (behind && holds(behind.show, want)) {
    if (behind.what === "coming") return { do: "keep", drop: false };
    if (over) return { do: "back", drop: false };
  }
  return { do: over && room ? "behind" : "front", drop: !!behind };
}

/** The drive's cameras on the menu, as the viewer reads them (drive/main.ts: MENU_SHOTS). */
export const DRIVE_CAMERAS: Record<string, string> = {
  chase: "Behind the car", high: "High behind the car", low: "Low, the car coming at you", front: "In front of the car",
  flyby: "From the roadside, as it passes", aerial: "From above", vista: "Down a side street",
};

/** Where the song was when the game took it: put back there if the game is left before it was begun. */
export interface Aside { id: string; t: number; playing: boolean }

/** What a frame's page is told of the song (show-view.ts: `clock`). */
export interface ClockAsk {
  /** the show in it: its view, and whether it is up yet */
  view: View;
  ready: boolean;
  /** `front`: the one on the screen; `coming`: on its way there, loading or had back; `leaving`: fading off the one that
   *  took over from it; `resting`: left behind, out of sight */
  place: "front" | "coming" | "leaving" | "resting";
  /** the player's song is this show's */
  live: boolean;
  /** where the song stood when this one was left (`leaving`, `resting`) */
  at: number;
  /** the song itself */
  song: { t: number; playing: boolean; ended: boolean };
  /** a game that waits on its card for the player, or that was left so */
  card: boolean;
  /** the sound of what was playing when the game took over is still going down */
  hush: boolean;
  /** where the song was then, while the game waits: any other view's place */
  aside: number | null;
}

/** Each show on the song's clock, but for what the game changes: it is at the song's start until it has the song to
 *  itself, whatever plays meanwhile; and a view that comes back in its place is where the song was left, at once. */
export function clockOf(a: ClockAsk): { t: number; playing: boolean; ended?: boolean } {
  if (!a.live) return { t: 0, playing: false };
  if (a.place === "resting") return { t: a.at, playing: false };
  if (a.view === "game") {
    // (left on its card, it fades out as it stood)
    if (!a.ready || a.card || a.place === "coming") return { t: 0, playing: false };
  } else if (a.aside !== null && !a.hush && a.place !== "front") return { t: a.aside, playing: false };
  return { t: a.song.t, playing: a.song.playing, ...(a.song.ended ? { ended: true } : {}) };
}

/** The player's own keys that rest while a song is being driven: its panels, its menus, the next song, all an inch from the
 *  steering. The volume, the full screen, the controls, the views and the pause go on, and the browser's own keys. */
export const restsWhileDriving = (e: { code: string; key: string; ctrlKey: boolean }): boolean => !e.ctrlKey && e.code !== "Space" && (e.key.length === 1 || e.key === "Tab") && !["m", "f", "h", "v"].includes(e.key.toLowerCase());
