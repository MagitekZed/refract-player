import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { FINISHES, FINISH_NAMES, FAMILY_FINISHES, ROCK_FINISHES, ROCK, finishFor, familyOf, rockOf, finishOf } from "./finishes.ts";
import { CLOTHES } from "./band-rig.ts";
import { coloursOf, PEOPLE } from "./person-materials.ts";
import { finished, PROP_STUFF } from "./prop-materials.ts";
import { FAMILIES } from "../../planner/src/library/palette.ts";
import type { Role } from "./stage.ts";

const here = path.dirname(fileURLToPath(import.meta.url));
const ROLES = Object.keys(CLOTHES) as Role[];

test("`cherry` is the look every show had: the painters' own reds and the cherry sunburst, the black bass, the shirts the band wore, the wardrobe's own jeans", () => {
  const c = FINISHES.cherry;
  assert.deepEqual(c.wrap, { base: [150, 34, 40], dark: [40, 4, 8], light: [235, 120, 110], figure: [20, 0, 4], edge: [10, 0, 2] });
  assert.deepEqual(c.burst, { stops: [[216, 132, 44], [196, 84, 30], [150, 28, 22], [80, 12, 12]], rim: [24, 7, 6], grain: [60, 14, 6], line: [22, 6, 6] });
  assert.deepEqual(c.bass, [0.012, 0.012, 0.014]);
  for (const r of ROLES) assert.equal(c.shirts[r], CLOTHES[r][0], `${r}'s shirt as built`);
  assert.equal(c.jeans, null);
  // and the painters paint a finish's colours: no red of their own left in them
  const painters = fs.readFileSync(path.join(here, "prop-textures.ts"), "utf-8");
  assert.match(painters, /export function kitTextures\(finish: Finish = FINISHES\.cherry\): KitTextures \{\n\s*const W = finish\.wrap, R = finish\.rug;/);
  assert.match(painters, /c\.fillStyle = rgb\(W\.base\); c\.fillRect\(0, 0, w, h\);/);
  assert.match(painters, /c\.strokeStyle = dark \? rgba\(W\.dark, 0\.03 \+ r\(\) \* 0\.09\) : rgba\(W\.light, 0\.02 \+ r\(\) \* 0\.04\);/);
  assert.match(painters, /c\.fillStyle = rgba\(W\.figure, 0\.04 \+ 0\.04 \* Math\.sin\(/);
  assert.match(painters, /g\.addColorStop\(0, rgba\(W\.edge, 0\.6\)\); g\.addColorStop\(0\.22, rgba\(W\.edge, 0\)\);/);
  assert.match(painters, /burst\.addColorStop\(0, rgb\(B\.stops\[0\]\)\); burst\.addColorStop\(0\.38, rgb\(B\.stops\[1\]\)\); burst\.addColorStop\(0\.7, rgb\(B\.stops\[2\]\)\); burst\.addColorStop\(1, rgb\(B\.stops\[3\]\)\);/);
  assert.match(painters, /c\.fillStyle = rgb\(B\.rim\); c\.fillRect\(0, 0, w, h\);/);
  assert.doesNotMatch(painters, /rgb\(150, 34, 40\)|rgba\(40, 4, 8|rgb\(216, 132, 44\)|rgba\(22, 6, 6/);
  // the glitter's flecks are painted after the grain: a finish without them is painted from the same draws as ever
  assert.ok(painters.indexOf("if (W.sparkle) for (") > painters.indexOf("rgba(W.figure,") && painters.indexOf("if (W.sparkle) for (") < painters.indexOf("rgba(W.edge, 0.6)"));
  assert.match(painters, /export const propTextures = \(finish: Finish = FINISHES\.cherry\): PropTextures => \(\{ \.\.\.kitTextures\(finish\), \.\.\.setTextures\(finish\) \}\);/);
  // the rest of the gear as every show had it: black amps with grey cloth, cream piping and a gold-lined panel, a
  // black keyboard and a black grand, the red rug with its navy borders, a black booth
  assert.deepEqual(c.amp, { cover: [0.016, 0.016, 0.018], rough: 0.55, cloth: { ground: [24, 24, 26], over: [150, 150, 156], under: [70, 70, 76], flat: [0.03, 0.03, 0.032] }, piping: [0.6, 0.58, 0.52], panel: { ground: [20, 20, 22], line: [198, 170, 112], flat: [0.03, 0.03, 0.032] } });
  assert.deepEqual([c.keys, c.grand, c.booth], [{ body: [0.012, 0.012, 0.014], rough: 0.24 }, { body: [0.012, 0.012, 0.014], rough: 0.24 }, [0.016, 0.016, 0.018]]);
  assert.deepEqual(c.rug, { field: [74, 18, 22], bands: [[20, 22, 44], [28, 30, 58], [96, 28, 30]], line: [176, 160, 128], gems: [[150, 54, 44], [190, 172, 136]], motifs: [[34, 32, 60], [170, 130, 84]], medallion: [[24, 26, 52], [170, 152, 120], [110, 30, 32], [24, 26, 52], [176, 136, 88], [92, 22, 26]], flat: [0.07, 0.012, 0.014] });
  // so the table of what each material is comes out as it was: every number of it
  assert.equal(finished(null), PROP_STUFF, "no finish: the table itself");
  assert.deepEqual(finished(c), PROP_STUFF, "cherry: the table's own numbers");
  // and the painters paint the rug, the cloth and the panel in a finish's colours: none of their own left
  assert.match(painters, /const W = finish\.wrap, R = finish\.rug;/);
  assert.match(painters, /c\.fillStyle = rgb\(R\.field\); c\.fillRect\(0, 0, w, h\);/);
  assert.match(painters, /band\(0, 26, rgb\(R\.bands\[0\]\)\); band\(26, 4, rgb\(R\.line\)\); band\(30, 44, rgb\(R\.bands\[1\]\)\); band\(74, 4, rgb\(R\.line\)\); band\(78, 10, rgb\(R\.bands\[2\]\)\);/);
  assert.equal((painters.match(/diamond\(x, y, 15, rgb\(R\.gems\[0\]\)\); diamond\(x, y, 7, rgb\(R\.gems\[1\]\)\);/g) ?? []).length, 2, "the border's diamonds, along it and down it");
  assert.match(painters, /diamond\(x, y, 12, rgb\(R\.motifs\[0\]\)\); diamond\(x, y, 5, rgb\(R\.motifs\[1\]\)\);/);
  assert.match(painters, /\[190, 168, 160, 108, 60, 28\]\.forEach\(\(s, k\) => diamond\(w \/ 2, h \/ 2, s, rgb\(R\.medallion\[k\]\)\)\);/);
  assert.match(painters, /function cloth\(cone: boolean, C: Finish\["amp"\]\["cloth"\]\): Texture \{/);
  assert.match(painters, /c\.fillStyle = rgb\(C\.ground\); c\.fillRect\(0, 0, w, h\);/);
  assert.match(painters, /c\.fillStyle = rgba\(over \? C\.over : C\.under, 0\.16 \+ r\(\) \* 0\.16\);/);
  assert.match(painters, /grille: cloth\(true, A\.cloth\),\n\s*weave: cloth\(false, A\.cloth\),/);
  assert.match(painters, /c\.fillStyle = rgb\(A\.panel\.ground\); c\.fillRect\(0, 0, w, h\);/);
  assert.match(painters, /c\.fillStyle = rgb\(A\.panel\.line\);\n/);
  assert.doesNotMatch(painters, /rgb\(74, 18, 22\)|rgb\(20, 22, 44\)|rgb\(150, 54, 44\)|rgb\(24, 24, 26\)|150, 150, 156|rgb\(20, 20, 22\)|rgb\(198, 170, 112\)/);
});

test("every finish is whole: a lacquer, a guitar's face from its middle to its rim, a bass, a shirt for every player; and they are told apart", () => {
  const channel = (v: number) => Number.isInteger(v) && v >= 0 && v <= 255;
  for (const name of FINISH_NAMES) {
    const f = FINISHES[name];
    assert.equal(f.name, name);
    for (const c of [f.wrap.base, f.wrap.dark, f.wrap.light, f.wrap.figure, f.wrap.edge, ...f.burst.stops, f.burst.rim, f.burst.grain, f.burst.line]) assert.ok(c.length === 3 && c.every(channel), `${name}: a colour to paint with (${c})`);
    assert.ok(f.bass.length === 3 && f.bass.every((v) => v >= 0 && v <= 1), `${name}: the bass's colour under white light`);
    for (const r of ROLES) assert.ok(Number.isInteger(f.shirts[r]) && f.shirts[r] >= 0 && f.shirts[r] <= 0xffffff, `${name}: ${r}'s shirt`);
    assert.ok(f.jeans === null || (f.jeans.length >= 2 && f.jeans.every(Number.isInteger)));
    // the lacquer's light streaks are lighter than its dark ones, and the guitar's face darkens to its rim
    const lum = (c: readonly number[]) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
    assert.ok(lum(f.wrap.light) > lum(f.wrap.base) && lum(f.wrap.base) >= lum(f.wrap.dark), `${name}: the grain's streaks`);
    assert.ok(lum(f.burst.stops[0]) >= lum(f.burst.stops[1]) && lum(f.burst.stops[1]) >= lum(f.burst.stops[2]) && lum(f.burst.stops[2]) >= lum(f.burst.stops[3]) && lum(f.burst.stops[3]) >= lum(f.burst.rim), `${name}: the face darkens to its rim`);
    // the rest of the gear: colours to paint with (0 to 255) and colours under white light (0 to 1), how rough
    const light = (c: readonly number[]) => c.length === 3 && c.every((v) => v >= 0 && v <= 1), paintable = (c: readonly number[]) => c.length === 3 && c.every(channel);
    const A = f.amp, R = f.rug;
    for (const c of [A.cover, A.piping, A.cloth.flat, A.panel.flat, f.keys.body, f.grand.body, R.flat, f.booth]) assert.ok(light(c), `${name}: a colour under white light (${c})`);
    for (const c of [A.cloth.ground, A.cloth.over, A.cloth.under, A.panel.ground, A.panel.line, R.field, ...R.bands, R.line, ...R.gems, ...R.motifs, ...R.medallion]) assert.ok(paintable(c), `${name}: a colour to paint with (${c})`);
    for (const r of [A.rough, f.keys.rough, f.grand.rough]) assert.ok(r >= 0.15 && r <= 1, `${name}: how rough (${r})`);
    assert.equal(R.medallion.length, 6); assert.equal(R.bands.length, 3);
    // a weave reads as one: the threads over are lighter than those under, and both than the ground they lie on
    assert.ok(lum(A.cloth.over) > lum(A.cloth.under) + 20 && lum(A.cloth.under) > lum(A.cloth.ground) + 10, `${name}: the cloth's threads`);
    // the panel's lines read against it, and each small diamond against the big one it lies in
    assert.ok(Math.abs(lum(A.panel.line) - lum(A.panel.ground)) > 80, `${name}: the panel's lines`);
    assert.ok(lum(R.gems[1]) > lum(R.gems[0]) + 40 && lum(R.motifs[1]) > lum(R.motifs[0]) + 20, `${name}: the rug's diamonds`);
    assert.ok(Math.abs(lum(R.line) - lum(R.bands[0])) > 60 && Math.abs(lum(R.line) - lum(R.bands[1])) > 60, `${name}: the pale lines between the border's bands`);
  }
  // the gear told apart, and what each is: all black in black; cream amps, a white keyboard and a white grand in white;
  // tweed and wood in natural; a show band's seafoam amps, red keyboard and white grand; navy amps in blue
  const lin = (c: readonly number[]) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  assert.equal(new Set(FINISH_NAMES.map((n) => FINISHES[n].amp.cover.join(","))).size, FINISH_NAMES.length, "no two the same amp");
  assert.equal(new Set(FINISH_NAMES.map((n) => FINISHES[n].rug.field.join(","))).size, FINISH_NAMES.length, "no two the same rug");
  const F = FINISHES;
  assert.ok(lin(F.black.amp.cover) < 0.03 && lin(F.black.amp.piping) < 0.08 && lin(F.black.keys.body) < 0.03 && lin(F.black.grand.body) < 0.03 && lin(F.black.booth) < 0.03, "black: nothing pale on its gear");
  assert.ok(F.black.amp.cloth.over.every((v) => v < 90) && F.black.rug.field.every((v) => v < 40), "black: black cloth, a charcoal rug");
  assert.ok(lin(F.white.amp.cover) > 0.4 && lin(F.white.keys.body) > 0.4 && lin(F.white.grand.body) > 0.4 && lin(F.white.booth) > 0.4 && F.white.rug.field.every((v) => v > 150), "white");
  assert.ok(F.natural.amp.cover[0] > F.natural.amp.cover[2] * 2.5 && F.natural.keys.body[0] > F.natural.keys.body[2] * 2.5 && F.natural.grand.body[0] > F.natural.grand.body[2] * 2.5 && F.natural.amp.rough > 0.7, "natural: tweed, and wood");
  assert.ok(F.sparkle.amp.cover[1] > F.sparkle.amp.cover[0] * 1.5 && F.sparkle.keys.body[0] > F.sparkle.keys.body[1] * 8 && lin(F.sparkle.grand.body) > 0.4, "sparkle: seafoam amps, a red keyboard, a white grand");
  assert.ok(F.blue.amp.cover[2] > F.blue.amp.cover[0] * 3 && F.blue.rug.field[2] > F.blue.rug.field[0] * 3 && F.blue.booth[2] > F.blue.booth[0] * 3, "blue");
  assert.ok(lin(F.blue.grand.body) < 0.03 && lin(F.cherry.grand.body) < 0.03, "a black grand where the finish has no other");
  // no two the same lacquer or the same guitar
  const key = (c: readonly number[]) => c.join(",");
  assert.equal(new Set(FINISH_NAMES.map((n) => key(FINISHES[n].wrap.base))).size, FINISH_NAMES.length);
  assert.equal(new Set(FINISH_NAMES.map((n) => key(FINISHES[n].burst.stops[0]))).size, FINISH_NAMES.length);
  // what each is: black is black, white is light, natural is wood (more red than blue), sparkle has its flecks
  const lum = (c: readonly number[]) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  assert.ok(lum(FINISHES.black.wrap.base) < 25 && lum(FINISHES.white.wrap.base) > 200);
  assert.ok(FINISHES.natural.wrap.base[0] > FINISHES.natural.wrap.base[2] * 1.8 && FINISHES.blue.wrap.base[2] > FINISHES.blue.wrap.base[0] * 3);
  assert.ok((FINISHES.sparkle.wrap.sparkle ?? 0) > 0 && FINISH_NAMES.filter((n) => FINISHES[n].wrap.sparkle).length === 1);
  // a band in black wears black: every shirt dark, and its jeans its own
  const dark = (hex: number) => ((hex >> 16) & 255) < 70 && ((hex >> 8) & 255) < 50 && (hex & 255) < 60;
  assert.ok(ROLES.every((r) => dark(FINISHES.black.shirts[r])) && FINISHES.black.jeans!.every(dark));
  assert.ok(!ROLES.every((r) => dark(FINISHES.sparkle.shirts[r])));
});

test("a song's finish: one of its family's, by its seed, the same for the same song; every family has its finishes and their shares are the whole", () => {
  for (const fam of FAMILIES) {
    const list = FAMILY_FINISHES[fam];
    assert.ok(list.length >= 2, `${fam}: more than one finish`);
    assert.ok(Math.abs(list.reduce((a, [, s]) => a + s, 0) - 1) < 1e-9, `${fam}: the shares sum to 1`);
    for (const [name] of list) assert.ok(name in FINISHES);
    // over many seeds: every one of its finishes is drawn, about as often as its share, and nothing else
    const n = 4000, count = new Map<string, number>();
    for (let s = 1; s <= n; s++) { const f = finishFor(fam, s * 7919 + 13); count.set(f, (count.get(f) ?? 0) + 1); }
    assert.deepEqual([...count.keys()].sort(), list.map(([name]) => name).sort(), `${fam}: its own finishes and no other`);
    for (const [name, share] of list) assert.ok(Math.abs(count.get(name)! / n - share) < 0.05, `${fam}: ${name} about ${share} of the time (${count.get(name)! / n})`);
    assert.equal(finishFor(fam, 2497017991), finishFor(fam, 2497017991));
  }
  // metal is in black most of the time; a warm ballad never is
  assert.equal(FAMILY_FINISHES.blood[0][0], "black");
  assert.ok(!FAMILY_FINISHES.candle.some(([n]) => n === "black") && !FAMILY_FINISHES.blood.some(([n]) => n === "white" || n === "sparkle"));
});

test("the finish a show draws: the one asked for (`cherry` or `0`: as built), else the song's own by its tags and seed; as built for a song with no tags", () => {
  const metal = { character: { song_tags: { genre: [["heavy metal", 0.6], ["thrash metal", 0.5], ["pop", 0.05]] as [string, number][], energy: [["aggressive, heavy, brutal music", 0.4]] as [string, number][] } } };
  assert.equal(familyOf(metal), "blood", "the planner's read of the tags");
  assert.equal(familyOf({}), null);
  assert.equal(familyOf(null), null);
  assert.equal(finishOf(null, {}, 7), FINISHES.cherry, "no tags: as built");
  assert.equal(finishOf("0", metal, 7), FINISHES.cherry);
  assert.equal(finishOf("cherry", metal, 7), FINISHES.cherry);
  assert.equal(finishOf("white", metal, 7), FINISHES.white, "any song in the finish asked for");
  assert.equal(finishOf("no-such-finish", metal, 7), finishOf(null, metal, 7), "a name that is no finish asks nothing");
  for (const seed of [1, 2, 3, 99, 2497017991]) assert.equal(finishOf(null, metal, seed), FINISHES[finishFor("blood", seed)]);
  // a rock song in the hot family (pop-punk beside hip-hop) is no show band: black, cherry or blue, never the glitter
  const tags = (rock: number) => ({ character: { song_tags: { genre: [["hip-hop, rap", 0.5], ["alternative rock", rock], ["pop", 0.3]] as [string, number][] } } });
  assert.equal(familyOf(tags(0.45)), "hot");
  assert.ok(Math.abs(rockOf(tags(0.45)) - 0.45) < 1e-12 && rockOf({}) === 0 && rockOf(null) === 0);
  assert.equal(rockOf({ character: { song_tags: { genre: [["heavy metal", 0.6], ["alternative rock", 0.2]] } } }), 0.6, "the most of its rock genres");
  const drawn = (rock: number) => new Set(Array.from({ length: 400 }, (_, s) => finishOf(null, tags(rock), s * 7919 + 1).name));
  assert.deepEqual([...drawn(ROCK + 0.01)].sort(), ["black", "blue", "cherry"], "a rock song");
  assert.deepEqual([...drawn(ROCK - 0.01)].sort(), ["black", "sparkle", "white"], "not one: the family's own");
  for (const [fam, list] of Object.entries(ROCK_FINISHES)) {
    assert.ok(Math.abs(list!.reduce((a, [, s]) => a + s, 0) - 1) < 1e-9 && !list!.some(([n]) => n === "sparkle" || n === "white"), `${fam}: a rock song's finishes`);
    assert.ok(FAMILY_FINISHES[fam as "hot"].some(([n]) => n === "sparkle"), `${fam}: a family the show bands wear`);
  }
  // the line itself, by the owner's library: Bring Me to Life (0.39) and Move Along (0.38) are rock songs, Too Close
  // (0.34) and Extreme Ways (0.33) are not
  assert.ok(ROCK > 0.34 && ROCK <= 0.38, `the line: ${ROCK}`);
  assert.ok(!drawn(0.39).has("sparkle") && drawn(0.34).has("sparkle"));
  // a family with no rock table keeps its own for a rock song
  assert.equal(finishFor("candle", 12345, true), finishFor("candle", 12345, false));
  // the page: the finish by the address, the map and the show's seed; its pictures, its bass, its wardrobe
  const main = fs.readFileSync(path.join(here, "main.ts"), "utf-8");
  assert.match(main, /const finish = finishOf\(params\.get\("finish"\), map as never, Number\(\(sheet as \{ generated\?: \{ seed\?: number \} \}\)\.generated\?\.seed\) \|\| 1\);/);
  assert.match(main, /propTextures\(finish\) : null;/);
  assert.match(main, /\{ shine: true, textures: true \}, shadows, finish\) : null;/);
  assert.match(main, /coloursOf\(ch\.tone, ch\.hairTone, finish\.shirts\[role\], ch\.fem, finish\.jeans, ch\.outfit\)/);
  const mats = fs.readFileSync(path.join(here, "prop-materials.ts"), "utf-8");
  assert.match(mats, /const stuff = finished\(finish\);/);
  assert.match(mats, /\(Object\.keys\(stuff\) as \(keyof PropMaterials\)\[\]\)\.map\(\(k\) => \[k, make\(stuff\[k\]\)\]\)/);
  // the band's page draws the song in its finish too (and any finish asked for): its pictures, its materials, its wardrobe
  const band = fs.readFileSync(path.join(here, "band-page.ts"), "utf-8");
  assert.match(band, /const finish = finishOf\(params\.get\("finish"\), map as never, seed\);\nconst tex = detail \? propTextures\(finish\) : null;\nconst M = tex \? propMaterials\(lights, room, tex, \{ shine: true, textures: true \}, shadows, finish\) : null;/);
  assert.match(band, /coloursOf\(c\.tone, c\.hairTone, finish\.shirts\[role\], c\.fem, finish\.jeans, c\.outfit\), peopleMade, shadows\)/);
});

test("what each material is in a finish: the bass's body, an amp's covering and piping, a keyboard's case, a grand's, the booth's body, and the rug's, the cloth's and the panel's colours without their pictures; nothing else of the table moves", () => {
  const moved = ["bassBody", "ampCover", "piping", "grille", "weave", "panel", "keysCase", "grandCase", "rug", "boothBody"] as const;
  for (const name of FINISH_NAMES) {
    const f = FINISHES[name], stuff = finished(f);
    assert.deepEqual(Object.keys(stuff).sort(), Object.keys(PROP_STUFF).sort(), `${name}: every material still there`);
    for (const k of Object.keys(PROP_STUFF) as (keyof typeof PROP_STUFF)[]) if (!(moved as readonly string[]).includes(k)) assert.equal(stuff[k], PROP_STUFF[k], `${name}: ${k} is the table's own`);
    assert.deepEqual([stuff.bassBody.albedo, stuff.ampCover.albedo, stuff.ampCover.rough, stuff.piping.albedo], [f.bass, f.amp.cover, f.amp.rough, f.amp.piping], name);
    assert.deepEqual([stuff.keysCase.albedo, stuff.keysCase.rough, stuff.grandCase.albedo, stuff.grandCase.rough, stuff.boothBody.albedo], [f.keys.body, f.keys.rough, f.grand.body, f.grand.rough, f.booth], name);
    assert.deepEqual([stuff.grille.albedo, stuff.weave.albedo, stuff.panel.albedo, stuff.rug.albedo], [f.amp.cloth.flat, f.amp.cloth.flat, f.amp.panel.flat, f.rug.flat], name);
    // (each keeps the rest of what it is: its picture, how rough where the finish does not say)
    assert.deepEqual([stuff.grille.map, stuff.weave.map, stuff.panel.map, stuff.rug.map, stuff.piping.rough, stuff.boothBody.rough], ["grille", "weave", "panel", "rug", PROP_STUFF.piping.rough, PROP_STUFF.boothBody.rough], name);
  }
  // what they were cut from: an amp's covering and the booth's body were the covering everything had, a keyboard's
  // case and a grand's the lacquered black
  assert.deepEqual(PROP_STUFF.ampCover, PROP_STUFF.tolex); assert.deepEqual(PROP_STUFF.boothBody, PROP_STUFF.tolex);
  assert.deepEqual(PROP_STUFF.keysCase, PROP_STUFF.black); assert.deepEqual(PROP_STUFF.grandCase, PROP_STUFF.black);
  // the PA, the wedges and a stand's foot keep the black covering whatever the finish
  assert.equal(finished(FINISHES.white).tolex, PROP_STUFF.tolex);
});

test("the band's trousers: the wardrobe's own jeans, or the finish's where it has its own", () => {
  const own = coloursOf(0.3, 0.2, 0x101013, false), black = coloursOf(0.3, 0.2, 0x101013, false, FINISHES.black.jeans);
  assert.ok(PEOPLE.jeans.includes(own.jeans));
  assert.ok(FINISHES.black.jeans!.includes(black.jeans) && !PEOPLE.jeans.includes(black.jeans));
  assert.deepEqual({ ...own, jeans: 0 }, { ...black, jeans: 0 }, "nothing else of the player changes");
  assert.deepEqual(coloursOf(0.3, 0.2, 0x101013, false, null), own);
});
