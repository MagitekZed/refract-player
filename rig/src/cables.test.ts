import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { MeshBasicMaterial, type Mesh } from "three";
import { CABLE, cableRuns, lay, buildCables } from "./cables.ts";
import { stageSet, SET, type Band, type Role } from "./stage.ts";

const here = path.dirname(fileURLToPath(import.meta.url));
const m = (role: Role, sings = false) => ({ role, lane: role, ...(sings ? { sings: true } : {}) });
const band = (layout: Band["layout"], members: Band["members"], more: Partial<Band> = {}): Band => ({ layout, electronic: false, riser: false, members, ...more });
const rock = () => stageSet(band("fast", [m("vocals"), m("guitar"), m("bass"), m("drums")], { riser: true }));
const everyone = () => stageSet(band("mid", [m("vocals"), m("guitar"), m("bass"), m("keys"), m("synth"), m("drums")]));
// a keyboard forward where no guitarist stands (a keyboard on its stand, a grand), and a still song's grand beside its kit
const forward = () => [stageSet(band("mid", [m("vocals"), m("bass"), m("keys"), m("drums")])), stageSet(band("slow", [m("vocals"), m("bass"), m("piano"), m("drums")])), stageSet(band("still", [m("piano", true), m("drums")]))];

test("every mic, wedge, keyboard and amp on the platform has a cable from it to a stage box at the platform's corner on its own side; a DJ's booth has none", () => {
  for (const set of [rock(), everyone(), stageSet(band("still", [m("piano", true)])), stageSet(band("slow", [m("vocals"), m("guitar"), m("bass"), m("drums")])), ...forward()]) {
    const c = cableRuns(set), deck = c.deck!;
    assert.ok(deck && deck.top === SET.platform.top);
    const served = set.items.filter((g) => (CABLE.led.includes(g.kind) || CABLE.amps.includes(g.kind)) && Math.abs(g.at[1] - deck.top) < 1e-6);
    const runs = c.runs.filter((r) => r.kind !== "snake");
    assert.equal(runs.length, served.length, "a cable a piece");
    for (const g of served) {
      const r = runs.find((x) => x.kind === g.kind && Math.hypot(x.pts[0][0] - g.at[0], x.pts[0][2] - g.at[2]) < 0.5);
      assert.ok(r, `${g.kind} at ${g.at}: a cable starts at it`);
      const end = r.pts[r.pts.length - 1];
      assert.ok(c.boxes.some((b) => b[0] === end[0] && b[2] === end[2]), `${g.kind}: it ends at a stage box`);
      if (Math.abs(g.at[0]) > 0.3) assert.equal(Math.sign(end[0]), Math.sign(g.at[0]), `${g.kind}: the box on its own side`);
    }
    // the boxes: at the platform's corners, inside its edge, only where a cable comes
    for (const b of c.boxes) assert.ok(Math.abs(Math.abs(b[0]) - (deck.halfX - CABLE.inset)) < 1e-9 && b[1] === deck.top && b[2] > deck.z0 && b[2] < deck.z1);
    assert.ok(c.boxes.length >= 1 && c.boxes.length <= 4);
    // a snake from each box over the platform's side to the floor
    const snakes = c.runs.filter((r) => r.kind === "snake");
    assert.equal(snakes.length, c.boxes.length);
    for (const s of snakes) {
      const a = s.pts[0], z = s.pts[s.pts.length - 1];
      assert.ok(c.boxes.some((b) => Math.abs(a[0] - b[0]) < CABLE.box[0] && a[2] === b[2]) && Math.abs(z[0]) > deck.halfX && z[1] < 0.05 && s.r === CABLE.snake, "from its box, over the side, down to the floor");
    }
  }
  // a piece that does not stand on the platform's top (a wedge up on the drums' riser) has no cable on the platform
  const up = rock(), before = cableRuns(up).runs.length;
  up.items.push({ kind: "wedge", at: [1.2, SET.riser.top, -7.6], yaw: 0, foot: [0.62, 0.48] });
  assert.equal(cableRuns(up).runs.length, before);
  const dj = cableRuns(stageSet({ layout: "fast", electronic: true, riser: false, members: [m("dj")] }));
  assert.deepEqual([dj.runs.length, dj.boxes.length, dj.tapes.length, dj.deck], [0, 0, 0, null]);
});

test("the cables keep to the lanes: along the platform's front behind the wedges and along its back, never across the middle where the players stand; each run apart from its neighbours; an amp's goes straight back", () => {
  for (const set of [rock(), everyone(), ...forward()]) {
    const c = cableRuns(set), deck = c.deck!, zf = deck.z1 - CABLE.front, zb = deck.z0 + CABLE.back;
    for (const r of c.runs.filter((x) => x.kind !== "snake")) {
      const path = lay(r);
      // on the deck, inside its edges, its whole length
      assert.ok(path.every((p) => Math.abs(p[0]) < deck.halfX && p[2] > deck.z0 && p[2] < deck.z1 && Math.abs(p[1] - (deck.top + r.r)) < 1e-9), `${r.kind}: on the platform, lying on it`);
      // clear of every player's mark (the kit's apart: its stands are where its mark is)
      for (const [role, mark] of Object.entries(set.marks)) if (role !== "drums") assert.ok(path.every((p) => Math.hypot(p[0] - mark!.at[0], p[2] - mark!.at[2]) > 0.35), `${r.kind}: clear of the ${role}'s mark`);
      // what is not near its own piece or its box runs in a lane
      const from = r.pts[0], to = r.pts[r.pts.length - 1];
      const travelling = path.filter((p) => Math.hypot(p[0] - from[0], p[2] - from[2]) > 1.2 && Math.hypot(p[0] - to[0], p[2] - to[2]) > 0.8);
      // (a lane, or the platform's side for a piece that stands by it: a keyboard's cable runs up the side to its box)
      const inLane = (p: number[]) => Math.abs(p[2] - zf) < 0.35 || Math.abs(p[2] - zb) < 0.35 || Math.abs(p[0]) > deck.halfX - 1.6;
      assert.ok(travelling.every(inLane), `${r.kind}: its travel is in a lane (${travelling.find((p) => !inLane(p))})`);
      assert.ok(path.every((p) => Math.abs(p[0]) > 2.2 || Math.abs(p[2] - zf) < 0.6 || Math.abs(p[2] - zb) < 0.6 || Math.hypot(p[0] - from[0], p[2] - from[2]) < 1.2), `${r.kind}: never across the middle of the stage`);
      if (CABLE.amps.includes(r.kind as never)) assert.ok(path.every((p) => p[2] < from[2] + 0.05), "an amp's cable goes back from it, never out onto the stage");
    }
    // no two runs lie on each other: apart in their lane
    const lanes = c.runs.filter((x) => x.kind !== "snake").map((r) => r.pts[r.pts.length - 2]);
    for (let i = 0; i < lanes.length; i++) for (let j = i + 1; j < lanes.length; j++) if (Math.sign(lanes[i][0]) === Math.sign(lanes[j][0]) && Math.abs(lanes[i][2] - lanes[j][2]) < 0.2) assert.ok(Math.abs(lanes[i][2] - lanes[j][2]) >= CABLE.apart - 1e-9, "two runs in a lane lie apart");
  }
});

test("a run wanders a little and is the same every time; it is taped down every couple of metres, across the way it runs, never at its ends", () => {
  const a = cableRuns(rock()), b = cableRuns(rock());
  assert.deepEqual(a, b, "the same stage, the same cables");
  const long = a.runs.filter((r) => r.kind !== "snake").sort((x, y) => y.pts.length - x.pts.length)[0], path = lay(long);
  assert.deepEqual(path, lay(long));
  // its ends are its plug and its box, to the millimetre; between them it leaves the straight line
  assert.ok(Math.hypot(path[0][0] - long.pts[0][0], path[0][2] - long.pts[0][2]) < 1e-9);
  const end = long.pts[long.pts.length - 1], last = path[path.length - 1];
  assert.ok(Math.hypot(last[0] - end[0], last[2] - end[2]) < 1e-9);
  const still = { ...long, kind: "snake" as const }, straight = lay(still);
  const off = path.map((p, i) => Math.hypot(p[0] - straight[i][0], p[2] - straight[i][2]));
  assert.ok(Math.max(...off) > CABLE.wander * 0.5 && Math.max(...off) <= CABLE.wander * 1.5 + 1e-9, `it wanders (${Math.max(...off)} m at the most)`);
  // a point every step or so
  for (let i = 1; i < path.length; i++) assert.ok(Math.hypot(path[i][0] - path[i - 1][0], path[i][2] - path[i - 1][2]) < CABLE.step * 1.5);
  // the tape
  assert.ok(a.tapes.length >= a.runs.filter((r) => r.kind !== "snake").length - 2, `tape on the runs (${a.tapes.length})`);
  for (const t of a.tapes) {
    assert.equal(t.at[1], a.deck!.top);
    const near = a.runs.filter((r) => r.kind !== "snake").some((r) => { const p = lay(r); return p.some((q, i) => i > 2 && i < p.length - 3 && Math.hypot(q[0] - t.at[0], q[2] - t.at[2]) < CABLE.step); });
    assert.ok(near, "a strip lies on a run, away from its ends");
  }
});

test("the cables drawn: a tube a run on the deck, the boxes, the tape, one mesh a material; a few thousand triangles; and the page draws them with the stage's rebuilt objects unless `?cables=0`", () => {
  const M = { cable: new MeshBasicMaterial(), box: new MeshBasicMaterial(), tape: new MeshBasicMaterial() };
  const { group, cables, triangles } = buildCables(rock(), M);
  assert.deepEqual(group.children.map((c) => c.name), ["cables-runs", "cables-boxes", "cables-tape"]);
  assert.deepEqual(group.children.map((c) => (c as Mesh).material), [M.cable, M.box, M.tape]);
  assert.ok(triangles > 1000 && triangles < 16000, `${triangles} triangles`);
  const runs = (group.children[0] as Mesh).geometry.attributes.position.array as Float32Array;
  let low = Infinity;
  for (let i = 1; i < runs.length; i += 3) low = Math.min(low, runs[i]);
  assert.ok(low > -1e-3, "nothing under the floor");
  const boxes = (group.children[1] as Mesh).geometry.attributes.position;
  assert.equal(boxes.count, cables.boxes.length * 24);
  assert.equal(buildCables(stageSet({ layout: "fast", electronic: true, riser: false, members: [m("dj")] }), M).group.children.length, 0);
  const main = fs.readFileSync(path.join(here, "main.ts"), "utf-8");
  assert.match(main, /if \(detail && params\.get\("cables"\) !== "0"\) rig\.scene\.add\(buildCables\(set, \{ cable: propMats!\.cable, box: propMats!\.vinyl, tape: propMats!\.cloth \}\)\.group\);/);
});
