import test from "node:test";
import assert from "node:assert/strict";
import { LightBuffer } from "./lights.ts";
import fs from "node:fs";
import { SHINE, HOLD, heldLight, setHold, litByBeams, newRoom, roomGlow, shinyByBeams } from "./shine.ts";

/** A lamp in the buffer as a head writes it: its apex, tan(half angle), its aim, its radiance. */
function lamp(lights: LightBuffer, i: number, half: number, radiance: [number, number, number]): void {
  lights.data[i * 3].set(0, 8, 0, Math.tan((half * Math.PI) / 180));
  lights.data[i * 3 + 1].set(0, -1, 0, 0.5);
  lights.data[i * 3 + 2].set(radiance[0], radiance[1], radiance[2], 0);
}

test("the room's glow, as a shiny thing mirrors it: the lit lamps' power summed (radiance times solid angle), a share of it; its colour the lamps'; held under a ceiling however many lamps are lit; dark with none", () => {
  const lights = new LightBuffer(), room = newRoom();
  lights.countNode.value = 0;
  roomGlow(lights, room);
  assert.deepEqual(room.glow.value.toArray(), [0, 0, 0], "no lamp, no glow");
  // one white lamp of 20 degrees: its power is its radiance over its cone
  lamp(lights, 0, 10, [100, 100, 100]);
  lights.countNode.value = 1;
  roomGlow(lights, room);
  const power = 100 * 2 * Math.PI * (1 - Math.cos((10 * Math.PI) / 180)), raw = power * SHINE.glow;
  assert.ok(Math.abs(room.glow.value.x - raw / (1 + raw / SHINE.most)) < 1e-9, `a share of its power, eased toward the ceiling (${room.glow.value.x})`);
  assert.equal(room.glow.value.x, room.glow.value.y);
  // a wider lamp of the same radiance carries more power
  const narrow = room.glow.value.x;
  lamp(lights, 0, 25, [100, 100, 100]);
  roomGlow(lights, room);
  assert.ok(room.glow.value.x > narrow * 4, "a wider cone, more light in the room");
  // a red lamp and a blue one: the glow keeps their colours' balance
  lamp(lights, 0, 10, [300, 0, 0]); lamp(lights, 1, 10, [0, 0, 100]);
  lights.countNode.value = 2;
  roomGlow(lights, room);
  assert.ok(Math.abs(room.glow.value.x / room.glow.value.z - 3) < 1e-9 && room.glow.value.y === 0, "three parts red to one blue");
  // a room full of beams: under the ceiling
  for (let i = 0; i < 96; i++) lamp(lights, i, 5, [2000, 2000, 2000]);
  lights.countNode.value = 96;
  roomGlow(lights, room);
  assert.ok(room.glow.value.x < SHINE.most && room.glow.value.x > SHINE.most * 0.8, `held to the ceiling (${room.glow.value.x.toFixed(3)})`);
  // a lamp past the lit count is not counted
  lights.countNode.value = 1;
  roomGlow(lights, room);
  const one = room.glow.value.x;
  lamp(lights, 1, 5, [9000, 9000, 9000]);
  roomGlow(lights, room);
  assert.equal(room.glow.value.x, one);
});

test("the surfaces' light is made for a number, a colour and every kind of shiny surface (a lacquer, a metal with its tint, a lathed metal) without a GPU; a highlight is held to a width and a brightness", () => {
  const lights = new LightBuffer(), room = newRoom();
  const matte = litByBeams(lights), shiny = shinyByBeams(lights, room);
  assert.ok(matte(0.22)); assert.ok(matte(0.5) !== matte(0.5), "each surface its own node");
  for (const s of [{ albedo: [0.3, 0.03, 0.04] as [number, number, number], rough: 0.2 }, { albedo: [0.3, 0.3, 0.3] as [number, number, number], rough: 0.22, metal: 1, tint: [0.6, 0.6, 0.65] as [number, number, number] }, { albedo: [0.5, 0.4, 0.2] as [number, number, number], rough: 0.2, metal: 1, lathe: 0.5 }]) assert.ok(shiny(s));
  assert.ok(SHINE.rough >= 0.15 && SHINE.rough <= 0.3, "no highlight narrower than a thin rod can carry from frame to frame");
  assert.ok(SHINE.peak > 3 && SHINE.peak < 20, "a glint over white paper, under a flare");
  assert.equal(room.peak.value, SHINE.peak);
});

test("the deck a shiny thing mirrors from above is the deck the scene draws: its albedo over pi, seen by the rays that look down", () => {
  const scene = fs.readFileSync(new URL("./scene.ts", import.meta.url), "utf-8");
  const m = /floorMat\.emissiveNode = ambient \? shaded\(([0-9.]+)\)\.add\(ambient\(\1\)\) : shaded\(\1\);/.exec(scene);
  assert.ok(m && Math.abs(SHINE.deck - Number(m[1]) / Math.PI) < 1e-12, "the scene's own deck");
  assert.ok(SHINE.under[0] > SHINE.under[1] && SHINE.under[0] < 0.3 && SHINE.under[1] < 0, "from a little above level, all of it well below");
  const shine = fs.readFileSync(new URL("./shine.ts", import.meta.url), "utf-8");
  // the light on a level deck at the point (every lamp's, by how steeply it comes down), mirrored by the rays that look down
  assert.ok(shine.includes("if (floor) floor.addAssign(L2.xyz.mul(c.cone.mul(max(c.Ldir.y.negate(), 0.0)).div(c.d2.add(1.0))));"));
  assert.ok(shine.includes(".add(floor.mul(fr).mul(under.mul(SHINE.deck)))"));
  assert.ok(shine.includes("const floor: AnyNode = s.plain ? null : vec3(0).toVar();"), "a plain surface (cloth) mirrors nothing");
});
test("the band's light is held (the owner: \"when all the spots are on someone, i think there's a bit too much of a 'glow'\"): a summed light is taken whole up to the knee, less and less of what is over it, never the most; the shoulder leaves the knee with no corner; a follow spot alone is all but untouched and the whole rig on one player comes down to a little over one; the shader's sum is that; a room holds nothing until the show tells it to", () => {
  const { knee, most } = HOLD;
  assert.ok(knee > 3 && knee < 6.3 && most > knee + 1 && most < 10, `the knee under a follow spot's middle, the most a little over it (${knee}, ${most})`);
  // whole up to the knee
  for (let y = 0; y <= knee; y += 0.25) assert.equal(heldLight(y), y);
  // over it: rising still, less and less, under the most
  let last = knee, step = Infinity;
  for (let y = knee + 0.5; y <= 200; y += 0.5) {
    const v = heldLight(y);
    assert.ok(v > last && v < most && v < y, `rising, held, under the most at ${y}`);
    assert.ok(v - last < step + 1e-12, `less and less of it at ${y}`);
    step = v - last; last = v;
  }
  assert.ok(most - heldLight(1e6) < 1e-3, "the most is where it tends");
  // no corner at the knee: the slope just over it is the slope under it
  assert.ok(Math.abs((heldLight(knee + 1e-4) - knee) / 1e-4 - 1) < 1e-3);
  // a follow spot at its lead, on its beam's middle, full on a surface (6.3 on the singer's chest from the house's
  // first truss): nine tenths and more of it; the whole rig on her (21) comes down to under a follow spot and a quarter
  assert.ok(heldLight(6.3) / 6.3 > 0.9, `a follow spot alone: ${(heldLight(6.3) / 6.3).toFixed(3)} of it`);
  assert.ok(heldLight(21) < 6.3 * 1.25 && heldLight(21) > 6.3, `the whole rig: ${heldLight(21).toFixed(2)}`);
  assert.ok(heldLight(28) - heldLight(14) < 0.6, "twice the lamps over that is hardly more");
  // other numbers are other holds
  assert.equal(heldLight(3, 4, 6), 3);
  assert.ok(Math.abs(heldLight(8, 4, 6) - (4 + 4 / (1 + 4 / 2))) < 1e-12);

  // a room holds nothing until it is told to, and none again when told so
  const room = newRoom();
  assert.ok(room.hold.value.x > 1e8 && room.hold.value.y > room.hold.value.x, "no light reaches a new room's knee");
  setHold(room, true);
  assert.deepEqual([room.hold.value.x, room.hold.value.y], [knee, most]);
  setHold(room, true, 4, 3);
  assert.ok(room.hold.value.x === 4 && room.hold.value.y > 4, "a most under the knee is no most: just over it");
  setHold(room, false);
  assert.ok(room.hold.value.x > 1e8);

  // the surfaces: made with and without a hold, without a GPU
  const lights = new LightBuffer();
  assert.ok(litByBeams(lights, null, room)(0.5)); assert.ok(shinyByBeams(lights, room, null, true)({ albedo: [0.5, 0.2, 0.3], rough: 0.9, plain: true }));
  assert.ok(shinyByBeams(lights, room, null, true)({ albedo: [0.5, 0.2, 0.3], rough: 0.3 }));
  // the shader's sum is heldLight's, by the light's brightness, its colour kept; the matte light alone, after the
  // shadows' share; and who holds: the players and the rebuilt gear, in the show's room
  const here = (f: string) => fs.readFileSync(new URL(`./${f}`, import.meta.url), "utf-8");
  const shine = here("shine.ts");
  assert.ok(shine.includes("const y = dot(sum, vec3(...LUMA)), over = max(y.sub(hold.x), 0.0);"));
  assert.ok(shine.includes("return sum.mul(min(y, hold.x).add(over.div(over.div(hold.y.sub(hold.x)).add(1.0))).div(max(y, 1e-6)));"));
  assert.ok(shine.includes("const lit = room ? held(summed, room.hold) : summed;"), "a matte surface of the band's");
  assert.ok(/matte\.addAssign\(restMatte\.mul\(dim\)\);\n    if \(restGloss\) gloss\.addAssign\(restGloss\.mul\(dim\)\);\n  \}\n  if \(hold\) matte\.assign\(held\(matte, room\.hold\)\);\n  if \(s\.plain\)/.test(shine.replace(/\r\n/g, "\n")), "a shiny one's matte light, cloth's too, after the shadows' share");
  assert.ok(here("person-materials.ts").includes("const shiny = shinyByBeams(lights, room, shadows, true);"), "the players");
  assert.ok(here("prop-materials.ts").includes("const matte = litByBeams(lights, shadows, room), shiny = shinyByBeams(lights, room, shadows, true);"), "the gear");
  assert.ok(here("prop-materials.ts").includes("  const matte = litByBeams(lights, shadows);\n".replace("\n", "")) && !/stageMaterialsToday[^]*litByBeams\(lights, shadows, /.test(here("prop-materials.ts")), "the set as it was is as it was");
  assert.ok(here("scene.ts").includes("shinyByBeams(lights, ambient ? { glow: uniform(new Vector3()), peak: room.peak, hold: room.hold } : room) : null;"), "the room's steel is handed no hold of its own, and asks for none");
  const main = here("main.ts");
  assert.ok(main.includes('const hold = params.get("hold") !== "0";') && main.includes("setHold(shineRoom, hold);"), "the show's room holds, but for ?hold=0");
  for (const page of ["band-page.ts", "drummer-page.ts", "props-page.ts"]) assert.ok(!here(page).includes("setHold"), `${page} shows the band in its own plain lamps, whole`);
});
