// The guitars and the amps, rebuilt (the fidelity pass after its pilot, 2026-11-20; the owner: "Yes, guitars and
// amps"). As the kit (src/kit-detail.ts): the same pieces in the same places and sizes as src/stage.ts and
// src/band-rig.ts draw them, so the players' hands, the layout and what a laser stops on are unchanged; what is new
// is how they are made.
//
//   a guitar, a bass   a body cut from an outline with rounded edges (a sunburst painted on a guitar's face, a bass
//                      black), a scratch plate, pickups, a bridge and tailpiece, knobs and a switch; a neck round at
//                      its back under a dark fretboard, the frets where an equal-tempered scale puts them between the
//                      nut and the bridge, their dots, the nut, a head of its own outline with its tuners; the
//                      strings one thin sheet with their lines painted on it (six lines a pixel apart shimmer as
//                      wires; as a picture they are filtered). The same model in a player's hands and on its stand.
//                      Its neck is as long as the players' hands are posed to reach (performer.ts GUITAR.scale): a
//                      real one's, 64.8 cm from the nut to the bridge on a guitar and 86.4 cm on a bass.
//   the amps           a cabinet covered in black, its corners capped, a grille of cloth a speaker's shadow a tile
//                      behind white piping (a bass combo's and a wedge's of steel mesh), handles; a head on top with
//                      its face of cloth, a control panel, its knobs, a pilot light, a strap handle; a combo's
//                      chassis on its top; a mic on a short stand at a guitar cabinet's grille
//   a wedge            its profile cut and rounded, steel mesh on the face it turns to its player, handles and
//                      corners on the back the house sees; a side fill, a box on a tripod
//
// Each piece's finish is a table of colours and pictures (src/prop-materials.ts, src/prop-textures.ts), so another
// finish for another kind of music is another table (the owner's idea for later, 2026-11-20).
// A set's pieces are drawn as one mesh a material; each piece keeps its own small detail, which a shot shows or
// leaves out by where it started (src/prop-geo.ts fineFrom).
import { BoxGeometry, BufferGeometry, CylinderGeometry, Float32BufferAttribute, Group, Mesh, type Material, type Matrix4 } from "three";
import { Parts, frame, local, outline, type V3 } from "./prop-geo";
import { GUITAR } from "./performer";
import type { Gear, GearKind, StageSet } from "./stage";
import { restPiece } from "./set-pieces";

export interface SetDetailMaterials {
  /** a guitar's body (the sunburst), a bass's, the neck's maple, the fretboard, the scratch plate, the strings' sheet, pearl (dots, the nut) */
  burst: Material; bassBody: Material; neck: Material; fretboard: Material; plate: Material; strings: Material; bassStrings: Material; pearl: Material;
  /** a cabinet's covering (`tolex`: the PA's, a wedge's, a stand's foot; `ampCover`: an amp's own, which a finish
   *  colours), its grille cloth with a speaker's shadow, plain cloth, steel mesh, the piping, a control panel, a knob, a pilot light */
  tolex: Material; ampCover: Material; grille: Material; weave: Material; mesh: Material; piping: Material; panel: Material; knob: Material; glow: Material;
  /** the decks' boards and their skirt, the tape at a mark; a keyboard's keys (76, 61, a piano's 88), a small display;
   *  the grand's frame and strings, its brass, the felt behind its keys; satin steel */
  deck: Material; skirt: Material; tape: Material; keys76: Material; keys61: Material; keys88: Material; lcd: Material;
  harp: Material; gold: Material; redfelt: Material; steel: Material;
  /** a keyboard's case, a grand's (its rim, lid, legs and bench), the DJ booth's body: a finish colours them */
  keysCase: Material; grandCase: Material; boothBody: Material;
  /** shared with the kit: the hardware, lacquered black, rubber, a seat's vinyl */
  chrome: Material; black: Material; rubber: Material; vinyl: Material;
}

/** The kinds of the set this draws: every one but the kit, which is src/kit-detail.ts's (the guitars and the amps
 *  here, the rest in src/set-pieces.ts). */
export const DETAIL_KINDS: GearKind[] = ["guitar", "bass-guitar", "combo", "bass-combo", "half-stack", "stack", "bass-rig", "cab-wall", "wedge", "monitor",
  "platform", "riser", "booth-riser", "mic", "boom", "keys", "synth", "grand", "stool", "pa", "subs", "booth"];

// ---- the guitars

/** A guitar's body, anticlockwise from the neck's pocket (x along the neck from the body's middle, y up as it is
 *  played): the upper cutaway and its horn, the upper bout, the waist, the lower bout round the tail, the lower horn. */
const BODY: [number, number][] = [[0.19, 0.028], [0.14, 0.055], [0.215, 0.105], [0.16, 0.15], [0.08, 0.158], [0, 0.132], [-0.1, 0.165], [-0.2, 0.13], [-0.25, 0], [-0.2, -0.13], [-0.1, -0.168], [0, -0.135], [0.09, -0.15], [0.165, -0.115], [0.125, -0.055], [0.19, -0.028]];
const PLATE: [number, number][] = [[0.12, -0.025], [0.11, -0.07], [0.08, -0.122], [-0.02, -0.112], [-0.12, -0.138], [-0.195, -0.08], [-0.17, -0.032], [-0.09, -0.028]];

/** A guitar's (a bass's) measures: the body's outline and the box round it, where the nut and the bridge are along
 *  the neck from the body's middle, the frets between them, the neck's widths. */
export function guitarShape(bass: boolean): { body: [number, number][]; box: [number, number, number, number]; nut: number; bridge: number; heel: number; frets: number[]; strings: number; width: (x: number) => number; spread: [number, number]; thick: number; top: number } {
  const kx = bass ? 1.12 : 1, ky = bass ? 1.1 : 1;
  const body = BODY.map(([x, y]) => [x * kx, y * ky] as [number, number]);
  const nut = GUITAR.joint + GUITAR.scale[bass ? "bass" : "guitar"], bridge = bass ? -0.15 : -0.115, heel = 0.125 * kx;
  const n = bass ? 20 : 22, L = nut - bridge;
  const frets = Array.from({ length: n }, (_, k) => nut - L * (1 - Math.pow(2, -(k + 1) / 12)));
  const wNut = bass ? 0.04 : 0.042, wHeel = bass ? 0.064 : 0.056;
  return {
    body, box: [-0.27 * kx, -0.185 * ky, 0.235 * kx, 0.185 * ky], nut, bridge, heel, frets, strings: bass ? 4 : 6,
    /** the neck's width at a place along it: wider toward the body */
    width: (x: number) => wHeel + ((wNut - wHeel) * (x - heel)) / (nut - heel),
    /** the strings' spread at the bridge and at the nut */
    spread: bass ? [0.058, 0.03] : [0.053, 0.035],
    thick: 0.044, top: 0.036,
  };
}

/** A guitar (a bass) in the frame `f` (the body's middle at its origin, the neck along +x, its face to +z: as
 *  src/band-rig.ts guitarModel). */
export function guitarParts(P: Parts, M: SetDetailMaterials, bass: boolean, f: Matrix4 | null): void {
  const g = guitarShape(bass), F = f ?? frame(), face = g.thick / 2, kx = bass ? 1.12 : 1, ky = bass ? 1.1 : 1;
  const at = (x: number, y: number, z: number) => F.clone().multiply(frame(x, y, z));
  // the body, its picture spread over the box round it; the scratch plate on its face
  P.extrude(bass ? M.bassBody : M.burst, F, outline(g.body), g.thick, { bevel: 0.007, uv: g.box });
  P.extrude(M.plate, at(0, 0, face + 0.0012), outline(PLATE.map(([x, y]) => [x * kx, y * ky] as [number, number])), 0.0024, {});
  // the pickups, the bridge and what holds the strings behind it
  for (const x of bass ? [0, -0.09] : [0.085, -0.055]) {
    P.box(M.black, at(x * kx, 0, face + 0.002), bass ? 0.036 : 0.046, bass ? 0.1 : 0.09, 0.004, { round: 0.0015 });
    P.box(bass ? M.black : M.chrome, at(x * kx, 0, face + 0.008), bass ? 0.028 : 0.038, bass ? 0.092 : 0.07, 0.014, { round: 0.004 });
  }
  const zb = g.top + 0.01;   // the strings' height over the bridge
  if (bass) { P.box(M.chrome, at(g.bridge - 0.012, 0, face + 0.002), 0.055, 0.078, 0.004, { round: 0.001 }); P.box(M.chrome, at(g.bridge, 0, zb - 0.007), 0.014, 0.07, 0.012, { round: 0.003 }); }
  else {
    P.box(M.chrome, at(g.bridge, 0, zb - 0.006), 0.014, 0.082, 0.01, { round: 0.003 });
    for (const s of [-1, 1]) { P.tube(M.chrome, [g.bridge, s * 0.037, face], [g.bridge, s * 0.037, zb - 0.01], 0.004, { f: F, seg: 8, fine: true }); P.tube(M.chrome, [g.bridge - 0.045, s * 0.041, face], [g.bridge - 0.045, s * 0.041, face + 0.012], 0.0045, { f: F, seg: 8, fine: true }); }
    P.tube(M.chrome, [g.bridge - 0.045, -0.045, face + 0.011], [g.bridge - 0.045, 0.045, face + 0.011], 0.0062, { f: F, seg: 10 });
  }
  // the knobs under the strings toward the tail, a switch on the upper bout, the strap's buttons
  for (const [x, y] of bass ? [[-0.11, -0.1], [-0.165, -0.07]] : [[-0.115, -0.085], [-0.165, -0.058], [-0.07, -0.112]]) {
    P.tube(M.knob, [x * kx, y * ky, face + 0.002], [x * kx, y * ky, face + 0.015], 0.0115, { f: F, r2: 0.0095, seg: 14, fine: true });
    P.tube(M.chrome, [x * kx, y * ky, face + 0.015], [x * kx, y * ky, face + 0.0165], 0.007, { f: F, seg: 10, fine: true });
  }
  if (!bass) { P.tube(M.chrome, [0.1, 0.112, face], [0.106, 0.118, face + 0.018], 0.0026, { f: F, seg: 6, fine: true }); P.ball(M.pearl, [0.106, 0.118, face + 0.02], 0.0042, { f: F, fine: true }); }
  P.tube(M.chrome, [g.body[8][0], 0, 0], [g.body[8][0] - 0.012, 0, 0], 0.005, { f: F, seg: 8, fine: true });
  P.tube(M.chrome, [g.body[2][0] - 0.012, g.body[2][1] - 0.006, 0], [g.body[2][0], g.body[2][1] + 0.004, 0], 0.005, { f: F, seg: 8, fine: true });

  // the neck: round at its back, wider toward the body; the fretboard on it
  const len = g.nut - g.heel, mid = (g.nut + g.heel) / 2;
  const back = new CylinderGeometry(1, 1, len, 12, 6, true, Math.PI / 2, Math.PI).rotateZ(-Math.PI / 2);
  const board = new BoxGeometry(len, 1, 0.006, 8, 1, 1);
  for (const [geo, zOf] of [[back, (z: number) => g.top - 0.006 + z * 0.022], [board, (z: number) => g.top - 0.003 + z]] as [BufferGeometry, (z: number) => number][]) {
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) { const x = pos.getX(i) + mid; pos.setXYZ(i, x, pos.getY(i) * (geo === back ? g.width(x) / 2 : g.width(x)), zOf(pos.getZ(i))); }
    geo.computeVertexNormals();
  }
  P.add(M.neck, back, F);
  P.add(M.fretboard, board, F);
  // the frets and their dots, the nut
  const dots = bass ? [3, 5, 7, 9, 12, 15, 17, 19] : [3, 5, 7, 9, 12, 15, 17, 19, 21];
  g.frets.forEach((x, k) => {
    if (x < g.heel + 0.004) return;
    P.box(M.chrome, at(x, 0, g.top + 0.0007), 0.0024, g.width(x) + 0.0008, 0.0016, { fine: true });
    if (!dots.includes(k + 1)) return;
    const from = k === 0 ? g.nut : g.frets[k - 1], c = (x + from) / 2;
    for (const y of k + 1 === 12 ? [-0.011, 0.011] : [0]) P.tube(M.pearl, [c, y, g.top - 0.0004], [c, y, g.top + 0.0005], 0.0036, { f: F, seg: 10, fine: true });
  });
  P.box(M.pearl, at(g.nut + 0.0025, 0, g.top + 0.0012), 0.005, g.width(g.nut) + 0.001, 0.0056, {});
  // the head, its own outline, and its tuners: a post through its face, a button out past its edge
  const hw = bass ? 0.05 : 0.04, hl = bass ? 0.23 : 0.185, n0 = g.width(g.nut) / 2;
  const head: [number, number][] = [[0, -n0], [0.03, -hw * 0.9], [hl * 0.5, -hw], [hl * 0.82, -hw * 0.9], [hl, -hw * 0.38], [hl, hw * 0.38], [hl * 0.82, hw * 0.9], [hl * 0.5, hw], [0.03, hw * 0.9], [0, n0]];
  P.extrude(M.neck, at(g.nut, 0, g.top - 0.016), outline(head), 0.014, { bevel: 0.003 });
  const pegs = bass ? [0.07, 0.155] : [0.048, 0.092, 0.136], pr = bass ? 0.007 : 0.0036;
  for (const dx of pegs) for (const s of [-1, 1]) {
    const x = g.nut + dx, y = s * hw * 0.58;
    P.tube(M.chrome, [x, y, g.top - 0.009], [x, y, g.top + 0.006], pr, { f: F, seg: 8, fine: true });
    P.tube(M.chrome, [x, s * hw * 0.8, g.top - 0.016], [x, s * (hw + 0.012), g.top - 0.016], 0.0028, { f: F, seg: 6, fine: true });
    P.box(M.chrome, at(x, s * (hw + (bass ? 0.026 : 0.017)), g.top - 0.016), bass ? 0.03 : 0.018, bass ? 0.028 : 0.013, bass ? 0.005 : 0.008, { round: 0.002, fine: true });
  }
  // the strings: one thin sheet from the bridge to the nut, their lines painted along it
  const [sb, sn] = g.spread, zn = g.top + 0.0035;
  const sheet = new BufferGeometry();
  sheet.setAttribute("position", new Float32BufferAttribute([g.bridge, -sb / 2 - 0.003, zb, g.nut, -sn / 2 - 0.003, zn, g.nut, sn / 2 + 0.003, zn, g.bridge, -sb / 2 - 0.003, zb, g.nut, sn / 2 + 0.003, zn, g.bridge, sb / 2 + 0.003, zb], 3));
  sheet.setAttribute("uv", new Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1], 2));
  sheet.computeVertexNormals();
  P.add(bass ? M.bassStrings : M.strings, sheet, F, true);
}

/** A guitar (a bass) to hold: a mesh a material, its small detail in a group of its own. `matrixAutoUpdate` is off:
 *  whoever holds it writes its matrix (src/band-rig.ts). */
export function guitarDetail(M: SetDetailMaterials, bass: boolean): Group & { userData: { fine: Group; triangles: number } } {
  const P = new Parts();
  guitarParts(P, M, bass, null);
  const tris = P.triangles.coarse + P.triangles.fine, built = P.build(bass ? "bass" : "guitar");
  const g = new Group();
  g.add(built.coarse, built.fine);
  g.userData.fine = built.fine; g.userData.triangles = tris;
  g.matrixAutoUpdate = false;
  return g as Group & { userData: { fine: Group; triangles: number } };
}

/** How a guitar leans on its stand: the body's middle this high over the stand's foot, tipped back this far. */
export const STAND = { up: 0.37, lean: 0.22 };

// ---- the cabinets

interface CabOpts { /** an amp's cabinet: in the amp's own covering (a finish's); a PA's, a sub's and a side fill's are not */ amp?: boolean; x?: number; y?: number; z?: number; /** speakers across and up (a tile of the grille's picture each) */ tiles: [number, number]; grille?: "cloth" | "mesh"; handles?: "sides" | "top" | "none"; piping?: boolean; /** the grille's margins: sides, top, bottom */ margin?: [number, number, number] }

export function cab(P: Parts, M: SetDetailMaterials, f: Matrix4, w: number, h: number, d: number, o: CabOpts): void {
  const c = f.clone().multiply(frame(o.x ?? 0, (o.y ?? 0) + h / 2, o.z ?? 0));
  P.box(o.amp ? M.ampCover : M.tolex, c, w, h, d, { round: 0.012 });
  const [ms, mt, mb] = o.margin ?? [0.045, 0.045, 0.045], gw = w - 2 * ms, gh = h - mt - mb, gy = (mb - mt) / 2;
  // the grille: a panel a hair proud of the front, its picture tiled a speaker a tile (a mesh by its own size)
  const grille = new BoxGeometry(gw, gh, 0.006), uv = grille.attributes.uv;
  const tiles = o.grille === "mesh" ? [gw / 0.1, gh / 0.1] : o.tiles;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * tiles[0], uv.getY(i) * tiles[1]);
  P.add(o.grille === "mesh" ? M.mesh : M.grille, grille, c.clone().multiply(frame(0, gy, d / 2 + 0.001)));
  if (o.piping !== false) {
    for (const s of [-1, 1]) {
      P.box(M.piping, c.clone().multiply(frame(0, gy + s * (gh / 2 + 0.002), d / 2 + 0.003)), gw + 0.009, 0.005, 0.007, { round: 0.002, fine: true });
      P.box(M.piping, c.clone().multiply(frame(s * (gw / 2 + 0.002), gy, d / 2 + 0.003)), 0.005, gh + 0.009, 0.007, { round: 0.002, fine: true });
    }
  }
  // the corners' caps, a hair proud of the covering
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) P.box(M.chrome, c.clone().multiply(frame(sx * (w / 2 - 0.016), sy * (h / 2 - 0.016), sz * (d / 2 - 0.016))), 0.036, 0.036, 0.036, { round: 0.012, fine: true });
  if (o.handles === "sides") for (const s of [-1, 1]) {
    P.box(M.black, c.clone().multiply(frame(s * (w / 2 + 0.001), h * 0.14, 0)), 0.006, 0.1, 0.17, { round: 0.002 });
    P.tube(M.chrome, [s * (w / 2 + 0.013), h * 0.14, -0.055], [s * (w / 2 + 0.013), h * 0.14, 0.055], 0.0065, { f: c, seg: 8, fine: true });
    for (const z of [-0.055, 0.055]) P.tube(M.chrome, [s * (w / 2 + 0.003), h * 0.14, z], [s * (w / 2 + 0.013), h * 0.14, z], 0.005, { f: c, seg: 6, fine: true });
  }
  if (o.handles === "top") strap(P, M, c, h / 2, 0);
}
/** A strap handle on a top: the strap between two caps. */
function strap(P: Parts, M: SetDetailMaterials, c: Matrix4, top: number, z: number): void {
  P.box(M.black, c.clone().multiply(frame(0, top + 0.016, z)), 0.2, 0.009, 0.03, { round: 0.004 });
  for (const s of [-1, 1]) P.box(M.chrome, c.clone().multiply(frame(s * 0.105, top + 0.009, z)), 0.026, 0.02, 0.036, { round: 0.005, fine: true });
}
/** A row of knobs along a panel, a pilot light at its end, two switches beside it; `up`: on a top, pointing up. */
function controls(P: Parts, M: SetDetailMaterials, c: Matrix4, w: number, n: number, y: number, z: number, up = false): void {
  const tip = (x: number, out: number): V3 => (up ? [x, y + out, z] : [x, y, z + out]);
  const span = w - 0.2;
  for (let k = 0; k < n; k++) { const x = -span / 2 + (span * k) / Math.max(1, n - 1) - 0.03; P.tube(M.knob, tip(x, 0), tip(x, 0.016), 0.0115, { f: c, r2: 0.0095, seg: 12, fine: true }); P.tube(M.chrome, tip(x, 0.016), tip(x, 0.0175), 0.0065, { f: c, seg: 10, fine: true }); }
  P.ball(M.glow, tip(w / 2 - 0.06, 0.006), 0.0075, { f: c, fine: true });
  for (const dx of [0.1, 0.13]) P.tube(M.chrome, tip(w / 2 - dx, 0), tip(w / 2 - dx, 0.014), 0.003, { f: c, seg: 6, fine: true });
}
/** An amp's head: its box, a face of cloth with a plate on it, the control panel under it, a strap handle. */
function head(P: Parts, M: SetDetailMaterials, f: Matrix4, w: number, h: number, d: number, y: number, z: number, knobs: number): void {
  const c = f.clone().multiply(frame(0, y + h / 2, z));
  P.box(M.ampCover, c, w, h, d, { round: 0.012 });
  const fw = w - 0.09, ph = 0.056, fh = h - 0.09 - ph;
  P.box(M.weave, c.clone().multiply(frame(0, h / 2 - 0.04 - fh / 2, d / 2 + 0.001)), fw, fh, 0.006, {});
  const panel = new BoxGeometry(fw, ph, 0.006), uv = panel.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * (fw / 0.24));
  P.add(M.panel, panel, c.clone().multiply(frame(0, -h / 2 + 0.042 + ph / 2 - 0.004, d / 2 + 0.001)));
  for (const s of [-1, 1]) P.box(M.piping, c.clone().multiply(frame(0, h / 2 - 0.04 - fh / 2 + s * (fh / 2 + 0.002), d / 2 + 0.003)), fw + 0.008, 0.005, 0.007, { round: 0.002, fine: true });
  P.box(M.chrome, c.clone().multiply(frame(-fw / 2 + 0.085, h / 2 - 0.04 - fh / 2, d / 2 + 0.005)), 0.1, 0.022, 0.003, { round: 0.001, fine: true });
  controls(P, M, c, fw, knobs, -h / 2 + 0.042 + ph / 2 - 0.004, d / 2 + 0.004);
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) P.box(M.chrome, c.clone().multiply(frame(sx * (w / 2 - 0.016), sy * (h / 2 - 0.016), sz * (d / 2 - 0.016))), 0.036, 0.036, 0.036, { round: 0.012, fine: true });
  strap(P, M, c, h / 2, 0);
}
/** A mic on a short stand at a cabinet's grille, off its middle. */
function cabMic(P: Parts, M: SetDetailMaterials, f: Matrix4, x: number, y: number, front: number): void {
  const foot: V3 = [x + 0.16, 0, front + 0.24], top: V3 = [foot[0], y - 0.04, foot[2]], back: V3 = [x + 0.02, y, front + 0.15];
  P.tube(M.rubber, [foot[0], 0, foot[2]], [foot[0], 0.014, foot[2]], 0.075, { f, seg: 18 });
  P.tube(M.chrome, foot, top, 0.007, { f, seg: 8 });
  P.tube(M.chrome, top, back, 0.0055, { f, seg: 8 });
  P.ball(M.chrome, top, 0.011, { f });
  P.tube(M.black, back, [x, y, front + 0.03], 0.017, { f, r2: 0.014, seg: 10 });
  P.tube(M.chrome, [x, y, front + 0.03], [x, y, front + 0.012], 0.015, { f, r2: 0.017, seg: 10, fine: true });
}
/** A stand's three legs under a tube. */
export function tripod(P: Parts, M: SetDetailMaterials, f: Matrix4, hub: number, R: number): void {
  for (const deg of [90, 210, 330]) {
    const a = (deg * Math.PI) / 180, foot: V3 = [Math.cos(a) * R, 0.014, Math.sin(a) * R];
    P.tube(M.chrome, [Math.cos(a) * 0.016, hub, Math.sin(a) * 0.016], foot, 0.006, { f, seg: 6 });
    P.tube(M.chrome, [Math.cos(a) * 0.014, hub * 0.42, Math.sin(a) * 0.014], [foot[0] * 0.55, hub * 0.45 + 0.008, foot[2] * 0.55], 0.004, { f, seg: 6 });
    P.ball(M.rubber, foot, 0.016, { f, squash: 0.8 });
  }
  P.tube(M.chrome, [0, hub - 0.025, 0], [0, hub + 0.025, 0], 0.02, { f, seg: 12 });
}

/** Each kind's height (for the middle a shot's distance is taken to). */
const HEIGHT: Partial<Record<GearKind, number>> = { guitar: 1.08, "bass-guitar": 1.29, combo: 0.53, "bass-combo": 0.75, "half-stack": 1.03, stack: 1.79, "bass-rig": 1.5, "cab-wall": 2.28, wedge: 0.34, monitor: 1.55,
  mic: 1.5, boom: 1.4, keys: 1.0, synth: 1.2, grand: 1.6, stool: 0.7, pa: 18, subs: 1.2, booth: 1.1 };

/** One piece of the set, into `P`. */
function piece(P: Parts, M: SetDetailMaterials, g: Gear, wall: { across: number }, set: StageSet): void {
  const f = frame(g.at[0], g.at[1], g.at[2], g.yaw);
  switch (g.kind) {
    case "guitar": case "bass-guitar": {
      // on an A-frame stand: three legs to an apex with a pad the body leans on, two arms the body sits on
      const apex: V3 = [0, 0.62, -0.095];
      for (const foot of [[-0.17, 0.012, 0.14], [0.17, 0.012, 0.14], [0, 0.012, -0.27]] as V3[]) { P.tube(M.chrome, foot, apex, 0.008, { f, seg: 8 }); P.ball(M.rubber, foot, 0.014, { f, squash: 0.8 }); }
      P.box(M.rubber, f.clone().multiply(frame(apex[0], apex[1] - 0.01, apex[2] + 0.012, 0, -STAND.lean)), 0.07, 0.05, 0.012, { round: 0.004 });
      for (const s of [-1, 1]) { P.rod(M.chrome, [[s * 0.1, 0.17, -0.02], [s * 0.09, 0.112, 0.0], [s * 0.09, 0.105, 0.12], [s * 0.09, 0.135, 0.135]], 0.006, { f, seg: 8 }); P.tube(M.rubber, [s * 0.09, 0.107, 0.02], [s * 0.09, 0.105, 0.115], 0.009, { f, seg: 8 }); }
      guitarParts(P, M, g.kind === "bass-guitar", f.clone().multiply(frame(0, STAND.up + (g.kind === "bass-guitar" ? 0.03 : 0), 0.005, 0, -STAND.lean, Math.PI / 2)));
      break;
    }
    case "combo": {
      cab(P, M, f, 0.62, 0.5, 0.28, { amp: true, tiles: [2, 1], handles: "none" });
      // its chassis on the top, the controls along its front
      const c = f.clone().multiply(frame(0, 0.5, 0));
      P.box(M.black, c.clone().multiply(frame(0, 0.015, 0)), 0.5, 0.03, 0.2, { round: 0.004 });
      const panel = new BoxGeometry(0.48, 0.024, 0.004), uv = panel.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * 2);
      P.add(M.panel, panel, c.clone().multiply(frame(0, 0.015, 0.101)));
      controls(P, M, c, 0.48, 6, 0.015, 0.103);
      cabMic(P, M, f, -0.14, 0.26, 0.14);
      break;
    }
    case "bass-combo": {
      cab(P, M, f, 0.6, 0.75, 0.45, { amp: true, tiles: [1, 1], grille: "mesh", handles: "top", piping: false, margin: [0.04, 0.12, 0.04] });
      const c = f.clone().multiply(frame(0, 0.75, 0));
      const panel = new BoxGeometry(0.5, 0.052, 0.005), uv = panel.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * 2);
      P.add(M.panel, panel, c.clone().multiply(frame(0, -0.065, 0.226)));
      controls(P, M, c, 0.5, 5, -0.065, 0.229);
      break;
    }
    case "half-stack": case "stack": {
      const n = g.kind === "stack" ? 2 : 1;
      for (let k = 0; k < n; k++) cab(P, M, f, 0.76, 0.76, 0.36, { amp: true, y: k * 0.76, tiles: [2, 2], handles: "sides" });
      head(P, M, f, 0.75, 0.27, 0.26, n * 0.76, -0.04, 8);
      cabMic(P, M, f, -0.19, 0.57, 0.18);
      break;
    }
    case "bass-rig":
      cab(P, M, f, 0.6, 1.3, 0.45, { amp: true, tiles: [2, 4], handles: "sides" });
      head(P, M, f, 0.6, 0.2, 0.36, 1.3, -0.04, 6);
      break;
    case "cab-wall":
      for (let i = 0; i < wall.across; i++) for (let j = 0; j < (g.n ?? 3); j++) cab(P, M, f, 0.76, 0.76, 0.36, { amp: true, x: (i - (wall.across - 1) / 2) * 0.76, y: j * 0.76, tiles: [2, 2], handles: "none" });
      break;
    case "wedge": {
      // its profile (the low back edge toward its player, the tall face toward the house), rounded; steel mesh on the
      // slope it turns to its player; a handle and the corners on the back the house sees
      const prof: [number, number][] = [[-0.24, 0], [0.24, 0], [0.24, 0.33], [0.2, 0.34], [-0.24, 0.13]];
      // (the outline's x is the wedge's z and its y the wedge's y: turned a quarter about y, its depth across)
      P.extrude(M.tolex, f.clone().multiply(frame(0, 0, 0, -Math.PI / 2)), outline(prof, true), 0.62, { bevel: 0.01 });
      const slope = Math.atan2(0.21, 0.44), len = Math.hypot(0.44, 0.21);
      const mesh = new BoxGeometry(0.54, 0.006, len - 0.07), uv = mesh.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 5.4, uv.getY(i) * (len - 0.07) * 10);
      P.add(M.mesh, mesh, f.clone().multiply(frame(0, 0.236, -0.02, 0, -slope)));
      for (const s of [-1, 1]) { P.box(M.black, f.clone().multiply(frame(s * 0.311, 0.14, 0.06)), 0.006, 0.09, 0.15, { round: 0.002 }); P.tube(M.chrome, [s * 0.322, 0.14, 0.015], [s * 0.322, 0.14, 0.105], 0.006, { f, seg: 8, fine: true }); }
      for (const sx of [-1, 1]) for (const [y, z] of [[0.018, 0.224], [0.312, 0.224], [0.018, -0.224]]) P.box(M.chrome, f.clone().multiply(frame(sx * 0.296, y, z)), 0.034, 0.034, 0.034, { round: 0.011, fine: true });
      P.box(M.chrome, f.clone().multiply(frame(0.2, 0.06, 0.241)), 0.09, 0.05, 0.003, { round: 0.001, fine: true });
      break;
    }
    case "monitor": {
      // a side fill: a small box on a tripod, steel mesh on its face
      tripod(P, M, f, 0.42, 0.3);
      P.tube(M.chrome, [0, 0.06, 0], [0, 0.72, 0], 0.016, { f, seg: 12 });
      P.tube(M.chrome, [0, 0.72, 0], [0, 1.1, 0], 0.0125, { f, seg: 12 });
      P.tube(M.chrome, [0, 0.7, 0], [0, 0.74, 0], 0.022, { f, seg: 12 });
      cab(P, M, f, 0.32, 0.45, 0.3, { y: 1.1, tiles: [1, 1], grille: "mesh", handles: "none", piping: false, margin: [0.03, 0.03, 0.03] });
      break;
    }
    default: restPiece(P, M, g, set); break;
  }
}

/** The set's rebuilt pieces (`kinds`: which of DETAIL_KINDS; all without): one mesh a material for them all, and
 *  each piece's small detail in a group of its own with the piece's middle, for a shot to show or leave out. */
export function buildSetDetail(set: StageSet, M: SetDetailMaterials, opts: { kinds?: GearKind[]; across?: number } = {}): { group: Group; pieces: { kind: GearKind; at: V3; fine: Group }[]; triangles: { coarse: number; fine: number } } {
  const kinds = opts.kinds ?? DETAIL_KINDS, all = new Parts(), group = new Group(), pieces: { kind: GearKind; at: V3; fine: Group }[] = [];
  let fine = 0;
  group.name = "set-detail";
  for (const g of set.items) {
    if (!kinds.includes(g.kind) || !DETAIL_KINDS.includes(g.kind)) continue;
    const P = new Parts(all);
    piece(P, M, g, { across: opts.across ?? 4 }, set);
    fine += P.triangles.fine;
    const built = P.build(g.kind);
    group.add(built.fine);
    // (a deck's middle is its top: what stands on it is seen from above it)
    pieces.push({ kind: g.kind, at: local(frame(g.at[0], g.at[1], g.at[2], g.yaw), 0, g.size ? g.size[1] : (HEIGHT[g.kind] ?? 1) / 2, 0), fine: built.fine });
  }
  const coarse = all.triangles.coarse;
  group.add(all.build("set-detail-coarse").coarse);
  return { group, pieces, triangles: { coarse, fine } };
}

/** The meshes of a group (a test's count). */
export const meshCount = (g: Group): number => { let n = 0; g.traverse((o) => { if ((o as Mesh).isMesh) n++; }); return n; };
