// The room rebuilt (the owner, 2026-11-20, of what was left on the graphics: "lets do the fingers and real shadows,
// followed by the stage upgrades after that"): the trusses, the lamps that hang on them and the LED wall's frame, drawn
// as what they are. Until now a truss was a lattice of square bars and every fixture in the house the same box, fork
// and tin can, whatever it was (a spot, a wash, a laser, a strobe, a blinder), all in a dark paint no beam ever lit.
//
//   trussGeometry   a box truss: four round chords, a zigzag of round braces down each of its four sides, a square
//                   frame at each end.
//   headModel       a fixture by its class, in the frames the scene poses it by (scene.ts setHead): its base on the
//                   truss (a clamp toward it), the yoke that pans, the head that tilts (its +y the beam) and the
//                   glass its beam leaves by.
//                     spot     a moving head: a turned barrel with a vent ring and a bezel, on a fork with round ends
//                     beam     the same fork, a shorter head and a bigger, rounder glass
//                     wash     a wide, short head: a face of LED cells (the scene's material draws them)
//                     laser    a projector's box with cooling fins and a small window, on a bracket
//                     strobe   a wide flat panel on a bracket
//                     blinder  a two-cell lamp on a bracket
//   wallFrame       the LED wall's: a bezel round its face, a back, and the legs it stands on.
//
// Shapes and what they are made of; the scene gives them their light (scene.ts), and `?room=0` draws the room as it was.
import { BufferGeometry, BoxGeometry, CylinderGeometry, CircleGeometry, LatheGeometry, SphereGeometry, PlaneGeometry, Vector2, Vector3, Matrix4, Quaternion } from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { FixtureClass } from "./rig";
import type { Surface } from "./shine";

/** What the room is made of (shine.ts Surface), and a wash's face: its cells' pitch as a share of the face's radius,
 *  and how bright the face is between them (of a cell's 1). */
export const ROOM = {
  // (a truss is mill-finish aluminium: dull, more a grey thing in the light than a mirror of the room, which a
  // polished one would be: at `metal` 1 every truss in the house glowed the room's grey from end to end)
  aluminium: { albedo: [0.3, 0.3, 0.32], rough: 0.55, metal: 0.25, tint: [0.8, 0.81, 0.83] } as Surface,
  housing: { albedo: [0.028, 0.028, 0.032], rough: 0.46 } as Surface,
  frame: { albedo: [0.022, 0.022, 0.025], rough: 0.85, plain: true } as Surface,
  cells: 0.34, between: 0.1,
};

/** A box truss's tubes (metres, radii): its chords and its braces, and the sides each is turned with. A real one's
 *  are 25 and 10 mm; these are a little heavier, so a brace is not thinner than a pixel from the house cameras (a
 *  thinner one crawls as the camera moves). */
export const TRUSS = { chord: 0.028, brace: 0.016, sides: 8, braceSides: 5 };

const Y = new Vector3(0, 1, 0);
/** A tube from a to b. */
function tube(a: Vector3, b: Vector3, r: number, sides: number, capped = false): BufferGeometry {
  const d = b.clone().sub(a), l = d.length();
  const g = new CylinderGeometry(r, r, l, sides, 1, !capped);
  g.applyMatrix4(new Matrix4().compose(a.clone().addScaledVector(d, 0.5), new Quaternion().setFromUnitVectors(Y, d.normalize()), new Vector3(1, 1, 1)));
  return g;
}

/** A box truss `length` long about the origin, along `axis`, `size` across (its chords' middles), a brace every
 *  `pitch` or so down each side. */
export function trussGeometry(length: number, axis: "x" | "y" | "z", size = 0.5, pitch = 1.0): BufferGeometry {
  const h = size / 2, parts: BufferGeometry[] = [];
  const corners: [number, number][] = [[-h, -h], [h, -h], [h, h], [-h, h]];
  for (const [y, z] of corners) parts.push(tube(new Vector3(-length / 2, y, z), new Vector3(length / 2, y, z), TRUSS.chord, TRUSS.sides, true));
  // the braces: a zigzag down each side, from one chord to the next round the box
  const n = Math.max(1, Math.round(length / pitch)), step = length / n;
  for (let s = 0; s < 4; s++) {
    const [ay, az] = corners[s], [by, bz] = corners[(s + 1) % 4];
    for (let i = 0; i < n; i++) {
      const x0 = -length / 2 + i * step, x1 = x0 + step, up = (i + s) % 2 === 0;
      parts.push(tube(new Vector3(x0, up ? ay : by, up ? az : bz), new Vector3(x1, up ? by : ay, up ? bz : az), TRUSS.brace, TRUSS.braceSides));
    }
  }
  // a square frame at each end
  for (const x of [-length / 2, length / 2]) for (let s = 0; s < 4; s++) {
    const [ay, az] = corners[s], [by, bz] = corners[(s + 1) % 4];
    parts.push(tube(new Vector3(x, ay, az), new Vector3(x, by, bz), TRUSS.brace * 1.4, TRUSS.braceSides));
  }
  const g = mergeGeometries(parts, false)!;
  if (axis === "y") g.rotateZ(Math.PI / 2);
  if (axis === "z") g.rotateY(Math.PI / 2);
  return g;
}

/** A fixture's four parts, each in its own frame (scene.ts setHead): the base about a point 5 cm off its mount, the
 *  truss toward -y; the yoke and the head about the pivot (HEAD_PIVOT off the mount), the yoke's y the mount's up and
 *  its x the tilt's axis, the head's +y the beam; the glass about the point the beam leaves by (HEAD_LENS down the
 *  beam), facing +y. */
export interface HeadModel { base: BufferGeometry; yoke: BufferGeometry; head: BufferGeometry; lens: BufferGeometry }

/** Where the parts meet (metres, from the pivot): the base's top, a fork's inner faces, the glass, a fork's cross
 *  bar's top (a head turned straight out clears it), and a fixed lamp's bracket's inner faces. */
export const HEAD = { baseTop: -0.26, fork: 0.195, lens: 0.235, bar: -0.19, wide: 0.27 };

const box = (w: number, h: number, d: number, x = 0, y = 0, z = 0) => new BoxGeometry(w, h, d).translate(x, y, z);
/** a drum whose axis is x */
const drumX = (r: number, l: number, x: number, y: number, z = 0, seg = 10) => new CylinderGeometry(r, r, l, seg).rotateZ(Math.PI / 2).translate(x, y, z);
const merge = (parts: BufferGeometry[]) => mergeGeometries(parts, false)!;
/** a turned shape about y from its outline (radius, height) */
const turned = (pts: [number, number][], seg = 16) => new LatheGeometry(pts.map(([r, y]) => new Vector2(Math.max(r, 1e-4), y)), seg);
/** a round of glass `r` across its rim, bulging `bulge` toward +y, its rim at y = 0 */
function glass(r: number, bulge: number, seg = 16): BufferGeometry {
  const R = (r * r + bulge * bulge) / (2 * bulge), a = Math.asin(r / R);
  return new SphereGeometry(R, seg, 3, 0, Math.PI * 2, 0, a).translate(0, -R * Math.cos(a), 0);
}

/** The base every fixture hangs by: a body, two clamps toward the truss, and for a moving head its two handles. */
function base(w: number, d: number, handles: boolean): BufferGeometry {
  const parts = [box(w, 0.1, d), box(0.05, 0.07, 0.06, -w * 0.25, -0.085, 0), box(0.05, 0.07, 0.06, w * 0.25, -0.085, 0)];
  if (handles) for (const s of [-1, 1]) parts.push(box(0.018, 0.045, d * 0.7, s * (w / 2 + 0.02), 0, 0), box(0.03, 0.018, 0.03, s * (w / 2 + 0.008), 0, d * 0.3), box(0.03, 0.018, 0.03, s * (w / 2 + 0.008), 0, -d * 0.3));
  return merge(parts);
}

/** A moving head's fork: a turntable on the base, a cross bar, two arms with round ends about the tilt's axis. */
function fork(inner: number, depth: number): BufferGeometry {
  const t = 0.055, x = inner + t / 2;
  return merge([
    new CylinderGeometry(0.15, 0.16, 0.04, 16).translate(0, HEAD.baseTop + 0.02, 0),
    box(2 * (inner + t), HEAD.bar - (HEAD.baseTop + 0.04), depth + 0.02, 0, (HEAD.bar + HEAD.baseTop + 0.04) / 2, 0),
    box(t, -HEAD.bar, depth, -x, HEAD.bar / 2, 0), box(t, -HEAD.bar, depth, x, HEAD.bar / 2, 0),
    drumX(depth / 2, t, -x, 0), drumX(depth / 2, t, x, 0),
  ]);
}

/** A fixed lamp's bracket: a plate under the base and two flat arms out to the pivot, a knob at each. */
function bracket(inner: number, depth: number): BufferGeometry {
  const t = 0.014, x = inner + t / 2, top = 0.03;
  return merge([
    box(2 * (inner + t), 0.016, depth, 0, HEAD.baseTop + 0.008, 0),
    box(t, top - HEAD.baseTop, depth, -x, (top + HEAD.baseTop) / 2, 0), box(t, top - HEAD.baseTop, depth, x, (top + HEAD.baseTop) / 2, 0),
    drumX(0.022, 0.02, -x - 0.012, 0, 0, 8), drumX(0.022, 0.02, x + 0.012, 0, 0, 8),
  ]);
}

/** A moving head's barrel, turned about the beam: a domed back, a vent ring, a bezel round the glass, and the two
 *  bosses the fork holds it by. `r` its body's radius, `back` how far it reaches behind the pivot, `rim` the glass's. */
function barrel(r: number, back: number, rim: number): BufferGeometry {
  const f = HEAD.lens;
  return merge([
    turned([[0, -back], [r * 0.5, -back], [r * 0.86, -back + 0.02], [r, -back + 0.07], [r, f - 0.19], [r + 0.008, f - 0.18], [r + 0.008, f - 0.14], [r, f - 0.13], [r - 0.004, f - 0.07], [rim + 0.03, f - 0.05], [rim + 0.03, f], [rim + 0.004, f], [rim, f - 0.012]]),
    drumX(0.05, HEAD.fork - r + 0.01, -(HEAD.fork + r) / 2, 0), drumX(0.05, HEAD.fork - r + 0.01, (HEAD.fork + r) / 2, 0),
  ]);
}

const cache = new Map<FixtureClass, HeadModel>();
/** A fixture's shapes by its class (built once a class). */
export function headModel(cls: FixtureClass): HeadModel {
  const had = cache.get(cls);
  if (had) return had;
  const f = HEAD.lens;
  let m: HeadModel;
  switch (cls) {
    case "spot": m = { base: base(0.4, 0.3, true), yoke: fork(HEAD.fork, 0.15), head: barrel(0.14, 0.14, 0.12), lens: glass(0.12, 0.018) }; break;
    case "beam": m = { base: base(0.36, 0.28, true), yoke: fork(HEAD.fork, 0.15), head: barrel(0.15, 0.1, 0.14), lens: glass(0.14, 0.03) }; break;
    case "wash": m = { base: base(0.4, 0.3, true), yoke: fork(HEAD.fork, 0.15), head: barrel(0.175, 0.07, 0.16), lens: new CircleGeometry(0.16, 24).rotateX(-Math.PI / 2) }; break;
    case "laser": m = {
      base: base(0.22, 0.14, false), yoke: bracket(0.115, 0.07),
      // the projector: its box, three fins round its back, a hood over its window
      head: merge([box(0.2, 0.3, 0.14, 0, f - 0.15, 0), box(0.214, 0.012, 0.154, 0, f - 0.27, 0), box(0.214, 0.012, 0.154, 0, f - 0.24, 0), box(0.214, 0.012, 0.154, 0, f - 0.21, 0), box(0.1, 0.03, 0.012, 0, f + 0.012, 0.046)]),
      lens: new CircleGeometry(0.035, 12).rotateX(-Math.PI / 2),
    }; break;
    case "strobe": m = {
      base: base(0.3, 0.16, false), yoke: bracket(HEAD.wide, 0.08),
      // the panel: its tray, a shallower back, a lip round its face
      head: merge([box(0.5, 0.2, 0.24, 0, f - 0.1, 0), box(0.44, 0.07, 0.18, 0, f - 0.235, 0), box(0.52, 0.02, 0.26, 0, f - 0.012, 0)]),
      lens: new PlaneGeometry(0.46, 0.2).rotateX(-Math.PI / 2),
    }; break;
    default: {
      // two cells in one box, each a reflector's rim
      const rim = (x: number) => turned([[0.085, f - 0.01], [0.1, f + 0.006], [0.107, f + 0.006], [0.107, f - 0.01]], 14).translate(x, 0, 0);
      m = {
        base: base(0.3, 0.16, false), yoke: bracket(HEAD.wide - 0.03, 0.08),
        head: merge([box(0.44, 0.2, 0.24, 0, f - 0.1, 0), rim(-0.11), rim(0.11)]),
        lens: merge([new CircleGeometry(0.092, 16).rotateX(-Math.PI / 2).translate(-0.11, 0, 0), new CircleGeometry(0.092, 16).rotateX(-Math.PI / 2).translate(0.11, 0, 0)]),
      };
    }
  }
  cache.set(cls, m);
  return m;
}

/** The room's fixtures as they were: one box, one fork and one can for every class. */
export function headModelBefore(): HeadModel {
  return {
    base: new BoxGeometry(0.44, 0.1, 0.44),
    yoke: mergeGeometries([new BoxGeometry(0.06, 0.5, 0.16).translate(-0.25, 0.05, 0), new BoxGeometry(0.06, 0.5, 0.16).translate(0.25, 0.05, 0), new BoxGeometry(0.56, 0.06, 0.16).translate(0, -0.2, 0)], false)!,
    head: new CylinderGeometry(0.15, 0.13, 0.46, 20),
    lens: new CircleGeometry(0.12, 20).rotateX(-Math.PI / 2),
  };
}

/** The LED wall's frame (metres): its bezel's width and how far it stands proud of the face, its depth behind the
 *  face, and a leg every `legs` or so along it. */
export const WALL_FRAME = { bezel: 0.14, proud: 0.03, deep: 0.32, legs: 2.8, leg: 0.12, foot: [0.5, 0.05, 0.9] as [number, number, number] };

/** The frame of an LED wall whose face is the plane `z` from -halfWidth to halfWidth and `bottom` to `top`: a bezel
 *  round the face (clear of it: the face shows whole), a back behind it, and legs from the floor (y 0) to its foot. */
export function wallFrame(halfWidth: number, bottom: number, top: number, z: number): BufferGeometry {
  const F = WALL_FRAME, w = F.bezel, mid = (top + bottom) / 2, h = top - bottom, zc = z + F.proud - (F.deep + F.proud) / 2, d = F.deep + F.proud;
  const parts = [
    box(2 * halfWidth + 2 * w, w, d, 0, top + w / 2, zc), box(2 * halfWidth + 2 * w, w, d, 0, bottom - w / 2, zc),
    box(w, h, d, -halfWidth - w / 2, mid, zc), box(w, h, d, halfWidth + w / 2, mid, zc),
    box(2 * halfWidth, h, 0.05, 0, mid, z - F.deep + 0.025),
  ];
  const under = bottom - w;
  if (under > 0.05) {
    const n = Math.max(2, Math.round((2 * halfWidth) / F.legs) + 1);
    for (let i = 0; i < n; i++) {
      const x = -halfWidth + (i / (n - 1)) * 2 * halfWidth;
      parts.push(box(F.leg, under, F.leg * 2, x, under / 2, z - F.deep / 2), box(F.foot[0], F.foot[1], F.foot[2], x, F.foot[1] / 2, z - F.deep / 2));
    }
  }
  return merge(parts);
}
