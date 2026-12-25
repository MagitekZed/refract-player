// The golden copy: the rig as rig.ts declared it in literals before the scene file (commit 1e17d5b), rebuilt here
// with the same code, against scenes/default.json loaded through the scene loader. Same clusters, pairs, heads,
// positions, frames, homes, laser specs and fan weights, and the same STAGE numbers the beams and the fog read.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Vector3 } from "three";
import { loadScene } from "./scene-loader";
import { PAIRS, HEADS, LANE_PAIRS, CLUSTERS, STAGE, SPOT_HEADS, WASH_HEADS, LASER_HEADS, FOG_HEADS, SLEW, BEAM, SLEW_DEFAULTS, BEAM_DEFAULTS, CAMERA_PRESETS, type V3, type Frame } from "./rig";

const here = path.dirname(fileURLToPath(import.meta.url));
const readScene = (name: string) => JSON.parse(fs.readFileSync(path.join(here, "..", "scenes", `${name}.json`), "utf-8"));

// --- the old literals, verbatim ---------------------------------------------------------------------------

type OldLaneName =
  | "floor" | "deck" | "truss" | "mid" | "high" | "foh" | "towers"
  | "wash-truss" | "wash-high"
  | "lasers" | "laser-floor" | "laser-over" | "laser-side";
type OldClass = "spot" | "wash" | "laser";
interface OldLaser { beams: number; width: number }
interface OldPair {
  id: string; lane: OldLaneName; cls: OldClass; index: number; w: number; centre: boolean;
  pos: V3; frame: Frame; home: { pan: number; tilt: number; zoom: number }; laser?: OldLaser; heads: number[];
}
interface OldHead { id: number; pair: OldPair; side: 1 | -1 | 0; pos: V3; frame: Frame }

const OLD_STAGE = {
  floorY: 0,
  wallZ: -12, wallHalfW: 14, wallBottom: 0.6, wallTop: 9.6,
  legX: 14, portalY: 11,
  midTrussY: 6.5, midTrussZ: -9,
  highTrussY: 12.2, highTrussZ: -9,
  fohY: 9.5, fohZ: 12,
  apronZ: 2,
  houseTrussY: 13, houseTrussZ: 22, houseLegX: 17,
};

const STANDING: Frame = { right: [1, 0, 0], up: [0, 1, 0], fwd: [0, 0, 1] };
const HANGING: Frame = { right: [1, 0, 0], up: [0, -1, 0], fwd: [0, 0, 1] };
const HANGING_FOH: Frame = { right: [1, 0, 0], up: [0, -1, 0], fwd: [0, 0, -1] };
const LEG: Frame = { right: [0, 1, 0], up: [1, 0, 0], fwd: [0, 0, 1] };

function oldMirrorFrame(f: Frame): Frame {
  return { right: [-f.right[0], f.right[1], f.right[2]], up: [-f.up[0], f.up[1], f.up[2]], fwd: [-f.fwd[0], f.fwd[1], f.fwd[2]] };
}
function oldMountFrame(up: V3, fwd: V3): Frame {
  const u = new Vector3(...up).normalize();
  const f = new Vector3(...fwd);
  f.sub(u.clone().multiplyScalar(f.dot(u))).normalize();
  const r = new Vector3().crossVectors(u, f);
  if (r.x < 0) r.negate();
  return { right: [r.x, r.y, r.z], up: [u.x, u.y, u.z], fwd: [f.x, f.y, f.z] };
}

interface OldLaneSpec { name: OldLaneName; cls: OldClass; members: { pos: V3; frame: Frame }[]; centre: boolean; home: { pan: number; tilt: number; zoom: number }; laser?: OldLaser }
const SPOT_X = [-15, -10, -5];
const row = (y: number, z: number, frame: Frame): { pos: V3; frame: Frame }[] => [
  ...SPOT_X.map((x): { pos: V3; frame: Frame } => ({ pos: [x, y, z], frame })),
  { pos: [0, y, z], frame },
];
const S = OLD_STAGE;
const OLD_LANE_SPECS: OldLaneSpec[] = [
  { name: "floor", cls: "spot", members: row(0.35, S.apronZ - 1, STANDING), centre: true, home: { pan: 0, tilt: 20, zoom: 10 } },
  { name: "deck", cls: "spot", members: row(0.35, S.wallZ + 1.2, STANDING), centre: true, home: { pan: 0, tilt: 20, zoom: 10 } },
  { name: "truss", cls: "spot", members: row(S.portalY - 0.45, 0, HANGING), centre: true, home: { pan: 0, tilt: 30, zoom: 10 } },
  { name: "mid", cls: "spot", members: row(S.midTrussY - 0.45, S.midTrussZ, HANGING), centre: true, home: { pan: 0, tilt: 30, zoom: 10 } },
  { name: "high", cls: "spot", members: row(S.highTrussY - 0.45, S.highTrussZ, HANGING), centre: true, home: { pan: 0, tilt: 30, zoom: 10 } },
  { name: "foh", cls: "spot", members: row(S.fohY - 0.45, S.fohZ, HANGING_FOH), centre: true, home: { pan: 0, tilt: 40, zoom: 10 } },
  {
    name: "towers", cls: "spot", centre: true, home: { pan: 0, tilt: 60, zoom: 10 },
    members: [
      { pos: [-(S.legX - 0.5), 9, 0], frame: LEG },
      { pos: [-(S.legX - 0.5), 6, 0], frame: LEG },
      { pos: [-(S.legX - 0.5), 3, 0], frame: LEG },
      { pos: [0, S.portalY + 0.5, 0], frame: STANDING },
    ],
  },
  {
    name: "wash-truss", cls: "wash", centre: false, home: { pan: 0, tilt: 25, zoom: 50 },
    members: [{ pos: [-12.5, S.portalY - 0.45, 0.7], frame: HANGING }, { pos: [-2.5, S.portalY - 0.45, 0.7], frame: HANGING }],
  },
  {
    name: "wash-high", cls: "wash", centre: false, home: { pan: 0, tilt: 25, zoom: 50 },
    members: [{ pos: [-12.5, S.highTrussY - 0.45, S.highTrussZ + 0.7], frame: HANGING }, { pos: [-2.5, S.highTrussY - 0.45, S.highTrussZ + 0.7], frame: HANGING }],
  },
  { name: "lasers", cls: "laser", centre: false, home: { pan: 0, tilt: 80, zoom: 0 }, laser: { beams: 9, width: 0.06 }, members: [{ pos: [-12.5, 0.4, S.wallZ + 1.2], frame: STANDING }] },
  { name: "laser-floor", cls: "laser", centre: false, home: { pan: 0, tilt: 90, zoom: 0 }, laser: { beams: 7, width: 0.09 }, members: [{ pos: [-7.5, 0.35, S.apronZ - 1.7], frame: oldMountFrame([0, 0, -1], [0, 1, 0]) }] },
  { name: "laser-over", cls: "laser", centre: false, home: { pan: 0, tilt: 80, zoom: 0 }, laser: { beams: 15, width: 0.05 }, members: [{ pos: [-5, S.houseTrussY - 0.45, S.houseTrussZ], frame: oldMountFrame([0, -1, 0], [0, 0, -1]) }] },
  { name: "laser-side", cls: "laser", centre: false, home: { pan: 0, tilt: 80, zoom: 0 }, laser: { beams: 7, width: 0.05 }, members: [{ pos: [-(S.legX + 2.3), 6.5, S.fohZ], frame: oldMountFrame([0, -1, 0], [1, 0, -0.35]) }] },
];

function buildOld(): { pairs: OldPair[]; heads: OldHead[]; lanes: Map<OldLaneName, OldPair[]> } {
  const pairs: OldPair[] = [], heads: OldHead[] = [], lanes = new Map<OldLaneName, OldPair[]>();
  for (const spec of OLD_LANE_SPECS) {
    const lanePairs: OldPair[] = [];
    const nSpread = spec.centre ? spec.members.length - 1 : spec.members.length;
    spec.members.forEach((m, index) => {
      const centre = spec.centre && index === spec.members.length - 1;
      const pair: OldPair = {
        id: `${spec.name}:${index}`, lane: spec.name, cls: spec.cls, index, centre,
        w: centre ? 0 : (nSpread - index) / nSpread,
        pos: m.pos, frame: m.frame, home: { ...spec.home }, laser: spec.laser ? { ...spec.laser } : undefined, heads: [],
      };
      if (centre) { pair.heads.push(heads.length); heads.push({ id: heads.length, pair, side: 0, pos: m.pos, frame: m.frame }); }
      else {
        pair.heads.push(heads.length); heads.push({ id: heads.length, pair, side: 1, pos: m.pos, frame: m.frame });
        pair.heads.push(heads.length); heads.push({ id: heads.length, pair, side: -1, pos: [-m.pos[0], m.pos[1], m.pos[2]], frame: oldMirrorFrame(m.frame) });
      }
      lanePairs.push(pair); pairs.push(pair);
    });
    lanes.set(spec.name, lanePairs);
  }
  return { pairs, heads, lanes };
}

// --- the comparison ---------------------------------------------------------------------------------------

// Exact where the file can be exact; the one derived value the file rounds is laser-floor's z (2 - 1.7 in the
// literals, 0.3 in the file: 4e-17 apart, the same float32 on the GPU).
const EPS = 1e-12;
const near = (a: number, b: number, what: string) => assert.ok(Math.abs(a - b) <= EPS, `${what}: ${a} vs ${b}`);
const nearV3 = (a: V3, b: V3, what: string) => { for (let i = 0; i < 3; i++) near(a[i], b[i], `${what}[${i}]`); };
const nearFrame = (a: Frame, b: Frame, what: string) => { nearV3(a.right, b.right, `${what}.right`); nearV3(a.up, b.up, `${what}.up`); nearV3(a.fwd, b.fwd, `${what}.fwd`); };

test("scenes/default.json rebuilds the literal rig: pairs, heads, positions, frames", () => {
  const old = buildOld();
  loadScene(readScene("default"), "default");

  assert.equal(PAIRS.length, old.pairs.length, "pair count");
  assert.equal(HEADS.length, old.heads.length, "head count");
  assert.equal(HEADS.length, 65);
  assert.deepEqual([...LANE_PAIRS.keys()], [...old.lanes.keys()], "cluster names and order");
  assert.deepEqual([...CLUSTERS.keys()], [...old.lanes.keys()]);

  old.pairs.forEach((o, i) => {
    const p = PAIRS[i];
    const what = `pair ${o.id}`;
    assert.equal(p.id, o.id, what);
    assert.equal(p.lane, o.lane, `${what} lane`);
    assert.equal(p.cls, o.cls, `${what} class`);
    assert.equal(p.index, o.index, `${what} index`);
    assert.equal(p.centre, o.centre, `${what} centre`);
    near(p.w, o.w, `${what} weight`);
    nearV3(p.pos, o.pos, `${what} pos`);
    nearFrame(p.frame, o.frame, `${what} frame`);
    assert.deepEqual(p.home, o.home, `${what} home`);
    assert.deepEqual(p.laser, o.laser, `${what} laser`);
    assert.deepEqual(p.heads, o.heads, `${what} heads`);
  });
  old.heads.forEach((o, i) => {
    const h = HEADS[i];
    const what = `head ${o.id} (${o.pair.id} side ${o.side})`;
    assert.equal(h.id, o.id, what);
    assert.equal(h.pair.id, o.pair.id, `${what} pair`);
    assert.equal(h.side, o.side, `${what} side`);
    nearV3(h.pos, o.pos, `${what} pos`);
    nearFrame(h.frame, o.frame, `${what} frame`);
  });
  for (const [lane, ops] of old.lanes) assert.deepEqual(LANE_PAIRS.get(lane)!.map((p) => p.id), ops.map((p) => p.id), `lane ${lane}`);

  // the derived head lists the buffers are sized from, in the same order
  assert.deepEqual(SPOT_HEADS.map((h) => h.id), old.heads.filter((h) => h.pair.cls === "spot").map((h) => h.id));
  assert.deepEqual(WASH_HEADS.map((h) => h.id), old.heads.filter((h) => h.pair.cls === "wash").map((h) => h.id));
  assert.deepEqual(LASER_HEADS.map((h) => h.id), old.heads.filter((h) => h.pair.cls === "laser").map((h) => h.id));
  assert.deepEqual(FOG_HEADS.map((h) => h.id), [...SPOT_HEADS, ...WASH_HEADS].map((h) => h.id));
  assert.equal(SPOT_HEADS.length, 49); assert.equal(WASH_HEADS.length, 8); assert.equal(LASER_HEADS.length, 8);
});

test("scenes/default.json keeps the STAGE numbers, class tables and camera presets the code had", () => {
  loadScene(readScene("default"), "default");
  assert.deepEqual(STAGE, { floorY: OLD_STAGE.floorY, apronZ: OLD_STAGE.apronZ, wallZ: OLD_STAGE.wallZ, wallHalfW: OLD_STAGE.wallHalfW, wallBottom: OLD_STAGE.wallBottom, wallTop: OLD_STAGE.wallTop });
  // the three classes the literals had, unchanged; the beam class (the house rig's) sits beside them
  assert.deepEqual({ spot: SLEW.spot, beam: SLEW.beam, wash: SLEW.wash, laser: SLEW.laser }, { spot: { pan: 200, tilt: 160, zoom: 40, accelTime: 0.25 }, beam: SLEW_DEFAULTS.beam, wash: { pan: 120, tilt: 100, zoom: 30, accelTime: 0.35 }, laser: { pan: 1500, tilt: 1500, zoom: 1500, accelTime: 0.02 } });
  assert.deepEqual({ spot: BEAM.spot, beam: BEAM.beam, wash: BEAM.wash, laser: BEAM.laser }, { spot: { minAngle: 6, maxAngle: 30, edge: 0.75, power: 1.0 }, beam: BEAM_DEFAULTS.beam, wash: { minAngle: 40, maxAngle: 60, edge: 0.35, power: 3.0 }, laser: { minAngle: 0, maxAngle: 60, edge: 1, power: 0 } });
  assert.deepEqual(SLEW, SLEW_DEFAULTS); assert.deepEqual(BEAM, BEAM_DEFAULTS);
  assert.deepEqual(CAMERA_PRESETS, {
    wide: { pos: [0, 5.5, 32], look: [0, 5.5, -4], fov: 48 },
    mid: { pos: [0, 4.5, 24], look: [0, 5.2, -5], fov: 48 },
    low: { pos: [0, 1.6, 26], look: [0, 5.5, -6], fov: 50 },
    crowd: { pos: [2.5, 1.7, 17], look: [-1.5, 9.5, -6], fov: 68 },
  });
});
