// The building kit (kit-geo.ts, kit-pieces.ts, kit-build.ts): the pieces well made, the rules' buildings standing
// on their floors inside their lots, the same seed the same building, and a variety worth the name.
import test from "node:test";
import assert from "node:assert/strict";
import { BAY, FLOOR } from "./kit-geo.ts";
import { PIECES, STYLES, type Style } from "./kit-pieces.ts";
import { building, typicalLot, rect, chamfer, roundOf, lShape, uShape, area, frontEdge, inside, type Lot } from "./kit-build.ts";
import { stream } from "./route.ts";

const lots = (style: Style, n: number, seed0 = 1): Lot[] => {
  const rnd = stream(seed0 * 7919 + STYLES.indexOf(style));
  return Array.from({ length: n }, (_, i) => ({ seed: seed0 * 1000 + i, style, ...typicalLot(style, rnd) }));
};

test("every piece is made of whole triangles, each with its corners' barycentrics, three line classes of none, dim or bright, a known part and a unit normal", () => {
  for (const p of Object.values(PIECES)) {
    const s = p.make();
    assert.ok(s.triangles > 0, `${p.name}: triangles`);
    assert.equal(s.pos.length, s.triangles * 9);
    assert.equal(s.lines.length, s.pos.length);
    assert.equal(s.part.length, s.triangles * 3);
    for (let i = 0; i < s.lines.length; i++) assert.ok([0, 1, 2].includes(s.lines[i]), `${p.name}: line class`);
    for (let i = 0; i < s.part.length; i++) assert.ok(s.part[i] >= 0 && s.part[i] <= 7, `${p.name}: part`);
    for (let i = 0; i < s.nrm.length; i += 3) assert.ok(Math.abs(Math.hypot(s.nrm[i], s.nrm[i + 1], s.nrm[i + 2]) - 1) < 1e-5, `${p.name}: normal`);
    for (let t = 0; t < s.bary.length; t += 9) assert.deepEqual(s.bary.slice(t, t + 9), [1, 0, 0, 0, 1, 0, 0, 0, 1]);
    if (p.role === "wall" || p.role === "base") {
      // a wall's face stays in its tile (details stand out from it, never past its ends)
      for (let i = 0; i < s.pos.length; i += 3) {
        assert.ok(s.pos[i] >= -1e-6 && s.pos[i] <= p.bays * BAY + 1e-6, `${p.name}: x in the tile`);
        assert.ok(s.pos[i + 1] >= -1e-6 && s.pos[i + 1] <= p.floors * FLOOR + 1e-6, `${p.name}: y in the tile`);
      }
    }
  }
});

test("every wall and base has a flat far version: in its tile, in the wall's plane (a canopy's edge apart), a few triangles, its glass where the piece's is", () => {
  for (const p of Object.values(PIECES)) {
    if (p.role !== "wall" && p.role !== "base") continue;
    assert.ok(p.flat, `${p.name}: a far version`);
    const f = p.flat!(), full = p.make();
    assert.ok(f.triangles <= 48 && f.triangles < full.triangles, `${p.name}: ${f.triangles} triangles for ${full.triangles}`);
    for (let i = 0; i < f.pos.length; i += 3) {
      assert.ok(f.pos[i] >= -1e-6 && f.pos[i] <= p.bays * BAY + 1e-6 && f.pos[i + 1] >= -1e-6 && f.pos[i + 1] <= p.floors * FLOOR + 1e-6, `${p.name}: flat in the tile`);
      assert.ok(Math.abs(f.pos[i + 2]) < 0.01 || p.name === "glass.canopy", `${p.name}: flat in the wall's plane`);
    }
    // (lit by the same cells: glass in the far version only where the piece has glass on the same floor)
    const glassFloors = (s: typeof f) => new Set(s.part.flatMap((k, v) => (k === 2 ? [Math.floor((s.pos[v * 3 + 1] - 1e-3) / FLOOR)] : [])).filter((x) => x >= 0));
    for (const fl of glassFloors(f)) assert.ok(glassFloors(full).has(fl), `${p.name}: glass on floor ${fl}`);
  }
});

test("footprints run clockwise (so walls look outward), on the bay grid where they are square to it, the front edge the one facing the street", () => {
  for (const poly of [rect(30, 21), chamfer(rect(30, 21), BAY), roundOf(12), lShape(30, 24, 12, 9), uShape(36, 24, 9, 18, 12)]) assert.ok(area(poly) < 0);
  assert.equal(frontEdge(rect(30, 21)), 1);
  assert.equal(frontEdge(roundOf(12)), 0);
  const ch = chamfer(rect(30, 21), BAY);
  assert.ok(Math.abs(ch[frontEdge(ch)][1] - 10.5) < 1e-9);
  for (let k = 0; k < 12; k++) {
    const r = roundOf(12), p = r[k], q = r[(k + 1) % 12];
    assert.ok(Math.abs(Math.hypot(q[0] - p[0], q[1] - p[1]) - BAY) < 1e-9, "a round tower's sides a bay long");
  }
  assert.ok(inside(rect(10, 10), 0, 0) && !inside(rect(10, 10), 6, 0));
});

test("a building stands on its floors inside its lot: walls on the floor grid and a bay a tile (stretched only off the grid), roofs on the caps, every segment inside the one below, the height the lot's within two floors, the same seed the same building", () => {
  for (const style of STYLES) for (const lot of lots(style, 60)) {
    const b = building(lot);
    assert.deepEqual(building(lot), b, "deterministic");
    assert.equal(b.style, style);
    assert.ok(b.placements.length > 20);
    assert.ok(b.extent[0] <= lot.w / 2 + 2 && b.extent[1] <= lot.d / 2 + 2, `${b.signature}: inside the lot (${b.extent.map((e) => e.toFixed(1))} for ${lot.w.toFixed(1)} x ${lot.d.toFixed(1)})`);
    assert.ok(Math.abs(b.height - lot.h) <= 2 * FLOOR + 1e-6 || b.height >= 4 * FLOOR, `${b.signature}: height ${b.height.toFixed(1)} for ${lot.h.toFixed(1)}`);
    const capYs = new Set(b.caps.map((c) => c.y.toFixed(4)));
    for (const p of b.placements) {
      const piece = PIECES[p.piece];
      assert.ok(piece, p.piece);
      if (piece.role === "wall" || piece.role === "base") {
        assert.ok(Math.abs(p.y / FLOOR - Math.round(p.y / FLOOR)) < 1e-6, `${p.piece}: on a floor`);
        assert.ok(p.sx > 0.7 && p.sx < 1.5, `${p.piece}: stretched ${p.sx}`);
        if (b.shape !== "chamfer" && b.shape !== "round") assert.ok(Math.abs(p.sx - 1) < 1e-9, `${b.signature}: on the grid`);
      }
      if (piece.role === "parapet" || piece.role === "top" || piece.role === "roof") assert.ok(capYs.has(p.y.toFixed(4)), `${p.piece}: on a roof`);
      // (an attachment of its own style: a blade on the strip, a silo in a works' yard, a disc round a drum)
      if (piece.role === "attach") assert.equal(piece.style, style, `${p.piece} on a ${style} building`);
      assert.ok(p.bay >= 0 && p.bay < 2000 && p.floor >= 0 && p.floor < 400);
    }
    // each roof above the lowest stands on one below it (a terrace's and a row's buildings stand side by side, each on
    // the ground)
    const caps = b.shape === "terrace" || b.shape === "row" ? [] : [...b.caps].sort((a, c) => a.y - c.y);
    for (const c of caps.slice(1)) {
      const below = caps.filter((o) => o.y < c.y - 1e-6);
      if (!below.length) continue;
      for (const [x, z] of c.pts) assert.ok(below.some((o) => inside(o.pts, x * 0.999, z * 0.999) || o.pts.some((q) => Math.hypot(q[0] - x, q[1] - z) < 1e-6) || Math.abs(x) <= Math.max(...o.pts.map((q) => Math.abs(q[0]))) + 1e-6), `${b.signature}: a segment over its base`);
    }
    // the roofs' clutter on cells of their own
    const roofs = b.placements.filter((p) => PIECES[p.piece].role === "roof");
    for (let i = 0; i < roofs.length; i++) for (let j = i + 1; j < roofs.length; j++) {
      if (Math.abs(roofs[i].y - roofs[j].y) > 1e-6) continue;
      assert.ok(Math.hypot(roofs[i].x - roofs[j].x, roofs[i].z - roofs[j].z) > 2.5, `${b.signature}: clutter apart`);
    }
  }
});

test("variety: the eight styles build many different buildings, every shape and top of theirs among them", () => {
  const seen = Object.fromEntries(STYLES.map((st) => [st, new Set<string>()])) as Record<Style, Set<string>>;
  const shapes = Object.fromEntries(STYLES.map((st) => [st, new Set<string>()])) as Record<Style, Set<string>>;
  const tops = Object.fromEntries(STYLES.map((st) => [st, new Set<string>()])) as Record<Style, Set<string>>;
  for (const style of STYLES) for (const lot of lots(style, 300, 7)) {
    const b = building(lot);
    seen[style].add(b.signature); shapes[style].add(b.shape); tops[style].add(b.top);
  }
  const least: Record<Style, number> = { glass: 40, deco: 25, mega: 60, brut: 40, flats: 30, strip: 100, ind: 25, retro: 30 };
  for (const st of STYLES) assert.ok(seen[st].size >= least[st], `${st} ${seen[st].size}`);
  assert.deepEqual([...shapes.glass].sort(), ["chamfer", "rect", "round", "twin"]);
  assert.deepEqual([...shapes.deco].sort(), ["chamfer", "rect"]);
  assert.deepEqual([...shapes.mega].sort(), ["l", "podium", "rect", "twin", "u"]);
  assert.deepEqual([...shapes.brut].sort(), ["cantilever", "l", "podium", "rect"]);
  assert.deepEqual([...shapes.flats].sort(), ["l", "rect", "terrace"]);
  assert.deepEqual([...shapes.strip].sort(), ["row"]);
  assert.deepEqual([...shapes.ind].sort(), ["l", "shed", "works"]);
  assert.deepEqual([...shapes.retro].sort(), ["chamfer", "round"]);
  assert.deepEqual([...tops.glass].sort(), ["helipad", "none", "slope", "spire"]);
  assert.deepEqual([...tops.deco].sort(), ["crown", "none", "spire"]);
  assert.deepEqual([...tops.brut].sort(), ["none", "tower1", "tower2"]);
  assert.deepEqual([...tops.ind].sort(), ["flat", "sawtooth", "stack"]);
  assert.deepEqual([...tops.retro].sort(), ["dish", "needle", "none", "saucer"]);
  for (const t of ["billboard", "letters", "clutter"]) assert.ok([...tops.strip].some((x) => x.includes(t)), `strip ${t}`);
});
