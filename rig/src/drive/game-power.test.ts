// The city's power (game-power.ts): what drains it and brings it back, the lights it leaves, a crash's blackout, the song
// winding down at its end, and that the car, the traffic and the road's lines look the same however dark the city is.
import test from "node:test";
import assert from "node:assert/strict";
import { BESIDE_GIVES, BLACKOUT, CRASH, DARK, FULL, GIVES, LAST_PICTURE, Power, STOP, flicker, lastLight, lastPicture, lightOf, lights, tapeAt } from "./game-power.ts";
import { JUDGE, SAFE, type Crash, type Row } from "./game.ts";

const row = (t: number, clear: number | null = null, got = true): Row => ({ t, got, clear, lane: 1 });
const crash = (t: number): Crash => ({ t, car: { id: 0, t, gone: t + 0.3, lane: 1, kind: "sedan", role: "dodge", thin: 0, lit: 0, src: "kick" } });

test("a crash takes 30 of the power, a row got by gives some back, the later the more, and never over the full", () => {
  const p = new Power();
  p.take({ crashes: [], rows: [row(1, 0.05)] });
  assert.equal(p.level, FULL);
  p.take({ crashes: [crash(2)], rows: [row(2, 0, false)] });
  assert.equal(p.level, FULL - CRASH);
  p.take({ crashes: [], rows: [row(3, 0.05), row(4, 0.15), row(5, 0.4), row(6)] });
  assert.equal(p.level, FULL - CRASH + GIVES.razor + GIVES.close + 2 * GIVES.clean);
  assert.ok(GIVES.razor > GIVES.close && GIVES.close > GIVES.clean && GIVES.clean > 0);
  for (let t = 7; t < 30; t++) p.take({ crashes: [], rows: [row(t)] });
  assert.equal(p.level, FULL);
});

test("four crashes close together put the lights out, once and for good; the same four spread over a song do not", () => {
  const p = new Power();
  for (const t of [10, 11.6, 13.2]) p.take({ crashes: [crash(t)], rows: [row(t, 0, false), row(t + 0.7)] });
  assert.ok(p.level > 0 && p.out === null);
  // (the last of them and the rows after it in one long step)
  p.take({ crashes: [crash(14.8), crash(16.4)], rows: [row(14.8, 0, false), row(15.5, 0.05)] });
  assert.deepEqual([p.level, p.out], [0, 14.8]);
  p.take({ crashes: [], rows: [row(17, 0.05)] });
  assert.equal(p.level, 0, "nothing brings them back");
  const long = new Power();
  for (let t = 0; t < 100; t++) long.take({ crashes: t % 25 === 24 ? [crash(t)] : [], rows: [row(t, null, t % 25 !== 24)] });
  assert.ok(long.out === null && long.level > 50);
});

test("in practice the lights go out and come back, and it is not forgotten that they did", () => {
  const p = new Power();
  for (const t of [1, 3, 5, 7, 9]) { p.take({ crashes: [crash(t)], rows: [] }); p.spare(); }
  assert.ok(p.level > 0 && p.out === 7);
  p.take({ crashes: [], rows: [row(10, 0.05)] });
  assert.ok(p.level >= GIVES.razor);
});

test("the city's light falls with its power to a quarter, and never past its own", () => {
  assert.deepEqual([lightOf(FULL), lightOf(0), lightOf(200), lightOf(-5)], [1, DARK, 1, DARK]);
  for (let l = 1; l <= FULL; l++) assert.ok(lightOf(l) > lightOf(l - 1));
});

test("a crash's blackout is over before the next can come, never lights more than there is, and flashes no faster than is safe", () => {
  assert.ok(BLACKOUT < SAFE);
  assert.deepEqual([flicker(-1), flicker(BLACKOUT), flicker(5), flicker(Infinity)], [1, 1, 1, 1]);
  assert.ok(flicker(0) < 0.1 && flicker(0.1) < 0.1, "out at once");
  let dips = 0, was = 1, falling = false;
  for (let a = 0; a <= BLACKOUT; a += 0.005) {
    const x = flicker(a);
    assert.ok(x >= 0 && x <= 1);
    if (x < was - 1e-9 && !falling) { dips++; falling = true; } else if (x > was + 1e-9) falling = false;
    was = x;
  }
  assert.equal(dips, 2);
  assert.ok(Math.abs(flicker(BLACKOUT - 0.001) - 1) < 0.01, "back without a step");
});

test("out of power the song slows to a stop, the city goes dark before it and the picture with it", () => {
  assert.deepEqual([tapeAt(0), tapeAt(STOP), tapeAt(Infinity), lastPicture(0), lastLight(Infinity)], [1, 0, 0, 1, 0]);
  assert.ok(Math.abs(lastPicture(Infinity) - LAST_PICTURE) < 1e-9);
  let song = 0;
  for (let a = 0; a < STOP; a += 0.01) { song += tapeAt(a) * 0.01; assert.ok(tapeAt(a) >= tapeAt(a + 0.01) && lastPicture(a) >= lastPicture(a + 0.01)); }
  // (the song goes on for less than the moments after a crash in which nothing hits: the car rolls out untouched)
  assert.ok(song < SAFE - 0.3, `${song.toFixed(2)} s of the song`);
  assert.equal(lastLight(STOP * 0.5), 0);
});

test("however dark the city, the car, the traffic and the road's lines come out the same, their glow with them", () => {
  const KNEE = 0.45;
  /** What is handed on to be shown of something `x` bright in the scene, its glow (all of it over the knee, softly) added. */
  const shown = (x: number, l: ReturnType<typeof lights>) => (x + 0.9 * Math.max(x - l.knee, 0)) * l.city;
  const full = lights(1, KNEE);
  assert.deepEqual(full, { city: 1, stay: 1, knee: KNEE });
  for (const share of [0.8, 0.5, DARK, DARK * 0.08, 0]) {
    const l = lights(share, KNEE);
    for (const x of [0.05, 0.4, 1, 2.6, 6.7]) {
      assert.ok(Math.abs(shown(x * l.stay, l) - shown(x, full)) < 1e-9, `${x} at ${share}`);
      assert.ok(shown(x, l) < shown(x, full), `the city's ${x} at ${share}`);
    }
    assert.ok(l.stay < 250 && l.city > 0, "within what the picture can hold");
  }
});

test("riding beside roadworks fills it as long as it lasts, never over the full, and brings back none once it has run out", () => {
  const p = new Power(), ride = (s: number) => p.take({ crashes: [], rows: [], beside: Math.round(s / JUDGE) });
  p.take({ crashes: [crash(1), crash(3)], rows: [] });
  const was = p.level;
  ride(2.5);
  assert.ok(Math.abs(p.level - was - 2.5 * BESIDE_GIVES) < 1e-9 && 2.5 * BESIDE_GIVES < CRASH);
  ride(60);
  assert.equal(p.level, FULL);
  for (const t of [70, 72, 74, 76]) p.take({ crashes: [crash(t)], rows: [] });
  ride(3);
  assert.deepEqual([p.level, p.out], [0, 76]);
});
