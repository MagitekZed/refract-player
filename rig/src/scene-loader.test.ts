// The scene loader: validation errors name the cluster and the field, the club scene loads, a scene replaces the
// one before it completely (class overrides, no wall).
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Vector3 } from "three";
import { loadScene, validateScene, SceneError } from "./scene-loader";
import { PAIRS, HEADS, CLUSTERS, LANE_PAIRS, ROLE_MAP, STAGE, SLEW, BEAM, CAMERA_PRESETS, JOB_FAMILIES, JOBS, FAMILY_JOBS, SPOT_HEADS, BEAM_HEADS, WASH_HEADS, LASER_HEADS, STROBE_HEADS, BLINDER_HEADS, FOG_HEADS, CROWD, beamLength, beamEnd, crowdHeightAt, beamDir, jobAim, jobOf, focusPoints, mountFrame, selectPairs } from "./rig";

const here = path.dirname(fileURLToPath(import.meta.url));
const readScene = (name: string) => JSON.parse(fs.readFileSync(path.join(here, "..", "scenes", `${name}.json`), "utf-8"));
const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v));

/** validateScene on a mutated copy of default.json must throw a SceneError whose message holds every snippet. */
function rejects(mutate: (s: any) => void, ...snippets: string[]): void {   // eslint-disable-line @typescript-eslint/no-explicit-any
  const s = clone(readScene("default"));
  mutate(s);
  assert.throws(() => validateScene(s, "default"), (e: unknown) => {
    assert.ok(e instanceof SceneError, `expected a SceneError, got ${e}`);
    for (const snip of snippets) assert.ok(e.message.includes(snip), `error should mention ${JSON.stringify(snip)}:\n${e.message}`);
    return true;
  });
}

test("validation names the cluster and the field", () => {
  rejects((s) => { s.schema = "rig-scene-9"; }, "schema", "rig-scene-0.1");
  rejects((s) => { delete s.clusters[2].members[1].pos; }, 'cluster "truss"', "members[1].pos", "[x, y, z]");
  rejects((s) => { s.clusters[2].members[1].pos = [10, 10.55, 0]; }, 'cluster "truss"', "members[1].pos", "x < 0", "got x = 10");
  rejects((s) => { s.clusters[2].members[3].pos = [-1, 10.55, 0]; }, 'cluster "truss"', "members[3].pos", "x = 0", "got x = -1");
  rejects((s) => { delete s.clusters[6].members[0].frame; }, 'cluster "towers"', "members[0].frame", "missing");
  rejects((s) => { s.clusters[0].frame = { up: [0, 1, 0], fwd: [0, 2, 0] }; }, 'cluster "floor".frame', "parallel");
  rejects((s) => { delete s.clusters[9].laser; }, 'cluster "lasers"', "members[0].laser", "missing");
  rejects((s) => { s.clusters[9].laser.beams = 40; }, 'cluster "lasers".laser.beams', "1 to 24");
  rejects((s) => { s.clusters[0].laser = { beams: 4, width: 0.05 }; }, 'cluster "floor".laser', "spot");
  rejects((s) => { s.clusters[0].jobs = ["sky", "skyy"]; }, 'cluster "floor".jobs[1]', "at-stage, over-crowd, sky, cross-room, floor");
  rejects((s) => { delete s.jobs.sky; }, 'cluster "floor".jobs', '"sky"', "define a \"sky\" family");
  rejects((s) => { s.clusters[1].name = "floor"; }, 'cluster "floor".name', "duplicate");
  rejects((s) => { s.clusters[1].name = "deck:a"; }, 'cluster "deck:a".name', ":");
  rejects((s) => { s.clusters[1].mirror = "pair"; }, 'cluster "deck".mirror', "pairs, centre, pairs+centre");
  rejects((s) => { s.clusters[1].class = "flame"; }, 'cluster "deck".class', "spot, beam, wash, laser, strobe, blinder");
  rejects((s) => { s.clusters[1].colour = "red"; }, 'cluster "deck"', 'unknown field "colour"');
  rejects((s) => { s.clusters[1].home = { pan: 0, tilt: 20 }; }, 'cluster "deck".home.zoom', "number");
  rejects((s) => { s.jobs["at-stage"] = { point: [0, 1, -5], direction: [0, 1, 0] }; }, "jobs.at-stage", "exactly one");
  rejects((s) => { s.jobs.sky = { direction: [0, 0, 0] }; }, "jobs.sky.direction", "zero");
  rejects((s) => { s.stage.wall.halfWidth = 0; }, "stage.wall.halfWidth", "positive");
  rejects((s) => { delete s.stage.wall; }, "stage.wall", "missing");
  rejects((s) => { s.pieces[3].axis = "w"; }, "pieces[3] (truss).axis", "x, y, z");
  rejects((s) => { s.pieces.push({ type: "pyramid" }); }, "pieces[16].type", "floor, lip, truss, led-wall, led-triangle, crowd, panel");
  rejects((s) => { s.pieces.push({ type: "crowd", halfWidth: 20, from: 4, to: 40, height: 1.6, variation: 2 }); }, "pieces[16] (crowd).variation", "less than the height");
  rejects((s) => { s.pieces.push({ type: "crowd", halfWidth: 20, from: 4, to: 40, height: 1.6 }, { type: "crowd", halfWidth: 20, from: 4, to: 40, height: 1.6 }); }, "pieces", "more than one crowd");
  rejects((s) => { s.pieces.push({ type: "panel", at: [0, 13, 13], width: 40, height: 1.5, colour: "brown" }); }, "pieces[16] (panel).colour", "hex");
  rejects((s) => { s.clusters[2].families = { sky: { direction: [0, 1, 0] } }; }, 'cluster "truss".families.sky', 'does not list the job "sky"');
  rejects((s) => { s.clusters[2].families = { "at-stage": { point: [0, 1, -5], direction: [0, 1, 0] } }; }, 'cluster "truss".families.at-stage', "exactly one");
  rejects((s) => { s.classes = { spot: { slew: { pan: -1 } } }; }, "classes.spot.slew.pan", "positive");
  rejects((s) => { s.classes = { spot: { beam: { edge: 2 } } }; }, "classes.spot.beam.edge", "0..1");
  rejects((s) => { delete s.cameras.wide; }, "cameras", '"wide"');
  rejects((s) => { s.cameras.wide.track = [[0, 6, 32]]; }, "cameras.wide.track", "two ends");
  rejects((s) => { s.cameras.wide.track = [[0, 6, 32], [1, 6]]; }, "cameras.wide.track[1]", "three numbers");
  rejects((s) => { s.cameras.wide.crane = 0; }, "cameras.wide.crane", "at most 8");
  rejects((s) => { s.cameras.wide.crane = -9; }, "cameras.wide.crane", "at most 8");
  rejects((s) => { s.cameras.wide.dolly = 3; }, "cameras.wide", 'unknown field "dolly"');
  rejects((s) => { s.clusters = []; }, "clusters", "at least 1");
});

test("the role map is validated with the rest: planner roles only, entries that name the scene, one class per role, one role per cluster", () => {
  rejects((s) => { s.roles = { trusses: ["truss"] }; }, "roles", 'unknown field "trusses"', "truss, deck, floor, towers, wash, laser");
  rejects((s) => { s.roles = { truss: [] }; }, "roles.truss", "at least 1");
  rejects((s) => { s.roles = { truss: ["portal"] }; }, "roles.truss[0]", '"portal" names no cluster, class or group', "clusters: floor, deck, truss");
  rejects((s) => { s.roles = { truss: ["cluster:portal"] }; }, "roles.truss[0]", 'no cluster "portal"');
  rejects((s) => { s.roles = { truss: ["class:flame"] }; }, "roles.truss[0]", 'no class "flame"');
  rejects((s) => { s.roles = { truss: ["pair:truss:0"] }; }, "roles.truss[0]", "not a role entry", "never a pair");
  rejects((s) => { s.roles = { truss: ["beam"] }; }, "roles.truss[0]", "names no cluster of this scene");
  rejects((s) => { s.roles = { truss: ["truss", "wash-truss"] }; }, "roles.truss", "mixes fixture classes", "truss: spot, wash-truss: wash");
  rejects((s) => { s.roles = { truss: ["truss"], deck: ["deck", "truss"] }; }, "roles.deck", 'cluster "truss" already plays role "truss"');
  // a valid map: the default's own laser entry, a group, a class, cluster:<name>
  const s = clone(readScene("default"));
  s.roles = { truss: ["truss", "cluster:mid"], deck: ["deck"], wash: ["washes"], laser: ["class:laser"] };
  const scene = validateScene(s, "default");
  assert.deepEqual(scene.roles, s.roles);
  loadScene(s, "default");
  assert.deepEqual([...ROLE_MAP.keys()], ["truss", "deck", "wash", "laser"]);
  assert.deepEqual(ROLE_MAP.get("truss")!.clusters, ["truss", "mid"]);
  assert.equal(ROLE_MAP.get("truss")!.pairs.length, 8);
  assert.deepEqual(ROLE_MAP.get("wash")!.clusters, ["wash-truss", "wash-high"]);
  assert.equal(ROLE_MAP.get("laser")!.pairs.length, 4);
  assert.equal(ROLE_MAP.get("laser")!.cls, "laser");
  // the committed scenes: the house maps all six roles, the default and the showcase only the laser role
  loadScene(readScene("house"), "house");
  assert.deepEqual([...ROLE_MAP.entries()].map(([r, d]) => `${r}: ${d.clusters.join(",")}`), ["truss: portal,house-a,house-b", "deck: mid,high", "floor: deck-floor", "towers: towers", "wash: portal-wash", "laser: laser-top,laser-house,laser-foh"]);
  loadScene(readScene("showcase"), "showcase");
  assert.deepEqual([...ROLE_MAP.keys()], ["laser"]);
  assert.equal(ROLE_MAP.get("laser")!.clusters.length, 7);
  loadScene(readScene("default"), "default");
  assert.deepEqual([...ROLE_MAP.entries()].map(([r, d]) => `${r}: ${d.clusters.join(",")}`), ["laser: lasers,laser-over,laser-side"]);
});

test("the club scene loads: 6 clusters, 20 heads, lasers on the floor and the walls, no wall occluder but the triangle's", () => {
  const scene = loadScene(readScene("club"), "club");
  assert.equal(scene.name, "club");
  assert.equal(scene.sheet, "one-heavy-club");
  assert.deepEqual([...CLUSTERS.keys()], ["truss", "floor", "back", "wash", "laser-floor", "laser-wall"]);
  assert.equal(HEADS.length, 20);
  assert.equal(PAIRS.length, 11);   // 3 + 2 + 3 + 1 + 1 + 1
  assert.equal(LASER_HEADS.length, 4);
  assert.ok(scene.pieces.some((p) => p.type === "led-triangle") && !scene.pieces.some((p) => p.type === "led-wall"));
  // the floor laser pair: left member at x < 0, right member mirrored, pan axis horizontal
  const lf = LANE_PAIRS.get("laser-floor")!;
  assert.equal(lf.length, 1);
  assert.deepEqual(lf[0].laser, { beams: 7, width: 0.06 });
  const [left, right] = lf[0].heads.map((i) => HEADS[i]);
  assert.deepEqual(right.pos, [-left.pos[0], left.pos[1], left.pos[2]]);
  assert.deepEqual(left.frame.up, [0, 0, -1]);
  // the wall lasers aim across the room: fwd has a positive x component for the left member, negative for the right
  const lw = LANE_PAIRS.get("laser-wall")![0];
  assert.ok(lw.frame.fwd[0] > 0.9);
  assert.ok(HEADS[lw.heads[1]].frame.fwd[0] < -0.9);
  // the occluder is the triangle's inscribed rectangle
  assert.deepEqual(STAGE, { floorY: 0, apronZ: 2, wallZ: -7, wallHalfW: 3, wallBottom: 0.4, wallTop: 3.4 });
  assert.deepEqual(Object.keys(CAMERA_PRESETS), ["wide", "mid", "low", "crowd"]);
  assert.deepEqual(JOB_FAMILIES["at-stage"], { point: [0, 1.5, -3] });
});

test("the house scene loads: 96 heads in twelve clusters plus 40 lasers (the laser bar since 2026-11-08, the centre truss and the pillars since 2026-11-10), the band's seven follow spots (2026-11-16), the beam class, the crowd occluder, per-cluster families", () => {
  const scene = loadScene(readScene("house"), "house");
  assert.equal(scene.sheet, "one-heavy-house");
  assert.equal(HEADS.length, 165, "121 + 8 laser-bar heads + 14 strobe cells + 8 blinder units + 5 on the centre truss + 2 on the pillars + 7 band spots");
  assert.equal(FOG_HEADS.length, 125, "125 cone lights: 79 spots (7 the band's) + 16 beams + 8 washes + 14 strobes + 8 blinders");
  assert.equal(BEAM_HEADS.length, 16); assert.equal(LASER_HEADS.length, 40);
  assert.equal(CLUSTERS.size, 26, "23 + the centre truss's row and the pillars' pair (2026-11-10) + the band's follow spots (2026-11-16)");
  assert.deepEqual(FOG_HEADS.map((h) => h.id), [...SPOT_HEADS, ...BEAM_HEADS, ...WASH_HEADS, ...STROBE_HEADS, ...BLINDER_HEADS].map((h) => h.id), "spots, then beams, then washes, then strobes, then blinders");
  assert.equal([...CLUSTERS.values()].filter((c) => c.cls === "laser").reduce((n, c) => n + c.pairs.reduce((m, p) => m + p.laser!.beams * p.heads.length, 0), 0), 396);
  // every job has lasers from at least two clusters
  for (const job of FAMILY_JOBS) assert.ok([...CLUSTERS.values()].filter((c) => c.cls === "laser" && c.jobs.includes(job)).length >= 2, `job ${job} needs two laser clusters`);
  // the beam class: narrow, sharp, faster than a spot, its own home zoom
  assert.equal(BEAM.beam.maxAngle, 4); assert.ok(BEAM.beam.edge > BEAM.spot.edge); assert.ok(SLEW.beam.pan > SLEW.spot.pan);
  assert.equal(LANE_PAIRS.get("portal-beam")![0].home.zoom, 3);
  // the crowd piece: a sea of figures (crowd.test.ts), the haze's box at their shoulders; a beam from the FOH truss down onto
  // the crowd stops in it, a beam over the heads does not, a level beam from the apron meets the front rows
  assert.ok(CROWD.on && CROWD.style === "figures" && CROWD.figures!.figures.length > 3000, "the house's crowd is figures");
  assert.deepEqual([CROWD.halfW, CROWD.zFrom, CROWD.zTo], [22, 4, 41]);
  assert.ok(CROWD.top > 1.38 && CROWD.top < 1.5, `the haze's box to the shoulders: ${CROWD.top}`);
  assert.equal(beamEnd(new Vector3(-4, 9.05, 38), new Vector3(0, -1, 0.2).normalize(), 80).surface, "crowd");
  assert.equal(beamLength(new Vector3(-13.5, 0.35, -10.8), new Vector3(0, 0.12, 1).normalize(), 80), 80, "a beam over the heads (2.1 m at the pit rail) keeps going");
  const level = beamLength(new Vector3(-9, 1.0, 0.3), new Vector3(0, 0, 1), 80);
  assert.ok(level > 3.7 && level < 6.5, `a level beam from the apron meets the front rows, ${level.toFixed(2)} m out`);
  // the old mass on request (`?crowd=lumps`): the haze's box at its mean height, the drawn lumps a beam stops on
  loadScene(readScene("house"), "house", { crowd: "lumps" });
  assert.deepEqual({ ...CROWD, field: undefined, motion: undefined }, { on: true, style: "lumps", halfW: 22, zFrom: 4, zTo: 41, top: 1.65, variation: 0.22, cell: 0.6, field: undefined, figures: null, motion: undefined, balcony: null });
  const down = new Vector3(0, -1, 0.2).normalize();
  const o = new Vector3(-4, 9.05, 38);
  const len = beamLength(o, down, 80);
  assert.ok(Math.abs(o.y + down.y * len - crowdHeightAt(CROWD.field!, o.x + down.x * len, o.z + down.z * len)) < 1e-9, `stops on the heads, got y ${o.y + down.y * len}`);
  assert.ok(Math.abs(beamLength(new Vector3(-9, 0.35, 0.3), new Vector3(0, 0, 1), 80) - 3.7) < 1e-9, "a level beam from the apron enters the old mass's front face at z = 4");
  loadScene(readScene("house"), "house");
  // house-c's own over-crowd runs toward the stage; the scene's converges on the house point
  const hc = LANE_PAIRS.get("house-c")![0], ha = LANE_PAIRS.get("house-a")![0];
  assert.deepEqual(CLUSTERS.get("house-c")!.families, { "over-crowd": { direction: [0, -0.25, -1] } });
  const d = new Vector3();
  beamDir(hc.frame, jobAim(hc, "over-crowd").pan, jobAim(hc, "over-crowd").tilt, d);
  assert.ok(Math.abs(d.dot(new Vector3(0, -0.25, -1).normalize()) - 1) < 1e-9, "house-c over-crowd along its own direction");
  beamDir(ha.frame, jobAim(ha, "over-crowd").pan, jobAim(ha, "over-crowd").tilt, d);
  assert.ok(Math.abs(d.dot(new Vector3(0 - ha.pos[0], 7 - ha.pos[1], 41 - ha.pos[2]).normalize()) - 1) < 1e-9, "house-a over-crowd at the scene's point");
  // (and the band's angles since 2026-11-16: the planner's band shots, planner/src/rules/shots.ts)
  assert.deepEqual(Object.keys(CAMERA_PRESETS), ["wide", "mid", "low", "crowd", "aerial", "side", "corner-left", "corner-right", "band-left", "band-right", "pit", "reverse", "wing-left", "wing-right"]);
  // the default scene has no crowd: loading it back clears the occluder
  loadScene(readScene("default"), "default");
  assert.equal(CROWD.on, false);
  assert.equal(beamLength(new Vector3(-9, 0.35, 0.3), new Vector3(0, 0, 1), 80), 80);
});

test("a scene replaces the one before it: wall null, class overrides, and back to the defaults", () => {
  const s = clone(readScene("club"));
  s.stage.wall = null;
  s.classes = { spot: { slew: { pan: 300 }, beam: { maxAngle: 40 } }, laser: { slew: { accelTime: 0 } } };
  loadScene(s, "club");
  assert.equal(STAGE.wallHalfW, -1);
  assert.equal(SLEW.spot.pan, 300); assert.equal(SLEW.spot.tilt, 160); assert.equal(BEAM.spot.maxAngle, 40); assert.equal(SLEW.laser.accelTime, 0);
  // a beam aimed at where the wall was keeps going to the cap (no wall), and the floor still stops a downward beam
  assert.equal(beamLength(new Vector3(0, 5, 0), new Vector3(0, 0, -1), 80), 80);
  assert.ok(Math.abs(beamLength(new Vector3(0, 5, 0), new Vector3(0, -1, 0), 80) - 5) < 1e-9);
  loadScene(readScene("default"), "default");
  assert.equal(STAGE.wallHalfW, 14);
  assert.equal(SLEW.spot.pan, 200); assert.equal(BEAM.spot.maxAngle, 30); assert.equal(SLEW.laser.accelTime, 0.02);
  assert.ok(Math.abs(beamLength(new Vector3(0, 5, 0), new Vector3(0, 0, -1), 80) - 12) < 1e-9);
});

test("mountFrame: positive pan turns inward, and up for a mount whose pan sweeps across the axis", () => {
  assert.deepEqual(mountFrame([0, 1, 0], [0, 0, 1]), { right: [1, 0, 0], up: [0, 1, 0], fwd: [0, 0, 1] });
  const hanging = mountFrame([0, -1, 0], [0, 0, 1]);
  assert.equal(hanging.right[0], 1);
  const leg = mountFrame([1, 0, 0], [0, 0, 1]);   // the portal-leg towers of the spike: right = +y
  assert.deepEqual(leg.right.map((v) => v + 0), [0, 1, 0]);
  const skew = mountFrame([0, -1, 0], [1, 0, -0.35]);   // fwd made orthogonal to up and normalised
  assert.ok(Math.abs(Math.hypot(...skew.fwd) - 1) < 1e-12 && Math.abs(skew.fwd[1]) < 1e-12 && skew.right[0] > 0);
});

test("focus points and the blinder job: focus:<name> families are points, blinder takes no family, a cluster listing focus needs a point; the house declares four (the three over the crowd and the beams' knot, 2026-11-15)", () => {
  rejects((s) => { s.jobs.blinder = { point: [0, 2, 20] }; }, "jobs.blinder", "aims at the active camera");
  rejects((s) => { s.jobs.focus = { point: [0, 2, 20] }; }, "jobs.focus", "focus:<name>");
  rejects((s) => { s.jobs["focus:air"] = { direction: [0, 1, 0] }; }, "jobs.focus:air", "converges");
  rejects((s) => { s.jobs.sideways = { direction: [1, 0, 0] }; }, "jobs", 'unknown field "sideways"', "focus:<name>");
  rejects((s) => { s.clusters[2].jobs.push("focus"); }, 'cluster "truss".jobs', 'lists "focus"', "no focus point");
  rejects((s) => { s.clusters[2].jobs.push("blinder", "blinder"); }, 'cluster "truss".jobs', "twice");
  rejects((s) => { s.clusters[2].families = { blinder: { point: [0, 2, 20] } }; }, 'cluster "truss".families', 'unknown field "blinder"');
  // valid: a focus point, and clusters listing focus and blinder
  const s = clone(readScene("default"));
  s.jobs["focus:air"] = { point: [0, 8, 12] };
  s.clusters[2].jobs.push("focus", "blinder");
  loadScene(s, "default");
  assert.deepEqual(JOB_FAMILIES["focus:air"], { point: [0, 8, 12] });
  assert.deepEqual(focusPoints(), ["air"]);
  const truss = LANE_PAIRS.get("truss")![0];
  const d = new Vector3();
  const a = jobAim(truss, "focus:air");
  beamDir(truss.frame, a.pan, a.tilt, d);
  assert.ok(Math.abs(d.dot(new Vector3(0 - truss.pos[0], 8 - truss.pos[1], 12 - truss.pos[2]).normalize()) - 1) < 1e-9, "aims at the focus point");
  const b = jobAim(truss, "blinder", 0, [0, 6, 32]);
  beamDir(truss.frame, b.pan, b.tilt, d);
  assert.ok(Math.abs(d.dot(new Vector3(0 - truss.pos[0], 6 - truss.pos[1], 32 - truss.pos[2]).normalize()) - 1) < 1e-9, "aims at the camera given");
  assert.throws(() => jobAim(truss, "blinder"), /needs the camera's position/);
  assert.throws(() => jobAim(truss, "focus"), /names its point/);
  assert.throws(() => jobAim(truss, "focus:nowhere"), /no focus point "nowhere"/);
  assert.throws(() => jobAim(LANE_PAIRS.get("deck")![0], "focus:air"), /does not do job "focus"/);
  assert.equal(jobOf("focus:air"), "focus"); assert.equal(jobOf("blinder"), "blinder"); assert.equal(jobOf("focus:"), undefined); assert.equal(jobOf("nowhere"), undefined);
  // the house: three focus points over the crowd, blinder on the clusters that face the house or the camera (and,
  // since the owner asked for lasers from the stage aimed out at and over the audience on the Becoming Insane target
  // show, 2026-11-08, the stage's three laser mounts)
  loadScene(readScene("house"), "house");
  assert.deepEqual(focusPoints(), ["air-front", "air-centre", "air-back", "air-knot"]);
  assert.deepEqual([...CLUSTERS.values()].filter((c) => c.jobs.includes("blinder")).map((c) => c.name), ["deck-floor", "portal", "portal-wash", "towers", "house-c", "foh", "laser-top", "laser-floor", "laser-high", "laser-bar", "laser-mid", "strobe-portal", "strobe-house", "blinder-portal", "blinder-house"]);
  assert.ok(CLUSTERS.get("laser-floor")!.jobs.includes("over-crowd"), "the deck-edge Vs skim over the heads");
  assert.ok([...CLUSTERS.values()].filter((c) => c.jobs.includes("focus")).length >= 12);
  loadScene(readScene("default"), "default");
  assert.deepEqual(focusPoints(), []);
});

test("the strobe and blinder classes: their own class rows, cone lights in the froxel pass after the washes, the groups strobes and blinders, exact mirrors on the house's four clusters", () => {
  assert.deepEqual(BEAM.strobe, { minAngle: 10, maxAngle: 10, edge: 0.6, power: 2.5 });
  assert.deepEqual(BEAM.blinder, { minAngle: 70, maxAngle: 70, edge: 0.3, power: 4.0 });
  assert.deepEqual(SLEW.strobe, SLEW.wash); assert.deepEqual(SLEW.blinder, SLEW.wash);
  loadScene(readScene("house"), "house");
  assert.equal(STROBE_HEADS.length, 14, "8 on the portal bar + 2 on each house truss");
  assert.equal(BLINDER_HEADS.length, 8, "2 on the portal + one at each end of the three house trusses");
  assert.deepEqual([...CLUSTERS.values()].filter((c) => c.cls === "strobe" || c.cls === "blinder").map((c) => `${c.name}:${c.cls}:${c.pairs.length}`), ["strobe-portal:strobe:4", "strobe-house:strobe:3", "blinder-portal:blinder:1", "blinder-house:blinder:3"]);
  // the cone lights: the 96 of before in their old order (with the band's seven follow spots among the spots, 2026-11-16),
  // then the strobes, then the blinders
  assert.deepEqual(FOG_HEADS.slice(0, 103).map((h) => h.pair.cls), [...Array(79).fill("spot"), ...Array(16).fill("beam"), ...Array(8).fill("wash")]);
  assert.deepEqual(FOG_HEADS.slice(103).map((h) => h.pair.cls), [...Array(14).fill("strobe"), ...Array(8).fill("blinder")]);
  // exact mirrors: the right member at (-x, y, z) with the mirrored frame, both facing the house (+z)
  for (const name of ["strobe-portal", "strobe-house", "blinder-portal", "blinder-house"]) for (const pair of LANE_PAIRS.get(name)!) {
    const [l, r] = pair.heads.map((i) => HEADS[i]);
    assert.deepEqual(r.pos, [-l.pos[0], l.pos[1], l.pos[2]], `${pair.id} mirrored`);
    assert.ok(l.frame.fwd[2] > 0.99 && r.frame.fwd[2] > 0.99, `${pair.id} faces the house`);
    assert.equal(pair.home.zoom, pair.cls === "blinder" ? 70 : 10);
  }
  // the groups, and the classes by name
  assert.equal(selectPairs("strobes").length, 7); assert.equal(selectPairs("blinders").length, 4);
  assert.deepEqual(selectPairs("strobe"), selectPairs("class:strobe")); assert.deepEqual(selectPairs("blinder"), selectPairs("blinders"));
  assert.equal(selectPairs("all").length, 36, "all is still the spots alone");
  assert.deepEqual(selectPairs("cluster:strobe-portal:outer").map((p) => p.id), ["strobe-portal:0"]);
  // a role may name the groups (the planner has no such role yet, but the map validates them)
  const s = clone(readScene("house"));
  s.roles.wash = ["portal-wash"]; s.roles.towers = ["strobes"];
  assert.doesNotThrow(() => validateScene(s, "house"));
  // the default scene has none: its light order is unchanged and the groups are empty
  loadScene(readScene("default"), "default");
  assert.equal(STROBE_HEADS.length + BLINDER_HEADS.length, 0);
  assert.equal(selectPairs("strobes").length, 0);
  assert.equal(FOG_HEADS.length, 57);
});
