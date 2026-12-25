// The building kit's pieces (the world pass's phases 1 and 4, docs/DRIVE-WORLD-PLAN.md): eight styles (corporate glass,
// Art Deco, the megablock; brutalist, mid-rise flats, the neon strip, industrial, retro-futurist), the roofs' clutter
// and the things the rules attach to buildings, each piece a soup of triangles with its lines (kit-geo.ts), made here
// in code rather than in Blender: buildings are mostly boxes, and a piece made in code can have seeded variants and
// shows in the gallery as soon as it is saved.
//
// The frames the pieces are made in (three's axes, metres):
//   - a wall or a base: a facade tile `bays` across and `floors` high, its face on z = 0 looking out along +z, x from 0
//     along it, y up from its floor; details stand out to z > 0 and windows sink to z < 0;
//   - a corner: a building's outside corner at the origin, the facade coming in along -x (looking out along +z) and
//     the one going on along -z (looking out along +x); a floor high (stretched for a base or a parapet);
//   - a parapet: a roof's edge a bay long, its outer face on z = 0, standing on the roof (y = 0);
//   - a top or a roof's clutter: centred on the origin, standing on the roof; `foot` its footprint (m).

import { Soup, BAY, FLOOR, NONE, DIM, BRIGHT, atX, atY, atZ, vertical, edgeWhere, type V3, type Part } from "./kit-geo.ts";

export type Style = "glass" | "deco" | "mega" | "brut" | "flats" | "strip" | "ind" | "retro";
/** The eight styles (the world plan's section 2), in the order kit-draw.ts's shader counts them. */
export const STYLES: Style[] = ["glass", "deco", "mega", "brut", "flats", "strip", "ind", "retro"];
/** A piece's job: a facade tile (a wall, a base at the street), a corner, a roof's edge (a parapet), a crown on a roof
 *  (a top), a roof's clutter, or an attachment: a thing a building's rules place where they like (a blade sign on a
 *  front, a saucer round a drum, a silo in a yard). */
export type Role = "wall" | "base" | "corner" | "parapet" | "top" | "roof" | "attach";

export interface Piece {
  name: string;
  style: Style | "any";
  role: Role;
  /** a wall's or a base's size on the grid */
  bays: number; floors: number;
  /** a parapet's, a top's or a clutter's height (m) */
  height: number;
  /** a top's or a clutter's footprint (m, across x and z) */
  foot?: [number, number];
  /** how far it stands out of its tile (m; a lot's extent counts it): 0.8 if not given */
  out?: number;
  make: () => Soup;
  /** a wall's or a base's far version (kit-draw.ts draws it past the near ring): flat in the wall's plane, its windows
   *  where the piece's are (lit by the same cells), its lines the ones that still read from a distance */
  flat?: () => Soup;
}

const W = BAY, H = FLOOR;
const both = (...tests: ((a: V3, b: V3) => boolean)[]) => (a: V3, b: V3) => tests.every((t) => t(a, b));
/** the front's vertical edges */
const frontUp = (z1: number, k: number) => edgeWhere(both(atZ(z1), vertical), k);

// ---------------------------------------------------------------------------------------------------------------------
// corporate glass: curtain walls, fins, a lit crown, a spire or a glass roof

function glassWall(o: { fin?: boolean; crown?: boolean; mech?: boolean } = {}): Soup {
  const s = new Soup();
  if (o.mech) {
    // a mechanical floor: louvres over a dark backing
    s.quad([0, 0, -0.1], [W, 0, -0.1], [W, H, -0.1], [0, H, -0.1], "shell", NONE, NONE, NONE, NONE);
    for (let k = 0; k < 7; k++) { const y = 0.35 + k * 0.45; s.box(0, y, -0.1, W, y + 0.1, 0.16, "trim", edgeWhere(both(atZ(0.16), atY(y + 0.1)), DIM), "x0 x1 z0"); }
  } else {
    // the spandrel at the slab, the glass set back above it, the step between
    s.quad([0, 0, 0], [W, 0, 0], [W, 0.9, 0], [0, 0.9, 0], "shell", NONE, NONE, DIM, NONE);
    s.quad([0, 0.9, 0], [W, 0.9, 0], [W, 0.9, -0.07], [0, 0.9, -0.07], "trim", NONE, NONE, NONE, NONE);
    s.quad([0, 0.9, -0.07], [W, 0.9, -0.07], [W, H, -0.07], [0, H, -0.07], "glass", NONE, NONE, NONE, NONE);
    if (o.crown) s.box(0, 0.82, 0, W, 0.9, 0.05, "light", NONE, "x0 x1 z0 y0");
  }
  // the mullion at the bay's left edge (the next tile's covers the right)
  s.box(0, 0, -0.07, 0.09, H, 0.11, "trim", frontUp(0.11, DIM), "y0 y1 z0");
  if (o.fin) s.box(W / 2 - 0.07, 0, -0.07, W / 2 + 0.07, H, 0.75, "trim", frontUp(0.75, DIM), "y0 y1 z0");
  return s;
}

function glassBase(canopy: boolean): Soup {
  // a double-height lobby behind its glass: the band over it, the soffit out to the glass, the glass's mullions and a
  // transom, inside a lit back wall and ceiling and a mezzanine's edge, a column at the bay's edge
  const s = new Soup(), top = 2 * H, sof = top - 0.6, deep = -3.2, face = -0.9;
  s.quad([0, sof, 0], [W, sof, 0], [W, top, 0], [0, top, 0], "shell", DIM, NONE, NONE, NONE);
  s.quad([0, sof, face], [W, sof, face], [W, sof, 0], [0, sof, 0], "shell", NONE, NONE, NONE, NONE);
  s.quad([0, 0, deep], [W, 0, deep], [W, sof, deep], [0, sof, deep], "lobby", NONE, NONE, NONE, NONE);
  s.quad([0, sof, deep], [W, sof, deep], [W, sof, face], [0, sof, face], "lobby", NONE, NONE, NONE, NONE);
  s.box(0, 3.4, deep, W, 3.6, -2.0, "trim", edgeWhere(both(atZ(-2.0), atY(3.6)), DIM), "x0 x1");
  s.box(1.45, 0, face - 0.06, 1.55, sof, face + 0.06, "trim", frontUp(face + 0.06, DIM), "y0 y1 z0");
  s.box(0.4, 3.45, face - 0.06, W, 3.55, face + 0.06, "trim", edgeWhere(both(atZ(face + 0.06), atY(3.55)), DIM), "x0 x1 z0");
  // (the column only out to the glass: any deeper and it hides the lobby from up the street)
  s.box(0, 0, face - 0.1, 0.4, sof, 0.12, "shell", frontUp(0.12, DIM), "y0 y1");
  s.box(0.4, sof - 0.06, -0.12, W, sof, 0, "light", NONE, "x0 x1 z0");
  if (canopy) {
    s.box(0, 3.6, 0, W, 3.85, 2.7, "shell", edgeWhere(atZ(2.7), BRIGHT), "x0 x1 z0");
    s.box(0, 3.54, 2.45, W, 3.6, 2.6, "light", NONE, "x0 x1 y1");
  }
  return s;
}

function glassCorner(): Soup {
  return new Soup().box(-0.18, 0, -0.18, 0.1, H, 0.1, "shell", edgeWhere(both(atX(0.1), atZ(0.1)), BRIGHT), "y0 y1");
}

function glassParapet(): Soup {
  const s = new Soup();
  s.box(0, 0, -0.3, W, 1.2, 0.06, "shell", (a, b) => (atY(1.2)(a, b) ? (atZ(0.06)(a, b) ? BRIGHT : DIM) : NONE), "x0 x1 y0");
  s.box(0, 1.2, -0.04, W, 1.25, 0.06, "light", NONE, "x0 x1 y0");
  return s;
}

function glassSpire(): Soup {
  const s = new Soup();
  // a square needle (four sides turned a quarter, its corners bright), a light at its tip
  s.lathe(0, 0, [[2.6, 0], [2.0, 8], [0.3, 40], [0.06, 46]], 4, "shell", (i) => (i === 0 ? NONE : DIM), BRIGHT, Math.PI / 4);
  s.box(-0.22, 46, -0.22, 0.22, 46.7, 0.22, "beacon");
  return s;
}

function glassRoofSlope(): Soup {
  // a glass roof falling to the front: a unit wedge (x and z -0.5..0.5, y 0..1), stretched to the roof it sits on; its
  // outline bright, mullions down the slope, a light along the ridge
  const s = new Soup();
  const strips = 6;
  for (let k = 0; k < strips; k++) {
    const x0 = -0.5 + k / strips, x1 = -0.5 + (k + 1) / strips;
    s.quad([x0, 0, 0.5], [x1, 0, 0.5], [x1, 1, -0.5], [x0, 1, -0.5], "trim", BRIGHT, k === strips - 1 ? BRIGHT : DIM, BRIGHT, k === 0 ? BRIGHT : NONE);
  }
  s.tri([-0.5, 0, 0.5], [-0.5, 1, -0.5], [-0.5, 0, -0.5], "shell", NONE, NONE, BRIGHT);
  s.tri([0.5, 0, 0.5], [0.5, 0, -0.5], [0.5, 1, -0.5], "shell", NONE, NONE, NONE);
  s.quad([0.5, 0, -0.5], [-0.5, 0, -0.5], [-0.5, 1, -0.5], [0.5, 1, -0.5], "shell", NONE, NONE, BRIGHT, NONE);
  s.box(-0.5, 0.985, -0.52, 0.5, 1.0, -0.49, "light", NONE, "x0 x1");
  return s;
}

function helipad(): Soup {
  const s = new Soup();
  s.lathe(0, 0, [[5.2, 0], [5.2, 2.2]], 8, "trim", (i) => (i === 1 ? DIM : NONE), DIM, Math.PI / 8, true);
  s.lathe(0, 0, [[6.2, 2.2], [6.2, 2.6]], 8, "shell", (i) => (i === 1 ? BRIGHT : DIM), NONE, Math.PI / 8);
  s.lathe(0, 0, [[5.4, 2.6], [5.6, 2.6], [5.6, 2.66], [5.4, 2.66]], 24, "light", () => NONE, NONE, 0, true);
  return s;
}

// ---------------------------------------------------------------------------------------------------------------------
// Art Deco: piers and pinstripes, punched windows, stepped setbacks with cornices, a stepped spire or a finned crown

function decoPier(x0: number, x1: number, out: number, top = H): Soup {
  return new Soup().box(x0, 0, -0.05, x1, top, out, "shell", frontUp(out, DIM), "y0 y1 z0");
}

function decoWall(kind: "one" | "two" | "pin"): Soup {
  const s = new Soup();
  if (kind === "pin") {
    // pinstripes: thin ribs and tall slits between them
    for (const x of [0, 1, 2]) s.box(x, 0, -0.05, x + 0.2, H, 0.24, "shell", frontUp(0.24, DIM), "y0 y1 z0");
    const holes = [0, 1, 2].map((x) => ({ x0: x + 0.4, y0: 0.55, x1: x + 0.85, y1: 3.25 }));
    const segs = [[0.2, 1], [1.2, 2], [2.2, 3]];
    for (const [a, b] of segs) s.wall(a, 0, b, H, 0, "shell", holes.filter((h) => h.x0 > a && h.x1 < b), { depth: 0.22 });
    return s;
  }
  // a fluted pier: its middle sunk between two ribs
  s.box(0, 0, -0.05, 0.13, H, 0.32, "shell", edgeWhere(both(atZ(0.32), atX(0)), DIM), "y0 y1 z0");
  s.box(0.37, 0, -0.05, 0.5, H, 0.32, "shell", edgeWhere(both(atZ(0.32), atX(0.5)), DIM), "y0 y1 z0");
  s.box(0.13, 0, -0.05, 0.37, H, 0.24, "shell", frontUp(0.24, DIM), "y0 y1 z0 x0 x1");
  const holes = kind === "one" ? [{ x0: 0.95, y0: 1.0, x1: 2.55, y1: 3.1 }] : [{ x0: 0.85, y0: 0.95, x1: 1.6, y1: 3.15 }, { x0: 1.9, y0: 0.95, x1: 2.65, y1: 3.15 }];
  // the windows, and under them a sunk spandrel panel with a zigzag across it
  s.wall(0.5, 0, W, H, 0, "shell", [...holes, { x0: 0.85, y0: 0.15, x1: 2.65, y1: 0.76, depth: 0.08, fill: "trim" }], { depth: 0.26 });
  for (const h of holes) s.box(h.x0 - 0.08, h.y0 - 0.12, -0.02, h.x1 + 0.08, h.y0, 0.12, "trim", edgeWhere(both(atZ(0.12), atY(h.y0)), DIM), "z0");
  const zig = 6, zx0 = 0.97, zx1 = 2.53, t = 0.05;
  for (let k = 0; k < zig; k++) {
    const xa = zx0 + ((zx1 - zx0) * k) / zig, xb = zx0 + ((zx1 - zx0) * (k + 1)) / zig;
    const ya = k % 2 ? 0.6 : 0.28, yb = k % 2 ? 0.28 : 0.6;
    s.quad([xa, ya, -0.07], [xb, yb, -0.07], [xb, yb + t, -0.07], [xa, ya + t, -0.07], "trim", DIM, NONE, DIM, NONE);
  }
  return s;
}

function decoBase(): Soup {
  const s = new Soup(), top = 2 * H;
  s.add(decoPier(0, 0.6, 0.45, top - 0.35));
  // a tall opening into a lit shop (its back the shop's glow, deep in), a transom window over it, the base's cornice
  s.wall(0.6, 0, W, top - 0.35, 0, "shell", [{ x0: 0.9, y0: 0, x1: 2.7, y1: 4.9, depth: 1.6, fill: "shop" }, { x0: 1.3, y0: 5.3, x1: 2.3, y1: 6.4 }], { depth: 0.3, rim: DIM });
  s.box(0, top - 0.35, -0.05, W, top, 0.5, "shell", (a, b) => (atZ(0.5)(a, b) && !vertical(a, b) ? (atY(top)(a, b) ? BRIGHT : DIM) : NONE), "x0 x1 z0 y0");
  return s;
}

function decoCorner(): Soup {
  const s = new Soup();
  s.box(-0.55, 0, -0.55, 0.42, H, 0.42, "shell", (a, b) => {
    if (!vertical(a, b)) return NONE;
    const x = a[0], z = a[2];
    return Math.abs(x - 0.42) < 1e-6 && Math.abs(z - 0.42) < 1e-6 ? BRIGHT : (Math.abs(x - 0.42) < 1e-6 || Math.abs(z - 0.42) < 1e-6) ? DIM : NONE;
  }, "y0 y1");
  return s;
}

function decoCornice(lit: boolean): Soup {
  const s = new Soup();
  s.box(0, 0, -0.4, W, 0.75, 0.5, "shell", (a, b) => (atZ(0.5)(a, b) && !vertical(a, b) ? (atY(0.75)(a, b) ? BRIGHT : DIM) : NONE), "x0 x1 y0");
  s.box(0, 0, -0.05, W, 0.16, 0.62, "trim", (a, b) => (atZ(0.62)(a, b) && atY(0.16)(a, b) ? DIM : NONE), "x0 x1 y0 z0");
  if (lit) s.box(0, 0.75, 0.32, W, 0.82, 0.46, "light", NONE, "x0 x1 y0");
  return s;
}

function decoParapet(): Soup {
  const s = new Soup();
  const edge = (top: number) => (a: V3, b: V3) => (atZ(0.1)(a, b) && (atY(top)(a, b) || vertical(a, b)) ? BRIGHT : atY(top)(a, b) ? DIM : NONE);
  s.box(0, 0, -0.35, W, 0.9, 0.1, "shell", (a, b) => (atZ(0.1)(a, b) && atY(0.9)(a, b) ? BRIGHT : atY(0.9)(a, b) ? DIM : NONE), "x0 x1 y0");
  s.box(1.0, 0.9, -0.35, 2.0, 1.7, 0.1, "shell", edge(1.7), "y0");
  return s;
}

function decoSpire(): Soup {
  const s = new Soup();
  // a stepped octagonal needle: setbacks bright, its sides dim, a light at the tip
  const prof: [number, number][] = [[3.4, 0], [3.4, 6], [2.6, 6], [2.6, 11], [1.8, 11], [1.8, 16], [0.9, 16], [0.9, 19], [0.1, 44], [0.03, 47]];
  s.lathe(0, 0, prof, 8, "shell", (i) => (i === 0 ? NONE : BRIGHT), DIM, Math.PI / 8);
  s.box(-0.18, 47, -0.18, 0.18, 47.6, 0.18, "beacon");
  return s;
}

function decoCrown(): Soup {
  const s = new Soup();
  // a block with a fin on each face, each fin lit up its front
  s.box(-3, 0, -3, 3, 9, 3, "shell", (a, b) => (atY(9)(a, b) ? BRIGHT : vertical(a, b) ? DIM : NONE), "y0");
  for (let k = 0; k < 4; k++) {
    const fin = new Soup().box(-0.2, 0, 2.8, 0.2, 15, 4.4, "shell", (a, b) => (atZ(4.4)(a, b) ? BRIGHT : atY(15)(a, b) ? DIM : NONE), "y0");
    fin.box(-0.08, 0.5, 4.4, 0.08, 14.5, 4.5, "light", NONE, "y0");
    s.add(fin, 0, 0, 0, (k * Math.PI) / 2);
  }
  return s;
}

// ---------------------------------------------------------------------------------------------------------------------
// the megablock: balconies, AC units, concrete panels, stairwells, garages and market stalls at its foot

/** The slab's edge along a megablock wall's top (the floor's line). */
const megaSlab = (s: Soup) => s.box(0, H - 0.14, 0, W, H, 0.06, "trim", (a, b) => (atZ(0.06)(a, b) && atY(H - 0.14)(a, b) ? DIM : NONE), "x0 x1 z0 y1");

function megaWall(kind: "balcony" | "ac" | "panel" | "stair" | "cage" | "box" | "pipe"): Soup {
  const s = new Soup();
  if (kind === "cage") {
    // a window behind a security grille standing out from the wall (its sill, its lid, its bars), an AC unit under it
    s.wall(0, 0, W, H, 0, "shell", [{ x0: 0.45, y0: 0.9, x1: 2.25, y1: 2.7 }], { depth: 0.16 });
    s.box(0.35, 0.8, 0, 2.35, 0.88, 0.42, "trim", edgeWhere(both(atZ(0.42), atY(0.88)), DIM), "z0");
    s.box(0.35, 2.72, 0, 2.35, 2.8, 0.42, "trim", edgeWhere(both(atZ(0.42), atY(2.8)), DIM), "z0");
    for (let k = 0; k <= 6; k++) { const x = 0.38 + k * 0.3; s.box(x - 0.025, 0.88, 0.37, x + 0.025, 2.72, 0.42, "trim", edgeWhere(both(atZ(0.42), atX(x - 0.025)), DIM), "y0 y1 z0"); }
    s.box(0.95, 0.12, 0, 1.75, 0.68, 0.42, "trim", (a, b) => (atZ(0.42)(a, b) ? DIM : NONE), "z0");
    megaSlab(s);
    return s;
  }
  if (kind === "box") {
    // an enclosed balcony standing out from the wall, its own window in its front
    s.quad([0, 0, 0], [W, 0, 0], [W, H, 0], [0, H, 0], "shell", NONE, NONE, NONE, NONE);
    s.box(0.3, 0.35, 0, 2.7, 3.15, 0.85, "shell", NONE, "z0 z1");
    s.wall(0.3, 0.35, 2.7, 3.15, 0.85, "shell", [{ x0: 0.6, y0: 1.05, x1: 2.4, y1: 2.75 }], { depth: 0.1, outer: DIM });
    megaSlab(s);
    return s;
  }
  if (kind === "pipe") {
    // a narrow window, a vent's grille, a drainpipe down the bay's edge on its brackets
    s.wall(0, 0, W, H, 0, "shell", [{ x0: 0.6, y0: 1.0, x1: 1.4, y1: 2.6 }, { x0: 1.8, y0: 2.0, x1: 2.3, y1: 2.5, depth: 0.05, fill: "trim" }], { depth: 0.14 });
    for (const y of [2.12, 2.24, 2.36]) s.box(1.8, y, -0.05, 2.3, y + 0.04, 0.02, "trim", NONE, "x0 x1 z0");
    s.box(2.62, 0, 0, 2.78, H, 0.18, "trim", edgeWhere(both(atZ(0.18), atX(2.62)), DIM), "y0 y1 z0");
    for (const y of [0.6, 2.4]) s.box(2.56, y, 0, 2.84, y + 0.1, 0.22, "trim", NONE, "z0");
    megaSlab(s);
    return s;
  }
  if (kind === "balcony") {
    s.wall(0, 0, W, H, 0, "shell", [{ x0: 0.4, y0: 0.18, x1: 1.3, y1: 2.45 }, { x0: 1.65, y0: 0.95, x1: 2.7, y1: 2.45 }], { depth: 0.1 });
    s.box(0, 0, 0, 0.12, H, 1.25, "shell", frontUp(1.25, DIM), "y0 y1 z0");
    s.box(0.12, 0, 0, W, 0.18, 1.25, "shell", (a, b) => (atZ(1.25)(a, b) && atY(0.18)(a, b) ? DIM : NONE), "x0 x1 z0");
    s.quad([0.12, 0.18, 1.2], [W, 0.18, 1.2], [W, 1.0, 1.2], [0.12, 1.0, 1.2], "trim", NONE, NONE, NONE, NONE);
    s.box(0.12, 1.0, 1.12, W, 1.07, 1.24, "trim", (a, b) => (atZ(1.24)(a, b) && atY(1.07)(a, b) ? DIM : NONE), "x0 x1");
    return s;
  }
  if (kind === "ac") {
    s.wall(0, 0, W, H, 0, "shell", [{ x0: 0.5, y0: 0.9, x1: 2.0, y1: 2.6 }], { depth: 0.16 });
    s.box(2.2, 1.15, 0, 2.85, 1.75, 0.48, "trim", (a, b) => (atZ(0.48)(a, b) ? DIM : NONE), "z0");
    s.box(0, H - 0.14, 0, W, H, 0.06, "trim", (a, b) => (atZ(0.06)(a, b) && atY(H - 0.14)(a, b) ? DIM : NONE), "x0 x1 z0 y1");
    return s;
  }
  if (kind === "panel") {
    s.wall(0, 0, W, H, 0, "shell", [{ x0: 1.0, y0: 1.3, x1: 2.0, y1: 2.5 }], { depth: 0.14 });
    s.box(0, H - 0.14, 0, W, H, 0.06, "trim", (a, b) => (atZ(0.06)(a, b) && atY(H - 0.14)(a, b) ? DIM : NONE), "x0 x1 z0 y1");
    s.box(W - 0.05, 0, 0, W, H - 0.14, 0.04, "trim", NONE, "y0 z0");
    return s;
  }
  // a stairwell: a lit slit the whole floor high
  s.wall(0, 0, W, H, 0, "shell", [{ x0: 1.15, y0: 0.0, x1: 1.85, y1: H }], { depth: 0.2, fill: "shop" });
  return s;
}

function megaBase(kind: "garage" | "stall"): Soup {
  const s = new Soup(), hd = H - 0.32;
  // the header beam over the opening, a column at the bay's edge
  s.box(0, hd, -0.2, W, H, 0.12, "shell", (a, b) => (atZ(0.12)(a, b) && atY(hd)(a, b) ? DIM : NONE), "x0 x1 y1");
  s.box(0, 0, -3, 0.5, hd, 0.12, "shell", frontUp(0.12, DIM), "y0 y1 z0");
  if (kind === "garage") {
    s.quad([0.5, 0, -3], [W, 0, -3], [W, hd, -3], [0.5, hd, -3], "shell", NONE, NONE, NONE, NONE);
    s.quad([0.5, hd, 0], [W, hd, 0], [W, hd, -3], [0.5, hd, -3], "shell", NONE, NONE, NONE, NONE);
    s.box(0.9, hd - 0.06, -1.9, 2.7, hd, -1.7, "light", NONE, "y1");
    return s;
  }
  // a stall: the shop's glow at the back, a counter, an awning, a string of lights along it
  s.quad([0.5, 0, -1.6], [W, 0, -1.6], [W, hd, -1.6], [0.5, hd, -1.6], "shop", NONE, NONE, NONE, NONE);
  s.box(0.7, 0, -0.3, 2.8, 1.0, 0.35, "trim", (a, b) => (atZ(0.35)(a, b) && atY(1.0)(a, b) ? DIM : NONE), "y0");
  s.quad([0, hd - 0.55, 1.9], [W, hd - 0.55, 1.9], [W, hd - 0.05, 0.12], [0, hd - 0.05, 0.12], "trim", DIM, NONE, NONE, NONE);
  for (let k = 0; k < 6; k++) { const x = 0.25 + k * 0.5; s.box(x - 0.05, hd - 0.68, 1.84, x + 0.05, hd - 0.58, 1.94, "shop"); }
  return s;
}

function megaCorner(): Soup {
  return new Soup().box(-0.35, 0, -0.35, 0.28, H, 0.28, "shell", edgeWhere(both(atX(0.28), atZ(0.28)), BRIGHT), "y0 y1");
}

function megaParapet(): Soup {
  const s = new Soup();
  s.box(0, 0, -0.25, W, 1.1, 0.06, "shell", (a, b) => (atY(1.1)(a, b) ? (atZ(0.06)(a, b) ? BRIGHT : DIM) : NONE), "x0 x1 y0");
  s.box(0, 1.38, -0.2, W, 1.44, -0.13, "trim", (a, b) => (atZ(-0.13)(a, b) && atY(1.44)(a, b) ? DIM : NONE), "x0 x1");
  s.box(0.1, 1.1, -0.2, 0.16, 1.38, -0.13, "trim", NONE, "y0 y1");
  return s;
}

// ---------------------------------------------------------------------------------------------------------------------
// the roofs' clutter, any style

function tank(): Soup {
  const s = new Soup();
  for (const [x, z] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) s.box(x - 0.09, 0, z - 0.09, x + 0.09, 2.3, z + 0.09, "trim", (a, b) => (vertical(a, b) ? DIM : NONE), "y0 y1");
  s.box(-1.2, 2.2, -1.2, 1.2, 2.3, 1.2, "trim", NONE);
  s.lathe(0, 0, [[1.3, 2.3], [1.3, 4.9], [0.15, 5.7]], 10, "shell", (i) => (i === 1 ? BRIGHT : DIM), NONE);
  return s;
}

function acUnit(): Soup {
  const s = new Soup();
  s.box(-1, 0, -0.7, 1, 1.3, 0.7, "shell", (a, b) => (atY(1.3)(a, b) || vertical(a, b) ? DIM : NONE), "y0");
  s.lathe(0.3, 0, [[0.45, 1.3], [0.45, 1.42]], 10, "trim", (i) => (i === 1 ? DIM : NONE), NONE);
  return s;
}

function antenna(): Soup {
  const s = new Soup();
  s.box(-0.11, 0, -0.11, 0.11, 14, 0.11, "trim", (a, b) => (vertical(a, b) ? DIM : NONE), "y0");
  for (const y of [6, 9.5, 12.5]) s.box(-1.2 + (y - 6) * 0.1, y, -0.06, 1.2 - (y - 6) * 0.1, y + 0.1, 0.06, "trim", (a, b) => (atY(y + 0.1)(a, b) ? DIM : NONE));
  s.box(-0.2, 14, -0.2, 0.2, 14.5, 0.2, "beacon");
  return s;
}

function dish(): Soup {
  const s = new Soup();
  s.box(-0.1, 0, -0.1, 0.1, 1.3, 0.1, "trim", NONE, "y0");
  s.lathe(0, 0, [[0.05, 1.25], [0.6, 1.4], [1.1, 1.75]], 12, "shell", (i) => (i === 2 ? BRIGHT : NONE), NONE, 0, true);
  return s;
}

function mechRoom(): Soup {
  const s = new Soup();
  s.box(-3, 0, -1.5, 3, 3.8, 1.5, "shell", (a, b) => (atY(3.8)(a, b) ? BRIGHT : vertical(a, b) ? DIM : NONE), "y0");
  for (let k = 0; k < 4; k++) { const y = 0.6 + k * 0.6; s.box(-2.4, y, 1.5, 2.4, y + 0.08, 1.62, "trim", (a, b) => (atZ(1.62)(a, b) && atY(y + 0.08)(a, b) ? DIM : NONE), "z0"); }
  return s;
}

function vents(): Soup {
  const s = new Soup();
  s.box(-1, 0, -0.6, 0.2, 0.8, 0.6, "shell", (a, b) => (atY(0.8)(a, b) ? DIM : NONE), "y0");
  s.lathe(0.7, 0, [[0.28, 0], [0.28, 1.6], [0.42, 1.6], [0.42, 1.75]], 8, "trim", (i) => (i >= 2 ? DIM : NONE), NONE);
  return s;
}

// ---------------------------------------------------------------------------------------------------------------------
// brutalist: heavy piers and deep slits, egg-crate windows, ribbon bands, blind ends; pilotis under a transfer beam;
// service towers

function brutWall(kind: "slit" | "grid" | "band" | "blank"): Soup {
  const s = new Soup();
  if (kind === "slit") {
    // a heavy pier at the bay's edge, one deep slit in the panel beside it, the slab's band at its foot
    s.box(0, 0, -0.05, 0.45, H, 0.4, "shell", frontUp(0.4, DIM), "y0 y1 z0");
    s.wall(0.45, 0, W, H, 0, "shell", [{ x0: 1.45, y0: 0.7, x1: 2.05, y1: 3.05 }], { depth: 0.7 });
    s.box(0.45, 0, -0.05, W, 0.5, 0.22, "shell", edgeWhere(both(atZ(0.22), atY(0.5)), DIM), "x0 x1 z0 y0");
    return s;
  }
  if (kind === "grid") {
    // an egg crate: the window deep in its frame, a fin down its middle
    s.wall(0, 0, W, H, 0, "shell", [{ x0: 0.3, y0: 0.55, x1: 2.7, y1: 3.25 }], { depth: 0.9 });
    s.box(1.43, 0.55, -0.9, 1.57, 3.25, 0, "trim", frontUp(0, DIM), "y0 y1 z0");
    return s;
  }
  if (kind === "band") {
    // a ribbon of glass between two concrete bands standing out over it
    s.box(0, 0, -0.3, W, 1.2, 0.3, "shell", (a, b) => (atZ(0.3)(a, b) && (atY(1.2)(a, b) || atY(0)(a, b)) ? DIM : NONE), "x0 x1 y0 z0");
    s.box(0, 2.65, -0.3, W, H, 0.3, "shell", (a, b) => (atZ(0.3)(a, b) && atY(2.65)(a, b) ? DIM : NONE), "x0 x1 y1 z0");
    s.quad([0, 1.2, -0.3], [W, 1.2, -0.3], [W, 2.65, -0.3], [0, 2.65, -0.3], "glass", NONE, NONE, NONE, NONE);
    s.box(0, 1.2, -0.3, 0.1, 2.65, -0.18, "trim", NONE, "y0 y1 z0");
    return s;
  }
  // a blind wall, board-marked: its grooves across, the slab's band at its foot
  s.wall(0, 0, W, H, 0, "shell", [], { rows: [[1.45, DIM], [2.5, DIM]] });
  s.box(0, 0, -0.05, W, 0.5, 0.22, "shell", edgeWhere(both(atZ(0.22), atY(0.5)), DIM), "x0 x1 z0 y0");
  return s;
}

function brutBase(lobby: boolean): Soup {
  // pilotis: the transfer beam across the front (its foot bright), the soffit back to a glass wall set deep (the
  // lobby's lit, the rest's dark glass), a column at the bay's edge
  const s = new Soup(), top = 2 * H, beam = top - 0.95, back = -3.2;
  s.box(0, beam, -0.45, W, top, 0.28, "shell", (a, b) => (atZ(0.28)(a, b) && !vertical(a, b) ? (atY(beam)(a, b) ? BRIGHT : DIM) : NONE), "x0 x1 y1");
  s.quad([0, beam, back], [W, beam, back], [W, beam, -0.45], [0, beam, -0.45], "shell", NONE, NONE, NONE, NONE);
  s.quad([0, 0, back], [W, 0, back], [W, beam, back], [0, beam, back], lobby ? "lobby" : "glass", NONE, NONE, NONE, NONE);
  s.box(1.45, 0, back, 1.55, beam, back + 0.1, "trim", frontUp(back + 0.1, DIM), "y0 y1 z0");
  s.box(0, 0, -0.35, 0.7, beam, 0.35, "shell", frontUp(0.35, BRIGHT), "y0 y1");
  return s;
}

function brutCorner(): Soup {
  return new Soup().box(-0.6, 0, -0.6, 0.42, H, 0.42, "shell", edgeWhere(both(atX(0.42), atZ(0.42)), BRIGHT), "y0 y1");
}

function brutParapet(): Soup {
  return new Soup().box(0, 0, -0.55, W, 1.5, 0.32, "shell", (a, b) => (atY(1.5)(a, b) ? (atZ(0.32)(a, b) ? BRIGHT : DIM) : NONE), "x0 x1 y0");
}

function brutTower(): Soup {
  // a service tower: a blank shaft, a lit slot up its front, louvres near its top
  const s = new Soup();
  s.box(-3, 0, -2.4, 3, 13, 2.4, "shell", (a, b) => (atY(13)(a, b) ? BRIGHT : vertical(a, b) ? DIM : NONE), "y0");
  s.box(-0.22, 1.5, 2.4, 0.22, 10.5, 2.48, "light", NONE, "z0");
  for (let k = 0; k < 3; k++) { const y = 11.2 + k * 0.5; s.box(-2.6, y, 2.4, 2.6, y + 0.1, 2.6, "trim", edgeWhere(both(atZ(2.6), atY(y + 0.1)), DIM), "z0"); }
  return s;
}

// ---------------------------------------------------------------------------------------------------------------------
// mid-rise flats: punched windows with sills, balconies, bay windows, fire escapes; shops with awnings and front
// doors at their foot; water towers and stair hatches on the roofs

function flatsWall(kind: "window" | "balcony" | "bay" | "fire" | "fire2"): Soup {
  const s = new Soup();
  if (kind === "window") {
    const holes = [{ x0: 0.35, y0: 0.9, x1: 1.25, y1: 2.7 }, { x0: 1.75, y0: 0.9, x1: 2.65, y1: 2.7 }];
    s.wall(0, 0, W, H, 0, "shell", holes, { depth: 0.16 });
    for (const h of holes) s.box(h.x0 - 0.08, h.y0 - 0.1, -0.02, h.x1 + 0.08, h.y0, 0.1, "trim", edgeWhere(both(atZ(0.1), atY(h.y0)), DIM), "z0");
    return s;
  }
  if (kind === "balcony") {
    // a french window onto a shallow balcony: its slab, its solid front, its rail
    s.wall(0, 0, W, H, 0, "shell", [{ x0: 0.7, y0: 0, x1: 2.3, y1: 2.65 }], { depth: 0.15 });
    s.box(0.3, 0, 0, 2.7, 0.14, 1.0, "shell", edgeWhere(both(atZ(1.0), atY(0.14)), DIM), "z0");
    s.quad([0.3, 0.14, 0.96], [2.7, 0.14, 0.96], [2.7, 0.92, 0.96], [0.3, 0.92, 0.96], "trim", NONE, NONE, NONE, NONE);
    s.box(0.3, 0.92, 0.92, 2.7, 0.98, 1.0, "trim", edgeWhere(both(atZ(1.0), atY(0.98)), DIM), "x0 x1");
    for (const x of [0.3, 2.64]) s.quad([x, 0.14, 0], [x, 0.14, 0.96], [x, 0.92, 0.96], [x, 0.92, 0], "trim", NONE, NONE, NONE, NONE);
    return s;
  }
  if (kind === "bay") {
    // a bay window standing out from the wall: its front a window, its sides solid
    s.quad([0, 0, 0], [W, 0, 0], [W, H, 0], [0, H, 0], "shell", NONE, NONE, NONE, NONE);
    s.wall(0.45, 0.35, 2.55, 3.25, 0.7, "shell", [{ x0: 0.7, y0: 0.9, x1: 2.3, y1: 2.8 }], { depth: 0.08, outer: DIM });
    s.box(0.45, 0.35, 0, 2.55, 3.25, 0.7, "shell", NONE, "z0 z1");
    return s;
  }
  // a fire escape: the landing on its brackets, its rail, the flight up to the floor above (`fire2` runs the other way)
  const up = kind === "fire" ? 1 : -1;
  s.wall(0, 0, W, H, 0, "shell", [{ x0: 0.35, y0: 0.9, x1: 1.25, y1: 2.7 }, { x0: 1.75, y0: 0, x1: 2.65, y1: 2.55 }], { depth: 0.16 });
  s.box(0.08, 0, 0, 2.92, 0.08, 1.3, "trim", edgeWhere(both(atZ(1.3), atY(0.08)), DIM), "z0");
  s.box(0.08, 0.95, 1.24, 2.92, 1.0, 1.3, "trim", edgeWhere(both(atZ(1.3), atY(1.0)), DIM), "x0 x1");
  for (const x of [0.08, 2.86]) s.box(x, 0.08, 1.24, x + 0.06, 0.95, 1.3, "trim", NONE, "y0 y1");
  const xa = up > 0 ? 2.5 : 0.5, xb = up > 0 ? 0.55 : 2.45;
  s.quad([xa, 0.08, 0.3], [xa, 0.08, 1.1], [xb, H, 1.1], [xb, H, 0.3], "trim", NONE, DIM, NONE, DIM);
  return s;
}

function flatsBase(kind: "shop" | "door"): Soup {
  const s = new Soup();
  if (kind === "shop") {
    // a shop: the fascia over it (its foot bright), its glass set back from a lit inside, an awning over the street
    s.box(0, H - 0.75, -0.1, W, H, 0.15, "shell", (a, b) => (atZ(0.15)(a, b) && atY(H - 0.75)(a, b) ? BRIGHT : NONE), "x0 x1");
    s.wall(0, 0, W, H - 0.75, 0, "shell", [{ x0: 0.3, y0: 0, x1: 2.7, y1: 2.6, depth: 1.4, fill: "shop" }], { depth: 0.2 });
    s.quad([0, 2.4, 1.35], [W, 2.4, 1.35], [W, 2.85, 0.15], [0, 2.85, 0.15], "trim", DIM, NONE, NONE, NONE);
    return s;
  }
  // a front door: lit inside, a lit transom over it, a hood on brackets
  s.wall(0, 0, W, H, 0, "shell", [{ x0: 1.0, y0: 0, x1: 2.0, y1: 2.35, depth: 0.5, fill: "lobby" }, { x0: 1.0, y0: 2.5, x1: 2.0, y1: 2.85, depth: 0.12, fill: "shop" }], { depth: 0.2 });
  s.box(0.8, 2.95, 0, 2.2, 3.08, 0.8, "trim", edgeWhere(both(atZ(0.8), atY(2.95)), DIM), "z0");
  return s;
}

function flatsCorner(): Soup {
  return new Soup().box(-0.25, 0, -0.25, 0.12, H, 0.12, "shell", edgeWhere(both(atX(0.12), atZ(0.12)), BRIGHT), "y0 y1");
}

function flatsParapet(): Soup {
  const s = new Soup();
  s.box(0, 0, -0.25, W, 0.8, 0.05, "shell", NONE, "x0 x1 y0 y1");
  s.box(0, 0.8, -0.3, W, 0.95, 0.12, "trim", (a, b) => (atY(0.95)(a, b) ? (atZ(0.12)(a, b) ? BRIGHT : DIM) : NONE), "x0 x1");
  return s;
}

function waterTower(): Soup {
  // a timber tank on a steel frame: its legs, its platform, the tank and its cone
  const s = new Soup();
  for (const [x, z] of [[-1.2, -1.2], [1.2, -1.2], [1.2, 1.2], [-1.2, 1.2]]) s.box(x - 0.08, 0, z - 0.08, x + 0.08, 3.1, z + 0.08, "trim", (a, b) => (vertical(a, b) ? DIM : NONE), "y0 y1");
  s.box(-1.6, 3.0, -1.6, 1.6, 3.15, 1.6, "trim", NONE);
  s.lathe(0, 0, [[1.45, 3.15], [1.45, 6.0], [1.6, 6.0], [0.06, 7.3]], 10, "shell", (i) => (i === 1 ? BRIGHT : i === 0 ? DIM : NONE), NONE);
  return s;
}

function hatch(): Soup {
  const s = new Soup();
  s.box(-1.3, 0, -1.0, 1.3, 2.6, 1.0, "shell", (a, b) => (atY(2.6)(a, b) ? DIM : NONE), "y0");
  s.quad([-0.45, 0, 1.01], [0.45, 0, 1.01], [0.45, 2.1, 1.01], [-0.45, 2.1, 1.01], "trim", NONE, DIM, DIM, DIM);
  s.box(-0.15, 2.2, 1.0, 0.15, 2.35, 1.12, "light", NONE, "z0");
  return s;
}

// ---------------------------------------------------------------------------------------------------------------------
// the neon strip: narrow buildings shoulder to shoulder, their walls covered in lit signs; open shops and stalls with
// strings of lights at their foot; blade signs, rooftop boards and letters

function stripWall(kind: "window" | "sign" | "louvre"): Soup {
  const s = new Soup();
  if (kind === "sign") {
    // a lit sign over the wall: its face lit (its words the signs' pass's), its outline bright
    s.quad([0, 0, 0], [W, 0, 0], [W, H, 0], [0, H, 0], "shell", NONE, NONE, NONE, NONE);
    s.box(0.12, 0.35, 0, 2.88, 3.25, 0.22, "shell", NONE, "z0 z1");
    s.quad([0.12, 0.35, 0.22], [2.88, 0.35, 0.22], [2.88, 3.25, 0.22], [0.12, 3.25, 0.22], "sign", BRIGHT, BRIGHT, BRIGHT, BRIGHT);
    return s;
  }
  if (kind === "louvre") {
    s.wall(0, 0, W, H, 0, "shell", [{ x0: 0.5, y0: 1.0, x1: 1.4, y1: 2.6 }], { depth: 0.14 });
    for (let k = 0; k < 5; k++) { const y = 1.0 + k * 0.33; s.box(1.8, y, -0.02, 2.65, y + 0.1, 0.14, "trim", edgeWhere(both(atZ(0.14), atY(y + 0.1)), DIM), "z0"); }
    return s;
  }
  s.wall(0, 0, W, H, 0, "shell", [{ x0: 0.45, y0: 0.85, x1: 2.4, y1: 2.75 }], { depth: 0.14 });
  s.box(2.5, 1.0, 0, 2.95, 1.5, 0.42, "trim", (a, b) => (atZ(0.42)(a, b) ? DIM : NONE), "z0");
  return s;
}

function stripBase(kind: "shop" | "stall"): Soup {
  const s = new Soup(), hd = H - 0.45;
  // the shutter's box over the opening (its foot dim), a column at the bay's edge
  s.box(0, hd, -0.15, W, H, 0.2, "shell", (a, b) => (atZ(0.2)(a, b) && atY(hd)(a, b) ? DIM : NONE), "x0 x1 y1");
  s.box(0, 0, -2.4, 0.3, hd, 0.2, "shell", frontUp(0.2, DIM), "y0 y1 z0");
  if (kind === "shop") {
    // open to the street: the lit inside, an awning, a string of lights along its edge
    s.quad([0.3, 0, -2.4], [W, 0, -2.4], [W, hd, -2.4], [0.3, hd, -2.4], "shop", NONE, NONE, NONE, NONE);
    s.quad([0.3, hd, 0], [W, hd, 0], [W, hd, -2.4], [0.3, hd, -2.4], "shell", NONE, NONE, NONE, NONE);
    s.quad([0, hd - 0.5, 1.6], [W, hd - 0.5, 1.6], [W, hd - 0.05, 0.2], [0, hd - 0.05, 0.2], "trim", BRIGHT, NONE, NONE, NONE);
    for (let k = 0; k < 6; k++) { const x = 0.25 + k * 0.5; s.box(x - 0.05, hd - 0.66, 1.55, x + 0.05, hd - 0.56, 1.65, "light"); }
    return s;
  }
  // a stall: its counter, the lit back, a lit board over it
  s.quad([0.3, 0, -1.4], [W, 0, -1.4], [W, hd, -1.4], [0.3, hd, -1.4], "shop", NONE, NONE, NONE, NONE);
  s.box(0.5, 0, -0.3, 2.85, 1.05, 0.4, "trim", (a, b) => (atZ(0.4)(a, b) && atY(1.05)(a, b) ? DIM : NONE), "y0");
  s.box(0.4, hd - 0.75, 0.2, 2.9, hd - 0.1, 0.32, "shell", NONE, "z1");
  s.quad([0.4, hd - 0.75, 0.32], [2.9, hd - 0.75, 0.32], [2.9, hd - 0.1, 0.32], [0.4, hd - 0.1, 0.32], "sign", BRIGHT, BRIGHT, BRIGHT, BRIGHT);
  return s;
}

function stripCorner(): Soup {
  return new Soup().box(-0.18, 0, -0.18, 0.1, H, 0.1, "shell", edgeWhere(both(atX(0.1), atZ(0.1)), BRIGHT), "y0 y1");
}

function stripParapet(): Soup {
  return new Soup().box(0, 0, -0.2, W, 0.7, 0.06, "shell", (a, b) => (atY(0.7)(a, b) ? (atZ(0.06)(a, b) ? BRIGHT : DIM) : NONE), "x0 x1 y0");
}

function blade(): Soup {
  // a blade sign standing out from the wall: a metre tall (stretched to its floors), lit both sides, outlined
  return new Soup().box(-0.09, 0, 0.15, 0.09, 1, 1.6, "sign", BRIGHT);
}

function billboard(): Soup {
  // a board on the roof on two legs, its face lit, a catwalk under it
  const s = new Soup();
  for (const x of [-2.6, 2.6]) s.box(x - 0.15, 0, -0.15, x + 0.15, 2.4, 0.15, "trim", (a, b) => (vertical(a, b) ? DIM : NONE), "y0 y1");
  s.box(-4.5, 2.4, -0.25, 4.5, 6.6, 0.15, "shell", NONE, "z1");
  s.quad([-4.5, 2.4, 0.15], [4.5, 2.4, 0.15], [4.5, 6.6, 0.15], [-4.5, 6.6, 0.15], "sign", BRIGHT, BRIGHT, BRIGHT, BRIGHT);
  s.box(-4.3, 2.15, 0.15, 4.3, 2.25, 0.9, "trim", edgeWhere(both(atZ(0.9), atY(2.25)), DIM));
  return s;
}

function letters(): Soup {
  // a row of letters on the roof, on a frame: five dark blocks, their edges dim, each a letter lit on its face (the
  // city's signs: city.ts's kitSignWords, phase 6)
  const s = new Soup();
  s.box(-4.3, 0, -0.3, 4.3, 0.5, 0.3, "trim", (a, b) => (atY(0.5)(a, b) && atZ(0.3)(a, b) ? DIM : NONE), "y0");
  for (let k = 0; k < 5; k++) { const x = -4 + k * 1.65; s.box(x, 0.6, -0.15, x + 1.35, 2.8, 0.15, "shell", DIM); }
  return s;
}

// ---------------------------------------------------------------------------------------------------------------------
// industrial: ribbed sheds with high windows, roller doors and loading docks, sawtooth roofs; silos, cooling towers,
// stacks and pipe racks

function ribs(s: Soup, y0: number, y1: number): void {
  for (const x of [0, 1, 2]) s.box(x, y0, 0, x + 0.12, y1, 0.08, "trim", frontUp(0.08, DIM), "y0 y1 z0");
}

function indWall(kind: "ribbed" | "high" | "vent"): Soup {
  const s = new Soup();
  if (kind === "high") {
    s.wall(0, 0, W, H, 0, "shell", [{ x0: 0.2, y0: 2.45, x1: 2.8, y1: 3.3 }], { depth: 0.1 });
    ribs(s, 0, 2.45);
    return s;
  }
  s.quad([0, 0, 0], [W, 0, 0], [W, H, 0], [0, H, 0], "shell", NONE, NONE, NONE, NONE);
  ribs(s, 0, H);
  if (kind === "vent") {
    s.box(0.75, 1.3, 0.08, 2.25, 2.5, 0.3, "trim", (a, b) => (atZ(0.3)(a, b) ? DIM : NONE), "z0");
    for (let k = 0; k < 3; k++) { const y = 1.5 + k * 0.32; s.box(0.85, y, 0.3, 2.15, y + 0.08, 0.34, "trim", NONE, "z0"); }
  }
  return s;
}

function indBase(kind: "roller" | "dock"): Soup {
  const s = new Soup();
  if (kind === "roller") {
    // a roller door half up: the light under it, its slats, a lamp over it
    s.wall(0, 0, W, H, 0, "shell", [{ x0: 0.25, y0: 0, x1: 2.75, y1: 3.0, fill: null }], { depth: 0.15 });
    s.wall(0.25, 0.85, 2.75, 3.0, -0.15, "trim", [], { rows: [[1.4, DIM], [1.95, DIM], [2.5, DIM]] });
    s.quad([0.25, 0, -1.6], [2.75, 0, -1.6], [2.75, 0.85, -1.6], [0.25, 0.85, -1.6], "shop", NONE, NONE, NONE, NONE);
    s.box(1.3, 3.12, 0, 1.7, 3.28, 0.25, "light", NONE, "z0");
    return s;
  }
  // a loading dock: the platform, the lit bay behind it, a canopy over it
  s.wall(0, 0, W, H, 0, "shell", [{ x0: 0.3, y0: 1.2, x1: 2.7, y1: 3.25, depth: 2.0, fill: "shop" }], { depth: 0.15 });
  s.box(0, 0, 0, W, 1.2, 1.8, "shell", (a, b) => (atZ(1.8)(a, b) && atY(1.2)(a, b) ? DIM : NONE), "x0 x1 z0");
  s.box(0, 3.32, 0, W, 3.45, 2.2, "trim", (a, b) => (atZ(2.2)(a, b) && !vertical(a, b) ? BRIGHT : NONE), "x0 x1 z0");
  return s;
}

function indCorner(): Soup {
  return new Soup().box(-0.2, 0, -0.2, 0.15, H, 0.15, "trim", edgeWhere(both(atX(0.15), atZ(0.15)), BRIGHT), "y0 y1");
}

function indEave(): Soup {
  return new Soup().box(0, 0, -0.1, W, 0.35, 0.25, "trim", (a, b) => (atY(0.35)(a, b) && atZ(0.25)(a, b) ? BRIGHT : NONE), "x0 x1 y0");
}

function sawtooth(): Soup {
  // a north-light tooth: a unit (x -0.5..0.5 along the shed, z 0..1 across it, y 0..1), stretched to the roof; its
  // glass face upright at the back, its slope down to the front, the ridge bright
  const s = new Soup();
  s.quad([-0.5, 0, 0], [-0.5, 1, 0], [0.5, 1, 0], [0.5, 0, 0], "glass", NONE, BRIGHT, NONE, DIM);
  s.quad([-0.5, 1, 0], [-0.5, 0, 1], [0.5, 0, 1], [0.5, 1, 0], "shell", NONE, DIM, NONE, BRIGHT);
  s.tri([-0.5, 0, 0], [-0.5, 0, 1], [-0.5, 1, 0], "shell", NONE, NONE, NONE);
  s.tri([0.5, 0, 0], [0.5, 1, 0], [0.5, 0, 1], "shell", NONE, NONE, NONE);
  return s;
}

function coolingTower(): Soup {
  // a hyperbolic cooling tower (18 m across at its foot, 26 m tall; scaled), its rim bright, warning lights on it
  const s = new Soup();
  s.lathe(0, 0, [[9, 0], [7.4, 8], [5.9, 18], [6.2, 26]], 18, "shell", (i) => (i === 3 ? BRIGHT : i === 0 ? DIM : NONE), NONE, 0, true);
  for (let k = 0; k < 4; k++) { const a = (k * Math.PI) / 2; s.box(Math.cos(a) * 6.2 - 0.2, 25.6, -Math.sin(a) * 6.2 - 0.2, Math.cos(a) * 6.2 + 0.2, 26.1, -Math.sin(a) * 6.2 + 0.2, "beacon"); }
  return s;
}

function stack(): Soup {
  // a chimney: tapering, two lit bands, warning lights at its top
  const s = new Soup();
  s.lathe(0, 0, [[1.4, 0], [0.95, 38]], 8, "shell", (i) => (i === 1 ? BRIGHT : NONE), DIM, Math.PI / 8);
  for (const y of [24, 33]) { const r = 1.4 - (0.45 * y) / 38 + 0.04; s.lathe(0, 0, [[r, y], [r, y + 0.5]], 8, "light", () => NONE, NONE, Math.PI / 8, true); }
  s.box(-0.25, 38, -0.25, 0.25, 38.6, 0.25, "beacon");
  return s;
}

function silo(): Soup {
  // a silo: a cylinder 7 m across, its cone, a ladder's cage up one side
  const s = new Soup();
  s.lathe(0, 0, [[3.5, 0], [3.5, 16], [0.4, 19]], 12, "shell", (i) => (i === 1 ? BRIGHT : NONE), NONE);
  s.box(-0.3, 0.5, 3.5, 0.3, 16, 3.75, "trim", (a, b) => (vertical(a, b) && atZ(3.75)(a, b) ? DIM : NONE), "y0 y1 z0");
  return s;
}

function pipeRack(): Soup {
  // a pipe rack: three frames, three pipes along it
  const s = new Soup();
  for (const x of [-2.6, 0, 2.6]) {
    s.box(x - 0.08, 0, -0.7, x + 0.08, 1.9, -0.55, "trim", NONE, "y0");
    s.box(x - 0.08, 0, 0.55, x + 0.08, 1.9, 0.7, "trim", NONE, "y0");
    s.box(x - 0.08, 1.8, -0.7, x + 0.08, 1.95, 0.7, "trim", NONE);
  }
  for (const [z, r] of [[-0.35, 0.22], [0.1, 0.3], [0.5, 0.16]]) s.box(-2.8, 1.95, z - r, 2.8, 1.95 + 2 * r, z + r, "shell", (a, b) => (atY(1.95 + 2 * r)(a, b) && atZ(z + r)(a, b) ? DIM : NONE), "x0 x1");
  return s;
}

// ---------------------------------------------------------------------------------------------------------------------
// retro-futurist: ribbon windows round a drum, neon pinstripes, a glass drum at its foot; saucers, needles, dishes

function retroWall(kind: "ribbon" | "fin" | "panel"): Soup {
  const s = new Soup();
  if (kind === "panel") {
    s.wall(0, 0, W, H, 0, "shell", [], { rows: [[1.7, DIM], [1.9, DIM]] });
    s.box(0, 1.72, 0, W, 1.88, 0.06, "light", NONE, "x0 x1 z0");
    return s;
  }
  // the spandrel standing out a little (its top dim: a line round the drum a floor), the glass ribbon over it
  s.box(0, 0, -0.06, W, 1.15, 0.16, "shell", (a, b) => (atZ(0.16)(a, b) && atY(1.15)(a, b) ? DIM : NONE), "x0 x1 z0 y0");
  s.quad([0, 1.15, -0.06], [W, 1.15, -0.06], [W, H, -0.06], [0, H, -0.06], "glass", NONE, NONE, NONE, NONE);
  if (kind === "fin") s.box(1.44, 0, 0.16, 1.56, H, 0.24, "light", NONE, "y0 y1 z0");
  return s;
}

function retroBase(): Soup {
  // a glass drum: the lobby lit behind its glass all the way up, a band over it with a light under its lip
  const s = new Soup(), top = 2 * H, band = top - 0.55;
  s.box(0, band, -0.6, W, top, 0.35, "shell", (a, b) => (atZ(0.35)(a, b) && !vertical(a, b) ? BRIGHT : NONE), "x0 x1");
  s.box(0, band - 0.08, 0.15, W, band, 0.3, "light", NONE, "x0 x1 y1");
  s.quad([0, 0, -0.6], [W, 0, -0.6], [W, band, -0.6], [0, band, -0.6], "lobby", NONE, NONE, NONE, NONE);
  s.box(0, 0, -0.66, 0.07, band, -0.54, "trim", frontUp(-0.54, DIM), "y0 y1 z0");
  return s;
}

function retroCorner(): Soup {
  return new Soup().lathe(0, 0, [[0.42, 0], [0.42, H]], 6, "shell", () => NONE, DIM, 0, true);
}

function retroParapet(): Soup {
  const s = new Soup();
  s.box(0, 0, -0.3, W, 0.9, 0.1, "shell", (a, b) => (atY(0.9)(a, b) && atZ(0.1)(a, b) ? BRIGHT : NONE), "x0 x1 y0");
  s.box(0, 0.9, 0.0, W, 0.97, 0.1, "light", NONE, "x0 x1 y0");
  return s;
}

/** A saucer: 25 m across (scaled), its rim bright and lit, a stem under its middle. */
function saucer(): Soup {
  const s = new Soup();
  s.lathe(0, 0, [[0.5, 0], [11, 1.3], [12.5, 2.0], [11.2, 2.8], [4.5, 4.3], [0.5, 4.5]], 24, "shell", (i) => (i === 2 ? BRIGHT : i === 4 ? DIM : NONE), NONE);
  s.lathe(0, 0, [[12.56, 1.85], [12.56, 2.15]], 24, "light", () => NONE, NONE, 0, true);
  return s;
}

function needle(): Soup {
  // a mast with a sphere on it, a lit ring round the sphere, a light at its tip
  const s = new Soup();
  s.lathe(0, 0, [[1.1, 0], [0.35, 29]], 6, "trim", () => NONE, DIM);
  const sph: [number, number][] = [];
  for (let k = 0; k <= 8; k++) { const a = -Math.PI / 2 + (k * Math.PI) / 8; sph.push([Math.max(0.001, 3.2 * Math.cos(a)), 32 + 3.2 * Math.sin(a)]); }
  s.lathe(0, 0, sph, 12, "shell", (i) => (i === 4 ? BRIGHT : NONE), NONE);
  s.lathe(0, 0, [[3.45, 31.9], [3.45, 32.1]], 12, "light", () => NONE, NONE, 0, true);
  s.box(-0.1, 35.2, -0.1, 0.1, 38.5, 0.1, "trim", NONE, "y0");
  s.box(-0.18, 38.5, -0.18, 0.18, 38.9, 0.18, "beacon");
  return s;
}

function bigDish(): Soup {
  // a dish looking up: its pedestal, its bowl (the rim bright), the feed over it
  const s = new Soup();
  s.lathe(0, 0, [[1.4, 0], [1.0, 3.2]], 8, "shell", (i) => (i === 1 ? DIM : NONE), NONE);
  s.lathe(0, 0, [[0.4, 3.2], [2.6, 3.7], [4.2, 4.6], [5.0, 5.4]], 16, "trim", (i) => (i === 3 ? BRIGHT : NONE), NONE, 0, true);
  for (let k = 0; k < 3; k++) { const a = (k * 2 * Math.PI) / 3; s.box(Math.cos(a) * 3.2 - 0.05, 4.4, -Math.sin(a) * 3.2 - 0.05, Math.cos(a) * 3.2 + 0.05, 7.2, -Math.sin(a) * 3.2 + 0.05, "trim", NONE, "y0 y1"); }
  s.box(-0.3, 7.2, -0.3, 0.3, 7.7, 0.3, "light");
  return s;
}

// ---------------------------------------------------------------------------------------------------------------------
// the far versions: flat walls, the windows in their places

/** A tile's flat wall with `holes` (each its own fill), lines across it at `rows`, the bay's left edge `left`. */
function flatTile(holes: { x0: number; y0: number; x1: number; y1: number; fill?: Part | null }[], rows: [number, number][] = [], top = H, left = DIM): Soup {
  // (the bay's left edge a line up the tile, as the near piece's column or pier reads from a distance)
  return new Soup().wall(0, 0, W, top, 0, "shell", holes, { flat: true, rows, rim: DIM, left });
}
function glassFlat(o: { fin?: boolean; crown?: boolean; mech?: boolean }): Soup {
  if (o.mech) return flatTile([], [[0.35, DIM], [3.3, DIM]]);
  const s = flatTile([{ x0: 0, y0: 0.9, x1: o.fin ? W / 2 : W, y1: H }, ...(o.fin ? [{ x0: W / 2, y0: 0.9, x1: W, y1: H }] : [])], [], H);
  if (o.crown) s.quad([0, 0.82, 0.003], [W, 0.82, 0.003], [W, 0.9, 0.003], [0, 0.9, 0.003], "light", NONE, NONE, NONE, NONE);
  return s;
}
function glassBaseFlat(canopy: boolean): Soup {
  const top = 2 * H, sof = top - 0.6;
  const s = flatTile([{ x0: 0.4, y0: 0, x1: W, y1: sof, fill: "lobby" }], [[sof, DIM]], top);
  if (canopy) s.quad([0, 3.6, 2.7], [W, 3.6, 2.7], [W, 3.85, 2.7], [0, 3.85, 2.7], "shell", BRIGHT, NONE, BRIGHT, NONE);
  return s;
}
function decoFlat(kind: "one" | "two" | "pin"): Soup {
  if (kind === "pin") return flatTile([0, 1, 2].map((x) => ({ x0: x + 0.4, y0: 0.55, x1: x + 0.85, y1: 3.25 })));
  const holes = kind === "one" ? [{ x0: 0.95, y0: 1.0, x1: 2.55, y1: 3.1 }] : [{ x0: 0.85, y0: 0.95, x1: 1.6, y1: 3.15 }, { x0: 1.9, y0: 0.95, x1: 2.65, y1: 3.15 }];
  return flatTile(holes);
}
function decoBaseFlat(): Soup {
  const top = 2 * H;
  return flatTile([{ x0: 0.9, y0: 0, x1: 2.7, y1: 4.9, fill: "shop" }, { x0: 1.3, y0: 5.3, x1: 2.3, y1: 6.4 }], [[top - 0.35, DIM]], top);
}
function megaFlat(kind: "balcony" | "ac" | "panel" | "stair" | "cage" | "box" | "pipe"): Soup {
  const slab: [number, number] = [H - 0.14, DIM];
  if (kind === "balcony") return flatTile([{ x0: 0.4, y0: 1.07, x1: 1.3, y1: 2.45 }, { x0: 1.65, y0: 1.07, x1: 2.7, y1: 2.45 }], [[1.07, DIM], slab], H, NONE);
  if (kind === "ac") return flatTile([{ x0: 0.5, y0: 0.9, x1: 2.0, y1: 2.6 }], [slab], H, NONE);
  if (kind === "panel") return flatTile([{ x0: 1.0, y0: 1.3, x1: 2.0, y1: 2.5 }], [slab], H, NONE);
  if (kind === "cage") return flatTile([{ x0: 0.45, y0: 0.9, x1: 2.25, y1: 2.7 }], [slab], H, NONE);
  if (kind === "box") return flatTile([{ x0: 0.6, y0: 1.05, x1: 2.4, y1: 2.75 }], [[0.35, DIM], [3.15, DIM]], H, NONE);
  if (kind === "pipe") return flatTile([{ x0: 0.6, y0: 1.0, x1: 1.4, y1: 2.6 }], [slab], H, NONE);
  return flatTile([{ x0: 1.15, y0: 0, x1: 1.85, y1: H, fill: "shop" }], [], H, NONE);
}
function megaBaseFlat(kind: "garage" | "stall"): Soup {
  const hd = H - 0.32;
  return flatTile([{ x0: 0.5, y0: 0, x1: W, y1: hd, fill: kind === "stall" ? "shop" : "trim" }], [], H);
}

function brutFlat(kind: "slit" | "grid" | "band" | "blank"): Soup {
  if (kind === "slit") return flatTile([{ x0: 1.45, y0: 0.7, x1: 2.05, y1: 3.05 }], [[0.5, DIM]]);
  if (kind === "grid") return flatTile([{ x0: 0.3, y0: 0.55, x1: 2.7, y1: 3.25 }]);
  if (kind === "band") return flatTile([{ x0: 0, y0: 1.2, x1: W, y1: 2.65 }], [], H, NONE);
  return flatTile([], [[1.45, DIM], [2.5, DIM]]);
}
function brutBaseFlat(lobby: boolean): Soup {
  const top = 2 * H, beam = top - 0.95;
  return flatTile([{ x0: 0.7, y0: 0, x1: W, y1: beam, fill: lobby ? "lobby" : "glass" }], [[beam, BRIGHT]], top);
}
function flatsFlat(kind: "window" | "balcony" | "bay" | "fire" | "fire2"): Soup {
  if (kind === "window") return flatTile([{ x0: 0.35, y0: 0.9, x1: 1.25, y1: 2.7 }, { x0: 1.75, y0: 0.9, x1: 2.65, y1: 2.7 }], [], H, NONE);
  if (kind === "balcony") return flatTile([{ x0: 0.7, y0: 0, x1: 2.3, y1: 2.65 }], [], H, NONE);
  if (kind === "bay") return flatTile([{ x0: 0.7, y0: 0.9, x1: 2.3, y1: 2.8 }], [], H, NONE);
  return flatTile([{ x0: 0.35, y0: 0.9, x1: 1.25, y1: 2.7 }, { x0: 1.75, y0: 0, x1: 2.65, y1: 2.55 }], [], H, NONE);
}
function flatsBaseFlat(kind: "shop" | "door"): Soup {
  if (kind === "shop") return flatTile([{ x0: 0.3, y0: 0, x1: 2.7, y1: 2.6, fill: "shop" }], [[H - 0.75, BRIGHT]], H, NONE);
  return flatTile([{ x0: 1.0, y0: 0, x1: 2.0, y1: 2.35, fill: "lobby" }, { x0: 1.0, y0: 2.5, x1: 2.0, y1: 2.85, fill: "shop" }], [], H, NONE);
}
function stripFlat(kind: "window" | "sign" | "louvre"): Soup {
  if (kind === "sign") {
    // (the wall, the sign's face a hair in front of it, outlined)
    const s = flatTile([], [], H, NONE);
    s.quad([0.12, 0.35, 0.003], [2.88, 0.35, 0.003], [2.88, 3.25, 0.003], [0.12, 3.25, 0.003], "sign", BRIGHT, BRIGHT, BRIGHT, BRIGHT);
    return s;
  }
  if (kind === "louvre") return flatTile([{ x0: 0.5, y0: 1.0, x1: 1.4, y1: 2.6 }], [], H, NONE);
  return flatTile([{ x0: 0.45, y0: 0.85, x1: 2.4, y1: 2.75 }], [], H, NONE);
}
function stripBaseFlat(kind: "shop" | "stall"): Soup {
  const hd = H - 0.45;
  if (kind === "shop") return flatTile([{ x0: 0.3, y0: 0, x1: W, y1: hd, fill: "shop" }], [[hd, DIM]]);
  return flatTile([{ x0: 0.3, y0: 0, x1: W, y1: hd - 0.75, fill: "shop" }, { x0: 0.4, y0: hd - 0.75, x1: 2.9, y1: hd - 0.1, fill: "sign" }], [[hd, DIM]]);
}
function indFlat(kind: "ribbed" | "high" | "vent"): Soup {
  if (kind === "high") return flatTile([{ x0: 0.2, y0: 2.45, x1: 2.8, y1: 3.3 }]);
  if (kind === "vent") return flatTile([{ x0: 0.75, y0: 1.3, x1: 2.25, y1: 2.5, fill: "trim" }]);
  return flatTile([]);
}
function indBaseFlat(kind: "roller" | "dock"): Soup {
  if (kind === "roller") return flatTile([{ x0: 0.25, y0: 0.85, x1: 2.75, y1: 3.0, fill: "trim" }, { x0: 0.25, y0: 0, x1: 2.75, y1: 0.85, fill: "shop" }]);
  return flatTile([{ x0: 0.3, y0: 1.2, x1: 2.7, y1: 3.25, fill: "shop" }], [[1.2, DIM]]);
}
function retroFlat(kind: "ribbon" | "fin" | "panel"): Soup {
  const s = kind === "panel" ? flatTile([], [[1.7, DIM], [1.9, DIM]], H, NONE) : flatTile([{ x0: 0, y0: 1.15, x1: W, y1: H }], [], H, NONE);
  if (kind === "fin") s.quad([1.44, 0, 0.003], [1.56, 0, 0.003], [1.56, H, 0.003], [1.44, H, 0.003], "light", NONE, NONE, NONE, NONE);
  if (kind === "panel") s.quad([0, 1.72, 0.003], [W, 1.72, 0.003], [W, 1.88, 0.003], [0, 1.88, 0.003], "light", NONE, NONE, NONE, NONE);
  return s;
}
function retroBaseFlat(): Soup {
  const top = 2 * H, band = top - 0.55;
  return flatTile([{ x0: 0.07, y0: 0, x1: W, y1: band, fill: "lobby" }], [[band, BRIGHT]], top, NONE);
}

// ---------------------------------------------------------------------------------------------------------------------
// the catalogue

const wall = (name: string, style: Style, make: () => Soup, flat: () => Soup, out?: number): Piece => ({ name, style, role: "wall", bays: 1, floors: 1, height: H, make, flat, out });
const base = (name: string, style: Style, make: () => Soup, floors: number, flat: () => Soup, out?: number): Piece => ({ name, style, role: "base", bays: 1, floors, height: floors * H, make, flat, out });
const corner = (name: string, style: Style, make: () => Soup): Piece => ({ name, style, role: "corner", bays: 0, floors: 1, height: H, make });
const parapet = (name: string, style: Style, height: number, make: () => Soup): Piece => ({ name, style, role: "parapet", bays: 1, floors: 0, height, make });
const thing = (name: string, style: Style | "any", role: "top" | "roof" | "attach", height: number, foot: [number, number], make: () => Soup, out?: number): Piece => ({ name, style, role, bays: 0, floors: 0, height, foot, make, out });

export const PIECES: Record<string, Piece> = Object.fromEntries(([
  wall("glass.wall", "glass", () => glassWall(), () => glassFlat({})),
  wall("glass.fin", "glass", () => glassWall({ fin: true }), () => glassFlat({ fin: true })),
  wall("glass.mech", "glass", () => glassWall({ mech: true }), () => glassFlat({ mech: true })),
  wall("glass.crown", "glass", () => glassWall({ crown: true }), () => glassFlat({ crown: true })),
  base("glass.lobby", "glass", () => glassBase(false), 2, () => glassBaseFlat(false)),
  base("glass.canopy", "glass", () => glassBase(true), 2, () => glassBaseFlat(true)),
  { name: "glass.corner", style: "glass", role: "corner", bays: 0, floors: 1, height: H, make: glassCorner },
  { name: "glass.parapet", style: "glass", role: "parapet", bays: 1, floors: 0, height: 1.25, make: glassParapet },
  { name: "glass.spire", style: "glass", role: "top", bays: 0, floors: 0, height: 46.7, foot: [5.2, 5.2], make: glassSpire },
  { name: "glass.slope", style: "glass", role: "top", bays: 0, floors: 0, height: 1, foot: [1, 1], make: glassRoofSlope },
  { name: "glass.helipad", style: "glass", role: "top", bays: 0, floors: 0, height: 2.66, foot: [12.4, 12.4], make: helipad },

  wall("deco.wall", "deco", () => decoWall("one"), () => decoFlat("one")),
  wall("deco.twin", "deco", () => decoWall("two"), () => decoFlat("two")),
  wall("deco.pin", "deco", () => decoWall("pin"), () => decoFlat("pin")),
  base("deco.arcade", "deco", decoBase, 2, decoBaseFlat),
  { name: "deco.corner", style: "deco", role: "corner", bays: 0, floors: 1, height: H, make: decoCorner },
  { name: "deco.cornice", style: "deco", role: "parapet", bays: 1, floors: 0, height: 0.75, make: () => decoCornice(false) },
  { name: "deco.cornice.lit", style: "deco", role: "parapet", bays: 1, floors: 0, height: 0.82, make: () => decoCornice(true) },
  { name: "deco.parapet", style: "deco", role: "parapet", bays: 1, floors: 0, height: 1.7, make: decoParapet },
  { name: "deco.spire", style: "deco", role: "top", bays: 0, floors: 0, height: 47.6, foot: [6.8, 6.8], make: decoSpire },
  { name: "deco.crown", style: "deco", role: "top", bays: 0, floors: 0, height: 15, foot: [9, 9], make: decoCrown },

  ...(["balcony", "ac", "panel", "stair", "cage", "box", "pipe"] as const).map((k) => wall(`mega.${k}`, "mega", () => megaWall(k), () => megaFlat(k))),
  base("mega.garage", "mega", () => megaBase("garage"), 1, () => megaBaseFlat("garage")),
  base("mega.stall", "mega", () => megaBase("stall"), 1, () => megaBaseFlat("stall")),
  { name: "mega.corner", style: "mega", role: "corner", bays: 0, floors: 1, height: H, make: megaCorner },
  { name: "mega.parapet", style: "mega", role: "parapet", bays: 1, floors: 0, height: 1.44, make: megaParapet },

  { name: "roof.tank", style: "any", role: "roof", bays: 0, floors: 0, height: 5.7, foot: [2.8, 2.8], make: tank },
  { name: "roof.ac", style: "any", role: "roof", bays: 0, floors: 0, height: 1.42, foot: [2.2, 1.6], make: acUnit },
  { name: "roof.antenna", style: "any", role: "roof", bays: 0, floors: 0, height: 14.5, foot: [2.6, 0.5], make: antenna },
  { name: "roof.dish", style: "any", role: "roof", bays: 0, floors: 0, height: 1.75, foot: [2.3, 2.3], make: dish },
  { name: "roof.mech", style: "any", role: "roof", bays: 0, floors: 0, height: 3.8, foot: [6.2, 3.3], make: mechRoom },
  { name: "roof.vents", style: "any", role: "roof", bays: 0, floors: 0, height: 1.75, foot: [2.3, 1.3], make: vents },
  thing("roof.watertower", "any", "roof", 7.3, [3.2, 3.2], waterTower),
  thing("roof.hatch", "any", "roof", 2.6, [2.6, 2.0], hatch),
  thing("roof.pipes", "any", "roof", 2.6, [5.6, 1.4], pipeRack),

  ...(["slit", "grid", "band", "blank"] as const).map((k) => wall(`brut.${k}`, "brut", () => brutWall(k), () => brutFlat(k))),
  base("brut.pilotis", "brut", () => brutBase(false), 2, () => brutBaseFlat(false)),
  base("brut.lobby", "brut", () => brutBase(true), 2, () => brutBaseFlat(true)),
  corner("brut.corner", "brut", brutCorner),
  parapet("brut.parapet", "brut", 1.5, brutParapet),
  thing("brut.tower", "brut", "top", 13, [6, 4.8], brutTower),

  wall("flats.window", "flats", () => flatsWall("window"), () => flatsFlat("window")),
  wall("flats.balcony", "flats", () => flatsWall("balcony"), () => flatsFlat("balcony"), 1.0),
  wall("flats.bay", "flats", () => flatsWall("bay"), () => flatsFlat("bay")),
  wall("flats.fire", "flats", () => flatsWall("fire"), () => flatsFlat("fire"), 1.3),
  wall("flats.fire2", "flats", () => flatsWall("fire2"), () => flatsFlat("fire2"), 1.3),
  base("flats.shop", "flats", () => flatsBase("shop"), 1, () => flatsBaseFlat("shop"), 1.35),
  base("flats.door", "flats", () => flatsBase("door"), 1, () => flatsBaseFlat("door")),
  corner("flats.corner", "flats", flatsCorner),
  parapet("flats.parapet", "flats", 0.95, flatsParapet),

  ...(["window", "sign", "louvre"] as const).map((k) => wall(`strip.${k}`, "strip", () => stripWall(k), () => stripFlat(k))),
  base("strip.shop", "strip", () => stripBase("shop"), 1, () => stripBaseFlat("shop"), 1.65),
  base("strip.stall", "strip", () => stripBase("stall"), 1, () => stripBaseFlat("stall")),
  corner("strip.corner", "strip", stripCorner),
  parapet("strip.parapet", "strip", 0.7, stripParapet),
  thing("strip.blade", "strip", "attach", 1, [0.2, 1.6], blade, 1.6),
  thing("strip.billboard", "strip", "top", 6.6, [9, 1.2], billboard),
  thing("strip.letters", "strip", "top", 2.8, [8.6, 0.6], letters),

  ...(["ribbed", "high", "vent"] as const).map((k) => wall(`ind.${k}`, "ind", () => indWall(k), () => indFlat(k))),
  base("ind.roller", "ind", () => indBase("roller"), 1, () => indBaseFlat("roller")),
  base("ind.dock", "ind", () => indBase("dock"), 1, () => indBaseFlat("dock"), 2.2),
  corner("ind.corner", "ind", indCorner),
  parapet("ind.eave", "ind", 0.35, indEave),
  thing("ind.sawtooth", "ind", "top", 1, [1, 1], sawtooth),
  thing("ind.cooling", "ind", "attach", 26, [18, 18], coolingTower),
  thing("ind.stack", "ind", "attach", 38.6, [2.8, 2.8], stack),
  thing("ind.silo", "ind", "attach", 19, [7, 7], silo),

  ...(["ribbon", "fin", "panel"] as const).map((k) => wall(`retro.${k}`, "retro", () => retroWall(k), () => retroFlat(k))),
  base("retro.lobby", "retro", retroBase, 2, retroBaseFlat),
  corner("retro.corner", "retro", retroCorner),
  parapet("retro.parapet", "retro", 0.97, retroParapet),
  thing("retro.saucer", "retro", "top", 4.5, [25, 25], saucer),
  thing("retro.disc", "retro", "attach", 4.5, [25, 25], saucer),
  thing("retro.needle", "retro", "top", 38.9, [6.4, 6.4], needle),
  thing("retro.dish", "retro", "top", 7.7, [10, 10], bigDish),
] as Piece[]).map((p) => [p.name, p]));

/** The pieces of a style in a role (the roofs' clutter is every style's). */
export const piecesOf = (style: Style, role: Role): Piece[] => Object.values(PIECES).filter((p) => p.role === role && (p.style === style || p.style === "any"));
