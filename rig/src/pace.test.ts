// How often the show is drawn while an import runs (pace.ts): the frames a screen offers, and the ones taken.
import { test } from "node:test";
import assert from "node:assert/strict";
import { frameDue, IMPORT_FPS, FRAME_SLACK_MS, Rest, SETTLE_FRAMES, paceOf } from "./pace.ts";

/** Ten seconds of a screen offering frames at `hz`, each `jitter(i)` ms off its time: the times of the frames drawn. */
function drawn(hz: number, cap: number, jitter: (i: number) => number = () => 0): number[] {
  const out: number[] = [];
  let last = -Infinity;
  for (let i = 0; i < hz * 10; i++) {
    const now = i * 1000 / hz + jitter(i);
    if (!frameDue(now, last, cap)) continue;
    last = now; out.push(now);
  }
  return out;
}
const gaps = (t: number[]) => t.slice(1).map((x, i) => x - t[i]);
const fps = (t: number[]) => (t.length - 1) / ((t[t.length - 1] - t[0]) / 1000);

test("without a cap every frame the screen offers is drawn", () => {
  assert.equal(drawn(100, 0).length, 1000);
  assert.equal(drawn(60, 0).length, 600);
  assert.equal(frameDue(5, 4.9, 0), true);
  assert.equal(frameDue(5, 4.9, -1), true);
});

test("the owner's 33 a second: every third frame of a 100 Hz screen, every second of a 60 Hz one, evenly spaced", () => {
  assert.equal(IMPORT_FPS, 33);
  const at100 = drawn(100, IMPORT_FPS);
  assert.ok(Math.abs(fps(at100) - 100 / 3) < 0.01, `${fps(at100)} a second on a 100 Hz screen`);
  assert.ok(gaps(at100).every((g) => Math.abs(g - 30) < 1e-6), "every third refresh, not a third and a fourth by turns");
  const at60 = drawn(60, IMPORT_FPS);
  assert.ok(Math.abs(fps(at60) - 30) < 0.01, `${fps(at60)} a second on a 60 Hz screen`);
  assert.ok(gaps(at60).every((g) => Math.abs(g - 1000 / 30) < 1e-6));
});

test("the cap is never passed by more than the slack allows, on any screen", () => {
  for (const hz of [50, 60, 75, 90, 100, 120, 144, 165, 240]) {
    const t = drawn(hz, IMPORT_FPS);
    assert.ok(Math.min(...gaps(t)) >= 1000 / IMPORT_FPS - FRAME_SLACK_MS - 1e-6, `${hz} Hz: a frame ${Math.min(...gaps(t))} ms after the one before`);
    assert.ok(fps(t) <= 1000 / (1000 / IMPORT_FPS - FRAME_SLACK_MS) + 0.01, `${hz} Hz: ${fps(t)} a second`);
    // ... and the slack is a hair, not a way round the cap: never four frames a second over it, whatever the screen
    assert.ok(fps(t) <= IMPORT_FPS + 4, `${hz} Hz: ${fps(t)} a second is over the cap`);
    assert.ok(fps(t) >= 24, `${hz} Hz: ${fps(t)} a second is not a show`);
  }
});

test("frames that come a little early or late are taken as they come: the pace holds", () => {
  // a 100 Hz screen whose frames wander by up to a millisecond either way
  const wander = (i: number) => ((i * 7919) % 2001) / 1000 - 1;
  const t = drawn(100, IMPORT_FPS, wander);
  assert.ok(Math.abs(fps(t) - 100 / 3) < 0.2, `${fps(t)} a second`);
  assert.ok(gaps(t).every((g) => g > 27 && g < 33), "still every third refresh");
});

// ---------------------------------------------------------------- a paused show

/** How many of `n` frames offered are drawn. */
const count = (rest: Rest, n: number, clock: { t: number; playing: boolean }, busy = false) => Array.from({ length: n }, () => rest.draws(clock, busy)).filter(Boolean).length;

test("while the music plays every frame is drawn, and a show that has not started is drawn until it has settled", () => {
  const rest = new Rest();
  assert.equal(count(rest, SETTLE_FRAMES + 50, { t: 0, playing: false }), SETTLE_FRAMES + 1, "the first frame, and the settling ones");
  let t = 0;
  for (let i = 0; i < 500; i++) { t += 1 / 60; assert.equal(rest.draws({ t, playing: true }), true); }
});

test("a paused show is drawn until it has settled and then not at all, however long it is paused", () => {
  const rest = new Rest();
  rest.draws({ t: 41.5, playing: true });
  assert.equal(count(rest, SETTLE_FRAMES, { t: 41.5, playing: false }), SETTLE_FRAMES, "the heads finish easing");
  assert.equal(count(rest, 100_000, { t: 41.5, playing: false }), 0, "a still picture is not drawn again");
});

test("play is drawn at the very next frame, with nothing to wait for", () => {
  const rest = new Rest();
  rest.draws({ t: 41.5, playing: true });
  count(rest, 5000, { t: 41.5, playing: false });
  assert.equal(rest.draws({ t: 41.5, playing: true }), true, "the first frame offered after play");
  assert.equal(rest.draws({ t: 41.517, playing: true }), true);
  // and paused again it settles again
  assert.equal(count(rest, SETTLE_FRAMES + 30, { t: 41.517, playing: false }), SETTLE_FRAMES);
});

test("something changing under a paused show draws it again: a seek, a key or a dial, a screenshot", () => {
  const rest = new Rest();
  rest.draws({ t: 10, playing: true });
  count(rest, 1000, { t: 10, playing: false });
  assert.equal(count(rest, 500, { t: 95.25, playing: false }), SETTLE_FRAMES + 1, "a seek: the new place, and its settling");
  assert.equal(count(rest, 500, { t: 95.25, playing: false }), 0);
  // a key, a click, a dial moved: busy for the one frame that sees it, and the picture settles again after it
  assert.equal(count(rest, 1, { t: 95.25, playing: false }, true), 1, "a touch is drawn at once");
  assert.equal(count(rest, 500, { t: 95.25, playing: false }), SETTLE_FRAMES, "and settles");
  assert.equal(count(rest, 500, { t: 95.25, playing: false }), 0);
  assert.equal(count(rest, 500, { t: 95.25, playing: false }, true), 500, "a bench, a dial held: every frame while it lasts");
  assert.equal(count(rest, 500, { t: 95.25, playing: false }), SETTLE_FRAMES, "and after it, the picture settles again");
});

// --- a song's load: the build's breaths, and a frame or a timer

import { breather, nextTurn, framesOrTimer, BREATH_MS, FRAME_WAIT_MS } from "./pace.ts";

test("a build takes a breath only once it has had the thread for the budget, and counts again from the breath", async () => {
  let now = 0, rests = 0;
  const breathe = breather(40, () => now, async () => { rests++; now += 16; });
  now = 10; await breathe();
  now = 39; await breathe();
  assert.equal(rests, 0, "39 ms of work: no breath yet");
  now = 41; await breathe();
  assert.equal(rests, 1, "past the budget: one breath");
  // (the breath itself took 16 ms, to 57: the budget counts from its end)
  now = 90; await breathe();
  assert.equal(rests, 1, "33 ms since the breath ended");
  now = 97; await breathe();
  assert.equal(rests, 2);
});

test("a hundred short steps take no breath, and a build of long steps one after each", async () => {
  let now = 0, rests = 0;
  const breathe = breather(BREATH_MS, () => now, async () => { rests++; });
  for (let i = 0; i < 100; i++) { now += 0.3; await breathe(); }
  assert.equal(rests, 0);
  for (let i = 0; i < 5; i++) { now += 60; await breathe(); }
  assert.equal(rests, 5);
});

test("the page's next turn comes in a task of its own: after the microtasks, and after a timer already due", async () => {
  const order: string[] = [];
  setTimeout(() => order.push("timer"), 0);
  const turn = nextTurn().then(() => order.push("turn"));
  await Promise.resolve().then(() => order.push("microtask"));
  await turn;
  await new Promise((r) => setTimeout(r, 5));
  assert.equal(order[0], "microtask");
  assert.ok(order.includes("turn") && order.includes("timer"));
});

/** A window as framesOrTimer sees it: frames that come when the test says, timers by hand. */
function fakeWindow() {
  const frames: ((t: number) => void)[] = [], timers: { f: () => void; at: number }[] = [];
  let now = 0;
  const win = {
    requestAnimationFrame(f: (t: number) => void) { frames.push(f); return frames.length; },
    setTimeout(f: () => void, ms: number) { timers.push({ f, at: now + ms }); return 0; },
    performance: { now: () => now },
  };
  return {
    win,
    /** the screen draws a frame */
    frame() { const fs = frames.splice(0); for (const f of fs) f(now); },
    /** time passes */
    advance(ms: number) { now += ms; for (const t of timers.splice(0)) { if (t.at <= now) t.f(); else timers.push(t); } },
  };
}

test("a frame asked for comes with the frame where frames come, and after the wait where they do not, once either way", () => {
  const w = fakeWindow(), own = w.win.requestAnimationFrame;
  const back = framesOrTimer(w.win);
  let calls = 0;
  w.win.requestAnimationFrame(() => { calls++; });
  w.frame();
  assert.equal(calls, 1, "the frame came");
  w.advance(FRAME_WAIT_MS + 1);
  assert.equal(calls, 1, "the timer does not call it again");
  // no frames coming: the timer answers
  w.win.requestAnimationFrame(() => { calls++; });
  w.advance(FRAME_WAIT_MS - 1);
  assert.equal(calls, 1, "not before the wait is over");
  w.advance(2);
  assert.equal(calls, 2);
  w.frame();
  assert.equal(calls, 2, "a late frame does not call it again");
  back();
  assert.equal(w.win.requestAnimationFrame, own, "the window's own request is back");
});

test("the pace of the last second's frames: how many a second and the longest of them, nothing for a show at rest", () => {
  const even = Array.from({ length: 61 }, (_, k) => k * (1000 / 60));
  const p = paceOf(even, 1001)!;
  assert.ok(Math.abs(p.fps - 60) < 1e-6 && Math.abs(p.worstMs - 1000 / 60) < 1e-6);
  const held = paceOf([0, 10, 20, 70, 80], 85)!;
  assert.ok(Math.abs(held.fps - 50) < 1e-6 && held.worstMs === 50);
  assert.equal(paceOf(even, 1600), null, "nothing drawn for half a second");
  assert.equal(paceOf([], 10), null);
  assert.equal(paceOf([5], 10), null);
});
