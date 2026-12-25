// The band's stage set (src/stage.ts): every piece on the deck it stands on, inside the stage and clear of the rig's own
// fixtures, no two pieces in each other, each player's mark free and on a deck, the gear by the song's class, and the
// set drawn as a few merged meshes. Over the bands the planner writes for the repo's songs, and every class and line-up.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { MeshBasicMaterial, DoubleSide, type Mesh } from "three";
import { stageSet, buildStage, SET, BENCH, MIC as MIC_POINTS, type Band, type Gear, type Role, type StageMaterials, type StageSet } from "./stage";
import { RUG } from "./kit-detail";
import { generateShow } from "../../planner/src/rules/index.ts";

const here = path.dirname(fileURLToPath(import.meta.url));
const CLASSES = ["still", "slow", "mid", "fast", "frantic"] as const;

/** Every line-up worth a check, in every class: the repo's songs' bands, and made-up ones. */
function bands(): { name: string; band: Band }[] {
  const out: { name: string; band: Band }[] = [];
  const m = (role: Role, sings = false) => ({ role, lane: role, ...(sings ? { sings: true } : {}) });
  const ups: Record<string, Band["members"]> = {
    rock: [m("vocals"), m("guitar"), m("bass"), m("drums")],
    everyone: [m("vocals"), m("guitar"), m("bass"), m("keys"), m("synth"), m("drums")],
    grand: [m("vocals"), m("guitar"), m("bass"), m("piano"), m("drums")],
    // a keyboard with no guitarist before it
    "grand, no guitar": [m("vocals"), m("bass"), m("piano"), m("drums")], "piano trio": [m("bass"), m("piano"), m("drums")],
    "keys, no guitar": [m("vocals"), m("bass"), m("keys"), m("drums")], "keys and synth, no guitar": [m("vocals"), m("bass"), m("keys"), m("synth"), m("drums")],
    "piano singer": [m("piano", true)], "piano singer and kit": [m("piano", true), m("drums")], "guitar singer and kit": [m("guitar", true), m("drums")],
    "a cellist": [m("guitar")], "synth singer": [m("synth", true)], "a voice": [m("vocals")], dj: [m("dj")],
  };
  for (const cls of CLASSES) for (const [name, members] of Object.entries(ups)) {
    const dj = name === "dj";
    out.push({ name: `${cls} ${name}`, band: { layout: cls, electronic: dj, riser: !dj && (cls === "fast" || cls === "frantic") && members.some((x) => x.role === "drums"), members } });
  }
  for (const f of fs.readdirSync(path.join(here, "..", "..", "maps")).filter((f) => /^[a-z0-9-]+\.json$/.test(f))) {
    const map = JSON.parse(fs.readFileSync(path.join(here, "..", "..", "maps", f), "utf-8"));
    const band = (generateShow(map).sheet as { band?: Band }).band;
    if (band) out.push({ name: f, band });
  }
  return out;
}

/** A piece's footprint as a rectangle's corners on the floor (x, z): about its foot, or about `footAt` in its own frame. */
function corners(g: { at: number[]; yaw: number; foot: [number, number]; footAt?: [number, number] }): [number, number][] {
  const [w, d] = g.foot, [ox, oz] = g.footAt ?? [0, 0], c = Math.cos(g.yaw), s = Math.sin(g.yaw);
  return [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]].map(([lx, lz]) => [g.at[0] + (lx + ox) * c + (lz + oz) * s, g.at[2] - (lx + ox) * s + (lz + oz) * c] as [number, number]);
}
/** A band of a class from its roles (the first of them sings where `sings`). */
const lineup = (cls: Band["layout"], roles: Role[], sings = false): Band => ({ layout: cls, electronic: false, riser: (cls === "fast" || cls === "frantic") && roles.includes("drums"), members: roles.map((role, k) => ({ role, lane: role, ...(sings && k === 0 ? { sings: true } : {}) })) });
/** The way a mark faces on the floor (x, z). */
const facing = (yaw: number): [number, number] => [Math.sin(yaw), Math.cos(yaw)];
/** Whether two convex polygons overlap by more than `gap` (separating axes). */
function overlap(a: [number, number][], b: [number, number][], gap = 0.02): boolean {
  for (const poly of [a, b]) for (let i = 0; i < poly.length; i++) {
    const [x0, z0] = poly[i], [x1, z1] = poly[(i + 1) % poly.length];
    const nx = z1 - z0, nz = x0 - x1, l = Math.hypot(nx, nz);
    const pa = a.map(([x, z]) => (x * nx + z * nz) / l), pb = b.map(([x, z]) => (x * nx + z * nz) / l);
    if (Math.max(...pa) <= Math.min(...pb) + gap || Math.max(...pb) <= Math.min(...pa) + gap) return false;
  }
  return true;
}
/** The decks of a set: the platforms and risers, each a rectangle and its top. */
const decks = (s: StageSet) => s.items.filter((g) => g.kind === "platform" || g.kind === "riser" || g.kind === "booth-riser").map((g) => ({ g, top: g.size![1], x: [g.at[0] - g.size![0] / 2, g.at[0] + g.size![0] / 2], z: [g.at[2] - g.size![2] / 2, g.at[2] + g.size![2] / 2] }));
/** The deck a point stands on: the highest whose rectangle holds it, else the floor. */
const deckAt = (s: StageSet, x: number, z: number) => Math.max(0, ...decks(s).filter((d) => x >= d.x[0] - 1e-6 && x <= d.x[1] + 1e-6 && z >= d.z[0] - 1e-6 && z <= d.z[1] + 1e-6).map((d) => d.top));
const FLOWN = new Set(["pa"]), SIDES = new Set(["pa", "subs"]);

test("every piece stands on the deck under it, inside the stage, clear of the rig's own fixtures: behind the front lasers, in front of the deck-floor spots at the wall's foot, inside the portal (the PA and the subs outside the band's area)", () => {
  for (const { name, band } of bands()) {
    const s = stageSet(band);
    for (const g of s.items) {
      if (g.kind === "platform" || g.kind === "riser" || g.kind === "booth-riser" || FLOWN.has(g.kind)) continue;
      // a piece's whole footprint on one deck
      const ys = corners(g).map(([x, z]) => deckAt(s, x, z));
      assert.ok(ys.every((y) => Math.abs(y - g.at[1]) < 1e-6), `${name}: the ${g.kind} at ${g.at.map((v) => v.toFixed(2))} stands at ${g.at[1]}, its corners on decks at ${ys}`);
    }
    for (const g of s.items) {
      for (const [x, z] of g.kind === "platform" || g.kind === "riser" || g.kind === "booth-riser" ? [[g.at[0] - g.size![0] / 2, g.at[2] - g.size![2] / 2], [g.at[0] + g.size![0] / 2, g.at[2] + g.size![2] / 2]] : corners(g)) {
        if (!FLOWN.has(g.kind)) assert.ok(z <= -1.0 && z >= -10.2, `${name}: the ${g.kind} reaches z ${z.toFixed(2)} (the floor lasers stand at 0.3, the deck-floor spots at -10.8)`);
        if (!SIDES.has(g.kind)) assert.ok(Math.abs(x) <= 12, `${name}: the ${g.kind} reaches x ${x.toFixed(2)}`);
        else assert.ok(Math.abs(x) >= 11.6 && (g.kind !== "pa" || Math.abs(x) >= 15), `${name}: the ${g.kind} at x ${x.toFixed(2)} (the laser bar to 11.2, the towers and pillars at 13.5 to 14)`);
      }
    }
    // the PA hangs clear of the floor and the towers' heads
    for (const g of s.items.filter((x) => x.kind === "pa")) assert.ok(Math.abs(g.at[0]) - 0.6 > 14.3, `${name}: the PA at x ${g.at[0]}`);
  }
});

test("no two pieces stand in each other, and each player's mark is free (a body half a metre across), on a deck, facing the house or their instrument", () => {
  for (const { name, band } of bands()) {
    const s = stageSet(band);
    const standing = s.items.filter((g) => !["platform", "riser", "booth-riser", "pa"].includes(g.kind));
    for (let i = 0; i < standing.length; i++) for (let j = i + 1; j < standing.length; j++) {
      assert.ok(!overlap(corners(standing[i]), corners(standing[j])), `${name}: the ${standing[i].kind} at ${standing[i].at.map((v) => v.toFixed(2))} and the ${standing[j].kind} at ${standing[j].at.map((v) => v.toFixed(2))}`);
    }
    for (const m of band.members) {
      const mark = s.marks[m.role];
      assert.ok(mark, `${name}: a mark for the ${m.role}`);
      assert.ok(Math.abs(mark.at[1] - deckAt(s, mark.at[0], mark.at[2])) < 1e-6 && mark.at[1] > 0, `${name}: the ${m.role}'s mark on a deck`);
      const body = corners({ at: mark.at, yaw: mark.yaw, foot: [0.5, 0.4] });
      // the drummer sits inside the kit (on its throne), a seated player on their stool; everyone else stands clear of
      // every piece
      const seat = (g: Gear) => g.kind === "stool" && Math.hypot(g.at[0] - mark.at[0], g.at[2] - mark.at[2]) < 0.05;
      if (m.role !== "drums") for (const g of standing) if (!seat(g)) assert.ok(!overlap(body, corners(g), 0), `${name}: the ${m.role}'s mark ${mark.at.map((v) => v.toFixed(2))} in the ${g.kind} at ${g.at.map((v) => v.toFixed(2))}`);
    }
  }
});

test("the gear by the song's class (the owner: \"you've got the idea for gear perfectly\"; \"lets give them a small platform, with the drums on a second one on fast and frantic songs\"; \"yeah, raised up DJ booth\")", () => {
  const kinds = (b: Band) => stageSet(b).items.map((g) => g.kind);
  const all = bands();
  const of = (n: string) => all.find((x) => x.name === n)!.band;
  // a still song: a small platform, the player's instrument, a wedge; no backline, no PA
  const still = kinds(of("still piano singer"));
  assert.ok(still.includes("platform") && still.includes("grand") && still.includes("boom") && !still.includes("pa"));
  assert.ok(stageSet(of("still piano singer")).items.find((g) => g.kind === "platform")!.size![0] < SET.platform.band.halfX * 2, "the still platform is the smaller");
  assert.ok(kinds(of("still guitar singer and kit")).includes("kit") && kinds(of("still guitar singer and kit")).includes("stool"));
  // the amps grow with the class
  const amps = (cls: string) => kinds(of(`${cls} rock`)).filter((k) => ["combo", "bass-combo", "half-stack", "stack", "bass-rig"].includes(k)).sort().join(",");
  assert.equal(amps("slow"), "bass-combo,combo");
  assert.equal(amps("mid"), "bass-rig,half-stack");
  assert.equal(amps("fast"), "bass-rig,stack");
  assert.equal(amps("frantic"), "bass-rig,bass-rig,stack,stack", "frantic: two a player");
  // the riser, the PA and the subs on fast and frantic songs; frantic's walls of cabinets
  for (const cls of CLASSES.filter((c) => c !== "still")) {
    const k = kinds(of(`${cls} rock`));
    const loud = cls === "fast" || cls === "frantic";
    assert.equal(k.includes("riser"), loud, `${cls} riser`);
    assert.equal(k.filter((x) => x === "pa").length, loud ? 2 : 0, `${cls} PA`);
    assert.equal(k.filter((x) => x === "subs").length, loud ? 2 : 0, `${cls} subs`);
    assert.equal(k.filter((x) => x === "cab-wall").length, cls === "frantic" ? 2 : 0, `${cls} walls`);
  }
  const fast = stageSet(of("fast rock"));
  assert.equal(fast.marks.drums!.at[1], SET.riser.top, "the drums up on their riser");
  assert.equal(stageSet(of("mid rock")).marks.drums!.at[1], SET.platform.top, "a mid song's drums on the platform");
  // an electronic song: the booth on its riser, the DJ behind it; no band platform, no cabinets
  for (const cls of CLASSES) {
    const s = stageSet(of(`${cls} dj`));
    const k = s.items.map((g) => g.kind);
    assert.ok(k.includes("booth-riser") && k.includes("booth") && !k.includes("platform") && !k.includes("cab-wall"), cls);
    assert.equal(s.marks.dj!.at[1], SET.booth.top);
    const booth = s.items.find((g) => g.kind === "booth")!;
    assert.ok(s.marks.dj!.at[2] < booth.at[2], "the DJ behind the booth, facing the house");
  }
  // a slow song's piano is a grand; a mid song's keys a keyboard on a stand
  assert.ok(kinds(of("slow grand")).includes("grand"));
  assert.ok(kinds(of("mid everyone")).includes("keys") && kinds(of("mid everyone")).includes("synth"));
});

test("the set is drawn as one merged mesh a material, small enough for the frame budget, and the same set twice is the same mesh", () => {
  const mat = () => new MeshBasicMaterial();
  const M: StageMaterials = { cloth: mat(), deck: mat(), grille: mat(), metal: mat(), white: mat(), gloss: mat(), led: mat(), shell: mat(), head: mat(), front: mat(), hoop: mat(), cymbal: new MeshBasicMaterial({ side: DoubleSide }), stand: mat(), seat: mat() };
  let most = 0;
  for (const { name, band } of bands()) {
    const g = buildStage(stageSet(band), M);
    const meshes = g.children as Mesh[];
    assert.ok(meshes.length <= Object.keys(M).length, `${name}: ${meshes.length} meshes`);
    assert.equal(new Set(meshes.map((m) => m.material)).size, meshes.length, `${name}: one mesh a material`);
    const tris = meshes.reduce((n, m) => n + m.geometry.attributes.position.count / 3, 0);
    most = Math.max(most, tris);
    for (const m of meshes) assert.ok(!Array.from(m.geometry.attributes.position.array as Float32Array).some((v) => !Number.isFinite(v)), `${name}: finite`);
  }
  assert.ok(most > 1000 && most < 60000, `the busiest set has ${most} triangles`);
  const a = buildStage(stageSet(bands()[0].band), M), b = buildStage(stageSet(bands()[0].band), M);
  assert.deepEqual((a.children as Mesh[]).map((m) => m.geometry.attributes.position.count), (b.children as Mesh[]).map((m) => m.geometry.attributes.position.count));
});

test("a show without a band, or `?band=0`, draws no set (the page builds it only from the sheet's `band`); the players on it unless `?players=0`, the pieces they move left out of the set drawn still; the kit rebuilt unless `?detail=0` (the band's to play, or at rest in the set drawn alone), its small detail by the shot's start", () => {
  const main = fs.readFileSync(path.join(here, "main.ts"), "utf-8");
  assert.match(main, /const bandSet = sheet\.band && params\.get\("band"\) !== "0" \? stageSet\(sheet\.band\) : null;/);
  assert.match(main, /if \(sheet\.band && bandSet\) \{/);
  assert.match(main, /players = params\.get\("players"\) !== "0" && !!map;/);
  assert.match(main, /const rebuilt: GearKind\[\] = detail \? \[\.\.\.DETAIL_KINDS, "kit"\] : \[\];\n\s*const still = buildStage\(set, mats, \{ skip: \[\.\.\.\(players \? MOVING : \[\]\), \.\.\.rebuilt\] \}\);\n\s*rig\.scene\.add\(still\);/);
  // the rebuilt backline (src/set-detail.ts), less what a player holds
  assert.match(main, /if \(detail\) \{ const sd = buildSetDetail\(set, propMats!, \{ kinds: DETAIL_KINDS\.filter\(\(k\) => !players \|\| !MOVING\.includes\(k\)\), across: SET\.wall\.across \}\); rig\.scene\.add\(sd\.group\); fines\.push\(\.\.\.sd\.pieces\); /);
  // the rebuilt kit (src/kit-detail.ts): the band's where it plays, at rest in the set alone; `?detail=0` neither
  assert.match(main, /const detail = params\.get\("detail"\) !== "0";/);
  assert.match(main, /rig\.bandMaterials\(mats\), \{ kind: musicKind, \.\.\.\(detail \? \{ kit: drums \? \(\) => detailedKit\(drums\.at\) : undefined, guitar: detailedGuitar, stand: \(g\) => standDetail\(propMats!, g, set\), mic: \(\) => micDetail\(propMats!\) \} : \{\}\), figure: people \? playerMade : undefined \}\);/);
  // the players rebuilt (src/figure-detail.ts) unless `?people=0`: each by its role and its own character, the band's
  // materials shared between them
  assert.match(main, /const people = params\.get\("people"\) !== "0";/);
  assert.match(main, /\(role, drawn\) => \{ const ch = wardrobe \? drawn : \{ \.\.\.drawn, outfit: PLAIN_OUTFIT \}; return buildFigureDetail\(personMaterials\(lights, shineRoom, coloursOf\(ch\.tone, ch\.hairTone, finish\.shirts\[role\], ch\.fem, finish\.jeans, ch\.outfit\), peopleMade, shadows\), personLook\(role, cuts \? ch : \{ \.\.\.ch, cut: ch\.hair \}\)\); \};/);
  assert.match(main, /\} else if \(detail\) \{[^}]*for \(const g of set\.items\) if \(g\.kind === "kit"\) \{ const k = detailedKit\(g\.at\);/);
  // its small detail by the camera the shot started on (a camera picked by hand is its own start), each frame it is drawn
  assert.match(main, /const from = preset \? preset\.pos : shotCamera\(show\.camera, camT, show\.window\.start\); const flyingNow = transport\.manualCamera === "free"; for \(const k of fines\) k\.fine\.visible = flyingNow \|\| fineFrom\(from, k\.at, k\.reach\);/);
  assert.match(main, /lights\.commit\(\);\n\s*if \(roomBuilt \|\| fines\.length \|\| \(people && bandRig\)\) roomGlow\(lights, shineRoom\);/);
  assert.match(main, /bandRig\?\.update\(t\);/);
});

export type { Gear };

test("every singing player has a mic whose tip is before their mouth (MIC: a standing singer's stand, a seated or keyboard singer's boom), and a still player who does not sing a boom at the instrument", () => {
  const MICS = MIC_POINTS;
  for (const { name, band } of bands()) {
    const s = stageSet(band);
    const tips = s.items.filter((g) => g.kind === "mic" || g.kind === "boom").map((g) => [g.at[0] + g.aim![0], g.at[1] + g.aim![1], g.at[2] + g.aim![2]] as [number, number, number]);
    const point = (mark: { at: number[]; yaw: number }, q: number[]) => [mark.at[0] + q[0] * Math.cos(mark.yaw) + q[2] * Math.sin(mark.yaw), mark.at[1] + q[1], mark.at[2] - q[0] * Math.sin(mark.yaw) + q[2] * Math.cos(mark.yaw)];
    const has = (p: number[]) => tips.some((t) => Math.hypot(t[0] - p[0], t[1] - p[1], t[2] - p[2]) < 1e-6);
    const small = band.layout === "still" && band.members.filter((m) => m.role !== "drums").length <= 1;
    for (const m of band.members) {
      const mark = s.marks[m.role];
      if (!mark) continue;
      if (m.role === "vocals") assert.ok(has(point(mark, MICS.stand)), `${name}: the singer's mic at their mouth`);
      if (small && m.sings) assert.ok(has(point(mark, m.role === "piano" ? MICS.bench : m.role === "synth" ? MICS.keys : MICS.stool)), `${name}: the ${m.role}'s boom at their mouth`);
      if (small && !m.sings && (m.role === "guitar" || m.role === "bass")) assert.ok(has(point(mark, MICS.instrument)), `${name}: a boom at the instrument`);
    }
  }
});

test("a kit's footprint is its rug, the drums before the drummer (it was a box about the throne, and the drums' own front stood outside it); a grand's bench stands whole on the platform, a body's room from its edge, in every line-up with a grand", () => {
  const kit = stageSet(lineup("mid", ["vocals", "guitar", "bass", "drums"])).items.find((g) => g.kind === "kit")!;
  assert.ok(Math.abs(kit.foot[0] - (RUG.x[1] - RUG.x[0])) < 1e-9 && Math.abs(kit.foot[1] - (RUG.z[1] - RUG.z[0])) < 1e-9, `the rug's size: ${kit.foot}`);
  assert.ok(Math.abs(kit.footAt![0] - (RUG.x[0] + RUG.x[1]) / 2) < 1e-9 && Math.abs(kit.footAt![1] - (RUG.z[0] + RUG.z[1]) / 2) < 1e-9, `the rug's middle: ${kit.footAt}`);
  // (the test's own corners follow it: the rug's front edge before the throne, its back behind)
  const zs = corners(kit).map((c) => c[1] - kit.at[2]);
  assert.ok(Math.abs(Math.max(...zs) - RUG.z[1]) < 1e-9 && Math.abs(Math.min(...zs) - RUG.z[0]) < 1e-9);
  let grands = 0;
  for (const { name, band } of bands()) {
    const s = stageSet(band), grand = s.items.find((g) => g.kind === "grand");
    if (!grand) continue;
    grands++;
    const deck = decks(s).find((d) => d.g.kind === "platform")!;
    const bench = corners({ at: grand.at, yaw: grand.yaw, foot: BENCH.foot, footAt: [BENCH.x, 0] });
    for (const [x, z] of bench) assert.ok(x > deck.x[0] + 0.45 && x < deck.x[1] - 0.45 && z > deck.z[0] + 0.45 && z < deck.z[1] - 0.45, `${name}: the bench's corner at ${x.toFixed(2)}, ${z.toFixed(2)} (the platform ${deck.x.map((v) => v.toFixed(1))} by ${deck.z.map((v) => v.toFixed(1))})`);
    // the pianist sits on it, facing along the grand to its tail
    const mark = s.marks.piano!;
    assert.ok(Math.hypot(mark.at[0] - (bench[0][0] + bench[2][0]) / 2, mark.at[2] - (bench[0][1] + bench[2][1]) / 2) < 1e-9, `${name}: the pianist's mark is the bench's middle`);
    const f = facing(mark.yaw), tail = [grand.at[0] - mark.at[0], grand.at[2] - mark.at[2]], l = Math.hypot(tail[0], tail[1]);
    assert.ok((f[0] * tail[0] + f[1] * tail[1]) / l > 1 - 1e-9, `${name}: facing the grand`);
    // side-on to the house or turned to it a little, never away
    assert.ok(f[0] > 0.9 && f[1] > -1e-9, `${name}: the pianist faces ${f.map((v) => v.toFixed(2))}`);
  }
  assert.ok(grands >= 20, `${grands} line-ups with a grand`);
});

test("a still song's grand and kit stand side by side (the owner, of the kit behind the grand: \"we should review the positioning, as seen here with the piano and drums on A Way Away\"): from the house the kit clear of the grand, the singer the house's left and forward, the drummer the right and further back, each turned a little to the other; a grand alone in the platform's middle, side-on; any other player's kit behind them", () => {
  const duo = stageSet(lineup("still", ["piano", "drums"], true));
  const grand = duo.items.find((g) => g.kind === "grand")!, kit = duo.items.find((g) => g.kind === "kit")!;
  const gx = corners(grand).map((c) => c[0]), kx = corners(kit).map((c) => c[0]);
  assert.ok(Math.max(...gx) < Math.min(...kx) - 0.4, `seen from the house, the kit's rug clear of the grand, room to walk between (${Math.max(...gx).toFixed(2)}, ${Math.min(...kx).toFixed(2)})`);
  const piano = duo.marks.piano!, drums = duo.marks.drums!;
  assert.ok(piano.at[0] < -2 && drums.at[0] > 1.5, "each on their own half of the platform");
  assert.ok(Math.abs((Math.min(...gx, piano.at[0]) + Math.max(...kx)) / 2) < 0.4, "the two about the platform's middle");
  assert.ok(piano.at[2] > drums.at[2] + 1, "the singer forward of the drummer");
  const pf = facing(piano.yaw), df = facing(drums.yaw);
  assert.ok(pf[1] > 0.1 && pf[1] < 0.4, `the singer turned a little to the house (${pf[1].toFixed(2)})`);
  assert.ok(df[0] < -0.1 && df[0] > -0.4 && df[1] > 0.9, `the drummer facing the house, turned a little to the singer (${df.map((v) => v.toFixed(2))})`);
  assert.equal(kit.yaw, drums.yaw, "the kit turned as its drummer sits");
  assert.deepEqual(kit.at, drums.at);
  // a grand alone: as it was, in the platform's middle, side-on
  const solo = stageSet(lineup("still", ["piano"], true)), alone = solo.items.find((g) => g.kind === "grand")!;
  assert.deepEqual([alone.at, alone.yaw], [[SET.still.at[0] + 0.3, SET.platform.top, SET.still.at[1] - 0.5], 0]);
  assert.ok(Math.abs(solo.marks.piano!.yaw - Math.PI / 2) < 1e-12, "side-on");
  const boom = solo.items.find((g) => g.kind === "boom")!, tip = [boom.at[0] + boom.aim![0], boom.at[2] + boom.aim![2]];
  assert.ok(Math.abs(boom.at[0] - tip[0]) < 1e-9 && Math.abs(boom.at[2] - (tip[1] + 0.85)) < 1e-9, "its boom's foot before the mic's tip, toward the house");
  // the boom turns with the pianist: on their right (the house's side), as far from the tip
  const b2 = duo.items.find((g) => g.kind === "boom")!, right = [-Math.cos(piano.yaw), Math.sin(piano.yaw)];
  assert.ok(Math.abs(Math.hypot(b2.aim![0], b2.aim![2]) - 0.85) < 1e-9 && (-b2.aim![0] * right[0] - b2.aim![2] * right[1]) > 0.85 - 1e-9, "the duo's boom from the pianist's right");
  // any other still player: the kit behind them, square to the house
  for (const role of ["guitar", "synth", "vocals"] as Role[]) {
    const s = stageSet(lineup("still", [role, "drums"], true));
    assert.deepEqual([s.marks.drums!.at, s.marks.drums!.yaw], [[SET.still.drums[0], SET.platform.top, SET.still.drums[1]], 0], role);
    assert.ok(s.marks.drums!.at[2] < s.marks[role]!.at[2] - 2 && Math.abs(s.marks[role]!.at[0]) < 0.5, `${role}: in the middle, the kit behind`);
  }
});

test("a keyboard with no guitarist before it stands forward, in the guitarist's place across from the bassist (a grand on a slow song, a keyboard on its stand on the others); behind a guitarist it keeps the back corner; nobody else moves", () => {
  for (const cls of ["slow", "mid", "fast", "frantic"] as const) for (const role of ["piano", "keys"] as Role[]) {
    const kind = role === "piano" ? "grand" : "keys";
    const without = stageSet(lineup(cls, ["vocals", "bass", role, "synth", "drums"])), behind = stageSet(lineup(cls, ["vocals", "guitar", "bass", role, "synth", "drums"]));
    const a = without.items.find((g) => g.kind === kind)!, b = behind.items.find((g) => g.kind === kind)!;
    const bass = without.marks.bass!.at, guitar = behind.marks.guitar!.at;
    assert.ok(Math.abs(a.at[0] + bass[0]) < 0.6 && Math.abs(a.at[2] - bass[2]) < 0.8, `${cls} ${role}: across from the bassist, level with them (${a.at.map((v) => v.toFixed(2))})`);
    assert.ok(Math.hypot(a.at[0] - guitar[0], a.at[2] - guitar[2]) < 0.8, `${cls} ${role}: where a guitarist would stand`);
    assert.ok(b.at[0] < guitar[0] - 1 && b.at[2] < guitar[2] - 0.7, `${cls} ${role}: behind a guitarist, outside them and upstage (${b.at.map((v) => v.toFixed(2))})`);
    assert.ok(behind.marks[role]!.at[0] < guitar[0] - 1.5 && behind.marks[role]!.at[2] < guitar[2] - 1, `${cls} ${role}: its player too`);
    assert.equal(a.yaw, b.yaw, `${cls} ${role}: turned the same`);
    for (const r of ["vocals", "bass", "synth", "drums"] as Role[]) assert.deepEqual(without.marks[r], behind.marks[r], `${cls} ${role}: the ${r} where they were`);
  }
});
