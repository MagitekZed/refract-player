// The band's stage set (the owner's stage spec, 2026-11-15/16; planner/src/rules/band.ts says who plays): a small
// platform for the band, the drums on a second one on fast and frantic songs, each player's gear at their mark, the
// backline by the song's class, a raised DJ booth on an electronic song. The owner: "you've got the idea for gear
// perfectly" (my proposal: a piano, a mic and wedges for still songs; combo amps and a small kit for slow; a full
// backline for mid; stacks and flown speaker arrays for fast and frantic, walls of cabinets on frantic), "lets give
// them a small platform, with the drums on a second one on fast and frantic songs", "yeah, raised up DJ booth", and
// "lets just do the show's light to start": everything here is lit by the rig's own beams, nothing else.
//
// `stageSet(band)` is the layout (pure: where each piece stands, and each player's mark for the performers to come);
// `buildStage(set, mats)` draws it as a few merged meshes, one a material. Stage frame as the house's: metres, +x the
// audience's right, +z toward the house, the floor at y 0, the apron at z 2, the LED wall at z -12; players face +z.
// Clear of the rig: the deck's laser bar and floor lasers stand along the front (z 0.3 and 1.5), the deck-floor spots
// at the wall's foot (z -10.8), the towers on the portal's legs (x +-13.5).
import { BoxGeometry, CylinderGeometry, BufferGeometry, Float32BufferAttribute, Group, Matrix4, Mesh, MeshBasicMaterial, Quaternion, Shape, ExtrudeGeometry, Vector3, Euler, type Material } from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { buildKit, type KitMaterials } from "./kit-model";
import { Solids } from "./band-solids";
import type { Band, Role } from "../../planner/src/rules/band.ts";

export type { Band, Role };
type V3 = [number, number, number];

export const SET = {
  /** the band's platform (its top, half its width, its depth); a still song's is smaller */
  platform: { top: 0.5, band: { halfX: 6.8, z: [-7.8, -1.6] as [number, number] }, still: { halfX: 3.6, z: [-6.8, -2.0] as [number, number] } },
  /** the drums' riser on fast and frantic songs, upstage of the platform and over its back */
  riser: { top: 1.1, halfX: 1.9, z: [-9.4, -6.2] as [number, number] },
  /** the DJ booth's riser on an electronic song */
  booth: { top: 1.0, halfX: 2.4, z: [-7.2, -4.0] as [number, number] },
  /** the players' marks (x, z) on the band platform: the singer front and centre, guitar and bass either side, keys
   *  back left, a synth back right, the drums at the back */
  marks: { vocals: [0, -2.7], guitar: [-3.4, -3.5], bass: [3.4, -3.5], keys: [-5.5, -4.7], piano: [-4.5, -5.3], synth: [5.5, -4.7], drums: [0, -6.7], dj: [0, -5.9] } as Record<Role, [number, number]>,
  /** a keyboard with no guitarist before it: forward, in the guitarist's place, across from the bassist (the owner,
   *  2026-11-20: "when there's a piano/singer in combinations with other instruments, we should review the
   *  positioning"; behind a guitarist it keeps the back corner) */
  forward: { keys: [-3.6, -3.9], piano: [-3.8, -4.1] } as Partial<Record<Role, [number, number]>>,
  /** a still song's one player, the kit behind them */
  still: { at: [0, -3.4] as [number, number], drums: [0, -5.9] as [number, number] },
  /** a still song's grand with a kit: side by side, each its x, z and turn. The grand the house's left and forward,
   *  turned a little so its singer faces the house; the kit the house's right and further back, turned a little to
   *  the pianist. (The kit stood behind the grand, on its lid's far side from the house and its rug under the
   *  piano's legs: the owner's "as seen here with the piano and drums on A Way Away") */
  duo: { grand: [-1.2, -3.5, -0.2] as V3, kit: [2.0, -5.6, -0.2] as V3 },
  /** the amps behind the guitar and the bass, `ampX` of their mark's x, at `ampZ` */
  ampX: 0.8, ampZ: -6.9,
  /** the flown PA (fast, frantic): a line array each side outside the portal, `boxes` deep */
  pa: { x: 16.2, z: 0.6, top: 10.6, boxes: { fast: 10, frantic: 12 } as Record<string, number> },
  /** the subs on the floor at the stage's sides (fast, frantic): stacks of `subs` */
  subs: { x: 12.4, z: -1.7, high: { fast: 2, frantic: 3 } as Record<string, number> },
  /** frantic's walls of cabinets either side of the platform: `across` by `up` 4x12 cabinets */
  wall: { x: 7.3, z: -7.4, across: 4, up: 3 },
};

/** Where a singing player's mic's tip is, in the player's own frame (their mark, facing +z): before the mouth and clear
 *  of the head at the most the player leans into it (src/performer.ts's poses: a standing singer, a pianist on the
 *  bench, a singer-guitarist on a stool, a singer at a keyboard; the head's centre stays 15 cm and more from it), and,
 *  for a player who does not sing, before the instrument. The owner: "the singer's microphone is too high and clips
 *  into his forehead"; "for the piano, the mic is behind the head". */
/** A singer's mic stand stands this far before them (their mark's +z). */
export const MIC_STAND = 0.4;
export const MIC: Record<"stand" | "bench" | "stool" | "keys" | "instrument", V3> = { stand: [0, 1.54, 0.37], bench: [0.07, 1.17, 0.33], stool: [0, 1.36, 0.24], keys: [0.08, 1.54, 0.36], instrument: [-0.1, 0.96, 0.45] };

export type GearKind = "platform" | "riser" | "booth-riser" | "wedge" | "mic" | "boom" | "guitar" | "bass-guitar" | "combo" | "bass-combo" | "half-stack" | "stack" | "bass-rig" | "keys" | "synth" | "grand" | "stool" | "kit" | "booth" | "monitor" | "pa" | "subs" | "cab-wall";
/** A piece of the set: what, where (its foot; a platform's centre on the floor), turned `yaw` radians about y, and
 *  its footprint (width along its own x, depth along its own z) for the layout's checks; `size` for the boxes. */
export interface Gear { kind: GearKind; at: V3; yaw: number; foot: [number, number]; /** the footprint's middle in the piece's own frame (x, z), where that is not its foot */ footAt?: [number, number]; size?: V3; n?: number; player?: Role; aim?: V3; bare?: boolean }

/** A mic stand's or a boom's parts in its own frame (its foot at the origin) from its tip `aim`: the clip on the
 *  stand's top, the mic's back (`end`) and its head (`tip`). The band's singer carries the mic from the clip
 *  (performer.ts CROWD), so the two read it from here. */
export function micParts(aim: V3, kind: "mic" | "boom"): { top: V3; end: V3; tip: V3 } {
  const top: V3 = [0, Math.max(0.7, aim[1] - (kind === "mic" ? 0.12 : 0.22)), 0];
  const back = [top[0] - aim[0], top[1] - aim[1], top[2] - aim[2]], l = Math.hypot(back[0], back[1], back[2]) || 1;
  const d = back.map((x) => x / l), body = Math.min(0.15, l - 0.02);
  return { top, end: [aim[0] + d[0] * body, aim[1] + d[1] * body, aim[2] + d[2] * body], tip: aim };
}
export interface StageSet { items: Gear[]; marks: Partial<Record<Role, { at: V3; yaw: number }>>; band: Band }

/** A guitar's and a bass's neck: from the body's joint to the nut (metres). One number for every guitar drawn and
 *  every hand posed on one (src/performer.ts GUITAR.scale is this): with the bridge where the rebuilt guitars have it
 *  (src/set-detail.ts), 64.8 cm from the nut to the bridge on a guitar and 86.4 cm on a bass, a real instrument's.
 *  It was 0.62 and 0.86 until 2026-11-20 (91 cm and 119 cm), and the stood guitars here had those written in. */
export const NECK_LENGTH: Record<"guitar" | "bass", number> = { guitar: 0.353, bass: 0.534 };

/** Footprints (width, depth) of the gear that stands on a deck. */
const FOOT: Partial<Record<GearKind, [number, number]>> = {
  wedge: [0.62, 0.48], mic: [0.3, 0.3], boom: [0.3, 0.3], guitar: [0.45, 0.4], "bass-guitar": [0.45, 0.4], combo: [0.62, 0.3], "bass-combo": [0.6, 0.45],
  "half-stack": [0.76, 0.36], stack: [0.76, 0.36], "bass-rig": [0.6, 0.45], keys: [1.3, 0.5], synth: [1.3, 0.6], grand: [2.0, 1.5], stool: [0.4, 0.4],
  kit: [2.4, 2.04], booth: [2.4, 0.8], monitor: [0.32, 0.32], subs: [1.2, 0.8],
};
/** A footprint that does not lie about its piece's foot: a kit's foot is the drummer's throne, and its footprint its
 *  rug (src/kit-detail.ts RUG), the drums before the drummer. (It was 1.9 by 1.5 about the throne: the drums' own
 *  front stood outside it, and the layout's checks passed a grand standing on the rug.) */
const FOOT_AT: Partial<Record<GearKind, [number, number]>> = { kit: [0, 0.4] };
/** A grand's bench in the grand's own frame: where along its x (the pianist's mark), and its width and depth there
 *  (outside the grand's footprint: the pianist sits on it). */
export const BENCH = { x: -1.55, foot: [0.38, 0.75] as [number, number] };

/** The set for a band. */
export function stageSet(band: Band): StageSet {
  const items: Gear[] = [];
  const marks: StageSet["marks"] = {};
  const cls = band.layout;
  const put = (kind: GearKind, x: number, y: number, z: number, yaw = 0, extra: Partial<Gear> = {}) => items.push({ kind, at: [x, y, z], yaw, foot: FOOT[kind] ?? [0, 0], ...(FOOT_AT[kind] ? { footAt: FOOT_AT[kind] } : {}), ...extra });
  const has = (r: Role) => band.members.some((m) => m.role === r);
  /** a point in a piece's own frame (lx along its x, lz along its z), on the deck */
  const local = (g: Gear, lx: number, lz: number): V3 => [g.at[0] + lx * Math.cos(g.yaw) + lz * Math.sin(g.yaw), g.at[1], g.at[2] - lx * Math.sin(g.yaw) + lz * Math.cos(g.yaw)];
  const last = () => items[items.length - 1];
  /** a point in a player's frame (MIC), on the stage */
  const fromMark = (mark: { at: V3; yaw: number }, q: V3): V3 => [mark.at[0] + q[0] * Math.cos(mark.yaw) + q[2] * Math.sin(mark.yaw), mark.at[1] + q[1], mark.at[2] - q[0] * Math.sin(mark.yaw) + q[2] * Math.cos(mark.yaw)];
  /** a mic stand or a boom whose foot is at (x, z) on the deck at `y`, its tip at `tip` */
  const mic = (kind: "mic" | "boom", x: number, y: number, z: number, tip: V3) => put(kind, x, y, z, 0, { aim: [tip[0] - x, tip[1] - y, tip[2] - z] });
  const pa = cls === "fast" || cls === "frantic";
  // the small platform: a still song's one player (the planner's still band), with the kit if there are drums; a
  // bigger line-up on a still song gets the band's platform
  const small = cls === "still" && band.members.filter((m) => m.role !== "drums").length <= 1;

  if (band.electronic) {
    const b = SET.booth, top = b.top, [dx, dz] = SET.marks.dj;
    put("booth-riser", 0, 0, (b.z[0] + b.z[1]) / 2, 0, { size: [b.halfX * 2, top, b.z[1] - b.z[0]] });
    // the table close enough for the DJ's hands on the decks
    put("booth", 0, top, dz + 0.62);
    for (const s of [-1, 1]) put("monitor", s * 1.95, top, dz + 0.9, -s * 2.0);
    marks.dj = { at: [dx, top, dz], yaw: 0 };
  } else if (small) {
    const p = SET.platform, top = p.top, [z0, z1] = p.still.z, [x, z] = SET.still.at;
    put("platform", 0, 0, (z0 + z1) / 2, 0, { size: [p.still.halfX * 2, top, z1 - z0] });
    const one = band.members.find((m) => m.role !== "drums");
    // a grand and a kit stand side by side (SET.duo); any other player has the kit behind them
    const duo = one?.role === "piano" && has("drums");
    if (one?.role === "piano") {
      // the singer at a grand, side-on to the house: its keyboard at the left end, the lid open toward the house
      const [gx, gz, turn] = duo ? SET.duo.grand : [x + 0.3, z - 0.5, 0];
      put("grand", gx, top, gz, turn);
      const grand = last();
      marks.piano = { at: local(grand, BENCH.x, 0), yaw: grand.yaw + Math.PI / 2 };
      // the boom from the house's side of the pianist (their right), its mic before the mouth
      const q: V3 = one.sings ? MIC.bench : [0.33, 0.95, 0.3];
      const tip = fromMark(marks.piano, q), foot = fromMark(marks.piano, [q[0] - 0.85, 0, q[2]]);
      mic("boom", foot[0], top, foot[2], tip);
    } else if (one && one.role !== "vocals") {
      const role = one.role;
      if (role === "synth") put("keys", x, top, z + 0.3);
      else { put("stool", x, top, z); put(role === "bass" ? "bass-guitar" : "guitar", x + 0.75, top, z - 0.15, -0.3); }
      marks[role] = { at: [x, top, z + (role === "synth" ? -0.25 : 0)], yaw: 0 };
      // a boom to a seated player's mouth (a singer's; else the instrument's) from before them, or beside a keyboard player
      if (role === "synth") { if (one.sings) mic("boom", x + 0.85, top, z - 0.25, fromMark(marks[role]!, MIC.keys)); }
      else mic("boom", x, top, z + 0.7, fromMark(marks[role]!, one.sings ? MIC.stool : MIC.instrument));
      put("wedge", x, top, z1 - 0.3);
    } else if (one) {
      marks.vocals = { at: [x, top, z], yaw: 0 };
      mic("mic", x, top, z + MIC_STAND, fromMark(marks.vocals, MIC.stand)); put("wedge", x, top, z1 - 0.3);
    }
    if (has("drums")) { const [kx, kz, turn] = duo ? SET.duo.kit : [...SET.still.drums, 0]; put("kit", kx, top, kz, turn); marks.drums = { at: [kx, top, kz], yaw: turn }; }
  } else {
    const p = SET.platform, top = p.top, [z0, z1] = p.band.z;
    put("platform", 0, 0, (z0 + z1) / 2, 0, { size: [p.band.halfX * 2, top, z1 - z0] });
    if (band.riser) { const r = SET.riser; put("riser", 0, 0, (r.z[0] + r.z[1]) / 2, 0, { size: [r.halfX * 2, r.top, r.z[1] - r.z[0]] }); }
    for (const m of band.members) {
      // (a keyboard with no guitarist before it stands forward, in the guitarist's place)
      const [x, z] = (!has("guitar") && SET.forward[m.role]) || SET.marks[m.role];
      switch (m.role) {
        case "vocals": mic("mic", x, top, z + MIC_STAND, fromMark({ at: [x, top, z], yaw: 0 }, MIC.stand)); put("wedge", x, top, z1 - 0.3); break;
        case "guitar": case "bass": {
          put(m.role === "bass" ? "bass-guitar" : "guitar", x + Math.sign(x) * 0.7, top, z - 0.3, Math.sign(x) * 0.35);
          put("wedge", x, top, z + 0.75, 0);
          const ax = x * SET.ampX, az = SET.ampZ;
          const quiet = cls === "still" || cls === "slow";
          const amp: GearKind = m.role === "bass" ? (quiet ? "bass-combo" : "bass-rig") : quiet ? "combo" : cls === "mid" ? "half-stack" : "stack";
          put(amp, ax, top, az, 0, { player: m.role });
          if (cls === "frantic") put(amp, ax + Math.sign(x) * 0.85, top, az, 0, { player: m.role });
          break;
        }
        case "keys": case "synth": put(m.role, x, top, z + 0.45, -Math.sign(x) * 0.35); break;
        case "piano": put("grand", x, top, z, -0.35); break;
        case "drums": {
          const y = band.riser ? SET.riser.top : top, kz = band.riser ? (SET.riser.z[0] + SET.riser.z[1]) / 2 - 0.1 : z;
          put("kit", x, y, kz); marks.drums = { at: [x, y, kz], yaw: 0 }; continue;
        }
        default: break;
      }
      // the player: behind a keyboard (its local -z), at a grand's bench facing along it, else on the mark facing the house
      if (m.role === "keys" || m.role === "synth") { const k = items.find((g) => g.kind === m.role)!; marks[m.role] = { at: local(k, 0, -0.55), yaw: k.yaw }; }
      else if (m.role === "piano") { const k = items.find((g) => g.kind === "grand")!; marks.piano = { at: local(k, BENCH.x, 0), yaw: k.yaw + Math.PI / 2 }; }
      else marks[m.role] = { at: [x, top, z], yaw: 0 };
    }
    if (cls === "frantic") for (const s of [-1, 1]) put("cab-wall", s * (SET.wall.x + (SET.wall.across * 0.76) / 2), 0, SET.wall.z, 0, { foot: [SET.wall.across * 0.76, 0.36], n: SET.wall.up });
  }
  if (pa) for (const s of [-1, 1]) {
    put("pa", s * SET.pa.x, 0, SET.pa.z, -s * 0.12, { n: SET.pa.boxes[cls] });
    put("subs", s * SET.subs.x, 0, SET.subs.z, 0, { n: SET.subs.high[cls] });
  }
  return { items, marks, band };
}

// ---- drawing

/** The set's materials (src/scene.ts RigScene.gearMaterial: lit by the show's own beams). */
export interface StageMaterials extends KitMaterials { cloth: Material; deck: Material; grille: Material; metal: Material; white: Material; gloss: Material; led: Material }
/** What each of the set's materials is: its albedo by channel (linear) in the beams, its base colour for the
 *  hemisphere's faint fill, how rough, how much a metal, drawn on both faces; dark cloth to white keys (the numbers
 *  src/scene.ts stageMaterials always had). */
export const STAGE_SURFACES: Record<keyof StageMaterials, { albedo: [number, number, number]; colour: number; rough?: number; metal?: number; both?: boolean }> = {
  cloth: { albedo: [0.09, 0.09, 0.1], colour: 0x141416 }, deck: { albedo: [0.25, 0.25, 0.27], colour: 0x2c2c30 }, grille: { albedo: [0.13, 0.13, 0.14], colour: 0x1e1f22, rough: 0.6 },
  metal: { albedo: [0.32, 0.32, 0.34], colour: 0x6a6d72, rough: 0.4, metal: 0.8 }, white: { albedo: [0.65, 0.63, 0.6], colour: 0xe8e4dc }, gloss: { albedo: [0.1, 0.1, 0.11], colour: 0x0e0e10, rough: 0.2 },
  led: { albedo: [0.04, 0.04, 0.05], colour: 0x050507, rough: 0.2 },
  shell: { albedo: [0.35, 0.06, 0.08], colour: 0x4a0d14, rough: 0.35 }, head: { albedo: [0.55, 0.52, 0.47], colour: 0xd8d2c4 }, front: { albedo: [0.08, 0.08, 0.09], colour: 0x101012 },
  hoop: { albedo: [0.4, 0.4, 0.42], colour: 0x8a8a90, rough: 0.3, metal: 0.9 }, cymbal: { albedo: [0.5, 0.38, 0.15], colour: 0xb08a3c, rough: 0.3, metal: 0.9, both: true },
  stand: { albedo: [0.35, 0.35, 0.37], colour: 0x6a6a70, rough: 0.35, metal: 0.85 }, seat: { albedo: [0.08, 0.08, 0.08], colour: 0x101010 },
};

const Y = new Vector3(0, 1, 0);

/** The set drawn: one mesh a material. `skip`: kinds left out (the band spike draws its own kit, and its players hold
 *  their guitars). */
export function buildStage(set: StageSet, M: StageMaterials, opts: { skip?: GearKind[]; /** each solid part recorded as it is built (setSolids) */ solids?: Solids; /** false: record, draw nothing */ draw?: boolean } = {}): Group {
  const buckets = new Map<Material, BufferGeometry[]>();
  let piece = -1;
  const add = (mat: Material, g: BufferGeometry, m: Matrix4) => { if (opts.solids) { if (!g.boundingBox) g.computeBoundingBox(); opts.solids.part(piece, g.boundingBox!, m); } if (opts.draw === false) return; const c = g.clone().applyMatrix4(m); if (c.index) { const ni = c.toNonIndexed(); c.dispose(); push(mat, ni); } else push(mat, c); };
  const push = (mat: Material, g: BufferGeometry) => { for (const k of Object.keys(g.attributes)) if (k !== "position" && k !== "normal" && k !== "uv") g.deleteAttribute(k); if (!g.attributes.uv) g.setAttribute("uv", new Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2)); let l = buckets.get(mat); if (!l) buckets.set(mat, (l = [])); l.push(g); };
  const T = (x: number, y: number, z: number, yaw = 0, pitch = 0, roll = 0) => new Matrix4().compose(new Vector3(x, y, z), new Quaternion().setFromEuler(new Euler(pitch, yaw, roll, "YXZ")), new Vector3(1, 1, 1));
  /** a box of size (w, h, d) whose bottom centre is at the local point, in the frame `f` */
  const box = (mat: Material, f: Matrix4, w: number, h: number, d: number, x = 0, y = 0, z = 0) => add(mat, new BoxGeometry(w, h, d).translate(x, y + h / 2, z), f);
  const cyl = (mat: Material, f: Matrix4, r: number, h: number, x = 0, y = 0, z = 0, r2 = r, seg = 12) => add(mat, new CylinderGeometry(r2, r, h, seg).translate(x, y + h / 2, z), f);
  /** a rod of radius r between two local points */
  const rod = (mat: Material, f: Matrix4, r: number, a: V3, b: V3) => {
    const A = new Vector3(...a), B = new Vector3(...b), d = B.clone().sub(A), l = d.length();
    const m = new Matrix4().compose(A.clone().addScaledVector(d, 0.5), new Quaternion().setFromUnitVectors(Y, d.normalize()), new Vector3(1, 1, 1));
    add(mat, new CylinderGeometry(r, r, l, 8), f.clone().multiply(m));
  };
  /** a speaker cabinet: cloth, its grille on the front */
  const cab = (f: Matrix4, w: number, h: number, d: number, x = 0, y = 0, z = 0) => { box(M.cloth, f, w, h, d, x, y, z); box(M.grille, f, w - 0.06, h - 0.06, 0.01, x, y + 0.03, z + d / 2); };

  for (const g of set.items) {
    piece++;
    if (opts.skip?.includes(g.kind)) continue;
    const f = T(g.at[0], g.at[1], g.at[2], g.yaw);
    switch (g.kind) {
      case "platform": case "riser": case "booth-riser": {
        const [w, h, d] = g.size!;
        box(M.cloth, f, w, h - 0.03, d);
        box(M.deck, f, w + 0.02, 0.03, d + 0.02, 0, h - 0.03, 0);
        break;
      }
      case "wedge": {
        const geo = new BoxGeometry(0.62, 0.34, 0.48).translate(0, 0.17, 0);
        const pos = geo.attributes.position;
        for (let i = 0; i < pos.count; i++) if (pos.getY(i) > 0.2 && pos.getZ(i) < 0) pos.setY(i, 0.12);
        geo.computeVertexNormals();
        add(M.cloth, geo, f);
        // its speaker face, up toward the player
        const face = new BoxGeometry(0.54, 0.01, 0.42).translate(0, 0, 0);
        add(M.grille, face, f.clone().multiply(T(0, 0.235, 0.0, 0, -Math.atan2(0.22, 0.48))));
        break;
      }
      case "mic": case "boom": {
        // the stand to its clip (a boom's clutch), then the mic (its body, then its head at the tip) toward `aim`; a
        // `bare` stand without its mic (the band spike draws the singer's as a thing they carry)
        const aim: V3 = g.aim ?? [0, 1.54, -0.07];
        cyl(M.metal, f, 0.14, 0.02);
        const { top, end } = micParts(aim, g.kind);
        rod(M.metal, f, 0.011, [0, 0.02, 0], top);
        rod(M.metal, f, g.kind === "boom" ? 0.009 : 0.007, top, end);
        if (g.kind === "boom") { const d = [end[0] - top[0], end[1] - top[1], end[2] - top[2]], l = Math.hypot(d[0], d[1], d[2]) || 1; rod(M.metal, f, 0.012, top, [top[0] + (d[0] / l) * 0.22, top[1] + (d[1] / l) * 0.22, top[2] + (d[2] / l) * 0.22]); }
        if (!g.bare) rod(M.cloth, f, 0.022, end, aim);
        break;
      }
      case "guitar": case "bass-guitar": {
        // on an A-frame stand, leaning back: the body (two bouts), the neck, the headstock
        const bass = g.kind === "bass-guitar";
        const lean = f.clone().multiply(T(0, 0.12, 0, 0, -0.22));
        rod(M.metal, f, 0.008, [-0.15, 0, 0.12], [0, 0.55, -0.05]); rod(M.metal, f, 0.008, [0.15, 0, 0.12], [0, 0.55, -0.05]); rod(M.metal, f, 0.008, [0, 0, -0.2], [0, 0.55, -0.05]);
        const body = (r: number, y: number) => add(M.gloss, new CylinderGeometry(r, r, 0.05, 16).rotateX(Math.PI / 2).translate(0, y, 0), lean);
        body(bass ? 0.2 : 0.19, 0.18); body(bass ? 0.16 : 0.14, 0.42);
        const neck = NECK_LENGTH[bass ? "bass" : "guitar"];
        box(M.cloth, lean, 0.05, neck, 0.03, 0, 0.5, 0.02);
        box(M.cloth, lean, 0.08, 0.17, 0.02, 0, 0.5 + neck, 0.01);
        break;
      }
      case "combo": cab(f, 0.62, 0.5, 0.28); box(M.metal, f, 0.5, 0.03, 0.2, 0, 0.5, 0); break;
      case "bass-combo": cab(f, 0.6, 0.75, 0.45); break;
      case "half-stack": cab(f, 0.76, 0.76, 0.36); box(M.cloth, f, 0.75, 0.27, 0.26, 0, 0.76, -0.04); box(M.metal, f, 0.7, 0.05, 0.01, 0, 0.92, 0.095); break;
      case "stack": cab(f, 0.76, 0.76, 0.36); cab(f, 0.76, 0.76, 0.36, 0, 0.76, 0); box(M.cloth, f, 0.75, 0.27, 0.26, 0, 1.52, -0.04); box(M.metal, f, 0.7, 0.05, 0.01, 0, 1.68, 0.095); break;
      case "bass-rig": cab(f, 0.6, 1.3, 0.45); box(M.cloth, f, 0.6, 0.2, 0.36, 0, 1.3, -0.04); box(M.metal, f, 0.55, 0.04, 0.01, 0, 1.38, 0.14); break;
      case "keys": case "synth": {
        // an X stand (a synth a second tier, higher and further back) and the keyboards on it, their keys toward the player
        for (const z of [-0.12, 0.12]) { rod(M.metal, f, 0.014, [-0.45, 0, z], [0.45, 0.8, z]); rod(M.metal, f, 0.014, [0.45, 0, z], [-0.45, 0.8, z]); }
        const board = (y: number, z: number, tilt: number) => { const t = f.clone().multiply(T(0, y, z, 0, tilt)); box(M.cloth, t, 1.25, 0.1, 0.34); box(M.white, t, 1.12, 0.012, 0.13, 0, 0.1, -0.08); };
        board(0.82, 0, 0);
        if (g.kind === "synth") { rod(M.metal, f, 0.014, [-0.5, 0.82, 0.12], [-0.5, 1.1, 0.22]); rod(M.metal, f, 0.014, [0.5, 0.82, 0.12], [0.5, 1.1, 0.22]); board(1.08, 0.22, -0.35); }
        break;
      }
      case "grand": {
        // a grand side-on to the house: the case from the keyboard (local -x) to the tail, its straight side upstage,
        // the lid open toward the house; three legs, the bench at the keyboard
        const s = new Shape();
        const pts: [number, number][] = [[0, 0], [1.95, 0], [2.0, 0.25], [1.85, 0.6], [1.45, 0.95], [1.1, 1.3], [0.6, 1.5], [0, 1.5]];
        s.moveTo(pts[0][0], pts[0][1]); for (const p of pts.slice(1)) s.lineTo(p[0], p[1]); s.closePath();
        // shape (u, v) -> local (u - 1, ., v - 0.75): u along x from the keyboard, v toward the house
        const flat = (depth: number) => new ExtrudeGeometry(s, { depth, bevelEnabled: false }).rotateX(Math.PI / 2).translate(-1, 0, -0.75);
        add(M.gloss, flat(0.3).translate(0, 1.0, 0), f);
        add(M.gloss, flat(0.02), f.clone().multiply(T(0, 1.02, -0.75, 0, -0.55)).multiply(T(0, 0, 0.75)));
        for (const [lx, lz] of [[-0.85, -0.6], [-0.85, 0.6], [0.85, -0.5]] as [number, number][]) cyl(M.gloss, f, 0.05, 0.72, lx, 0, lz, 0.04);
        box(M.white, f, 0.16, 0.03, 1.3, -1.06, 0.72, 0); box(M.gloss, f, 0.2, 0.05, 1.42, -1.04, 0.69, 0);
        box(M.cloth, f, BENCH.foot[0], 0.48, BENCH.foot[1], BENCH.x, 0, 0);
        break;
      }
      case "stool": cyl(M.metal, f, 0.18, 0.02); rod(M.metal, f, 0.02, [0, 0.02, 0], [0, 0.62, 0]); cyl(M.cloth, f, 0.17, 0.06, 0, 0.62, 0); break;
      case "kit": {
        const kit = buildKit(M);
        kit.group.updateMatrixWorld(true);
        kit.group.traverse((o) => { const m = o as Mesh; if (m.isMesh) add(m.material as Material, m.geometry, f.clone().multiply(m.matrixWorld)); });
        break;
      }
      case "booth": {
        // a table across the riser, its face to the house (an LED panel to come), two players and a mixer, a laptop
        box(M.cloth, f, 2.4, 0.95, 0.8);
        box(M.led, f, 2.3, 0.85, 0.01, 0, 0.05, 0.405);
        box(M.metal, f, 2.4, 0.03, 0.8, 0, 0.95, 0);
        for (const x of [-0.55, 0.55]) box(M.cloth, f, 0.34, 0.1, 0.42, x, 0.98, -0.1);
        box(M.metal, f, 0.34, 0.1, 0.42, 0, 0.98, -0.1);
        box(M.cloth, f, 0.34, 0.02, 0.24, 0.95, 0.98, -0.12);
        add(M.cloth, new BoxGeometry(0.34, 0.23, 0.01).translate(0, 0.115, 0), f.clone().multiply(T(0.95, 1.0, 0.0, 0, -0.35)));
        break;
      }
      case "monitor": rod(M.metal, f, 0.018, [0, 0, 0], [0, 1.1, 0]); cab(f, 0.32, 0.45, 0.3, 0, 1.1, 0); break;
      case "pa": {
        // a line array: `n` boxes hung from a fly bar, each a little more tilted toward the house below the last
        const n = g.n ?? 10, top = SET.pa.top;
        box(M.metal, f, 1.2, 0.08, 0.7, 0, top + 0.02, 0);
        for (const sx of [-0.45, 0.45]) rod(M.metal, f, 0.012, [sx, top + 0.1, 0], [sx, top + 2.6, 0]);
        let y = top, ang = 0;
        for (let k = 0; k < n; k++) {
          ang += k < 4 ? 0.01 : 0.05;
          const h = 0.32;
          const t = f.clone().multiply(T(0, y, 0, 0, ang));
          add(M.cloth, new BoxGeometry(1.05, h, 0.62).translate(0, -h / 2, 0), t);
          add(M.grille, new BoxGeometry(0.95, h - 0.04, 0.01).translate(0, -h / 2, 0.31), t);
          y -= h * Math.cos(ang);
        }
        break;
      }
      case "subs": for (let k = 0; k < (g.n ?? 2); k++) cab(f, 1.2, 0.6, 0.8, 0, k * 0.6, 0); break;
      case "cab-wall": for (let i = 0; i < SET.wall.across; i++) for (let j = 0; j < (g.n ?? 3); j++) cab(f, 0.76, 0.76, 0.36, (i - (SET.wall.across - 1) / 2) * 0.76, j * 0.76, 0); break;
    }
  }
  const group = new Group();
  group.name = "stage";
  for (const [mat, geos] of buckets) {
    const merged = mergeGeometries(geos, false);
    for (const g of geos) g.dispose();
    if (!merged) continue;
    merged.computeBoundingSphere();
    group.add(new Mesh(merged, mat));
  }
  return group;
}

/** The pieces a laser beam passes: the stands' thin rods and the mics on them, the guitars on theirs (the players hold
 *  them; their bodies stop a beam, band-rig.ts). */
export const PASSED: GearKind[] = ["mic", "boom", "guitar", "bass-guitar"];
/** What a laser beam stops on among the set (band-solids.ts; the owner, 2026-11-16: "give the band and all equipment
 *  clipping, so that the lasers hit them, like the crowd"): every piece but the passed ones, the kit too (the band rig
 *  draws it, the set keeps its place), each part as built; nothing drawn. */
export function setSolids(set: StageSet): Solids {
  const solids = new Solids();
  const plain = new MeshBasicMaterial();
  buildStage(set, new Proxy({}, { get: () => plain }) as StageMaterials, { skip: PASSED, solids, draw: false });
  return solids;
}
