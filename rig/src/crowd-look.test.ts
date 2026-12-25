// The crowd's colours and the figure of its near rows (crowd-look.ts; a trial, 2026-11-20: the owner, of variety
// across the whole crowd and better figures for the rows nearest the camera, "i think we can try this out").
// What is held here: the looks come from a stream of their own (the crowd the owner judged stands, is built and moves
// as it did, and a beam stops where it did); each colour is at the level its grey was, so the crowd as a whole gives
// back the light it did; the far figure's surface is the one it was, with what each vertex is made of marked on it;
// the near rows' figure is a person, inside the far figure's shape to a few centimetres; and the scene draws both
// by one rule, `?variety=0` the grey crowd of far figures it was.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Vector3, type BufferGeometry } from "three";
import { loadScene } from "./scene-loader";
import { CROWD } from "./rig";
import { placeFigures, figureGeometry, figuresHit, stillMotion, settled, armRaise, armUp, rng, FIGURE, FIGURE_TOP, FIGURE_DETAIL, ZONE, OPT, PART, ARM, ARM_ON, CROWD_SEED, type Figure, type FigureLook, type Rgb } from "./crowd";
import { dressFigures, lookOf, tinted, pick, linear, lumaOf, hairReach, personGeometry, zoneColour, optShown, LOOK, PERSON, LOOK_DRAWS } from "./crowd-look";

const here = path.dirname(fileURLToPath(import.meta.url));
const read = (...p: string[]) => fs.readFileSync(path.join(here, ...p), "utf-8");
const houseJson = () => JSON.parse(read("..", "scenes", "house.json"));
const house = (opts: { variety?: boolean; arms?: boolean } = {}) => { loadScene(houseJson(), "house", opts); return CROWD.figures!; };
/** Two lists alike, item by item, the first that differs named. Never a deepEqual of the crowd's thousands of figures:
 *  one that fails writes a diff of the two lists, and on 2026-11-21 that took 43 GB of the machine's memory before it
 *  was stopped. */
function alike(a: readonly unknown[], b: readonly unknown[], what: string): void {
  assert.equal(a.length, b.length, `${what}: as many`);
  for (let k = 0; k < a.length; k++) { const x = JSON.stringify(a[k]), y = JSON.stringify(b[k]); if (x !== y) assert.fail(`${what}: item ${k}: ${x} against ${y}`); }
}
const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;
/** a colour's level as `tinted` sets it: the mean of its luminance and of its three channels */
const level = (c: readonly number[]) => 0.5 * lumaOf(c) + (c[0] + c[1] + c[2]) / 6;
const grey = (c: readonly number[]) => Math.max(...c) - Math.min(...c) < 1e-9;
const without = (f: Figure) => ({ ...f, look: null });

test("the house's crowd is dressed from a stream of its own: every figure a look, the same every run, and where each figure stands, its build and its motion are the grey crowd's; ?variety=0 is the grey crowd", () => {
  const plain = house({ variety: false }).figures.map((f) => ({ ...f }));
  assert.ok(plain.length > 3000 && plain.every((f) => f.look === null), "the grey crowd has no looks");
  const F = house().figures;
  assert.equal(F.length, plain.length);
  assert.ok(F.every((f) => f.look !== null), "every figure has a look");
  alike(F.map(without), plain, "nothing but the look differs");
  // the same again; and a figure's look is its own (its place in the crowd's order), whatever the others'
  const again = house().figures;
  alike(again.map((f) => f.look), F.map((f) => f.look), "the same looks again");
  // a look is the same whether the crowd raises its arms or not (`?arms=0`)
  const looks = F.map((f) => f.look);
  alike(house({ arms: false }).figures.map((f) => f.look), looks, "the looks of the crowd without its arms");
  house();
  const few = plain.slice(0, 40).map((f) => ({ ...f }));
  dressFigures(few, CROWD_SEED);
  alike(few.map((f) => f.look), F.slice(0, 40).map((f) => f.look), "a figure's look does not depend on how many follow it");
  // another seed: another crowd's looks
  const other = plain.slice(0, 200).map((f) => ({ ...f }));
  dressFigures(other, CROWD_SEED + 1);
  assert.ok(other.filter((f, k) => JSON.stringify(f.look) !== JSON.stringify(F[k].look)).length > 150, "the looks are the seed's");
  // (each figure spends the same number of draws of the looks' own stream: a later rule has draws to spend without
  // moving every figure after. The stream by hand: its seed, a figure's draws, the first of them its shirt's hue,
  // the seventh its haircut, the eighth its arms)
  assert.ok(LOOK_DRAWS >= 8, "draws to spare");
  const next = rng(CROWD_SEED * 104729 + 71);
  for (let k = 0; k < 60; k++) {
    const u = Array.from({ length: LOOK_DRAWS }, () => next()), f = F[k];
    const cls = f.clothes < LOOK.dark ? "dark" : f.clothes < LOOK.mid ? "mid" : "light";
    assert.deepEqual(f.look!.shirt, tinted(pick(LOOK.shirt[cls], u[0])[1], f.clothes, LOOK.vivid.shirt), `figure ${k}'s shirt is its own first draw's`);
    assert.equal(f.look!.cut, u[6] < LOOK.shaved ? -1 : u[6] < LOOK.shaved + LOOK.long ? 1 : 0, `figure ${k}'s haircut its seventh's`);
    assert.equal(f.look!.bare, u[7] < LOOK.bare, `figure ${k}'s arms its eighth's`);
  }
  const rigSrc = read("rig.ts");
  assert.match(rigSrc, /const figures = placeFigures\(c\.halfW, c\.zFrom, c\.zTo, r\.stage\.floorY, \{ seed: c\.seed, clear, arms: c\.arms \}\);\n[^\n]*\n\s*if \(c\.variety !== false\) dressFigures\(figures\.figures, c\.seed\);/);
  // a beam stops where it did: the stop is solved on the frames, which are the grey crowd's
  const dressed = house(), n = new Vector3(), n2 = new Vector3(), motion = stillMotion();
  const hits: number[] = [];
  let s = 5;
  const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  const rays = Array.from({ length: 200 }, () => ({ o: new Vector3((rnd() - 0.5) * 30, 6 + rnd() * 6, -4 + rnd() * 6), d: new Vector3((rnd() - 0.5) * 0.8, -0.5 - rnd() * 0.4, 0.4 + rnd()).normalize() }));
  for (const r of rays) hits.push(figuresHit(dressed, motion, r.o, r.d, 90, n));
  const greyCrowd = house({ variety: false });
  rays.forEach((r, k) => assert.equal(figuresHit(greyCrowd, motion, r.o, r.d, 90, n2), hits[k], `ray ${k}`));
  assert.ok(hits.filter((t) => t < 90).length > 100, "the rays meet the crowd");
  house();
});

test("each colour at the level its grey was: a shirt at its clothes', hair at its hair's; the crowd as a whole gives back the light it did, in white light and in a red, a green and a blue one", () => {
  const F = house().figures;
  for (const f of F) {
    const l = f.look!;
    assert.ok(Math.abs(level(l.shirt) - f.clothes) < 1e-9, "a shirt at its clothes' level");
    assert.ok(Math.abs(level(l.hair) - f.hair) < 1e-9, "hair at its hair's level");
    for (const c of [l.shirt, l.legs, l.skin, l.hair, l.arm]) assert.ok(c.every((v) => v > 0 && v < LOOK.most), "an albedo, none at the ceiling");
  }
  const clothes = mean(F.map((f) => f.clothes)), hair = mean(F.map((f) => f.hair));
  const ch = (get: (l: FigureLook) => Rgb) => [0, 1, 2].map((k) => mean(F.map((f) => get(f.look!)[k])));
  const shirt = ch((l) => l.shirt), hairs = ch((l) => l.hair);
  assert.ok(Math.abs(mean(F.map((f) => lumaOf(f.look!.shirt))) / clothes - 1) < 0.05, "the shirts as light as the clothes were");
  shirt.forEach((v, k) => assert.ok(Math.abs(v / clothes - 1) < 0.12, `the shirts in a light of channel ${k}: ${(v / clothes).toFixed(3)} of what the clothes gave back`));
  assert.ok(Math.abs(mean(F.map((f) => lumaOf(f.look!.hair))) / hair - 1) < 0.03, "the hair as light as it was");
  hairs.forEach((v, k) => assert.ok(Math.abs(v / hair - 1) < 0.2, `the hair in a light of channel ${k}: ${(v / hair).toFixed(3)}`));
  assert.ok(hairs[0] > hairs[1] && hairs[1] > hairs[2], "hair is warm");
  // trousers are darker than shirts, and none lighter than light denim
  const legs = F.map((f) => level(f.look!.legs));
  assert.ok(mean(legs) < 0.75 * clothes && Math.min(...legs) >= 0.035 - 1e-9 && Math.max(...legs) <= 0.2 + 1e-9, `trousers ${mean(legs).toFixed(3)}`);
  // skin: about what the bare arms gave back (crowd.ts: 0.09 to 0.17), every tone in the crowd, each figure's level
  // within the spread of its tone's
  const skin = F.map((f) => level(f.look!.skin));
  assert.ok(mean(skin) > 0.115 && mean(skin) < 0.15, `the skin's mean level ${mean(skin).toFixed(3)}`);
  for (const [, , y] of LOOK.skin) assert.ok(skin.some((v) => Math.abs(v / y - 1) <= LOOK.skinSpread + 1e-9), `a tone at ${y}`);
  assert.ok(skin.every((v) => LOOK.skin.some(([, , y]) => Math.abs(v / y - 1) <= LOOK.skinSpread + 1e-9)), "every skin is one of the tones");
  for (const f of F) { const k = f.look!.skin; assert.ok(k[0] > k[1] && k[1] > k[2], "skin is skin: red over green over blue"); }
});

test("the wardrobe's shares: half the dark shirts black or charcoal, most of the light ones white, the mid ones in colour; many hues; a twentieth shaved, a third with long hair; six in ten bare-armed, their arms the skin's, the rest's the shirt's", () => {
  const F = house().figures;
  const cls = (f: Figure) => (f.clothes < LOOK.dark ? "dark" : f.clothes < LOOK.mid ? "mid" : "light");
  const share = (name: string) => { const G = F.filter((f) => cls(f) === name); return G.filter((f) => grey(f.look!.shirt)).length / G.length; };
  assert.ok(Math.abs(share("dark") - 0.5) < 0.05, `dark, no hue ${share("dark").toFixed(3)}`);
  assert.ok(share("mid") < 0.2, `mid, no hue ${share("mid").toFixed(3)}`);
  assert.ok(share("light") > 0.5 && share("light") < 0.68, `light, white ${share("light").toFixed(3)}`);
  const hues = new Set(F.map((f) => { const s = f.look!.shirt, m = Math.max(...s); return s.map((c) => Math.round((c / m) * 20)).join(","); }));
  assert.ok(hues.size >= 20, `${hues.size} shirt hues`);
  // a coloured shirt is cloth, not paint: its strongest channel no more than six times its weakest (a red or a blue
  // in full hue is sixteen times)
  for (const f of F) { const s = f.look!.shirt; assert.ok(Math.max(...s) / Math.min(...s) < 6, `a shirt ${s.map((v) => v.toFixed(3))}`); }
  assert.ok(Math.max(...linear(0xb83030)) / Math.min(...linear(0xb83030)) > 15 && LOOK.vivid.shirt < 0.75 && LOOK.vivid.hair < LOOK.vivid.shirt && LOOK.vivid.skin > LOOK.vivid.shirt);
  assert.ok(LOOK.shaved > 0.02 && LOOK.shaved < 0.1 && LOOK.long > 0.25 && LOOK.long < 0.45, "a few shaved heads, a third or so with long hair");
  const cut = (c: number) => F.filter((f) => f.look!.cut === c).length / F.length;
  assert.ok(Math.abs(cut(-1) - LOOK.shaved) < 0.012 && Math.abs(cut(1) - LOOK.long) < 0.025 && cut(0) > 0.55, `shaved ${cut(-1).toFixed(3)}, long ${cut(1).toFixed(3)}`);
  for (const f of F) {
    const l = f.look!;
    assert.deepEqual(l.arm, l.bare ? l.skin : l.shirt);
  }
  assert.ok(LOOK.bare === 0.6 && Math.abs(F.filter((f) => f.look!.bare).length / F.length - LOOK.bare) < 0.03, "six in ten bare-armed, as the arms' own rule had it");
  // hair: the dark in black and browns, the fair in blond, ginger, grey, and a few dyed (a hue no hair grows)
  const dyed = F.filter((f) => { const h = f.look!.hair; return h[2] > h[0] || h[1] > h[0] * 1.02; });
  assert.ok(dyed.length > 5 && dyed.length < F.length * 0.05 && dyed.every((f) => f.hair >= LOOK.fair), `${dyed.length} dyed, all among the fair`);
});

test("tinted: a hue at a level, as much of the hue as asked; pick: a weighted list by a draw", () => {
  for (const y of [0.05, 0.12, 0.2]) {
    assert.deepEqual(tinted(0x808080, y).map((v) => +v.toFixed(9)), [y, y, y], "no hue: the grey of that level");
    for (const hex of [0xb83030, 0x3054b8, 0x34904c, 0xf0e070]) {
      const full = tinted(hex, y), half = tinted(hex, y, 0.5), none = tinted(hex, y, 0);
      for (const c of [full, half, none]) assert.ok(Math.abs(level(c) - y) < 1e-9, "at the level");
      assert.ok(grey(none), "none of the hue: grey");
      const lin = linear(hex), order = (c: readonly number[]) => [0, 1, 2].sort((a, b) => c[a] - c[b]).join("");
      assert.equal(order(full), order(lin)); assert.equal(order(half), order(lin));
      const spread = (c: readonly number[]) => Math.max(...c) / Math.min(...c);
      assert.ok(spread(full) > spread(half) && spread(half) > 1.05, "half the hue is less of it, and some");
      // all of the hue: the colour's own channels, scaled
      assert.ok(Math.abs(full[0] / full[1] - lin[0] / lin[1]) < 1e-9 && Math.abs(full[2] / full[1] - lin[2] / lin[1]) < 1e-9);
    }
  }
  // a level no channel can carry is held at the ceiling
  assert.ok(Math.max(...tinted(0x3054b8, 0.6)) <= LOOK.most + 1e-12 && Math.max(...tinted(0x3054b8, 0.6)) > LOOK.most - 1e-9);
  // a blue in full hue as light as a grey by luminance alone would give back four and a half times the grey's blue;
  // by this rule three times, and as a shirt is dyed (LOOK.vivid) under two and a half
  const blue = linear(0x3054b8);
  assert.ok((0.1 / lumaOf(blue)) * blue[2] > 0.44 && tinted(0x3054b8, 0.1)[2] < 0.33 && tinted(0x3054b8, 0.1)[2] > 0.28 && tinted(0x3054b8, 0.1, LOOK.vivid.shirt)[2] < 0.25);
  const list: [number, string][] = [[1, "a"], [3, "b"], [1, "c"]];
  assert.deepEqual([0, 0.19, 0.21, 0.5, 0.79, 0.81, 0.999, 1, -1].map((u) => pick(list, u)[1]), ["a", "a", "b", "b", "b", "c", "c", "c", "a"]);
  // every list's weights are a hundred, so a weight is a share in a hundred
  for (const l of [LOOK.shirt.dark, LOOK.shirt.mid, LOOK.shirt.light, LOOK.legs, LOOK.skin, LOOK.hair.dark, LOOK.hair.fair]) assert.equal(l.reduce((a, e) => a + e[0], 0), 100);
});

test("what a vertex gives back is the colour of what it is made of; a figure without a look is the grey it was: its clothes' on the body, its hair's on the whole head, its arms' own", () => {
  const f = placeFigures(6, 4, 12, 0).figures[3];
  assert.equal(f.look, null);
  const g = lookOf(f), v = (x: number): Rgb => [x, x, x];
  assert.deepEqual(g, { shirt: v(f.clothes), legs: v(f.clothes), skin: v(f.hair), hair: v(f.hair), arm: v(f.skin), bare: false, cut: 0 });
  // the far figure in that look: the body and the shoulders the clothes', the head the hair's (scene.ts until 2026-11-20:
  // `select(part > 1.5, hair, clothes)`)
  const far = figureGeometry(), Z = far.getAttribute("zone"), P = far.getAttribute("part");
  for (let i = 0; i < Z.count; i++) assert.deepEqual(zoneColour(Z.getX(i), g), v(P.getX(i) === PART.head ? f.hair : f.clothes), `vertex ${i}`);
  // a figure that has a look: its own, not the greys
  const dressed = house().figures[7];
  assert.ok(dressed.look && lookOf(dressed) === dressed.look);
  // a look of its own
  const l: FigureLook = { shirt: [0.1, 0.2, 0.3], legs: [0.04, 0.05, 0.06], skin: [0.2, 0.12, 0.08], hair: [0.07, 0.06, 0.05], arm: [0.2, 0.12, 0.08], bare: true, cut: 0 };
  assert.deepEqual(zoneColour(ZONE.legs, l), l.legs); assert.deepEqual(zoneColour(ZONE.shirt, l), l.shirt); assert.deepEqual(zoneColour(ZONE.sleeve, l), l.shirt);
  assert.deepEqual(zoneColour(ZONE.skin, l), l.skin); assert.deepEqual(zoneColour(ZONE.hair, l), l.hair);
  assert.deepEqual(zoneColour(ZONE.nape, l), l.shirt, "short hair: the nape is the shirt's");
  assert.deepEqual(zoneColour(ZONE.nape, { ...l, cut: 1 }), l.hair, "long hair: the nape is the hair's");
  assert.deepEqual(zoneColour(ZONE.hair, { ...l, cut: -1 }), l.skin, "a shaved head is skin");
  assert.deepEqual(zoneColour(ZONE.hair, { ...l, cut: 1 }), l.hair);
  assert.deepEqual(zoneColour(ZONE.arm, l), l.skin, "bare arms");
  assert.deepEqual(zoneColour(ZONE.arm, { ...l, bare: false }), l.shirt, "long sleeves");
  assert.deepEqual(zoneColour(ZONE.shoe, l), v(LOOK.shoe)); assert.deepEqual(zoneColour(ZONE.eye, l), v(LOOK.eye));
  assert.ok(LOOK.eye < LOOK.shoe && LOOK.shoe < 0.05, "shoes and eyes are dark");
  // what only some have: long hair on those with long hair, the hair of a head that is not shaved, an arm at the side
  // until it is raised
  const down = { right: false, left: false };
  assert.ok(optShown(OPT.all, l, down) && optShown(OPT.all, { ...l, cut: -1 }, { right: true, left: true }));
  assert.deepEqual([-1, 0, 1].map((cut) => optShown(OPT.long, { ...l, cut: cut as -1 | 0 | 1 }, down)), [false, false, true]);
  assert.deepEqual([-1, 0, 1].map((cut) => optShown(OPT.hair, { ...l, cut: cut as -1 | 0 | 1 }, down)), [false, true, true]);
  assert.deepEqual([optShown(OPT.hangRight, l, down), optShown(OPT.hangRight, l, { right: true, left: false }), optShown(OPT.hangRight, l, { right: false, left: true })], [true, false, true]);
  assert.deepEqual([optShown(OPT.hangLeft, l, down), optShown(OPT.hangLeft, l, { right: true, left: false }), optShown(OPT.hangLeft, l, { right: false, left: true })], [true, true, false]);
});

test("the far figure's surface is the one it was, with what each vertex is made of on it: trousers to the belt and the shirt from it (the belt's ring twice), a face on the front of the head under the hair, the nape for long hair", () => {
  const { S, belt, head, r0, r1, K } = FIGURE;
  assert.ok(belt > 0.75 && belt < 0.95 && belt < S, "the belt at the hips");
  assert.ok(FIGURE.face.front < -0.3 && FIGURE.face.front > -0.8 && FIGURE.face.top > 0.2 && FIGURE.face.top < 0.7, "the face: the front third of the head, to the brow");
  assert.ok(FIGURE.nape > 0.3 && FIGURE.nape < 0.8, "the nape: the back third of the shoulders");
  for (const detail of [FIGURE_DETAIL, { around: 14, domeRows: 4, headRows: 7 }]) {
    const g = figureGeometry(detail), P = g.getAttribute("position"), Z = g.getAttribute("zone"), O = g.getAttribute("opt"), part = g.getAttribute("part"), n = detail.around;
    assert.equal(Z.count, P.count); assert.equal(O.count, P.count);
    let atBelt = 0, legsAtBelt = 0, face = 0, nape = 0, chins = 0;
    for (let i = 0; i < P.count; i++) {
      const x = P.getX(i), y = P.getY(i), z = P.getZ(i), zn = Z.getX(i), k = part.getX(i);
      assert.equal(O.getX(i), OPT.all, "every figure has all of the far figure");
      if (k === PART.body) {
        assert.equal(zn, y < belt - 1e-6 ? ZONE.legs : y > belt + 1e-6 ? ZONE.shirt : zn, "trousers under the belt, the shirt over it");
        assert.ok(zn === ZONE.legs || zn === ZONE.shirt);
        if (Math.abs(y - belt) < 1e-6) { atBelt++; if (zn === ZONE.legs) legsAtBelt++; assert.ok(Math.abs(Math.hypot(x, z / K) - (r0 + ((r1 - r0) * belt) / S)) < 1e-6, "the belt's ring on the body's surface"); }
      } else if (k === PART.shoulders) {
        assert.ok(zn === ZONE.shirt || zn === ZONE.nape);
        if (zn === ZONE.nape) { nape++; assert.ok(z > 0 && y > S + 1e-6, "the nape: behind, off the shoulder line"); }
        if (z <= 0 || Math.abs(y - S) < 1e-6) assert.equal(zn, ZONE.shirt, "the front of the shoulders and the shoulder line are the shirt's");
      } else {
        assert.ok(zn === ZONE.skin || zn === ZONE.hair);
        const lat = Math.asin(Math.max(-1, Math.min(1, (y - head.y) / head.ry)));
        const chin = Math.abs(x) < 1e-6 && Math.abs(z - head.z) < 1e-6 && y < head.y;
        if (chin) { chins++; assert.equal(zn, ZONE.skin, "under the chin is skin"); }
        if (zn === ZONE.skin) { face++; assert.ok((z < head.z && lat < FIGURE.face.top) || chin, "skin: the front of the head under the hair, and under the chin"); }
        if (z > head.z + 1e-6) assert.equal(zn, ZONE.hair, "the back of the head is hair");
        if (lat > FIGURE.face.top) assert.equal(zn, ZONE.hair, "the crown is hair");
      }
    }
    assert.equal(atBelt, 2 * n, "the belt's ring twice"); assert.equal(legsAtBelt, n, "once the trousers', once the shirt's");
    assert.ok(face >= 6 && nape >= 4 && chins === 1, `a face of ${face} vertices, a nape of ${nape}`);
    // the same face on a figure's left and right
    const skinAt = new Set<string>();
    for (let i = 0; i < P.count; i++) if (part.getX(i) === PART.head && Z.getX(i) === ZONE.skin) skinAt.add(`${Math.abs(P.getX(i)).toFixed(5)},${P.getY(i).toFixed(5)},${P.getZ(i).toFixed(5)}`);
    for (let i = 0; i < P.count; i++) if (part.getX(i) === PART.head && skinAt.has(`${Math.abs(P.getX(i)).toFixed(5)},${P.getY(i).toFixed(5)},${P.getZ(i).toFixed(5)}`)) assert.equal(Z.getX(i), ZONE.skin, "the face is the same either side");
  }
  assert.equal(figureGeometry().index!.count / 3, 136, "the far figure: 136 triangles (16 more: the belt's ring)");
});

// ------------------------------------------------------------------------------------------------------------------
// The near rows' figure

interface Tri { a: Vector3; b: Vector3; c: Vector3; n: Vector3; g: Vector3; zone: number; opt: number }
function trianglesOf(geo: BufferGeometry): Tri[] {
  const P = geo.getAttribute("position"), Z = geo.getAttribute("zone"), O = geo.getAttribute("opt"), I = geo.index!, out: Tri[] = [];
  for (let t = 0; t < I.count; t += 3) {
    const [a, b, c] = [0, 1, 2].map((q) => new Vector3().fromBufferAttribute(P, I.getX(t + q)));
    const n = b.clone().sub(a).cross(c.clone().sub(a));
    out.push({ a, b, c, n, g: a.clone().add(b).add(c).divideScalar(3), zone: Z.getX(I.getX(t)), opt: O.getX(I.getX(t)) });
  }
  return out;
}
/** where a ray from `o` along `d` first meets a triangle (Moller-Trumbore), or Infinity */
function rayTri(o: Vector3, d: Vector3, t: Tri): number {
  const e1 = t.b.clone().sub(t.a), e2 = t.c.clone().sub(t.a), p = d.clone().cross(e2), det = e1.dot(p);
  if (Math.abs(det) < 1e-14) return Infinity;
  const s = o.clone().sub(t.a), u = s.dot(p) / det;
  if (u < -1e-9 || u > 1 + 1e-9) return Infinity;
  const q = s.clone().cross(e1), v = d.dot(q) / det;
  if (v < -1e-9 || u + v > 1 + 1e-9) return Infinity;
  const k = e2.dot(q) / det;
  return k > 1e-9 ? k : Infinity;
}

test("the near rows' figure is a person: two legs in shoes, a trunk, a neck, arms at its sides, a head with a nose, ears and eyes, on the floor and as tall as the far figure, the same left and right", () => {
  const g = personGeometry(), P = g.getAttribute("position"), N = g.getAttribute("normal"), Z = g.getAttribute("zone"), O = g.getAttribute("opt");
  const T = trianglesOf(g), H = FIGURE.head, Q = PERSON;
  // (the frame budget's: at 1,304 the near rows cost a millisecond of the GPU's from the low camera)
  assert.ok(T.length > 850 && T.length < 1100, `${T.length} triangles`);
  assert.ok(T.every((t) => t.n.length() > 1e-10), "no triangle without area");
  for (let i = 0; i < N.count; i++) assert.ok(Math.abs(Math.hypot(N.getX(i), N.getY(i), N.getZ(i)) - 1) < 1e-5, "unit normals");
  let minY = 9, maxY = -9, maxX = 0;
  const at = new Map<string, { zone: number; opt: number }[]>();
  // (a place to a hundredth of a millimetre; + 0: no minus nought)
  const key = (x: number, y: number, z: number) => `${Math.round(x * 1e5) + 0},${Math.round(y * 1e5) + 0},${Math.round(z * 1e5) + 0}`;
  for (let i = 0; i < P.count; i++) {
    const x = P.getX(i), y = P.getY(i), z = P.getZ(i);
    minY = Math.min(minY, y); maxY = Math.max(maxY, y); maxX = Math.max(maxX, Math.abs(x));
    const k = key(x, y, z);
    (at.get(k) ?? at.set(k, []).get(k)!).push({ zone: Z.getX(i), opt: O.getX(i) });
  }
  assert.ok(Math.abs(minY) < 1e-9, "its shoes on the floor");
  assert.ok(Math.abs(maxY - FIGURE_TOP) < 0.012, `as tall as the far figure, to its hair (${maxY.toFixed(3)} against ${FIGURE_TOP})`);
  assert.ok(maxX > FIGURE.r1 + 0.01 && maxX < FIGURE.r1 + 0.035, `the arms at its sides, ${((maxX - FIGURE.r1) * 100).toFixed(1)} cm outside the far figure's shoulders`);
  // the same left and right: every vertex has its mirror, made of the same, the hanging arms each other's
  const mirror = (o: number) => (o === OPT.hangRight ? OPT.hangLeft : o === OPT.hangLeft ? OPT.hangRight : o);
  for (let i = 0; i < P.count; i++) {
    const m = at.get(key(-P.getX(i), P.getY(i), P.getZ(i)));
    assert.ok(m && m.some((v) => v.zone === Z.getX(i) && v.opt === mirror(O.getX(i))), `vertex ${i} has its mirror`);
  }
  // what is made of what, and where
  const zoneY: Record<number, [number, number]> = {};
  for (let i = 0; i < P.count; i++) { const z = Z.getX(i), y = P.getY(i), r = (zoneY[z] ??= [9, -9]); r[0] = Math.min(r[0], y); r[1] = Math.max(r[1], y); }
  assert.ok(zoneY[ZONE.legs][0] < 0.08 && Math.abs(zoneY[ZONE.legs][1] - Q.belt) < 1e-6, "trousers from the ankles to the belt");
  assert.ok(Math.abs(zoneY[ZONE.shirt][0] - Q.belt) < 1e-6 && zoneY[ZONE.shirt][1] > 1.4 && zoneY[ZONE.shirt][1] < H.y - H.ry, "the shirt from the belt to the collar, under the chin");
  assert.ok(Math.abs(zoneY[ZONE.sleeve][0] - Q.sleeve) < 1e-6 && zoneY[ZONE.sleeve][1] > 1.36, "a sleeve from the shoulder to its end");
  assert.ok(Math.abs(zoneY[ZONE.arm][1] - Q.sleeve) < 1e-6 && zoneY[ZONE.arm][0] < 0.85, "the arm from the sleeve's end to the wrist");
  assert.ok(zoneY[ZONE.shoe][0] === 0 && zoneY[ZONE.shoe][1] <= Q.shoe.ry + 1e-9, "shoes");
  assert.ok(zoneY[ZONE.hair][1] > H.y + H.ry && zoneY[ZONE.hair][0] > 1.15, "hair: over the crown, no lower than the shoulder blades");
  assert.equal(zoneY[ZONE.nape], undefined, "no nape: its long hair is a sheet of its own");
  // a colour's edge is a ring for each colour in one place: the belt, each sleeve's end (the arm's ring thinner)
  const beltRing = [...at.entries()].filter(([k, v]) => Number(k.split(",")[1]) === Math.round(Q.belt * 1e5) && v.some((e) => e.zone === ZONE.legs) && v.some((e) => e.zone === ZONE.shirt));
  assert.equal(beltRing.length, Q.trunkAround, "the belt's ring twice, the trousers' and the shirt's");
  for (const side of [1, -1]) {
    const ringAt = (zone: number) => { const r: number[] = []; for (let i = 0; i < P.count; i++) if (Z.getX(i) === zone && Math.abs(P.getY(i) - Q.sleeve) < 1e-6 && P.getX(i) * side > 0) r.push(Math.hypot(P.getX(i) - side * 0.196, P.getZ(i) - 0.004)); return r; };
    const sleeve = ringAt(ZONE.sleeve), arm = ringAt(ZONE.arm);
    assert.equal(sleeve.length, Q.around); assert.equal(arm.length, Q.around);
    assert.ok(Math.abs(mean(sleeve) - mean(arm) - Q.cuff) < 1e-6, "the arm comes out of the sleeve, thinner by the cuff");
  }
  // what only some have: the hanging arms (each on its own side), the hair's shell, the long hair
  for (let i = 0; i < P.count; i++) {
    const o = O.getX(i), z = Z.getX(i), x = P.getX(i), y = P.getY(i);
    if (o === OPT.hangRight) assert.ok(x > 0.12 && (z === ZONE.sleeve || z === ZONE.arm || z === ZONE.skin), "the right arm on +x (the arms' mesh: crowd.ts PART.armRight)");
    if (o === OPT.hangLeft) assert.ok(x < -0.12 && (z === ZONE.sleeve || z === ZONE.arm || z === ZONE.skin));
    if (z === ZONE.sleeve || z === ZONE.arm) assert.ok(o === OPT.hangRight || o === OPT.hangLeft, "an arm at the side is one that can be raised");
    if (z === ZONE.hair) assert.ok(o === OPT.hair || o === OPT.long, "hair is the shell's or the long hair's");
    if (o === OPT.long) assert.ok(z === ZONE.hair && y < H.y + 0.01 && P.getZ(i) > H.z - 0.04, "long hair: behind the head and down the back");
    if (o === OPT.hair) assert.ok(z === ZONE.hair && y > H.y - H.ry - 0.01);
  }
  // a hand below each arm, at the hip; the arm's joint where the raised arm's is, near enough (crowd.ts ARM.jy)
  const hand = T.filter((t) => t.zone === ZONE.skin && t.opt === OPT.hangRight);
  assert.ok(hand.length >= 24 && hand.every((t) => t.g.y > 0.68 && t.g.y < 0.84 && t.g.x > 0.16), "a hand at the hip");
  assert.ok(Math.abs(Q.arm[0][0] - ARM.jy) < 0.02, "the arm hangs from the height the raised arm turns about");
  // the face: a nose out in front, an ear each side beyond the head, two dark eyes in the face
  const skinHead: Vector3[] = [];
  for (let i = 0; i < P.count; i++) if (Z.getX(i) === ZONE.skin && O.getX(i) === OPT.all && P.getY(i) > H.y - H.ry) skinHead.push(new Vector3().fromBufferAttribute(P, i));
  assert.ok(Math.min(...skinHead.map((p) => p.z)) < H.z - H.rz - 0.012, "a nose");
  assert.ok(Math.max(...skinHead.map((p) => Math.abs(p.x))) > H.rx + 0.008, "ears");
  const eyes = T.filter((t) => t.zone === ZONE.eye);
  assert.equal(eyes.length, 4 * Q.small);
  assert.equal(Q.small % 2, 0); assert.equal(Q.around % 2, 0); assert.equal(Q.trunkAround % 2, 0); assert.equal(Q.headAround % 2, 0);
  for (const side of [1, -1]) {
    const e = eyes.filter((t) => t.g.x * side > 0);
    assert.equal(e.length, 2 * Q.small);
    const c = e.reduce((s, t) => s.add(t.g), new Vector3()).divideScalar(e.length);
    assert.ok(Math.abs(c.x) > 0.02 && Math.abs(c.x) < 0.045 && c.y > H.y && c.y < H.y + 0.035 && c.z < H.z - 0.07, `an eye at ${c.toArray().map((v) => v.toFixed(3))}`);
    // it shows: its front is in front of the head's surface there
    const front = Math.min(...e.map((t) => Math.min(t.a.z, t.b.z, t.c.z)));
    const surface = H.z - H.rz * Math.sqrt(1 - (c.x / H.rx) ** 2 - ((c.y - H.y) / H.ry) ** 2);
    assert.ok(front < surface - 0.002 && front > surface - 0.008, "an eye stands a few millimetres out of the face");
  }
});

test("the near rows' figure stands inside the far figure's shape to a few centimetres, faces out all over, and is a solid the size of a person", () => {
  const T = trianglesOf(personGeometry()), { S, r0, r1, K, domeH, head: H } = FIGURE, Q = PERSON;
  // how far outside the far figure's solid a point is (metres, about: the least of its three parts')
  const outside = (p: Vector3): number => {
    const body = p.y <= S ? Math.hypot(p.x, p.z) - Math.hypot(p.x, p.z) * ((r0 + ((r1 - r0) * Math.max(0, p.y)) / S) / (Math.hypot(p.x, p.z / K) || 1e-9)) : 9;
    const dome = p.y >= S ? (Math.sqrt((p.x / r1) ** 2 + ((p.y - S) / domeH) ** 2 + (p.z / (K * r1)) ** 2) - 1) * domeH : 9;
    const hd = (Math.sqrt((p.x / H.rx) ** 2 + ((p.y - H.y) / H.ry) ** 2 + ((p.z - H.z) / H.rz) ** 2) - 1) * H.rx;
    return Math.min(body, dome, hd);
  };
  const worst = (pred: (t: Tri) => boolean) => Math.max(...T.filter(pred).flatMap((t) => [t.a, t.b, t.c].map(outside)));
  const trunkOut = worst((t) => t.opt === OPT.all && (t.zone === ZONE.legs || t.zone === ZONE.shirt));
  const armOut = worst((t) => t.opt === OPT.hangRight || t.opt === OPT.hangLeft);
  const shoeOut = worst((t) => t.zone === ZONE.shoe), hairOut = worst((t) => t.zone === ZONE.hair);
  assert.ok(trunkOut < 0.002, `the legs and the trunk inside it (${trunkOut.toFixed(4)})`);
  assert.ok(armOut > 0.01 && armOut < 0.045, `the arms and hands ${(armOut * 100).toFixed(1)} cm outside it at the most`);
  assert.ok(shoeOut < 0.075, `the toes ${(shoeOut * 100).toFixed(1)} cm`);
  assert.ok(hairOut < 0.03, `the hair ${(hairOut * 100).toFixed(1)} cm`);
  // faces out: each piece's sides away from its own axis
  const away = (t: Tri, x: number, z: number) => t.n.x * (t.g.x - x) + t.n.z * (t.g.z - z);
  const upright = (t: Tri) => Math.abs(t.n.y) < 0.6 * t.n.length();
  let checked = 0;
  // (a leg's faces reach below the trunk's foot; the hips', in the trousers' colour too, do not)
  const low = (t: Tri) => Math.min(t.a.y, t.b.y, t.c.y), foot = Q.trunk[0][0] - 0.01;
  assert.ok(Q.leg[Q.leg.length - 1][0] > Q.trunk[0][0] && Q.leg[Q.leg.length - 2][0] < foot, "the legs' tops are inside the hips");
  for (const t of T) {
    if (t.zone === ZONE.legs && low(t) < foot && upright(t)) { assert.ok(away(t, Math.sign(t.g.x) * Q.legX, 0) > 0, "a leg faces out"); checked++; }
    if (t.opt === OPT.all && (t.zone === ZONE.shirt || (t.zone === ZONE.legs && low(t) >= foot)) && upright(t)) { assert.ok(away(t, 0, 0) > 0, "the trunk faces out"); checked++; }
    if ((t.zone === ZONE.sleeve || t.zone === ZONE.arm) && upright(t)) { assert.ok(away(t, Math.sign(t.g.x) * 0.195, 0) > 0, "an arm faces out"); checked++; }
    if (t.opt === OPT.long) { assert.ok(away(t, 0, -0.02) > 0, "long hair faces back and out"); checked++; }
    if (t.opt === OPT.hair) {
      const far = (p: Vector3) => Math.sqrt((p.x / H.rx) ** 2 + ((p.y - H.y) / H.ry) ** 2 + ((p.z - H.z) / H.rz) ** 2);
      if (Math.min(far(t.a), far(t.b), far(t.c)) > 1.05) { assert.ok(t.n.dot(t.g.clone().sub(new Vector3(0, H.y, H.z))) > 0, "the hair's shell faces away from the head"); checked++; }
    }
  }
  assert.ok(checked > 550, `${checked} faces checked`);
  // caps: the soles and the trunk's underside face down, the collar's step and the sleeve's open end as they should
  const flat = T.filter((t) => Math.abs(t.n.y) > 0.999 * t.n.length());
  assert.ok(flat.filter((t) => t.zone === ZONE.legs && t.g.y < 0.1).every((t) => t.n.y < 0) && flat.filter((t) => t.zone === ZONE.legs && t.g.y < 0.1).length === 2 * Q.around, "the legs' ends face down");
  const under = flat.filter((t) => t.zone === ZONE.legs && Math.abs(t.g.y - Q.trunk[0][0]) < 1e-6);
  assert.ok(under.length === Q.trunkAround && under.every((t) => t.n.y < 0), "the trunk is closed underneath, facing down");
  const collar = flat.filter((t) => Math.abs(t.g.y - Q.neck[0][0]) < 1e-6);
  assert.ok(collar.length >= Q.trunkAround && collar.every((t) => t.n.y > 0), "the collar's step faces up");
  const cuffs = flat.filter((t) => Math.abs(t.g.y - Q.sleeve) < 1e-6);
  assert.ok(cuffs.length >= 2 * Q.around && cuffs.every((t) => t.n.y < 0), "a sleeve's open end faces down");
  // the parts in the order they are drawn, what covers before what it covers (a pixel of the crowd is dear, and one
  // drawn and then covered is paid for twice): the hair before the head, the arms before the trunk, the legs last
  const first = (pred: (t: Tri) => boolean) => T.findIndex(pred), last = (pred: (t: Tri) => boolean) => T.length - 1 - [...T].reverse().findIndex(pred);
  const onHead = (t: Tri) => t.zone === ZONE.skin && t.opt === OPT.all && [t.a, t.b, t.c].every((q) => Math.abs(Math.sqrt((q.x / H.rx) ** 2 + ((q.y - H.y) / H.ry) ** 2 + ((q.z - H.z) / H.rz) ** 2) - 1) < 1e-6);
  const isLong = (t: Tri) => t.opt === OPT.long, isShell = (t: Tri) => t.opt === OPT.hair, isEye = (t: Tri) => t.zone === ZONE.eye;
  const isArm = (t: Tri) => t.opt === OPT.hangRight || t.opt === OPT.hangLeft, isShirt = (t: Tri) => t.zone === ZONE.shirt, isShoe = (t: Tri) => t.zone === ZONE.shoe;
  assert.equal(first(isLong), 0, "long hair first");
  assert.ok(last(isLong) < first(isShell) && last(isShell) < first(onHead) && last(isEye) < first(onHead), "the hair and the eyes before the head");
  assert.ok(last(onHead) < first(isArm) && last(isArm) < first(isShirt), "the head before the arms, the arms before the trunk");
  assert.ok(last(isShirt) < first(isShoe) && last(isShoe) === T.length - 1, "the trunk before the legs, the shoes last");
  // a solid the size of a person (the divergence theorem over its faces; a piece inside out would take its own away)
  let vol = 0;
  for (const t of T) vol += t.a.dot(t.b.clone().cross(t.c)) / 6;
  assert.ok(vol > 0.05 && vol < 0.07, `${(vol * 1000).toFixed(1)} litres`);
});

test("the hair: a shell over the crown and the back of the head to the hairline, the face clear of it, the head never showing through; long hair from the head down to the shoulder blades", () => {
  const deg = (r: number) => (r * 180) / Math.PI, H = FIGURE.head, Q = PERSON, hc = new Vector3(0, H.y, H.z);
  assert.ok(Math.abs(deg(hairReach(0)) - Q.hair.top) < 1e-9 && Math.abs(deg(hairReach(Math.PI / 2)) - Q.hair.side) < 1e-9 && Math.abs(deg(hairReach(Math.PI)) - Q.hair.nape) < 1e-9, "the reach at the crown, the temples and the nape");
  assert.ok(Q.hair.top > 120 && Q.hair.top < 150, "over the crown and down the forehead, not over the eyes");
  assert.ok(Q.hair.side > 90 && Q.hair.side < 112, "to the temples");
  assert.ok(Q.hair.nape > 40 && Q.hair.nape < 70, "the neck bare under it");
  const T = trianglesOf(personGeometry()), shell = T.filter((t) => t.opt === OPT.hair), long = T.filter((t) => t.opt === OPT.long);
  assert.ok(shell.length > 100 && long.length >= 48);
  // the face is clear: nothing of the shell within 40 degrees of straight ahead, and the eyes are not under it
  const ahead = (p: Vector3) => deg(Math.acos(Math.max(-1, Math.min(1, -(p.z - H.z) / H.rz / Math.hypot((p.x - hc.x) / H.rx, (p.y - hc.y) / H.ry, (p.z - hc.z) / H.rz)))));
  assert.ok(shell.every((t) => [t.a, t.b, t.c].every((p) => ahead(p) > 40)), "the face is clear of hair");
  assert.ok(shell.every((t) => [t.a, t.b, t.c].every((p) => !(p.z < H.z - 0.05 && p.y < H.y + Q.eye.y + 0.02))), "no hair over the eyes");
  // the crown, the back and the sides are covered: a ray from the head's centre that way meets the shell
  const meets = (d: Vector3) => Math.min(...shell.map((t) => rayTri(hc, d, t)));
  for (const d of [[0, 1, 0], [0, 0, 1], [0, 0.7, 0.7], [0.8, 0.5, 0.3], [-0.8, 0.5, 0.3], [0.6, 0, 0.8], [0, -0.3, 1], [0, 0.9, -0.4]]) assert.ok(meets(new Vector3(...d).normalize()) < 0.2, `hair toward ${d}`);
  for (const d of [[0, 0, -1], [0.3, 0, -1], [0, -0.4, -1], [0, -1, 0.2]]) assert.equal(meets(new Vector3(...d).normalize()), Infinity, `no hair toward ${d}`);
  // the head never shows through: wherever the shell is, it is outside the head's surface (its facets lie inside the
  // ellipsoid they are cut from: `proud` is what keeps them clear)
  const headTris = T.filter((t) => t.zone === ZONE.skin && t.opt === OPT.all && [t.a, t.b, t.c].every((p) => Math.abs(Math.sqrt(((p.x) / H.rx) ** 2 + ((p.y - H.y) / H.ry) ** 2 + ((p.z - H.z) / H.rz) ** 2) - 1) < 1e-6));
  assert.equal(headTris.length, 2 * Q.headAround * Q.headRows, "the head's own faces");
  let tested = 0, least = 9;
  for (let i = 0; i < 400; i++) {
    const u = (i + 0.5) / 400, th = Math.acos(1 - 2 * u), ph = i * 2.399963;
    const d = new Vector3(Math.sin(th) * Math.cos(ph), Math.cos(th), Math.sin(th) * Math.sin(ph));
    const hair = meets(d);
    if (hair === Infinity) continue;
    const skin = Math.min(...headTris.map((t) => rayTri(hc, d, t)));
    // (the shell's edge is turned in to the skin: there the two meet. The edge is straight from one of its corners to
    // the next where the hairline curves, so it is taken to lie within twelve degrees of the hairline)
    const inside = Math.acos(Math.max(-1, Math.min(1, d.z))) < hairReach(Math.atan2(d.x, d.y)) - (12 * Math.PI) / 180;
    if (!inside) continue;
    tested++; least = Math.min(least, hair - skin);
    assert.ok(hair > skin + 0.001, `toward ${d.toArray().map((v) => v.toFixed(2))} the head shows through its hair (${(hair - skin).toFixed(4)})`);
  }
  assert.ok(tested > 120 && least > 0.0015, `${tested} directions under the hair, the least clearance ${(least * 1000).toFixed(1)} mm`);
  // long hair: from behind the head down to the shoulder blades, no wider than the shoulders, a touch outside the
  // shell so the two do not fight
  const ys = long.flatMap((t) => [t.a.y, t.b.y, t.c.y]), xs = long.flatMap((t) => [t.a.x, t.b.x, t.c.x]);
  assert.ok(Math.max(...ys) > H.y - 0.01 && Math.min(...ys) > 1.15 && Math.min(...ys) < 1.25, "from the head to the shoulder blades");
  assert.ok(Math.max(...xs.map(Math.abs)) < 0.12, "narrower than the shoulders");
  assert.ok(Q.long.rows[0][1] > H.rx * Q.hair.proud && Q.long.rows[0][2] > H.rz * Q.hair.proud - 0.002, "outside the shell where they overlap");
  // behind the trunk all the way down: outside the back at each of its rows
  const trunkAt = (y: number) => { const r = Q.trunk; for (let q = 0; q + 1 < r.length; q++) if (y >= r[q][0] && y <= r[q + 1][0]) { const k = (y - r[q][0]) / (r[q + 1][0] - r[q][0]); return r[q][2] + (r[q + 1][2] - r[q][2]) * k + (r[q][3] + (r[q + 1][3] - r[q][3]) * k); } return 0; };
  for (const row of Q.long.rows) if (row[0] < 1.42) assert.ok(row[3] + row[2] > trunkAt(row[0]) + 0.004, `at ${row[0]} m the hair lies outside the back`);
});

test("the scene draws the crowd by its looks: a row a figure with its colours, the near rows people for a crowd that has looks (?person=0 not), an arm at the side gone exactly while the arms' mesh has it raised, a short sleeve on a raised arm", () => {
  const scene = read("scene.ts"), main = read("main.ts"), crowd = read("crowd.ts");
  // a figure's row: its colours where the shader reads them
  assert.match(scene, /const l = lookOf\(f\);\n\s*all\.f\.set\(\[f\.x, f\.z, f\.lag, f\.swaySeed, f\.zeal, f\.hop, f\.armR, f\.armL, \.\.\.l\.shirt, l\.cut, \.\.\.l\.legs, f\.armSeed, \.\.\.l\.skin, l\.bare \? 1 : 0, \.\.\.l\.hair, f\.rank\], k \* FIG_STRIDE\);/);
  assert.match(scene, /const FIG_STRIDE = 24;/);
  assert.match(scene, /\["figA", "figB", "figC", "figD", "figE", "figF"\]\.forEach\(\(name, q\) => geo\.setAttribute\(name, new InterleavedBufferAttribute\(buf, 4, q \* 4\)\)\);/);
  // the colour of what a vertex is made of: zoneColour's rule, zone by zone, worked out a vertex
  assert.match(scene, /const hair = select\(C\.w\.lessThan\(-0\.5\), E\.xyz, F\.xyz\), nape = select\(C\.w\.greaterThan\(0\.5\), F\.xyz, C\.xyz\);/);
  assert.match(scene, /const made = select\(zone\.lessThan\(ZONE\.legs \+ 0\.5\), D\.xyz, select\(zone\.lessThan\(ZONE\.shirt \+ 0\.5\), C\.xyz, select\(zone\.lessThan\(ZONE\.skin \+ 0\.5\), E\.xyz,\n\s*select\(zone\.lessThan\(ZONE\.hair \+ 0\.5\), hair, select\(zone\.lessThan\(ZONE\.nape \+ 0\.5\), nape, select\(zone\.lessThan\(ZONE\.sleeve \+ 0\.5\), C\.xyz,\n\s*select\(zone\.lessThan\(ZONE\.arm \+ 0\.5\), select\(E\.w\.greaterThan\(0\.5\), E\.xyz, C\.xyz\), select\(zone\.lessThan\(ZONE\.shoe \+ 0\.5\), vec3\(LOOK\.shoe\), vec3\(LOOK\.eye\)\)\)\)\)\)\)\)\);/);
  assert.match(scene, /const albedo = vertexStage\(made\);\n\s*mat\.emissiveNode = hitsLight \? litByBeams\(albedo\)\.add\(hitsLight\) : litByBeams\(albedo\);/);
  // (the zones in the order the chain tests them)
  assert.deepEqual([ZONE.legs, ZONE.shirt, ZONE.skin, ZONE.hair, ZONE.nape, ZONE.sleeve, ZONE.arm, ZONE.shoe, ZONE.eye], [0, 1, 2, 3, 4, 5, 6, 7, 8]);
  assert.deepEqual([OPT.all, OPT.hangRight, OPT.hangLeft, OPT.long, OPT.hair], [0, 1, 2, 3, 4]);
  // what a figure has not got is not drawn: optShown's rule; an arm at the side by the arms' own raise (armRaise)
  assert.match(scene, /const raise = crowdRaise\(u, F\.w, B\.z, B\.w, D\.w, A\.w\);\n\s*const up = select\(opt\.lessThan\(OPT\.hangRight \+ 0\.5\), raise\.rhoR, raise\.rhoL\)\.greaterThan\(ARM_ON\);/);
  assert.match(scene, /const gone = select\(opt\.lessThan\(OPT\.all \+ 0\.5\), float\(0\), select\(opt\.lessThan\(OPT\.hangLeft \+ 0\.5\), select\(up, float\(1\), float\(0\)\),\n\s*select\(opt\.lessThan\(OPT\.long \+ 0\.5\), select\(C\.w\.greaterThan\(0\.5\), float\(0\), float\(1\)\), select\(C\.w\.lessThan\(-0\.5\), float\(1\), float\(0\)\)\)\)\);\n\s*return select\(near\.or\(gone\.greaterThan\(0\.5\)\), vec3\(0, floorY - 100, 0\), moved\);/);
  // (the arms' mesh raises them by the same numbers, and shows an arm from the same threshold)
  assert.match(scene, /const r = crowdRaise\(u, B\.z, C\.w, D\.w, E\.w, A\.w\);\n\s*const rho = select\(side\.greaterThan\(0\.0\), r\.rhoR, r\.rhoL\), wc = r\.clap;/);
  assert.match(scene, /const arm = crowdArm\(u, A, B, C, D, E, side\);/);
  assert.match(scene, /const shown = arm\.rho\.greaterThan\(ARM_ON\)\.and\(/);
  // (each arm: the one holding a light up with it, the other down for it; crowd.ts armUp)
  assert.match(crowd, /return side === phoneSide\(f\) \? Math\.max\(own, wp\) : own \* \(1 - wp\);/);
  assert.match(crowd, /export const phoneSide = \(f: Pick<Figure, "armR">\): 1 \| -1 => \(f\.armR \? 1 : -1\);/);
  assert.match(scene, /const own = max\(hands, clap\), lit = max\(own, phone\), other = own\.mul\(float\(1\)\.sub\(phone\)\);\n\s*return \{ rhoR: armR\.mul\(select\(right, lit, other\)\), rhoL: armL\.mul\(select\(right, other, lit\)\), clap, phone \};/);
  assert.match(scene, /const both = armR\.mul\(armL\)\.greaterThan\(0\.5\), right = armR\.greaterThan\(0\.5\);/);
  // (the raise on the CPU and the GPU alike: the hands asked, or a clap for a figure with both arms, by its zeal and its
  // own threshold)
  assert.match(crowd, /return moving\(m\.handsFrom > 0 && f\.rank <= m\.handsFrom \? 1 : 0, m\.handsTo > 0 && f\.rank <= m\.handsTo \? 1 : 0, m\.handsSince, RAISE\.stagger \* f\.armSeed\);/);
  assert.match(scene, /const on = \(v: any\) => select\(v\.greaterThan\(0\.0\)\.and\(rank\.lessThanEqual\(v\)\), float\(1\), float\(0\)\);/);
  assert.match(crowd, /const r = phoneRank\(f\), from = m\.phonesFrom > 0 && r <= m\.phonesFrom \? 1 : 0, to = m\.phonesTo > 0 && r <= m\.phonesTo \? 1 : 0, P = PHONE_RISE;/);
  assert.match(crowd, /export const phoneRank = \(f: Pick<Figure, "rank">\) => 1 - f\.rank;/);
  assert.match(scene, /const phoneOn = \(v: any\) => select\(v\.greaterThan\(0\.0\)\.and\(float\(1\)\.sub\(rank\)\.lessThanEqual\(v\)\), float\(1\), float\(0\)\);/);
  assert.match(crowd, /const x = Math\.min\(1, Math\.max\(0, \(since - wait\) \/ \(to > from \? up : down\)\)\);/);
  assert.match(scene, /const x = since\.sub\(wait\)\.div\(select\(to\.greaterThan\(from\), float\(up\), float\(down\)\)\)\.clamp\(0\.0, 1\.0\);/);
  assert.match(scene, /const stagger = seed\.mul\(RAISE\.stagger\);\n\s*const hands = moving\(on\(u\.handsFrom\), on\(u\.handsTo\), u\.handsSince, stagger\), clap = moving\(clapOn\(u\.clapFrom\), clapOn\(u\.clapTo\), u\.clapSince, stagger\);/);
  // (a phone over a room's while, by its own delay: crowd.ts PHONE_RISE, phoneDelay)
  assert.match(crowd, /export const phoneDelay = \(f: Pick<Figure, "armSeed" \| "swaySeed">\) => Math\.pow\(fract\(f\.armSeed \* 61\.7 \+ f\.swaySeed \* 13\.3\), PHONE_RISE\.curve\);/);
  assert.match(scene, /delay = pow\(fract\(seed\.mul\(61\.7\)\.add\(sway\.mul\(13\.3\)\)\), PHONE_RISE\.curve\);\n\s*const phone = moving\(pFrom, pTo, u\.phonesSince, delay\.mul\(select\(pTo\.greaterThan\(pFrom\), float\(PHONE_RISE\.spread\), float\(PHONE_RISE\.downSpread\)\)\), PHONE_RISE\.up, PHONE_RISE\.down\);/);
  assert.match(crowd, /return moving\(from, to, m\.phonesSince, \(to > from \? P\.spread : P\.downSpread\) \* phoneDelay\(f\), P\.up, P\.down\);/);
  for (const f of [{ armR: 1, armL: 0, armSeed: 0.5, zeal: 0.5, rank: 0.4 }, { armR: 1, armL: 1, armSeed: 0.5, zeal: 0.2, rank: 0.75 }, { armR: 0, armL: 1, armSeed: 0.5, zeal: 0.2, rank: 0.75 }] as Figure[]) {
    for (const [hands, clap, phones] of [[0, 0, 0], [0.2, 0, 0], [0.3, 0, 0], [0.5, 0, 0], [0.8, 0, 0], [1, 0, 0], [0, 0.3, 0], [0, 1, 0], [0, 0, 0.5], [0.5, 0, 0.5], [1, 0, 1]]) {
      const m = settled(stillMotion(), hands, clap, phones), right = armUp(f, m, 1) > ARM_ON, left = armUp(f, m, -1) > ARM_ON;
      const l = lookOf({ ...f, clothes: 0.1, hair: 0.1, skin: 0.1, look: null } as Figure);
      assert.equal(optShown(OPT.hangRight, l, { right, left }), !right, `hands ${hands}, clap ${clap}, phones ${phones}: the right arm is at the side or up, never both, never neither`);
      assert.equal(optShown(OPT.hangLeft, l, { right, left }), !left, `hands ${hands}, clap ${clap}, phones ${phones}: the left arm the same`);
    }
  }
  // the near rows are people for a crowd that has its looks
  assert.match(scene, /this\.figures\(CROWD\.figures, file\.stage\.floorY, crowdLit, hits \? litByHits\(hits\) : null, person && CROWD\.figures\.figures\.some\(\(f\) => f\.look\)\);/);
  assert.match(scene, /const draw: CrowdDraw = \{ c, near: lod\(person \? personGeometry\(\) : figureGeometry\(NEAR_DETAIL\)\), far: lod\(figureGeometry\(FIGURE_DETAIL\)\),/);
  assert.match(scene, /hall = true, club = true, person = true\) \{/);
  assert.match(main, /variety: params\.get\("variety"\) !== "0" \? undefined : false, balcony: params\.get\("hall"\) !== "0" && params\.get\("club"\) !== "0" && params\.get\("balcony"\) !== "0" \? CLUB\.balcony : undefined \}\);/);
  assert.match(main, /params\.get\("club"\) !== "0", params\.get\("person"\) !== "0"\);/);
  // the arms' mesh: the arms' colour and the sleeve's (the shirt's on a figure with a look, none without), the
  // sleeve's end a line
  assert.match(scene, /const ARM_STRIDE = 28;/);
  assert.match(scene, /f\.armSeed, \.\.\.lookOf\(f\)\.arm, 0, \.\.\.\(f\.look \? f\.look\.shirt : lookOf\(f\)\.arm\), 0\], i \* ARM_STRIDE\);/);
  assert.match(scene, /const armAlbedo = select\(attribute\("seg", "float"\)\.lessThan\(0\.5\)\.and\(positionGeometry\.y\.greaterThan\(-ARM\.sleeve\)\), G\.xyz, F\.xyz\);\n\s*mat\.emissiveNode = hitsLight \? litByBeams\(armAlbedo\)\.add\(hitsLight\) : litByBeams\(armAlbedo\);/);
  assert.ok(ARM.sleeve > 0.1 && ARM.sleeve < ARM.upper * 0.7, "a short sleeve: over half the upper arm at the most");
  // the room's light on a figure follows the pixel's colour, as the lamps' does
  assert.match(scene, /const crowdLit = ambient \? \(a: any\) => litByBeams\(a\)\.add\(vertexStage\(ambient\(1\)\)\.mul\(a\)\.mul\(CROWD_ROOM\)\) : litByBeams;/);
});
