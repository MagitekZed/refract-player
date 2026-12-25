// The night drive's landmarks (the world plan's phase 4, docs/DRIVE-WORLD-PLAN.md section 2): the supertall, the
// stadium and the bridge that landmarks-plan.ts places, built from the kit's pieces and their own and drawn as the
// buildings are (kit-draw.ts), but in full at every distance: each is one of a kind, and seen from far off.
//   - the supertall: a kit building (glass, Art Deco or retro-futurist) on a big lot, its top asked for (a spire, a
//     crown, a needle or a saucer), bands of light round its top floors, every window lit at the most;
//   - the stadium: an oval wall, ribbed, with lit gates and a band of light near its top; a roof ring with the lights
//     under it, or an open bowl with four masts; the stands in tiers; the pitch's lines lit;
//   - the bridge: two towers either side of the road in three stages, lit up their inner faces, beacons on top; the
//     main cables from the anchorages over the towers and down to the deck at the middle; a hanger every 10 m with a
//     light at its top (a string of them along each cable); the deck's edge girders carrying them; no pylons under the
//     main span (freeway.ts leaves them out).
import { Color, Float32BufferAttribute, Group, Matrix4, Mesh, type Material } from "three";
import { Soup, BAY, FLOOR, NONE, DIM, BRIGHT, atY, vertical, type V3 } from "./kit-geo.ts";
import { PIECES, type Piece } from "./kit-pieces.ts";
import { building, type Building, type Placement } from "./kit-build.ts";
import { drawBuildings, type Sited, type KitUniforms } from "./kit-draw.ts";
import { frameAt, type Route, type RouteSection } from "./route.ts";
import { DECK_SLAB, DECK_EDGE } from "./freeway-plan.ts";
import { cableY, BRIDGE_LAT, type Landmarks, type Bridge, type Supertall, type Stadium } from "./landmarks-plan.ts";

export * from "./landmarks-plan.ts";

// ---------------------------------------------------------------------------------------------------------------------
// the pieces

/** A crown's band of light: a bay long, 1.2 m tall (a pixel or two from 700 m), standing out from the wall (in a wall's
 *  frame: its face on z = 0). */
function band(): Soup {
  return new Soup().box(0, 0, 0, BAY, 1.2, 0.5, "light", NONE, "z0");
}

/** The stadium's wall's radius before the placement squeezes it to an oval (m), and its sides. */
const SR = 100, SN = 64;
/** A quad on the ground (y), its corners in any order round it: wound to face up. */
function flat(s: Soup, pts: [number, number][], y: number, part: "light" | "shell"): void {
  const [a, b, c, d] = pts.map(([x, z]) => [x, y, z] as V3);
  const up = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]);
  if (up >= 0) s.quad(a, b, c, d, part, NONE, NONE, NONE, NONE);
  else s.quad(d, c, b, a, part, NONE, NONE, NONE, NONE);
}
/** A line on the ground from (x0, z0) to (x1, z1), w wide. */
function line(s: Soup, x0: number, z0: number, x1: number, z1: number, w: number, y: number): void {
  const L = Math.hypot(x1 - x0, z1 - z0), nx = (-(z1 - z0) / L) * (w / 2), nz = ((x1 - x0) / L) * (w / 2);
  flat(s, [[x0 + nx, z0 + nz], [x1 + nx, z1 + nz], [x1 - nx, z1 - nz], [x0 - nx, z0 - nz]], y, "light");
}

/** The stadium, its wall a circle SR across (the placement squeezes it: across by 0.78 of its length). With a roof: a
 *  ring in to the opening, lights under its inner edge; without: an open bowl, its rim lit (masts stand round it). */
function stadium(roof: boolean): Soup {
  const s = new Soup(), R = SR, top = roof ? 30 : 22;
  // the lower wall, ribbed, to the concourse's lip
  s.lathe(0, 0, [[R - 2, 0], [R - 2, 9]], SN, "shell", (i) => (i ? BRIGHT : NONE), DIM, 0, true);
  s.lathe(0, 0, [[R - 2, 9], [R + 0.8, 9], [R + 0.8, 10.2], [R - 1.5, 10.2]], SN, "shell", (i) => (i === 1 || i === 2 ? BRIGHT : NONE), NONE, 0, true);
  // the upper wall, flaring a little, a band of light near its top
  s.lathe(0, 0, [[R - 1.5, 10.2], [R - 0.5, top]], SN, "shell", (i) => (i ? BRIGHT : DIM), DIM, 0, true);
  const rAt = (y: number) => R - 1.5 + (y - 10.2) / (top - 10.2) + 0.1;
  s.lathe(0, 0, [[rAt(top - 3.6), top - 3.6], [rAt(top - 2.2), top - 2.2]], SN, "light", () => NONE, NONE, 0, true);
  if (roof) {
    // the roof ring: its fascia, its top in to the opening, the lights under its inner edge
    s.lathe(0, 0, [[R - 0.5, top], [R + 1.5, top], [R + 1.5, top + 1.2], [R - 30, top + 2.4]], SN, "shell", (i) => (i === 1 || i === 3 ? BRIGHT : i === 2 ? DIM : NONE), NONE, 0, true);
    s.lathe(0, 0, [[R - 29.6, top + 2.2], [R - 29.6, top + 1.1]], SN, "light", () => NONE, NONE, 0, true);
  } else {
    s.lathe(0, 0, [[R - 0.5, top], [R - 3, top]], SN, "shell", (i) => (i ? DIM : BRIGHT), NONE, 0, true);
  }
  // the stands, from under the wall's top down to the pitch, a line at every tier
  const st: [number, number][] = [];
  for (let k = 0; k <= 6; k++) st.push([R - 3 - k * 6.2, top - 0.5 - (k * (top - 2.5)) / 6]);
  s.lathe(0, 0, st, SN, "shell", () => DIM, NONE, 0, true);
  // the floor, and the pitch's lines (drawn wide across x: the placement squeezes x by 0.78)
  s.lathe(0, 0, [[st[6][0], 2], [0.01, 2]], SN, "shell", () => NONE, NONE, 0, true);
  const y = 2.08, sq = 0.78, X = 34 / sq, Z = 52.5, w = 0.4;
  line(s, -X, -Z, -X, Z, w / sq, y); line(s, X, -Z, X, Z, w / sq, y);
  line(s, -X, -Z, X, -Z, w, y); line(s, -X, Z, X, Z, w, y); line(s, -X, 0, X, 0, w, y);
  for (const e of [-1, 1]) {
    const bx = 20.15 / sq, bz = e * (Z - 16.5);
    line(s, -bx, bz, bx, bz, w, y); line(s, -bx, bz, -bx, e * Z, w / sq, y); line(s, bx, bz, bx, e * Z, w / sq, y);
  }
  for (let k = 0; k < 32; k++) {
    const a0 = (k / 32) * Math.PI * 2, a1 = ((k + 1) / 32) * Math.PI * 2;
    line(s, (Math.cos(a0) * 9.15) / sq, Math.sin(a0) * 9.15, (Math.cos(a1) * 9.15) / sq, Math.sin(a1) * 9.15, w, y);
  }
  // eight lit gates in the lower wall
  const P = (a: number, r: number, yy: number): V3 => [Math.cos(a) * r, yy, -Math.sin(a) * r];
  for (let k = 0; k < 8; k++) {
    const a = ((k + 0.5) / 8) * Math.PI * 2, da = 4 / (R - 2), r = R - 1.95;
    s.quad(P(a - da, r, 0), P(a + da, r, 0), P(a + da, r, 5.5), P(a - da, r, 5.5), "lobby", NONE, BRIGHT, BRIGHT, BRIGHT);
  }
  return s;
}

/** A floodlight mast: a column, its corners lit, a bank of white lights at its top looking +z (lit on its back too:
 *  the glow seen from outside the stadium), a beacon over it. */
function floodMast(): Soup {
  const s = new Soup();
  s.box(-0.7, 0, -0.7, 0.7, 52, 0.7, "trim", (a, b) => (vertical(a, b) ? BRIGHT : NONE), "y0");
  s.box(-5.6, 51.5, -0.8, 5.6, 58.4, 0.3, "shell", BRIGHT);
  s.quad([-5.2, 51.9, 0.32], [5.2, 51.9, 0.32], [5.2, 58, 0.32], [-5.2, 58, 0.32], "lobby", NONE, NONE, NONE, NONE);
  s.quad([5.2, 51.9, -0.82], [-5.2, 51.9, -0.82], [-5.2, 58, -0.82], [5.2, 58, -0.82], "lobby", NONE, NONE, NONE, NONE);
  s.box(-0.25, 58.4, -0.25, 0.25, 59, 0.25, "beacon");
  return s;
}

/** The landmarks' haze: the fog this much as thick on them (kitMaterial's `haze`). */
export const LANDMARK_HAZE = 0.33;

export const LANDMARK: Record<string, Piece> = Object.fromEntries(([
  { name: "lm.band", style: "any", role: "attach", bays: 1, floors: 0, height: 1.2, make: band },
  { name: "lm.stadium", style: "any", role: "attach", bays: 0, floors: 0, height: 32.4, foot: [2 * SR, 2 * SR], make: () => stadium(true) },
  { name: "lm.bowl", style: "any", role: "attach", bays: 0, floors: 0, height: 22, foot: [2 * SR, 2 * SR], make: () => stadium(false) },
  { name: "lm.mast", style: "any", role: "attach", bays: 0, floors: 0, height: 58.6, foot: [10.4, 1.1], make: floodMast },
] as Piece[]).map((p) => [p.name, p]));
const CATALOGUE: Record<string, Piece> = { ...PIECES, ...LANDMARK };

// ---------------------------------------------------------------------------------------------------------------------
// the supertall and the stadium: kit buildings

/** The supertall: its kit building, its top asked for, and the bands of light round its top floors. */
export function supertallBuilding(t: Supertall): Building {
  const top = t.style === "glass" ? "spire" : t.style === "deco" ? (t.seed % 2 ? "spire" : "crown") : t.seed % 3 ? "needle" : "saucer";
  const b = building({ w: t.w, d: t.w, h: t.h, seed: t.seed, style: t.style, top });
  const capY = Math.max(...b.caps.map((c) => c.y));
  const cap = b.caps.find((c) => c.y === capY)!;
  const below = b.caps.filter((c) => c.y < capY - 0.5).map((c) => c.y);
  const base = below.length ? Math.max(...below) : 0;
  const bands: Placement[] = [];
  for (let k = 0; k < 5; k++) {
    const y = capY - 1.6 - k * 2 * FLOOR;
    if (y < base + FLOOR) break;
    cap.pts.forEach((p, i) => {
      const q = cap.pts[(i + 1) % cap.pts.length], L = Math.hypot(q[0] - p[0], q[1] - p[1]);
      const n = Math.max(1, Math.round(L / BAY)), sx = L / (n * BAY), dx = (q[0] - p[0]) / L, dz = (q[1] - p[1]) / L;
      for (let j = 0; j < n; j++) bands.push({ piece: "lm.band", x: p[0] + dx * j * BAY * sx, y, z: p[1] + dz * j * BAY * sx, rot: Math.atan2(-dz, dx), sx, sy: 1, sz: 1, floor: 0, bay: 0 });
    });
  }
  return { ...b, placements: [...b.placements, ...bands] };
}

/** The stadium's pieces in its own frame (x across the road, -z along it): the oval, and an open bowl's four masts. */
export function stadiumPlacements(st: Stadium): Placement[] {
  const out: Placement[] = [{ piece: st.roof ? "lm.stadium" : "lm.bowl", x: 0, y: 0, z: 0, rot: 0, sx: st.wide / (2 * SR), sy: 1, sz: st.long / (2 * SR), floor: 0, bay: 0 }];
  if (!st.roof) for (let k = 0; k < 4; k++) {
    const a = Math.PI / 4 + (k * Math.PI) / 2, x = Math.cos(a) * (st.wide / 2) * 1.07, z = Math.sin(a) * (st.long / 2) * 1.07;
    out.push({ piece: "lm.mast", x, y: 0, z, rot: Math.atan2(-x, -z), sx: 1, sy: 1, sz: 1, floor: 0, bay: 0 });
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------------------------
// the bridge: one soup in the world

/** A quad wound to look away from `from` (a point behind it). */
function quadAway(s: Soup, a: V3, b: V3, c: V3, d: V3, from: V3, part: "trim" | "shell" | "light", ab: number, bc: number, cd: number, da: number): void {
  const u: V3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v: V3 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  const n: V3 = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
  const m: V3 = [(a[0] + c[0]) / 2 - from[0], (a[1] + c[1]) / 2 - from[1], (a[2] + c[2]) / 2 - from[2]];
  if (n[0] * m[0] + n[1] * m[1] + n[2] * m[2] >= 0) s.quad(a, b, c, d, part, ab, bc, cd, da);
  else s.quad(d, c, b, a, part, cd, bc, ab, da);
}

/** A tower in the road's frame (x across, -z along, y from the ground): two legs in three stages either side of the
 *  road, beams under the deck, half way up and at the top, the legs lit up their inner faces, beacons on the saddles. */
function bridgeTower(deck: number, top: number): Soup {
  const s = new Soup(), L = BRIDGE_LAT, H = deck + top;
  const stages: [number, number, number, number][] = [[0, H * 0.45, 1.6, 2.6], [H * 0.45, H * 0.8, 1.35, 2.2], [H * 0.8, H, 1.1, 1.8]];
  const hxAt = (y: number) => stages.find(([y0, y1]) => y >= y0 && y <= y1)?.[2] ?? 1.1;
  for (const side of [-1, 1]) {
    const cx = side * L;
    for (const [y0, y1, hx, hz] of stages) {
      s.box(cx - hx, y0, -hz, cx + hx, y1, hz, "shell", (a, b) => (vertical(a, b) ? BRIGHT : DIM), "y0");
      // (its inner face lit from just over the deck to under the top beam)
      const l0 = Math.max(y0, deck + 2), l1 = Math.min(y1, H - 5);
      if (l1 > l0) { const xi = cx - side * hx; s.box(Math.min(xi, xi - side * 0.12), l0, -0.3, Math.max(xi, xi - side * 0.12), l1, 0.3, "light", NONE, side > 0 ? "x1" : "x0"); }
    }
    s.box(cx - 0.9, H, -1.4, cx + 0.9, H + 0.5, 1.4, "trim", DIM, "y0");
    s.box(cx - 0.25, H + 0.5, -0.25, cx + 0.25, H + 1.1, 0.25, "beacon");
  }
  const beam = (y0: number, y1: number, hz: number) => { const hx = hxAt((y0 + y1) / 2); s.box(-L + hx, y0, -hz, L - hx, y1, hz, "shell", (a, b) => (atY(y0)(a, b) ? BRIGHT : DIM), "x0 x1"); };
  beam(Math.max(0.5, deck - DECK_SLAB - 1.3), deck - DECK_SLAB, 1.6);
  beam(deck + top * 0.5, deck + top * 0.5 + 2.6, 1.3);
  beam(H - 4.5, H - 0.4, 1.4);
  return s;
}

/** An anchorage in the road's frame: a block beside the road from the ground to over the deck, its top edge lit. */
function anchorage(deck: number, side: number): Soup {
  const s = new Soup(), L = BRIDGE_LAT, x0 = side > 0 ? L - 1.4 : -L - 4.6, x1 = side > 0 ? L + 4.6 : -L + 1.4;
  s.box(x0, 0, -6, x1, deck + 3, 6, "shell", (a, b) => (atY(deck + 3)(a, b) ? BRIGHT : vertical(a, b) ? DIM : NONE), "y0");
  const xo = side > 0 ? x1 : x0;
  s.box(Math.min(xo, xo + side * 0.12), deck + 2.3, -6, Math.max(xo, xo + side * 0.12), deck + 2.7, 6, "light");
  return s;
}

/** The bridge in the world: towers, anchorages, the edge girders, the cables, hangers and their lights. */
export function bridgeSoup(r: Route, br: Bridge): Soup {
  const all = new Soup(), L = BRIDGE_LAT;
  for (const s of [br.a, br.b]) { const f = frameAt(r, s); all.add(bridgeTower(f.y, br.top), f.x, 0, f.z, -f.heading); }
  for (const s of [br.a0, br.b1]) for (const side of [-1, 1]) { const f = frameAt(r, s); all.add(anchorage(f.y, side), f.x, 0, f.z, -f.heading); }
  const at = (s: number, lat: number, up: number): V3 => { const f = frameAt(r, s); return [f.x + f.rx * lat, f.y + up, f.z + f.rz * lat]; };
  for (const side of [-1, 1]) {
    // the edge girder: from the deck's edge out under the cable, its top a little over the road, its outer face down to
    // the slab's underside, its foot lit (broken at the towers' legs)
    const gi = side * DECK_EDGE, go = side * (L + 0.7);
    for (const [g0, g1] of [[br.a0 + 6, br.a - 3], [br.a + 3, br.b - 3], [br.b + 3, br.b1 - 6]]) {
      for (let s = g0; s < g1; s += 4) {
        const s1 = Math.min(g1, s + 4), mid = at((s + s1) / 2, side * (L - 3), -6);
        quadAway(all, at(s, gi, 0.35), at(s1, gi, 0.35), at(s1, go, 0.35), at(s, go, 0.35), mid, "shell", NONE, NONE, DIM, NONE);
        quadAway(all, at(s, go, 0.35), at(s1, go, 0.35), at(s1, go, -DECK_SLAB), at(s, go, -DECK_SLAB), at((s + s1) / 2, 0, -1), "shell", DIM, NONE, BRIGHT, NONE);
      }
    }
    // the main cable: a square tube 0.9 m across, its long edges lit
    const h = 0.45, lat = side * L;
    const ring = (s: number): { c: V3; k: V3[] } => {
      const f = frameAt(r, s), c: V3 = [f.x + f.rx * lat, cableY(r, br, s), f.z + f.rz * lat];
      return { c, k: [[1, 1], [1, -1], [-1, -1], [-1, 1]].map(([u, v]) => [c[0] + f.rx * v * h, c[1] + u * h, c[2] + f.rz * v * h] as V3) };
    };
    let prev = ring(br.a0);
    for (let s = br.a0 + 4; s <= br.b1 + 0.01; s += 4) {
      const cur = ring(Math.min(s, br.b1));
      const mid: V3 = [(prev.c[0] + cur.c[0]) / 2, (prev.c[1] + cur.c[1]) / 2, (prev.c[2] + cur.c[2]) / 2];
      for (let k = 0; k < 4; k++) quadAway(all, prev.k[k], cur.k[k], cur.k[(k + 1) % 4], prev.k[(k + 1) % 4], mid, "trim", BRIGHT, NONE, BRIGHT, NONE);
      prev = cur;
    }
    // the hangers, every 10 m, and a light where each meets the cable
    for (let s = br.a0 + 10; s < br.b1 - 6; s += 10) {
      if (Math.abs(s - br.a) < 4 || Math.abs(s - br.b) < 4) continue;
      const f = frameAt(r, s), cy = cableY(r, br, s), x = f.x + f.rx * lat, z = f.z + f.rz * lat;
      const hanger = new Soup();
      if (cy - f.y > 1.6) hanger.box(-0.12, f.y + 0.35, -0.12, 0.12, cy - 0.4, 0.12, "trim", (a, b) => (vertical(a, b) ? DIM : NONE), "y0 y1");
      hanger.box(-0.55, cy - 0.55, -0.55, 0.55, cy + 0.55, 0.55, "light");
      all.add(hanger, x, 0, z, -f.heading);
    }
  }
  return all;
}

// ---------------------------------------------------------------------------------------------------------------------
// built and drawn

export interface LandmarkStats { tower: string; stadium: string; bridge: string }

/** The song's landmarks, built and drawn (their colours the sections' they stand in). */
export function buildLandmarks(r: Route, lm: Landmarks, U: KitUniforms, mats: { pieces: Material; caps: Material }, look: { synth: boolean }): { group: Group; stats: LandmarkStats } {
  const group = new Group();
  group.name = "landmarks";
  const colOf = (sec: RouteSection) => new Color(look.synth ? sec.colours.secondary : sec.colours.accent);
  const sited: Sited[] = [];
  const stats: LandmarkStats = { tower: "none", stadium: "none", bridge: "none" };
  if (lm.tower) {
    const t = lm.tower, b = supertallBuilding(t);
    sited.push({ b, at: new Matrix4().makeRotationY(t.rot).setPosition(t.x, 0, t.z), col: new Color(t.sec.colours.accent), win: 2, lit: 3 });
    stats.tower = `${t.style} ${Math.round(b.height)} m (${b.top})`;
  }
  if (lm.stadium) {
    const st = lm.stadium;
    const b = { seed: st.seed, style: "glass", shape: "rect", floors: 0, height: 0, segments: 0, top: "", pattern: "", placements: stadiumPlacements(st), caps: [], extent: [0, 0], signature: "" } as Building;
    sited.push({ b, at: new Matrix4().makeRotationY(-st.heading).setPosition(st.x, 0, st.z), col: colOf(st.sec), win: 0, lit: 0 });
    stats.stadium = `${st.roof ? "roofed" : "open, masts"} ${Math.round(st.long)} m`;
  }
  if (sited.length) group.add(drawBuildings(sited, U, mats, false, CATALOGUE).group);
  if (lm.bridge) {
    const soup = bridgeSoup(r, lm.bridge);
    const geo = soup.geometry();
    const c = colOf(lm.bridge.sec), n = soup.part.length, info: number[] = [], col: number[] = [];
    for (let i = 0; i < n; i++) { info.push(lm.bridge.sec.style % 50000, 0, 0, 0); col.push(c.r, c.g, c.b); }
    geo.setAttribute("kInfo", new Float32BufferAttribute(info, 4));
    geo.setAttribute("kCol", new Float32BufferAttribute(col, 3));
    const m = new Mesh(geo, mats.caps);
    m.name = "landmarks:bridge";
    group.add(m);
    stats.bridge = `${Math.round(lm.bridge.b - lm.bridge.a)} m span, towers ${Math.round(lm.bridge.top)} m`;
  }
  return { group, stats };
}
