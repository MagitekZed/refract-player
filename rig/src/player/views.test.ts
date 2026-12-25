import { test } from "node:test";
import assert from "node:assert/strict";
import { changeover, clockOf, frameSrc, askAs, isView, otherView, restsWhileDriving, VIEWS, DRIVE_CAMERAS, type Ask, type Behind, type ClockAsk, type Held } from "./views.ts";
import { readFileSync } from "node:fs";

const want = (o: Partial<Ask> = {}): Ask => ({ id: "a", slug: "a-song", seed: "", ask: "", view: "drive", ...o });
const held = (o: Partial<Held> = {}): Held => ({ id: "a", seed: "", ask: "", view: "concert", state: "ready", ...o });

test("each view's page: on the player's clock, the song's seed in both, the planner's switches only the concert's", () => {
  assert.equal(frameSrc(want({ view: "concert", seed: "7", ask: "&held=0" })), "/rig.html?scene=house&track=a-song&gen=1&embed=1&seed=7&held=0");
  assert.equal(frameSrc(want({ seed: "7" })), "/drive.html?track=a-song&seed=7&embed=1");
  assert.equal(frameSrc(want({ seed: "x" })), "/drive.html?track=a-song&embed=1");
  assert.equal(frameSrc(want({ view: "game", seed: "7" })), "/drive.html?track=a-song&seed=7&game=1&embed=1");
  assert.equal(askAs(want({ ask: "&held=0" })).ask, "");
  assert.equal(askAs(want({ view: "game", ask: "&held=0" })).ask, "");
  assert.equal(askAs(want({ view: "concert", ask: "&held=0" })).ask, "&held=0");
});

const coming = (o: Partial<Held> = {}): Behind => ({ what: "coming", show: held({ view: "drive", state: "loading", ...o }) });
const kept = (o: Partial<Held> = {}): Behind => ({ what: "kept", show: held({ view: "drive", ...o }) });

test("a switch loads the other behind a show that is up, and the frame in front where none is or there is no room", () => {
  assert.deepEqual(changeover(held(), null, want(), true), { do: "behind", drop: false });
  assert.deepEqual(changeover(held(), null, want(), false), { do: "front", drop: false });
  assert.deepEqual(changeover(null, null, want(), true), { do: "front", drop: false });
  assert.deepEqual(changeover(held({ state: "loading" }), null, want(), true), { do: "front", drop: false });
  // another song is not faded into: its load has the card over it, and the music waits for it
  assert.deepEqual(changeover(held({ id: "b" }), null, want(), true), { do: "front", drop: false });
  // and another show of the same view is loaded as it always was
  assert.deepEqual(changeover(held({ view: "drive", seed: "1" }), null, want({ seed: "2" }), true), { do: "front", drop: false });
});

test("the show wanted is left alone, in front or coming; switched back, the one coming is dropped", () => {
  assert.deepEqual(changeover(held({ view: "drive" }), null, want(), true), { do: "keep", drop: false });
  assert.deepEqual(changeover(held(), coming(), want(), true), { do: "keep", drop: false });
  assert.deepEqual(changeover(held(), coming(), want({ view: "concert" }), true), { do: "keep", drop: true });
  // another seed asked for while one is coming: that one goes, the new one comes up behind
  assert.deepEqual(changeover(held(), coming(), want({ seed: "5" }), true), { do: "behind", drop: true });
  // one that failed is asked for again
  assert.equal(changeover(held({ view: "drive", state: "failed" }), null, want(), true).do, "front");
});

test("the show that was left is had back as it is, and goes when it is another song's or another seed's", () => {
  assert.deepEqual(changeover(held(), kept(), want(), true), { do: "back", drop: false });
  // (it is up already: an import that has begun since is no reason to load it again)
  assert.deepEqual(changeover(held(), kept(), want(), false), { do: "back", drop: false });
  // nothing asked for but what is in front: it stays where it is
  assert.deepEqual(changeover(held(), kept(), want({ view: "concert" }), true), { do: "keep", drop: false });
  // another seed, in the view in front or the other; another song
  assert.deepEqual(changeover(held(), kept(), want({ view: "concert", seed: "5" }), true), { do: "front", drop: true });
  assert.deepEqual(changeover(held({ seed: "5" }), kept(), want({ seed: "5" }), true), { do: "behind", drop: true });
  assert.deepEqual(changeover(held(), kept(), want({ id: "b" }), true), { do: "front", drop: true });
  // (the one in front not up yet: nothing to fade, so the view is loaded in its place)
  assert.deepEqual(changeover(held({ state: "loading" }), kept(), want(), true), { do: "front", drop: true });
});

test("V goes between the two views that are watched, and from the game back to the last of them; every camera the drive offers has a name", () => {
  for (const v of ["concert", "drive"] as const) { assert.equal(otherView(otherView(v)), v); assert.equal(otherView("game", v), v); assert.notEqual(otherView(v, v), v); }
  assert.deepEqual(VIEWS.map((v) => v.id), ["concert", "drive", "game"]);
  assert.ok(VIEWS.every((v) => isView(v.id)) && !isView("cinema") && !isView(undefined));
  const src = readFileSync(new URL("../drive/main.ts", import.meta.url), "utf-8");
  const m = /const MENU_SHOTS = \[([^\]]+)\]/.exec(src);
  assert.ok(m, "the drive's menu list");
  assert.deepEqual(m[1].match(/"([a-z]+)"/g)!.map((x) => x.slice(1, -1)), Object.keys(DRIVE_CAMERAS));
});

test("the clock each show is given: the song's own, the place it was left at, and for the game the song's start until the song is its own", () => {
  const song = { t: 80, playing: true, ended: false };
  const ask = (o: Partial<ClockAsk>): ClockAsk => ({ view: "concert", ready: true, place: "front", live: true, at: 30, card: false, hush: false, aside: null, song, ...o });
  const now = { t: 80, playing: true }, start = { t: 0, playing: false };
  // the two that are watched: on the song wherever they are, but at rest; no song of theirs, nothing
  for (const view of ["concert", "drive"] as const) {
    for (const place of ["front", "coming", "leaving"] as const) for (const ready of [true, false]) assert.deepEqual(clockOf(ask({ view, place, ready })), now, `${view} ${place}`);
    assert.deepEqual(clockOf(ask({ view, place: "resting" })), { t: 30, playing: false });
    assert.deepEqual(clockOf(ask({ view, live: false })), start);
  }
  // the game coming up, behind another view of the song or in front, while that plays on; then on its card, the sound going down
  assert.deepEqual(clockOf(ask({ view: "game", place: "coming", ready: false })), start);
  assert.deepEqual(clockOf(ask({ view: "game", place: "coming" })), start);
  assert.deepEqual(clockOf(ask({ view: "game", ready: false })), start);
  assert.deepEqual(clockOf(ask({ view: "game", card: true, hush: true, aside: 80 })), start);
  // the one it takes over from goes on with the song while that is heard, and stands where it was once the song is put away
  const away = { t: 0, playing: false, ended: false };
  assert.deepEqual(clockOf(ask({ place: "leaving", hush: true, aside: 79 })), now);
  assert.deepEqual(clockOf(ask({ place: "leaving", aside: 79, song: away })), { t: 79, playing: false });
  // begun, the game has the song, and its end
  assert.deepEqual(clockOf(ask({ view: "game" })), now);
  assert.deepEqual(clockOf(ask({ view: "game", song: { t: 200, playing: false, ended: true } })), { t: 200, playing: false, ended: true });
  // left while it is driven it goes on as it fades; left on its card it stays there, whatever the song does by then
  assert.deepEqual(clockOf(ask({ view: "game", place: "leaving" })), now);
  assert.deepEqual(clockOf(ask({ view: "game", place: "leaving", card: true })), start);
  assert.deepEqual(clockOf(ask({ view: "game", place: "resting" })), { t: 30, playing: false });
});

test("the player's keys that rest while a song is driven: its panels, the next song, the stop; not the sound, the screen, the views, the pause, nor a chord", () => {
  const key = (key: string, code = `Key${key.toUpperCase()}`, ctrlKey = false) => restsWhileDriving({ key, code, ctrlKey });
  for (const k of ["q", "x", "c", "l", "n", "p", "g", "o", "d", "X"]) assert.equal(key(k), true, k);
  for (const k of ["m", "f", "h", "v", "V"]) assert.equal(key(k), false, k);
  assert.deepEqual([key(" ", "Space"), key("Escape", "Escape"), key("ArrowRight", "ArrowRight", true)], [false, false, false]);
  // the browser's own go on; Tab, beside Q, would put the focus on the bars that are away
  assert.deepEqual(["F5", "F11", "F12", "Enter"].map((k) => key(k, k)), [false, false, false, false]);
  assert.equal(key("Tab", "Tab"), true);
});
