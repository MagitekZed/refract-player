// A player as drawn: the drummer spike's figure (2026-11-16; the owner: "at least look recognizable, like the crowd
// figures, with perhaps a little better fidelity"), shared by the drummer page and the band spike (rig/band.html). A
// tapered torso and a belly, a neck, a head and its hair, arms (upper arm, forearm, shoulder, elbow, hand), legs (thigh,
// shin, knee, foot), each a capsule or a ball placed between joints every frame; a drummer's sticks where asked. The
// hair short (a cap), long (a fall from the back of the head to the shoulder blades) or tied (a tail), set by the
// head's facing; a slimmer build drawn thinner (the chest, the belly, the arms), the joints where the pose puts them
// (the owner, 2026-11-16: "decide if we want to swap the hair on the singer/band (and we could try body type, but i
// don't want to look silly to do it). also, if we get it wrong on hairstyle sometimes... that's fine").
import { Group, Mesh, CylinderGeometry, SphereGeometry, Quaternion, Vector3, type Material } from "three";
import type { V3, Hand } from "./drummer";

export interface FigureMaterials { shirt: Material; skin: Material; pants: Material; shoe: Material; hair: Material; stick?: Material }
/** Where a figure's joints are; an arm's `dir` (from the hand toward the tip) only for a drummer's stick; where the
 *  face looks (`face`, a unit vector; toward +z, the house, when not given). */
export interface FigurePose {
  pelvis: V3; neck: V3; head: V3; face?: V3;
  arm: Record<Hand, { shoulder: V3; elbow: V3; hand: V3; dir?: V3 }>;
  leg: Record<Hand, { hip: V3; knee: V3; ankle: V3; toe: V3 }>;
}
/** (`t`: the song's time the pose is of, where the figure has something that moves on its own: hanging hair) */
export interface Figure { group: Group; draw(p: FigurePose, t?: number): void; /** its small detail, in the figure's group: shown or left out by the shot (src/prop-geo.ts fineFrom, at PERSON_FINE); a figure without draws all it has */ fine?: Group }
export type Hair = "short" | "long" | "tied";
/** How a figure looks: its hair, and a slimmer build (`slim`). */
export interface Look { hair?: Hair; slim?: boolean }
/** The slim build's radii against the standard's (the chest's top, the belly, the upper arm, the shoulder, the thigh). */
export const SLIM = { chest: 0.86, belly: 0.84, arm: 0.88, shoulder: 0.88, thigh: 0.93 };

const UP = new Vector3(0, 1, 0), A = new Vector3(), B = new Vector3(), Q = new Quaternion();
const unitCyl = new CylinderGeometry(1, 1, 1, 14), unitSphere = new SphereGeometry(1, 16, 12);

/** A figure in its own group (add the group where the figure stands; its pose is in the group's frame). `stick`: the
 *  length of a drummer's sticks (BODY.stick), drawn from each hand along the arm's `dir`; `look`: its hair and build. */
export function buildFigure(M: FigureMaterials, opts: { stick?: number; look?: Look } = {}): Figure {
  const hair = opts.look?.hair ?? "short", s = opts.look?.slim ? SLIM : { chest: 1, belly: 1, arm: 1, shoulder: 1, thigh: 1 };
  const group = new Group();
  const bone = (material: Material, r: number, r2 = r): Mesh => {
    const m = new Mesh(r2 === r ? unitCyl : new CylinderGeometry(r2 / r, 1, 1, 14), material);
    m.userData.r = r; group.add(m); return m;
  };
  const ball = (material: Material, r: number): Mesh => { const m = new Mesh(unitSphere, material); m.scale.setScalar(r); group.add(m); return m; };
  const place = (m: Mesh, a: V3, b: V3) => {
    A.set(a[0], a[1], a[2]); B.set(b[0], b[1], b[2]);
    const d = B.clone().sub(A), l = Math.max(1e-4, d.length());
    m.position.copy(A).addScaledVector(d, 0.5);
    m.quaternion.copy(Q.setFromUnitVectors(UP, d.divideScalar(l)));
    m.scale.set(m.userData.r, l, m.userData.r * (m.userData.flat ?? 1));
  };
  const at = (m: Mesh, p: V3) => m.position.set(p[0], p[1], p[2]);
  const arm = () => ({ upper: bone(M.shirt, 0.05 * s.arm), fore: bone(M.skin, 0.038), shoulder: ball(M.shirt, 0.06 * s.shoulder), elbow: ball(M.skin, 0.042), hand: ball(M.skin, 0.042), stick: opts.stick && M.stick ? bone(M.stick, 0.008) : null, tip: opts.stick && M.stick ? ball(M.stick, 0.012) : null });
  const leg = () => ({ thigh: bone(M.pants, 0.075 * s.thigh), shin: bone(M.pants, 0.055), knee: ball(M.pants, 0.065), foot: bone(M.shoe, 0.04) });
  const fig = {
    torso: bone(M.shirt, 0.17 * s.chest, 0.13), belly: ball(M.shirt, 0.16 * s.belly), neck: bone(M.skin, 0.045), head: ball(M.skin, 0.105), hair: ball(M.hair, 0.108),
    // long: a fall from the back of the head to the shoulder blades, wider than deep; tied: a tail behind the head
    fall: hair === "long" ? bone(M.hair, 0.075, 0.095) : null,
    tail: hair === "tied" ? bone(M.hair, 0.028, 0.04) : null, knot: hair === "tied" ? ball(M.hair, 0.045) : null,
    arm: { right: arm(), left: arm() }, leg: { right: leg(), left: leg() },
  };
  if (fig.fall) fig.fall.userData.flat = 0.7;
  return {
    group,
    draw(p: FigurePose) {
      place(fig.torso, p.pelvis, p.neck); at(fig.belly, [p.pelvis[0], p.pelvis[1] + 0.06, p.pelvis[2] + 0.02]);
      place(fig.neck, p.neck, p.head); at(fig.head, p.head);
      // the hair by the face: the cap a little up and back, a fall or a tail behind
      const f = p.face ?? [0, 0, 1], fl = Math.hypot(f[0], f[2]) || 1, bx = -f[0] / fl, bz = -f[2] / fl;
      const behind = (d: number, up: number, from: V3 = p.head): V3 => [from[0] + bx * d, from[1] + up, from[2] + bz * d];
      at(fig.hair, behind(0.015, 0.02));
      if (fig.fall) place(fig.fall, behind(0.075, -0.2, p.neck), behind(0.05, 0.03));
      if (fig.knot && fig.tail) { const k = behind(0.1, 0.01); at(fig.knot, k); place(fig.tail, behind(0.135, -0.13), k); }
      for (const h of ["right", "left"] as const) {
        const a = p.arm[h], f = fig.arm[h];
        place(f.upper, a.shoulder, a.elbow); place(f.fore, a.elbow, a.hand); at(f.shoulder, a.shoulder); at(f.elbow, a.elbow); at(f.hand, a.hand);
        if (f.stick && f.tip && a.dir && opts.stick) {
          // the stick: held a few centimetres from its butt, along the way it is held, to its tip
          const back: V3 = [a.hand[0] - a.dir[0] * 0.05, a.hand[1] - a.dir[1] * 0.05, a.hand[2] - a.dir[2] * 0.05];
          const end: V3 = [a.hand[0] + a.dir[0] * opts.stick, a.hand[1] + a.dir[1] * opts.stick, a.hand[2] + a.dir[2] * opts.stick];
          place(f.stick, back, end); at(f.tip, end);
        }
        const l = p.leg[h], g = fig.leg[h];
        place(g.thigh, l.hip, l.knee); place(g.shin, l.knee, l.ankle); at(g.knee, l.knee); place(g.foot, l.ankle, l.toe);
      }
    },
  };
}
