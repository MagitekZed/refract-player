// The hall round the rig (the owner, 2026-11-20, of the rebuilt trusses: "the lighter gray trusses now look like they
// are kind of floating in some shots because they're so much more visible. i suppose we should add like... arena work
// to the list?"). The scene was a floor in a void: the portal's legs stood on a plane no light reached, the house
// trusses' hangs ended in nothing 18 m up, the scenic covers hung from nothing.
//
// A scene's `hall` piece gives the room's box (its walls' planes, and `height`: the underside of the steel the rig
// hangs from). `hallPlan` reads the rig out of the scene's own pieces and lays the hall out round it; `buildHall`
// makes it:
//   the roof     deep lattice girders across the hall on a column at each end, purlins and a deck over them
//   the rigging  beams along the hall under the girders, one over each line the rig hangs from: a hung truss's hangs
//                end on one, and a long truss gets chain hoists between its hangs, each chain up to a beam
//   the feet     a plate and a collar under every truss leg that stands on the floor
//   the covers   the scenic panels on wires to the beams
//   the walls    panels over a concrete dado, rails along them, a gantry with a handrail round three sides, doors
//                with a lit sign over each, two ducts under the roof, and a black drape across the wall behind the
//                stage (the picture's backdrop stays black)
// Everything stays in the shell: outside the air the beams and the cameras use (HALL.shell, checked by the tests).
// One mesh, each part's albedo a vertex attribute (`albedo`) and the surface it is part of another (`zone`: the roof
// or one of three walls), lit by the room's own light and the lamps that reach that surface (src/room-light.ts);
// the wall behind the stage and its drape a second, unlit (black is what a drape is for); the signs a third, lit
// from within.
import { Box3, BoxGeometry, BufferGeometry, CylinderGeometry, Float32BufferAttribute, Matrix4, PlaneGeometry, Vector3 } from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { Piece } from "./scene-loader";
import { ZONES } from "./room-light";
import { Solids } from "./band-solids";

export type HallPiece = Extract<Piece, { type: "hall" }>;
type Truss = Extract<Piece, { type: "truss" }>;

export const HALL = {
  /** the girders: about `bay` metres apart, `depth` deep, their chords `chord` square, their webs `web`, a panel
   *  about `panel` long */
  bay: 6.3, depth: 2.3, chord: 0.3, web: 0.13, panel: 2.4,
  /** a column's side; the purlins over the girders (`purlins` lines, each `purlin` wide and deep); the deck `deck`
   *  over the girders' tops */
  column: 0.5, purlins: 9, purlin: [0.16, 0.24] as [number, number], deck: 0.26,
  /** a rigging beam: an I section `beam` deep, its flanges `flange` wide and `plate` thick */
  beam: 0.3, flange: 0.22, plate: 0.03,
  /** how near the hall's steel a truss's top has to come to hang from it, and the floor a foot to stand on it */
  near: 0.08,
  /** a chain hoist: its chain's radius, its body (across, tall), how far over the truss it hangs */
  chain: 0.014, hoist: [0.24, 0.42] as [number, number], over: 0.5,
  /** a cover's wire */
  wire: 0.008,
  /** a leg's foot: a plate (`plate` square and thick) and a collar round the leg (wider than it by `collar`, `high`) */
  foot: { plate: [1.0, 0.04] as [number, number], collar: 0.14, high: 0.28 },
  /** the walls: a concrete dado `dado` high and `proud` of the wall, rails at `rails` */
  dado: 3.2, proud: 0.12, rails: [7.6, 13.4, 16.6],
  /** the gantry: its deck at `y`, `deep` from the wall, a handrail `rail` high on posts `post` apart */
  gantry: { y: 10.4, deep: 1.3, rail: 1.1, post: 2.1 },
  /** the ducts: radius, how far in from each side wall and under the rigging steel, a flange every `flange` metres */
  duct: { r: 0.55, in: 2.5, under: 1.5, flange: 3 },
  /** a door (wide, high), its sign over it (wide, high, at), and the sign's own light */
  door: [2.2, 2.4] as [number, number], sign: [0.55, 0.2, 2.75] as [number, number, number], signLight: [0.06, 0.62, 0.22] as [number, number, number],
  /** the drape behind the stage: before the wall by `drape`, its folds `fold` apart and `wave` deep */
  drape: 0.45, fold: 0.9, wave: 0.11,
  /** how much of a lamp's own pool the hall's paint shows (a beam aimed at the roof lands on it: at the whole of it
   *  the pools were the brightest thing at the top of every wide frame), and how much of the room's own light:
   *  more than its paint alone would give back, for the light that has been round the room more than once and
   *  lights dark paint twenty metres from any pool */
  pool: 0.2, room: 2.2,
  /** each part's albedo */
  albedo: { wall: 0.05, concrete: 0.12, steel: 0.08, deck: 0.04, drape: 0.02, duct: 0.2, door: 0.04, plate: 0.2 },
  /** the shell the hall keeps to: within `wall` metres of a side or the back wall, or over the rigging steel's
   *  underside, or (the ducts) within `duct` of a side wall and `high` under the steel; the rig's own parts apart */
  shell: { wall: 1.5, duct: 3.3, high: 2.2 },
};

/** The hall as a big club (the owner, 2026-11-20, of seats or stands for the hall: "i'm thinking a big club venue so we
 *  don't have to have the arena seating and stuff on the sides? but we should still block out a reasonable club layout
 *  so it shows in other shots. black/dark walls that are only slightly reflective, etc."). The roof, its steel and
 *  what the rig hangs from are the shed's; what the house sees below them is a club's:
 *    the walls     black, with a little gloss (a lamp that reaches one leaves a sheen on it, more at a glance); over
 *                  the balcony, rows of acoustic panels. No concrete dado, no rails, no catwalk.
 *    the balcony   round the two sides and the back, a storey up: a slab on brackets from the wall's columns, a solid
 *                  front with a rail on it and a row of small lights along its face. The side camera stands on it.
 *    the bars      one under each side's balcony, between two of the wall's doors: a counter, a back bar whose
 *                  shelves of bottles stand before a dim amber light, a lit lip under the counter's edge
 *    the mix       a low riser against the back wall, between its doors, with two desks and a rail before it
 *    the barrier   across the floor a step before the crowd's first row: the pit between it and the stage
 *  The glowing parts are dim and few (the bars' light, the desks'): a blackout is still a blackout. */
export const CLUB = {
  /** the balcony: its deck's top over the floor (the side camera's eye is 1.75 m over it; the rested lasers on the
   *  side walls at 3.5 m stand on it); how deep (a side's, the back's); its slab; its front's height over the deck
   *  and its thickness; the rail on the front; where a side's begins, from the stage's lip; the stairs up to it (venue
   *  life, 2026-12-07): a flight each side against the wall (`off` m from it, clear of the wall's columns), `wide`,
   *  `rise` a step and `tread` deep, up toward the stage end of the balcony and in through an opening in its end;
   *  a handrail `rail` m over the nosings on the room's side */
  balcony: { y: 3.25, side: 4.3, back: 3.2, slab: 0.26, front: 1.05, thick: 0.14, rail: 0.05, from: 2.5, stair: { off: 0.6, wide: 1.4, rise: 0.18, tread: 0.3, rail: 0.9 } },
  /** the small lights along the balcony's front, on its face to the room: how far apart, how big, how high over
   *  the deck (what tells a balcony in a dark hall, from the back of the house and from over it; at 5 cm and half
   *  as bright they were lost at thirty metres) */
  aisle: { step: 1.2, size: 0.09, up: 0.3 },
  /** a bracket under the slab at each of the wall's columns: how far under the slab it leaves the wall, how far
   *  out it reaches, its section */
  bracket: { down: 1.5, reach: 3.0, t: 0.22 },
  /** the acoustic panels: from and to (over the floor), in rows; a panel's width, the gap between two, how proud */
  panel: { from: 5.4, to: 14.2, rows: 3, wide: 2.9, gap: 0.2, proud: 0.07 },
  /** a bar: where it runs where the doors do not say (z), how far it keeps from a door; the back bar's depth and
   *  height, the aisle behind the counter, the counter (deep, high) and its top; the back light (from, to, over the
   *  floor); the shelves' heights; a bottle every so far */
  bar: { from: 15, to: 33, clear: 0.6, shelf: 0.4, tall: 2.5, aisle: 0.9, counter: [0.65, 1.1] as [number, number], top: 0.05, back: [1.15, 2.4] as [number, number], shelves: [1.3, 1.68, 2.06], bottle: 0.36 },
  /** the mix position: half its width, its depth, its riser, a desk (wide, thick, deep) and its top over the riser,
   *  how far the desks stand before the riser's middle (room behind them for the engineer and the operator: staff.ts),
   *  the rail before it, how far it stands off the wall */
  foh: { half: 3.6, deep: 1.05, riser: 0.35, desk: [1.7, 0.22, 0.55] as [number, number, number], deskAt: -0.2, top: 0.95, rail: 1.05, off: 0.08 },
  /** the barrier: how far before the crowd's first row, how high, how thick */
  barrier: { before: 0.12, high: 1.15, thick: 0.08 },
  /** what glows (linear): a bar's back light, the lip under its counter, a desk's own light */
  light: { bar: [0.42, 0.2, 0.06] as [number, number, number], lip: [0.5, 0.25, 0.08] as [number, number, number], desk: [0.12, 0.18, 0.28] as [number, number, number], aisle: [0.8, 0.42, 0.13] as [number, number, number] },
  /** how glossy each part is (0 to 1: how much of the sheen it takes) */
  gloss: { wall: 0.35, panel: 0.08, front: 1, counter: 1, steel: 0.3 },
  /** the sheen (src/room-light.ts litByReach): how tight a lamp's highlight is, how much of the lamp's light it is
   *  at the most (seen at a glance; a twenty-fifth of that head on), and the most a pixel takes; all before the
   *  hall's own share of a pool (HALL.pool) */
  shine: { power: 36, gain: 1, peak: 3 },
  /** each part's albedo: black paint and black cloth, a bar's top and a rail a little lighter */
  albedo: { wall: 0.028, panel: 0.042, front: 0.034, slab: 0.03, counter: 0.03, top: 0.07, riser: 0.032, barrier: 0.045, rail: 0.2, bottle: 0.02 },
};

export interface HallPlan {
  /** the walls' planes, the floor, the rigging steel's underside, the girders' undersides and tops, the deck */
  halfW: number; zFrom: number; zTo: number; floorY: number; rigY: number; girderY: [number, number]; deckY: number;
  /** where the girders cross (z), and the columns under their ends */
  girders: number[]; columns: [number, number][];
  /** the rigging beams' lines (x) */
  lines: number[];
  /** the hung trusses' hangs (where each meets the steel), the hoists' chains, the covers' wires, the legs' feet */
  hangs: { x: number; z: number }[];
  chains: { x: number; z: number; from: number }[];
  wires: { x: number; z: number; from: number }[];
  feet: { x: number; z: number; size: number }[];
  /** the doors: on a side wall (its x's sign) or the back, how far along it (z, or x) */
  doors: { wall: -1 | 1 | 0; at: number }[];
  /** the stage's lip (z), and the crowd's floor (none: a scene with no crowd): what a club is laid out round */
  stage: number; crowd: { halfW: number; zFrom: number; zTo: number } | null;
}

/** The hall's box as the room's light is metered in it (src/room-light.ts): its walls, its floor, and the roof's
 *  deck over the girders. */
export function hallBox(hall: HallPiece, floorY: number, crowd: { halfW: number; zFrom: number; zTo: number } | null = null): { halfW: number; zFrom: number; zTo: number; floorY: number; roofY: number; crowd: { halfW: number; zFrom: number; zTo: number } | null } {
  return { halfW: hall.halfWidth, zFrom: hall.from, zTo: hall.to, floorY, roofY: floorY + hall.height + HALL.beam + HALL.depth + HALL.deck, crowd };
}

const uniq = (xs: number[]) => [...new Set(xs.map((x) => Math.round(x * 1000) / 1000))].sort((a, b) => a - b);

/** The hall laid out round a scene's rig. */
export function hallPlan(hall: HallPiece, pieces: readonly Piece[], floorY: number): HallPlan {
  const H = HALL, rigY = floorY + hall.height;
  const trusses = pieces.filter((p): p is Truss => p.type === "truss");
  const upright = trusses.filter((t) => t.axis === "y"), across = trusses.filter((t) => t.axis === "x");
  // the hangs: an upright truss whose top comes to the steel; the feet: one whose bottom comes to the floor
  const hung = upright.filter((t) => Math.abs(t.at[1] + t.length / 2 - rigY) <= H.near);
  const hangs = hung.map((t) => ({ x: t.at[0], z: t.at[2] }));
  const feet = upright.filter((t) => Math.abs(t.at[1] - t.length / 2 - floorY) <= H.near).map((t) => ({ x: t.at[0], z: t.at[2], size: t.size ?? 0.5 }));
  // a hung truss: one across the hall with a hang standing on it; hoists between and beside its hangs, halfway
  const chains: HallPlan["chains"] = [];
  const lines: number[] = hangs.map((h) => h.x);
  for (const t of across) {
    const mine = hung.filter((h) => Math.abs(h.at[2] - t.at[2]) < 0.3 && Math.abs(h.at[0] - t.at[0]) <= t.length / 2 && h.at[1] - h.length / 2 >= t.at[1] - 0.01).map((h) => h.at[0]).sort((a, b) => a - b);
    const top = t.at[1] + (t.size ?? 0.5) / 2;
    for (let i = 0; i + 1 < mine.length; i++) {
      // (a long span between two hangs: hoists at its thirds, or its middle)
      const a = mine[i], b = mine[i + 1], n = b - a > 20 ? 3 : b - a > 9 ? 1 : 0;
      for (let k = 1; k <= n; k++) { const x = a + ((b - a) * k) / (n + 1); chains.push({ x, z: t.at[2], from: top }); lines.push(x); }
    }
  }
  // the covers: wires from a panel's upper edge at each line that crosses it
  const all = uniq(lines);
  const wires: HallPlan["wires"] = [];
  for (const p of pieces) {
    if (p.type !== "panel") continue;
    const tilt = ((p.tilt ?? 0) * Math.PI) / 180, y = p.at[1] + (p.height / 2) * Math.cos(tilt), z = p.at[2] - (p.height / 2) * Math.sin(tilt);
    if (y >= rigY) continue;
    for (const x of all) if (Math.abs(x - p.at[0]) < p.width / 2 - 0.3) wires.push({ x, z, from: y });
  }
  // the girders: evenly along the hall, the end ones inside the end walls
  const n = Math.max(2, Math.round((hall.to - hall.from) / H.bay));
  const girders = Array.from({ length: n + 1 }, (_, k) => Math.max(hall.from + H.column / 2, Math.min(hall.to - H.column / 2, hall.from + ((hall.to - hall.from) * k) / n)));
  const columns = girders.flatMap((z) => [[-hall.halfWidth + H.column / 2, z], [hall.halfWidth - H.column / 2, z]] as [number, number][]);
  const girderY: [number, number] = [rigY + H.beam, rigY + H.beam + H.depth];
  // the doors: in every other bay of the side walls, the house's side of the stage; two in the back wall
  const doors: HallPlan["doors"] = [];
  const stage = Math.max(...pieces.filter((p): p is Extract<Piece, { type: "lip" }> => p.type === "lip").map((p) => p.z), hall.from);
  let taken = false;
  for (let k = 0; k < n; k++) {
    const mid = (girders[k] + girders[k + 1]) / 2;
    if (mid < stage + 3) continue;
    if (!taken) { doors.push({ wall: -1, at: mid }, { wall: 1, at: mid }); }
    taken = !taken;
  }
  doors.push({ wall: 0, at: -hall.halfWidth / 2 }, { wall: 0, at: hall.halfWidth / 2 });
  const crowd = pieces.find((p): p is Extract<Piece, { type: "crowd" }> => p.type === "crowd");
  return { halfW: hall.halfWidth, zFrom: hall.from, zTo: hall.to, floorY, rigY, girderY, deckY: girderY[1] + H.deck, girders, columns, lines: all, hangs, chains, wires, feet, doors, stage, crowd: crowd ? { halfW: crowd.halfWidth, zFrom: crowd.from, zTo: crowd.to } : null };
}

/** The hall as geometry: `hall` with each part's albedo on its vertices (`albedo`), the surface it is part of
 *  (`zone`: room-light.ts ZONES, or ZONES itself for a part no lamp's pool is drawn on) and how glossy it is
 *  (`gloss`), `dark` the wall behind the stage and its drape, `signs` the doors' lit signs, `glow` what else is lit
 *  from within, each point its own colour (`color`; a club's: none in the shed), and the parts by name for the tests
 *  (each a list of boxes: min and max corners). `club`: the hall as a club (CLUB); false: the shed as it was. */
export function buildHall(plan: HallPlan, club = true): { hall: BufferGeometry; dark: BufferGeometry; signs: BufferGeometry; glow: BufferGeometry | null; triangles: number; parts: Record<string, [number[], number[]][]> } {
  const H = HALL, A = H.albedo, C = CLUB;
  const { halfW, zFrom, zTo, floorY, rigY, deckY } = plan;
  const len = zTo - zFrom, mid = (zFrom + zTo) / 2, [gLow, gTop] = plan.girderY;
  const geos: BufferGeometry[] = [], darks: BufferGeometry[] = [], glows: BufferGeometry[] = [], parts: Record<string, [number[], number[]][]> = {};
  const ROOF = 0, LEFT = 1, RIGHT = 2, BACK = 3, NONE = ZONES, DARK = -1;
  /** (`zone`: the surface the part is of; DARK: the unlit mesh's; `gloss`: how much of the sheen it takes) */
  const add = (name: string, g: BufferGeometry, albedo: number, zone: number, gloss = 0) => {
    g.deleteAttribute("uv");
    const n = g.getAttribute("position").count;
    g.setAttribute("albedo", new Float32BufferAttribute(new Float32Array(n).fill(albedo), 1));
    g.setAttribute("zone", new Float32BufferAttribute(new Float32Array(n).fill(Math.max(0, zone)), 1));
    g.setAttribute("gloss", new Float32BufferAttribute(new Float32Array(n).fill(gloss), 1));
    g.computeBoundingBox();
    (parts[name] ??= []).push([g.boundingBox!.min.toArray(), g.boundingBox!.max.toArray()]);
    (zone === DARK ? darks : geos).push(g);
  };
  const box = (name: string, w: number, h: number, d: number, x: number, y: number, z: number, albedo: number, zone: number, gloss = 0) => add(name, new BoxGeometry(w, h, d).translate(x, y, z), albedo, zone, gloss);
  /** a rod from a to b (a box `t` square) */
  const strut = (name: string, a: [number, number, number], b: [number, number, number], t: number, albedo: number, zone: number, gloss = 0) => {
    const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], l = Math.hypot(dx, dy, dz);
    const g = new BoxGeometry(t, l, t);
    // (in the plane it lies in: about z for a rod across the hall, about x for one along it)
    if (Math.abs(dz) < 1e-9) g.rotateZ(-Math.atan2(dx, dy)); else g.rotateX(Math.atan2(dz, dy));
    add(name, g.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2), albedo, zone, gloss);
  };
  /** a part lit from within: a box, each point `rgb` */
  const lit = (name: string, w: number, h: number, d: number, x: number, y: number, z: number, rgb: [number, number, number]) => {
    const g = new BoxGeometry(w, h, d).translate(x, y, z), n = g.getAttribute("position").count;
    g.deleteAttribute("uv");
    g.setAttribute("color", new Float32BufferAttribute(Float32Array.from({ length: n * 3 }, (_, i) => rgb[i % 3]), 3));
    g.computeBoundingBox();
    (parts[name] ??= []).push([g.boundingBox!.min.toArray(), g.boundingBox!.max.toArray()]);
    glows.push(g);
  };

  // ---- the walls: four planes facing in, from the floor to the deck
  const tall = deckY - floorY, wy = floorY + tall / 2, paint = club ? C.albedo.wall : A.wall, sheen = club ? C.gloss.wall : 0;
  add("wall", new PlaneGeometry(len, tall).rotateY(Math.PI / 2).translate(-halfW, wy, mid), paint, LEFT, sheen);
  add("wall", new PlaneGeometry(len, tall).rotateY(-Math.PI / 2).translate(halfW, wy, mid), paint, RIGHT, sheen);
  add("wall", new PlaneGeometry(halfW * 2, tall).rotateY(Math.PI).translate(0, wy, zTo), paint, BACK, sheen);
  add("wall", new PlaneGeometry(halfW * 2, tall).translate(0, wy, zFrom), A.wall, DARK);
  // the shed's dado and rails, on the two sides and the back
  const along = (name: string, h: number, d: number, y: number, albedo: number) => {
    box(name, d, h, len, -halfW + d / 2, y, mid, albedo, LEFT); box(name, d, h, len, halfW - d / 2, y, mid, albedo, RIGHT);
    box(name, halfW * 2, h, d, 0, y, zTo - d / 2, albedo, BACK);
  };
  if (!club) {
    along("dado", H.dado, H.proud, floorY + H.dado / 2, A.concrete);
    for (const y of H.rails) along("rail", 0.18, 0.14, floorY + y, A.steel);
  }

  // ---- the roof: the deck, the girders on their columns, the purlins over them
  add("deck", new PlaneGeometry(halfW * 2, len).rotateX(Math.PI / 2).translate(0, deckY, mid), A.deck, ROOF);
  for (const [x, z] of plan.columns) box("column", H.column, gLow - floorY, H.column, x, (gLow + floorY) / 2, z, A.steel, x < 0 ? LEFT : RIGHT);
  // (a girder's webs between its columns' middles: a diagonal a panel, an upright between panels)
  const panels = Math.max(2, Math.round((halfW * 2) / H.panel)), span = halfW - H.column / 2, step = (span * 2) / panels;
  const low = gLow + H.chord / 2, high = gTop - H.chord / 2;
  for (const z of plan.girders) {
    box("girder", halfW * 2, H.chord, H.chord, 0, low, z, A.steel, ROOF);
    box("girder", halfW * 2, H.chord, H.chord, 0, high, z, A.steel, ROOF);
    for (let j = 0; j <= panels; j++) {
      const x = -span + j * step;
      if (j > 0 && j < panels) strut("web", [x, low, z], [x, high, z], H.web, A.steel, ROOF);
      if (j < panels) strut("web", j % 2 ? [x, high, z] : [x, low, z], j % 2 ? [x + step, low, z] : [x + step, high, z], H.web, A.steel, ROOF);
    }
  }
  for (let i = 0; i < H.purlins; i++) box("purlin", H.purlin[0], H.purlin[1], len, -halfW + H.purlin[0] / 2 + ((halfW * 2 - H.purlin[0]) * i) / (H.purlins - 1), gTop + H.purlin[1] / 2, mid, A.steel, ROOF);

  // ---- the rigging beams, along the hall under the girders
  for (const x of plan.lines) {
    box("beam", H.flange, H.plate, len, x, rigY + H.plate / 2, mid, A.steel, ROOF);
    box("beam", H.plate, H.beam - 2 * H.plate, len, x, rigY + H.beam / 2, mid, A.steel, ROOF);
    box("beam", H.flange, H.plate, len, x, rigY + H.beam - H.plate / 2, mid, A.steel, ROOF);
  }
  // the hoists and their chains; the covers' wires
  for (const c of plan.chains) {
    add("chain", new CylinderGeometry(H.chain, H.chain, rigY - c.from, 6).translate(c.x, (rigY + c.from) / 2, c.z), A.steel, ROOF);
    box("hoist", H.hoist[0], H.hoist[1], H.hoist[0], c.x, c.from + H.over + H.hoist[1] / 2, c.z, A.plate, ROOF);
  }
  for (const w of plan.wires) add("wire", new CylinderGeometry(H.wire, H.wire, rigY - w.from, 5).translate(w.x, (rigY + w.from) / 2, w.z), A.steel, ROOF);
  // ---- the feet under the standing legs
  for (const f of plan.feet) {
    box("foot", H.foot.plate[0], H.foot.plate[1], H.foot.plate[0], f.x, floorY + H.foot.plate[1] / 2, f.z, A.plate, NONE);
    const c = f.size + H.foot.collar;
    box("foot", c, H.foot.high, c, f.x, floorY + H.foot.plate[1] + H.foot.high / 2, f.z, A.plate, NONE);
  }

  if (club) {
    // ---- the club: the balcony round the two sides and the back
    const B = C.balcony, K = C.bracket, Q = C.albedo, by = floorY + B.y, z0 = plan.stage + B.from, face = B.slab + B.front, fy = by - B.slab + face / 2, ry = by + B.front + B.rail / 2;
    for (const s of [-1, 1] as const) {
      const zone = s < 0 ? LEFT : RIGHT, l = zTo - z0, zc = (z0 + zTo) / 2, lf = zTo - B.back - z0, fx = s * (halfW - B.side + B.thick / 2);
      box("balcony", B.side, B.slab, l, s * (halfW - B.side / 2), by - B.slab / 2, zc, Q.slab, zone);
      // its front along the hall, to where the back's begins; its end toward the stage
      box("front", B.thick, face, lf, fx, fy, z0 + lf / 2, Q.front, zone, C.gloss.front);
      // (its stage end open where the stairs come up: the end in two, either side of the opening)
      const S = B.stair, open0 = halfW - S.off - S.wide, open1 = halfW - S.off;
      for (const [a, b] of [[halfW - B.side, open0], [open1, halfW]]) box("front", b - a, face, B.thick, s * (a + b) / 2, fy, z0 + B.thick / 2, Q.front, zone, C.gloss.front);
      box("toprail", B.rail, B.rail, lf, fx, ry, z0 + lf / 2, Q.rail, zone, C.gloss.steel);
      for (const [a, b] of [[halfW - B.side, open0], [open1, halfW]]) box("toprail", b - a, B.rail, B.rail, s * (a + b) / 2, ry, z0 + B.thick / 2, Q.rail, zone, C.gloss.steel);
      // the stairs: a solid flight from the floor up to the deck at the balcony's stage end, a step a box down to the
      // floor; a handrail on posts along its room side
      const steps = Math.ceil(B.y / S.rise), rise = B.y / steps, xc = s * (open0 + open1) / 2, xr = s * (open0 + 0.04);
      for (let i = 0; i < steps; i++) { const top = (i + 1) * rise, zf = z0 - (steps - i) * S.tread; box("stair", S.wide, top, S.tread, xc, floorY + top / 2, zf + S.tread / 2, Q.slab, zone); }
      const bottom: [number, number, number] = [xr, floorY + rise + S.rail, z0 - steps * S.tread + S.tread / 2], top: [number, number, number] = [xr, by + S.rail, z0 + 0.1];
      strut("stairrail", bottom, top, 0.045, Q.rail, zone, C.gloss.steel);
      for (let i = 0; i <= 4; i++) { const k = i / 4, z = bottom[2] + (top[2] - bottom[2]) * k, y = bottom[1] + (top[1] - bottom[1]) * k; strut("stairrail", [xr, y - S.rail, z], [xr, y, z], 0.035, Q.rail, zone, C.gloss.steel); }
      for (const z of plan.girders) if (z > z0 + 0.5 && z < zTo - 0.5) strut("bracket", [s * (halfW - H.column / 2), by - B.slab - K.down, z], [s * (halfW - K.reach), by - B.slab, z], K.t, A.steel, zone);
      // the small lights along its face
      const n = Math.floor((lf - 1.2) / C.aisle.step);
      for (let i = 0; i <= n; i++) lit("aislelight", 0.02, C.aisle.size, C.aisle.size, s * (halfW - B.side - 0.011), by + C.aisle.up, z0 + lf / 2 + (i - n / 2) * C.aisle.step, C.light.aisle);
    }
    {
      const w = (halfW - B.side) * 2, fz = zTo - B.back + B.thick / 2;
      box("balcony", w, B.slab, B.back, 0, by - B.slab / 2, zTo - B.back / 2, Q.slab, BACK);
      box("front", w + B.thick * 2, face, B.thick, 0, fy, fz, Q.front, BACK, C.gloss.front);
      box("toprail", w + B.thick * 2, B.rail, B.rail, 0, ry, fz, Q.rail, BACK, C.gloss.steel);
      const n = Math.floor((w - 1.2) / C.aisle.step);
      for (let i = 0; i <= n; i++) lit("aislelight", C.aisle.size, C.aisle.size, 0.02, (i - n / 2) * C.aisle.step, by + C.aisle.up, zTo - B.back - 0.011, C.light.aisle);
      for (let x = -Math.floor((w / 2 - 2) / 8) * 8; x <= w / 2 - 2; x += 8) strut("bracket", [x, by - B.slab - K.down, zTo - 0.2], [x, by - B.slab, zTo - Math.min(K.reach, B.back - 0.4)], K.t, A.steel, BACK);
    }
    // ---- the acoustic panels over the balcony: rows of them along each side from the balcony's stage end, and across the back
    const P = C.panel, ph = (P.to - P.from - P.gap * (P.rows - 1)) / P.rows, pitch = P.wide + P.gap;
    for (let r = 0; r < P.rows; r++) {
      const y = floorY + P.from + ph / 2 + r * (ph + P.gap);
      const nz = Math.floor((zTo - z0 - P.gap) / pitch), zs = z0 + (zTo - z0 - (nz * pitch - P.gap)) / 2;
      for (let i = 0; i < nz; i++) for (const s of [-1, 1] as const) box("panel", P.proud, ph, P.wide, s * (halfW - P.proud / 2), y, zs + P.wide / 2 + i * pitch, Q.panel, s < 0 ? LEFT : RIGHT, C.gloss.panel);
      const nx = Math.floor((halfW * 2 - 2 - P.gap) / pitch), xs = -(nx * pitch - P.gap) / 2;
      for (let i = 0; i < nx; i++) box("panel", P.wide, ph, P.proud, xs + P.wide / 2 + i * pitch, y, zTo - P.proud / 2, Q.panel, BACK, C.gloss.panel);
    }
    // ---- the bars: under each side's balcony, between two of that wall's doors where it has them
    const R = C.bar;
    for (const s of [-1, 1] as const) {
      const zone = s < 0 ? LEFT : RIGHT, doors = plan.doors.filter((d) => d.wall === s).map((d) => d.at).sort((a, b) => a - b);
      const [b0, b1] = doors.length >= 3 ? [doors[1] + H.door[0] / 2 + R.clear, doors[2] - H.door[0] / 2 - R.clear] : [R.from, R.to];
      const l = b1 - b0, zc = (b0 + b1) / 2, wall = s * halfW, into = -s;
      // the back bar against the wall, its light before it, the shelves and their bottles before the light
      box("bar", R.shelf, R.tall, l, wall + (into * R.shelf) / 2, floorY + R.tall / 2, zc, Q.counter, zone);
      lit("barlight", 0.02, R.back[1] - R.back[0], l - 0.4, wall + into * (R.shelf + 0.012), floorY + (R.back[0] + R.back[1]) / 2, zc, C.light.bar);
      R.shelves.forEach((y, j) => {
        box("shelf", 0.26, 0.035, l - 0.4, wall + into * (R.shelf + 0.15), floorY + y, zc, Q.counter, zone);
        const n = Math.floor((l - 0.8) / R.bottle);
        for (let i = 0; i < n; i++) { const h = 0.2 + 0.1 * (((i * 7 + j * 3) % 5) / 4); box("bottle", 0.07, h, 0.07, wall + into * (R.shelf + 0.15), floorY + y + 0.018 + h / 2, zc - ((n - 1) * R.bottle) / 2 + i * R.bottle, Q.bottle, zone); }
      });
      // the counter, its top, the lit lip under the top's edge on the house's side
      const cx = wall + into * (R.shelf + R.aisle + R.counter[0] / 2);
      box("counter", R.counter[0], R.counter[1], l, cx, floorY + R.counter[1] / 2, zc, Q.counter, zone, C.gloss.counter);
      box("counter", R.counter[0] + 0.12, R.top, l + 0.1, cx, floorY + R.counter[1] + R.top / 2, zc, Q.top, zone, C.gloss.counter);
      lit("barlight", 0.02, 0.05, l - 0.2, cx + into * (R.counter[0] / 2 + 0.012), floorY + R.counter[1] - 0.09, zc, C.light.lip);
    }
    // ---- the mix position against the back wall: a riser, two desks on their stands, each with its own light, a rail before it
    const F = C.foh, mz = zTo - F.off - F.deep / 2;
    box("mix", F.half * 2, F.riser, F.deep, 0, floorY + F.riser / 2, mz, Q.riser, BACK);
    for (const x of [-F.half / 2, F.half / 2]) {
      const dz = mz + F.deskAt;
      box("mix", F.desk[0] - 0.3, F.top - F.desk[1], F.desk[2] - 0.2, x, floorY + F.riser + (F.top - F.desk[1]) / 2, dz, Q.riser, BACK);
      box("mix", F.desk[0], F.desk[1], F.desk[2], x, floorY + F.riser + F.top - F.desk[1] / 2, dz, Q.counter, BACK, C.gloss.counter);
      lit("desklight", F.desk[0] - 0.3, 0.012, F.desk[2] - 0.2, x, floorY + F.riser + F.top + 0.007, dz, C.light.desk);
    }
    box("mix", F.half * 2 + 0.2, F.rail, 0.06, 0, floorY + F.rail / 2, mz - F.deep / 2 - 0.05, Q.barrier, BACK);
    // ---- the barrier before the crowd's first row, the floor's width of it: its face and a rail on it
    if (plan.crowd) {
      const V = C.barrier, z = plan.crowd.zFrom - V.before - V.thick / 2;
      box("barrier", plan.crowd.halfW * 2, V.high, V.thick, 0, floorY + V.high / 2, z, Q.barrier, NONE);
      box("barrier", plan.crowd.halfW * 2, 0.05, V.thick + 0.06, 0, floorY + V.high + 0.025, z, Q.rail, NONE);
    }
  }

  // ---- the shed's gantry round the two sides and the back: a deck, a beam under its edge, a handrail on posts
  const G = H.gantry, gy = floorY + G.y;
  const gantry = (x0: number, z0: number, x1: number, z1: number, nx: number, nz: number, zone: number) => {
    // from (x0, z0) to (x1, z1) along a wall, (nx, nz) the way into the room
    const l = Math.hypot(x1 - x0, z1 - z0), cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, sideways = nz === 0;
    const size = (t: number, lenWise: number): [number, number] => (sideways ? [t, lenWise] : [lenWise, t]);
    const [dw, dd] = size(G.deep, l);
    box("gantry", dw, 0.08, dd, cx + (nx * G.deep) / 2, gy, cz + (nz * G.deep) / 2, A.steel, zone);
    const [fw, fd] = size(0.1, l), ex = cx + nx * G.deep, ez = cz + nz * G.deep;
    box("gantry", fw, 0.34, fd, ex, gy - 0.2, ez, A.steel, zone);
    const [rw, rd] = size(0.05, l);
    box("handrail", rw, 0.05, rd, ex, gy + G.rail, ez, A.steel, zone);
    box("handrail", rw, 0.05, rd, ex, gy + G.rail / 2, ez, A.steel, zone);
    const posts = Math.max(2, Math.round(l / G.post));
    for (let i = 0; i <= posts; i++) box("handrail", 0.05, G.rail, 0.05, ex + ((x1 - x0) * (i / posts - 0.5)), gy + G.rail / 2, ez + ((z1 - z0) * (i / posts - 0.5)), A.steel, zone);
  };
  if (!club) {
    gantry(-halfW, zFrom + 0.3, -halfW, zTo - 0.05, 1, 0, LEFT);
    gantry(halfW, zFrom + 0.3, halfW, zTo - 0.05, -1, 0, RIGHT);
    gantry(-halfW + G.deep, zTo, halfW - G.deep, zTo, 0, -1, BACK);
  }

  // ---- the ducts: along the hall under the roof, a flange every few metres, a hanger at each girder
  const D = H.duct, dy = rigY - D.under;
  for (const s of [-1, 1]) {
    const x = s * (halfW - D.in);
    add("duct", new CylinderGeometry(D.r, D.r, len, 20, 1, true).rotateX(Math.PI / 2).translate(x, dy, mid), A.duct, ROOF);
    for (let z = zFrom + D.flange / 2; z < zTo; z += D.flange) add("duct", new CylinderGeometry(D.r + 0.035, D.r + 0.035, 0.07, 20, 1, true).rotateX(Math.PI / 2).translate(x, dy, z), A.duct, ROOF);
    for (const z of plan.girders) for (const o of [-1, 1]) box("hanger", 0.03, gLow - dy, 0.03, x + o * D.r * 0.8, (gLow + dy) / 2, z, A.steel, ROOF);
  }

  // ---- the doors: a frame and two leaves, proud of the dado (of a club's wall, by a hand); the sign over each is the
  // other mesh's
  const signs: BufferGeometry[] = [];
  const [dw, dh] = H.door, [sw, sh, sy] = H.sign, proud = club ? 0.02 : H.proud;
  for (const d of plan.doors) {
    const t = proud + 0.05;
    if (d.wall !== 0) {
      const x = d.wall * (halfW - t / 2);
      const zone = d.wall < 0 ? LEFT : RIGHT;
      box("door", t, dh + 0.12, dw + 0.24, x, floorY + (dh + 0.12) / 2, d.at, A.steel, zone);
      for (const o of [-1, 1]) box("door", t + 0.03, dh, dw / 2 - 0.03, x - d.wall * 0.015, floorY + dh / 2, d.at + (o * dw) / 4, A.door, zone);
      signs.push(new BoxGeometry(0.06, sh, sw).translate(d.wall * (halfW - proud - 0.04), floorY + sy, d.at));
    } else {
      const z = zTo - t / 2;
      box("door", dw + 0.24, dh + 0.12, t, d.at, floorY + (dh + 0.12) / 2, z, A.steel, BACK);
      for (const o of [-1, 1]) box("door", dw / 2 - 0.03, dh, t + 0.03, d.at + (o * dw) / 4, floorY + dh / 2, z - 0.015, A.door, BACK);
      signs.push(new BoxGeometry(sw, sh, 0.06).translate(d.at, floorY + sy, zTo - proud - 0.04));
    }
  }

  // ---- the drape across the wall behind the stage: a pipe under the steel and a folded cloth to the floor
  const x0 = -halfW + H.column + 0.1, x1 = halfW - H.column - 0.1, topY = rigY - 0.35, dz = zFrom + H.drape;
  add("drape", new CylinderGeometry(0.04, 0.04, x1 - x0, 8).rotateZ(Math.PI / 2).translate(0, topY + 0.04, dz), A.steel, DARK);
  {
    const cols = Math.ceil((x1 - x0) / (H.fold / 8)), pos: number[] = [], idx: number[] = [];
    for (let i = 0; i <= cols; i++) {
      const x = x0 + ((x1 - x0) * i) / cols, q = (x / H.fold) * Math.PI * 2;
      const z = dz + H.wave * (Math.sin(q) + 0.35 * Math.sin(q * 2.3 + 1.1));
      pos.push(x, topY, z, x, floorY + 0.02, z);
    }
    for (let i = 0; i < cols; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 2, a + 1, a + 3); }
    const g = new BufferGeometry();
    g.setAttribute("position", new Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    add("drape", g, A.drape, DARK);
  }

  const hall = mergeGeometries(geos, false)!, dark = mergeGeometries(darks, false)!;
  const sign = mergeGeometries(signs, false)!, glow = glows.length ? mergeGeometries(glows, false)! : null;
  sign.deleteAttribute("uv");
  return { hall, dark, signs: sign, glow, triangles: (hall.index!.count + dark.index!.count + sign.index!.count + (glow?.index!.count ?? 0)) / 3, parts };
}

/** What the beams stop on in the hall (the owner, 2026-12-07, of the balcony's slab and front: a beam went through
 *  them out of sight, "lets fix those couple of issues"): the balcony's slabs and its fronts, and the stairs up to it,
 *  each the box buildHall made it (`parts`, its parts by name; every one square to the hall), a stair's flight one
 *  piece (a ray that misses the flight skips its steps). The rail on a front is a rod, as a stand's is on the stage
 *  (band-solids.ts ROD): the beams pass it. The rest of the hall stops none: the beams are aimed into the room, and
 *  the walls and the roof hide what passes them. None in the shed. */
export const HALL_SOLIDS = ["balcony", "front", "stair"] as const;
export function hallSolids(parts: Record<string, [number[], number[]][]>): Solids {
  const solids = new Solids(), box = new Box3(), at = new Matrix4();
  let item = 0;
  for (const name of HALL_SOLIDS) {
    const boxes = parts[name] ?? [];
    if (name === "stair") {
      // the flights: a side's steps together
      for (const s of [-1, 1]) {
        const side = boxes.filter(([lo, hi]) => Math.sign(lo[0] + hi[0]) === s);
        for (const [lo, hi] of side) solids.part(item, box.set(new Vector3(...lo), new Vector3(...hi)), at);
        if (side.length) item++;
      }
    } else for (const [lo, hi] of boxes) solids.part(item++, box.set(new Vector3(...lo), new Vector3(...hi)), at);
  }
  return solids;
}
