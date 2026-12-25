// The filmed look (film.ts, film-nodes.ts): the looks are subtle, each family's pool is picked by the seed, the
// operator's drift is small and smooth, and the page draws it where it should.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { FILMS, FILM_NAMES, FAMILY_FILMS, ROCK_FILMS, OVER, filmFor, filmOf, driftAt, driftShare, grainFrame, dirtPixels } from "./film";
import { finishFor } from "./finishes";
import { FAMILIES, familyFor } from "../../planner/src/library/palette.ts";

test("every look is subtle (the owner, 2026-12-08: 'the film look should be subtle'): fine grain, soft corners, a small wander, and no tint of the picture", () => {
  for (const f of Object.values(FILMS)) {
    assert.ok(f.grain > 0 && f.grain <= 0.035, `${f.name}: grain ${f.grain}`);
    assert.ok(f.size >= 1 && f.size <= 2, `${f.name}: grain size ${f.size}`);
    assert.ok(f.vignette > 0 && f.vignette <= 0.3, `${f.name}: vignette ${f.vignette}`);
    assert.ok(f.drift > 0 && f.drift <= 0.3, `${f.name}: drift ${f.drift} degrees`);
    assert.ok(f.halation <= 0.15 && f.dirt <= 0.4 && f.ghosts <= 0.5, `${f.name}: halation, dirt, ghosts`);
    assert.ok(f.reach > 0 && f.reach <= 0.35, `${f.name}: the streaks' reach`);
    // (only the brightest light makes the lens's effects: the ghosts and streaks take what is over these)
    assert.ok(OVER.ghosts >= 0.2 && OVER.streaks >= 0.3);
  }
  // the broadcast look (a song with no tags) is the cleanest: the least grain and wander of all
  assert.equal(Math.min(...FILM_NAMES.map((n) => FILMS[n].drift)), FILMS.broadcast.drift);
});

test("each kind of music has a small pool of looks (the owner: 'a small pool of options for each genre that is selected by the seed'), two or three, shares summing to one", () => {
  for (const fam of FAMILIES) {
    const pool = FAMILY_FILMS[fam];
    assert.ok(pool.length >= 2 && pool.length <= 3, `${fam}: ${pool.length}`);
    assert.ok(Math.abs(pool.reduce((s, [, w]) => s + w, 0) - 1) < 1e-9, fam);
    for (const [n] of pool) assert.ok(n in FILMS, `${fam}: ${n}`);
  }
  for (const [fam, pool] of Object.entries(ROCK_FILMS)) assert.ok(Math.abs(pool!.reduce((s, [, w]) => s + w, 0) - 1) < 1e-9, `rock ${fam}`);
  // metal is gritty or in the hand; the electric family anamorphic; a dream in its glow
  assert.equal(FAMILY_FILMS.blood[0][0], "grit");
  assert.equal(FAMILY_FILMS.uv[0][0], "anamorphic");
  assert.equal(FAMILY_FILMS.dream[0][0], "glow");
});

test("the seed picks from the pool: the same seed the same look, and over many seeds each look about as often as its share", () => {
  for (const fam of FAMILIES) {
    const counts: Record<string, number> = {};
    const N = 4000;
    for (let seed = 1; seed <= N; seed++) { const n = filmFor(fam, seed); counts[n] = (counts[n] ?? 0) + 1; assert.equal(filmFor(fam, seed), n); }
    for (const [n, w] of FAMILY_FILMS[fam]) assert.ok(Math.abs((counts[n] ?? 0) / N - w) < 0.035, `${fam} ${n}: ${(counts[n] ?? 0) / N} against ${w}`);
  }
  // a rock song in a show band's family is shot as a rock show
  assert.ok(ROCK_FILMS.hot!.some(([n]) => n === filmFor("hot", 7, true)));
  // the look does not follow the finish (its own stream): a warm ballad's natural finish comes with both its looks
  const withNatural = new Set<string>();
  for (let seed = 1; seed <= 400; seed++) if (finishFor("candle", seed) === "natural") withNatural.add(filmFor("candle", seed));
  assert.ok(withNatural.size >= 2, [...withNatural].join());
});

test("a show's look: `?film=0` none, `?film=<name>` that one, a song with no tags the broadcast look, else its family's by the seed", () => {
  const sand = { character: { song_tags: { genre: [["disco", 0.9], ["dance", 0.8]] as [string, number][] } } };
  assert.equal(filmOf("0", sand, 5), null);
  assert.equal(filmOf("grit", sand, 5)?.name, "grit");
  assert.equal(filmOf(null, null, 5)?.name, "broadcast");
  assert.equal(filmOf(null, {}, 5)?.name, "broadcast");
  const fam = familyFor({ disco: 0.9, dance: 0.8 }).family;
  assert.equal(filmOf(null, sand, 5)?.name, filmFor(fam, 5));
  assert.equal(filmOf("nonsense", sand, 5)?.name, filmFor(fam, 5));
});

test("the operator's hands: a small, smooth wander, the same at the same time, its own for each seed; a long lens takes all of it, the wide shot a third", () => {
  assert.deepEqual(driftAt(12.3, 9, 0), [0, 0, 0]);
  const deg = 0.25, a = (deg * Math.PI) / 180;
  let most = [0, 0, 0], step = 0;
  let prev = driftAt(0, 9, deg);
  for (let t = 1 / 60; t < 120; t += 1 / 60) {
    const d = driftAt(t, 9, deg);
    most = most.map((m, k) => Math.max(m, Math.abs(d[k])));
    step = Math.max(step, ...d.map((v, k) => Math.abs(v - prev[k])));
    prev = d;
  }
  assert.ok(most[0] <= a + 1e-12 && most[1] <= a * 0.8 + 1e-12 && most[2] <= a * 0.5 + 1e-12, JSON.stringify(most));
  assert.ok(most[0] > a * 0.4, "it does wander");
  // its fastest sine is 0.61 Hz: a frame's step at 60 a second is at most 2 pi (the amplitudes times their rates) / 60,
  // about a fortieth of the wander's reach (no shake)
  assert.ok(step < a * 0.025, `step ${step}`);
  assert.deepEqual(driftAt(33.3, 9, deg), driftAt(33.3, 9, deg));
  assert.notDeepEqual(driftAt(33.3, 9, deg), driftAt(33.3, 10, deg));
  assert.ok(Math.abs(driftShare(48) - 0.364) < 0.01, `the wide shot ${driftShare(48)}`);
  assert.equal(driftShare(34), 1);
  assert.equal(driftShare(80), 0.35);
  assert.equal(driftShare(10), 1);
});

test("the grain is film's: a new frame of it 24 times a second", () => {
  assert.equal(grainFrame(0), 0);
  assert.equal(grainFrame(1), 24);
  assert.equal(grainFrame(1.04), 24);
  assert.equal(grainFrame(1.0417), 25);
});

test("the dirt on the glass: mostly clean, with specks, smudges and a hair; the seed's own", () => {
  const px = dirtPixels(3);
  assert.equal(px.length, 512 * 288 * 4);
  let sum = 0, bright = 0, alpha = true;
  for (let i = 0; i < px.length; i += 4) { sum += px[i]; if (px[i] > 150) bright++; if (px[i + 3] !== 255) alpha = false; }
  const mean = sum / (px.length / 4);
  assert.ok(mean > 0.5 && mean < 25, `mean ${mean}`);
  assert.ok(bright > 50, `specks ${bright}`);
  assert.ok(alpha);
  assert.deepEqual(dirtPixels(3), px);
  assert.notDeepEqual(dirtPixels(4), px);
});

test("the page draws the look: the lens's light before the tone map, grain and corners over a dissolve's mix (not on the outgoing shot), the drift on the show's own shots only; `?film=0` as it was", () => {
  const main = readFileSync(new URL("./main.ts", import.meta.url), "utf8");
  assert.match(main, /let film = filmOf\(params\.get\("film"\), map as never, filmSeed, musicKind\.rock\);/);
  assert.match(main, /renderOutput\(filmDirt \? base\.add\(bloomNode\)\.add\(filmLens\(bloomNode, filmDirt, filmU\)\) : base\.add\(bloomNode\)\)/);
  assert.match(main, /const mixed = mix\(shown\.rgb, snapNode\.rgb, dissolveAlpha\);/);
  assert.match(main, /\(filmDirt \? filmFinish\(mixed, filmU\) : mixed\)/);
  assert.match(main, /filmU\.finish\.value = 0;\s+renderer\.setRenderTarget\(target\); post\.render\(\); renderer\.setRenderTarget\(null\);\s+filmU\.finish\.value = 1;/);
  assert.match(main, /if \(film && !preset\) \{ const \[yaw, pitch, roll\] = driftAt\(camT, filmSeed, film\.drift \* driftShare\(camera\.fov\)\);/);
  const nodes = readFileSync(new URL("./film-nodes.ts", import.meta.url), "utf8");
  // (each pass keeps its own renderer state: the streaks' rows are drawn inside the streaks' own draw, and a shared
  // slot left the picture drawn into the streaks' target, black)
  assert.match(nodes, /this\.state = W\.RendererUtils\.resetRendererState\(r, this\.state\);/);
  assert.doesNotMatch(nodes, /let _state/);
});
