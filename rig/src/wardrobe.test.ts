// The wardrobe's choosing (src/wardrobe.ts): what a player is dealt, by their build, the kind of music and their part;
// what goes with what; each piece's cloth; an outfit asked for by name; an outfit drawn with a character.
import { test } from "node:test";
import assert from "node:assert/strict";
import { outfitOf, outfitAsked, pick, PLAIN_OUTFIT, ODDS, TILT, PART, CLOTHS, HAT_CUTS, TOPS, OVERS, BOTTOMS, SHOES, HATS, EXTRAS, type Outfit, type WardrobeKind } from "./wardrobe";
import { characterOf } from "./performer";
import { HAIR_STYLES } from "./figure-detail";
import { FAMILIES } from "../../planner/src/library/palette.ts";
import type { Role } from "./stage";

/** a stream of draws from a seed (each 0 to 1), and how many were taken */
const stream = (seed: number) => { let x = (Math.imul(seed | 0, 0x9e3779b1) ^ 0x5bd1e995) >>> 0, n = 0; const next = () => { n++; x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return x / 4294967296; }; return { next, count: () => n }; };
const N = 3000;
const many = (role: Role, fem: boolean, cut: string, kind: WardrobeKind | null, n = N): Outfit[] => Array.from({ length: n }, (_, i) => outfitOf(stream(i + 1).next, role, fem, cut, kind));
const share = (os: Outfit[], f: (o: Outfit) => boolean) => os.filter(f).length / os.length;
const fam = (family: string, rock = false): WardrobeKind => ({ family, rock });
const KINDS: (WardrobeKind | null)[] = [null, ...FAMILIES.map((f) => fam(f)), fam("hot", true), fam("sand", true)];
const ROLES: Role[] = ["vocals", "guitar", "bass", "keys", "piano", "synth", "drums", "dj"];
const sleeved = (o: Outfit) => o.top === "long" || o.top === "shirt" || o.top === "hoodie" || o.over === "jacket" || o.over === "blazer" || o.over === "open";

test("the plain outfit is what every player wore; a pick goes by the odds times the tilts, a tilt of nothing takes a garment out", () => {
  assert.deepEqual({ ...PLAIN_OUTFIT, cloth: null }, { top: "tee", over: "none", bottom: "jeans", shoes: "boots", hat: "none", extras: [], rolled: false, legs: "bare", cloth: null });
  assert.equal(PLAIN_OUTFIT.cloth.bottom, null, "the jeans are the finish's");
  const odds = { a: 1, b: 2, c: 1 };
  assert.equal(pick(odds, 0), "a"); assert.equal(pick(odds, 0.26), "b"); assert.equal(pick(odds, 0.74), "b"); assert.equal(pick(odds, 0.76), "c"); assert.equal(pick(odds, 1), "c");
  assert.equal(pick(odds, 0.3, { a: 3 }), "a", "a tilt moves the shares: a 3 of 6");
  assert.equal(pick(odds, 0.9, { c: 0 }), "b", "and takes a garment out");
  assert.equal(pick(odds, 0.6, { b: 2 }, { b: 0.25 }, undefined), "b", "tilts multiply: b 1 of 3, from a third to two thirds");
  let b = 0; for (let i = 0; i < 4000; i++) if (pick(odds, (i + 0.5) / 4000) === "b") b++;
  assert.equal(b, 2000);
});

test("an outfit takes the same twenty draws whatever it comes to, so it is the same each time and one garment's odds do not move another's draw", () => {
  for (const kind of KINDS) for (const role of ROLES) for (const fem of [false, true]) for (const cut of ["short", "afro"]) for (const seed of [1, 2, 3, 40, 500]) {
    const s = stream(seed), o = outfitOf(s.next, role, fem, cut, kind);
    assert.equal(s.count(), 20, `${role} ${kind?.family}: ${s.count()} draws`);
    assert.deepEqual(outfitOf(stream(seed).next, role, fem, cut, kind), o);
    assert.ok(TOPS.includes(o.top) && OVERS.includes(o.over) && BOTTOMS.includes(o.bottom) && SHOES.includes(o.shoes) && HATS.includes(o.hat) && o.extras.every((e) => EXTRAS.includes(e)));
    assert.deepEqual(o.extras, EXTRAS.filter((e) => o.extras.includes(e)), "each extra once, in the list's order");
  }
  // (one garment's tilt leaves the others' draws: metal's tops are not disco's, the hats of a short-haired guitarist
  // in two kinds differ only where the hats' own odds do)
  const a = many("guitar", false, "short", null, 400), b = many("guitar", false, "short", { family: null, rock: true }, 400);
  assert.deepEqual(a, b, "no family read: no tilt, rock or not");
});

test("by build: no man in a skirt or a dress, a woman in one about four times in ten; a hat only on hair that lies under it", () => {
  const men = many("guitar", false, "short", null), women = many("guitar", true, "long", null);
  assert.equal(share(men, (o) => o.bottom === "skirt" || o.bottom === "dress"), 0);
  const skirts = share(women, (o) => o.bottom === "skirt" || o.bottom === "dress");
  assert.ok(skirts > 0.3 && skirts < 0.46, `women in a skirt or a dress: ${skirts.toFixed(3)}`);
  assert.ok(Math.abs(share(men, (o) => o.top === "tee") - ODDS.top.m.tee) < 0.04 && Math.abs(share(women, (o) => o.top === "sleeveless") - ODDS.top.f.sleeveless) < 0.04, "the plain odds with no music read");
  for (const cut of HAIR_STYLES) {
    const hats = share(many("guitar", false, cut, null, 600), (o) => o.hat !== "none");
    if (HAT_CUTS.includes(cut)) assert.ok(hats > 0.17 && hats < 0.36, `${cut}: a hat ${hats.toFixed(2)} of the time`);
    else assert.equal(hats, 0, `${cut}: hair that stands through a hat wears none`);
  }
  assert.deepEqual([...HAT_CUTS].sort(), ["bald", "bob", "buzz", "long", "short", "shag", "shoulder", "tied"].sort());
  for (const c of HAT_CUTS) assert.ok((HAIR_STYLES as readonly string[]).includes(c));
});

test("by the kind of music: metal sleeveless, in vests and boots and never a blazer; a ballad in blazers and scarves; hip-hop in hoodies, caps, chains and sneakers; disco in shirts and chains; the electric family in shades; folk-rock in open shirts, one round the waist, a beanie; a rock song in a show band's family as rock", () => {
  const of = (family: string, rock = false, fem = false) => many("guitar", fem, "short", fam(family, rock));
  const blood = of("blood"), candle = of("candle"), hot = of("hot"), sand = of("sand"), uv = of("uv"), night = of("night-candle"), dream = of("dream");
  const s = share;
  assert.ok(s(blood, (o) => o.top === "sleeveless") > s(candle, (o) => o.top === "sleeveless") * 4, "metal sleeveless");
  // (and against a band no music is read for: a tilt is its own, not only another family's lack)
  const none = many("guitar", false, "short", null), caps = (o: Outfit) => o.hat === "cap" || o.hat === "back-cap";
  assert.ok(s(blood, (o) => o.top === "sleeveless") > s(none, (o) => o.top === "sleeveless") * 1.8, `metal sleeveless: ${s(blood, (o) => o.top === "sleeveless").toFixed(3)} against ${s(none, (o) => o.top === "sleeveless").toFixed(3)}`);
  assert.ok(s(hot, caps) > s(none, caps) * 2 && s(hot, (o) => o.top === "hoodie") > s(none, (o) => o.top === "hoodie") * 1.8, `hip-hop in caps: ${s(hot, caps).toFixed(3)} against ${s(none, caps).toFixed(3)}`);
  assert.equal(s(blood, (o) => o.over === "blazer"), 0); assert.equal(s(blood, (o) => o.hat === "brim"), 0); assert.equal(s(blood, (o) => o.extras.includes("tie")), 0);
  assert.ok(s(blood, (o) => o.over === "vest") > s(dream, (o) => o.over === "vest") * 1.6 && s(blood, (o) => o.shoes === "boots") > 0.75 && s(blood, (o) => o.extras.includes("wristbands")) > s(candle, (o) => o.extras.includes("wristbands")) * 3);
  assert.ok(s(candle, (o) => o.over === "blazer") > s(hot, (o) => o.over === "blazer") * 4 && s(candle, (o) => o.extras.includes("scarf")) > s(hot, (o) => o.extras.includes("scarf")) * 5, "a ballad in a blazer and a scarf");
  assert.ok(s(hot, (o) => o.top === "hoodie") > s(candle, (o) => o.top === "hoodie") * 3 && s(hot, (o) => o.hat === "cap" || o.hat === "back-cap") > s(candle, (o) => o.hat === "cap" || o.hat === "back-cap") * 4, "hip-hop in a hoodie and a cap");
  assert.ok(s(hot, (o) => o.shoes === "sneakers") > 0.6 && s(hot, (o) => o.extras.includes("chain")) > s(candle, (o) => o.extras.includes("chain")) * 4);
  assert.ok(s(sand, (o) => o.top === "shirt") > s(hot, (o) => o.top === "shirt") * 3 && s(sand, (o) => o.extras.includes("chain")) > s(dream, (o) => o.extras.includes("chain")) * 3, "disco in a shirt and a chain");
  assert.ok(s(of("sand", false, true), (o) => o.bottom === "dress") > s(of("blood", false, true), (o) => o.bottom === "dress") * 4, "a disco singer's dress");
  assert.ok(s(uv, (o) => o.extras.includes("shades")) > s(candle, (o) => o.extras.includes("shades")) * 5, "the electric family in shades");
  assert.ok(s(night, (o) => o.over === "open") > s(sand, (o) => o.over === "open") * 2.5 && s(night, (o) => o.extras.includes("waist")) > s(dream, (o) => o.extras.includes("waist")) * 4 && s(night, (o) => o.hat === "beanie") > s(sand, (o) => o.hat === "beanie") * 3, "folk-rock in flannel and a beanie");
  // a rock song in a show band's family is dressed as rock, the same in both; elsewhere the family's own
  const punk = of("hot", true);
  assert.deepEqual(of("sand", true), punk, "the sand family's rock songs the same");
  assert.ok(s(punk, (o) => o.over === "jacket") > s(hot, (o) => o.over === "jacket") * 1.15 && s(punk, (o) => o.top === "hoodie") < s(hot, (o) => o.top === "hoodie") * 0.6, `leather, not a hoodie (a jacket ${s(punk, (o) => o.over === "jacket").toFixed(3)} against ${s(hot, (o) => o.over === "jacket").toFixed(3)}, a hoodie ${s(punk, (o) => o.top === "hoodie").toFixed(3)} against ${s(hot, (o) => o.top === "hoodie").toFixed(3)})`);
  assert.deepEqual(of("blood", true), blood);
  // every family has its tilt, every tilt is a family's (or rock's) and names real garments
  assert.deepEqual(Object.keys(TILT).sort(), [...FAMILIES, "rock"].sort());
  const LISTS: Record<string, readonly string[]> = { top: TOPS, over: OVERS, bottom: BOTTOMS, shoes: SHOES, hat: HATS, extra: EXTRAS };
  for (const [name, t] of [...Object.entries(TILT), ...Object.entries(PART)]) for (const [layer, odds] of Object.entries(t)) for (const [g, k] of Object.entries(odds as Record<string, number>)) {
    assert.ok(LISTS[layer]?.includes(g), `${name} tilts ${layer}.${g}`);
    assert.ok(k >= 0 && k <= 8, `${name} ${g}: ${k}`);
  }
});

test("by the part: a drummer in no blazer, no scarf, nothing with a brim, seldom a skirt, mostly nothing over the top; a DJ in a hoodie more than a guitarist; whoever sings dresses up more", () => {
  for (const kind of KINDS) {
    const drums = many("drums", true, "short", kind, 1200);
    assert.equal(share(drums, (o) => o.over === "blazer" || o.hat === "brim" || o.extras.includes("scarf")), 0, `${kind?.family}: a drummer`);
    assert.ok(share(drums, (o) => o.bottom === "skirt" || o.bottom === "dress") < 0.09, `${kind?.family}: a drummer's skirt ${share(drums, (o) => o.bottom === "skirt" || o.bottom === "dress").toFixed(3)}`);
  }
  const drums = many("drums", false, "short", null), guitar = many("guitar", false, "short", null), vocals = many("vocals", false, "short", null), dj = many("dj", false, "short", null);
  assert.ok(share(drums, (o) => o.over === "none") > share(guitar, (o) => o.over === "none") + 0.15 && share(drums, (o) => o.top === "sleeveless") > share(guitar, (o) => o.top === "sleeveless") * 1.5);
  assert.ok(share(vocals, (o) => o.over !== "none") > share(guitar, (o) => o.over !== "none") + 0.05, "whoever sings wears a layer more often");
  assert.ok(share(dj, (o) => o.top === "hoodie") > share(guitar, (o) => o.top === "hoodie") * 1.5 && share(dj, (o) => o.hat === "cap" || o.hat === "back-cap") > share(guitar, (o) => o.hat === "cap" || o.hat === "back-cap") * 1.5);
  assert.ok(share(many("guitar", false, "short", null), (o) => o.extras.includes("scarf")) < share(vocals, (o) => o.extras.includes("scarf")) * 0.5, "a strap lies badly on a scarf");
  for (const r of Object.keys(PART)) assert.ok(ROLES.includes(r as Role), r);
});

test("what goes with what: a tie with a buttoned shirt only; no scarf under a hood; no shirt round the waist over a dress or under a blazer; wristbands on bare wrists; a hoodie under a jacket or a vest and never a blazer, and no hooded dress; sleeves pushed up only where they show; tights only under a skirt", () => {
  let n = 0, both = 0;
  for (const kind of KINDS) for (const role of ROLES) for (const fem of [false, true]) for (const o of many(role, fem, "short", kind, 250)) {
    n++;
    const what = JSON.stringify({ ...o, cloth: 0 });
    if (o.extras.includes("tie")) assert.equal(o.top, "shirt", what);
    if (o.extras.includes("scarf")) assert.notEqual(o.top, "hoodie", what);
    if (o.extras.includes("waist")) assert.ok(o.bottom !== "dress" && o.over !== "blazer", what);
    if (o.extras.includes("wristbands")) assert.ok(!sleeved(o) || o.rolled, what);
    if (o.top === "hoodie") { assert.ok(o.over !== "blazer" && o.over !== "open" && o.bottom !== "dress", what); if (o.over !== "none") both++; }
    if (o.rolled) assert.ok((o.top === "long" || o.top === "shirt") && o.over !== "jacket" && o.over !== "blazer", what);
    if (o.legs === "tights") assert.ok(o.bottom === "skirt" || o.bottom === "dress", what);
    assert.equal(o.cloth.bottom !== null, o.bottom === "skirt" || o.bottom === "shorts", "a skirt's and shorts' own cloth; jeans are the finish's, a dress is its top's");
    // each piece's cloth is one of its own table's for the kind of music (or the plain one where the piece is not worn)
    const key = !kind || !kind.family ? "any" : kind.rock && (kind.family === "hot" || kind.family === "sand") ? "rock" : kind.family, from = (piece: string) => CLOTHS[piece][key] ?? CLOTHS[piece].any;
    if (o.over !== "none") assert.ok(from(o.over).includes(o.cloth.over), `${o.over} ${key}`); else assert.equal(o.cloth.over, PLAIN_OUTFIT.cloth.over);
    if (o.cloth.bottom) assert.ok(from(o.bottom).includes(o.cloth.bottom));
    if (o.hat !== "none") assert.ok(from(o.hat === "back-cap" ? "cap" : o.hat).includes(o.cloth.hat)); else assert.equal(o.cloth.hat, PLAIN_OUTFIT.cloth.hat);
    if (o.shoes === "sneakers") assert.ok(from("sneakers").includes(o.cloth.shoes)); else assert.equal(o.cloth.shoes, PLAIN_OUTFIT.cloth.shoes);
    assert.ok(from("scarf").includes(o.cloth.scarf) && from("open").includes(o.cloth.waist));
  }
  assert.ok(n > 30000 && both > 200, `a jacket or a vest over a hoodie is dealt (${both} of ${n})`);
  // the cloths: every table has a list for any music, its other lists a family's or rock's; a colour and a roughness
  for (const [piece, t] of Object.entries(CLOTHS)) {
    assert.ok(t.any?.length, `${piece} for any music`);
    for (const [key, list] of Object.entries(t)) {
      assert.ok(key === "any" || key === "rock" || (FAMILIES as string[]).includes(key), `${piece}.${key}`);
      assert.ok(list.length > 0);
      for (const [colour, rough] of list) assert.ok(Number.isInteger(colour) && colour >= 0 && colour <= 0xffffff && rough >= 0.3 && rough <= 1, `${piece}.${key}: ${colour.toString(16)} ${rough}`);
    }
  }
  for (const piece of ["jacket", "vest", "blazer", "open", "skirt", "shorts", "beanie", "cap", "brim", "sneakers", "scarf"]) assert.ok(CLOTHS[piece], piece);
});

test("an outfit asked for by name (a page's `&wear=`): each garment in its own layer, the rest plain; words that are no garment are passed over; the plain outfit is not written on", () => {
  const o = outfitAsked("hoodie, jacket,skirt,sneakers,beanie,shades,chain,rolled,tights,nonsense,shades");
  assert.deepEqual([o.top, o.over, o.bottom, o.shoes, o.hat, o.extras, o.rolled, o.legs], ["hoodie", "jacket", "skirt", "sneakers", "beanie", ["shades", "chain"], true, "tights"]);
  assert.deepEqual([o.cloth.over, o.cloth.bottom, o.cloth.hat, o.cloth.shoes], [CLOTHS.jacket.any[0], CLOTHS.skirt.any[0], CLOTHS.beanie.any[0], CLOTHS.sneakers.any[0]]);
  assert.deepEqual(outfitAsked(""), PLAIN_OUTFIT); assert.notEqual(outfitAsked(""), PLAIN_OUTFIT);
  assert.equal(outfitAsked("back-cap").cloth.hat, CLOTHS.cap.any[0]);
  assert.equal(outfitAsked("dress").cloth.bottom, null); assert.equal(outfitAsked("skirt,jeans").cloth.bottom, null);
  assert.deepEqual(outfitAsked("none"), PLAIN_OUTFIT, "`none` is no garment");
  assert.deepEqual(PLAIN_OUTFIT.extras, []); assert.equal(PLAIN_OUTFIT.top, "tee");
  for (const g of [...TOPS, ...OVERS, ...BOTTOMS, ...SHOES, ...HATS, ...EXTRAS]) assert.ok(outfitAsked(g), g);
});

test("a character's outfit is drawn with it, after everything it had, the same each time; over the seeds a band is dressed in many ways, and few as every player was", () => {
  const seen = { top: new Set<string>(), over: new Set<string>(), bottom: new Set<string>(), hat: new Set<string>(), extra: new Set<string>() };
  let plain = 0, n = 0;
  for (let seed = 1; seed <= 150; seed++) for (const role of ["vocals", "guitar", "bass", "drums", "piano"] as const) {
    const kind = { family: FAMILIES[seed % FAMILIES.length], rock: seed % 3 === 0 };
    const a = characterOf(seed, role, role === "vocals" ? (seed % 2 ? "female" : "male") : undefined, { kind }), b = characterOf(seed, role, role === "vocals" ? (seed % 2 ? "female" : "male") : undefined, { kind });
    assert.deepEqual(a.outfit, b.outfit);
    const o = a.outfit;
    if (o.hat !== "none") assert.ok(HAT_CUTS.includes(a.cut), `${a.cut} under a ${o.hat}`);
    if (!a.fem) assert.ok(o.bottom === "jeans" || o.bottom === "shorts");
    seen.top.add(o.top); seen.over.add(o.over); seen.bottom.add(o.bottom); seen.hat.add(o.hat); o.extras.forEach((e) => seen.extra.add(e));
    n++;
    if (o.top === "tee" && o.over === "none" && o.bottom === "jeans" && o.shoes === "boots" && o.hat === "none" && !o.extras.length) plain++;
  }
  assert.deepEqual([seen.top.size, seen.over.size, seen.bottom.size, seen.hat.size, seen.extra.size], [TOPS.length, OVERS.length, BOTTOMS.length, HATS.length, EXTRAS.length], "every garment is dealt to someone");
  assert.ok(plain / n < 0.12 && plain > 0, `${plain} of ${n} in the T-shirt, jeans and boots alone`);
  // no music read (a page without a map): still an outfit
  assert.ok(TOPS.includes(characterOf(7, "drums").outfit.top));
});
