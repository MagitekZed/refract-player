// How often the show is drawn. The browser offers a frame at every refresh of the screen and the rig took every one;
// while the player has an import running it takes fewer, because the analysis needs the card too. Measured on the
// owner's machine (2026-11-14) with a show at 60 frames a second: the card at 93%, the analysis's stages on it 2.4
// times as slow as on a free card, and a song's import 1.2 times the song's length where it is 0.5 to 0.6 alone.
// The owner, asked what a lower rate would give: "lets go with 33 fps".

/** The frame rate the show holds while the player has an import running. On a 100 Hz screen that is every third
 *  refresh, on a 60 Hz one every second (30 a second): evenly spaced frames either way. */
export const IMPORT_FPS = 33;

/** A frame offered this much before its time is drawn all the same: frames come on the screen's refreshes, and one
 *  that is a hair early (the third refresh of a 100 Hz screen comes at 30.0 ms, a 33rd of a second is 30.3) must not
 *  be passed over for the next. */
export const FRAME_SLACK_MS = 3;

/** Whether the frame offered now is drawn: every one, without a cap (0); with one, when the last frame drawn is a
 *  cap's interval old, less the slack. */
export function frameDue(nowMs: number, lastDrawnMs: number, cap: number): boolean {
  return !(cap > 0) || nowMs - lastDrawnMs >= 1000 / cap - FRAME_SLACK_MS;
}

/** The frames a paused show is still drawn for after anything last changed: long enough for the heads to finish
 *  easing to where they were going and the picture to be the settled one (a second and a half at 60 a second). */
export const SETTLE_FRAMES = 90;

/** A paused show under the player is a still picture, and was drawn sixty times a second all the same: the owner,
 *  2026-11-14, "even a paused show seems to still have the gpu in use. i had a show paused and a 5 minute song still
 *  took 7 minutes to import", and then "make a paused show stop redrawing too, as long as that won't result in
 *  stutter or needing a second or two to resume playback". So: while the music plays every frame is drawn; paused, a
 *  frame is drawn until the picture has settled and then not again until something changes (the place in the song:
 *  a seek; or `busy`: a key, a click or a dial just used, on the player's page or over the stage, a screenshot
 *  asked for, the bench running). The frames are still offered and looked at, so the first frame after play is the
 *  very next one. The debug mode rests like the rest: it was first left drawing every frame for its dials, and a
 *  paused show with the debug mode on kept the card as busy as before. */
export class Rest {
  private left = SETTLE_FRAMES;
  private place = "";

  /** Whether the frame offered now is drawn. */
  draws(clock: { t: number; playing: boolean }, busy = false): boolean {
    const place = clock.t.toFixed(3);
    if (clock.playing || busy || place !== this.place) { this.place = place; this.left = SETTLE_FRAMES; return true; }
    if (this.left <= 0) return false;
    this.left--;
    return true;
  }
}

// A song's load. The rig page is a frame of the player's on the same origin, so the two share one thread: while this
// page builds a show in one piece, the player's bar and buttons stand still with it. And every page of the browser
// shares one graphics process: while that compiles a show's pipelines on its own main thread, nothing in the whole
// window is drawn. The owner, 2026-11-21: "the app tends to hang for a second or two while it loads. we could smooth
// that out". Measured (scripts/loadtime.mjs): a load stood the player still for 1.5 to 6 s in all, 0.5 to 5 s at a
// stretch. So the build takes breaths (below), and the pipelines are made before the first frame, off the graphics
// process's main thread (src/main.ts: the precompile).

/** How long the load's own work runs on the page's thread before the page is given a turn: short enough that a bar
 *  keeps moving and a click is answered, long enough that the turns (each may wait for a frame) do not add up. */
export const BREATH_MS = 40;

/** The page's next turn: resolves in a task of its own, after whatever the browser had waiting (a frame to draw, a
 *  click). A message, not a timer: a timer is held back in a page that is not in front, to a second each in the end. */
export function nextTurn(): Promise<void> {
  return new Promise((resolve) => {
    if (typeof MessageChannel === "undefined") { setTimeout(resolve, 0); return; }
    const ch = new MessageChannel();
    ch.port1.onmessage = () => { ch.port1.close(); resolve(); };
    ch.port2.postMessage(0);
  });
}

/** A long build's breaths: call the returned function between two steps of the build and it gives the page a turn
 *  where the build has had the thread for `budgetMs` since the last one, and none where it has not (a step that
 *  took a millisecond costs nothing). */
export function breather(budgetMs = BREATH_MS, clock: () => number = () => performance.now(), rest: () => Promise<void> = nextTurn): () => Promise<void> {
  let since = clock();
  return async () => {
    if (clock() - since < budgetMs) return;
    await rest();
    since = clock();
  };
}

/** A build written as steps (a generator that yields wherever the page may have its turn), run through in one piece. */
export function inOneGo<T>(steps: Generator<void, T, void>): T {
  for (;;) { const x = steps.next(); if (x.done) return x.value; }
}
/** The same, with a breath between its steps wherever one is due. */
export async function inBreaths<T>(steps: Generator<void, T, void>, breathe: () => Promise<void>): Promise<T> {
  for (;;) { const x = steps.next(); if (x.done) return x.value; await breathe(); }
}

/** What the timer below needs of a window. */
export interface FrameSource { requestAnimationFrame(f: (t: number) => void): number; setTimeout(f: () => void, ms: number): unknown; performance: { now(): number } }

/** The longest a wait for a frame lasts while the frames may not be coming: a little over a frame of a 60 Hz screen
 *  (where the frames do come, the frame is nearly always first; where the timer is, the page has had its turn all the
 *  same). Measured with no frames offered at all: Sk8er Boi's show up in 3.7 s, where it is 3.0 s with them. */
export const FRAME_WAIT_MS = 20;

/** A window whose frames may not be coming (a page that is not in front is offered none, and does not always say it
 *  is hidden) answers a request for a frame at the next frame or after `ms`, whichever is first: three's precompile
 *  rests on a frame between slices of its work, and with none coming each rest lasted its 100 ms fallback (some
 *  hundred rests: a load of ten seconds and more). Returns the way back: the window's own request, as it was. */
export function framesOrTimer(win: FrameSource, ms = FRAME_WAIT_MS): () => void {
  const own = win.requestAnimationFrame;
  win.requestAnimationFrame = (f) => {
    let ran = false;
    const run = (t: number) => { if (ran) return; ran = true; f(t); };
    const id = own.call(win, run);
    win.setTimeout(() => run(win.performance.now()), ms);
    return id;
  };
  return () => { win.requestAnimationFrame = own; };
}

/** The last second's frames from when each was drawn (ms, oldest first): how many a second, and the longest between
 *  two. Null where nothing was drawn for half a second (a show at rest is not). */
export function paceOf(drawnAt: readonly number[], now: number): { fps: number; worstMs: number } | null {
  const last = drawnAt.length - 1;
  if (last < 1 || now - drawnAt[last] > 500 || drawnAt[last] <= drawnAt[0]) return null;
  let worst = 0;
  for (let k = 1; k <= last; k++) worst = Math.max(worst, drawnAt[k] - drawnAt[k - 1]);
  return { fps: (last * 1000) / (drawnAt[last] - drawnAt[0]), worstMs: worst };
}
