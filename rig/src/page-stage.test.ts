// The show's real shadows on the pages that draw the show's objects outside the show (src/page-stage.ts: the band
// page, the drummer's page): a page's own lamps cast, all of them, at once; the pages hand the maps to every surface
// and draw them each frame before the picture.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Group, Color } from "three";
import { LightBuffer } from "./lights.ts";
import { newRoom } from "./shine.ts";
import { ShadowMaps, SHADOW } from "./shadows.ts";
import { writeLamps, pageLamps, castPage, STAGE_LAMPS, type Lamp } from "./page-stage.ts";

const here = path.dirname(fileURLToPath(import.meta.url));
type V3 = [number, number, number];
const BAND: V3 = [0, 1.6, -2.7];

/** A renderer that draws nothing and tells what it was asked (as src/shadows.test.ts's). */
function fakeRenderer() {
  const draws: unknown[] = [];
  let target: unknown = "the page's own";
  const r = { autoClear: true, setRenderTarget(t: unknown) { target = t; }, getRenderTarget() { return target as never; }, clear() { /* nothing */ }, render(_s: unknown, camera: unknown) { draws.push(camera); } };
  const scene = { overrideMaterial: null as unknown, background: new Color(0, 0, 0) as unknown, matrixWorldAutoUpdate: true, updateMatrixWorld() { /* nothing */ } };
  return { r, scene, draws, target: () => target };
}

test("a page's lamps as the shadows read them: the lamps the page wrote, every one of which may cast (the show's buffer counts the rig's own heads, and a page has no rig)", () => {
  const lights = new LightBuffer(), room = newRoom();
  writeLamps(lights, room, STAGE_LAMPS);
  const lamps = pageLamps(lights);
  assert.equal(lamps.data, lights.data, "the buffer's own rows");
  assert.deepEqual([lamps.count, lamps.lit], [STAGE_LAMPS.length, STAGE_LAMPS.length]);
  // (it follows the page's lamps, whatever the scene's rig would have counted)
  writeLamps(lights, room, STAGE_LAMPS.slice(0, 2));
  assert.deepEqual([lamps.count, lamps.lit], [2, 2]);
});

test("a page's shadows for a frame: all four of its lamps cast the band's, each in its own slot and marked beside its radiance, their maps drawn, for the page's camera; the page's renderer left as it was", () => {
  const lights = new LightBuffer(), room = newRoom();
  writeLamps(lights, room, STAGE_LAMPS);
  const lamps = pageLamps(lights), maps = new ShadowMaps();
  maps.cast({ root: new Group(), at: BAND, r: SHADOW.ball.player }, { r: SHADOW.ball.chest });
  const looks: unknown[][] = [], look = maps.look.bind(maps);
  maps.look = (...a: Parameters<typeof look>) => { looks.push(a); look(...a); };
  const { r, scene, draws, target } = fakeRenderer();
  castPage(maps, lamps, r, scene, [-7.5, 4.2, 8.5], [0, 1.3, -4.6], 40);
  assert.deepEqual(looks, [[[-7.5, 4.2, 8.5], [0, 1.3, -4.6], 40]], "the camera the shadows are for");
  const held = maps.slots.filter((s) => s.light >= 0);
  assert.deepEqual(held.map((s) => s.light).sort(), [0, 1, 2, 3], "every lamp of the page has a map");
  assert.ok(held.every((s) => s.strength === 1), "at full, at once");
  maps.slots.forEach((s, k) => { if (s.light >= 0) assert.equal(lights.data[s.light * 3 + 2].w, k + 1, "its slot beside its radiance, for the surfaces' lamp loop"); });
  assert.equal(draws.length, 4, "a map drawn a lamp");
  assert.deepEqual(new Set(draws), new Set(held.map((s) => s.camera)));
  assert.equal(target(), "the page's own");
  assert.equal(scene.overrideMaterial, null);
});

test("a page's lamps never change, so a map that changes hands does so at once: no fade to wait out in a still picture", () => {
  // seven lamps on the band, the maps' six slots: the dimmest waits; made the brightest, it has a slot and its
  // shadows whole in the same frame, and the one it took the slot from is gone
  const lamp = (k: number, e: number): Lamp => ({ pos: [-9 + k * 3, 12, 14], aim: BAND, half: 12, edge: 0.4, colour: [1, 1, 1], e });
  const es = [7, 6, 5, 4, 3, 2, 1.2];
  const lights = new LightBuffer(), room = newRoom(), maps = new ShadowMaps();
  writeLamps(lights, room, es.map((e, k) => lamp(k, e)));
  const lamps = pageLamps(lights);
  maps.cast({ root: new Group(), at: BAND, r: SHADOW.ball.player }, { r: SHADOW.ball.chest });
  const { r, scene } = fakeRenderer();
  castPage(maps, lamps, r, scene, [0, 3, 10], BAND, 40);
  assert.ok(!maps.slots.some((s) => s.light === 6) && maps.slots.every((s) => s.light >= 0), "the six brightest cast");
  writeLamps(lights, room, es.map((e, k) => lamp(k, k === 6 ? 30 : e)));
  castPage(maps, lamps, r, scene, [0, 3, 10], BAND, 40);
  const newcomer = maps.slots.find((s) => s.light === 6);
  assert.ok(newcomer && newcomer.strength === 1, "the lamp that now lights the band most has a slot, its shadows whole");
  assert.ok(!maps.slots.some((s) => s.light === 5), "and the dimmest of the six has left it");
  assert.ok(maps.slots.every((s) => s.light < 0 || (s.strength === 1 && !s.leaving)), "no slot mid-fade");
});

test("the pages' own wiring: the maps unless `&shadows=0`, handed to every surface (the floor, the objects as they were and rebuilt, the players), what casts as in the show, and the maps drawn each frame after the players are posed and before the picture; a capture poses and casts first", () => {
  const read = (f: string) => fs.readFileSync(path.join(here, f), "utf-8");
  const stage = read("page-stage.ts"), props = read("prop-materials.ts");
  assert.ok(stage.includes("mat.emissiveNode = litByBeams(lights, shadows)(vec3(c.r * shade, c.g * shade, c.b * shade));"), "a matte surface takes them");
  assert.ok(stage.includes("cache.set(key, (m = litMatte(lights, hex, rough, metal, shade, shadows)))"), "the players as they were");
  assert.match(props, /export function stageMaterialsToday\([^\n]*shadows: ShadowSource \| null = null\): StageMaterials \{\n  const matte = litByBeams\(lights, shadows\);/, "the objects as they were");
  for (const [name, page] of [["band", read("band-page.ts")], ["drummer", read("drummer-page.ts")]] as const) {
    assert.ok(page.includes('const shadows = params.get("shadows") !== "0" ? new ShadowMaps() : null, lamps = pageLamps(lights);'), `${name}: the switch`);
    assert.ok(page.includes("const setMats = stageMaterialsToday(lights, STAGE_SURFACES, shadows);"), name);
    assert.ok(page.includes("propMaterials(lights, room, tex, { shine: true, textures: true }, shadows"), name);
    assert.ok(page.includes("litBandMaterials(lights, setMats, 0.85, shadows)"), name);
    assert.ok((page.match(/litMatte\(lights, 0x[0-9a-f]{6}, [\d.]+, 0, 1, shadows\)/g) ?? []).length >= 2, `${name}: its floor and its wall`);
    assert.ok(!/litMatte\(lights, 0x[0-9a-f]{6}, [\d.]+\)/.test(page), `${name}: no surface of its own left out`);
    assert.ok(page.includes("castPage(shadows, lamps, renderer as never, scene as never, camera.position.toArray(), controls.target.toArray(), camera.fov)"), `${name}: for the page's camera`);
  }
  const band = read("band-page.ts"), drummer = read("drummer-page.ts");
  // the band's page: what casts, as the show's page has it (src/shadows.test.ts pins the show's)
  assert.ok(band.includes("peopleMade, shadows), personLook(role, c));"));
  assert.ok(band.includes("scene.add(still); shadows?.cast(stillCaster(still));"));
  assert.ok(band.includes("shadows?.cast(stillCaster(sd.group)); for (const p of sd.pieces) shadows?.targets.push({ at: p.at, r: SHADOW.ball.set, w: SHADOW.piece });"));
  assert.ok(band.includes("for (const s of bandRig.seats) shadows.cast({ root: s.group, at: () => where.get(s.role), r: SHADOW.ball.player }, { r: SHADOW.ball.chest });"));
  assert.ok(band.includes("if (bandRig.drummer && drums) shadows.cast({ root: bandRig.drummer.group, at: [drums.at[0], drums.at[1] + 0.8, drums.at[2] + 0.4], r: SHADOW.ball.kit }, { r: SHADOW.ball.chest * 2 });"));
  assert.ok(band.includes("const pose = (t: number): void => { bandRig.update(t); if (shadows) { bandRig.where(where); castPage("), "posed, then where each player stands, then the maps");
  assert.match(band, /\n  pose\(t\);\n(?:(?!picture\.render)[\s\S])*\n  picture\.render\(\);/, "each frame, before the picture");
  assert.ok(band.includes("shot: async (name: string) => { pose(now()); picture.render();"));
  // the drummer's page: the kit and the drummer cast
  assert.ok(drummer.includes("new Map(), shadows), personLook(\"drums\", ch))"));
  assert.ok(drummer.includes("shadows.cast({ root: kit.group, at: mid, r: SHADOW.ball.kit }, { r: SHADOW.ball.chest * 2 });") && drummer.includes("shadows.cast({ root: figure.group, at: mid, r: SHADOW.ball.kit });"));
  assert.match(drummer, /\n  draw\(pose, [^\n]*\n(?:(?!picture\.render)[\s\S])*\n  cast\(\);\n  picture\.render\(\);/, "each frame, the drummer posed, then the maps, then the picture");
  assert.match(drummer, /shot: async \(name: string\) => \{ const t = now\(\); draw\([^;]*; cast\(\); picture\.render\(\);/);
});
