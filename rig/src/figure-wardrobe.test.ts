// The wardrobe's shapes (src/figure-wardrobe.ts) on the rebuilt player (src/figure-detail.ts): the plain outfit is the
// player as built; each garment goes into its own stuff, outside what is under it, to its own hem and sleeve; what
// hangs from the hips goes with the thighs; a hat stands over the hair; the extras lie where they are worn; a sleeve
// follows a bent arm; the pages' wiring and the materials.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { DoubleSide, Material, Vector3, type Group, type SkinnedMesh } from "three";
import { buildFigureDetail, personLook, BONES, REST, type PersonMaterials, type PersonPose, type HairStyle } from "./figure-detail";
import { WEAR, planOf, bodyRows, rowAt, frontOf, openTurn, gapeAt } from "./figure-wardrobe";
import { outfitAsked, PLAIN_OUTFIT, HAT_CUTS, CLOTHS, type Outfit } from "./wardrobe";
import { headShape, HEAD_SCALE, HAIR, FEATURES } from "./head-detail";
import { coloursOf, personMaterials, PEOPLE } from "./person-materials";
import { LightBuffer } from "./lights";
import { newRoom } from "./shine";

type V3 = [number, number, number];
const here = path.dirname(fileURLToPath(import.meta.url));
const NAMES = ["skin", "shirt", "jeans", "boot", "belt", "hair", "eye", "iris", "white", "brow", "lip", "mouth", "strap", "metal", "stick", "nail", "trim", "stitch", "sole", "over", "bottom", "legs", "hat", "shoe", "rubber", "shades", "gold", "accent", "waist"];
const mats = (): PersonMaterials => Object.fromEntries(NAMES.map((n) => [n, Object.assign(new Material(), { name: n })])) as unknown as PersonMaterials;
const B = Object.fromEntries(BONES.map((n, i) => [n, i])) as Record<(typeof BONES)[number], number>;
const fig = (wear: string | null, build: "m" | "f" = "m", hair: HairStyle = "short", more: Record<string, unknown> = {}) => buildFigureDetail(mats(), { build, hair, ...(wear === null ? {} : { outfit: outfitAsked(wear) }), ...more });
const isSkin = (o: unknown): o is SkinnedMesh => !!(o as SkinnedMesh).isSkinnedMesh;
/** the body's own meshes (not the small detail's), and the small detail's */
const mainOf = (g: Group): SkinnedMesh[] => g.children.filter(isSkin);
const fineOf = (g: Group): SkinnedMesh[] => g.children.find((c) => c.name === "small-detail")!.children.filter(isSkin);
const nameOf = (m: SkinnedMesh) => (m.material as Material).name;
const mesh = (f: { group: Group }, name: string): SkinnedMesh | undefined => mainOf(f.group).find((m) => nameOf(m) === name);
const pts = (m: SkinnedMesh): V3[] => { const a = m.geometry.attributes.position; return Array.from({ length: a.count }, (_, i) => [a.getX(i), a.getY(i), a.getZ(i)] as V3); };
/** a mesh's triangles' middles */
const tris = (m: SkinnedMesh): V3[] => { const p = pts(m), ix = m.geometry.index!.array, out: V3[] = []; for (let i = 0; i < ix.length; i += 3) { const a = p[ix[i]], b = p[ix[i + 1]], c = p[ix[i + 2]]; out.push([(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3, (a[2] + b[2] + c[2]) / 3]); } return out; };
const dist = (a: V3, b: readonly number[]) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const nearest = (m: SkinnedMesh, to: readonly number[]) => Math.min(...pts(m).map((p) => dist(p, to)));
/** a garment's points on the left arm (out past the body), and on the body (inside the arms): a sleeve hangs lower
 *  than a hem, and the hips are nearer a hand than a short sleeve's end is */
const ARM = 0.225;
const sleeveTo = (m: SkinnedMesh, to: readonly number[]) => Math.min(...pts(m).filter((p) => p[0] > ARM).map((p) => dist(p, to)));
const bodyOf = (m: SkinnedMesh) => pts(m).filter((p) => Math.abs(p[0]) < ARM);
const band = (m: SkinnedMesh, lo: number, hi: number) => pts(m).filter((p) => p[1] >= lo && p[1] <= hi);
const minOf = (l: V3[], k: 0 | 1 | 2) => Math.min(...l.map((p) => p[k])), maxOf = (l: V3[], k: 0 | 1 | 2) => Math.max(...l.map((p) => p[k]));
/** how much of a point is a bone's */
const weight = (m: SkinnedMesh, i: number, bone: number) => { const si = m.geometry.attributes.skinIndex, sw = m.geometry.attributes.skinWeight; let w = 0; for (let k = 0; k < 4; k++) if (si.getComponent(i, k) === bone) w += sw.getComponent(i, k); return w; };
/** a point of the skin where the bones have carried it (the sum three's skinning makes on the GPU) */
function carried(m: SkinnedMesh, i: number): Vector3 {
  const p = new Vector3().fromBufferAttribute(m.geometry.attributes.position, i), out = new Vector3(), si = m.geometry.attributes.skinIndex, sw = m.geometry.attributes.skinWeight;
  for (let k = 0; k < 4; k++) { const w = sw.getComponent(i, k); if (w) out.addScaledVector(p.clone().applyMatrix4(m.skeleton.boneInverses[si.getComponent(i, k)]).applyMatrix4(m.skeleton.bones[si.getComponent(i, k)].matrix), w); }
  return out;
}
const HAND = REST.arm.left.hand, ELBOW = REST.arm.left.elbow, KNEE = REST.leg.left.knee[1];

test("the plain outfit is the player as built: the same stuff, the same points, whatever the build and the hair; and a look with no outfit at all is that too", () => {
  for (const build of ["m", "f"] as const) for (const hair of ["short", "long"] as const) {
    const a = fig(null, build, hair, { strap: true }), b = buildFigureDetail(mats(), { build, hair, strap: true, outfit: PLAIN_OUTFIT });
    for (const of of [mainOf, fineOf]) {
      const A = of(a.group), Z = of(b.group);
      assert.deepEqual(Z.map(nameOf), A.map(nameOf), `${build} ${hair}: the same stuff`);
      A.forEach((m, k) => { const p = m.geometry.attributes.position.array, q = Z[k].geometry.attributes.position.array; assert.equal(q.length, p.length, nameOf(m)); for (let i = 0; i < p.length; i++) if (p[i] !== q[i]) assert.fail(`${build} ${hair} ${nameOf(m)}: point ${i / 3 | 0} moved`); });
    }
    assert.equal(b.triangles, a.triangles); assert.equal(b.fineTriangles, a.fineTriangles);
    assert.deepEqual(mainOf(a.group).map(nameOf).filter((n) => ["over", "bottom", "legs", "hat", "shoe", "rubber", "shades", "accent", "waist"].includes(n)), [], "none of the wardrobe's own stuff");
  }
  assert.deepEqual(planOf(PLAIN_OUTFIT), { top: 0, over: 0, most: 0, overSleeves: false, topLong: false, bare: false, teeSleeve: true, hem: true });
});

test("the tops: long sleeves to the wrist, or pushed up to the elbow; a sleeveless one with an armhole each side and the skin's own shoulders under it; a buttoned shirt's collar; a hoodie looser over the hips, its hood on the back", () => {
  for (const build of ["m", "f"] as const) {
    const tee = fig("", build), teeShirt = mesh(tee, "shirt")!;
    assert.ok(sleeveTo(teeShirt, HAND) > 0.4, `a T-shirt's sleeve ends above the elbow (${sleeveTo(teeShirt, HAND).toFixed(3)} from the hand)`);
    // long sleeves
    const long = mesh(fig("long", build), "shirt")!;
    assert.ok(long.geometry.attributes.position.count > teeShirt.geometry.attributes.position.count);
    assert.ok(sleeveTo(long, HAND) < 0.07 && sleeveTo(long, HAND) > 0.02, `${build}: to the wrist, not over the hand (${sleeveTo(long, HAND).toFixed(3)})`);
    const rolled = mesh(fig("long,rolled", build), "shirt")!;
    assert.ok(sleeveTo(rolled, HAND) > 0.25 && sleeveTo(rolled, ELBOW) < 0.08, `${build}: pushed up to the elbow (${sleeveTo(rolled, ELBOW).toFixed(3)} from it)`);
    // sleeveless: no sleeve, an armhole from the armpit to the shoulder's top, skin there
    const bare = fig("sleeveless", build), bareShirt = mesh(bare, "shirt")!;
    assert.ok(maxOf(pts(teeShirt), 0) > 0.28 && maxOf(pts(bareShirt), 0) < 0.25, "no sleeve");
    const hole = (m: SkinnedMesh) => tris(m).filter((c) => c[1] > 1.375 && c[1] < 1.43 && Math.abs(c[0]) > 0.2).length;
    assert.ok(hole(teeShirt) > 8 && hole(bareShirt) === 0, `${build}: an armhole (${hole(teeShirt)} of the T-shirt's faces are there, ${hole(bareShirt)} of its)`);
    const shoulder = (m: SkinnedMesh) => pts(m).filter((p) => p[1] > 1.39 && Math.abs(p[0]) > 0.2).length;
    assert.ok(shoulder(mesh(tee, "skin")!) === 0 && shoulder(mesh(bare, "skin")!) > 20, "the skin's own shoulders under it");
    // (the upper chest's eight rings, and each arm's top: six rings and its cap)
    const more = mesh(bare, "skin")!.geometry.attributes.position.count - mesh(tee, "skin")!.geometry.attributes.position.count;
    assert.ok(more >= 8 * 24 + 2 * 80, `and each arm's top (${more} more points of skin)`);
    // a buttoned shirt: a collar over the T-shirt's neck, long sleeves
    const shirt = mesh(fig("shirt", build), "shirt")!;
    assert.ok(maxOf(pts(shirt), 1) > maxOf(pts(teeShirt), 1) + 0.005 && sleeveTo(shirt, HAND) < 0.07);
    // a hoodie: its body stands off the T-shirt's, hangs straighter to under the belt, a hood behind the neck, ribbing
    const hoodie = fig("hoodie", build), hood = mesh(hoodie, "shirt")!;
    assert.ok(maxOf(band(hood, 1.02, 1.12), 2) > maxOf(band(teeShirt, 1.02, 1.12), 2) + 0.012, "over the belly");
    assert.ok(Math.abs(minOf(bodyOf(hood), 1) - WEAR.hem.hoodie) < 0.008 && WEAR.hem.hoodie < 0.96, `to under the belt (${minOf(bodyOf(hood), 1).toFixed(3)})`);
    assert.ok(minOf(pts(hood), 2) < minOf(pts(teeShirt), 2) - 0.03 && minOf(pts(teeShirt), 2) > -0.14, `the hood on the back (${minOf(pts(hood), 2).toFixed(3)})`);
    assert.ok(sleeveTo(hood, HAND) < 0.08);
    assert.ok(!mesh(tee, "trim") && mesh(hoodie, "trim")!.geometry.attributes.position.count > 100, "its ribbing and its pocket");
    // (the ribbed band round its hem, a hair under the hem itself; the pocket on the belly; a cuff at each wrist)
    const ribbing = pts(mesh(hoodie, "trim")!), rib = ribbing.filter((p) => Math.abs(p[0]) < ARM && p[1] < WEAR.hem.hoodie + 0.05), pocket = ribbing.filter((p) => Math.abs(p[0]) < ARM && p[1] > 0.99 && p[1] < 1.13);
    assert.ok(rib.length >= 48 && minOf(rib, 1) < WEAR.hem.hoodie && pocket.length >= 48, `${build}: a ribbed hem (${rib.length} points) and a pocket (${pocket.length})`);
    assert.ok(ribbing.some((p) => dist(p, HAND) < 0.12) && ribbing.some((p) => dist(p, REST.arm.right.hand) < 0.12), "a cuff at each wrist");
    // (a woman's waist does not show through a hoodie: it hangs from the chest)
    // a layer is bound by the body's own weights, not its own, wider ring's: at the ring under the collar (where the
    // shoulders' share falls off with a ring's width) each of the hoodie's points has the shares of the T-shirt's
    // point under it
    // (the T-shirt's ring there is 0.115 by 0.07, the hoodie's its thickness more: an ellipse between them tells them apart)
    const at = pts(hood).map((p, i) => ({ p, i, a: Math.atan2(p[2], p[0]) })).filter(({ p }) => Math.abs(p[1] - 1.467) < 1e-4 && Math.hypot(p[0], p[2]) < 0.17);
    const half = WEAR.thick.hoodie / 2, within = ({ p }: { p: V3 }) => (p[0] / (0.115 + half)) ** 2 + (p[2] / (0.07 + half)) ** 2 < 1;
    const under = at.filter(within).sort((x, y) => x.a - y.a), over = at.filter((v) => !within(v)).sort((x, y) => x.a - y.a);
    assert.deepEqual([under.length, over.length], [24, 24], "the T-shirt's ring and the hoodie's over it");
    let shared = 0;
    for (let k = 0; k < 24; k++) {
      const inner = under[k], outer = over[k];
      assert.ok(Math.abs(inner.a - outer.a) < 0.12 && Math.hypot(outer.p[0], outer.p[2]) > Math.hypot(inner.p[0], inner.p[2]) + 0.008, "one over the other");
      for (const bone of [B.chest, B.collarL, B.collarR]) assert.ok(Math.abs(weight(hood, inner.i, bone) - weight(hood, outer.i, bone)) < 1e-6, `${build}: the same share of ${BONES[bone]}`);
      if (weight(hood, outer.i, B.chest) > 0.05 && weight(hood, outer.i, B.chest) < 0.95) shared++;
    }
    assert.ok(shared >= 4, `${shared} points shared between the chest and a shoulder there`);
    // (the body's own width there: a long sleeve hangs past the waist, further out)
    const waistOf = (m: SkinnedMesh) => maxOf(band(m, 1.05, 1.07).filter((p) => Math.abs(p[0]) < ARM), 0);
    assert.ok(waistOf(hood) > waistOf(teeShirt) + 0.028, `${build}: ${(waistOf(hood) - waistOf(teeShirt)).toFixed(3)} wider at the waist`);
  }
  assert.ok(WEAR.thick.hoodie > WEAR.thick.shirt && WEAR.thick.shirt > 0 && WEAR.thick.tee === 0 && WEAR.thick.long === 0 && WEAR.thick.sleeveless === 0);
});

test("over the top: a jacket, a vest, a blazer and an open shirt each stand off what is under them, hang to their own hem, are open down the front (a jacket's and a blazer's wider toward the collar), and have their sleeves or none; over a hoodie a jacket stands off the hoodie", () => {
  const front = (m: SkinnedMesh, lo: number, hi: number) => tris(m).filter((c) => c[1] > lo && c[1] < hi && c[2] > 0.05 && Math.abs(c[0]) < 0.17).map((c) => Math.abs(c[0]));
  for (const build of ["m", "f"] as const) {
    const tee = mesh(fig("", build), "shirt")!;
    for (const kind of ["jacket", "vest", "blazer", "open"] as const) {
      const f = fig(kind, build), over = mesh(f, "over")!, what = `${build} ${kind}`;
      assert.ok(over, what);
      assert.ok(Math.abs(minOf(bodyOf(over), 1) - WEAR.hem[kind]) < 0.004, `${what}: its hem at ${minOf(bodyOf(over), 1).toFixed(3)}`);
      assert.ok(minOf(band(over, 1.1, 1.3), 2) < minOf(band(tee, 1.1, 1.3), 2) - WEAR.thick[kind] * 0.7, `${what}: off the back`);
      assert.ok(maxOf(band(over, 1.1, 1.3), 2) > maxOf(band(tee, 1.1, 1.3), 2) + WEAR.thick[kind] * 0.5, `${what}: off the front`);
      // open: nothing of it down the front's middle; wider toward the collar on a jacket and a blazer
      assert.ok(Math.min(...front(over, WEAR.hem[kind] + 0.02, 1.24)) > 0.03, `${what}: open down the front`);
      assert.ok(Math.min(...front(over, Math.max(WEAR.hem[kind] + 0.02, 1.0), 1.24)) < 0.095, `${what}: and no wider than that under the chest`);
      const up = Math.min(...front(over, 1.3, 1.44));
      // (its edges drawn apart toward the collar: a jacket's and a blazer's wide, a vest's and an open shirt's a little)
      const down = Math.min(...front(over, Math.max(WEAR.hem[kind] + 0.02, 1.0), 1.1));
      if (kind === "jacket" || kind === "blazer") assert.ok(up > 0.11 && up > down + 0.04, `${what}: its opening widens to the collar (${up.toFixed(3)} from ${down.toFixed(3)})`);
      else assert.ok(up > 0.04 && up < 0.105 && up > down, `${what}: a little wider at the collar (${up.toFixed(3)} from ${down.toFixed(3)})`);
      // sleeves, or none and the shoulders cut in
      if (kind === "vest") assert.ok(maxOf(pts(over), 0) < 0.24 && pts(over).every((p) => Math.abs(p[0]) < ARM + 0.02), `${what}: no sleeves, its shoulders inside the T-shirt's (${maxOf(pts(over), 0).toFixed(3)})`);
      else assert.ok(sleeveTo(over, HAND) < 0.08 && maxOf(pts(over), 0) > 0.3, `${what}: sleeves to the wrist`);
      assert.ok(maxOf(pts(over), 1) > 1.49, `${what}: a collar`);
      assert.equal(mesh(f, "shirt")!.geometry.attributes.position.count, tee.geometry.attributes.position.count, "the T-shirt under it as it was");
    }
    assert.ok(WEAR.hem.blazer < WEAR.hem.open && WEAR.hem.open < WEAR.hem.jacket && WEAR.hem.jacket < WEAR.hem.vest, "a blazer the longest, a vest to the belt");
    // a closed layer has its front: a hoodie's faces are there
    assert.ok(Math.min(...front(mesh(fig("hoodie", build), "shirt")!, 1.0, 1.24)) < 0.02);
    // layered: a jacket and a vest over a hoodie stand off the hoodie, front, back and sides, at the waist too (where
    // the hoodie hangs straight and a vest alone would hug)
    for (const kind of ["jacket", "vest"] as const) {
      const both = fig(`hoodie,${kind}`, build), over = mesh(both, "over")!, hood = mesh(both, "shirt")!, body = (m: SkinnedMesh, lo: number, hi: number) => band(m, lo, hi).filter((p) => Math.abs(p[0]) < ARM);
      for (const [lo, hi] of [[1.0, 1.1], [1.1, 1.2], [1.2, 1.3]]) {
        assert.ok(maxOf(body(over, lo, hi), 2) > maxOf(body(hood, lo, hi), 2) + 0.004 && minOf(body(over, lo, hi), 2) < minOf(body(hood, lo, hi), 2) - 0.004, `${build}: a ${kind} over a hoodie, front and back at ${lo}`);
        // (at the sides at the waist, where the arm hangs clear of the body)
        if (hi <= 1.1) assert.ok(maxOf(body(over, lo, hi), 0) > maxOf(body(hood, lo, hi), 0) + 0.004, `${build}: a ${kind} over a hoodie, at the sides at ${lo} (${maxOf(body(over, lo, hi), 0).toFixed(3)} over ${maxOf(body(hood, lo, hi), 0).toFixed(3)})`);
      }
      assert.ok(minOf(bodyOf(hood), 1) < minOf(bodyOf(over), 1), `the hoodie's hem shows under the ${kind}'s`);
    }
  }
  const p = planOf(outfitAsked("hoodie,jacket"));
  assert.ok(Math.abs(p.top - WEAR.thick.hoodie) < 1e-12 && Math.abs(p.over - WEAR.thick.hoodie - WEAR.thick.jacket) < 1e-12 && p.most === p.over && p.overSleeves && p.topLong && !p.hem && p.teeSleeve);
  assert.deepEqual([planOf(outfitAsked("vest")).overSleeves, planOf(outfitAsked("vest")).hem, planOf(outfitAsked("sleeveless")).teeSleeve, planOf(outfitAsked("skirt")).bare, planOf(outfitAsked("long")).hem], [false, true, false, true, false]);
  for (const k of ["jacket", "vest", "blazer", "open"] as const) assert.ok(WEAR.lift[k] === WEAR.thick[k] && WEAR.loose[k] > 0 && WEAR.loose[k] < 1, `a strap lies ${k}'s own thickness further out`);
  // an opening's edge: a column from the front's middle at the hem, drawn away toward the collar; the ring's points
  // from the edge out to a sixth of a turn spread between, in their order; the rest of the ring, and its front's
  // very middle, where they were; the same either side
  const deg = Math.PI / 180, F = Math.PI / 2;
  for (const k of ["jacket", "vest", "blazer", "open"] as const) {
    assert.ok(Math.abs(gapeAt(0.9, WEAR.gape[k]) - WEAR.gap * deg) < 1e-12 && Math.abs(gapeAt(1.45, WEAR.gape[k]) - (WEAR.gap + WEAR.gape[k]) * deg) < 1e-12 && gapeAt(1.2, WEAR.gape[k]) > gapeAt(1.1, WEAR.gape[k]));
    const h = gapeAt(1.42, WEAR.gape[k]), turn = openTurn(h);
    assert.ok(Math.abs(turn(F + WEAR.gap * deg) - (F + h)) < 1e-9 && Math.abs(turn(F - WEAR.gap * deg) - (F - h)) < 1e-9, `${k}: the edge to ${(h / deg).toFixed(0)} degrees`);
    assert.equal(turn(F), F); assert.equal(turn(F + 61 * deg), F + 61 * deg); assert.equal(turn(F + Math.PI), F + Math.PI); assert.equal(turn(0), 0);
    assert.ok(Math.abs(turn(F + 60 * deg) - (F + 60 * deg)) < 1e-9, "no step where the spread ends");
    let last = F + h - 1e-9;
    for (let a = 16; a <= 60; a += 1) { const t = turn(F + a * deg); assert.ok(t > last, "in their order"); last = t; assert.ok(Math.abs(turn(F - a * deg) - (2 * F - t)) < 1e-9, "the same either side"); }
  }
  assert.ok(WEAR.gape.jacket > WEAR.gape.open * 3 && WEAR.gape.blazer > WEAR.gape.vest * 3 && WEAR.gap + WEAR.gape.blazer < 50 && WEAR.gap === 360 / 24, "a column of the tube's twenty-four");
  assert.equal(WEAR.lift.none, 0);
});

test("the bottoms and the shoes: shorts to above the knee, a skirt from the belt and a dress's from the waist in the top's cloth, each to its hem and wider there; bare legs or tights under them and no jeans; sneakers in canvas on a rubber sole, no boot", () => {
  for (const build of ["m", "f"] as const) {
    const plain = fig("", build);
    assert.ok(mesh(plain, "jeans") && mesh(plain, "boot") && !mesh(plain, "legs") && !mesh(plain, "bottom") && !mesh(plain, "shoe"));
    const shorts = fig("shorts", build), cut = mesh(shorts, "bottom")!, legs = mesh(shorts, "legs")!;
    assert.ok(!mesh(shorts, "jeans") && cut && legs);
    assert.ok(minOf(pts(cut), 1) > KNEE + 0.03 && minOf(pts(cut), 1) < 0.68, `${build}: shorts to above the knee (${minOf(pts(cut), 1).toFixed(3)})`);
    assert.ok(minOf(pts(legs), 1) < 0.14 && maxOf(pts(legs), 1) < 0.8 && maxOf(pts(cut), 1) > 0.985, `the legs from inside them to the ankle, the shorts from the waist (${maxOf(pts(legs), 1).toFixed(3)}, ${maxOf(pts(cut), 1).toFixed(3)})`);
    assert.ok(mesh(shorts, "belt"), "a belt");
    assert.ok(maxOf(band(cut, 0.55, 0.7), 0) < 0.2, `${build}: two legs, no skirt over them (${maxOf(band(cut, 0.55, 0.7), 0).toFixed(3)} at their ends)`);
    const skirt = fig("skirt", build), sk = mesh(skirt, "bottom")!;
    assert.ok(!mesh(skirt, "jeans") && mesh(skirt, "belt") && mesh(skirt, "legs"));
    assert.ok(Math.abs(minOf(pts(sk), 1) - WEAR.skirt.hem) < 0.004 && WEAR.skirt.hem > KNEE + 0.05, `${build}: a skirt's hem above the knee`);
    assert.ok(maxOf(band(sk, WEAR.skirt.hem - 0.01, WEAR.skirt.hem + 0.01), 0) > maxOf(band(sk, 0.93, 0.95), 0) + 0.04, "wider at its hem");
    // (the legs whole under a skirt: the thighs' three more rings a leg than under shorts, and the seat)
    const whole = mesh(skirt, "legs")!.geometry.attributes.position.count - legs.geometry.attributes.position.count;
    assert.ok(whole >= 2 * 3 * 16 + 90, `the legs from the hips under it (${whole} more points than under shorts)`);
    const dress = fig("dress", build), cloth = mesh(dress, "shirt")!;
    assert.ok(!mesh(dress, "bottom") && !mesh(dress, "belt") && !mesh(dress, "jeans"), "a dress is its top's cloth, with no belt");
    assert.ok(Math.abs(minOf(pts(cloth), 1) - WEAR.dress.hem) < 0.004 && WEAR.dress.hem < WEAR.skirt.hem && WEAR.dress.hem > KNEE + 0.03);
    assert.equal(mesh(fig("dress,tights", build), "legs")!.geometry.attributes.position.count, mesh(dress, "legs")!.geometry.attributes.position.count, "tights are the legs' own shape in another stuff");
    // what hangs from the hips: at its top the pelvis', at its hem its sides go with the thigh on their own side and
    // its very middle half as far
    const P = pts(sk), top = maxOf(P, 1);
    let sides = 0, middles = 0;
    P.forEach((p, i) => {
      if (p[1] > top - 0.002) assert.ok(weight(sk, i, B.pelvis) > 0.999, "the waist on the pelvis");
      if (Math.abs(p[1] - WEAR.skirt.hem) > 0.002) return;
      const mine = p[0] > 0 ? B.thighL : B.thighR, other = p[0] > 0 ? B.thighR : B.thighL;
      if (Math.abs(p[0]) > 0.12) { sides++; assert.ok(Math.abs(weight(sk, i, mine) - WEAR.swing) < 0.02 && weight(sk, i, other) === 0, `a side goes with its thigh (${weight(sk, i, mine).toFixed(2)})`); }
      if (Math.abs(p[0]) < 0.002) { middles++; assert.ok(Math.abs(weight(sk, i, B.thighL) + weight(sk, i, B.thighR) - WEAR.swing / 2) < 0.02, "the middle half as far"); }
      assert.ok(Math.abs(weight(sk, i, B.pelvis) + weight(sk, i, B.thighL) + weight(sk, i, B.thighR) - 1) < 1e-6);
    });
    assert.ok(sides >= 8 && middles === 2, `${sides} at the sides, ${middles} at the middle`);
    // shoes
    const sneak = fig("sneakers", build), shoe = mesh(sneak, "shoe")!, rubber = mesh(sneak, "rubber")!;
    assert.ok(shoe && rubber && !mesh(sneak, "boot"), "sneakers, no boot");
    assert.ok(minOf(pts(rubber), 1) <= minOf(pts(shoe), 1) + 1e-6 && maxOf(pts(rubber), 2) >= maxOf(pts(shoe), 2), "the rubber under the foot and over the toe");
    assert.ok(maxOf(pts(shoe), 1) < REST.leg.left.ankle[1] + 0.06, "no shaft up the shin");
  }
  assert.ok(WEAR.swing > 0.5 && WEAR.swing < 0.95 && WEAR.shorts > 0.6 && WEAR.shorts < 0.95);
});

test("on the head: a beanie, a cap (its bill to the front, or to the back worn backwards) and a brimmed hat stand over the hair, whatever the cut that takes a hat, and move with the head alone; shades before the eyes with an arm back to each ear", () => {
  const H = REST.head, S = HEAD_SCALE, mid: V3 = [H[0] + HAIR.middle[0] * S, H[1] + HAIR.middle[1] * S, H[2] + HAIR.middle[2] * S];
  for (const build of ["m", "f"] as const) for (const cut of HAT_CUTS as HairStyle[]) for (const hat of ["beanie", "cap", "back-cap", "brim"] as const) {
    const f = fig(hat, build, cut), m = mesh(f, "hat")!, P = pts(m), what = `${build} ${cut} ${hat}`;
    assert.ok(m && P.length > 100, what);
    P.forEach((_, i) => assert.ok(weight(m, i, B.head) > 0.999, `${what}: the head's alone`));
    // over the hair (the bare skull's top on a bald head): wherever the hair stands above every rim, the hat reaches
    // further out that way
    const under = pts(mesh(f, cut === "bald" ? "skin" : "hair")!).filter((p) => p[1] > H[1] + 0.078 * S && Math.hypot(p[0] - mid[0], p[2] - mid[2]) < 0.14);
    assert.ok(under.length > 20, `${what}: ${under.length} points of hair to cover`);
    for (const h of under) {
      const d: V3 = [h[0] - mid[0], h[1] - mid[1], h[2] - mid[2]], l = Math.hypot(...d);
      const reach = Math.max(...P.map((p) => ((p[0] - mid[0]) * d[0] + (p[1] - mid[1]) * d[1] + (p[2] - mid[2]) * d[2]) / l));
      if (reach < l + 0.0005) assert.fail(`${what}: the hair stands through at ${h.map((v) => v.toFixed(3))} (${(l - reach).toFixed(4)})`);
    }
  }
  const head = fig("", "m"), face = H[2] + 0.096 * S, back = H[2] - 0.104 * S;
  const cap = pts(mesh(fig("cap"), "hat")!), backCap = pts(mesh(fig("back-cap"), "hat")!), beanie = pts(mesh(fig("beanie"), "hat")!), brim = pts(mesh(fig("brim"), "hat")!);
  // (a hat's own cloth stands a few centimetres off the skull all round: over the hair, and larger than life as the head is)
  assert.ok(maxOf(cap, 2) > face + 0.08 && minOf(cap, 2) > back - 0.05, `a cap's bill to the front (${(maxOf(cap, 2) - face).toFixed(3)} before the face, ${(back - minOf(cap, 2)).toFixed(3)} behind the head)`);
  assert.ok(minOf(backCap, 2) < back - 0.08 && maxOf(backCap, 2) < face + 0.05, `worn backwards, to the back (${(back - minOf(backCap, 2)).toFixed(3)})`);
  // (closed over the head: its top row comes to one point)
  const top = beanie.filter((p) => p[1] > maxOf(beanie, 1) - 0.0015);
  assert.ok(top.length >= 24 && maxOf(top, 0) - minOf(top, 0) < 0.004 && maxOf(top, 2) - minOf(top, 2) < 0.004, `a beanie closed over the head (${top.length} points at its top, ${(maxOf(top, 0) - minOf(top, 0)).toFixed(3)} across)`);
  assert.ok(maxOf(beanie, 2) < face + 0.05 && minOf(beanie, 2) > back - 0.06 && maxOf(beanie, 0) < 0.125, `a beanie close on the head (${(maxOf(beanie, 2) - face).toFixed(3)}, ${(back - minOf(beanie, 2)).toFixed(3)}, ${maxOf(beanie, 0).toFixed(3)})`);
  assert.ok(maxOf(brim, 0) > 0.13 && minOf(brim, 0) < -0.13 && maxOf(brim, 2) > face + 0.02 && minOf(brim, 2) < back - 0.02, "a brim all round");
  assert.ok(maxOf(brim, 1) > maxOf(pts(mesh(head, "hair")!), 1) + 0.025 && maxOf(brim, 1) > maxOf(cap, 1) + 0.01, `and a crown that stands up (${(maxOf(brim, 1) - maxOf(pts(mesh(head, "hair")!), 1)).toFixed(3)} over the hair)`);
  assert.ok(!mesh(head, "hat") && !mesh(head, "shades"));
  // shades
  for (const build of ["m", "f"] as const) {
    const f = fig("shades", build), m = mesh(f, "shades")!, P = pts(m), E = FEATURES.eye, eye = headShape(build === "f" ? 1 : 0).front(E.x, E.y).p;
    P.forEach((_, i) => assert.ok(weight(m, i, B.head) > 0.999));
    assert.ok(maxOf(P, 2) > H[2] + eye[2] * S + 0.008 && minOf(P, 2) < H[2] + 0.02, `${build}: before the eyes, an arm back to each ear`);
    assert.ok(maxOf(P, 0) > 0.07 && minOf(P, 0) < -0.07);
    const lenses = P.filter((p) => p[2] > H[2] + eye[2] * S);
    assert.ok(Math.abs((maxOf(lenses, 1) + minOf(lenses, 1)) / 2 - (H[1] + E.y * S)) < 0.012, "at the eyes' height");
  }
});

test("the extras: a tie from the collar to over the belt, a scarf round the neck with an end down the front, a chain on the chest (in the small detail) with its pendant, wristbands on both wrists, a shirt round the waist with its knot in front and its body behind", () => {
  for (const build of ["m", "f"] as const) {
    const rows = bodyRows({ b: build === "m" ? { hip: 0.172, waist: 0.156, ribs: 0.176, chest: 0.196, shoulder: 0.2, depth: 0.118, seat: 0.012, thigh: 0.088, neck: 0.94 } : { hip: 0.184, waist: 0.134, ribs: 0.156, chest: 0.176, shoulder: 0.178, depth: 0.106, seat: 0.02, thigh: 0.09, neck: 0.84 }, yoke: 0.246, drape: (y) => (build === "f" ? 0.036 * Math.exp(-(((y - 1.3) / 0.075) ** 2)) : 0) });
    const tie = pts(mesh(fig("shirt,tie", build), "accent")!);
    assert.ok(maxOf(tie, 1) > 1.45 && minOf(tie, 1) < 1.08 && minOf(tie, 1) > 1.0 && maxOf(tie, 0) < 0.04 && minOf(tie, 0) > -0.04, `${build}: a tie down the front`);
    for (const p of tie) assert.ok(p[2] > frontOf(rows, p[1]) * 0.95, `${build}: on the shirt's front, not in it (${p.map((v) => v.toFixed(3))})`);
    const scarf = pts(mesh(fig("scarf", build), "accent")!);
    assert.ok(maxOf(scarf, 1) > 1.5 && minOf(scarf, 2) < -0.07, "round the neck");
    assert.ok(scarf.some((p) => p[1] < 1.22 && p[2] > 0.08) && minOf(scarf, 1) > 1.1, "an end down the front");
    const chain = fig("chain", build);
    assert.ok(!mesh(chain, "gold"), "a chain is small detail");
    const gold = pts(fineOf(chain.group).find((m) => nameOf(m) === "gold")!);
    assert.ok(minOf(gold, 1) > 1.29 && minOf(gold, 1) < 1.35 && maxOf(gold, 1) > 1.44 && maxOf(gold, 0) > 0.08 && minOf(gold, 0) < -0.08, `${build}: from the neck's sides to a pendant (${minOf(gold, 1).toFixed(3)})`);
    for (const p of gold) { const r = rowAt(rows, p[1]); assert.ok((p[0] / (r.w - 0.004)) ** 2 + (p[2] / (r.d + (r.front ?? 0) - 0.004)) ** 2 > 1 || p[2] > frontOf(rows, p[1]) * 0.9, "on the chest, not in it"); }
    const wrists = (f: { group: Group }) => pts(mesh(f, "belt")!).filter((p) => dist(p, REST.arm.left.hand) < 0.14 || dist(p, REST.arm.right.hand) < 0.14);
    assert.ok(wrists(fig("", build)).length === 0 && wrists(fig("wristbands", build)).length >= 100, "a band on each wrist");
    assert.ok(wrists(fig("wristbands", build)).some((p) => p[0] > 0) && wrists(fig("wristbands", build)).some((p) => p[0] < 0));
    const tied = pts(mesh(fig("waist", build), "waist")!);
    // (by its faces: the hanging tube's points are all round, its faces only behind)
    const faces = tris(mesh(fig("waist", build), "waist")!), low = faces.filter((c) => c[1] < 0.9);
    assert.ok(maxOf(faces, 2) > rows[1].d + 0.03, `its knot in front (${(maxOf(faces, 2) - rows[1].d).toFixed(3)} before the hips)`);
    assert.ok(low.length > 20 && minOf(low, 1) < 0.74 && maxOf(low, 2) < 0.03, `${build}: its body hangs behind (${maxOf(low, 2).toFixed(3)})`);
    assert.ok(maxOf(tied, 1) > 0.99 && maxOf(tied, 1) < 1.02, "from the hips");
  }
});

test("a garment moves with the body under it: an elbow bent, a long sleeve's end and a jacket's are still at the wrist; a knee raised, a skirt's side goes forward with it and a jacket's hem stays on the hips", () => {
  const bent = { ...REST, arm: { ...REST.arm, left: { ...REST.arm.left, hand: [ELBOW[0], ELBOW[1], ELBOW[2] + 0.33] as V3 } } } as PersonPose;
  for (const [wear, stuff] of [["long", "shirt"], ["jacket", "over"], ["hoodie", "shirt"]] as const) {
    const f = fig(wear), m = mesh(f, stuff)!, P = pts(m), end = P.map((p, i) => ({ p, i })).filter(({ p }) => p[0] > 0 && dist(p, HAND) < 0.08);
    assert.ok(end.length > 10, `${wear}: a wrist's end to follow`);
    f.draw(bent, 1);
    for (const { i } of end) { const c = carried(m, i); assert.ok(dist([c.x, c.y, c.z], bent.arm.left.hand) < 0.09, `${wear}: its end at the wrist (${dist([c.x, c.y, c.z], bent.arm.left.hand).toFixed(3)})`); }
  }
  // a knee raised forward: the thigh a third of a turn up
  const up = { ...REST, leg: { ...REST.leg, left: { ...REST.leg.left, knee: [0.1, 0.94 - 0.44 * Math.cos(1), 0.44 * Math.sin(1)] as V3, ankle: [0.1, 0.94 - 0.44 * Math.cos(1) - 0.42, 0.44 * Math.sin(1)] as V3, toe: [0.1, 0.94 - 0.44 * Math.cos(1) - 0.47, 0.44 * Math.sin(1) + 0.14] as V3 } } } as PersonPose;
  const f = fig("skirt,jacket"), sk = mesh(f, "bottom")!, P = pts(sk), over = mesh(f, "over")!, O = pts(over);
  f.draw(up, 1);
  const side = P.map((p, i) => ({ p, i })).filter(({ p }) => Math.abs(p[1] - WEAR.skirt.hem) < 0.002 && p[0] > 0.14 && p[2] > 0), right = P.map((p, i) => ({ p, i })).filter(({ p }) => Math.abs(p[1] - WEAR.skirt.hem) < 0.002 && p[0] < -0.14);
  assert.ok(side.length >= 2 && right.length >= 2);
  for (const { p, i } of side) assert.ok(carried(sk, i).z > p[2] + 0.1, "the side over the raised thigh goes forward with it");
  for (const { p, i } of right) assert.ok(carried(sk, i).distanceTo(new Vector3(...p)) < 1e-6, "the other side where it hung");
  const hem = O.map((p, i) => ({ p, i })).filter(({ p }) => p[1] < WEAR.hem.jacket + 0.002);
  for (const { p, i } of hem) assert.ok(carried(over, i).distanceTo(new Vector3(...p)) < 1e-6, "a jacket's hem is the hips', not a thigh's");
});

test("the wardrobe in the builder, the pages and the materials: the tailor is called only where there is an outfit; a look carries one only when its character does; a strap lies on what is worn; `?wardrobe=0` is every player as they were, `&wear=` what is named; each garment's stuff is its cloth's", () => {
  const read = (f: string) => fs.readFileSync(path.join(here, f), "utf-8").replace(/\r\n/g, "\n");
  const build = read("figure-detail.ts");
  assert.ok(build.includes("const o = look.outfit ?? null, plan = o ? planOf(o) : null;"));
  assert.ok(build.includes("const T: Tailor | null = o ? { skin, fine, M, o, fem: look.build === \"f\", b, yoke: YOKE, torso, drape, B } : null;"));
  assert.ok(build.includes("  if (T) { wearTorso(T); wearBody(T); }\n") && build.includes("    if (T) wearSide(T, { s, armRing, legRing, bootRing, thigh });\n") && build.includes("  if (T) wearHead(T, R.head, B.head, look.hair);\n"));
  assert.ok(build.includes("const strap = look.strap ? strapOf(M.strap, o && plan ? plan.top + WEAR.lift[o.over] : 0) : null;") && build.includes("out[0] * (0.006 + lift)") && build.includes("out[1] * (0.006 + lift)") && build.includes("out[2] * (0.006 + lift)"));
  assert.ok(build.includes("const jeans = !plan || !plan.bare;") && build.includes("if (o?.top !== \"sleeveless\") skin.tube(M.shirt, [") && build.includes("if (!plan || plan.teeSleeve) skin.tube(M.shirt, [armRing(-0.032") && build.includes("if (!plan || plan.hem) fine.tube(M.trim, [") && build.includes("const boots = o?.shoes !== \"sneakers\";"));
  // a look: the outfit only where the character has one
  const o = outfitAsked("hoodie,beanie");
  assert.equal(personLook("guitar", { fem: false, hair: "short", outfit: o }).outfit, o);
  assert.ok(!("outfit" in personLook("guitar", { fem: false, hair: "short" })));
  // the pages
  const main = read("main.ts"), bandPage = read("band-page.ts"), drummer = read("drummer-page.ts");
  assert.ok(main.includes("const wardrobe = params.get(\"wardrobe\") !== \"0\";") && main.includes("const ch = wardrobe ? drawn : { ...drawn, outfit: PLAIN_OUTFIT };"));
  assert.ok(bandPage.includes("const wearAsk = params.get(\"wear\"), wardrobe = params.get(\"wardrobe\") !== \"0\";") && bandPage.includes("outfit: wearAsk !== null ? outfitAsked(wearAsk) : wardrobe ? ch.outfit : PLAIN_OUTFIT }"));
  assert.ok(drummer.includes("params.get(\"wardrobe\") !== \"0\" ? drawn.outfit : PLAIN_OUTFIT"));
  assert.ok(read("performer.ts").includes("return { ...ch, cut, outfit: outfitOf(next, role, ch.fem, cut, opts.kind ?? null) };"), "drawn after the cut");
  // the materials: each garment's stuff from its cloth; bare legs are the skin's own, tights their own; an over
  // layer, a hat and what hangs are seen from both sides; two players in the same cloth share it
  const lights = new LightBuffer(), room = newRoom(), made = new Map();
  const worn: Outfit = { ...outfitAsked("jacket,skirt,sneakers,beanie,scarf,waist"), cloth: { over: CLOTHS.jacket.any[0], bottom: CLOTHS.skirt.any[2], hat: CLOTHS.beanie.any[3], shoes: CLOTHS.sneakers.any[2], scarf: CLOTHS.scarf.any[1], waist: CLOTHS.open.any[1] } };
  const M = personMaterials(lights, room, coloursOf(0.2, 0.3, 0x808080, true, null, worn), made) as unknown as Record<string, { color: { getHex(): number }; roughness: number; side: number; metalness: number }>;
  for (const [name, cloth] of [["over", worn.cloth.over], ["bottom", worn.cloth.bottom!], ["hat", worn.cloth.hat], ["shoe", worn.cloth.shoes], ["accent", worn.cloth.scarf], ["waist", worn.cloth.waist]] as const) {
    assert.equal(M[name].color.getHex(), cloth[0], name); assert.equal(M[name].roughness, cloth[1], name);
  }
  for (const name of ["over", "hat", "accent", "waist"]) assert.equal(M[name].side, DoubleSide, `${name} from both sides`);
  assert.equal(M.legs, M.skin, "bare legs are the skin's own");
  const tights = personMaterials(lights, room, coloursOf(0.2, 0.3, 0x808080, true, null, outfitAsked("skirt,tights")), made) as unknown as typeof M;
  assert.ok(tights.legs !== tights.skin && tights.legs.color.getHex() === PEOPLE.tights[0]);
  assert.ok(M.gold.metalness === 1 && M.shades.roughness < 0.2 && M.rubber.color.getHex() === PEOPLE.rubber[0]);
  const plain = personMaterials(lights, room, coloursOf(0.2, 0.3, 0x808080, true), made) as unknown as typeof M;
  assert.equal(plain.bottom.color.getHex(), plain.jeans.color.getHex(), "no cloth of its own: the jeans'");
  assert.equal(personMaterials(lights, room, coloursOf(0.7, 0.1, 0x202020, false, null, worn), made).over, M.over, "the same cloth, the same stuff");
  assert.ok(!("outfit" in coloursOf(0.2, 0.3, 0x808080)) && coloursOf(0.2, 0.3, 0x808080, false, null, worn).outfit === worn);
});
