// The building kit's rules (the world pass's phase 1, docs/DRIVE-WORLD-PLAN.md): a lot and a seed in, a building out
// as a list of placed pieces (kit-pieces.ts) and its roofs. Each step draws from the seed, so the same lot and seed
// always build the same building:
//   1. the style (asked for, or drawn), then a footprint on the bay grid: a rectangle, cut corners, an L, a U, a round
//      tower, twin towers on a base;
//   2. the base: the style's street level, a floor or two high, an entrance on the front;
//   3. the body: floors in segments, a setback between them (by the style: the glass tower a few, Art Deco a wedding
//      cake, the megablock none), each segment's walls in a pattern by column so the facade reads as designed (fins
//      every other bay, a pinstriped middle, a stairwell every so many bays);
//   4. the roofs: every segment's top capped, its edge a parapet or a cornice, corners standing at every outside
//      corner the whole way up;
//   5. the top: a spire, a glass roof, a helipad or a finned crown, and the clutter of the roofs (tanks, AC units,
//      antennas, dishes, vents, a plant room).
//
// The lot's frame: x along the street, z toward it (the front at z = +d/2), y up, the lot centred on the origin.
// Footprints run clockwise seen from above (their signed area in x, z negative), so a wall along an edge from p to q
// turned by atan2(-dz, dx) about y looks outward.

import { BAY, FLOOR } from "./kit-geo.ts";
import { PIECES, type Style, STYLES } from "./kit-pieces.ts";
import { stream } from "./route.ts";

export type P2 = [number, number];
export type Shape = "rect" | "chamfer" | "l" | "u" | "round" | "twin" | "podium" | "cantilever" | "terrace" | "row" | "shed" | "works";

export interface Lot {
  w: number; d: number; h: number; seed: number; style?: Style;
  /** the top it must have (a landmark's: glass "spire"; deco "spire" or "crown"; retro "needle" or "saucer") */
  top?: string;
  /** on a corner (the city grid's: two streets): the shapes that turn one, a cut or round corner, a podium, an L, more
   *  often (the same draws: only their odds change) */
  corner?: boolean;
}
export interface Placement {
  piece: string;
  x: number; y: number; z: number;
  /** turned about y (radians) */
  rot: number;
  sx: number; sy: number; sz: number;
  /** the floor its bottom stands on and its column (a window's cell is counted from them) */
  floor: number; bay: number;
}
export interface Cap { pts: P2[]; y: number }
export interface Building {
  seed: number; style: Style; shape: Shape; floors: number; height: number; segments: number; top: string; pattern: string;
  placements: Placement[]; caps: Cap[];
  /** the furthest anything reaches from the lot's centre, across x and z (m) */
  extent: [number, number];
  signature: string;
}

// ---------------------------------------------------------------------------------------------------------------------
// footprints

/** A rectangle w x d (m) centred on (cx, cz), clockwise. */
export function rect(w: number, d: number, cx = 0, cz = 0): P2[] {
  const a = cx - w / 2, b = cx + w / 2, c = cz - d / 2, e = cz + d / 2;
  return [[a, c], [a, e], [b, e], [b, c]];
}
/** Each corner cut back by k (m) along both its edges. */
export function chamfer(poly: P2[], k: number): P2[] {
  const out: P2[] = [];
  poly.forEach((p, i) => {
    const prev = poly[(i + poly.length - 1) % poly.length], next = poly[(i + 1) % poly.length];
    const to = (q: P2): P2 => { const l = Math.hypot(q[0] - p[0], q[1] - p[1]); return [p[0] + ((q[0] - p[0]) / l) * k, p[1] + ((q[1] - p[1]) / l) * k]; };
    out.push(to(prev), to(next));
  });
  return out;
}
/** A round tower: n sides a bay long, a side square to the front. */
export function roundOf(n: number): P2[] {
  const r = BAY / (2 * Math.sin(Math.PI / n));
  return Array.from({ length: n }, (_, k) => { const a = Math.PI / 2 + Math.PI / n - (2 * Math.PI * k) / n; return [r * Math.cos(a), r * Math.sin(a)] as P2; });
}
/** An L: the rectangle with its front right corner taken out (nw x nd). */
export function lShape(w: number, d: number, nw: number, nd: number): P2[] {
  const a = -w / 2, b = w / 2, c = -d / 2, e = d / 2;
  return [[a, c], [a, e], [b - nw, e], [b - nw, e - nd], [b, e - nd], [b, c]];
}
/** A U: a courtyard (cw x cd) open to the front, `s` in from the left. */
export function uShape(w: number, d: number, s: number, cw: number, cd: number): P2[] {
  const a = -w / 2, b = w / 2, c = -d / 2, e = d / 2;
  return [[a, c], [a, e], [a + s, e], [a + s, e - cd], [a + s + cw, e - cd], [a + s + cw, e], [b, e], [b, c]];
}
export const area = (poly: P2[]): number => poly.reduce((s, p, i) => { const q = poly[(i + 1) % poly.length]; return s + (p[0] * q[1] - q[0] * p[1]) / 2; }, 0);
export function inside(poly: P2[], x: number, z: number): boolean {
  let hit = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i], [xj, zj] = poly[j];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) hit = !hit;
  }
  return hit;
}
/** The edge facing the street: the frontmost of those looking along +z. */
export function frontEdge(poly: P2[]): number {
  let best = 0, bz = -Infinity;
  poly.forEach((p, i) => {
    const q = poly[(i + 1) % poly.length], l = Math.hypot(q[0] - p[0], q[1] - p[1]);
    const nz = (q[0] - p[0]) / l, mz = (p[1] + q[1]) / 2;
    if (nz > 0.9 && mz > bz) { bz = mz; best = i; }
  });
  return best;
}
const bounds = (poly: P2[]) => ({ x0: Math.min(...poly.map((p) => p[0])), x1: Math.max(...poly.map((p) => p[0])), z0: Math.min(...poly.map((p) => p[1])), z1: Math.max(...poly.map((p) => p[1])) });

// ---------------------------------------------------------------------------------------------------------------------
// the builder

const pickOf = <T>(rnd: () => number, items: [T, number][]): T => {
  const total = items.reduce((s, [, w]) => s + w, 0);
  let u = rnd() * total;
  for (const [it, w] of items) { if ((u -= w) < 0) return it; }
  return items[items.length - 1][0];
};
const randInt = (rnd: () => number, a: number, b: number) => a + Math.floor(rnd() * (b - a + 1));
const shuffled = <T>(rnd: () => number, items: T[]): T[] => {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; }
  return out;
};

class Builder {
  placements: Placement[] = [];
  caps: Cap[] = [];
  col = 0;
  rnd: () => number;
  /** the top the lot asks for, if it does */
  want?: string;
  /** a corner lot's: how much more often the shapes that turn a corner come */
  corner = 1;
  constructor(rnd: () => number) { this.rnd = rnd; }

  put(piece: string, x: number, y: number, z: number, rot: number, sx = 1, sy = 1, sz = 1, floor = 0, bay = 0): void {
    if (!PIECES[piece]) throw new Error(`no piece ${piece}`);
    this.placements.push({ piece, x, y, z, rot, sx, sy, sz, floor, bay });
  }

  /** Along each edge of `poly`, from y0: tiles a bay wide (stretched to fit an edge off the grid), `floors` high,
   *  each tile's piece by `pick(column on the edge, the edge's columns, floor in the run, edge)`; a piece more than a
   *  floor high takes its floors at once. */
  facade(poly: P2[], y0: number, floor0: number, floors: number, pick: (j: number, k: number, f: number, edge: number) => string): void {
    poly.forEach((p, i) => {
      const q = poly[(i + 1) % poly.length];
      const L = Math.hypot(q[0] - p[0], q[1] - p[1]);
      const k = Math.max(1, Math.round(L / BAY)), sx = L / (k * BAY);
      const dx = (q[0] - p[0]) / L, dz = (q[1] - p[1]) / L, rot = Math.atan2(-dz, dx);
      for (let j = 0; j < k; j++) {
        const x = p[0] + dx * j * BAY * sx, z = p[1] + dz * j * BAY * sx;
        const bay = this.col++ % 2000;
        for (let f = 0; f < floors;) {
          const name = pick(j, k, f, i);
          const tall = Math.max(1, PIECES[name].floors);
          this.put(name, x, y0 + f * FLOOR, z, rot, sx, 1, 1, floor0 + f, bay);
          f += tall;
        }
      }
    });
  }

  /** Corner pieces at every outside corner of `poly`, from y0, `height` (m) tall. */
  corners(poly: P2[], piece: string, y0: number, height: number, floor0: number): void {
    poly.forEach((q, i) => {
      const p = poly[(i + poly.length - 1) % poly.length], r = poly[(i + 1) % poly.length];
      const d1x = q[0] - p[0], d1z = q[1] - p[1], d2x = r[0] - q[0], d2z = r[1] - q[1];
      const turn = d1x * d2z - d1z * d2x;
      if (turn >= -1e-6) return; // (an inside corner: none)
      const l1 = Math.hypot(d1x, d1z);
      this.put(piece, q[0], y0, q[1], Math.atan2(-d1z / l1, d1x / l1), 1, height / FLOOR, 1, floor0, 0);
    });
  }

  /** A roof at y over `poly`: capped, its edge `parapet` all round, its corners. */
  roof(poly: P2[], y: number, parapet: string, corner: string, floor: number): void {
    this.caps.push({ pts: poly, y });
    this.facade(poly, y, floor, 1, () => parapet);
    this.corners(poly, corner, y, PIECES[parapet].height, floor);
  }

  /** The clutter on a roof: `n` pieces on free cells of `poly` (a bay's grid, a metre in from its edge), clear of
   *  `keep` (a top's footprint, x0 x1 z0 z1). */
  clutter(poly: P2[], y: number, n: number, kinds: [string, number][], keep: [number, number, number, number] | null): string[] {
    const b = bounds(poly);
    // (a roof square to the lot holds every cell a metre in from its edges: no need to ask, the same cells)
    const square = poly.length === 4 && poly.every((p) => (p[0] === b.x0 || p[0] === b.x1) && (p[1] === b.z0 || p[1] === b.z1));
    const cells: P2[] = [];
    for (let x = b.x0 + 1 + 1.5; x <= b.x1 - 1 - 1.5 + 1e-6; x += 3) for (let z = b.z0 + 1 + 1.5; z <= b.z1 - 1 - 1.5 + 1e-6; z += 3) {
      const corners: P2[] = [[x - 1.5, z - 1.5], [x + 1.5, z - 1.5], [x - 1.5, z + 1.5], [x + 1.5, z + 1.5]];
      if (!square && !corners.every(([cx, cz]) => inside(poly, cx, cz))) continue;
      if (keep && x + 1.5 > keep[0] && x - 1.5 < keep[1] && z + 1.5 > keep[2] && z - 1.5 < keep[3]) continue;
      cells.push([x, z]);
    }
    const used: string[] = [];
    for (let k = 0; k < n && cells.length; k++) {
      const at = cells.splice(Math.floor(this.rnd() * cells.length), 1)[0];
      const name = pickOf(this.rnd, kinds);
      // (a long piece only where its neighbour cell along x is free too: it takes both)
      const foot = PIECES[name].foot!;
      if (foot[0] > 3.2) {
        const i = cells.findIndex((c) => Math.abs(c[0] - (at[0] + 3)) < 1e-6 && Math.abs(c[1] - at[1]) < 1e-6);
        if (i < 0) continue;
        cells.splice(i, 1);
        this.put(name, at[0] + 1.5, y, at[1], 0);
      } else this.put(name, at[0], y, at[1], Math.floor(this.rnd() * 4) * (Math.PI / 2));
      used.push(name);
    }
    return used;
  }
}

// ---------------------------------------------------------------------------------------------------------------------
// the styles

/** A building on a lot. */
export function building(lot: Lot): Building {
  const rnd = stream(Math.imul(lot.seed | 0, 0x9e3779b1) >>> 0 || 1);
  const style: Style = lot.style ?? STYLES[Math.floor(rnd() * STYLES.length)];
  const b = new Builder(rnd);
  b.want = lot.top;
  if (lot.corner) b.corner = 2.5;
  const Wb = Math.max(3, Math.floor((lot.w - 2) / BAY)), Db = Math.max(3, Math.floor((lot.d - 2) / BAY));
  const floorsAll = Math.max(4, Math.round(lot.h / FLOOR));
  const out = BUILDERS[style](b, Wb, Db, floorsAll);
  let ex = 0, ez = 0;
  for (const p of b.placements) {
    // (how far a piece reaches past where it stands: what it says it stands out, a crown's or an attachment's own
    // footprint as it is scaled, else the old rule of thumb)
    const pc = PIECES[p.piece];
    let rx: number, rz: number;
    if (pc.out === undefined && (pc.role === "top" || pc.role === "attach") && pc.foot) {
      // (its footprint as scaled, along the lot's axes: a quarter turn swaps them)
      const q = Math.abs(Math.sin(p.rot)) > 0.5;
      rx = ((q ? pc.foot[1] * p.sz : pc.foot[0] * p.sx) / 2); rz = ((q ? pc.foot[0] * p.sx : pc.foot[1] * p.sz) / 2);
    } else rx = rz = pc.out ?? (p.piece.endsWith("canopy") ? 2.8 : p.piece.startsWith("mega.") ? 2.0 : 0.8);
    ex = Math.max(ex, Math.abs(p.x) + rx); ez = Math.max(ez, Math.abs(p.z) + rz);
  }
  const height = Math.max(...b.caps.map((c) => c.y));
  return {
    seed: lot.seed, style, shape: out.shape, floors: out.floors, height, segments: out.segments, top: out.top, pattern: out.pattern,
    placements: b.placements, caps: b.caps, extent: [ex, ez],
    signature: `${style}/${out.shape}/${out.segments}/${out.top}/${out.pattern}`,
  };
}

/** A lot's usual size for a style (the gallery's street and the tests): w along the street, d deep, h high (m). */
export function typicalLot(style: Style, rnd: () => number): { w: number; d: number; h: number } {
  switch (style) {
    case "mega": return { w: 30 + rnd() * 50, d: 24 + rnd() * 30, h: 30 + rnd() * 60 };
    case "brut": return { w: 24 + rnd() * 30, d: 20 + rnd() * 20, h: 25 + rnd() * 70 };
    case "flats": return { w: 15 + rnd() * 25, d: 14 + rnd() * 12, h: 14 + rnd() * 24 };
    case "strip": return { w: 12 + rnd() * 24, d: 12 + rnd() * 10, h: 8 + rnd() * 18 };
    case "ind": return { w: 24 + rnd() * 36, d: 20 + rnd() * 24, h: 8 + rnd() * 8 };
    case "retro": return { w: 20 + rnd() * 24, d: 20 + rnd() * 24, h: 40 + rnd() * 120 };
    default: return { w: 18 + rnd() * 30, d: 18 + rnd() * 24, h: 40 + rnd() * 160 };
  }
}

interface Made { shape: Shape; floors: number; segments: number; top: string; pattern: string }

function glass(b: Builder, Wb: number, Db: number, floorsAll: number): Made {
  const { rnd } = b;
  const shape: Shape = pickOf(rnd, [["rect", 3 / b.corner], ["chamfer", 2.5 * b.corner], ["round", 2 * b.corner], ["twin", Wb >= 8 && Db >= 4 ? 2 / b.corner : 0]]);
  const fins = pickOf(rnd, [["none", 2], ["alternate", 2], ["all", 1], ["ends", 1]] as [string, number][]);
  const mechEvery = randInt(rnd, 11, 19);
  const crownFloors = randInt(rnd, 1, 2);
  const W = Wb * BAY, D = Db * BAY;
  let polys: P2[][];
  if (shape === "round") { const n = Math.max(8, Math.min(24, Math.floor((Math.min(Wb, Db) * Math.PI) / 1.05))); polys = [roundOf(n % 2 ? n + 1 : n)]; }
  else if (shape === "chamfer") polys = [chamfer(rect(W, D), BAY)];
  else polys = [rect(W, D)];
  // the base, two floors: the lobby, the canopy over the front's middle bays
  const front = frontEdge(polys[0]);
  const mid = (j: number, k: number) => Math.abs(j - (k - 1) / 2) <= (k > 6 ? 1 : 0.5);
  for (const poly of polys) {
    b.facade(poly, 0, 0, 2, (j, k, _f, e) => (e === front && mid(j, k) ? "glass.canopy" : "glass.lobby"));
    b.corners(poly, "glass.corner", 0, 2 * FLOOR, 0);
  }
  let floor = 2, y = 2 * FLOOR;
  const bodyFloors = floorsAll - 2;
  // the segments: twin towers on a podium; otherwise up to two setbacks a bay in on every side
  let segs: { polys: P2[][]; floors: number }[];
  if (shape === "twin") {
    const podium = Math.min(4, Math.max(1, Math.round(bodyFloors * 0.12)));
    const tw = Math.max(3, Math.floor((Wb - 3) / 2)), td = Math.max(3, Db - 2);
    // (each a bay in from the podium's ends, the gap between them a bay at least)
    const left = -W / 2 + BAY + (tw * BAY) / 2, right = -left;
    const towers = [rect(tw * BAY, td * BAY, left, 0), rect(tw * BAY, td * BAY, right, 0)];
    const second = Math.max(4, bodyFloors - podium - randInt(rnd, 0, Math.floor(bodyFloors * 0.25)));
    segs = [{ polys, floors: podium }, { polys: towers, floors: second }];
  } else {
    const cuts = Math.min(rnd() < 0.55 ? randInt(rnd, 1, 2) : 0, Math.floor((Math.min(Wb, Db) - 3) / 2));
    segs = [];
    let left = bodyFloors, curW = Wb, curD = Db, n = shape === "round" ? polys[0].length : 0;
    for (let s = 0; s <= cuts && left > 0; s++) {
      let fl = s === cuts ? left : Math.max(3, Math.round(left * (0.45 + rnd() * 0.25)));
      if (left - fl < 3) fl = left;
      const poly = shape === "round" ? roundOf(n) : shape === "chamfer" ? chamfer(rect(curW * BAY, curD * BAY), BAY) : rect(curW * BAY, curD * BAY);
      segs.push({ polys: [poly], floors: fl });
      left -= fl; curW -= 2; curD -= 2; n = Math.max(8, n - 4);
    }
  }
  segs.forEach((sg, si) => {
    const last = si === segs.length - 1;
    for (const poly of sg.polys) {
      b.facade(poly, y, floor, sg.floors, (j, k, f) => {
        if (last && f >= sg.floors - crownFloors) return "glass.crown";
        if ((floor + f) % mechEvery === 0 && f > 0) return "glass.mech";
        const fin = fins === "all" || (fins === "alternate" && j % 2 === 1) || (fins === "ends" && (j === 0 || j === k - 1));
        return fin ? "glass.fin" : "glass.wall";
      });
      b.corners(poly, "glass.corner", y, sg.floors * FLOOR, floor);
    }
    floor += sg.floors; y += sg.floors * FLOOR;
    for (const poly of sg.polys) b.roof(poly, y, "glass.parapet", "glass.corner", floor);
  });
  // the top: a spire on a tall tower, a glass roof or a helipad on a broad one, else the roof's clutter alone
  const topPolys = segs[segs.length - 1].polys;
  const tb = bounds(topPolys[0]);
  const tw = tb.x1 - tb.x0, td = tb.z1 - tb.z0;
  const tall = y > 70;
  const top = b.want ?? pickOf(rnd, [["spire", tall ? 3 : 0.5], ["slope", shape === "rect" || shape === "twin" ? 2 : 0], ["helipad", tw >= 13 && td >= 13 ? 1.5 : 0], ["none", 1.5]]);
  for (const poly of topPolys) {
    const c = bounds(poly), cx = (c.x0 + c.x1) / 2, cz = (c.z0 + c.z1) / 2;
    let keep: [number, number, number, number] | null = null;
    if (top === "spire") {
      const s = Math.max(0.5, Math.min(1.6, (y * (0.25 + rnd() * 0.2)) / 46));
      b.put("glass.spire", cx, y, cz, 0, s, s, s, floor);
      keep = [cx - 3, cx + 3, cz - 3, cz + 3];
    } else if (top === "slope") {
      const w = c.x1 - c.x0 - 0.6, d = c.z1 - c.z0 - 0.6;
      b.put("glass.slope", cx, y, cz, 0, w, Math.min(w, d) * (0.3 + rnd() * 0.25), d, floor);
      continue;
    } else if (top === "helipad") {
      b.put("glass.helipad", cx, y, cz, 0, 1, 1, 1, floor);
      keep = [cx - 6.5, cx + 6.5, cz - 6.5, cz + 6.5];
    }
    b.clutter(poly, y, randInt(rnd, 1, 4), [["roof.mech", 2], ["roof.antenna", 1], ["roof.ac", 2], ["roof.vents", 1]], keep);
  }
  return { shape, floors: floor, segments: segs.length, top, pattern: `fins-${fins}` };
}

function deco(b: Builder, Wb: number, Db: number, floorsAll: number): Made {
  const { rnd } = b;
  const shape: Shape = pickOf(rnd, [["rect", 3 / b.corner], ["chamfer", 2 * b.corner]]);
  const pattern = pickOf(rnd, [["one", 2], ["twin", 2], ["pins", 1.5], ["stripe", 1.5]] as [string, number][]);
  const shapeOf = (w: number, d: number) => (shape === "chamfer" ? chamfer(rect(w * BAY, d * BAY), BAY) : rect(w * BAY, d * BAY));
  let poly = shapeOf(Wb, Db);
  b.facade(poly, 0, 0, 2, () => "deco.arcade");
  b.corners(poly, "deco.corner", 0, 2 * FLOOR, 0);
  let floor = 2, y = 2 * FLOOR;
  // the wedding cake: up to four segments, each a bay in on every side, the lower ones the most of the height
  const most = Math.max(1, Math.floor((Math.min(Wb, Db) - 3) / 2));
  const cuts = Math.min(most, randInt(rnd, 1, 3));
  let left = floorsAll - 2, w = Wb, d = Db;
  const pick = (j: number, k: number) => {
    if (pattern === "one") return "deco.wall";
    if (pattern === "twin") return "deco.twin";
    if (pattern === "pins") return j % 3 === 1 ? "deco.pin" : "deco.wall";
    return Math.abs(j - (k - 1) / 2) <= (k > 5 ? 1 : 0.5) ? "deco.pin" : "deco.twin";
  };
  let segments = 0;
  for (let s = 0; s <= cuts && left >= 2; s++) {
    let fl = s === cuts ? left : Math.max(2, Math.round(left * (0.5 + rnd() * 0.2)));
    if (left - fl < 2) fl = left;
    b.facade(poly, y, floor, fl, (j, k) => pick(j, k));
    b.corners(poly, "deco.corner", y, fl * FLOOR, floor);
    floor += fl; y += fl * FLOOR; left -= fl; segments++;
    const lastSeg = s === cuts || left < 2;
    // a setback's ledge: a cornice (the top two lit, floodlit), the roof a stepped parapet
    b.roof(poly, y, lastSeg ? "deco.parapet" : s >= cuts - 1 ? "deco.cornice.lit" : "deco.cornice", "deco.corner", floor);
    if (!lastSeg) {
      if (rnd() < 0.5) b.clutter(poly, y, randInt(rnd, 0, 2), [["roof.tank", 2], ["roof.ac", 1]], null);
      w -= 2; d -= 2; poly = shapeOf(w, d);
    }
  }
  const c = bounds(poly), cx = (c.x0 + c.x1) / 2, cz = (c.z0 + c.z1) / 2;
  const tall = y > 60;
  const top = b.want ?? pickOf(rnd, [["spire", tall ? 2.5 : 0.8], ["crown", c.x1 - c.x0 >= 9 && c.z1 - c.z0 >= 9 ? 2 : 0], ["none", 1]]);
  let keep: [number, number, number, number] | null = null;
  if (top === "spire") {
    const s = Math.max(0.5, Math.min(1.5, (y * (0.3 + rnd() * 0.2)) / 47.6));
    b.put("deco.spire", cx, y, cz, 0, s, s, s, floor);
    keep = [cx - 3.5, cx + 3.5, cz - 3.5, cz + 3.5];
  } else if (top === "crown") {
    b.put("deco.crown", cx, y, cz, 0, 1, 0.8 + rnd() * 0.6, 1, floor);
    keep = [cx - 4.5, cx + 4.5, cz - 4.5, cz + 4.5];
  }
  b.clutter(poly, y, randInt(rnd, 0, 2), [["roof.tank", 2], ["roof.antenna", 1], ["roof.ac", 1]], keep);
  return { shape, floors: floor, segments, top, pattern };
}

function mega(b: Builder, Wb: number, Db: number, floorsAll: number): Made {
  const { rnd } = b;
  const big = Wb >= 8 && Db >= 6 && floorsAll >= 12;
  const shape: Shape = pickOf(rnd, [["rect", 2], ["l", Wb >= 7 && Db >= 6 ? 1.5 : 0], ["u", Wb >= 9 && Db >= 6 ? 1.5 : 0], ["podium", big ? 1.6 * b.corner : 0], ["twin", big && Wb >= 11 ? 1.3 : 0]]);
  const W = Wb * BAY, D = Db * BAY;
  const poly = shape === "l" ? lShape(W, D, Math.floor(Wb * 0.4) * BAY, Math.floor(Db * 0.45) * BAY)
    : shape === "u" ? uShape(W, D, Math.floor(Wb * 0.3) * BAY, (Wb - 2 * Math.floor(Wb * 0.3)) * BAY, Math.floor(Db * 0.5) * BAY)
    : rect(W, D);
  // the walls: two or three of the six kinds, laid out in a pattern (runs of columns, bands of floors, a checker, a
  // column of one kind every third bay), a stairwell every so many bays
  const kinds = shuffled(rnd, ["mega.balcony", "mega.ac", "mega.panel", "mega.cage", "mega.box", "mega.pipe"]).slice(0, randInt(rnd, 2, 3));
  const pattern = pickOf(rnd, [["runs", 3], ["bands", 2], ["checker", 1.2], ["stacks", 1.8]] as [string, number][]);
  const band = randInt(rnd, 1, 3), salt = rnd() * 43758.5453;
  const stairEvery = randInt(rnd, 6, 11);
  const kindAt = (j: number, e: number, fl: number): string => {
    if (pattern === "bands") return kinds[Math.floor(fl / band) % kinds.length];
    if (pattern === "checker") return kinds[(j + Math.floor(fl / band)) % 2];
    if (pattern === "stacks") return j % 3 === 1 ? kinds[0] : kinds[1 + (Math.floor(fl / band) % (kinds.length - 1))];
    const run = Math.floor(j / (2 + ((e + j) % 2)));
    const u = ((Math.sin((run + 1) * 12.9898 + e * 78.233 + salt) * 43758.5453) % 1 + 1) % 1;
    return kinds[Math.floor(u * kinds.length)];
  };
  const pickAt = (floor0: number) => (j: number, k: number, f: number, e: number) => ((j + 1) % stairEvery === 0 && j < k - 1 ? "mega.stair" : kindAt(j, e, floor0 + f));
  const fe = frontEdge(poly);
  b.facade(poly, 0, 0, 1, (j, _k, _f, e) => (e === fe && j % 4 !== 3 ? "mega.stall" : j % 5 === 2 && e !== fe ? "mega.stall" : "mega.garage"));
  b.corners(poly, "mega.corner", 0, FLOOR, 0);
  const body = floorsAll - 1;
  const crowd: [string, number][] = [["roof.tank", 3], ["roof.antenna", 1.5], ["roof.dish", 2], ["roof.ac", 2], ["roof.vents", 2], ["roof.mech", 1]];
  let y = FLOOR, floor = 1, segments = 1;
  let tops: P2[][];
  if (shape === "podium" || shape === "twin") {
    // a podium the lot's size, a slab (or two) on it set back from the street
    const pod = randInt(rnd, 2, 4);
    b.facade(poly, y, floor, pod, pickAt(floor));
    b.corners(poly, "mega.corner", y, pod * FLOOR, floor);
    y += pod * FLOOR; floor += pod;
    b.roof(poly, y, "mega.parapet", "mega.corner", floor);
    const Dt = Math.max(3, Db - 2 - randInt(rnd, 0, 1));
    const cz = -D / 2 + BAY + (Dt * BAY) / 2;
    if (shape === "podium") tops = [rect(Math.max(3, Wb - 2) * BAY, Dt * BAY, 0, cz)];
    else {
      const tw = Math.max(3, Math.floor((Wb - 3) / 2)), left = -W / 2 + BAY + (tw * BAY) / 2;
      tops = [rect(tw * BAY, Dt * BAY, left, cz), rect(tw * BAY, Dt * BAY, -left, cz)];
    }
    const ex = (q: P2[]) => { const c = bounds(q); return [c.x0, c.x1, c.z0, c.z1] as [number, number, number, number]; };
    const all = tops.map(ex);
    const keep: [number, number, number, number] = [Math.min(...all.map((a) => a[0])), Math.max(...all.map((a) => a[1])), Math.min(...all.map((a) => a[2])), Math.max(...all.map((a) => a[3]))];
    b.clutter(poly, y, randInt(rnd, 1, 4), [["roof.tank", 2], ["roof.ac", 2], ["roof.vents", 1]], keep);
    const rest = body - pod;
    tops.forEach((q, i) => {
      // (the second slab of a pair a few floors shorter now and then)
      const fl = i === 1 ? Math.max(4, rest - randInt(rnd, 0, Math.floor(rest * 0.3))) : rest;
      b.facade(q, y, floor, fl, pickAt(floor));
      b.corners(q, "mega.corner", y, fl * FLOOR, floor);
      b.roof(q, y + fl * FLOOR, "mega.parapet", "mega.corner", floor + fl);
      const cells = Math.max(1, Math.floor(area(q) / -54));
      b.clutter(q, y + fl * FLOOR, randInt(rnd, Math.ceil(cells * 0.4), Math.ceil(cells * 0.8)), crowd, null);
    });
    const fl0 = rest;
    return { shape, floors: floor + fl0, segments: 2, top: "clutter", pattern: `${pattern}-${kinds.map((k) => k.slice(5)).join("+")}` };
  }
  // one step back near the top now and then: the top third a bay in
  const step = shape === "rect" && Wb >= 7 && Db >= 6 && rnd() < 0.3;
  const lower = step ? Math.round(body * (0.6 + rnd() * 0.15)) : body;
  b.facade(poly, y, floor, lower, pickAt(floor));
  b.corners(poly, "mega.corner", y, lower * FLOOR, floor);
  y += lower * FLOOR; floor += lower;
  b.roof(poly, y, "mega.parapet", "mega.corner", floor);
  let topPoly = poly;
  if (step) {
    topPoly = rect(W - 2 * BAY, D - 2 * BAY);
    b.clutter(poly, y, randInt(rnd, 1, 3), [["roof.tank", 2], ["roof.ac", 2]], [-(W / 2 - BAY), W / 2 - BAY, -(D / 2 - BAY), D / 2 - BAY]);
    const upper = body - lower;
    b.facade(topPoly, y, floor, upper, pickAt(floor));
    b.corners(topPoly, "mega.corner", y, upper * FLOOR, floor);
    y += upper * FLOOR; floor += upper; segments++;
    b.roof(topPoly, y, "mega.parapet", "mega.corner", floor);
  }
  tops = [topPoly];
  // a crowded roof: tanks, antennas, dishes, AC units, vents, a plant room
  const cells = Math.max(1, Math.floor((Wb * Db) / 6));
  b.clutter(topPoly, y, randInt(rnd, Math.ceil(cells * 0.4), Math.ceil(cells * 0.8)), crowd, null);
  return { shape, floors: floor, segments, top: "clutter", pattern: `${pattern}-${kinds.map((k) => k.slice(5)).join("+")}` };
}

// ---------------------------------------------------------------------------------------------------------------------
// the world plan's phase 4: brutalist, mid-rise flats, the neon strip, industrial, retro-futurist

/** The roof's top pieces' keep-out box (x0 x1 z0 z1) round `n` boxes. */
const keepOf = (boxes: [number, number, number, number][]): [number, number, number, number] | null =>
  boxes.length ? [Math.min(...boxes.map((k) => k[0])), Math.max(...boxes.map((k) => k[1])), Math.min(...boxes.map((k) => k[2])), Math.max(...boxes.map((k) => k[3]))] : null;

function brut(b: Builder, Wb: number, Db: number, floorsAll: number): Made {
  const { rnd } = b;
  const shape: Shape = pickOf(rnd, [["rect", 3 / b.corner], ["l", Wb >= 7 && Db >= 6 ? 1.5 * b.corner : 0], ["cantilever", Wb >= 7 && floorsAll >= 8 ? 2 : 0], ["podium", Wb >= 8 && Db >= 6 && floorsAll >= 12 ? 1.5 * b.corner : 0]]);
  // the walls: one kind all over, or blind ends, or slits and blind bays banded by a ribbon every few floors
  const pattern = pickOf(rnd, [["slits", 2], ["grid", 2], ["bands", 2], ["blind", 1.5], ["mixed", 1.5]] as [string, number][]);
  const bandEvery = randInt(rnd, 3, 6);
  const pick = (floor0: number) => (j: number, k: number, f: number): string => {
    if (pattern === "slits") return "brut.slit";
    if (pattern === "grid") return "brut.grid";
    if (pattern === "bands") return "brut.band";
    if (pattern === "blind") return j === 0 || j === k - 1 ? "brut.blank" : "brut.grid";
    return (floor0 + f) % bandEvery === 0 ? "brut.band" : j % 2 ? "brut.slit" : "brut.blank";
  };
  const W = Wb * BAY, D = Db * BAY;
  // (the lobby lit behind the front's middle bays, dark glass behind the columns elsewhere)
  const base = (poly: P2[]) => { const fe = frontEdge(poly); b.facade(poly, 0, 0, 2, (j, k, _f, e) => (e === fe && Math.abs(j - (k - 1) / 2) <= (k > 6 ? 1 : 0.5) ? "brut.lobby" : "brut.pilotis")); b.corners(poly, "brut.corner", 0, 2 * FLOOR, 0); };
  const block = (poly: P2[], y: number, floor: number, fl: number) => { b.facade(poly, y, floor, fl, pick(floor)); b.corners(poly, "brut.corner", y, fl * FLOOR, floor); };
  let y: number, floor: number, top: P2[], segments = 1;
  const body = floorsAll - 2;
  if (shape === "cantilever") {
    // the lower block short of the lot's right end by two bays, the upper the lot's whole width over it: its underside
    // capped, the lower one's roof inside it
    const lower = rect((Wb - 2) * BAY, D, -BAY, 0);
    base(lower);
    const lowF = Math.max(3, Math.round(body * (0.5 + rnd() * 0.2))), upF = Math.max(2, body - lowF);
    block(lower, 2 * FLOOR, 2, lowF);
    y = (2 + lowF) * FLOOR; floor = 2 + lowF;
    top = rect(W, D);
    b.caps.push({ pts: top, y });
    block(top, y, floor, upF);
    y += upF * FLOOR; floor += upF; segments = 2;
  } else if (shape === "podium") {
    // a podium the lot's size, a slab on it to the back
    const pod = randInt(rnd, 2, 3), poly = rect(W, D);
    base(poly);
    block(poly, 2 * FLOOR, 2, pod);
    y = (2 + pod) * FLOOR; floor = 2 + pod;
    b.roof(poly, y, "brut.parapet", "brut.corner", floor);
    top = rect(Math.max(3, Wb - 4) * BAY, Math.max(3, Db - 2) * BAY, 0, -BAY);
    const tb = bounds(top);
    b.clutter(poly, y, randInt(rnd, 0, 2), [["roof.ac", 2], ["roof.vents", 1]], [tb.x0, tb.x1, tb.z0, tb.z1]);
    const rest = Math.max(3, body - pod);
    block(top, y, floor, rest);
    y += rest * FLOOR; floor += rest; segments = 2;
  } else {
    const poly = shape === "l" ? lShape(W, D, Math.floor(Wb * 0.4) * BAY, Math.floor(Db * 0.45) * BAY) : rect(W, D);
    base(poly);
    block(poly, 2 * FLOOR, 2, body);
    y = floorsAll * FLOOR; floor = floorsAll; top = poly;
  }
  b.roof(top, y, "brut.parapet", "brut.corner", floor);
  // the top: one or two service towers along the back, the clutter round them
  const tb = bounds(top), tw = tb.x1 - tb.x0;
  const n = pickOf(rnd, [[0, 1], [1, 2.5], [2, tw >= 21 ? 1.2 : 0]] as [number, number][]);
  const keep: [number, number, number, number][] = [];
  for (let k = 0; k < n; k++) {
    const x = n === 2 ? (k ? tb.x1 - 4.5 : tb.x0 + 4.5) : tb.x0 + 4 + rnd() * Math.max(0, tw - 8);
    const z = tb.z0 + 3.6;
    b.put("brut.tower", x, y, z, 0, 1, 0.7 + rnd() * 0.6, 1, floor);
    keep.push([x - 3.2, x + 3.2, z - 2.6, z + 2.6]);
  }
  b.clutter(top, y, randInt(rnd, 1, 3), [["roof.mech", 1.5], ["roof.vents", 2], ["roof.ac", 1.5]], keepOf(keep));
  return { shape, floors: floor, segments, top: n ? `tower${n}` : "none", pattern };
}

function flats(b: Builder, Wb: number, Db: number, floorsAll: number): Made {
  const { rnd } = b;
  const most = Math.max(4, Math.min(10, floorsAll));
  const shape: Shape = pickOf(rnd, [["rect", 3], ["l", Wb >= 7 && Db >= 6 ? 1 * b.corner * b.corner : 0], ["terrace", Wb >= 6 ? 2.5 : 0]]);
  const pattern = pickOf(rnd, [["punched", 2], ["balconies", 2], ["bays", 1.5], ["fire", 2]] as [string, number][]);
  // the street: shops with a front door in the middle, homes (front doors and windows), or the two in turn
  const street = pickOf(rnd, [["shops", 2.5], ["homes", 1.2], ["mixed", 1.5]] as [string, number][]);
  // a penthouse a bay back from the front on the top floor now and then
  const penthouse = shape !== "l" && Db >= 4 && rnd() < 0.4;
  const W = Wb * BAY, D = Db * BAY;
  // the parts: one block, or a terrace of two or three each its own height (one the tallest)
  const parts: { poly: P2[]; floors: number }[] = [];
  if (shape === "terrace") {
    const n = Math.min(Math.floor(Wb / 2), randInt(rnd, 2, 3));
    let left = Wb, x = -W / 2;
    for (let i = 0; i < n; i++) {
      const wb = i === n - 1 ? left : Math.max(2, Math.min(left - 2 * (n - 1 - i), randInt(rnd, 2, Math.max(2, Math.floor(left / (n - i)) + 1))));
      parts.push({ poly: rect(wb * BAY, D, x + (wb * BAY) / 2, 0), floors: Math.max(3, most - randInt(rnd, 0, 3)) });
      x += wb * BAY; left -= wb;
    }
    parts[Math.floor(rnd() * parts.length)].floors = most;
  } else parts.push({ poly: shape === "l" ? lShape(W, D, Math.floor(Wb * 0.4) * BAY, Math.floor(Db * 0.45) * BAY) : rect(W, D), floors: most });
  let top = 0, segments = 0;
  for (const { poly, floors: all } of parts) {
    const fe = frontEdge(poly);
    const floors = penthouse && all >= 5 ? all - 1 : all;
    b.facade(poly, 0, 0, 1, (j, k, _f, e) => {
      if (e !== fe) return "flats.window";
      if (street === "shops") return j === Math.floor(k / 2) ? "flats.door" : "flats.shop";
      if (street === "homes") return j % 3 === 1 ? "flats.door" : "flats.window";
      return j % 2 ? "flats.door" : "flats.shop";
    });
    b.corners(poly, "flats.corner", 0, FLOOR, 0);
    b.facade(poly, FLOOR, 1, floors - 1, (j, k, f, e) => {
      if (e !== fe) return "flats.window";
      if (pattern === "balconies") return j % 2 === 1 ? "flats.balcony" : "flats.window";
      if (pattern === "bays") return j % 3 === 1 ? "flats.bay" : "flats.window";
      if (pattern === "fire") return j === 1 || (k > 6 && j === k - 2) ? (f % 2 ? "flats.fire2" : "flats.fire") : "flats.window";
      return "flats.window";
    });
    b.corners(poly, "flats.corner", FLOOR, (floors - 1) * FLOOR, 1);
    let y = floors * FLOOR;
    b.roof(poly, y, "flats.parapet", "flats.corner", floors);
    segments++;
    let roof = poly;
    if (floors < all) {
      // the penthouse: the top floor a bay back from the front, its roof the one with the clutter
      const c = bounds(poly);
      roof = rect(c.x1 - c.x0, c.z1 - c.z0 - BAY, (c.x0 + c.x1) / 2, (c.z0 + c.z1) / 2 - BAY / 2);
      b.facade(roof, y, floors, 1, (j, _k, _f, e) => (e === frontEdge(roof) && j % 2 === 0 ? "flats.balcony" : "flats.window"));
      b.corners(roof, "flats.corner", y, FLOOR, floors);
      y += FLOOR;
      b.roof(roof, y, "flats.parapet", "flats.corner", all);
      segments++;
    }
    b.clutter(roof, y, randInt(rnd, 1, 3), [["roof.watertower", 2], ["roof.hatch", 2], ["roof.ac", 1], ["roof.dish", 1]], null);
    top = Math.max(top, all);
  }
  return { shape, floors: top, segments, top: penthouse ? "penthouse" : "clutter", pattern: `${pattern}-${street}` };
}

function strip(b: Builder, Wb: number, Db: number, floorsAll: number): Made {
  const { rnd } = b;
  const most = Math.max(2, Math.min(7, floorsAll));
  const W = Wb * BAY, D = Db * BAY;
  // the row: narrow buildings across the lot, a bay to three each, their fronts on the street, each its own height and
  // its own front (signs all over, windows with a floor of signs, or the two in turn)
  const parts: { x: number; wb: number; db: number; floors: number; front: string }[] = [];
  for (let left = Wb, x = -W / 2; left > 0;) {
    const wb = Math.min(left, pickOf(rnd, [[1, 2], [2, 3], [3, 2]] as [number, number][]));
    parts.push({ x, wb, db: Math.max(3, Db - randInt(rnd, 0, 2)), floors: randInt(rnd, 2, most), front: pickOf(rnd, [["signs", 2], ["windows", 1.5], ["mixed", 2]] as [string, number][]) });
    x += wb * BAY; left -= wb;
  }
  parts[Math.floor(rnd() * parts.length)].floors = most;
  const tops = new Set<string>();
  for (const p of parts) {
    const poly = rect(p.wb * BAY, p.db * BAY, p.x + (p.wb * BAY) / 2, D / 2 - (p.db * BAY) / 2);
    const fe = frontEdge(poly), front = D / 2;
    b.facade(poly, 0, 0, 1, (j, k, _f, e) => (e === fe ? (k === 1 || j % 2 ? "strip.stall" : "strip.shop") : "strip.window"));
    b.corners(poly, "strip.corner", 0, FLOOR, 0);
    b.facade(poly, FLOOR, 1, p.floors - 1, (j, _k, f, e) => {
      if (e !== fe) return f % 2 ? "strip.louvre" : "strip.window";
      if (p.front === "signs") return (j + f) % 3 === 2 ? "strip.window" : "strip.sign";
      if (p.front === "windows") return f === 0 ? "strip.sign" : "strip.window";
      return (j + f) % 2 ? "strip.sign" : "strip.window";
    });
    b.corners(poly, "strip.corner", FLOOR, (p.floors - 1) * FLOOR, 1);
    const y = p.floors * FLOOR;
    b.roof(poly, y, "strip.parapet", "strip.corner", p.floors);
    // a blade up the front of some, from the first floor to near the roof
    if (p.floors >= 3 && rnd() < 0.5) b.put("strip.blade", p.x + 0.4, FLOOR + 0.3, front, 0, 1, (p.floors - 1) * FLOOR - 0.9, 1, 1, 0);
    // on a three-bay roof a board or letters to the street, else the roof's clutter
    const roll = rnd();
    const cx = p.x + (p.wb * BAY) / 2;
    if (p.wb === 3 && roll < 0.4) { b.put("strip.billboard", cx, y, front - 1.4, 0, 1, 1, 1, p.floors); tops.add("billboard"); b.clutter(poly, y, randInt(rnd, 0, 1), [["roof.ac", 2], ["roof.tank", 1]], [cx - 4.6, cx + 4.6, front - 2.2, front]); }
    else if (p.wb === 3 && roll < 0.7) { b.put("strip.letters", cx, y, front - 0.8, 0, 1, 1, 1, p.floors); tops.add("letters"); b.clutter(poly, y, randInt(rnd, 0, 1), [["roof.ac", 2], ["roof.tank", 1]], [cx - 4.6, cx + 4.6, front - 1.4, front]); }
    else b.clutter(poly, y, randInt(rnd, 0, 2), [["roof.ac", 2], ["roof.tank", 1], ["roof.vents", 1], ["roof.dish", 1]], null);
  }
  return { shape: "row", floors: most, segments: parts.length, top: tops.size ? [...tops].sort().join("+") : "clutter", pattern: parts.map((p) => `${p.wb}${p.front[0]}`).join("") };
}

function ind(b: Builder, Wb: number, Db: number, floorsAll: number): Made {
  const { rnd } = b;
  const fl = Math.max(2, Math.min(4, floorsAll));
  const shape: Shape = pickOf(rnd, [["shed", 2.5], ["works", Wb >= 9 ? 2.5 : 0], ["l", Wb >= 7 && Db >= 6 ? 1 : 0]]);
  const W = Wb * BAY, D = Db * BAY;
  // a works: the shed to the right, a yard to the left with silos, a cooling tower or stacks
  const yb = shape === "works" ? Math.min(Wb - 5, randInt(rnd, 3, 6)) : 0;
  const poly = shape === "l" ? lShape(W, D, Math.floor(Wb * 0.4) * BAY, Math.floor(Db * 0.45) * BAY) : rect((Wb - yb) * BAY, D, (yb * BAY) / 2, 0);
  const fe = frontEdge(poly);
  const doors = pickOf(rnd, [["rollers", 2], ["docks", 1.5], ["mixed", 2]] as [string, number][]);
  b.facade(poly, 0, 0, 1, (j, _k, _f, e) => {
    if (e !== fe) return j % 4 === 2 ? "ind.roller" : "ind.ribbed";
    if (doors === "rollers") return j % 2 === 0 ? "ind.roller" : "ind.ribbed";
    if (doors === "docks") return j % 3 !== 2 ? "ind.dock" : "ind.ribbed";
    return j % 3 === 0 ? "ind.roller" : j % 3 === 1 ? "ind.dock" : "ind.ribbed";
  });
  b.facade(poly, FLOOR, 1, fl - 1, (j, _k, f) => (f === fl - 2 ? "ind.high" : j % 5 === 3 ? "ind.vent" : "ind.ribbed"));
  b.corners(poly, "ind.corner", 0, fl * FLOOR, 0);
  const y = fl * FLOOR;
  b.roof(poly, y, "ind.eave", "ind.corner", fl);
  // the roof: north lights in rows across a deep shed, else pipes, vents and units, now and then a stack
  const pb = bounds(poly), sw = pb.x1 - pb.x0;
  let top = "flat";
  if (shape !== "l" && Db >= 5 && rnd() < 0.55) {
    const tdz = 4.5, n = Math.floor((D - 2) / tdz);
    for (let k = 0; k < n; k++) b.put("ind.sawtooth", (pb.x0 + pb.x1) / 2, y, -D / 2 + 1 + k * tdz, 0, sw - 1.2, 2.2, tdz, fl);
    top = "sawtooth";
  } else {
    b.clutter(poly, y, randInt(rnd, 1, 4), [["roof.pipes", 2], ["roof.vents", 2], ["roof.ac", 1.5], ["roof.mech", 1]], null);
    if (rnd() < 0.3) { b.put("ind.stack", pb.x1 - 2.2, y, pb.z0 + 2.2, 0, 0.8, 0.5 + rnd() * 0.4, 0.8, fl); top = "stack"; }
  }
  // the yard
  let yard = "none";
  if (yb) {
    const yw = yb * BAY, x = -W / 2 + yw / 2;
    yard = pickOf(rnd, [["silos", 2], ["cooling", yb >= 5 ? 1.5 : 0], ["stacks", 1.5]] as [string, number][]);
    if (yard === "silos") {
      const s = Math.min(1, (yw - 1) / 7), n = Math.max(1, Math.floor((D - 2) / (7.5 * s)));
      for (let k = 0; k < n; k++) b.put("ind.silo", x, 0, -D / 2 + 1 + 3.75 * s + k * 7.5 * s, 0, s, s * (0.8 + rnd() * 0.5), s);
    } else if (yard === "cooling") {
      const s = Math.min(1.2, (Math.min(yw, D) - 1) / 18);
      b.put("ind.cooling", x, 0, 0, 0, s, s, s);
    } else {
      const n = randInt(rnd, 1, 2);
      for (let k = 0; k < n; k++) b.put("ind.stack", x, 0, n === 1 ? 0 : (k ? 1 : -1) * Math.min(D / 4, 6), 0, 1, 0.7 + rnd() * 0.6, 1);
    }
  }
  return { shape, floors: fl, segments: 1, top, pattern: `${doors}-${yard}` };
}

function retro(b: Builder, Wb: number, Db: number, floorsAll: number): Made {
  const { rnd } = b;
  const shape: Shape = pickOf(rnd, [["round", 4], ["chamfer", 1.5]]);
  const pattern = pickOf(rnd, [["ribbon", 2], ["fins", 2], ["bands", 1.5]] as [string, number][]);
  const bandEvery = randInt(rnd, 4, 8);
  // a saucer round the drum on some (its shaft narrower, so the disc stands out from it)
  const disc = shape === "round" && floorsAll >= 14 && rnd() < 0.45;
  let n = Math.max(8, Math.min(24, Math.floor((Math.min(Wb, Db) * Math.PI) / 1.05)));
  if (disc) n = Math.max(8, n - 6);
  if (n % 2) n++;
  const polyOf = (k: number, w: number, d: number) => (shape === "round" ? roundOf(k) : chamfer(rect(w * BAY, d * BAY), BAY));
  let poly = polyOf(n, Wb, Db);
  b.facade(poly, 0, 0, 2, () => "retro.lobby");
  b.corners(poly, "retro.corner", 0, 2 * FLOOR, 0);
  let floor = 2, y = 2 * FLOOR, segments = 0;
  const body = floorsAll - 2;
  const cut = !disc && Math.min(Wb, Db) >= 7 && rnd() < 0.4;
  const pick = (floor0: number) => (j: number, _k: number, f: number) => {
    if (pattern === "bands" && (floor0 + f) % bandEvery === 0) return "retro.panel";
    return pattern === "fins" && j % 2 === 1 ? "retro.fin" : "retro.ribbon";
  };
  const segs = cut ? [Math.max(3, Math.round(body * (0.55 + rnd() * 0.2)))] : [body];
  if (cut) segs.push(Math.max(2, body - segs[0]));
  let w = Wb, d = Db, k = n;
  segs.forEach((fl, i) => {
    b.facade(poly, y, floor, fl, pick(floor));
    b.corners(poly, "retro.corner", y, fl * FLOOR, floor);
    if (disc && i === 0) {
      const at = Math.max(3, Math.round(fl * (0.55 + rnd() * 0.25)));
      const r = Math.max(...poly.map((p) => Math.hypot(p[0], p[1])));
      const s = Math.min((r + 5) / 12.5, (Math.min(Wb, Db) * BAY / 2 + 1) / 12.5);
      b.put("retro.disc", 0, y + at * FLOOR - 2.2 * s, 0, 0, s, s * 0.9, s, floor + at);
    }
    floor += fl; y += fl * FLOOR; segments++;
    b.roof(poly, y, "retro.parapet", "retro.corner", floor);
    if (i < segs.length - 1) { w -= 2; d -= 2; k = Math.max(8, k - 4); poly = polyOf(k, w, d); }
  });
  const c = bounds(poly), cx = (c.x0 + c.x1) / 2, cz = (c.z0 + c.z1) / 2, r = Math.min(c.x1 - c.x0, c.z1 - c.z0) / 2;
  const top = b.want ?? pickOf(rnd, [["saucer", 2], ["needle", y > 60 ? 2 : 0.6], ["dish", r >= 5.5 ? 1.2 : 0], ["none", 1]] as [string, number][]);
  let keep: [number, number, number, number] | null = null;
  if (top === "saucer") { const s = Math.min((r + 2.5) / 12.5, (Math.min(Wb, Db) * BAY / 2 + 1) / 12.5); b.put("retro.saucer", cx, y, cz, 0, s, s, s, floor); keep = [c.x0, c.x1, c.z0, c.z1]; }
  else if (top === "needle") { const s = Math.max(0.6, Math.min(1.4, y / 90)); b.put("retro.needle", cx, y, cz, 0, s, s, s, floor); keep = [cx - 3.5, cx + 3.5, cz - 3.5, cz + 3.5]; }
  else if (top === "dish") { b.put("retro.dish", cx, y, cz, 0, 1, 1, 1, floor); keep = [cx - 5.2, cx + 5.2, cz - 5.2, cz + 5.2]; }
  if (keep === null || top !== "saucer") b.clutter(poly, y, randInt(rnd, 0, 2), [["roof.dish", 2], ["roof.vents", 1], ["roof.ac", 1]], keep);
  return { shape, floors: floor, segments, top, pattern: `${pattern}${disc ? "-disc" : ""}` };
}

const BUILDERS: Record<Style, (b: Builder, Wb: number, Db: number, floorsAll: number) => Made> = { glass, deco, mega, brut, flats, strip, ind, retro };
