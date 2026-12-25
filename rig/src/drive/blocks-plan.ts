// The city grid's blocks filled (docs/DRIVE-GRID-PLAN.md, the grid plan's phase G3), planned from the grid's plan
// (grid-plan.ts). Pure and seeded: the same song plans the same city. city.ts builds what this plans.
//   - Each lot of a built block holds a building by recipe:
//       - its height by its district and how far out it stands (downtown tallest near the road and in its run's middle,
//         lower out to the reach); a corner's a little taller, and a vista's (the lot a cross street's view ends on) a
//         landmark of its block, with a top;
//       - its style by its district and its height, a corner's of a corner's shape (kit-build.ts);
//       - within KIT_OUT of the road's middle it is built from the kit; past that it is a box of its massing (podium and
//         tower, setbacks, twins, a row, a shed), the plan's far stand-ins (section 6).
//   - Some lots near the road are left open on purpose, as phase 5's front row's were (lots.ts): a parking lot, a
//     plaza, a building site, a park, and on the highway's corners a gas station.
//   - Each special block is filled with what it holds:
//       - a park: palms, lamps round it, a fountain;
//       - a plaza: a sculpture, planters, benches, palms in rows;
//       - a campus: its buildings round a lawn;
//       - a market: its hall;
//       - a yard or a depot: containers, poles and trucks (a depot also its shed);
//       - a rail yard: its tracks and its wagons.

import { hashKey } from "../../../planner/src/library/rng.ts";
import { frameAt, sectionAt, stream, type District, type Route, type RouteSection } from "./route.ts";
import { inPoly, type Family, type GridPlan, type P } from "./grid-plan.ts";
import type { Style as KitStyle } from "./kit-pieces.ts";

/** A lot whose nearest corner is within this of the road's middle (m) is built from the kit; past it, a box. About
 *  the front blocks and the band behind them: what the rows were, and as many buildings (Sandstorm's 1,100 lots within
 *  150 m; its rows' 1,151 kit buildings). The kit's rings (city.ts's KIT_RINGS) are by the camera, which is on the road:
 *  a lot farther out is never in their near ring. G4, building ahead of the car, may take it farther. */
export const KIT_OUT = 170;
/** The special blocks within this of the road's middle (m) are filled; past it they are their ground (the haze hides
 *  them). */
export const FILL_OUT = 600;

/** A district's buildings' usual height (m) and how widely they spread about it: city.ts's styleOf draws its first
 *  number from the section's style seed the same way. */
export const DISTRICT_HEIGHT: Record<District, [number, number]> = { downtown: [42, 1.6], strip: [22, 1.4], ramp: [40, 1.5], highway: [36, 1.7], outskirts: [9, 0.9], waterfront: [20, 1.2], tunnel: [30, 1] };
export function districtHeight(sec: RouteSection): { height: number; spread: number } {
  const [h, spread] = DISTRICT_HEIGHT[sec.district];
  return { height: h * (0.8 + stream(sec.style)() * 0.5), spread };
}

// ---------------------------------------------------------------------------------------------------------------------
// the open lots (lots.ts's kinds)

export type OpenKind = "parking" | "plaza" | "site" | "park" | "gas";
/** How often a front-row lot is left open, by its district, and as what (each needs a lot at least so wide, m). */
export const LOT_ODDS: Partial<Record<District, [OpenKind, number][]>> = {
  downtown: [["plaza", 0.08], ["site", 0.06], ["park", 0.04]],
  ramp: [["site", 0.08], ["plaza", 0.05], ["parking", 0.04]],
  highway: [["site", 0.07], ["parking", 0.07]],
  waterfront: [["park", 0.09], ["parking", 0.06], ["plaza", 0.04]],
  strip: [["parking", 0.12], ["park", 0.05]],
  outskirts: [["gas", 0.1], ["parking", 0.1]],
};
export const LOT_LEAST: Record<OpenKind, number> = { parking: 18, plaza: 15, site: 22, park: 14, gas: 26 };
/** Whether a front-row lot (w along the road) is left open, and as what. */
export function pickLot(d: District, w: number, rnd: () => number): OpenKind | null {
  let u = rnd();
  for (const [k, p] of LOT_ODDS[d] ?? []) {
    if ((u -= p) < 0) return w >= LOT_LEAST[k] ? k : null;
  }
  return null;
}
/** The grid's lots behind the front row, less often: parking behind the buildings, a building site, now and then a
 *  plaza or a park; on the highway's corners a gas station. */
const BACK_ODDS: Record<Family, [OpenKind, number][]> = {
  downtown: [["parking", 0.03], ["site", 0.03], ["plaza", 0.015]],
  strip: [["parking", 0.07], ["park", 0.015]],
  waterfront: [["parking", 0.04], ["park", 0.025], ["site", 0.015]],
  highway: [["parking", 0.05], ["site", 0.03]],
};
const GAS_CORNER = 0.09;

// ---------------------------------------------------------------------------------------------------------------------
// the recipes

/** A building's place: its centre, the unit vector from it toward its street (its front faces that way), its width
 *  along the street and its depth (m). */
export interface Spot { x: number; z: number; tx: number; tz: number; w: number; d: number }
export type Massing = "plain" | "podium" | "stepped" | "twin" | "row" | "shed";
export interface Recipe {
  /** its lot (index into the plan's lots; -1 a special block's building) and its block */
  lot: number; block: number;
  family: Family; sec: RouteSection;
  /** where it stands: from the kit (its lot as the kit lays it, a metre in at its sides: kit-build.ts), or as a box
   *  (inset from its lot) */
  kit: Spot; box: Spot;
  h: number;
  /** the road's distance by it, and how far out from the road's middle its lot's nearest corner is (m) */
  s: number; out: number;
  /** facing the road itself (or the highway's frontage street beside it): the front row's; a corner; a vista */
  road: boolean; corner: boolean; vista: boolean;
  seed: number;
  /** what stands there: a building from the kit (within KIT_OUT), a box of its massing, or an open lot */
  kind: "kit" | "box" | "open";
  style: KitStyle; massing: Massing; open: OpenKind | null;
  /** the top a vista asks of its style (kit-build.ts's Lot.top) */
  top?: string;
}

/** The styles by a lot's family and its height: low (under 18 m), mid, tall (over 60 m). Downtown glass and Art Deco
 *  with brutalist and megablocks among them, its low ones flats and shopfronts; the strip its neon rows and flats; the
 *  waterfront Deco, lofts and sheds; the highway's sheds, megablocks and brutalist; the retro-futurist only tall. */
export const STYLE_OF: Record<Family, Record<"low" | "mid" | "tall", [KitStyle, number][]>> = {
  downtown: {
    low: [["flats", 0.35], ["strip", 0.2], ["brut", 0.25], ["deco", 0.2]],
    mid: [["glass", 0.3], ["deco", 0.25], ["brut", 0.2], ["mega", 0.15], ["flats", 0.1]],
    tall: [["glass", 0.45], ["deco", 0.3], ["retro", 0.1], ["mega", 0.1], ["brut", 0.05]],
  },
  strip: {
    low: [["strip", 0.75], ["flats", 0.25]],
    mid: [["flats", 0.45], ["mega", 0.35], ["strip", 0.2]],
    tall: [["mega", 0.5], ["glass", 0.3], ["retro", 0.2]],
  },
  waterfront: {
    low: [["ind", 0.5], ["flats", 0.3], ["deco", 0.2]],
    mid: [["deco", 0.35], ["flats", 0.25], ["glass", 0.2], ["ind", 0.2]],
    tall: [["glass", 0.45], ["deco", 0.4], ["retro", 0.15]],
  },
  highway: {
    low: [["ind", 0.7], ["flats", 0.15], ["brut", 0.15]],
    mid: [["mega", 0.4], ["brut", 0.35], ["glass", 0.15], ["deco", 0.1]],
    tall: [["mega", 0.35], ["glass", 0.35], ["brut", 0.2], ["retro", 0.1]],
  },
};
/** The massings of a box past KIT_OUT, by family (each only where it fits: the twins on a wide lot, a row on the
 *  strip's, a shed low). */
const MASSING_OF: Record<Family, [Massing, number][]> = {
  downtown: [["plain", 0.35], ["podium", 0.25], ["stepped", 0.25], ["twin", 0.15]],
  strip: [["row", 0.5], ["plain", 0.5]],
  waterfront: [["plain", 0.45], ["shed", 0.25], ["stepped", 0.2], ["podium", 0.1]],
  highway: [["shed", 0.45], ["plain", 0.3], ["podium", 0.15], ["stepped", 0.1]],
};
/** A vista's top by its style (kit-build.ts's tops: the glass tower's spire, Art Deco's spire or crown, the
 *  retro-futurist's needle or saucer). */
const VISTA_TOPS: Partial<Record<KitStyle, string[]>> = { glass: ["spire"], deco: ["spire", "crown"], retro: ["needle", "saucer"] };

export const pick = <T>(rnd: () => number, items: [T, number][]): T => {
  const total = items.reduce((a, [, w]) => a + w, 0);
  let u = rnd() * total;
  for (const [it, w] of items) { if ((u -= w) < 0) return it; }
  return items[items.length - 1][0];
};

/** The largest rectangle square to a lot's front, its sides `side` in from the lot's, its front `front` back from the
 *  lot's and its back `back` in from the lot's nearer back corner: its place, or null if it is under 4 m either way.
 *  (The lot's corners: its front's two, then its back's, f0 f1 b1 b0; the lot is convex.) */
export function fitLot(pts: P[], side: number, front: number, back: number): Spot | null {
  const [f0, f1, b1, b0] = pts;
  const fl = Math.hypot(f1[0] - f0[0], f1[1] - f0[1]);
  if (fl < 1) return null;
  const a: P = [(f1[0] - f0[0]) / fl, (f1[1] - f0[1]) / fl];
  let n: P = [-a[1], a[0]];
  const mx = (b0[0] + b1[0]) / 2 - f0[0], mz = (b0[1] + b1[1]) / 2 - f0[1];
  if (mx * n[0] + mz * n[1] < 0) n = [-n[0], -n[1]];
  const U = (p: P) => (p[0] - f0[0]) * a[0] + (p[1] - f0[1]) * a[1];
  const V = (p: P) => (p[0] - f0[0]) * n[0] + (p[1] - f0[1]) * n[1];
  const v0 = V(b0), v1 = V(b1);
  if (v0 <= 1 || v1 <= 1) return null;
  const top = front, bot = Math.min(v0, v1) - back;
  if (bot - top < 4) return null;
  // (the lot's left side runs from f0 (u 0) to b0, its right from f1 (u fl) to b1: each a line in v)
  const left = (v: number) => (U(b0) * v) / v0, right = (v: number) => fl + ((U(b1) - fl) * v) / v1;
  const L = Math.max(left(top), left(bot)) + side, R = Math.min(right(top), right(bot)) - side;
  if (R - L < 4) return null;
  const u = (L + R) / 2, v = (top + bot) / 2;
  return { x: f0[0] + a[0] * u + n[0] * v, z: f0[1] + a[1] * u + n[1] * v, tx: -n[0], tz: -n[1], w: R - L, d: bot - top };
}

/** A building's height on a lot (m), by its family. */
function heightOf(fam: Family, rnd: () => number, base: { height: number; spread: number }, out: number, road: boolean, core: number): number {
  const u0 = rnd(), u1 = rnd();
  // (how far out, 0 by the road to 1 at the reach)
  const far = Math.min(1, Math.max(0, (out - 80) / 720));
  if (fam === "downtown") {
    if (u0 < 0.08 * (1 - far * 0.7) * (0.5 + core)) return 90 + u1 * 150;
    return Math.max(10, base.height * Math.exp((u1 - 0.45) * base.spread) * (1.2 - 0.65 * far));
  }
  if (fam === "strip") return road ? 6 + u1 * 16 : u0 < 0.05 ? 24 + u1 * 20 : 5 + u1 * 12;
  if (fam === "waterfront") return u0 < 0.06 ? 40 + u1 * 50 : 8 + u1 * 22;
  // the highway: its front row mostly below the road, a tower here and there (as its row was); behind, sheds and
  // depots, a mid-rise or a tower now and then
  if (road) return u0 < 0.15 ? 30 + u1 * 50 : 6 + u1 * 12;
  return u0 < 0.05 ? 50 + u1 * 60 : u0 < 0.3 ? 18 + u1 * 22 : 6 + u1 * 10;
}

// ---------------------------------------------------------------------------------------------------------------------
// the special blocks

/** What a special block's pieces are coloured: the section's three, a lamp's warm light, white, a container's. */
export type Tint = "primary" | "secondary" | "accent" | "lamp" | "white" | "box0" | "box1" | "box2" | "box3";
/** A piece of a special block, in the world (lots.ts's pieces, and the shore's lamps and containers): rot its turn
 *  about the vertical, as a kit Placement's. */
export interface Item { piece: string; x: number; y: number; z: number; rot: number; sx: number; sy: number; sz: number; tint: Tint }
/** A car parked in a special block: the traffic's own, of a kind (TRAFFIC's index; -1 any). */
export interface Parked { x: number; z: number; rot: number; kind: number; seed: number }
export interface Fill { block: number; use: string; sec: RouteSection; s: number; out: number; items: Item[]; parked: Parked[]; builds: Recipe[] }

/** The kinds of the traffic's cars parked in a yard (models.ts's TRAFFIC: the van and the box truck). */
const VAN = 5, TRUCK = 6;
/** A container's length and its height (shore.ts's), and a track's gauge apart from the next. */
const BOX_L = 12.2, BOX_H = 2.6, TRACK_GAP = 5;
/** The paving's height: a block's ground at its kerb (streets.ts). */
export const GROUND_Y = 0.15;

/** The nearest distance from a point to a polygon's edges. */
export function edgeDist(poly: P[], x: number, z: number): number {
  let best = Infinity;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    const dx = b[0] - a[0], dz = b[1] - a[1], l2 = dx * dx + dz * dz || 1;
    const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / l2));
    best = Math.min(best, Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t));
  }
  return best;
}
/** Whether a point is in a polygon and at least `m` from its edges. */
export const within = (poly: P[], x: number, z: number, m: number): boolean => inPoly(poly, x, z) && edgeDist(poly, x, z) >= m;

/** A block's own frame: its centre, along the road there (a) and across it (n), and the largest rectangle about its
 *  centre in that frame that the block holds `m` in from its edges (half sizes hu along, hv across), or null. */
export function blockRect(r: Route, sl: P[], pts: P[], m: number): { cx: number; cz: number; a: P; n: P; hu: number; hv: number } | null {
  const s = sl.reduce((t, p) => t + p[0], 0) / sl.length;
  const f = frameAt(r, s);
  const a: P = [f.fx, f.fz], n: P = [f.rx, f.rz];
  const cx = pts.reduce((t, p) => t + p[0], 0) / pts.length, cz = pts.reduce((t, p) => t + p[1], 0) / pts.length;
  let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
  for (const p of pts) {
    const u = (p[0] - cx) * a[0] + (p[1] - cz) * a[1], v = (p[0] - cx) * n[0] + (p[1] - cz) * n[1];
    u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v);
  }
  // (shrunk about the centre until its corners and its sides' middles are m in from the block's edges)
  for (let k = 1; k > 0.15; k -= 0.05) {
    const hu = Math.min(-u0, u1) * k - m, hv = Math.min(-v0, v1) * k - m;
    if (hu < 3 || hv < 3) break;
    const ok = [[-1, -1], [1, -1], [1, 1], [-1, 1], [0, -1], [1, 0], [0, 1], [-1, 0]].every(([i, j]) => {
      const x = cx + a[0] * hu * i + n[0] * hv * j, z = cz + a[1] * hu * i + n[1] * hv * j;
      return within(pts, x, z, m - 0.01);
    });
    if (ok) return { cx, cz, a, n, hu, hv };
  }
  return null;
}

/** The longest stretch of the line from (x, z) along (dx, dz), -len/2 to len/2, that stays `m` in from a polygon's
 *  edges, sampled every 2 m: its two ends along the line, or null if under `least`. */
function spanIn(poly: P[], x: number, z: number, dx: number, dz: number, len: number, m: number, least: number): [number, number] | null {
  let best: [number, number] | null = null, start: number | null = null;
  for (let t = -len / 2; t <= len / 2 + 0.001; t += 2) {
    const ok = within(poly, x + dx * t, z + dz * t, m);
    if (ok && start === null) start = t;
    if ((!ok || t + 2 > len / 2 + 0.001) && start !== null) {
      const end = ok ? t : t - 2;
      if (end - start >= least && (!best || end - start > best[1] - best[0])) best = [start, end];
      start = null;
    }
  }
  return best;
}

/** A piece's turn about the vertical so that its own z runs along (dx, dz) (shore.ts's turnTo). */
export const turnAlong = (dx: number, dz: number): number => -Math.atan2(dx, -dz);
/** A lamp's (shore.ts's: its arm to its own -x) turn so that its arm reaches toward (dx, dz). */
const lampToward = (dx: number, dz: number): number => Math.atan2(dz, -dx);
/** A bench's (lots.ts's: its back to its own +x) turn so that its back is to (dx, dz), its seat facing the other way. */
const backTo = (dx: number, dz: number): number => Math.atan2(-dz, dx);

// ---------------------------------------------------------------------------------------------------------------------
// the plan

export interface BlocksStats {
  kit: number; box: number; open: Partial<Record<OpenKind, number>>; vistas: number; corners: number;
  styles: Partial<Record<KitStyle, number>>; massings: Partial<Record<Massing, number>>;
  fills: Record<string, number>; items: number; parked: number; palms: number;
}
export interface BlocksPlan { recipes: Recipe[]; fills: Fill[]; ms: number; stats: BlocksStats }

/** Every lot's building, and every special block's fill. */
export function planBlocks(r: Route, plan: GridPlan, kitOut = KIT_OUT, fillOut = FILL_OUT): BlocksPlan {
  const t0 = performance.now();
  const main = stream(hashKey(r.seed, "grid:blocks"));
  const recipes: Recipe[] = [];
  const stats: BlocksStats = { kit: 0, box: 0, open: {}, vistas: 0, corners: 0, styles: {}, massings: {}, fills: {}, items: 0, parked: 0, palms: 0 };
  // (a downtown run's middle: its tallest towers gather there, 1 at its middle to 0 at its ends)
  const coreOf = (s: number): number => {
    const q = plan.runs.find((x) => x.family === "downtown" && s >= x.a && s < x.b);
    return q ? Math.max(0, 1 - Math.abs(s - (q.a + q.b) / 2) / ((q.b - q.a) / 2)) : 0;
  };
  const heights = new Map<RouteSection, { height: number; spread: number }>();
  const baseOf = (sec: RouteSection) => { let h = heights.get(sec); if (!h) heights.set(sec, (h = districtHeight(sec))); return h; };

  plan.lots.forEach((lot, i) => {
    const seed = Math.floor(main() * 4e9);
    const blk = plan.blocks[lot.block];
    const fam = blk.family;
    if (!fam || blk.kind !== "built") return;
    const rnd = stream(seed);
    const s = lot.sl.reduce((t, p) => t + p[0], 0) / lot.sl.length;
    const out = Math.min(...lot.sl.map((p) => Math.abs(p[1])));
    const sec = sectionAt(r, Math.max(0, Math.min(r.length, s)));
    const stKind = plan.streets[lot.street]?.kind;
    const road = stKind === "road" || stKind === "frontage";
    const kitAt = fitLot(lot.pts, 0, 0, 0.5);
    const boxAt = fitLot(lot.pts, 0.8 + rnd() * 1.2, 0.8 + rnd() * 1.2, 1 + rnd() * 3);
    if (!kitAt || !boxAt) return;
    // ---- left open? (near the road only: they are built from the kit's pieces)
    let open: OpenKind | null = null;
    const near = out < kitOut;
    if (near) {
      if (road) open = pickLot(blk.district, kitAt.w, rnd);
      else {
        const u = rnd();
        if (fam === "highway" && lot.corner && u < GAS_CORNER) open = kitAt.w >= LOT_LEAST.gas && kitAt.d >= 26 ? "gas" : null;
        else open = pickLot2(BACK_ODDS[fam], kitAt.w, u - (fam === "highway" && lot.corner ? GAS_CORNER : 0));
      }
      if (open && (kitAt.d < 14 || kitAt.w < LOT_LEAST[open])) open = null;
    }
    // ---- its height and its style
    let h = heightOf(fam, rnd, baseOf(sec), out, road, coreOf(s));
    if (lot.corner && fam === "downtown") h *= 1.15;
    let top: string | undefined;
    if (lot.vista) {
      const least = fam === "downtown" ? 70 : fam === "strip" ? 28 : 40;
      h = Math.max(h, least + rnd() * least);
    }
    const cls = h < 18 ? "low" : h > 60 ? "tall" : "mid";
    let style = pick(rnd, STYLE_OF[fam][cls]);
    if (lot.vista) {
      // (a vista's style one with a top, if its height has one)
      const withTop = STYLE_OF[fam][cls].filter(([st]) => VISTA_TOPS[st]);
      if (withTop.length) style = pick(rnd, withTop);
      const tops = VISTA_TOPS[style];
      if (tops) top = tops[Math.floor(rnd() * tops.length)];
    }
    // ---- its massing as a box
    let massing = pick(rnd, MASSING_OF[fam]);
    if (massing === "twin" && (boxAt.w < 30 || h < 40)) massing = "podium";
    if (massing === "podium" && h < 30) massing = "plain";
    if (massing === "stepped" && h < 26) massing = "plain";
    if (massing === "row" && boxAt.w < 12) massing = "plain";
    if (massing === "shed" && h > 18) massing = "plain";
    const kind = open ? "open" : near ? "kit" : "box";
    recipes.push({ lot: i, block: lot.block, family: fam, sec, kit: kitAt, box: boxAt, h, s, out, road, corner: lot.corner, vista: lot.vista, seed: Math.floor(rnd() * 900000), kind, style, massing, open, top });
  });
  for (const q of recipes) {
    if (q.kind === "open") stats.open[q.open!] = (stats.open[q.open!] ?? 0) + 1;
    else if (q.kind === "kit") { stats.kit++; stats.styles[q.style] = (stats.styles[q.style] ?? 0) + 1; }
    else { stats.box++; stats.massings[q.massing] = (stats.massings[q.massing] ?? 0) + 1; }
    if (q.vista) stats.vistas++;
    if (q.corner) stats.corners++;
  }

  // ---- the special blocks
  const fills: Fill[] = [];
  plan.blocks.forEach((b, bi) => {
    const fseed = Math.floor(main() * 4e9);
    if (!b.family || !(b.kind === "super" || b.kind === "wedge" || b.kind === "plaza" || b.kind === "park")) return;
    const out = Math.min(...b.sl.map((p) => Math.abs(p[1])));
    if (out > fillOut) return;
    const use = b.use ?? b.kind;
    const s = b.sl.reduce((t, p) => t + p[0], 0) / b.sl.length;
    const sec = sectionAt(r, Math.max(0, Math.min(r.length, s)));
    const rnd = stream(fseed);
    const fill: Fill = { block: bi, use, sec, s, out, items: [], parked: [], builds: [] };
    const item = (piece: string, x: number, z: number, rot: number, tint: Tint, y = GROUND_Y, sx = 1, sy = 1, sz = 1) => fill.items.push({ piece, x, y, z, rot, sx, sy, sz, tint });
    const poly = b.pts;
    const rect = blockRect(r, b.sl, poly, 3);
    // (the road is to this side of the block: -n's way on the right, n's on the left)
    const toRoad = b.side > 0 ? -1 : 1;
    /** palms scattered over the block, `m` in from its edges, `gap` apart, about one an `each` square metres */
    const palms = (m: number, gap: number, each: number, most: number, avoid: (x: number, z: number) => boolean = () => false) => {
      const xs = poly.map((p) => p[0]), zs = poly.map((p) => p[1]);
      const x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs);
      const want = Math.min(most, Math.round(Math.abs(b.area) / each));
      const put: P[] = [];
      for (let k = 0; k < want * 8 && put.length < want; k++) {
        const x = x0 + rnd() * (x1 - x0), z = z0 + rnd() * (z1 - z0);
        if (!within(poly, x, z, m) || avoid(x, z) || put.some((p) => Math.hypot(p[0] - x, p[1] - z) < gap)) continue;
        put.push([x, z]);
        const sc = 0.85 + rnd() * 0.4;
        item(`pk.palm${Math.floor(rnd() * 4)}`, x, z, rnd() * Math.PI * 2, rnd() < 0.5 ? "accent" : "secondary", GROUND_Y, sc, sc * (0.85 + rnd() * 0.35), sc);
        stats.palms++;
      }
    };
    /** lamps round the block's edge, `m` in, every `every` m, their arms reaching in */
    const edgeLamps = (m: number, every: number) => {
      const cx = poly.reduce((t, p) => t + p[0], 0) / poly.length, cz = poly.reduce((t, p) => t + p[1], 0) / poly.length;
      for (let i = 0; i < poly.length; i++) {
        const a = poly[i], c = poly[(i + 1) % poly.length], l = Math.hypot(c[0] - a[0], c[1] - a[1]);
        if (l < every * 0.6) continue;
        const ux = (c[0] - a[0]) / l, uz = (c[1] - a[1]) / l;
        let nx = -uz, nz = ux;
        if ((cx - a[0]) * nx + (cz - a[1]) * nz < 0) { nx = -nx; nz = -nz; }
        const n = Math.max(1, Math.floor(l / every));
        for (let k = 0; k < n; k++) {
          const t = ((k + 0.5) / n) * l, x = a[0] + ux * t + nx * m, z = a[1] + uz * t + nz * m;
          if (within(poly, x, z, m - 0.5)) item("sh.lamp", x, z, lampToward(nx, nz), "lamp");
        }
      }
    };
    if (use === "park" || use === "riverside") {
      edgeLamps(2.5, 24);
      let fountain: P | null = null;
      if (rect && rect.hu > 10 && rect.hv > 10) {
        fountain = [rect.cx, rect.cz];
        item("pk.fountain", rect.cx, rect.cz, rnd() * Math.PI, "accent");
        for (let k = 0; k < 4; k++) {
          const ang = (k / 4) * Math.PI * 2 + Math.PI / 4, x = rect.cx + Math.cos(ang) * 11, z = rect.cz + Math.sin(ang) * 11;
          item("pl.bench", x, z, backTo(Math.cos(ang), Math.sin(ang)), "secondary");
        }
      }
      palms(4, 7, 260, 90, (x, z) => !!fountain && Math.hypot(x - fountain[0], z - fountain[1]) < 14);
    } else if (use === "plaza") {
      if (!rect) { if (Math.abs(b.area) > 120) palms(3, 6, 200, 3); return void (fill.items.length && fills.push(fill)); }
      const big = Math.min(rect.hu, rect.hv);
      const which = ["pl.ring", "pl.spire", "pl.cubes"][Math.floor(rnd() * 3)];
      const sc = Math.max(0.7, Math.min(1.6, big / 12));
      item(which, rect.cx, rect.cz, rnd() * Math.PI, "accent", GROUND_Y, sc, sc, sc);
      const ring = Math.max(6, Math.min(big * 0.55, 16));
      for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        const x = rect.cx + (rect.a[0] * i + rect.n[0] * j) * ring * 0.75, z = rect.cz + (rect.a[1] * i + rect.n[1] * j) * ring * 0.75;
        item("pl.planter", x, z, turnAlong(rect.a[0], rect.a[1]), "primary");
        const bx = x - rect.n[0] * j * 2.6, bz = z - rect.n[1] * j * 2.6;
        item("pl.bench", bx, bz, backTo(bx - rect.cx, bz - rect.cz), "secondary");
      }
      // palms in rows inside its long sides, lamps at its corners
      for (const j of [-1, 1]) {
        if (rect.hv < 8) break;
        for (let u = -rect.hu + 3; u <= rect.hu - 3; u += 9) {
          const x = rect.cx + rect.a[0] * u + rect.n[0] * j * (rect.hv - 1), z = rect.cz + rect.a[1] * u + rect.n[1] * j * (rect.hv - 1);
          if (Math.hypot(x - rect.cx, z - rect.cz) < ring + 4) continue;
          const sc = 0.9 + rnd() * 0.25;
          item(`pk.palm${Math.floor(rnd() * 4)}`, x, z, rnd() * Math.PI * 2, j > 0 ? "accent" : "secondary", GROUND_Y, sc, sc, sc);
          stats.palms++;
        }
      }
      for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        const x = rect.cx + rect.a[0] * i * rect.hu + rect.n[0] * j * rect.hv, z = rect.cz + rect.a[1] * i * rect.hu + rect.n[1] * j * rect.hv;
        item("sh.lamp", x, z, lampToward(rect.cx - x, rect.cz - z), "lamp");
      }
    } else if (use === "campus" && rect) {
      // its buildings along its two long sides facing the lawn between them (or one side, if the block is shallow), a
      // gap between each two along a side
      const across = rect.hv >= 30 ? [-1, 1] : [toRoad * -1];
      for (const j of across) {
        const d = Math.min(24, Math.max(14, rect.hv * 0.45));
        const n = rect.hu * 2 > 80 ? 2 : 1, gap = 12, wEach = (rect.hu * 2 - gap * (n - 1)) / n;
        for (let k = 0; k < n; k++) {
          const u = -rect.hu + wEach / 2 + k * (wEach + gap), v = j * (rect.hv - d / 2);
          const x = rect.cx + rect.a[0] * u + rect.n[0] * v, z = rect.cz + rect.a[1] * u + rect.n[1] * v;
          const at: Spot = { x, z, tx: -rect.n[0] * j, tz: -rect.n[1] * j, w: wEach, d };
          const h = 14 + rnd() * 18;
          const style = pick(rnd, [["brut", 0.45], ["glass", 0.3], ["flats", 0.25]] as [KitStyle, number][]);
          fill.builds.push({ lot: -1, block: bi, family: b.family!, sec, kit: at, box: { ...at, w: wEach - 2, d: d - 2 }, h, s, out, road: false, corner: false, vista: false, seed: Math.floor(rnd() * 900000), kind: out < kitOut ? "kit" : "box", style, massing: "plain", open: null });
        }
      }
      const lawn = Math.max(4, rect.hv - 26);
      palms(4, 8, 420, 24, (x, z) => Math.abs((x - rect.cx) * rect.n[0] + (z - rect.cz) * rect.n[1]) > lawn);
      edgeLamps(2.5, 26);
    } else if (use === "market" && rect) {
      const w = Math.min(rect.hu * 2 * 0.85, 96), d = Math.min(rect.hv * 2 * 0.75, 60);
      const at: Spot = { x: rect.cx, z: rect.cz, tx: rect.n[0] * toRoad, tz: rect.n[1] * toRoad, w, d };
      fill.builds.push({ lot: -1, block: bi, family: b.family!, sec, kit: at, box: { ...at, w: w - 2, d: d - 2 }, h: 9 + rnd() * 5, s, out, road: false, corner: false, vista: false, seed: Math.floor(rnd() * 900000), kind: out < kitOut ? "kit" : "box", style: "ind", massing: "shed", open: null });
      edgeLamps(2, 20);
    } else if ((use === "yard" || use === "depot") && rect) {
      // a depot's shed at one end; rows of containers along the block, two wide with an aisle, stacked one to three
      // high; poles along the aisles; the trucks parked along the side toward the road
      let u0 = -rect.hu;
      if (use === "depot" && rect.hu > 40) {
        const w = Math.min(rect.hu * 0.8, 70), d = Math.min(rect.hv * 2 - 16, 50);
        const at: Spot = { x: rect.cx + rect.a[0] * (-rect.hu + w / 2), z: rect.cz + rect.a[1] * (-rect.hu + w / 2), tx: rect.n[0] * toRoad, tz: rect.n[1] * toRoad, w, d };
        fill.builds.push({ lot: -1, block: bi, family: b.family!, sec, kit: at, box: { ...at, w: w - 2, d: d - 2 }, h: 8 + rnd() * 5, s, out, road: false, corner: false, vista: false, seed: Math.floor(rnd() * 900000), kind: out < kitOut ? "kit" : "box", style: "ind", massing: "shed", open: null });
        u0 += w + 8;
      }
      const rot = turnAlong(rect.a[0], rect.a[1]);
      const trucks = toRoad * (rect.hv - 4);
      for (let v = -rect.hv + 3; v <= rect.hv - 9; v += 9) {
        if (Math.abs(v - trucks) < 8) continue;
        for (let u = u0 + BOX_L / 2; u <= rect.hu - BOX_L / 2; u += BOX_L + 0.8) {
          if (rnd() < 0.18) continue;
          for (const dv of [0, 2.8]) {
            const tiers = 1 + Math.floor(rnd() * 3 * rnd() + rnd());
            const x = rect.cx + rect.a[0] * u + rect.n[0] * (v + dv), z = rect.cz + rect.a[1] * u + rect.n[1] * (v + dv);
            for (let t = 0; t < Math.min(3, tiers); t++) item("sh.box", x, z, rot, (["box0", "box1", "box2", "box3"] as Tint[])[Math.floor(rnd() * 4)], GROUND_Y + t * BOX_H);
          }
        }
        if (rect.hu - u0 > 30) for (let u = u0 + 20; u < rect.hu - 10; u += 40) {
          const x = rect.cx + rect.a[0] * u + rect.n[0] * (v + 7), z = rect.cz + rect.a[1] * u + rect.n[1] * (v + 7);
          item("lot.pole", x, z, rot, "lamp");
        }
      }
      for (let u = u0 + 4; u <= rect.hu - 4; u += 4.2) {
        if (rnd() < 0.35) continue;
        const x = rect.cx + rect.a[0] * u + rect.n[0] * trucks, z = rect.cz + rect.a[1] * u + rect.n[1] * trucks;
        fill.parked.push({ x, z, rot: turnAlong(rect.n[0], rect.n[1]) + (rnd() - 0.5) * 0.05, kind: rnd() < 0.6 ? TRUCK : VAN, seed: Math.floor(rnd() * 1e9) });
      }
    } else if (use === "railyard") {
      // tracks along the block (as long as it holds them, 4 m in), wagons on most: containers on flatcars; poles
      // between some
      const f = frameAt(r, s), a: P = [f.fx, f.fz], n: P = [f.rx, f.rz];
      const cx = poly.reduce((t, p) => t + p[0], 0) / poly.length, cz = poly.reduce((t, p) => t + p[1], 0) / poly.length;
      let v0 = Infinity, v1 = -Infinity, len = 0;
      for (const p of poly) {
        const v = (p[0] - cx) * n[0] + (p[1] - cz) * n[1], u = (p[0] - cx) * a[0] + (p[1] - cz) * a[1];
        v0 = Math.min(v0, v); v1 = Math.max(v1, v); len = Math.max(len, Math.abs(u) * 2);
      }
      const rot = turnAlong(a[0], a[1]);
      let k = 0;
      for (let v = v0 + 4; v <= v1 - 4 && k < 9; v += TRACK_GAP, k++) {
        const x = cx + n[0] * v, z = cz + n[1] * v;
        const sp = spanIn(poly, x, z, a[0], a[1], len + 20, 3.5, 30);
        if (!sp) continue;
        const mid = (sp[0] + sp[1]) / 2, l = sp[1] - sp[0];
        item("ry.track", x + a[0] * mid, z + a[1] * mid, rot, "secondary", GROUND_Y, 1, 1, l);
        if (rnd() < 0.7) {
          const cars = Math.floor((l * (0.4 + rnd() * 0.5)) / (BOX_L + 1.2));
          const first = sp[0] + 2 + rnd() * Math.max(0, l - cars * (BOX_L + 1.2) - 4);
          for (let c = 0; c < cars; c++) {
            const t = first + c * (BOX_L + 1.2) + BOX_L / 2;
            item("ry.flat", x + a[0] * t, z + a[1] * t, rot, "white");
            if (rnd() < 0.85) item("sh.box", x + a[0] * t, z + a[1] * t, rot, (["box0", "box1", "box2", "box3"] as Tint[])[Math.floor(rnd() * 4)], GROUND_Y + 1.3);
          }
        }
        if (k % 3 === 1 && l > 60) for (let t = sp[0] + 15; t < sp[1] - 5; t += 50) item("lot.pole", x + n[0] * (TRACK_GAP / 2) + a[0] * t, z + n[1] * (TRACK_GAP / 2) + a[1] * t, rot, "lamp");
      }
    }
    if (fill.items.length || fill.builds.length || fill.parked.length) fills.push(fill);
  });
  for (const f of fills) {
    stats.fills[f.use] = (stats.fills[f.use] ?? 0) + 1;
    stats.items += f.items.length; stats.parked += f.parked.length;
    for (const q of f.builds) { if (q.kind === "kit") { stats.kit++; stats.styles[q.style] = (stats.styles[q.style] ?? 0) + 1; } else { stats.box++; stats.massings[q.massing] = (stats.massings[q.massing] ?? 0) + 1; } }
  }
  return { recipes, fills, ms: performance.now() - t0, stats };
}

/** pickLot's draw for odds of its own, `u` drawn already. */
function pickLot2(odds: [OpenKind, number][], w: number, u: number): OpenKind | null {
  for (const [k, p] of odds) {
    if ((u -= p) < 0) return w >= LOT_LEAST[k] ? k : null;
  }
  return null;
}
