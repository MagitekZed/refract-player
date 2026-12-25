// The big screens (screens.ts, screen-nodes.ts): the looks by the kind of music and the seed, where the side screens
// hang, how the feed's camera cuts, when the wall takes the feed, and the page drawing it.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { SCREEN_LOOKS, FAMILY_SCREENS, ROCK_SCREENS, screenFor, screenOf, showHues, sidePlaces, SIDE, feedTakes, takeAt, wallSpans, wallLevel, FEED, screenGlows, wallWithFeed, SCREEN_GLOW, type FeedInput } from "./screens";
import { filmFor } from "./film";
import { FAMILIES } from "../../planner/src/library/palette.ts";
import { SET } from "./stage";
import { CLUB } from "./hall";

test("the screens' looks: a small pool for each kind of music, picked by the seed on a stream of its own", () => {
  for (const fam of FAMILIES) {
    const pool = FAMILY_SCREENS[fam];
    assert.ok(pool.length >= 2 && pool.length <= 3, fam);
    assert.ok(Math.abs(pool.reduce((s, [, w]) => s + w, 0) - 1) < 1e-9, fam);
    const counts: Record<string, number> = {};
    for (let seed = 1; seed <= 3000; seed++) { const n = screenFor(fam, seed); counts[n] = (counts[n] ?? 0) + 1; }
    for (const [n, w] of pool) assert.ok(Math.abs((counts[n] ?? 0) / 3000 - w) < 0.04, `${fam} ${n}`);
  }
  for (const pool of Object.values(ROCK_SCREENS)) assert.ok(Math.abs(pool!.reduce((s, [, w]) => s + w, 0) - 1) < 1e-9);
  assert.equal(FAMILY_SCREENS.blood[0][0], "mono");
  // (not the film look's draw: the two do not move together)
  const pairs = new Set<string>();
  for (let seed = 1; seed <= 200; seed++) pairs.add(`${filmFor("uv", seed)} ${screenFor("uv", seed)}`);
  assert.ok(pairs.size >= 6, [...pairs].join());
  // a song without tags in colour; a look asked for by name
  assert.equal(screenOf(null, null, 3).name, "colour");
  assert.equal(screenOf("mono", null, 3).name, "mono");
  for (const l of Object.values(SCREEN_LOOKS)) assert.ok(l.contrast >= 1 && l.contrast <= 1.4 && l.lines <= 0.25 && l.colour + l.duo + l.tint <= 1.0001, l.name);
});

test("the duotone's and the tint's colours are the show's: the two its looks name most, whites aside", () => {
  const looks = { a: { roles: { x: { hex: "#95ff47" }, y: { hex: "#fff0d8" }, z: { hex: "#95ff47" } } }, b: { roles: { x: { hex: "#ff2a8a" }, y: { hex: "#ffffff" } } } };
  const [a, b] = showHues(looks);
  // #95ff47 (twice) first, then #ff2a8a; linear
  assert.ok(a[1] > 0.99 && a[0] > 0.25 && a[0] < 0.32, JSON.stringify(a));
  assert.ok(b[0] > 0.99 && b[2] > 0.2 && b[2] < 0.3, JSON.stringify(b));
  // none named: a cool pair
  const [c] = showHues(null);
  assert.ok(c[2] > c[0]);
});

test("the side screens hang outside the stage: clear of the PA and of the side walls and the balcony, turned to the room", () => {
  const places = sidePlaces(24.3);
  assert.equal(places.length, 2);
  for (const p of places) {
    const s = Math.sign(p.at[0]), c = Math.cos(Math.abs(p.yaw)), sn = Math.sin(Math.abs(p.yaw));
    const inner = Math.abs(p.at[0]) - (p.w / 2) * c, outer = Math.abs(p.at[0]) + (p.w / 2) * c;
    assert.ok(inner > SET.pa.x + 0.6 + 0.2, `inner edge ${inner}: clear of the PA's boxes`);
    assert.ok(outer <= 24.3 - SIDE.wall + 1e-9, `outer edge ${outer}`);
    // the outer edge comes toward the room: still short of where the balcony's sides begin
    assert.ok(p.at[2] + (p.w / 2) * sn < 2 + CLUB.balcony.from, "short of the balcony");
    assert.ok(Math.abs(p.h - (p.w * 9) / 16) < 1e-9 && p.at[1] - p.h / 2 >= SIDE.bottom - 1e-9);
    // turned toward the room's middle: the left one's face toward +x
    assert.equal(Math.sign(p.yaw), -s);
  }
  // a narrow hall: none
  assert.equal(sidePlaces(15).length, 0);
});

const bars = Array.from({ length: 40 }, (_, i) => i * 2);   // a bar every 2 s: four-bar takes
const base = (over: Partial<FeedInput> = {}): FeedInput => ({ start: 0, end: 80, bars, vocals: null, parts: [], leads: new Map(), shots: new Set(["close-vocals", "close-guitar", "close-drums", "band-left", "pit", "band-right"]), ...over });

test("the feed cuts on the bars to what the music does: the voice while it sings, a lead through its span, the busiest player, else the band", () => {
  // the voice through the first 32 s; a guitar solo 40-56; nothing after
  const vocals: [number, number][] = [[0.5, 31.5]];
  const guitar = Array.from({ length: 200 }, (_, i) => 40 + i * 0.08);
  const takes = feedTakes(base({ vocals, parts: [{ role: "guitar", onsets: guitar }], leads: new Map([["guitar", [[40, 56]]]]) }));
  assert.equal(takeAt(takes, 4)?.shot, "close-vocals");
  assert.equal(takeAt(takes, 44)?.shot, "close-guitar");
  assert.equal(takeAt(takes, 52)?.shot, "close-guitar");
  assert.ok(takeAt(takes, 70)!.shot.startsWith("band") || takeAt(takes, 70)!.shot === "pit");
  // never three takes alike in a row but a lead's: the voice's 32 s is broken by a band shot
  const sung = takes.filter((t) => t.t0 < 32);
  assert.ok(sung.some((t) => !t.shot.startsWith("close-")), JSON.stringify(sung));
  assert.ok(sung.every((t) => t.t1 - t.t0 <= FEED.same * 8 + 1e-9));
  // cut on the bars; the takes tile the show
  for (const t of takes) assert.ok(bars.includes(t.t0) || t.t0 === 0);
  for (let i = 1; i < takes.length; i++) assert.equal(takes[i].t0, takes[i - 1].t1);
  // the drummer needs a fill, not a beat: two hits a bar do not take the feed from the band
  const beat = Array.from({ length: 80 }, (_, i) => i);
  assert.ok(!feedTakes(base({ parts: [{ role: "drums", onsets: beat, busy: FEED.drums }] })).some((t) => t.shot === "close-drums"));
  const fill = Array.from({ length: 160 }, (_, i) => 20 + i * 0.05);
  assert.equal(takeAt(feedTakes(base({ parts: [{ role: "drums", onsets: fill, busy: FEED.drums }] })), 22)?.shot, "close-drums");
  // a player with no close shot on this stage is not cut to
  assert.ok(!feedTakes(base({ parts: [{ role: "keys", onsets: guitar }] })).some((t) => t.shot === "close-keys"));
  assert.equal(takeAt([], 3), null);
});

test("the wall takes the feed through each solo and the second half of each sung chorus, a quarter of the song at most, the last kept first; none for a DJ", () => {
  const cues = { solos: [{ start: 100, end: 116 }], choruses: [[40, 56], [140, 160], [200, 224]] as [number, number][] };
  assert.deepEqual(wallSpans(cues, true, 240), [[48, 56], [100, 116], [150, 160], [212, 224]]);
  // a quarter of 120 s is 30, kept from the end back: the last chorus (12), the one before (10), the solo (16) no longer
  // fits, the first chorus's half (8) does
  assert.deepEqual(wallSpans(cues, true, 120), [[48, 56], [150, 160], [212, 224]]);
  // nobody sings: the solo alone; nobody sings and nobody solos: none
  assert.deepEqual(wallSpans(cues, false, 240), [[100, 116]]);
  assert.deepEqual(wallSpans({ choruses: cues.choruses }, false, 240), []);
  assert.deepEqual(wallSpans(null, true, 240), []);
  // the crossfade
  const s: [number, number][] = [[10, 20]];
  assert.equal(wallLevel(s, 9), 0);
  assert.equal(wallLevel(s, 15), 1);
  assert.ok(wallLevel(s, 10.4) > 0.3 && wallLevel(s, 10.4) < 0.7);
  assert.equal(wallLevel(s, 20.8), 0);
});

test("the page hangs the screens and runs the feed: drawn into the target not shown, the crowd hidden from it, the wall's share each frame; `?screens=0` none", () => {
  const main = readFileSync(new URL("./main.ts", import.meta.url), "utf8");
  assert.match(main, /const screensOn = params\.get\("screens"\) !== "0" && !!rig\.hall;/);
  assert.match(main, /if \(screenFeed\.render\(renderer, \[rig\.scene, fx\], \[rig\.crowd, rig\.staff\?\.group\]\)\) \{ rig\.screenU\.setFeed\(screenFeed\.shown\);/);
  assert.match(main, /rig\.screenU\.wall\.value = wallLevel\(screenSpans, transport\.t\);/);
  assert.match(main, /solids\.part\(solids\.items\.length, new Box3\(/, "the lasers stop on the screens");
  const scene = readFileSync(new URL("./scene.ts", import.meta.url), "utf8");
  assert.match(scene, /return mix\(shown, live, this\.screenU\.wall\);/);
  const nodes = readFileSync(new URL("./screen-nodes.ts", import.meta.url), "utf8");
  // (the placeholder a render target's picture: the texture node turns a render target's rows from the first picture)
  assert.match(nodes, /const black = new RenderTarget\(1, 1, \{ type: HalfFloatType \}\)\.texture;/);
  assert.match(nodes, /const next = 1 - this\.cur/);
  // (the rows turned over as they are read: the singer stood on their head on the wall without it)
  assert.match(nodes, /mix\(at\.y, float\(1\)\.sub\(at\.y\), this\.flip\)/);
  assert.match(main, /if \(params\.get\("screenflip"\) === "0"\) rig\.screenU\.flip\.value = 0;/);
});

test("the screens' own light (the owner, 2026-12-09: 'just emit a little light based on' their average brightness): a light before each face, of its mean light, level and area; the wall's lights toward the feed while it shows it", () => {
  const places = sidePlaces(24.3), mean: [number, number, number] = [0.1, 0.2, 0.3];
  const glows = screenGlows(places, mean, 1.4);
  assert.equal(glows.length, 2);
  for (const [i, g] of glows.entries()) {
    const p = places[i];
    // before the face: toward the room (+z) and toward the room's middle
    assert.ok(g.at[2] > p.at[2] + 0.5 * SCREEN_GLOW.out && Math.abs(g.at[0]) < Math.abs(p.at[0]));
    assert.ok(Math.abs(Math.hypot(g.at[0] - p.at[0], g.at[2] - p.at[2]) - SCREEN_GLOW.out) < 1e-9);
    const k = 1.4 * p.w * p.h * 0.5 * SCREEN_GLOW.share;
    assert.deepEqual(g.rgb.map((v) => +v.toFixed(9)), mean.map((v) => +(v * k).toFixed(9)));
  }
  assert.deepEqual(screenGlows(places, [0, 0, 0], 1.4).map((g) => g.rgb), [[0, 0, 0], [0, 0, 0]]);
  // the wall: as it was at none, the feed in its window and the programme dimmed either side at all
  const prog: [number, number, number] = [0.5, 0.2, 0.1], feed: [number, number, number] = [0.3, 0.3, 0.3];
  assert.deepEqual(wallWithFeed(prog, feed, 0, 0.57), prog);
  const all = wallWithFeed(prog, feed, 1, 0.57);
  for (let k = 0; k < 3; k++) assert.ok(Math.abs(all[k] - (feed[k] * 0.57 + prog[k] * 0.3 * 0.43)) < 1e-12);
});

test("the LEDs fade to their mean where one comes under a pixel (they beat against the pixels in bands that bend with the zoom: the owner's screenshot), and the feed is mipmapped; the page meters the screens' light into the room and the wall's lights", () => {
  const nodes = readFileSync(new URL("./screen-nodes.ts", import.meta.url), "utf8");
  assert.match(nodes, /return mix\(sharp, mean, smoothstep\(0\.5, 1\.5, span\)\);/);
  assert.match(nodes, /generateMipmaps: true, minFilter: LinearMipmapLinearFilter/);
  const main = readFileSync(new URL("./main.ts", import.meta.url), "utf8");
  assert.match(main, /roomLight\?\.meter\(lights, laserBuf\.enabled \? laserBuf : null, screenMeter \? screenGlows\(screenPlaces, screenMeter\.mean, rig\.screenU\.level\.value as number\) : \[\]\);/);
  assert.match(main, /lights\.setWall\(screenMeter && \(rig\.screenU\.wall\.value as number\) > 0 \? wallWithFeed\(wallMean, screenMeter\.mean, rig\.screenU\.wall\.value as number, wallWin\) : wallMean,/);
  assert.match(main, /if \(screenMeter && screenFeed\.drawn % 3 === 0\) screenMeter\.measure\(renderer\);/);
});
