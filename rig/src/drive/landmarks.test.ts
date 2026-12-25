// The night drive's landmarks, planned (landmarks-plan.ts), on the repo's song maps.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { driveSong } from "./song.ts";
import { frameAt, ROAD_HALF } from "./route.ts";
import { planCrossings, planGantries, planExits, crossingPath, BARRIER_TOP } from "./freeway-plan.ts";
import { planLandmarks, towerMoment, cableY, SPAN_LEAST, SPAN_MOST, BRIDGE_SECTION, BRIDGE_END, type Landmarks } from "./landmarks-plan.ts";

const maps = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "maps");
const SLUGS = fs.readdirSync(maps).filter((f) => /^[a-z0-9-]+\.json$/.test(f)).map((f) => f.slice(0, -5));
const songs = SLUGS.map((slug) => {
  const r = driveSong(JSON.parse(fs.readFileSync(path.join(maps, `${slug}.json`), "utf-8"))).route;
  const crossings = planCrossings(r), exits = planExits(r, planGantries(r));
  const avoid: [number, number][] = [...crossings.flatMap((c) => crossingPath(r, c)), ...exits.flatMap((e) => e.pts.map((q) => [q.x, q.z] as [number, number]))];
  return { slug, r, avoid, lm: planLandmarks(r, avoid) };
});
const near = (xs: Float64Array, zs: Float64Array, x: number, z: number) => {
  let d = Infinity;
  for (let k = 0; k < xs.length; k++) d = Math.min(d, Math.hypot(xs[k] - x, zs[k] - z));
  return d;
};
const tunnelBy = (r: (typeof songs)[number]["r"], s: number, reach: number) => r.sections.some((q) => q.district === "tunnel" && q.s1 > s - reach && q.s0 < s + reach);

test("the supertall: ahead of its moment's start (450 to 1000 m, within 19 degrees), clear of the road and the freeway's paths, no tunnel by it", () => {
  let n = 0;
  for (const { slug, r, avoid, lm } of songs) {
    const t = lm.tower;
    if (!t) continue;
    n++;
    assert.equal(towerMoment(r), t.sec, slug);
    const v = frameAt(r, t.from), dx = t.x - v.x, dz = t.z - v.z;
    const along = dx * v.fx + dz * v.fz, across = dx * v.rx + dz * v.rz;
    assert.ok(along >= 400 && Math.hypot(along, across) < 1200 && Math.atan2(Math.abs(across), along) <= 0.33 + 1e-9, `${slug}: ${along.toFixed(0)} ahead, ${across.toFixed(0)} across`);
    const reach = (t.w / 2) * Math.SQRT2;
    assert.ok(near(r.x, r.z, t.x, t.z) > reach + ROAD_HALF + 10, `${slug}: the tower on the road`);
    for (const [x, z] of avoid) assert.ok(Math.hypot(x - t.x, z - t.z) > reach + ROAD_HALF + 10, `${slug}: the tower on a path`);
    assert.ok(!tunnelBy(r, t.s, 150), `${slug}: the tower by a tunnel`);
    assert.ok(t.h >= 380 && t.h <= 540 && t.w >= 38 && t.w <= 50);
  }
  // (nearly every song has one)
  assert.ok(n >= songs.length * 0.8, `${n} of ${songs.length}`);
});

test("the stadium: in about three songs in five, beside the outskirts or the highway, its wall clear of the road by 10 m and more", () => {
  let n = 0;
  for (const { slug, r, avoid, lm } of songs) {
    const st = lm.stadium;
    if (!st) continue;
    n++;
    assert.ok(st.sec.district === "outskirts" || st.sec.district === "highway", slug);
    const f = frameAt(r, st.s), hx = st.wide / 2 + ROAD_HALF + 10 - 0.5, hz = st.long / 2 + ROAD_HALF + 10 - 0.5;
    const out = (x: number, z: number) => {
      const dx = x - st.x, dz = z - st.z, a = (dx * f.rx + dz * f.rz) / hx, b = (dx * f.fx + dz * f.fz) / hz;
      return a * a + b * b > 1;
    };
    for (let k = 0; k < r.x.length; k++) assert.ok(out(r.x[k], r.z[k]), `${slug}: the stadium on the road`);
    for (const [x, z] of avoid) assert.ok(out(x, z), `${slug}: the stadium on a path`);
    assert.ok(!tunnelBy(r, st.s, 200), slug);
    // (clear of the supertall)
    if (lm.tower) assert.ok(Math.hypot(lm.tower.x - st.x, lm.tower.z - st.z) > st.long / 2 + lm.tower.w, `${slug}: the stadium on the tower`);
  }
  assert.ok(n >= songs.length * 0.3 && n <= songs.length * 0.85, `${n} of ${songs.length}`);
});

test("the bridge: on a waterfront long enough (BRIDGE_SECTION), its span 300 to 620 m, the road level over it, the cable above the barriers and low at the middle", () => {
  let n = 0;
  for (const { slug, r, lm } of songs) {
    const br = lm.bridge;
    const long = r.sections.some((q) => q.district === "waterfront" && Math.min(q.s1, r.length) - q.s0 >= BRIDGE_SECTION);
    if (!br) continue;
    n++;
    assert.ok(long, slug);
    assert.equal(br.sec.district, "waterfront");
    assert.ok(br.a0 >= br.sec.s0 + BRIDGE_END - 1 && br.b1 <= br.sec.s1 - BRIDGE_END + 1, `${slug}: the bridge past its section`);
    assert.ok(br.b - br.a >= SPAN_LEAST - 1e-6 && br.b - br.a <= SPAN_MOST + 1e-6, `${slug}: span ${br.b - br.a}`);
    let y0 = Infinity, y1 = -Infinity;
    for (let s = br.a0; s <= br.b1; s += 2) {
      const y = frameAt(r, s).y, c = cableY(r, br, s);
      y0 = Math.min(y0, y); y1 = Math.max(y1, y);
      assert.ok(c - y >= BARRIER_TOP + 1.2, `${slug}: the cable ${(c - y).toFixed(2)} m over the road at ${s.toFixed(0)}`);
      assert.ok(c <= Math.max(frameAt(r, br.a).y, frameAt(r, br.b).y) + br.top, `${slug}: the cable over the towers`);
    }
    assert.ok(y1 - y0 < 2, `${slug}: the road climbs on the bridge`);
    const mid = (br.a + br.b) / 2;
    assert.ok(cableY(r, br, mid) - frameAt(r, mid).y < 3, slug);
  }
  // (every song with a waterfront long enough has one)
  const can = songs.filter(({ r }) => r.sections.some((q) => q.district === "waterfront" && Math.min(q.s1, r.length) - q.s0 >= BRIDGE_SECTION + 60)).length;
  assert.ok(n >= can, `${n} bridges for ${can} songs`);
  console.log(`bridges ${n} of ${songs.length}`);
});

test("the same song, the same landmarks", () => {
  for (const { r, avoid, lm } of songs.slice(0, 6)) {
    const again: Landmarks = planLandmarks(r, avoid);
    assert.deepEqual(JSON.stringify({ ...again, tower: again.tower && { ...again.tower, sec: 0 }, stadium: again.stadium && { ...again.stadium, sec: 0 }, bridge: again.bridge && { ...again.bridge, sec: 0 } }),
      JSON.stringify({ ...lm, tower: lm.tower && { ...lm.tower, sec: 0 }, stadium: lm.stadium && { ...lm.stadium, sec: 0 }, bridge: lm.bridge && { ...lm.bridge, sec: 0 } }));
  }
});
