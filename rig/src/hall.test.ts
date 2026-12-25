// The hall round the rig (src/hall.ts): laid out from the house scene's own pieces (a rigging beam over every line
// the rig hangs from, a hoist's chain between a long truss's hangs, a foot under every standing leg, the covers on
// wires), built as one mesh with each part's albedo on its vertices, and kept to the shell: clear of every fixture,
// every camera and the air between them.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadScene, validateScene, SceneError, type Piece } from "./scene-loader.ts";
import { Vector3 } from "three";
import { HALL, CLUB, HALL_SOLIDS, hallPlan, hallBox, buildHall, hallSolids, type HallPiece } from "./hall.ts";
import { HEADS, emitterPos, cameraPlace } from "./rig.ts";
import { ROD } from "./band-solids.ts";
import { ZONES, zoneOf, sheenOf } from "./room-light.ts";

const here = path.dirname(fileURLToPath(import.meta.url));
const raw = () => JSON.parse(fs.readFileSync(path.join(here, "..", "scenes", "house.json"), "utf-8"));
const scene = loadScene(raw(), "house");
const hall = scene.pieces.find((p): p is HallPiece => p.type === "hall")!;
const plan = hallPlan(hall, scene.pieces, scene.stage.floorY);
const built = buildHall(plan);
/** the hall as it was until 2026-11-20: a shed, with its concrete dado, its rails and its catwalk */
const shed = buildHall(plan, false);
const trusses = scene.pieces.filter((p): p is Extract<Piece, { type: "truss" }> => p.type === "truss");
type Box = [number[], number[]];
const inside = (b: Box, p: number[], grow = 0) => [0, 1, 2].every((k) => p[k] >= b[0][k] - grow && p[k] <= b[1][k] + grow);
/** (a mesh's numbers are single precision: equal to a hundredth of a millimetre) */
const EPS = 1e-5;
const near = (a: number, b: number, eps = EPS) => Math.abs(a - b) <= eps;

test("the house's hall: a scene's piece, its walls outside the floor and the crowd, its steel where the house trusses' hangs end; a scene takes one hall, of a size", () => {
  assert.ok(hall, "the house has a hall");
  const floor = scene.pieces.find((p): p is Extract<Piece, { type: "floor" }> => p.type === "floor")!, crowd = scene.pieces.find((p): p is Extract<Piece, { type: "crowd" }> => p.type === "crowd")!;
  const [cx, cz] = floor.centre ?? [0, 0];
  assert.ok(hall.halfWidth >= cx + floor.size[0] / 2 && hall.from <= cz - floor.size[1] / 2 && hall.to >= cz + floor.size[1] / 2, "the walls stand at the floor's edge or outside it");
  assert.ok(hall.halfWidth > crowd.halfWidth + 1 && hall.to > crowd.to + 1, "and clear of the crowd");
  const tops = trusses.filter((t) => t.axis === "y").map((t) => t.at[1] + t.length / 2);
  assert.equal(Math.max(...tops), scene.stage.floorY + hall.height, "the steel's underside is where the highest hang ends");
  const rejects = (edit: (s: ReturnType<typeof raw>) => void, ...snippets: string[]) => {
    const s = raw(); edit(s);
    assert.throws(() => validateScene(s, "house"), (e: unknown) => { assert.ok(e instanceof SceneError); for (const x of snippets) assert.ok(e.message.includes(x), `${e.message} should mention ${x}`); return true; });
  };
  const at = raw().pieces.findIndex((p: Piece) => p.type === "hall");
  rejects((s) => { s.pieces[at].halfWidth = 0; }, `pieces[${at}] (hall).halfWidth`, "positive");
  rejects((s) => { s.pieces[at].to = s.pieces[at].from; }, `pieces[${at}] (hall).to`, "deeper");
  rejects((s) => { s.pieces[at].height = -1; }, `pieces[${at}] (hall).height`, "positive");
  rejects((s) => { s.pieces[at].roof = 20; }, `pieces[${at}] (hall)`, 'unknown field "roof"');
  rejects((s) => { delete s.pieces[at].height; }, `pieces[${at}] (hall).height`, "number");
  rejects((s) => { s.pieces.push({ ...s.pieces[at] }); }, "pieces", "more than one hall");
  // a scene without one is as it was: the other scenes have none
  for (const f of ["default", "club", "showcase"]) assert.ok(!JSON.parse(fs.readFileSync(path.join(here, "..", "scenes", `${f}.json`), "utf-8")).pieces.some((p: Piece) => p.type === "hall"), `${f} stands in no hall`);
  loadScene(raw(), "house");
});

test("the hall laid out round the rig: a rigging beam's line over every hang and every hoist, hoists between a long truss's hangs, a foot under every leg that stands on the floor, the covers' wires, girders along the hall on columns, doors on the house's side", () => {
  const rigY = scene.stage.floorY + hall.height;
  assert.equal(plan.rigY, rigY);
  // the hangs: the six uprights that reach the steel, each on a line
  const hung = trusses.filter((t) => t.axis === "y" && near(t.at[1] + t.length / 2, rigY, HALL.near));
  assert.equal(hung.length, 6); assert.equal(plan.hangs.length, 6);
  for (const h of plan.hangs) assert.ok(plan.lines.some((x) => near(x, h.x)), `a line over the hang at x ${h.x}`);
  assert.deepEqual(plan.lines, [-16, -8, 0, 8, 16], "the lines: the hangs' and the hoists'");
  // the hoists: three to each house truss (32 m between its hangs), at the span's quarters, their chains from the truss's top
  assert.equal(plan.chains.length, 9);
  for (const z of [13, 26, 35]) {
    const mine = plan.chains.filter((c) => c.z === z), t = trusses.find((q) => q.axis === "x" && q.at[2] === z)!;
    assert.deepEqual(mine.map((c) => c.x), [-8, 0, 8], `the truss at z ${z}`);
    assert.ok(mine.every((c) => near(c.from, t.at[1] + (t.size ?? 0.5) / 2)), "from the truss's top");
  }
  // (a truss that stands on legs, or hangs from nothing, gets none)
  assert.ok(plan.chains.every((c) => [13, 26, 35].includes(c.z)));
  // the feet: the portal's legs, the upstage legs, the FOH structure's
  const standing = trusses.filter((t) => t.axis === "y" && near(t.at[1] - t.length / 2, scene.stage.floorY, HALL.near));
  assert.equal(standing.length, 6);
  assert.deepEqual(plan.feet.map((f) => [f.x, f.z]).sort(), standing.map((t) => [t.at[0], t.at[2]]).sort());
  // the covers: a wire at every line across each, from its upper edge
  const panels = scene.pieces.filter((p): p is Extract<Piece, { type: "panel" }> => p.type === "panel");
  assert.equal(plan.wires.length, panels.length * 5);
  for (const p of panels) {
    const tilt = ((p.tilt ?? 0) * Math.PI) / 180, top = p.at[1] + (p.height / 2) * Math.cos(tilt), z = p.at[2] - (p.height / 2) * Math.sin(tilt);
    assert.ok(plan.wires.filter((w) => near(w.z, z) && near(w.from, top)).length === 5 && top < rigY, `the cover at z ${p.at[2]}: its upper edge at ${top.toFixed(2)} m, ${z.toFixed(2)}`);
  }
  // the girders: even bays of about HALL.bay, the end ones in the end walls; a column under each end
  const gaps = plan.girders.slice(1).map((z, i) => z - plan.girders[i]);
  assert.ok(gaps.every((g) => g > HALL.bay * 0.8 && g < HALL.bay * 1.2), `bays of ${gaps.map((g) => g.toFixed(2)).join(", ")}`);
  assert.ok(near(plan.girders[0], hall.from + HALL.column / 2) && near(plan.girders[plan.girders.length - 1], hall.to - HALL.column / 2));
  assert.equal(plan.columns.length, plan.girders.length * 2);
  assert.ok(plan.columns.every(([x, z]) => near(Math.abs(x), hall.halfWidth - HALL.column / 2) && plan.girders.includes(z)));
  // the steel over the rigging beams, the deck over the steel; the room's light's box is the hall to its deck
  assert.ok(near(plan.girderY[0], rigY + HALL.beam) && near(plan.girderY[1] - plan.girderY[0], HALL.depth) && near(plan.deckY, plan.girderY[1] + HALL.deck));
  const b = hallBox(hall, scene.stage.floorY, { halfW: 22, zFrom: 4, zTo: 41 });
  assert.deepEqual([b.halfW, b.zFrom, b.zTo, b.floorY, b.roofY, b.crowd], [hall.halfWidth, hall.from, hall.to, scene.stage.floorY, plan.deckY, { halfW: 22, zFrom: 4, zTo: 41 }]);
  assert.equal(hallBox(hall, 0).crowd, null);
  // the doors: pairs on the side walls, none beside the stage; two in the back wall
  const lip = scene.pieces.find((p): p is Extract<Piece, { type: "lip" }> => p.type === "lip")!;
  const side = plan.doors.filter((d) => d.wall !== 0), back = plan.doors.filter((d) => d.wall === 0);
  assert.ok(side.length >= 4 && side.length % 2 === 0 && side.every((d) => d.at > lip.z + 3 && side.some((o) => o.wall === -d.wall && o.at === d.at)), "the side doors, each with its fellow across the hall");
  // (in every other bay, from the first bay clear of the stage)
  const mids = plan.girders.slice(1).map((z, i) => (z + plan.girders[i]) / 2).filter((z) => z >= lip.z + 3);
  assert.deepEqual(side.filter((d) => d.wall === 1).map((d) => d.at), mids.filter((_, i) => i % 2 === 0));
  assert.deepEqual(back.map((d) => d.at), [-hall.halfWidth / 2, hall.halfWidth / 2]);
  // a cover narrower than the lines' spread takes only the wires that cross it; one over the steel none
  const narrow = hallPlan(hall, [...scene.pieces.filter((p) => p.type !== "panel"), { type: "panel", at: [0, 15, 20], width: 10, height: 1, tilt: 0 }, { type: "panel", at: [0, 19, 20], width: 40, height: 1, tilt: 0 }], scene.stage.floorY);
  assert.deepEqual(narrow.wires.map((w) => [w.x, w.from]), [[0, 15.5]]);
  // two hung trusses, each with its own hangs: a truss's hoists go by its own hangs alone
  const up = (x: number, z: number): Piece => ({ type: "truss", axis: "y", length: 4, at: [x, 16, z], size: 0.35 });
  const two = hallPlan(hall, [{ type: "truss", axis: "x", length: 40, at: [0, 14, 10] }, up(-6, 10), up(6, 10), { type: "truss", axis: "x", length: 40, at: [0, 14, 20] }, up(-16, 20), up(16, 20), { type: "truss", axis: "x", length: 40, at: [0, 14, 30] }], scene.stage.floorY);
  assert.deepEqual(two.chains.map((c) => [c.x, c.z]), [[0, 10], [-8, 20], [0, 20], [8, 20]], "12 m between hangs: a hoist at its middle; 32 m: three; a truss with no hang: none");
  assert.deepEqual(two.lines, [-16, -8, -6, 0, 6, 8, 16]);
  // a scene with no rig hung: no beam, no chain, no wire; still a roof
  const bare = hallPlan(hall, scene.pieces.filter((p) => p.type !== "truss" && p.type !== "panel"), 0);
  assert.deepEqual([bare.lines, bare.hangs, bare.chains, bare.wires, bare.feet], [[], [], [], [], []]);
  assert.ok(bare.girders.length === plan.girders.length);
});

test("the hall as built: every hang ends on a rigging beam and every chain and wire runs up to one, the beams under the girders, each leg on a plate wider than itself, the columns from the floor to the girders, the girders from wall to wall", () => {
  const P = built.parts, rigY = plan.rigY, floorY = plan.floorY;
  const beams = P.beam, lowest = (x: number) => beams.filter((b) => near((b[0][0] + b[1][0]) / 2, x)).reduce((m, b) => Math.min(m, b[0][1]), Infinity);
  assert.equal(beams.length, plan.lines.length * 3, "an I section: two flanges and a web a line");
  for (const h of plan.hangs) {
    const under = beams.find((b) => inside(b, [h.x, rigY + HALL.plate / 2, h.z]));
    assert.ok(under && near(lowest(h.x), rigY), `the hang at ${h.x}, ${h.z} ends on a beam's underside`);
  }
  assert.ok(beams.every((b) => b[0][1] >= rigY - EPS && b[1][1] <= plan.girderY[0] + EPS && near(b[0][2], plan.zFrom) && near(b[1][2], plan.zTo)), "the beams run the hall's length between the rig and the girders");
  assert.equal(P.chain.length, plan.chains.length); assert.equal(P.hoist.length, plan.chains.length); assert.equal(P.wire.length, plan.wires.length);
  plan.chains.forEach((c, i) => {
    const ch = P.chain[i], ho = P.hoist[i];
    assert.ok(near(ch[0][1], c.from) && near(ch[1][1], rigY) && inside(ch, [c.x, (c.from + rigY) / 2, c.z]) && plan.lines.includes(c.x), "a chain from the truss's top to a beam");
    assert.ok(ho[0][1] > c.from && ho[1][1] < rigY && inside(ho, [c.x, c.from + HALL.over + HALL.hoist[1] / 2, c.z]), "its hoist on it, over the truss");
  });
  plan.wires.forEach((w, i) => assert.ok(near(P.wire[i][0][1], w.from) && near(P.wire[i][1][1], rigY) && plan.lines.includes(w.x)));
  // the feet: a plate on the floor and a collar round the leg
  assert.equal(P.foot.length, plan.feet.length * 2);
  plan.feet.forEach((f, i) => {
    const plate = P.foot[i * 2], collar = P.foot[i * 2 + 1];
    assert.ok(near(plate[0][1], floorY) && plate[1][0] - plate[0][0] > f.size + 0.3 && inside(plate, [f.x, floorY + 0.01, f.z]), "a plate on the floor, wider than the leg");
    assert.ok(near(collar[0][1], plate[1][1]) && collar[1][0] - collar[0][0] > f.size && collar[1][0] - collar[0][0] < plate[1][0] - plate[0][0], "a collar on it, round the leg");
  });
  // the columns and the girders
  assert.equal(P.column.length, plan.columns.length);
  assert.ok(P.column.every((c) => near(c[0][1], floorY) && near(c[1][1], plan.girderY[0])), "floor to girder");
  assert.equal(P.girder.length, plan.girders.length * 2);
  assert.ok(P.girder.every((g) => near(g[0][0], -plan.halfW) && near(g[1][0], plan.halfW) && g[0][1] >= plan.girderY[0] - EPS && g[1][1] <= plan.girderY[1] + EPS), "wall to wall, between the girder's own heights");
  assert.ok(P.web.every((w) => w[0][1] >= plan.girderY[0] - EPS && w[1][1] <= plan.girderY[1] + EPS && w[0][0] >= -plan.halfW && w[1][0] <= plan.halfW), "the webs within their girder");
  const panels = Math.round((plan.halfW * 2) / HALL.panel);
  assert.equal(P.web.length, plan.girders.length * (panels + panels - 1), "a diagonal a panel and an upright between panels");
  // the deck over everything, the purlins under it
  assert.ok(near(P.deck[0][0][1], plan.deckY) && P.purlin.every((p) => p[0][1] >= plan.girderY[1] - EPS && p[1][1] <= plan.deckY + EPS));
  assert.equal(P.purlin.length, HALL.purlins);
});

test("the shed (the hall as it was: `club` false) keeps to its shell: its walls, gantry and doors within a metre and a half of a wall, its roof over the rigging steel's underside, its ducts high in the corners; no fixture and no camera inside any part of it, and none within a metre of a wall or the steel", () => {
  const S = HALL.shell, { halfW, zFrom, zTo, rigY } = plan;
  const roof = (b: Box) => b[0][1] >= rigY - EPS;
  const byWall = (b: Box) => (b[0][0] >= halfW - S.wall - EPS || b[1][0] <= -halfW + S.wall + EPS || b[0][2] >= zTo - S.wall - EPS || b[1][2] <= zFrom + S.wall + EPS);
  const corner = (b: Box) => (b[0][0] >= halfW - S.duct || b[1][0] <= -halfW + S.duct) && b[0][1] >= rigY - S.high;
  const rig = ["chain", "hoist", "wire", "foot"];
  for (const [name, boxes] of Object.entries(shed.parts)) {
    if (rig.includes(name)) continue;
    for (const b of boxes) {
      assert.ok(roof(b) || byWall(b) || ((name === "duct" || name === "hanger") && corner(b)), `${name} in the shell: ${b[0].map((v) => v.toFixed(2))} to ${b[1].map((v) => v.toFixed(2))}`);
      assert.ok(b[0][0] >= -halfW - EPS && b[1][0] <= halfW + EPS && b[0][2] >= zFrom - EPS && b[1][2] <= zTo + EPS && b[0][1] >= plan.floorY - EPS && b[1][1] <= plan.deckY + EPS, `${name} inside the hall`);
    }
  }
  // the rig's own parts: thin, and at the rig (a chain over its truss, a foot under its leg)
  for (const b of [...shed.parts.chain, ...shed.parts.wire]) assert.ok(b[1][0] - b[0][0] < 0.05 && b[1][2] - b[0][2] < 0.05);
  // every fixture: inside the hall and outside every part of it (the hoists and chains too), with room round it
  const all = Object.entries(shed.parts).filter(([name]) => name !== "wall" && name !== "deck").flatMap(([name, boxes]) => boxes.map((b) => ({ name, b })));
  assert.ok(HEADS.length > 100, "the house's rig is loaded");
  for (const h of HEADS) {
    assert.ok(Math.abs(h.pos[0]) < halfW - 0.5 && h.pos[2] > zFrom + 1 && h.pos[2] < zTo - 1 && h.pos[1] < rigY, `the head at ${h.pos} is in the hall`);
    for (const { name, b } of all) assert.ok(!inside(b, h.pos as number[], 0.15), `the head at ${h.pos} is clear of the hall's ${name}`);
  }
  // every camera: a metre and more from the walls and the steel, and outside every part
  for (const [name, cam] of Object.entries(scene.cameras)) {
    const p = cam.pos;
    assert.ok(Math.abs(p[0]) <= halfW - 1 && p[2] >= zFrom + 1 && p[2] <= zTo - 1 && p[1] <= rigY - 1, `the ${name} camera at ${p} is inside the hall with room`);
    for (const { name: part, b } of all) assert.ok(!inside(b, p, 0.5), `the ${name} camera is clear of the hall's ${part}`);
  }
  // the gantry over the heads of anyone standing, under the ducts; the ducts clear of the house trusses' ends and the covers
  const G = shed.parts.gantry;
  assert.ok(G.every((b) => b[0][1] > plan.floorY + 8) && shed.parts.duct.every((b) => b[0][1] > Math.max(...G.map((g) => g[1][1])) + 2));
  const reach = Math.max(...trusses.filter((t) => t.axis === "x").map((t) => Math.abs(t.at[0]) + t.length / 2));
  assert.ok(shed.parts.duct.every((b) => Math.min(Math.abs(b[0][0]), Math.abs(b[1][0])) > reach + 0.5), `the ducts outside the trusses' ends (${reach} m)`);
});

test("the shed's mesh: one geometry with each part's albedo on its vertices and the surface it is part of (the roof, a side wall, the back wall; none for a foot), its walls facing in and its deck down; the wall behind the stage and its drape a mesh of their own, unlit, the drape folded and facing the house; the doors' signs a third, one a door, before the wall", () => {
  const g = shed.hall, pos = g.getAttribute("position"), nrm = g.getAttribute("normal"), alb = g.getAttribute("albedo"), zone = g.getAttribute("zone");
  // (no gloss anywhere in the shed, and nothing lit from within but the doors' signs)
  const gl = g.getAttribute("gloss");
  assert.ok(gl && gl.count === pos.count && Array.from(gl.array).every((v) => v === 0) && shed.glow === null);
  for (const name of ["balcony", "front", "panel", "bar", "counter", "mix", "barrier"]) assert.ok(!shed.parts[name], `no ${name} in the shed`);
  assert.ok(pos && nrm && alb && zone && alb.itemSize === 1 && alb.count === pos.count && zone.itemSize === 1 && zone.count === pos.count && g.index, "position, normal, albedo and zone a vertex, indexed");
  assert.ok(!g.getAttribute("uv"));
  const known = new Set(Object.values(HALL.albedo).map((a) => Math.fround(a)));
  for (let i = 0; i < alb.count; i++) assert.ok(known.has(alb.getX(i)), `an albedo of the hall's: ${alb.getX(i)}`);
  assert.ok(Math.max(...Object.values(HALL.albedo)) <= 0.3 && HALL.albedo.drape < HALL.albedo.wall && HALL.albedo.deck < HALL.albedo.concrete, "dark paint; the drape the darkest, the roof darker than the walls' foot");
  assert.ok(shed.triangles > 4000 && shed.triangles < 30000, `${shed.triangles} triangles`);
  assert.equal(shed.triangles, (g.index!.count + shed.dark.index!.count + shed.signs.index!.count) / 3);
  // the three walls the house sees: the first twelve vertices, each plane facing into the room and of its own surface
  const want = [[1, 0, 0], [-1, 0, 0], [0, 0, -1]];
  for (let w = 0; w < 3; w++) for (let k = 0; k < 4; k++) {
    const i = w * 4 + k;
    assert.ok(near(nrm.getX(i), want[w][0]) && near(nrm.getY(i), want[w][1]) && near(nrm.getZ(i), want[w][2]), `wall ${w} faces in`);
    assert.equal(zone.getX(i), zoneOf({ x: want[w][0], y: want[w][1], z: want[w][2] }), `wall ${w} is its own surface`);
  }
  assert.ok(shed.parts.wall.length === 4 && shed.parts.wall.every((b) => near(b[0][1], plan.floorY) && near(b[1][1], plan.deckY)), "from the floor to the deck");
  // every vertex's surface: the roof's parts over the trusses, a side's by its wall, the back's by the back wall; a foot's none
  const S = HALL.shell, seen = new Set<number>();
  for (let i = 0; i < pos.count; i++) {
    const z = zone.getX(i), x = pos.getX(i), y = pos.getY(i), zz = pos.getZ(i);
    seen.add(z);
    if (z === 0) assert.ok(y > plan.floorY + 12, `a roof part at ${y.toFixed(2)} m`);
    else if (z === 1) assert.ok(x <= -plan.halfW + S.wall + EPS);
    else if (z === 2) assert.ok(x >= plan.halfW - S.wall - EPS);
    else if (z === 3) assert.ok(zz >= plan.zTo - S.wall - EPS);
    else { assert.equal(z, ZONES); assert.ok(y < plan.floorY + 0.5, "a foot"); }
  }
  assert.deepEqual([...seen].sort(), [0, 1, 2, 3, ZONES]);
  // the deck's vertices face down, and are the roof's
  let down = 0;
  for (let i = 0; i < pos.count; i++) if (near(pos.getY(i), plan.deckY) && alb.getX(i) === Math.fround(HALL.albedo.deck)) { assert.ok(near(nrm.getY(i), -1) && zone.getX(i) === 0); down++; }
  assert.equal(down, 4);
  // the unlit mesh: the wall behind the stage, facing the house, and the drape before it: floor to under the steel, folded (its normals turn)
  const d = shed.dark, dp = d.getAttribute("position"), dn = d.getAttribute("normal"), da = d.getAttribute("albedo");
  for (let k = 0; k < 4; k++) assert.ok(near(dp.getZ(k), plan.zFrom) && near(dn.getZ(k), 1), "the wall behind the stage");
  const cloth = shed.parts.drape[1];
  assert.ok(cloth[0][2] > plan.zFrom && cloth[1][2] < plan.zFrom + 1 && cloth[0][1] < plan.floorY + 0.1 && cloth[1][1] > plan.rigY - 1 && cloth[1][1] < plan.rigY && cloth[1][0] - cloth[0][0] > plan.halfW * 2 - 2);
  let lo = 1, hi = -1, n = 0;
  for (let i = 0; i < dp.count; i++) if (da.getX(i) === Math.fround(HALL.albedo.drape)) { n++; assert.ok(dn.getZ(i) > 0.3, "the cloth faces the house"); lo = Math.min(lo, dn.getX(i)); hi = Math.max(hi, dn.getX(i)); }
  assert.ok(n > 500 && lo < -0.3 && hi > 0.3, `${n} vertices of cloth, its folds turning ${lo.toFixed(2)} to ${hi.toFixed(2)}`);
  for (let i = 0; i < alb.count; i++) assert.notEqual(alb.getX(i), Math.fround(HALL.albedo.drape), "no cloth in the lit mesh");
  // the signs
  shed.signs.computeBoundingBox();
  assert.equal(shed.signs.index!.count / 36, plan.doors.length, "a sign a door");
  const sb = shed.signs.boundingBox!;
  assert.ok(sb.min.y > plan.floorY + HALL.door[1] && sb.max.y < plan.floorY + HALL.dado && sb.max.x < plan.halfW && sb.min.x > -plan.halfW && sb.max.z < plan.zTo, "over the doors, on the dado, inside the walls");
  assert.ok(HALL.signLight[1] > HALL.signLight[0] * 3 && HALL.signLight[1] < 1, "green, and no brighter than a dim sign");
  // the doors: a frame and two leaves each
  assert.equal(shed.parts.door.length, plan.doors.length * 3);
});

// ---- the hall as a club (the owner, 2026-11-20: "i'm thinking a big club venue so we don't have to have the arena
// seating and stuff on the sides? but we should still block out a reasonable club layout so it shows in other shots.
// black/dark walls that are only slightly reflective, etc.")

const crowd = scene.pieces.find((p): p is Extract<Piece, { type: "crowd" }> => p.type === "crowd")!, lip = scene.pieces.find((p): p is Extract<Piece, { type: "lip" }> => p.type === "lip")!;
const B = CLUB.balcony, deckY = () => plan.floorY + B.y;
const boxes = (name: string): Box[] => built.parts[name] ?? [];

test("the club is laid out round the stage and the crowd: the plan carries the stage's lip and the crowd's floor; it has no dado, no rails and no catwalk; the roof, the rigging, the columns and the doors are the shed's", () => {
  assert.equal(plan.stage, lip.z);
  assert.deepEqual(plan.crowd, { halfW: crowd.halfWidth, zFrom: crowd.from, zTo: crowd.to });
  assert.equal(hallPlan(hall, scene.pieces.filter((p) => p.type !== "crowd"), scene.stage.floorY).crowd, null);
  for (const name of ["dado", "rail", "gantry", "handrail"]) { assert.ok(!built.parts[name], `no ${name} in the club`); assert.ok(shed.parts[name].length > 0, `the shed's ${name}`); }
  for (const name of ["deck", "column", "girder", "web", "purlin", "beam", "chain", "hoist", "wire", "foot", "duct", "hanger", "drape"]) assert.deepEqual(built.parts[name], shed.parts[name], `the ${name} as the shed's`);
  assert.equal(built.parts.door.length, shed.parts.door.length);
  for (const name of ["balcony", "front", "toprail", "bracket", "panel", "bar", "shelf", "bottle", "counter", "mix", "barrier", "barlight", "desklight", "aislelight"]) assert.ok(boxes(name).length > 0, `the club's ${name}`);
  assert.ok(built.triangles > shed.triangles && built.triangles < 40000, `${built.triangles} triangles (the shed ${shed.triangles})`);
  assert.equal(built.triangles, (built.hall.index!.count + built.dark.index!.count + built.signs.index!.count + built.glow!.index!.count) / 3);
});

test("the balcony: a storey up round the two sides and the back, clear over the crowd's heads; a side's from a little past the stage's lip to the back wall, the back's between the sides'; a solid front with a rail on it, the sides' fronts ending where the back's begins; brackets under it at the wall's columns; small lights along its face", () => {
  const { halfW, zTo, floorY } = plan, y = deckY(), z0 = plan.stage + B.from;
  const slabs = boxes("balcony");
  assert.equal(slabs.length, 3);
  for (const b of slabs) assert.ok(near(b[1][1], y) && near(b[0][1], y - B.slab), "the deck's top a storey up, its slab under it");
  assert.ok(y - B.slab > floorY + crowd.height + 1.2 && y < floorY + 5, `clear over the crowd (${(y - B.slab - crowd.height).toFixed(2)} m over their heads)`);
  const [left, right, back] = slabs;
  assert.ok(near(left[0][0], -halfW) && near(left[1][0], -halfW + B.side) && near(right[1][0], halfW) && near(right[0][0], halfW - B.side), "the sides' from their walls");
  for (const b of [left, right]) assert.ok(near(b[0][2], z0) && near(b[1][2], zTo), "from past the stage's lip to the back wall");
  assert.ok(z0 > lip.z + 1 && z0 < crowd.from + 2, "not beside the stage");
  assert.ok(near(back[1][2], zTo) && near(back[0][2], zTo - B.back) && near(back[0][0], -halfW + B.side) && near(back[1][0], halfW - B.side), "the back's between the sides'");
  // the fronts: on the slabs' edges to the room, from under the slab to a rail's height over the deck
  const fronts = boxes("front"), rails = boxes("toprail");
  // (a side's front along the hall, its end toward the stage in two either side of the stairs' opening; the back's)
  assert.equal(fronts.length, 7); assert.equal(rails.length, 7);
  for (const b of fronts) assert.ok(near(b[0][1], y - B.slab) && near(b[1][1], y + B.front), "from the slab's underside to a rail's height");
  assert.ok(B.front >= 1 && B.front <= 1.2);
  for (const s of [-1, 1]) {
    const along = fronts.find((b) => b[1][2] - b[0][2] > 10 && Math.sign(b[0][0]) === s)!, ends = fronts.filter((b) => b[1][2] - b[0][2] < 1 && b[1][0] - b[0][0] < 3 && Math.sign(b[0][0] + b[1][0]) === s);
    assert.ok(along && ends.length === 2, "a side's front along the hall and its end toward the stage, in two");
    assert.ok(near(Math.min(Math.abs(along[0][0]), Math.abs(along[1][0])), halfW - B.side) && near(along[0][2], z0) && near(along[1][2], zTo - B.back), "along the slab's edge, to where the back's begins");
    // the end from the side's front to the wall, but for the stairs' opening
    const xs = ends.flatMap((b) => [Math.abs(b[0][0]), Math.abs(b[1][0])]).sort((a, b) => a - b);
    assert.ok(ends.every((b) => near(b[0][2], z0)) && near(xs[0], halfW - B.side) && near(xs[3], halfW) && near(xs[1], halfW - B.stair.off - B.stair.wide) && near(xs[2], halfW - B.stair.off), `the end, open from ${xs[1].toFixed(2)} to ${xs[2].toFixed(2)}`);
  }
  const across = fronts.find((b) => b[1][0] - b[0][0] > 20)!;
  assert.ok(near(across[0][2], zTo - B.back) && across[0][0] <= -halfW + B.side && across[1][0] >= halfW - B.side, "the back's front between the sides', closing the corner");
  for (const r of rails) assert.ok(r[0][1] >= y + B.front - EPS && r[1][1] <= y + B.front + B.rail + EPS, "a rail on the front's top");
  // brackets: under the slab, at the wall's columns (a girder's line) on the sides
  const brackets = boxes("bracket");
  assert.ok(brackets.length >= 8);
  for (const b of brackets) {
    assert.ok(b[1][1] <= y - B.slab + CLUB.bracket.t && b[0][1] >= y - B.slab - CLUB.bracket.down - CLUB.bracket.t, "under the slab");
    const side = b[1][2] - b[0][2] < 1;
    if (side) assert.ok(plan.girders.some((z) => near((b[0][2] + b[1][2]) / 2, z, 1e-3)), "at a column");
  }
  // the small lights: on the fronts' faces to the room, a step apart, over the deck
  const lights = boxes("aislelight");
  assert.ok(lights.length > 60, `${lights.length} small lights`);
  for (const b of lights) {
    assert.ok(b[0][1] > y && b[1][1] < y + B.front, "on the front's face");
    const mx = (b[0][0] + b[1][0]) / 2, mz = (b[0][2] + b[1][2]) / 2;
    assert.ok(near(Math.abs(mx), halfW - B.side - 0.011, 1e-3) || near(mz, zTo - B.back - 0.011, 1e-3), "before a front, to the room");
  }
  assert.ok(CLUB.aisle.size <= 0.12 && CLUB.aisle.step >= 1);
});

test("the walls are a club's: black paint with a little gloss, rows of acoustic panels over the balcony on the two sides and the back; each wall's doors are clear of everything", () => {
  const { halfW, zTo, floorY } = plan, P = CLUB.panel;
  const g = built.hall, alb = g.getAttribute("albedo"), gloss = g.getAttribute("gloss");
  // the three walls the house sees: the first twelve vertices
  for (let i = 0; i < 12; i++) { assert.equal(alb.getX(i), Math.fround(CLUB.albedo.wall)); assert.equal(gloss.getX(i), Math.fround(CLUB.gloss.wall)); }
  assert.ok(CLUB.albedo.wall < HALL.albedo.wall * 0.7 && CLUB.gloss.wall > 0.1 && CLUB.gloss.wall < 0.6, "darker than the shed's, and only a little glossy");
  const panels = boxes("panel");
  assert.ok(panels.length > 80, `${panels.length} panels`);
  for (const b of panels) {
    assert.ok(b[0][1] >= floorY + P.from - EPS && b[1][1] <= floorY + P.to + EPS && b[0][1] > deckY() + B.front + 0.5, "over the balcony");
    const onSide = near(Math.max(Math.abs(b[0][0]), Math.abs(b[1][0])), halfW), onBack = near(b[1][2], zTo);
    assert.ok(onSide !== onBack, "on a side wall or the back");
    assert.ok(onSide ? near(b[1][0] - b[0][0], P.proud) && near(b[1][2] - b[0][2], P.wide) : near(b[1][2] - b[0][2], P.proud) && near(b[1][0] - b[0][0], P.wide), "a panel's width, a hand proud");
    if (onSide) assert.ok(b[0][2] >= plan.stage + B.from - EPS, "from the balcony's stage end");
  }
  // rows of them, a gap between two
  const heights = [...new Set(panels.map((b) => Math.round(b[0][1] * 1000)))].sort((a, z) => a - z);
  assert.equal(heights.length, P.rows);
  assert.ok(heights[1] / 1000 - heights[0] / 1000 > P.gap, "a gap between rows");
  // the doors: clear of every other part of the club
  const others = ["balcony", "front", "toprail", "bracket", "panel", "bar", "shelf", "bottle", "counter", "mix", "barrier", "barlight", "desklight", "aislelight"].flatMap((name) => boxes(name).map((b) => ({ name, b })));
  const overlap = (a: Box, b: Box, grow = 0) => [0, 1, 2].every((k) => a[0][k] < b[1][k] + grow && a[1][k] > b[0][k] - grow);
  for (const d of built.parts.door) for (const { name, b } of others) assert.ok(!overlap(d, b, 0.3), `a door clear of the ${name}`);
});

test("the bars: one under each side's balcony, between two of that wall's doors and clear of both; a back bar on the wall with a light before it, shelves of bottles before the light, a counter with a lit lip under its top; off the crowd's floor", () => {
  const { halfW, floorY } = plan, R = CLUB.bar, [dw] = HALL.door;
  for (const s of [-1, 1]) {
    const mine = (name: string) => boxes(name).filter((b) => Math.sign(b[0][0] + b[1][0]) === s);
    const doors = plan.doors.filter((d) => d.wall === s).map((d) => d.at).sort((a, z) => a - z);
    assert.ok(doors.length >= 3, "the house's side walls have three doors each");
    const back = mine("bar")[0], [body, top] = mine("counter");
    assert.ok(back && body && top);
    // between the second door and the third, clear of both
    assert.ok(near(back[0][2], doors[1] + dw / 2 + R.clear) && near(back[1][2], doors[2] - dw / 2 - R.clear), `between two doors (${back[0][2].toFixed(2)} to ${back[1][2].toFixed(2)})`);
    assert.ok(back[1][2] - back[0][2] > 6, "a bar some metres long");
    // against the wall; the counter an aisle before it; all under the balcony and off the crowd's floor
    assert.ok(near(Math.max(Math.abs(back[0][0]), Math.abs(back[1][0])), halfW) && near(back[1][0] - back[0][0], R.shelf));
    const gap = Math.min(Math.abs(body[0][0]), Math.abs(body[1][0])), inner = Math.max(Math.abs(body[0][0]), Math.abs(body[1][0]));
    assert.ok(near(halfW - R.shelf - inner, R.aisle), `an aisle behind the counter (${(halfW - R.shelf - inner).toFixed(2)} m)`);
    assert.ok(near(body[1][1], floorY + R.counter[1]) && near(top[0][1], floorY + R.counter[1]) && top[1][0] - top[0][0] > body[1][0] - body[0][0], "the counter and its top over it, wider");
    for (const name of ["bar", "shelf", "bottle", "counter", "barlight"]) for (const b of mine(name)) {
      assert.ok(b[1][1] < deckY() - B.slab, `${name} under the balcony`);
      assert.ok(Math.min(Math.abs(b[0][0]), Math.abs(b[1][0])) > crowd.halfWidth + 0.2, `${name} off the crowd's floor`);
      assert.ok(b[0][2] >= back[0][2] - 0.06 && b[1][2] <= back[1][2] + 0.06, `${name} within the bar's length`);
    }
    assert.ok(gap > crowd.halfWidth + 0.2);
    // the light before the back bar, the shelves and their bottles before the light
    const [glow, lipLight] = mine("barlight"), shelves = mine("shelf"), bottles = mine("bottle");
    const face = halfW - R.shelf;
    assert.ok(Math.max(Math.abs(glow[0][0]), Math.abs(glow[1][0])) < face && Math.min(Math.abs(glow[0][0]), Math.abs(glow[1][0])) > face - 0.05, "the light on the back bar's face");
    assert.ok(near(glow[0][1], floorY + R.back[0]) && near(glow[1][1], floorY + R.back[1]));
    assert.equal(shelves.length, R.shelves.length);
    for (const b of [...shelves, ...bottles]) assert.ok(Math.max(Math.abs(b[0][0]), Math.abs(b[1][0])) < face - 0.01 && b[0][1] > glow[0][1] && b[1][1] < glow[1][1] + 0.05, "before the light, within its height");
    assert.ok(bottles.length > 40 && bottles.every((b) => shelves.some((sh) => near(b[0][1], sh[1][1], 1e-3))), `${bottles.length} bottles, each standing on a shelf`);
    assert.ok(new Set(bottles.map((b) => Math.round((b[1][1] - b[0][1]) * 1000))).size >= 3, "of several heights");
    // the lip: under the counter's top, on its face to the house
    assert.ok(lipLight[1][1] < top[0][1] && lipLight[0][1] > floorY + R.counter[1] - 0.2 && Math.max(Math.abs(lipLight[0][0]), Math.abs(lipLight[1][0])) < gap + 0.02);
  }
});

test("the stairs up to the balcony (venue life, 2026-12-07): a flight each side from the floor to the deck at the balcony's stage end, coming up through the opening in its end; steps no higher than 19 cm and 30 cm deep; off the wall and clear of its columns; a handrail on the room's side", () => {
  const S = B.stair, y = deckY(), z0 = lip.z + B.from, steps = boxes("stair"), { halfW } = plan;
  const n = Math.ceil(B.y / S.rise);
  assert.equal(steps.length, 2 * n);
  for (const s of [-1, 1]) {
    const mine = steps.filter((b) => Math.sign(b[0][0] + b[1][0]) === s).sort((a, b) => a[1][1] - b[1][1]);
    // each step a solid box down to the floor, each the same rise over the last, the top the deck's
    mine.forEach((b, i) => {
      assert.ok(near(b[0][1], plan.floorY) && near(b[1][1], plan.floorY + ((i + 1) * B.y) / n), `step ${i}'s top`);
      assert.ok(near(b[1][2] - b[0][2], S.tread) && near(b[1][0] - b[0][0], S.wide));
      assert.ok(near(Math.min(Math.abs(b[0][0]), Math.abs(b[1][0])), halfW - S.off - S.wide) && near(Math.max(Math.abs(b[0][0]), Math.abs(b[1][0])), halfW - S.off), "in line with the opening");
      if (i) assert.ok(near(b[0][2], mine[i - 1][1][2]), "each step on from the last, up toward the balcony");
    });
    assert.ok(B.y / n <= 0.19 && S.tread >= 0.28, "a comfortable stair");
    assert.ok(near(mine[n - 1][1][2], z0) && near(mine[n - 1][1][1], y), "the top step at the deck, at the balcony's end");
    // clear of the wall's columns
    const outer = Math.max(...mine.map((b) => Math.max(Math.abs(b[0][0]), Math.abs(b[1][0]))));
    assert.ok(plan.columns.every(([cx]) => Math.abs(cx) - HALL.column / 2 > outer), "between the wall's columns and the room, clear of them");
  }
  const rails = boxes("stairrail");
  assert.ok(rails.length >= 2 * 6, "a handrail on posts each side");
});

test("what the beams stop on in the club (the owner, 2026-12-07: \"lets fix those couple of issues\", a beam went through the balcony out of sight): its slabs and its fronts, the stairs' flights, each as built (a front's rail a rod the beams pass, as a stand's); a beam at a front ends on its face to the room, one up from the floor under the slab on its underside, one down onto the deck on its top, one down the stairs' opening on the top step; nothing in the shed; no lamp's beam ends on them at its lens", () => {
  const solids = hallSolids(built.parts), { halfW, zTo } = plan, y = deckY(), z0 = plan.stage + B.from, zm = (z0 + zTo - B.back) / 2;
  assert.deepEqual([...HALL_SOLIDS], ["balcony", "front", "stair"]);
  assert.equal(solids.items.length, 3 + 7 + 2, "each slab and front a piece; a side's stairs one");
  assert.equal(solids.items.reduce((n, it) => n + it.parts.length, 0), 3 + 7 + boxes("stair").length);
  assert.ok(boxes("toprail").every((b) => [0, 1, 2].filter((k) => b[1][k] - b[0][k] < ROD).length >= 2), "a front's rail a rod");
  const n = new Vector3(), at = (o: number[], d: number[], reach = 80) => solids.hit(new Vector3(...o), new Vector3(...d).normalize(), reach, n);
  for (const s of [-1, 1]) {
    // across the room at a front, from its middle
    assert.ok(near(at([0, y + 0.5, zm], [s, 0, 0]), halfW - B.side) && near(n.x, -s), `the ${s < 0 ? "left" : "right"} front's face to the room`);
    // up from the floor under the slab, down onto the deck
    assert.ok(near(at([s * (halfW - 1), plan.floorY + 1, zm], [0, 1, 0]), y - B.slab - plan.floorY - 1) && near(n.y, -1), "the slab's underside");
    assert.ok(near(at([s * (halfW - 1), y + 3, zm], [0, -1, 0]), 3) && near(n.y, 1), "the deck's top");
    // down the stairs' opening, over the top step
    const x = s * (halfW - B.stair.off - B.stair.wide / 2);
    assert.ok(near(at([x, y + 2, z0 - B.stair.tread / 2], [0, -1, 0]), 2), "the top step");
    // a beam from the stage aimed past the balcony's end, high: over it
    assert.equal(at([0, y + B.front + 1, z0 - 1], [s, 0, 0]), Infinity, "over the rail, nothing");
  }
  assert.ok(near(at([0, y + 0.5, 5], [0, 0, 1]), zTo - B.back - 5) && near(n.z, -1), "the back's front");
  // along the room under the balcony at head height, out of it: nothing (the bars and the walls stop no beam)
  assert.equal(at([0, plan.floorY + 1.8, zm], [0, 0, 1], zTo - zm - 0.5), Infinity);
  // the shed: nothing
  const none = hallSolids(shed.parts);
  assert.equal(none.items.length, 0);
  assert.equal(none.hit(new Vector3(0, y + 0.5, zm), new Vector3(-1, 0, 0), 80, n), Infinity);
  // no lamp's beam ends on them at its lens, whichever way it is aimed (the side walls' rested lasers hang into the deck
  // at 3.5 m: a beam from inside a piece is not stopped by it)
  const ways = [-1, 0, 1].flatMap((a) => [-1, 0, 1].flatMap((b) => [-1, 0, 1].map((c) => new Vector3(a, b, c)))).filter((w) => w.lengthSq() > 0).map((w) => w.normalize());
  for (const h of HEADS) for (const w of ways) {
    const o = emitterPos(h, w, new Vector3());
    assert.equal(solids.hit(o, w, 0.3, n), Infinity, `head ${h.id} at ${h.pos}, aimed ${w.toArray().map((x) => x.toFixed(2))}`);
  }
});

test("the mix position and the barrier: a low riser against the back wall between its doors, two desks on it each with its own light, a rail before it, behind the crowd; the barrier across the floor a step before the crowd's first row, as wide as the crowd; none without a crowd", () => {
  const { zTo, floorY } = plan, F = CLUB.foh, V = CLUB.barrier;
  const mix = boxes("mix"), riser = mix[0];
  assert.ok(near(riser[0][1], floorY) && near(riser[1][1], floorY + F.riser) && near(riser[1][2], zTo - F.off) && near(riser[1][0], F.half) && near(riser[0][0], -F.half));
  const backDoors = plan.doors.filter((d) => d.wall === 0).map((d) => d.at);
  assert.ok(backDoors.every((x) => Math.abs(x) - HALL.door[0] / 2 > F.half + 1), "between the back wall's doors");
  for (const b of mix) assert.ok(b[0][2] > crowd.to && b[1][2] <= zTo && b[1][1] < deckY() - B.slab, "behind the crowd, under the balcony");
  const desks = mix.filter((b) => near(b[1][1], floorY + F.riser + F.top)), lights = boxes("desklight");
  assert.equal(desks.length, 2); assert.equal(lights.length, 2);
  lights.forEach((l) => assert.ok(desks.some((d) => near(l[0][1], d[1][1], 0.01) && l[0][0] > d[0][0] && l[1][0] < d[1][0] && l[0][2] > d[0][2] && l[1][2] < d[1][2]), "a light on each desk's top"));
  const rail = mix[mix.length - 1];
  assert.ok(near(rail[1][1], floorY + F.rail) && rail[1][2] < riser[0][2] && rail[0][2] > crowd.to, "a rail before the riser");
  // the barrier
  const [face, top] = boxes("barrier");
  assert.ok(near(face[1][2], crowd.from - V.before) && near(face[0][2], crowd.from - V.before - V.thick) && near(face[0][0], -crowd.halfWidth) && near(face[1][0], crowd.halfWidth), "a step before the first row, the crowd's width");
  assert.ok(near(face[0][1], floorY) && near(face[1][1], floorY + V.high) && near(top[0][1], floorY + V.high) && V.high > 1 && V.high < 1.3);
  assert.ok(face[0][2] > lip.z + 1, "a pit between it and the stage");
  assert.ok(face[1][2] < crowd.from && face[1][2] > crowd.from - 0.5 && V.before > 0.05 && V.before < 0.5, `before the first row, a step from it (${(crowd.from - face[1][2]).toFixed(2)} m)`);
  assert.ok(!buildHall(hallPlan(hall, scene.pieces.filter((p) => p.type !== "crowd"), scene.stage.floorY)).parts.barrier, "no crowd: no barrier");
});

test("the club keeps clear: every part inside the hall; every fixture clear of every part; every camera clear of every part, the side camera standing on the balcony a person's height over its deck behind the front, the pit's before the barrier; nothing of the club below head height on the crowd's floor", () => {
  const { halfW, zFrom, zTo, rigY, floorY } = plan;
  const names = ["balcony", "front", "toprail", "bracket", "panel", "bar", "shelf", "bottle", "counter", "mix", "barrier", "barlight", "desklight", "aislelight"];
  const all = names.flatMap((name) => boxes(name).map((b) => ({ name, b })));
  for (const { name, b } of all) assert.ok(b[0][0] >= -halfW - EPS && b[1][0] <= halfW + EPS && b[0][2] >= zFrom - EPS && b[1][2] <= zTo + EPS && b[0][1] >= floorY - EPS && b[1][1] <= rigY, `${name} inside the hall, under the rig`);
  const every = Object.entries(built.parts).filter(([name]) => name !== "wall" && name !== "deck").flatMap(([name, list]) => list.map((b) => ({ name, b })));
  for (const h of HEADS) for (const { name, b } of every) assert.ok(!inside(b, h.pos as number[], 0.15), `the head at ${h.pos} is clear of the club's ${name}`);
  for (const [name, cam] of Object.entries(scene.cameras)) {
    const p = cam.pos;
    assert.ok(Math.abs(p[0]) <= halfW - 1 && p[2] >= zFrom + 1 && p[2] <= zTo - 1 && p[1] <= rigY - 1, `the ${name} camera inside the hall with room`);
    for (const { name: part, b } of every) {
      // (the pit's camera is at the barrier: before it, over its rail; every other camera half a metre from everything)
      const grow = name === "pit" && part === "barrier" ? 0.15 : 0.5;
      assert.ok(!inside(b, p, grow), `the ${name} camera is clear of the club's ${part}`);
    }
  }
  // and wherever a camera travels (rig.ts cameraPlace, 2026-11-21): along its track to either end, up or down its crane,
  // and both at once, every eighth of the way
  let travelled = 0;
  for (const [name, cam] of Object.entries(scene.cameras)) {
    if (!cam.track && !cam.crane) continue;
    for (let k = -8; k <= 8; k++) for (const lift of [0, 0.5, 1]) {
      const p = cameraPlace(cam, 0, k / 8, lift);
      travelled++;
      assert.ok(Math.abs(p[0]) <= halfW - 1 && p[2] >= zFrom + 1 && p[2] <= zTo - 1 && p[1] <= rigY - 1 && p[1] >= floorY + 1.5, `the ${name} camera travelled to [${p.map((v) => v.toFixed(2))}] inside the hall with room`);
      for (const { name: part, b } of every) assert.ok(!inside(b, p, 0.5), `the ${name} camera travelled to [${p.map((v) => v.toFixed(2))}] is clear of the club's ${part}`);
    }
  }
  assert.ok(travelled >= 6 * 17 * 3, "six of the house's cameras travel");
  // the side camera: on the left balcony, an eye's height over its deck, behind its front; and so all along its track
  // (it walks back along the balcony: no crane, a person holds it)
  // and the balcony's corners (2026-11-21), the left one on the left balcony, the right on the right, all along their tracks
  for (const [name, sign] of [["side", -1], ["corner-left", -1], ["corner-right", 1]] as const) for (const p of [scene.cameras[name].pos, ...(scene.cameras[name].track ?? [])]) {
    const x = sign < 0 ? p[0] : -p[0], eye = p[1] - deckY();
    assert.ok(x < -halfW + B.side - 0.6 && x > -halfW + 1 && p[2] > plan.stage + B.from + 1 && p[2] < zTo - 1, `the ${name} camera stands on its balcony (${(-halfW + B.side - x).toFixed(2)} m behind its front)`);
    assert.ok(eye > 1.4 && eye < 1.8 && p[1] > deckY() + B.front + 0.3, `the ${name} camera at an eye's height over the deck (${eye.toFixed(2)} m), over the front's rail`);
    assert.ok(!scene.cameras[name].crane, `the ${name} camera has no crane`);
  }
  assert.ok(scene.cameras.pit.pos[2] < boxes("barrier")[0][0][2], "the pit's camera before the barrier");
  // nothing of the club below head height on the crowd's floor (a bracket by its own line: it leaves the wall low and is over the heads where the crowd begins)
  for (const { name, b } of all) {
    if (name === "bracket" || name === "barrier") continue;
    const onFloor = b[0][1] < floorY + crowd.height + 0.8 && Math.min(Math.abs(b[0][0]), Math.abs(b[1][0])) < crowd.halfWidth && b[1][2] > crowd.from && b[0][2] < crowd.to;
    assert.ok(!onFloor, `${name} off the crowd's floor`);
  }
  const K = CLUB.bracket, low = deckY() - B.slab - K.down, atEdge = low + ((halfW - HALL.column / 2 - crowd.halfWidth) / (halfW - HALL.column / 2 - (halfW - K.reach))) * K.down;
  assert.ok(atEdge > floorY + crowd.height + 0.8, `a bracket is ${atEdge.toFixed(2)} m up where the crowd begins`);
});

test("the club's mesh: every part's albedo one of the hall's or the club's, all dark; its gloss one of the club's; each part of the surface it stands by, the barrier and the feet of none; what glows a mesh of its own, each point its own colour: the bars' amber, the desks' cool, the balcony's small lights, all dim", () => {
  const g = built.hall, pos = g.getAttribute("position"), alb = g.getAttribute("albedo"), zone = g.getAttribute("zone"), gloss = g.getAttribute("gloss");
  assert.ok(gloss && gloss.itemSize === 1 && gloss.count === pos.count && alb.count === pos.count && !g.getAttribute("uv"));
  const albedos = new Set([...Object.values(HALL.albedo), ...Object.values(CLUB.albedo)].map((a) => Math.fround(a))), glosses = new Set([0, ...Object.values(CLUB.gloss)].map((a) => Math.fround(a)));
  let glossy = 0;
  for (let i = 0; i < pos.count; i++) {
    assert.ok(albedos.has(alb.getX(i)), `an albedo of the hall's: ${alb.getX(i)}`);
    assert.ok(glosses.has(gloss.getX(i)), `a gloss of the club's: ${gloss.getX(i)}`);
    if (gloss.getX(i) > 0) glossy++;
    const z = zone.getX(i), x = pos.getX(i), y = pos.getY(i), zz = pos.getZ(i);
    if (z === 1) assert.ok(x <= -plan.halfW + B.side + 0.2, "a left part by the left wall, or of its balcony");
    else if (z === 2) assert.ok(x >= plan.halfW - B.side - 0.2);
    else if (z === 3) assert.ok(zz >= plan.zTo - B.back - 0.2);
    else if (z === ZONES) assert.ok(y < plan.floorY + CLUB.barrier.high + 0.1, "a foot, or the barrier");
  }
  assert.ok(Math.max(...Object.values(CLUB.albedo)) <= 0.2 && CLUB.albedo.front < 0.05 && CLUB.albedo.panel < 0.06, "black paint and black cloth");
  assert.ok(glossy > 100 && glossy < pos.count, "some of it glossy, most of it not");
  assert.ok(CLUB.gloss.front === 1 && CLUB.gloss.counter === 1 && CLUB.gloss.panel < CLUB.gloss.wall, "a painted front and a bar's top the glossiest, cloth panels hardly");
  // what glows
  const glow = built.glow!, col = glow.getAttribute("color");
  assert.ok(col && col.itemSize === 3 && col.count === glow.getAttribute("position").count && !glow.getAttribute("uv"));
  const L = CLUB.light, known = Object.values(L).map((c) => c.map((v) => Math.fround(v)));
  for (let i = 0; i < col.count; i++) assert.ok(known.some((c) => c[0] === col.getX(i) && c[1] === col.getY(i) && c[2] === col.getZ(i)), "one of the club's lights");
  for (const c of [L.bar, L.lip, L.aisle]) assert.ok(c[0] > c[1] && c[1] > c[2] * 2, "amber");
  assert.ok(L.desk[2] > L.desk[0] && Math.max(...L.bar, ...L.lip, ...L.desk) <= 0.5 && Math.max(...L.aisle) <= 0.9, "a desk's light cool; all of it dim");
  assert.equal(boxes("barlight").length, 4); assert.equal(boxes("desklight").length, 2);
  assert.equal(glow.index!.count / 36, boxes("barlight").length + boxes("desklight").length + boxes("aislelight").length, "a box a light");
  // (the area that glows is small: a blackout stays a blackout)
  const area = [...boxes("barlight"), ...boxes("desklight"), ...boxes("aislelight")].reduce((a, b) => { const d = [b[1][0] - b[0][0], b[1][1] - b[0][1], b[1][2] - b[0][2]].sort((p, q) => q - p); return a + d[0] * d[1]; }, 0);
  assert.ok(area < 40, `${area.toFixed(1)} m2 of light in a hall of ${(plan.halfW * 2 * (plan.zTo - plan.zFrom)).toFixed(0)} m2`);
  // the signs: a sign a door, on the wall
  built.signs.computeBoundingBox();
  assert.equal(built.signs.index!.count / 36, plan.doors.length);
  assert.ok(built.signs.boundingBox!.max.x < plan.halfW && built.signs.boundingBox!.min.x > plan.halfW * -1 && built.signs.boundingBox!.max.y < deckY() - B.slab, "under the balcony");
  // (on the wall itself: a club has no dado for them to stand off)
  assert.ok(built.signs.boundingBox!.max.x > plan.halfW - 0.08 && built.signs.boundingBox!.min.x < -plan.halfW + 0.08 && built.signs.boundingBox!.max.z > plan.zTo - 0.08, "on the walls");
});

test("a club's walls are only slightly reflective: a glossy part takes a sheen of each lamp that reaches it, tight about the mirror's way, a twenty-fifth of the light head on and nearly all of it at a glance, held under a ceiling; the scene's material and the page's switch", () => {
  const S = CLUB.shine;
  assert.ok(Math.abs(sheenOf(1, 1, S.power) - 0.04) < 1e-12, "head on: a twenty-fifth");
  assert.ok(sheenOf(1, 0, S.power) > 0.99 && sheenOf(1, 0.3, S.power) > sheenOf(1, 0.6, S.power), "at a glance: nearly all, more the lower the glance");
  assert.ok(sheenOf(Math.cos((10 * Math.PI) / 180), 0.5, S.power) < sheenOf(1, 0.5, S.power) * 0.65 && sheenOf(Math.cos((25 * Math.PI) / 180), 0.5, S.power) < sheenOf(1, 0.5, S.power) * 0.05, "tight about the mirror's way");
  assert.equal(sheenOf(-0.2, 0.5, S.power), 0);
  assert.ok(S.power >= 16 && S.power <= 80 && S.gain > 0 && S.gain <= 2 && S.peak >= 1 && S.peak <= 6);
  const light = fs.readFileSync(path.join(here, "room-light.ts"), "utf-8").replace(/\r\n/g, "\n"), sc = fs.readFileSync(path.join(here, "scene.ts"), "utf-8").replace(/\r\n/g, "\n"), main = fs.readFileSync(path.join(here, "main.ts"), "utf-8");
  assert.ok(light.includes("const h = normalize(c.Ldir.negate().add(v));"));
  assert.ok(light.includes("spec.addAssign(e.mul(pow(max(dot(n, h), 0.0), sheen.power).mul(float(0.04).add(float(0.96).mul(pow(float(1.0).sub(max(dot(v, h), 0.0)), 5.0))))));"));
  assert.ok(light.includes("return sheen ? matte.add(min(spec.mul(sheen.gain), vec3(sheen.peak)).mul(sheen.gloss)) : matte;"));
  assert.ok(sc.includes("const plan = hallPlan(hallPiece, file.pieces, file.stage.floorY), built = buildHall(plan, club);"));
  assert.ok(sc.includes('hallMat.colorNode = litByReach(lights, roomLight)(albedo, attribute("zone", "float"), club ? { gloss: attribute("gloss", "float"), ...CLUB.shine } : null).mul(HALL.pool).add(litByRoom(roomLight)(albedo).mul(HALL.room));'));
  assert.ok(sc.includes('if (built.glow) { const glowMat = new MeshBasicNodeMaterial(); glowMat.colorNode = attribute("color", "vec3"); add(built.glow, glowMat); }'));
  assert.ok(main.includes('roomLight, params.get("hall") !== "0", params.get("club") !== "0", params.get("person") !== "0");'), "`?club=0`: the shed as it was");
});
