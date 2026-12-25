// The DJ riser's LED strip (src/booth-strip.ts): where its LEDs are on the riser, what each shows at a time (dark
// before the song, low in the wall's colour, higher the louder, a kick's pulse out from the middle), the page's wiring.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { MeshBasicMaterial, type InstancedMesh } from "three";
import { BoothStrip, STRIP, stripColours, stripLayout } from "./booth-strip";
import { DECKS, type DeckInputs } from "./booth-decks";
import { stageSet, SET } from "./stage";

const here = path.dirname(fileURLToPath(import.meta.url));
const N = STRIP.n;
/** a song: a kick at 10 s and at 10.5 s, a loudness the meter reads as `level` (0 to 1) throughout */
const song = (level: number, kicks: number[] = [10, 10.5]): DeckInputs => ({ lanes: { kick: kicks.map((t) => [t, 1] as [number, number]) }, loudness: new Array(400).fill(DECKS.lufs[0] + level * (DECKS.lufs[1] - DECKS.lufs[0])), envelopes: null, hop: 0.1 });
const at = (t: number, src: DeckInputs, colour: [number, number, number] = [0.2, 1, 0.5], on = true) => { const out = new Float32Array(N * 3); stripColours(t, N, src, colour, on, out); return out; };
const lum = (c: Float32Array, i: number) => c[i * 3] + c[i * 3 + 1] + c[i * 3 + 2];
/** how white an LED is: its least channel over its greatest (the wall's colour here is 0.2) */
const white = (c: Float32Array, i: number) => Math.min(c[i * 3], c[i * 3 + 1], c[i * 3 + 2]) / Math.max(c[i * 3], c[i * 3 + 1], c[i * 3 + 2]);
/** the LED nearest a place along a half (0 the middle, 1 an end), on the right */
const led = (u: number) => Math.min(N - 1, Math.round(N / 2 - 0.5 + (u * N) / 2));

test("the strip's LEDs: a row along the riser's face to the house, under its edge's steel trim, from end to end but for a margin, even and apart; on the DJ's riser as the stage sets it", () => {
  const riser = stageSet({ members: [{ role: "dj", lane: "other", sings: false }], layout: "fast", electronic: true, riser: false, gear: "club" } as never).items.find((g) => g.kind === "booth-riser")!;
  assert.deepEqual(riser.size, [SET.booth.halfX * 2, SET.booth.top, SET.booth.z[1] - SET.booth.z[0]]);
  const [w, h, d] = riser.size!, L = stripLayout(riser.size!);
  assert.equal(L.length, N);
  const pitch = L[1][0] - L[0][0];
  L.forEach((p, i) => {
    assert.ok(Math.abs(p[2] - (d / 2 + STRIP.led[2] / 2)) < 1e-12, "on the face to the house, its back on the skirt");
    assert.ok(Math.abs(p[1] - L[0][1]) < 1e-12, "level");
    if (i) assert.ok(Math.abs(p[0] - L[i - 1][0] - pitch) < 1e-9, "even");
    assert.ok(Math.abs(p[0] + L[N - 1 - i][0]) < 1e-9, "the same either side of the middle");
  });
  // under the edge's steel trim (set-pieces.ts: 42 mm high, its middle 20 mm under the top), well over the floor
  const top = L[0][1] + STRIP.led[1] / 2, trim = h - 0.02 - 0.021;
  assert.ok(top < trim - 0.005 && top > trim - 0.04, `just under the trim (${(trim - top).toFixed(3)} m)`);
  assert.ok(L[0][1] - STRIP.led[1] / 2 > h * 0.85);
  assert.ok(Math.abs(L[0][0] - STRIP.led[0] / 2 - (-w / 2 + STRIP.margin)) < 0.01 && Math.abs(L[N - 1][0] + STRIP.led[0] / 2 - (w / 2 - STRIP.margin)) < 0.01, "end to end but for the margin");
  assert.ok(STRIP.led[0] < pitch && STRIP.led[0] > pitch * 0.7, "LEDs apart, and a line from the house");
  assert.ok(STRIP.led[1] >= 0.03 && STRIP.led[1] <= 0.06, "thin, and not a hair (the first cut at 20 mm did not read from the pit)");
});

test("what the strip shows: dark before the song; between kicks the wall's colour, low, every LED alike, higher the louder the song; never the deck LEDs' full", () => {
  const dark = at(12, song(0.5), [0.2, 1, 0.5], false);
  assert.ok(dark.every((v) => v === 0));
  // well after a kick: the base alone
  for (const level of [0, 0.5, 1]) {
    const c = at(14, song(level)), v = (STRIP.idle + STRIP.loud * level) * STRIP.gain;
    for (let i = 0; i < N; i++) for (let k = 0; k < 3; k++) assert.ok(Math.abs(c[i * 3 + k] - [0.2, 1, 0.5][k] * v) < 1e-6, `LED ${i} at level ${level}`);
  }
  assert.ok(lum(at(14, song(1)), 0) > lum(at(14, song(0)), 0) * 1.8, "the louder the song the higher");
  assert.ok(STRIP.idle > 0.05 && STRIP.idle + STRIP.loud < 0.6, "lit while the song plays, and room over it for a kick");
  assert.ok(STRIP.gain > 0.3 && STRIP.gain < 1, "under the deck LEDs' own brightness");
  // a song with no kick lane and no loudness: the idle level, no pulse, no error
  const bare = at(14, { lanes: null, loudness: null, envelopes: null, hop: 0.1 });
  for (let i = 0; i < N; i++) assert.ok(Math.abs(bare[i * 3 + 1] - STRIP.idle * STRIP.gain) < 1e-6);
  // whatever happens, no LED over the gain
  for (let t = 9.9; t < 11.2; t += 0.013) assert.ok(at(t, song(1), [1, 1, 1]).every((v) => v <= STRIP.gain + 1e-6));
});

test("a kick's pulse: it leaves the middle on the kick, whiter at its crest, runs out to both ends alike in a quarter second, fainter as it goes, and is gone before the next beat of a fast song", () => {
  const src = song(0.4), base = lum(at(14, src), 0);
  // on the kick: the middle at its height and white, the ends at the base and in the wall's colour
  const on = at(10, src);
  assert.ok(lum(on, led(0)) > base * 2.2, `the middle lifts (${(lum(on, led(0)) / base).toFixed(2)}x)`);
  assert.ok(white(on, led(0)) > 0.5 && white(on, led(1)) < 0.25, "white at the crest, the wall's colour at the ends");
  assert.ok(Math.abs(lum(on, led(1)) - base) < base * 0.02);
  // just before it: nothing yet
  assert.ok(Math.abs(lum(at(9.999, song(0.4, [10])), led(0)) - base) < 1e-6);
  // it runs out: the crest is where the time puts it, the same on both sides
  let last = 0;
  for (const ago of [0.05, 0.1, 0.15, 0.2, 0.25]) {
    const c = at(10 + ago, src);
    let peak = 0; for (let i = N / 2; i < N; i++) if (lum(c, i) > lum(c, peak < N / 2 ? N / 2 : peak)) peak = i;
    const u = ((peak + 0.5) / N) * 2 - 1;
    assert.ok(Math.abs(u - Math.min(1, ago * STRIP.speed)) < 2.5 / N + 1e-9, `${ago} s after: the crest ${u.toFixed(2)} of the way out`);
    assert.ok(u >= last, "outward"); last = u;
    for (let i = 0; i < N / 2; i++) assert.ok(Math.abs(lum(c, i) - lum(c, N - 1 - i)) < 1e-6, "both ends alike");
  }
  assert.ok(Math.abs(1 / STRIP.speed - 0.25) < 0.08, "the ends in about a quarter second");
  // fainter as it goes: the crest at the end is under the crest at the middle, and still a pulse
  const crest = (ago: number) => { const c = at(10 + ago, src); let m = 0; for (let i = 0; i < N; i++) m = Math.max(m, lum(c, i)); return m - base; };
  assert.ok(crest(1 / STRIP.speed) < crest(0) * 0.7 && crest(1 / STRIP.speed) > crest(0) * 0.25, `at the ends ${(crest(1 / STRIP.speed) / crest(0)).toFixed(2)} of its height`);
  // gone inside a beat at 180 to the minute (a third of a second on), all but
  const after = at(10 + 60 / 180 + 0.1, song(0.4, [10]));
  for (let i = 0; i < N; i++) assert.ok(lum(after, i) < base * 1.03, "the strip at rest again");
  // the next kick starts another from the middle
  assert.ok(lum(at(10.5, src), led(0)) > base * 2.2);
  // a narrow crest: a tenth to a fifth of a half strip
  assert.ok(STRIP.width > 0.08 && STRIP.width < 0.22);
});

test("the strip in the show: built on the booth's riser with the deck LEDs' material and inputs unless `?strip=0` (and not without the booth's lights), lit each frame in the wall's colour; the class draws what the pure part says", () => {
  const main = fs.readFileSync(path.join(here, "main.ts"), "utf-8").replace(/\r\n/g, "\n");
  assert.ok(main.includes('const riser = bandSet?.items.find((g) => g.kind === "booth-riser");'));
  assert.ok(main.includes('if (riser?.size && params.get("strip") !== "0") {'));
  assert.ok(main.includes("boothStrip = new BoothStrip({ at: riser.at, yaw: riser.yaw, size: riser.size }, rig.boothLedMaterial(), { lanes: wallSources.lanes as never, loudness: wallSources.loudness, envelopes: wallSources.envelopes, hop: wallSources.hop });"));
  assert.ok(main.includes("      rig.scene.add(boothStrip.group);"));
  assert.ok(main.includes("boothStrip?.update(t, [wc[0], wc[1], wc[2]], transport.started);"));
  // inside the booth's own block (`?booth=0` has no strip)
  const open = main.indexOf('if (boothItem && params.get("booth") !== "0") {'), strip = main.indexOf("boothStrip = new BoothStrip("), close = main.indexOf("\n  }\n", open);
  assert.ok(open > 0 && strip > open && strip < close, "among the booth's lights");

  const src = song(0.4), mat = new MeshBasicMaterial();
  const s = new BoothStrip({ at: [1, 0, -5.6], yaw: 0.3, size: [4.8, 1.0, 3.2] }, mat, src);
  assert.deepEqual([s.group.position.x, s.group.position.y, s.group.position.z, s.group.rotation.y], [1, 0, -5.6, 0.3]);
  const leds = s.group.children[0] as InstancedMesh;
  assert.equal(leds.count, N); assert.equal(leds.material, mat); assert.equal(leds.frustumCulled, false);
  const version = leds.instanceColor!.version;
  s.update(10.05, [0.2, 1, 0.5], true);
  assert.ok(leds.instanceColor!.version > version, "the colours are handed to the card");
  const want = at(10.05, src), got = leds.instanceColor!.array;
  for (let i = 0; i < N * 3; i++) assert.ok(Math.abs(got[i] - want[i]) < 1e-6);
  s.update(10.05, [0.2, 1, 0.5], false);
  assert.ok(Array.from(leds.instanceColor!.array).every((v) => v === 0), "dark before the song");
});
