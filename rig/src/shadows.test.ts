import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Vector3, Vector4, Group, Mesh, BoxGeometry, MeshBasicMaterial, Color } from "three";
import { SHADOW, SHADOW_LAYER, ShadowMaps, coneCover, lampScores, chooseLamps, viewWeight, mapRight, mapPoint, depthOf, alongOf, penumbraOf, widenOf, strideOf, restDim, tagCasters, stillCaster, AIR, airDepths, airLit, type Lamps } from "./shadows.ts";

const here = path.dirname(fileURLToPath(import.meta.url));
type V3 = [number, number, number];

/** A buffer of `n` lamps, dark, and one lamp written as a head writes it: its lens, its aim (a point), its half
 *  angle (degrees), its radiance (white). */
function lampsOf(n: number, count = n): Lamps & { data: Vector4[] } {
  return { data: Array.from({ length: n * 3 }, () => new Vector4()), count, lit: n };
}
function put(L: { data: Vector4[] }, i: number, at: V3, aim: V3, half: number, radiance: number): void {
  const d = new Vector3(aim[0] - at[0], aim[1] - at[1], aim[2] - at[2]).normalize();
  L.data[i * 3].set(at[0], at[1], at[2], Math.tan((half * Math.PI) / 180));
  L.data[i * 3 + 1].set(d.x, d.y, d.z, 0.75);
  L.data[i * 3 + 2].set(radiance, radiance, radiance, 0);
}
const slotOf = (L: { data: Vector4[] }, i: number) => L.data[i * 3 + 2].w;

test("how much of a ball a cone takes in: all of one well inside, half of one whose middle is on the cone's edge, none of one clear of it or behind the lens", () => {
  const L = lampsOf(1);
  put(L, 0, [0, 8, 0], [0, 0, 0], 10, 100);
  const L0 = L.data[0], L1 = L.data[1], R = 8 * Math.tan((10 * Math.PI) / 180);
  assert.equal(coneCover(L0, L1, [0, 0, 0], 0.5), 1, "under the lamp");
  assert.ok(Math.abs(coneCover(L0, L1, [R, 0, 0], 0.5) - 0.5) < 1e-9, "its middle on the edge: half");
  assert.equal(coneCover(L0, L1, [R + 0.5, 0, 0], 0.5), 0, "touching the edge from outside: none");
  assert.ok(coneCover(L0, L1, [R + 0.3, 0, 0], 0.5) > 0 && coneCover(L0, L1, [R + 0.3, 0, 0], 0.5) < 0.5, "a part of it");
  assert.equal(coneCover(L0, L1, [0, 9, 0], 0.5), 0, "behind the lens");
  // (another angle than the lamp's own: the maps' wider field)
  assert.ok(coneCover(L0, L1, [R + 0.6, 0, 0], 0.5, L0.w * 1.5) > 0.5);
});

test("each lamp's light on the band: its brightness over the square of its distance for what its cone takes in; nothing for a dark lamp, one that misses, or one too wide to cast; a target's weight, and the camera's", () => {
  const L = lampsOf(7), chest: V3 = [0, 1.5, 0];
  put(L, 0, [0, 9.5, 0], chest, 5, 100);          // on the chest
  put(L, 1, [0, 9.5, 0], chest, 5, 50);           // the same, half as bright
  put(L, 2, [0, 9.5, 0], [6, 1.5, 0], 5, 100);    // aimed off to the side
  put(L, 3, [0, 9.5, 0], chest, 5, 0);            // dark
  put(L, 4, [0, 9.5, 0], chest, 50, 100);         // as wide as the wall's light
  put(L, 5, [0, 17.5, 0], chest, 5, 100);         // twice as far
  put(L, 6, [0, 9.5, 0], [0.9, 1.5, 0], 5, 100);  // its edge across the chest
  const targets = [{ at: chest, r: 0.6 }];
  const s = lampScores(L.data, 7, targets);
  assert.ok(Math.abs(s[0] - 100 / (64 + 1)) < 1e-9, `a white lamp of 100 at 8 m: ${s[0]}`);
  assert.ok(Math.abs(s[1] - s[0] / 2) < 1e-9, "half the light, half the score");
  assert.deepEqual([s[2], s[3]], [0, 0], "a lamp that misses, a dark one");
  assert.ok(Math.tan((50 * Math.PI) / 180) > SHADOW.widest && s[4] === 0, "too wide to cast");
  assert.ok(Math.abs(s[5] - 100 / (256 + 1)) < 1e-9, "by the square of the distance");
  assert.ok(s[6] > 0 && s[6] < s[0], "a part of the chest in its cone");
  // a coloured lamp counts by how bright it is to the eye
  L.data[2].set(0, 100, 0, 0); L.data[5].set(0, 0, 100, 0);
  const c = lampScores(L.data, 1, targets);
  assert.ok(Math.abs(c[0] - (0.7152 * 100) / 65) < 1e-9);
  put(L, 0, [0, 9.5, 0], chest, 5, 100);
  // a target's own weight; a target not on the stage yet is passed over; this frame's weights over the targets' own
  assert.ok(Math.abs(lampScores(L.data, 1, [{ at: chest, r: 0.6, w: 0.25 }])[0] - s[0] / 4) < 1e-9);
  assert.equal(lampScores(L.data, 1, [{ at: () => null, r: 0.6 }])[0], 0);
  assert.ok(Math.abs(lampScores(L.data, 1, [{ at: chest, r: 0.6, w: 0.25 }], [], [3])[0] - s[0] * 3) < 1e-9);
  // only the first n lamps
  assert.equal(lampScores(L.data, 3, targets).length, 3);
});

test("the lamps that cast: the brightest on the band, a holder kept until a challenger is clearly brighter, none far under the brightest", () => {
  assert.deepEqual(chooseLamps([1, 5, 3, 0, 4], [], 3), [1, 4, 2], "the three brightest, brightest first");
  assert.deepEqual(chooseLamps([0, 0, 0], [], 3), [], "no light, no lamp");
  assert.deepEqual(chooseLamps([5, 5, 5], [], 2), [0, 1], "a tie: the first");
  // a lamp under SHADOW.least of the brightest's light is not worth a map
  assert.deepEqual(chooseLamps([100, 100 * SHADOW.least * 0.9, 100 * SHADOW.least * 1.1], [], 3), [0, 2]);
  // the holder of the one slot against a challenger: kept while the challenger is under SHADOW.keep times its light
  assert.deepEqual(chooseLamps([1, SHADOW.keep * 0.98], [0], 1), [0], "a little brighter does not take the slot");
  assert.deepEqual(chooseLamps([1, SHADOW.keep * 1.02], [0], 1), [1], "clearly brighter does");
  assert.deepEqual(chooseLamps([1, SHADOW.keep * 0.98], [], 1), [1], "(nobody holding: the brighter)");
});

test("the camera's say: what it frames large counts in full, what is out of its frame, behind it or small in it counts SHADOW.view.least", () => {
  const eye = { pos: [0, 1.6, 4] as V3, dir: [0, 0, -1] as V3, tan: Math.tan((15 * Math.PI) / 180) };
  // a chest 3 m off in a 30 degree frame: its ball is most of the half height
  const near = viewWeight(eye, [0, 1.6, 1], 0.6);
  assert.ok(Math.abs(near - 0.6 / (3 * eye.tan)) < 1e-9 && near > 0.7, `a close shot's player: ${near}`);
  assert.equal(viewWeight(eye, [0, 1.6, 3.2], 0.6), 1, "filling the frame: 1 at the most");
  assert.equal(viewWeight(eye, [0, 1.6, -40], 0.6), SHADOW.view.least, "small in the frame");
  assert.equal(viewWeight(eye, [0, 1.6, 8], 0.6), SHADOW.view.least, "behind the camera");
  // off to the side: in the frame while its ball reaches the frame's wider half field
  const edge = 3 * eye.tan * SHADOW.view.aspect;
  assert.ok(viewWeight(eye, [edge + 0.5, 1.6, 1], 0.6) > SHADOW.view.least, "its ball in the frame's side");
  assert.equal(viewWeight(eye, [edge + 0.7, 1.6, 1], 0.6), SHADOW.view.least, "out of the frame");
  assert.ok(viewWeight(eye, [0, 1.6, 0], 0.6) < near, "further off counts less");
});

test("a lamp's map is the lamp's own view: a point down its beam is the map's middle, its cone is inside the map, and the shader's sums land where the map's camera drew", () => {
  const maps = new ShadowMaps(), L = lampsOf(2);
  const cases: [V3, V3, number][] = [[[-4, 13, 12.8], [0, 2.1, -8], 3.5], [[2, 9, -3], [2, 1.2, -3], 20], [[-13, 5.6, -9], [0, 2.1, -8], 5]];
  for (const [at, aim, half] of cases) {
    put(L, 0, at, aim, half, 100);
    maps.targets.length = 0; maps.targets.push({ at: aim, r: 0.6 });
    maps.frame(L, 0, true);
    const k = maps.slots.findIndex((s) => s.light === 0);
    assert.ok(k >= 0, "the lamp has a slot");
    const S0 = maps.data[k * 2], cam = maps.slots[k].camera;
    const dir = new Vector3(L.data[1].x, L.data[1].y, L.data[1].z), right = new Vector3(S0.x, S0.y, S0.z), tan = S0.w;
    assert.ok(Math.abs(tan - L.data[0].w * SHADOW.margin) < 1e-12, "the map's field: the cone's and a margin");
    assert.ok(Math.abs(right.length() - 1) < 1e-9 && Math.abs(right.dot(dir)) < 1e-9, "its right is a unit vector across the beam");
    assert.ok(right.distanceTo(mapRight(dir)) < 1e-12);
    // the map's camera, as three projects with it (WebGPU's clip space: depth 0 to 1)
    const drawn = (p: V3) => { const q = new Vector3(...p).applyMatrix4(cam.matrixWorldInverse).applyMatrix4(cam.projectionMatrix); return { x: (q.x * 0.5 + 0.5) * SHADOW.size, y: (0.5 - q.y * 0.5) * SHADOW.size, depth: q.z }; };
    const mid = mapPoint(at, dir, right, tan, aim);
    assert.ok(Math.abs(mid.x - SHADOW.size / 2) < 1e-6 && Math.abs(mid.y - SHADOW.size / 2) < 1e-6, "the aim is the map's middle");
    const up = new Vector3().crossVectors(right, dir);
    for (const [a, b, c] of [[0.3, -0.2, 0], [-1.1, 0.4, 2], [0.2, 0.9, -1.5], [0.7, 0.7, 5]]) {
      const p = new Vector3(...aim).addScaledVector(right, a).addScaledVector(up, b).addScaledVector(dir, c).toArray() as V3;
      const m = mapPoint(at, dir, right, tan, p), d = drawn(p);
      assert.ok(Math.abs(m.x - d.x) < 1e-3 && Math.abs(m.y - d.y) < 1e-3, `column and row as drawn (${m.x}, ${m.y}) (${d.x}, ${d.y})`);
      assert.ok(Math.abs(m.depth - d.depth) < 1e-6, `depth as drawn (${m.depth}, ${d.depth})`);
      assert.ok(Math.abs(m.along - new Vector3(...p).sub(new Vector3(...at)).dot(dir)) < 1e-9);
    }
    // to the map's right is +x, above is the row's top
    assert.ok(mapPoint(at, dir, right, tan, new Vector3(...aim).addScaledVector(right, 0.2).toArray()).x > SHADOW.size / 2);
    assert.ok(mapPoint(at, dir, right, tan, new Vector3(...aim).addScaledVector(up, 0.2).toArray()).y < SHADOW.size / 2);
    // the cone's edge is inside the map, by the margin
    const reach = new Vector3(...aim).sub(new Vector3(...at)).length() * L.data[0].w;
    const rim = mapPoint(at, dir, right, tan, new Vector3(...aim).addScaledVector(right, reach).toArray());
    assert.ok(Math.abs(rim.x - (0.5 + 0.5 / SHADOW.margin) * SHADOW.size) < 1e-6 && rim.x < SHADOW.size);
    assert.equal(cam.layers.mask, 1 << SHADOW_LAYER, "the map's camera sees what casts and nothing else");
  }
  // a lamp straight down has a right too
  const down = mapRight(new Vector3(0, -1, 0));
  assert.ok(Math.abs(down.length() - 1) < 1e-12 && Math.abs(down.y) < 1e-12);
  assert.ok(Math.abs(depthOf(SHADOW.near)) < 1e-12 && Math.abs(depthOf(SHADOW.far) - 1) < 1e-12 && depthOf(10) > depthOf(5), "depth: 0 at the near plane, 1 at the far");
});

test("the filter's steps: SHADOW.soft over three of them where the map is fine enough, whole texels, never under one or over SHADOW.stride; kept until clearly another", () => {
  const spot = Math.tan((3.5 * Math.PI) / 180) * SHADOW.margin;
  // a follow spot from 24 m: 3 mm a texel, 2 cm would be 2.2 steps
  const texel = (24 * 2 * spot) / SHADOW.size;
  assert.equal(strideOf(24, spot), Math.round(SHADOW.soft / (3 * texel)));
  assert.equal(strideOf(8, spot), SHADOW.stride, "a finer map: the most");
  assert.equal(strideOf(10, 0.4), 1, "a wash's map is coarser than the edge: a texel a step");
  assert.equal(strideOf(40, 0.6), 1, "and never under one, however coarse (5 cm a texel)");
  // held: the answer it had, until the exact one is three quarters of a step off
  const at = (stride: number) => (SHADOW.soft * SHADOW.size) / (3 * stride * 2 * spot);   // the distance where `stride` is exact
  assert.equal(strideOf(at(2.4), spot, 2), 2);
  assert.equal(strideOf(at(2.4), spot, 3), 3, "2.4 steps: whichever it had");
  assert.equal(strideOf(at(1.2), spot, 2), 1, "1.2 steps is no longer 2");
});

test("the lamps without a map take the shadows of those with one: by the share of the mapped light that is blocked, SHADOW.rest of it; nothing where nothing is blocked, or where the mapped lamps barely light the point", () => {
  assert.equal(restDim(4, 0, 6), 1, "nothing blocked");
  assert.ok(Math.abs(restDim(4, 4, 0) - (1 - SHADOW.rest)) < 1e-5, "all of it blocked: the rest keep 1 - SHADOW.rest");
  assert.ok(restDim(4, 2, 6) < 1 && restDim(4, 2, 6) > restDim(4, 4, 6), "more blocked, dimmer");
  // six equal lamps with maps among thirty: one blocked dims the rest a little, all six a lot
  const one = restDim(6, 1, 24), all = restDim(6, 6, 24);
  assert.ok(one > 0.9 && one < 0.95 && all > 0.5 && all < 0.6, `one of six: ${one}; all six: ${all}`);
  // a point the mapped lamps barely light is not ruled by them
  assert.ok(restDim(0.01, 0.01, 10) > 0.99);
  assert.ok(restDim(0, 0, 10) === 1 && restDim(0, 0, 0) === 1);
});

/** Where the test's lamp i hangs: on a ring over the chest, every lamp as far from it as the others. */
const ring = (i: number): V3 => [3 * Math.cos(i * 0.7), 9.5, 3 * Math.sin(i * 0.7)];
/** Eight lamps (and a ninth beyond the rig's own) over a chest, each a little dimmer than the one before. */
function eight(): { L: ReturnType<typeof lampsOf>; maps: ShadowMaps; chest: V3 } {
  const L = lampsOf(9, 8), maps = new ShadowMaps(), chest: V3 = [0, 1.5, 0];
  for (let i = 0; i < 9; i++) put(L, i, ring(i), chest, 5, 100 - i * 5);
  maps.targets.push({ at: chest, r: 0.6 });
  return { L, maps, chest };
}

test("a frame's lamps: the brightest on the band take the slots and are marked with theirs beside their radiance; a slot is its lamp's for as long as it holds it; only the rig's own heads cast", () => {
  const { L, maps } = eight();
  maps.frame(L, 0, true);
  assert.deepEqual(maps.slots.map((s) => s.light), [0, 1, 2, 3, 4, 5], "SHADOW.slots lamps, the brightest");
  assert.equal(SHADOW.slots, 6);
  assert.deepEqual([0, 1, 2, 3, 4, 5, 6, 7, 8].map((i) => slotOf(L, i)), [1, 2, 3, 4, 5, 6, 0, 0, 0], "each one's slot and one beside its radiance; 0 for the rest");
  assert.ok(maps.slots.every((s) => s.strength === 1), "a still picture: there at once");
  // what the surfaces read of a slot: the map's right and field, its strength (less the fill), its first column, its stride
  maps.slots.forEach((s, k) => {
    const S0 = maps.data[k * 2], S1 = maps.data[k * 2 + 1], L0 = L.data[s.light * 3];
    assert.ok(Math.abs(S0.w - L0.w * SHADOW.margin) < 1e-12);
    assert.deepEqual([S1.x, S1.y, S1.z, S1.w], [1 - SHADOW.fill, k * SHADOW.size, s.stride, SHADOW.lens], "and the lens's width: its edges widen with distance");
    assert.ok(s.stride >= 1 && s.stride <= SHADOW.stride && Number.isInteger(s.stride));
  });
  // `widen` off (the page's `?penumbra=0`): no lens told to the surfaces, and the filter's steps for the one width
  {
    const { L: L2, maps: one } = eight();
    one.widen = false;
    one.frame(L2, 0, true);
    one.slots.forEach((s, k) => { const L0 = L2.data[s.light * 3], far = Math.hypot(L0.x, L0.y - 1.5, L0.z); assert.equal(one.data[k * 2 + 1].w, 0); assert.equal(s.stride, strideOf(far, L0.w * SHADOW.margin, 0, false)); });
    // a lamp whose map is 4 mm a texel on the band (10.24 m off, a cone of 11 degrees): three steps where the edge
    // widens, two for the one width
    const steps = (widen: boolean) => { const W = lampsOf(1), m = new ShadowMaps(); m.widen = widen; m.cast({ root: new Group(), at: [0, 1.5, 0], r: 1.7 }, { r: 0.6 }); put(W, 0, [0, 1.5, 10.24], [0, 1.5, 0], (Math.atan(0.2 / SHADOW.margin) * 180) / Math.PI, 100); m.frame(W, 0, true); return [m.slots[0].light, m.slots[0].stride, m.data[1].z, m.data[1].w]; };
    assert.deepEqual(steps(true), [0, 3, 3, SHADOW.lens]);
    assert.deepEqual(steps(false), [0, 2, 2, 0]);
  }
  // the heads are written again (their `set` clears the mark): `mark` puts each back
  for (let i = 0; i < 9; i++) L.data[i * 3 + 2].w = 0;
  maps.mark(L);
  assert.deepEqual([0, 1, 2, 3, 4, 5, 6, 7, 8].map((i) => slotOf(L, i)), [1, 2, 3, 4, 5, 6, 0, 0, 0]);
  // lamp 8 is beyond the rig's own (a stress copy, the wall's light): never, however bright
  L.data[8 * 3 + 2].set(1e4, 1e4, 1e4, 0);
  maps.frame(L, 0, true);
  assert.ok(!maps.slots.some((s) => s.light === 8) && slotOf(L, 8) === 0);
  // lamp 2 goes dark and lamp 6 is next: 6 takes 2's slot, and everyone else keeps theirs
  L.data[2 * 3 + 2].set(0, 0, 0, 0);
  maps.frame(L, 0, true);
  assert.deepEqual(maps.slots.map((s) => s.light), [0, 1, 6, 3, 4, 5]);
  // the dimmest holder against one a little brighter: it keeps its slot (SHADOW.keep)
  put(L, 7, ring(7), [0, 1.5, 0], 5, 100 - 6 * 5 + 4);
  maps.frame(L, 0, true);
  assert.deepEqual(maps.slots.map((s) => s.light), [0, 1, 6, 3, 4, 5], "a little brighter than a holder: no change");
  put(L, 7, ring(7), [0, 1.5, 0], 5, 300);
  maps.frame(L, 0, true);
  assert.ok(maps.slots.some((s) => s.light === 7) && !maps.slots.some((s) => s.light === 6), "clearly brighter: it takes the dimmest holder's");
  assert.deepEqual(maps.slots.map((s) => s.light).filter((l) => l !== 7), [0, 1, 3, 4, 5], "the others where they were");
  // no lamp casts with the maps switched off, and none is marked
  maps.enabled = false;
  maps.frame(L, 0, true);
  assert.ok(maps.slots.every((s) => s.light === -1) && [0, 1, 2, 3, 4, 5, 6, 7].every((i) => slotOf(L, i) === 0));
  assert.ok(maps.data.every((v, k) => k % 2 === 0 || v.x === 0), "and every slot's strength is 0");
});

test("a map changing hands between two lit lamps fades over SHADOW.fade seconds: the lamp that leaves keeps its slot until its shadows are gone, the next one's come up from nothing; a lamp that comes on or goes dark brings and takes its shadows with its light, at once; a cut brings the new shot's at once", () => {
  const { L, maps } = eight();
  maps.frame(L, 0.1);
  assert.ok(maps.slots.every((s) => s.strength === 1), "the show's first frame: the lamps come on, their shadows with them");
  // lamp 0 dims to almost nothing, still lit: its shadows go over the fade, in its slot; lamp 6 waits for the slot
  L.data[2].set(1, 1, 1, 0);
  maps.frame(L, 0.1);
  assert.ok(maps.slots[0].light === 0 && maps.slots[0].leaving && Math.abs(maps.slots[0].strength - (1 - 0.1 / SHADOW.fade)) < 1e-9);
  assert.ok(Math.abs(maps.data[1].x - (1 - 0.1 / SHADOW.fade) * (1 - SHADOW.fill)) < 1e-9, "the surfaces read it");
  assert.ok(!maps.slots.some((s) => s.light === 6), "the next lamp has no slot yet");
  assert.equal(slotOf(L, 0), 1, "still marked while they go");
  maps.frame(L, 0.1); maps.frame(L, 0.1);
  assert.equal(maps.slots[0].light, -1, "gone: the slot is free");
  assert.equal(maps.data[1].x, 0);
  maps.frame(L, 0.1);
  assert.ok(maps.slots[0].light === 6 && Math.abs(maps.slots[0].strength - 0.1 / SHADOW.fade) < 1e-9, "and the next lamp's shadows come up from nothing: it was lit all along");
  maps.frame(L, 0.1); maps.frame(L, 0.1);
  assert.equal(maps.slots[0].strength, 1, "in full after SHADOW.fade");
  // a lamp back before its shadows were gone stays
  L.data[3 * 3 + 2].set(1, 1, 1, 0);
  maps.frame(L, 0.1);
  const k3 = maps.slots.findIndex((s) => s.light === 3);
  assert.ok(maps.slots[k3].leaving);
  put(L, 3, ring(3), [0, 1.5, 0], 5, 85);
  maps.frame(L, 0.1);
  assert.ok(maps.slots[k3].light === 3 && !maps.slots[k3].leaving && maps.slots[k3].strength > 0.5, "it came back: its shadows come up again from where they were");
  // a lamp that goes dark takes its shadows with its light: its slot is free at once, and the next lamp (lit all
  // along) fades in from that frame
  for (let k = 0; k < 4; k++) maps.frame(L, 0.1);
  const k4 = maps.slots.findIndex((s) => s.light === 4);
  L.data[4 * 3 + 2].set(0, 0, 0, 0);
  maps.frame(L, 0.1);
  assert.ok(!maps.slots.some((s) => s.light === 4) && maps.slots[k4].light === 7, `a dark lamp's slot is free at once (${maps.slots.map((s) => s.light)})`);
  assert.ok(Math.abs(maps.slots[k4].strength - 0.1 / SHADOW.fade) < 1e-9, "the next lamp was lit already: its shadows fade in");
  // a lamp that comes on from dark, a slot free: its shadows are there in full the frame it lights
  const { L: N, maps: on } = eight();
  for (let i = 3; i < 8; i++) N.data[i * 3 + 2].set(0, 0, 0, 0);
  on.frame(N, 0.1); on.frame(N, 0.1); on.frame(N, 0.1);
  put(N, 5, ring(5), [0, 1.5, 0], 5, 60);
  on.frame(N, 0.1);
  assert.equal(on.slots.find((s) => s.light === 5)?.strength, 1, "its shadows come with its light");

  // the camera: a drift is no cut, a jump is one, and a cut's shadows are there at once
  const { L: M, maps: cut } = eight();
  cut.look([0, 1.6, 12], [0, 1.5, 0], 30);
  cut.frame(M, 0.05);
  M.data[2].set(1, 1, 1, 0);
  cut.look([0.2, 1.6, 12], [0, 1.5, 0], 30);
  cut.frame(M, 0.05);
  assert.ok(cut.slots[0].light === 0 && cut.slots[0].leaving && Math.abs(cut.slots[0].strength - (1 - 0.05 / SHADOW.fade)) < 1e-9, "a camera drifting: the fade goes on");
  cut.look([6, 1.6, 4], [0, 1.5, 0], 30);
  cut.frame(M, 0.05);
  assert.ok(cut.slots.map((s) => s.light)[0] === 6 && cut.slots.every((s) => s.strength === 1), "a cut: the leaving lamp's slot freed and the next lamp's shadows there, at once");
  M.data[1 * 3 + 2].set(1, 1, 1, 0);
  cut.look([6, 1.6, 4], [0, 1.5, 0], 30);
  cut.frame(M, 0.05);
  const k1 = cut.slots.findIndex((s) => s.light === 1);
  assert.ok(k1 >= 0 && cut.slots[k1].leaving && cut.slots[k1].strength < 1 && cut.slots[k1].strength > 0, "and the fades after it as ever");
  // turning on the spot is a cut too
  cut.look([6, 1.6, 4], [6, 1.5, -20], 30);
  cut.frame(M, 0.05);
  assert.ok(cut.slots[k1].light === 7 && cut.slots[k1].strength === 1, "(the leaving lamp's slot freed and taken at once)");
});

test("a holder is a lamp that has a slot now and is not leaving it: a lamp on its way out, or one that held a slot once, is a challenger like any other", () => {
  const { L, maps } = eight();
  maps.frame(L, 0.1);
  // lamp 5 dims well under lamp 6 (70): it leaves
  L.data[5 * 3 + 2].set(30, 30, 30, 0);
  maps.frame(L, 0.1);
  const k5 = maps.slots.findIndex((s) => s.light === 5);
  assert.ok(k5 >= 0 && maps.slots[k5].leaving);
  // back up to just under lamp 6: were it still a holder it would stay (SHADOW.keep); it is not
  L.data[5 * 3 + 2].set(65, 65, 65, 0);
  maps.frame(L, 0.1);
  assert.ok(maps.slots.map((s) => s.light)[k5] === 5 && maps.slots[k5].leaving, "a lamp on its way out has no holder's edge");
  maps.frame(L, 0.1); maps.frame(L, 0.1);
  assert.ok(maps.slots.map((s) => s.light)[k5] === 6 && !maps.slots[k5].leaving, "its shadows gone, the next lamp has the slot");
  // and once out, a little brighter than the new holder does not get the slot back
  L.data[5 * 3 + 2].set(80, 80, 80, 0);
  maps.frame(L, 0.1);
  assert.ok(maps.slots.map((s) => s.light)[k5] === 6 && !maps.slots[k5].leaving, "a lamp that held a slot once is a challenger like any other");
  L.data[5 * 3 + 2].set(70 * SHADOW.keep + 5, 70 * SHADOW.keep + 5, 70 * SHADOW.keep + 5, 0);
  maps.frame(L, 0.1);
  assert.ok(maps.slots[k5].leaving, "(clearly brighter, it does)");
});

test("the camera's player has the maps: with a close shot on one player, the lamps on them come before brighter lamps on the others", () => {
  const L = lampsOf(8), maps = new ShadowMaps(), singer: V3 = [0, 1.5, 0], drummer: V3 = [0, 2, -8];
  // six bright lamps on the singer, two dimmer on the drummer
  for (let i = 0; i < 6; i++) put(L, i, [i - 2.5, 9.5, 4], singer, 4, 200);
  for (let i = 6; i < 8; i++) put(L, i, [i - 6.5, 9.5, -4], drummer, 4, 100);
  maps.targets.push({ at: singer, r: 0.6 }, { at: drummer, r: 1.2 });
  maps.frame(L, 0, true);
  assert.deepEqual(maps.slots.map((s) => s.light).sort(), [0, 1, 2, 3, 4, 5], "no camera: the brightest on the whole band");
  // the drummer's close-up
  maps.look([1.5, 3, -4.5], drummer, 30);
  maps.frame(L, 0, true);
  const held = maps.slots.map((s) => s.light);
  assert.ok(held.includes(6) && held.includes(7), `the drummer's lamps cast in their close-up (${held})`);
  assert.deepEqual(maps.top(2).lamps.map((l) => l[0]).sort(), [6, 7], "and they come first");
  assert.ok(maps.top().share > 0 && maps.top().share <= 1 && maps.top().lit === 8);
});

/** A renderer that draws nothing and tells what it was asked. */
function fakeRenderer(maps: ShadowMaps, casters: { root: { visible: boolean } }[], scene: { overrideMaterial: unknown; background: unknown; matrixWorldAutoUpdate: boolean }) {
  const calls: { what: string; viewport?: number[]; shown?: boolean[]; over?: unknown; background?: unknown; autoClear?: boolean; camera?: unknown; target?: unknown; auto?: boolean }[] = [];
  let target: unknown = "the page's own";
  const r = {
    autoClear: true,
    setRenderTarget(t: unknown) { target = t; },
    getRenderTarget() { return target as never; },
    clear() { calls.push({ what: "clear", target, viewport: maps.target.viewport.toArray() }); },
    render(s: unknown, camera: unknown) { calls.push({ what: "render", target, viewport: maps.target.viewport.toArray(), shown: casters.map((c) => c.root.visible), over: scene.overrideMaterial, background: scene.background, autoClear: r.autoClear, camera, auto: scene.matrixWorldAutoUpdate }); },
  };
  return { r, calls, target: () => target };
}

test("the maps are drawn a slot at a time into its own columns of one strip: only what casts and is in the lamp's cone, the scene's background put by, and the page's renderer, scene and casters left as they were", () => {
  const L = lampsOf(3), maps = new ShadowMaps();
  const singer = { root: new Group(), at: [0, 1.5, 0] as V3, r: 1.7 }, drummer = { root: new Group(), at: [0, 2, -8] as V3, r: 2.1 }, hidden = { root: new Group(), at: [0, 1.5, 0] as V3, r: 1 };
  hidden.root.visible = false;
  maps.cast(singer, { r: 0.6 }); maps.cast(drummer, { r: 1.2 }); maps.cast(hidden);
  put(L, 0, [0, 9.5, 4], singer.at, 4, 200);          // on the singer
  put(L, 1, [0, 9.5, -4], drummer.at, 4, 100);        // on the drummer
  put(L, 2, [-12, 1.5, -4], [12, 1.5, -4], 2, 0);     // dark
  let updates = 0;
  const scene = { overrideMaterial: null as unknown, background: new Color(0, 0, 0) as unknown, matrixWorldAutoUpdate: true, updateMatrixWorld() { updates++; } };
  const { r, calls, target } = fakeRenderer(maps, maps.casters, scene);
  maps.frame(L, 0, true);
  maps.render(r, scene, L);
  assert.equal(calls[0].what, "clear");
  assert.equal(calls[0].target, maps.target);
  assert.deepEqual(calls[0].viewport, [0, 0, SHADOW.slots * SHADOW.size, SHADOW.size], "the whole strip cleared, once");
  const draws = calls.filter((c) => c.what === "render");
  assert.equal(draws.length, 2); assert.equal(maps.drawn, 2);
  const k0 = maps.slots.findIndex((s) => s.light === 0), k1 = maps.slots.findIndex((s) => s.light === 1);
  const d0 = draws.find((d) => d.camera === maps.slots[k0].camera)!, d1 = draws.find((d) => d.camera === maps.slots[k1].camera)!;
  assert.deepEqual(d0.viewport, [k0 * SHADOW.size, 0, SHADOW.size, SHADOW.size], "a slot's own columns");
  assert.deepEqual(d1.viewport, [k1 * SHADOW.size, 0, SHADOW.size, SHADOW.size]);
  assert.deepEqual(d0.shown, [true, false, false], "the singer's lamp draws the singer: the drummer is out of its cone, and what was hidden stays so");
  assert.deepEqual(d1.shown, [false, true, false]);
  for (const d of draws) {
    assert.equal(d.target, maps.target);
    assert.ok(d.over && (d.over as { isMeshBasicNodeMaterial?: boolean }).isMeshBasicNodeMaterial, "drawn with the maps' own material");
    assert.equal(d.background, null, "no background: a scene with one clears the whole strip at each draw");
    assert.equal(d.autoClear, false);
    assert.equal(d.auto, false, "the scene's matrices are not worked out again for each map");
  }
  assert.equal(updates, 1, "but once, before the first");
  assert.equal(scene.matrixWorldAutoUpdate, true);
  assert.deepEqual(maps.state().map((s) => s.cast).filter((n) => n > 0), [1, 1]);
  // as they were
  assert.deepEqual([singer.root.visible, drummer.root.visible, hidden.root.visible], [true, true, false]);
  assert.equal(scene.overrideMaterial, null);
  assert.ok((scene.background as Color).isColor);
  assert.equal(r.autoClear, true);
  assert.equal(target(), "the page's own");
  assert.deepEqual(maps.target.viewport.toArray(), [0, 0, SHADOW.slots * SHADOW.size, SHADOW.size]);
  // a lamp whose cone no caster touches has its slot and no draw
  put(L, 2, [-12, 9.5, -40], [-12, 0, -40], 2, 150);
  maps.targets.push({ at: [-12, 0.5, -40], r: 0.6 });
  maps.frame(L, 0, true);
  calls.length = 0;
  maps.render(r, scene, L);
  assert.ok(maps.slots.some((s) => s.light === 2) && calls.filter((c) => c.what === "render").length === 2);
  // no lamp casting: the strip is cleared once more, then left alone
  maps.enabled = false;
  maps.frame(L, 0, true);
  calls.length = 0;
  maps.render(r, scene, L);
  assert.deepEqual(calls.map((c) => c.what), ["clear"], "what the last lamps drew is wiped");
  calls.length = 0;
  maps.render(r, scene, L);
  assert.equal(calls.length, 0, "and nothing after");
});

test("what casts: every mesh that hides what is behind it, tagged for the maps' cameras; a see-through one (a guitar's strings) casts none; a still thing's ball is about its meshes", () => {
  const root = new Group(), solid = new Mesh(new BoxGeometry(1, 2, 1), new MeshBasicMaterial()), strings = new Mesh(new BoxGeometry(1, 1, 0.01), new MeshBasicMaterial({ transparent: true })), inner = new Group();
  solid.position.set(3, 1, -2);
  inner.add(strings); root.add(solid, inner);
  tagCasters(root);
  assert.ok(solid.layers.isEnabled(SHADOW_LAYER) && solid.layers.isEnabled(0), "on the casters' layer, and still on its own");
  assert.ok(!strings.layers.isEnabled(SHADOW_LAYER));
  const only = new Group(); only.add(new Mesh(new BoxGeometry(1, 2, 1), new MeshBasicMaterial())); only.children[0].position.set(3, 1, -2);
  const c = stillCaster(only);
  assert.deepEqual((c.at as number[]).map((v) => +v.toFixed(6)), [3, 1, -2]);
  assert.ok(Math.abs(c.r - Math.hypot(0.5, 1, 0.5)) < 1e-6);
  // registering one tags it, and its light earns a map only where asked
  const maps = new ShadowMaps(), g = new Group(), m = new Mesh(new BoxGeometry(1, 1, 1), new MeshBasicMaterial());
  g.add(m);
  maps.cast(stillCaster(g));
  assert.ok(m.layers.isEnabled(SHADOW_LAYER) && maps.casters.length === 1 && maps.targets.length === 0);
  maps.cast({ root: new Group(), at: [0, 1, 0], r: 2 }, { r: 0.6, w: 0.5 });
  assert.deepEqual(maps.targets.map((t) => [t.r, t.w]), [[0.6, 0.5]]);
});

test("the show's page: the maps for a stage with a band unless `?shadows=0`, given to the deck, the stage's objects and the players; each lamp's slot put back whenever the lights are written; the maps drawn once a frame, for the shot that stays", () => {
  const main = fs.readFileSync(path.join(here, "main.ts"), "utf-8");
  assert.match(main, /const shadows = bandSet && sheet\.band && params\.get\("shadows"\) !== "0" \? new ShadowMaps\(\) : null;\n/);
  assert.match(main, /const rig = new RigScene\(lights, sceneFile, hitBuf, shadows, roomBuilt \? shineRoom : null, roomLight, params\.get\(\"hall\"\) !== \"0\", params\.get\(\"club\"\) !== \"0\", params\.get\(\"person\"\) !== \"0\"\);/);
  assert.match(main, /propMaterials\(lights, shineRoom, propTex, \{ shine: true, textures: true \}, shadows, finish\)/);
  assert.match(main, /peopleMade, shadows\), personLook\(role, cuts \? ch : \{ \.\.\.ch, cut: ch\.hair \}\)\)/);
  // what casts
  assert.match(main, /shadows\?\.cast\(stillCaster\(still\)\);/);
  assert.match(main, /shadows\?\.cast\(stillCaster\(sd\.group\)\); for \(const p of sd\.pieces\) shadows\?\.targets\.push\(\{ at: p\.at, r: SHADOW\.ball\.set, w: SHADOW\.piece \}\);/);
  assert.match(main, /for \(const s of bandRig\.seats\) shadows\.cast\(\{ root: s\.group, at: \(\) => bandWhere\.get\(s\.role\), r: SHADOW\.ball\.player \}, \{ r: SHADOW\.ball\.chest \}\);/);
  assert.match(main, /if \(bandRig\.drummer && drums\) shadows\.cast\(\{ root: bandRig\.drummer\.group, /);
  // the players' places each frame, whether or not the band's spots follow them
  assert.match(main, /const where = bandRig \? bandRig\.where\(bandWhere as never\) : null;\n\s*if \(bandSpots\) bandSpots\.at\(t, where, room, spot\);/);
  // the marks after the lights, each time
  assert.match(main, /lights\.commit\(\);\n[^\n]*roomGlow\(lights, shineRoom\);\n[^\n]*roomLight\?\.meter\([^\n]*\n[^\n]*\n\s*shadows\?\.mark\(lights\);/);
  // once a frame: after the outgoing shot's update where a cut dissolves, after the frame's own otherwise
  assert.match(main, /update\(transport\.t, dt, cut\.t - 1e-3\);\n\s*castShadows\(dt\);/);
  assert.match(main, /update\(transport\.t, dt\);\n\s*const t1 = performance\.now\(\);\n\s*if \(!outgoing\) castShadows\(dt\);/);
  assert.match(main, /shadows\.look\(preset \? preset\.pos : show\.camera\.pos\.valueAt\(transport\.t\), preset \? preset\.look : show\.camera\.look\.valueAt\(transport\.t\), [^\n]*\);\n[^\n]*\n\s*shadows\.frame\(lights, dt, !transport\.playing\);\n[^\n]*\n\s*shadows\.render\(renderer as never, rig\.scene, lights\);/);
  // the crowd takes none (its light is the lamps' alone), the deck and the stage's own things do
  const scene = fs.readFileSync(path.join(here, "scene.ts"), "utf-8");
  assert.match(scene, /const shaded = shadows \? beamLit\(lights, shadows\) : litByBeams;\n\s*this\.lit = shaded;/);
  assert.match(scene, /floorMat\.emissiveNode = ambient \? shaded\(0\.22\)\.add\(ambient\(0\.22\)\) : shaded\(0\.22\);/);
  // (the crowd's light is the lamps' without the maps, and the room's own with it: no band's shadow on the crowd)
  assert.match(scene, /const crowdLit = ambient \? \(a: any\) => litByBeams\(a\)\.add\(vertexStage\(ambient\(1\)\)\.mul\(a\)\.mul\(CROWD_ROOM\)\) : litByBeams;\n[^\n]*\n\s*if \(CROWD\.figures\) \{\n\s*this\.crowd = this\.figures\(CROWD\.figures, file\.stage\.floorY, crowdLit, /);
  // a stress copy of a lamp casts none
  const lights = fs.readFileSync(path.join(here, "lights.ts"), "utf-8");
  assert.match(lights, /this\.data\[b \+ 2\]\.copy\(this\.data\[src \+ 2\]\)\.setW\(0\);/);
});

test("a shadow's edge widens with the distance from what casts it (the lens has a width): nothing at a foot on the deck, centimetres from a head two metres up, more from a nearer lamp; the wide filter's steps are as far apart as the thinnest thing that casts, and no further", () => {
  // the depth a map holds, and back
  for (const along of [0.4, 3, 12.5, 40, 79]) assert.ok(Math.abs(alongOf(depthOf(along)) - along) < 1e-9 * along + 1e-9, `${along} m down the beam`);
  // the edge's width: the lens's, seen past the caster
  assert.equal(penumbraOf(12, 12), 0, "a foot on the deck: none");
  assert.equal(penumbraOf(12, 12.3), 0, "nothing behind the surface casts on it");
  assert.ok(Math.abs(penumbraOf(12, 10) - (SHADOW.lens * 2) / 10) < 1e-12, "a head two metres before the deck, 12 m down a spot's beam: 4 cm");
  assert.ok(penumbraOf(12, 10) > 0.03 && penumbraOf(12, 10) < 0.05);
  assert.ok(penumbraOf(3, 2) > penumbraOf(12, 11) * 4, "a floor lamp's a metre behind what it lights: wider than a far spot's");
  assert.ok(penumbraOf(12, 11.95) < 0.002, "a hand on a guitar's face: a hair");
  assert.ok(penumbraOf(1, 0.01) < Infinity && penumbraOf(1, 0.01) === (SHADOW.lens * 0.99) / SHADOW.near, "nothing nearer the lens than the map's near plane");
  assert.ok(SHADOW.lens >= 0.1 && SHADOW.lens <= 0.35, "a moving head's lens");
  // how much of the wide filter an edge takes
  const texel = 0.004;
  assert.equal(widenOf(0, texel, 3), 0); assert.equal(widenOf(texel, texel, 3), 0, "a texel wide or less: the map's own fineness");
  assert.equal(widenOf(texel * 9, texel, 3), 1, "as wide as the wide filter (three steps of three texels): all of it");
  assert.equal(widenOf(1, texel, 3), 1);
  assert.ok(Math.abs(widenOf(texel * 5, texel, 3) - 0.5) < 1e-12, "halfway between: half");
  assert.equal(widenOf(texel * 3, texel, 1), 1, "a filter of single texels is three wide");
  // the wide filter's steps: as wide as SHADOW.thin, whole texels to SHADOW.stride
  const spot = Math.tan((3.5 * Math.PI) / 180) * SHADOW.margin, size = (dist: number, tan: number) => (dist * 2 * tan) / SHADOW.size;
  assert.equal(strideOf(24, spot, 0, true), SHADOW.stride, "a fine map (3 mm a texel): the most steps");
  assert.ok(strideOf(24, spot, 0, true) * size(24, spot) <= SHADOW.thin, "and still no wider than a stand's tube");
  for (const [dist, tan] of [[24, spot], [8, spot], [12, 0.12], [10, 0.4], [40, 0.6], [6, 0.25]] as const) {
    const st = strideOf(dist, tan, 0, true), t = size(dist, tan);
    assert.ok(Number.isInteger(st) && st >= 1 && st <= SHADOW.stride, `${dist} m, ${tan}: ${st}`);
    assert.ok(st === 1 || st * t <= SHADOW.thin * 1.5, `${dist} m, ${tan}: a step of ${(st * t * 100).toFixed(1)} cm is not wider than what casts`);
    assert.ok(st === SHADOW.stride || (st + 1) * t > SHADOW.thin * 0.99, `${dist} m, ${tan}: and as wide as that allows (a step more would be ${((st + 1) * t * 100).toFixed(1)} cm)`);
    assert.ok(st * 3 * t <= 0.05 || st === 1, `${dist} m, ${tan}: the widest edge ${(st * 3 * t * 100).toFixed(1)} cm`);
  }
  assert.ok(SHADOW.thin <= 0.02 && SHADOW.thin >= 0.008, "a stick, a stand's tube");
  // a map of 4 mm texels: three steps for the widening edge, two for the one width
  assert.deepEqual([strideOf(10.24, 0.2, 0, true), strideOf(10.24, 0.2, 0, false)], [3, 2]);
  assert.equal(strideOf(24, spot), strideOf(24, spot, 0, false), "without `widen`: the one width's, as it was");
  // held, as the other: the answer it had until the exact one is three quarters of a step off
  const at = (stride: number) => (SHADOW.thin * SHADOW.size) / (stride * 2 * 0.25);
  assert.equal(strideOf(at(2.4), 0.25, 2, true), 2); assert.equal(strideOf(at(2.4), 0.25, 3, true), 3); assert.equal(strideOf(at(1.2), 0.25, 2, true), 1);
});

test("the surfaces' shader works the widening edge as the sums above say: the four texels round the point for the fine edge, the casters' place from the depths that shut the wide filter, the lens's width past them, and that much of the wide filter; none where no lens is told (`?penumbra=0`: every edge the one width it had)", () => {
  const src = fs.readFileSync(path.join(here, "shadows.ts"), "utf-8"), main = fs.readFileSync(path.join(here, "main.ts"), "utf-8");
  // the wide filter keeps what shuts it and the depth it holds
  assert.ok(src.includes("const held = float(map.load(ivec2(px, py))).toVar(), open = step(ref, held), w = wx[i].mul(wy[j]);"));
  assert.ok(src.includes("shut.addAssign(float(1.0).sub(open).mul(w)); deep.addAssign(float(1.0).sub(open).mul(w).mul(held));"));
  assert.ok(src.includes("If(S1.w.greaterThan(0.0), () => {"), "only where a lens is told");
  // the fine edge: four texels, by how near each is, their depth biased by a texel's reach
  assert.ok(src.includes("const z1 = max(along.sub(texel.mul(slope).add(SHADOW.bias)), SHADOW.near);"));
  assert.ok(src.includes("const hard = mix(mix(tap(0, 0), tap(1, 0), ax), mix(tap(0, 1), tap(1, 1), ax), ay);"));
  // alongOf, penumbraOf and widenOf, in the shader's words
  assert.ok(src.includes("const before = float(SHADOW.near).div(float(1.0).sub(deep.div(max(shut, 1e-4)).mul((SHADOW.far - SHADOW.near) / SHADOW.far)));"));
  assert.ok(src.includes("const pen = S1.w.mul(max(along.sub(before), 0.0)).div(max(before, SHADOW.near));"));
  assert.ok(src.includes("const take = clamp(pen.sub(texel).div(texel.mul(stride.mul(3.0).sub(1.0))), 0.0, 1.0).mul(step(1e-4, shut));"), "none of the wide filter where nothing shuts it");
  assert.ok(src.includes("seen.assign(mix(hard, seen, take));") && src.includes("vis.assign(mix(float(1.0), seen, turned));"));
  // the maps tell the lens (or none), and step the wide filter for it
  assert.ok(src.includes("s.stride = strideOf(sum > 0 ? far / sum : 10, tan, s.stride, this.widen);"));
  assert.ok(src.includes("S1.set(s.strength * (1 - SHADOW.fill), k * SHADOW.size, s.stride, this.widen ? SHADOW.lens : 0);"));
  assert.ok(main.includes('if (shadows) shadows.widen = params.get("penumbra") !== "0";'));
  assert.equal(new ShadowMaps().widen, true, "on, unless asked not");
});

test("the band's shadows in the air, where the page asks for them: a lamp with a map lights a point of the haze only where its map holds nothing nearer; a froxel's stretch of a ray is looked up at three depths through it; the haze's pass asks it of a lamp with a map and no other; without `?hazeshadows=1` the haze's kernel is given no maps and is as it was", () => {
  // the looks along a stretch of a ray: the middles of three equal parts of it
  assert.equal(AIR.taps, 3);
  assert.deepEqual(airDepths(10, 13), [10.5, 11.5, 12.5]);
  assert.deepEqual(airDepths(4, 4), [4, 4, 4]);
  assert.deepEqual(airDepths(0, 6, 2), [1.5, 4.5]);
  for (const z of airDepths(20, 20.3)) assert.ok(z > 20 && z < 20.3, "inside the stretch, never at its ends");
  // lit or not: by what the map holds there
  const caster = 10, held = depthOf(caster);
  assert.ok(airLit(8, held), "the air before a caster is lit");
  assert.ok(!airLit(12, held) && !airLit(10.5, held), "the air behind it is not");
  assert.ok(airLit(caster + AIR.bias * 0.5, held) && !airLit(caster + AIR.bias * 2, held), "the air at the caster's own surface is lit: the look is taken a little nearer the lamp");
  assert.ok(airLit(60, 1) && airLit(0.1, 1), "nothing in the map there: lit, however far down the beam");
  assert.ok(AIR.bias > 0 && AIR.bias <= 0.1);
  // the shader's lines say the same: the stretch's three middles, the point's place in the map (as the surfaces'),
  // its depth less the bias against what the map holds, the mean by the slot's strength
  const src = fs.readFileSync(path.join(here, "shadows.ts"), "utf-8"), haze = fs.readFileSync(path.join(here, "volumetrics.ts"), "utf-8"), main = fs.readFileSync(path.join(here, "main.ts"), "utf-8");
  assert.ok(src.includes("const q = cam.add(D.mul(mix(lo, hi, (j + 0.5) / AIR.taps))).sub(L0.xyz);"));
  assert.ok(src.includes("const tx = dot(q, S0.xyz).div(along.mul(S0.w)).mul(0.5).add(0.5).mul(size);") && src.includes("const ty = float(0.5).sub(dot(q, up).div(along.mul(S0.w)).mul(0.5)).mul(size);"));
  assert.ok(src.includes("const ref = float(1.0).sub(float(SHADOW.near).div(max(along.sub(AIR.bias), SHADOW.near))).mul(SHADOW.far / (SHADOW.far - SHADOW.near));"));
  assert.ok(src.includes("open.addAssign(step(ref, map.load(ivec2(int(clamp(floor(tx), 0.0, size - 1).add(S1.y)), int(clamp(floor(ty), 0.0, size - 1))))));"), "a texel of the lamp's own columns of the strip");
  assert.ok(src.includes("return mix(float(1.0), open.mul(1 / AIR.taps), S1.x);"));
  // the haze's pass: only where the kernel was given the maps, only a lamp with a map, over the part of the slab in its cone
  assert.ok(haze.includes("const shadows = opts.shadows ?? null;"));
  assert.ok(haze.includes("if (shadows) If(L2.w.greaterThan(0.5), () => { seen.assign(airSeen(shadows, L0, L1, L2, u.camPos, D, lo, hi)); });"));
  assert.ok(haze.includes("S.addAssign(L2.xyz.mul(c.cone.mul(f).mul(atten).mul(hg).mul(seen)));"));
  assert.ok(!haze.includes("airShadows"), "no switch in the kernel: it is compiled with the looks or without them");
  // the page: asked for, or none (the kernel as it was)
  assert.ok(main.includes('crowd: CROWD.on, shadows: params.get("hazeshadows") === "1" ? shadows : null });'));
  // (the haze's file is whole UTF-8 text: one stray byte in a comment made tools refuse it)
  assert.doesNotThrow(() => new TextDecoder("utf-8", { fatal: true }).decode(fs.readFileSync(path.join(here, "volumetrics.ts"))));
});
