// A player, rebuilt (the fidelity pass's people, 2026-11-20; the owner: "simple faces, but lets make sure that they
// look good and stylized and not just simple because we're limited"; body types "if we can make it look good ... for a
// female character, we wouldn't just want like, circles tacked on for breasts"). The same poses as before drive it
// (src/performer.ts, src/drummer.ts: where the joints are); what is new is the body they move:
//
//   the body     one skin over a skeleton instead of capsules between joints: a torso cut in rings from the hips to
//                the collar (the waist, the ribs, the chest: a woman's chest is the shirt's own drape over a fuller
//                ring, not a shape added on), the limbs bending smoothly at the elbows and the knees, the torso
//                turning between the hips and the shoulders
//   the clothes  a neutral wardrobe: a T-shirt with its sleeves, tucked in at a belt, jeans, boots
//   the head     one sculpted surface (src/head-detail.ts): the brow, the eyes' sockets, the nose, the lips and the
//                chin are in it; dark glossy eyes under a lid, brows, a mouth that opens as the jaw drops when the
//                player sings a note (PlayerPose.mouth); hair with an edge and a thickness, long hair and a tail hanging
//                from two bones that swing as the head moves
//   the hands    a palm, four curled fingers and a thumb, turned to what they hold: round a guitar's neck from under
//                it, over the strings, round a mic, round a drummer's stick, flat over keys or a DJ's decks
//   the sticks   a drummer's, drawn through the fists the way the pose holds them
//   the strap    a held guitar's, from its horn over the left shoulder and round the back to its tail
//   small detail (the owner's go-ahead on the graphics' leftovers, 2026-11-20): what a costume has when one looks
//                close, on the same bones, in a group of its own that a shot shows or leaves out as it does a
//                piece's (src/prop-geo.ts fineFrom, PERSON_FINE): the fingers' nails, the collar's rib and the
//                sleeves' hems, the belt's loops, the jeans' outer seams, fly and hems, the boots' soles and laces
//
// A bone's frame is the frame of the bone it hangs from, swung the least way onto where the pose puts it, so a limb
// never twists against its neighbour; each bone is stretched to the pose's own length. The skin is bound once, at a
// standing rest (REST), and drawn by three's skinning on the GPU: a frame costs a few dozen small sums on the CPU.
import { Bone, BoxGeometry, BufferGeometry, CapsuleGeometry, CylinderGeometry, Float32BufferAttribute, Group, Matrix4, Mesh, Quaternion, Skeleton, SkinnedMesh, SphereGeometry, Uint16BufferAttribute, Vector3, type Material } from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import type { Figure, FigurePose } from "./figure-model";
import { buildHead, hairHangs, FEATURES, HEAD_SCALE } from "./head-detail";
import { wearTorso, wearBody, wearSide, wearHead, planOf, WEAR, type Tailor } from "./figure-wardrobe";
import type { Outfit } from "./wardrobe";

type V3 = [number, number, number];
/** A player's hair: the three every player had (short, long, tied) and the cuts added 2026-11-20 (src/head-detail.ts
 *  CUTS: the owner, "lets also add the wardrobe task to build more hairstyles too"). */
export type HairStyle = "short" | "long" | "tied" | "buzz" | "bald" | "quiff" | "shag" | "bob" | "shoulder" | "afro" | "mohawk" | "bun";
export const HAIR_STYLES: readonly HairStyle[] = ["short", "long", "tied", "buzz", "bald", "quiff", "shag", "bob", "shoulder", "afro", "mohawk", "bun"];
/** What a player's hands are made for: a guitar's neck and strings, a mic, keys (or a DJ's decks), sticks. */
export type Play = "guitar" | "mic" | "keys" | "sticks";
/** How a player looks: their build, their hair, and the things only some carry. */
export interface PersonLook { build: "m" | "f"; hair: HairStyle; /** a guitarist's or a bassist's strap */ strap?: boolean; /** what the hands are made for (how far each is closed, how it is turned where the pose does not say) */ play?: Play; /** a drummer's sticks: their length (drummer.ts BODY.stick) */ stick?: number; /** what they wear (src/wardrobe.ts, src/figure-wardrobe.ts); without: the T-shirt, the jeans and the boots every player wore */ outfit?: Outfit }
/** A player's look by their role and their character (performer.ts characterOf): their hair is the character's
 *  `cut` (one of every cut: head-detail.ts CUTS), or, for a character with none, its `hair`. */
export function personLook(role: string, ch: { fem: boolean; hair: HairStyle; cut?: HairStyle; outfit?: Outfit }): PersonLook {
  const play: Play | undefined = role === "guitar" || role === "bass" ? "guitar" : role === "vocals" ? "mic" : role === "drums" ? "sticks" : role === "keys" || role === "piano" || role === "synth" || role === "dj" ? "keys" : undefined;
  return { build: ch.fem ? "f" : "m", hair: ch.cut ?? ch.hair, strap: play === "guitar", play, stick: play === "sticks" ? STICK_LENGTH : undefined, ...(ch.outfit ? { outfit: ch.outfit } : {}) };
}
/** a drummer's stick (drummer.ts BODY.stick, which a test holds this to) */
export const STICK_LENGTH = 0.4;
export interface PersonMaterials { skin: Material; shirt: Material; jeans: Material; boot: Material; belt: Material; hair: Material; eye: Material; iris: Material; white: Material; brow: Material; lip: Material; mouth: Material; strap: Material; metal: Material; stick: Material; /** the small detail's: a nail, the shirt's ribbing, the jeans' thread, a boot's sole and laces */ nail: Material; trim: Material; stitch: Material; sole: Material; /** the wardrobe's (src/figure-wardrobe.ts): an over layer, a skirt's or shorts' cloth, the legs under them (skin or tights), a hat, a sneaker and its rubber, shades, a chain, a scarf or a tie, a shirt round the waist */ over: Material; bottom: Material; legs: Material; hat: Material; shoe: Material; rubber: Material; shades: Material; gold: Material; accent: Material; waist: Material }
/** The small detail's measures (metres): how far each stands off the surface it lies on (`proud`); a nail by its
 *  finger's radius (across, along, how far back from the tip its middle is); the collar's rib and a sleeve's hem;
 *  a belt loop and where the five stand round the belt (radians from the body's left, the front a quarter turn);
 *  the seams' strips (one part in `seam` of the way round a leg, in `fly` round the hips) and the hem's height up
 *  the shin (as the legs' rings count: 1 the knee, 2 the ankle); a boot's laces along the foot from the ankle. */
export const SMALL = {
  proud: 0.002,
  nail: { wide: 1.25, long: 1.2, back: 0.25, thick: 0.003 },
  hem: [0.455, 0.506] as [number, number],
  loop: { size: [0.012, 0.044, 0.005] as V3, at: [Math.PI / 2 - 0.6, Math.PI / 2 + 0.6, -0.25, Math.PI + 0.25, -Math.PI / 2] },
  seam: 64, fly: 192, cuff: [1.87, 1.885] as [number, number],
  laces: [0.06, 0.082, 0.104, 0.126], lace: [0.032, 0.004, 0.005] as V3,
};
/** What the body is told beyond its joints: a held guitar's frame, how far the mouth is open, the singer's mic (its
 *  back and its head, in its clip or in the hand); an arm's `dir` (FigurePose) is the way a drummer's stick is held. */
export type PersonPose = FigurePose & { guitar?: { at: V3; u: V3; f: V3 }; mouth?: number; mic?: { back: V3; tip: V3; held: number }; /** how far each finger is closed (thumb, index, middle, ring, little; 0 flat, 1 closed), where the part moves them (performer.ts FINGERS) */ fingers?: Partial<Record<"right" | "left", readonly number[]>> };
/** A hand's measures, in its own frame (x across it toward the little finger of a left hand, y along the fingers,
 *  z its palm's way; a right hand is the mirror): the knuckles' line along the hand from its middle; each finger's
 *  place across and along from that line, its two bones' lengths and its radius; the thumb's root, its lengths and
 *  radius, how far it stands out to the side (open, and closed: a closed hand's lies in along the first finger);
 *  how far a closed finger turns at its first joint and its second (radians), and the thumb's. */
export const HAND = {
  knuckle: 0.046,
  finger: [{ x: -0.0288, y: 0, l: [0.042, 0.036], r: 0.0088 }, { x: -0.0096, y: 0.004, l: [0.046, 0.039], r: 0.009 }, { x: 0.0096, y: 0.001, l: [0.043, 0.036], r: 0.0086 }, { x: 0.0276, y: -0.006, l: [0.034, 0.03], r: 0.0078 }],
  thumb: { at: [-0.034, -0.018, 0.009] as V3, l: [0.034, 0.03], r: 0.0105, splay: [0.85, 0.3] },
  bend: [1.15, 1.35], thumbBend: [0.7, 0.6],
};
const STRAIGHT: readonly number[] = [0, 0, 0, 0, 0];
/** How things are held: a held thing's middle lies `along` the hand from the wrist and `off` its palm; a hand within
 *  `reach` of the mic closes round it; a stick lies `stick` radians off the fingers' own way, toward the thumb (a
 *  matched grip: the wrist turned out); over keys the fingers point `dip` down from level. */
export const GRIP = { along: 0.036, off: 0.022, reach: 0.11, stick: 0.6, dip: 0.25, closed: 0.86 };
/** how far each hand is closed (left, right; 0 flat, 1 a fist) by what it is made for */
export const CURL: Record<Play | "none", [number, number]> = { guitar: [0.5, 0.72], mic: [0.82, 0.62], keys: [0.3, 0.3], sticks: [0.86, 0.86], none: [0.4, 0.4] };
/** hanging hair: a step in time longer than `jump` seconds (or back) is a jump, and the hair hangs straight again */
export const SWING = { jump: 0.25 };
/** a spine this much longer than the body's own is drawn as it is; past it the rest is taken up between the hips and
 *  the ribs, so the chest keeps its size under the neck (a seated drummer's spine is 0.8 m, half as long again as a
 *  standing player's: the kit is built round a tall drummer) */
export const SPINE = { most: 1.2 };

/** The standing rest the skin is bound at (src/performer.ts STAND's own measures): the joints, the arms 18 degrees out. */
const ARM = (18 * Math.PI) / 180;
const armDir = (s: number): V3 => [s * Math.sin(ARM), -Math.cos(ARM), 0];
const along = (a: V3, d: V3, k: number): V3 => [a[0] + d[0] * k, a[1] + d[1] * k, a[2] + d[2] * k];
const side = (s: number) => { const sh: V3 = [s * 0.19, 1.42, 0], el = along(sh, armDir(s), 0.32), ha = along(el, armDir(s), 0.33); const hip: V3 = [s * 0.1, 0.94, 0], knee: V3 = [s * 0.1, 0.5, 0], ankle: V3 = [s * 0.1, 0.08, 0]; return { arm: { shoulder: sh, elbow: el, hand: ha }, leg: { hip, knee, ankle, toe: [s * 0.1, 0.03, 0.14] as V3 } }; };
export const REST: FigurePose = { pelvis: [0, 0.94, 0], neck: [0, 1.46, 0], head: [0, 1.63, 0], face: [0, 0, 1], arm: { right: side(-1).arm, left: side(1).arm }, leg: { right: side(-1).leg, left: side(1).leg } };

/** the fingers, the thumb first: each two bones (its first joint's and its second's: `indexR1`, `indexR2`) */
export const FINGER_NAMES = ["thumb", "index", "middle", "ring", "little"] as const;
const FINGER_BONES = (["R", "L"] as const).flatMap((s) => FINGER_NAMES.flatMap((f) => [`${f}${s}1`, `${f}${s}2`] as const));
export const BONES = ["pelvis", "chest", "collarR", "collarL", "neck", "head", "jaw", "upperR", "foreR", "handR", "upperL", "foreL", "handL", "thighR", "shinR", "footR", "thighL", "shinL", "footL", "hair1", "hair2", ...FINGER_BONES] as const;
type BoneName = (typeof BONES)[number];
const B = Object.fromEntries(BONES.map((n, i) => [n, i])) as Record<BoneName, number>;
/** the jaw's hinge in the head's own frame, how far the jaw drops (radians); the hair's root and each of its two
 *  bones' length */
export const FACE = { hinge: [0, FEATURES.hinge * HEAD_SCALE, 0] as V3, drop: 0.24, nape: [0, -0.02, -0.09] as V3, hair: 0.2 };

// ---- vectors
const V = (a: V3) => new Vector3(a[0], a[1], a[2]);
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const len = (a: V3) => Math.hypot(a[0], a[1], a[2]);
const norm = (a: V3): V3 => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
/** `a` with what it has of the unit `n` taken out, to length one (`b` where nothing is left) */
const ortho = (a: V3, n: V3, b: V3): V3 => { const k = dot(a, n), o: V3 = [a[0] - n[0] * k, a[1] - n[1] * k, a[2] - n[2] * k]; return len(o) > 1e-5 ? norm(o) : b; };

/** The frames of every bone for a pose (each a matrix in the figure's own frame: where the bone is, how it is turned,
 *  stretched along itself to the pose's length). `rest`: the frames at REST, which the stretch is measured against.
 *  `hair`: where the hair's two bones hang to (the swing's own state; straight down without). */
export function boneFrames(p: PersonPose, out: Matrix4[], rest: { len: Record<string, number> } | null, hair?: [V3, V3], play?: Play, /** the fingers straight, whatever the pose and the role say: the rest the skin is bound at */ straight = false): { len: Record<string, number> } {
  const L: Record<string, number> = {};
  const q = new Quaternion(), X = new Vector3(), Y = new Vector3(), Z = new Vector3(), S = new Vector3(), M4 = new Matrix4();
  const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
  const set = (name: BoneName, at: V3, rot: Quaternion, long?: number) => { L[name] = long ?? 1; S.set(1, long !== undefined && rest ? long / (rest.len[name] || 1) : 1, 1); out[B[name]].compose(V(at), rot, S); };
  const basis = (x: V3, y: V3, z: V3) => new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(X.set(...x), Y.set(...y), Z.set(...z)));
  /** the frame `parent`, swung the least way so that what pointed along `from` points along `to` */
  const swing = (parent: Quaternion, from: V3, to: V3) => q.setFromUnitVectors(V(from), V(to)).clone().multiply(parent);
  // the hips and the chest: up the spine, across the hips and across the shoulders (so the torso turns between them)
  const up = norm(sub(p.neck, p.pelvis)), spine = len(sub(p.neck, p.pelvis));
  const hx = ortho(sub(p.leg.left.hip, p.leg.right.hip), up, [1, 0, 0]), sx = ortho(sub(p.arm.left.shoulder, p.arm.right.shoulder), up, hx);
  const pelvis = basis(hx, up, cross(hx, up)), chest = basis(sx, up, cross(sx, up));
  // (a spine much longer than the body's own: the hips' half from the hips and the chest's half hung from the neck,
  // each stretched to SPINE.most at the most, and the waist between them takes up the rest)
  const drawn = rest ? Math.min(spine, rest.len.pelvis * SPINE.most) : spine;
  set("pelvis", p.pelvis, pelvis, drawn); set("chest", along(p.neck, up, -drawn * 0.5), chest, drawn);
  // the neck, and the head by where the face looks (no face given: it looks the way the neck carries it, so a nod
  // of the neck is a nod of the head)
  const nd = norm(sub(p.head, p.neck)), neck = swing(chest, up, nd);
  set("neck", p.neck, neck, len(sub(p.head, p.neck)));
  const fz = p.face ? norm(p.face) : ortho([0, 0, 1], nd, [0, 0, 1]), fy = ortho(nd, fz, [0, 1, 0]), head = basis(cross(fy, fz), fy, fz);
  set("head", p.head, head);
  const open = Math.max(0, Math.min(1, p.mouth ?? 0));
  const hm = new Matrix4().compose(V(p.head), head, S.set(1, 1, 1));
  const about = (c: V3, m: Matrix4) => hm.clone().multiply(new Matrix4().makeTranslation(c[0], c[1], c[2])).multiply(m).multiply(new Matrix4().makeTranslation(-c[0], -c[1], -c[2]));
  out[B.jaw].copy(about(FACE.hinge, new Matrix4().makeRotationX(open * FACE.drop)));
  L.jaw = 1;
  // the hair's two bones: from the nape to where the hair hangs (straight down without a swing)
  const nape = V(FACE.nape).applyMatrix4(hm).toArray() as V3;
  const h1 = hair?.[0] ?? along(nape, [0, -1, 0], FACE.hair), h2 = hair?.[1] ?? along(h1, [0, -1, 0], FACE.hair);
  const down = V([0, -1, 0]).applyQuaternion(head).toArray() as V3, d1 = norm(sub(h1, nape)), hq = swing(head.clone().multiply(new Quaternion().setFromAxisAngle(X.set(0, 0, 1), Math.PI)), down, d1);
  set("hair1", nape, hq, len(sub(h1, nape)));
  set("hair2", h1, swing(hq, d1, norm(sub(h2, h1))), len(sub(h2, h1)));
  // the limbs: each bone the one before it swung onto its own direction; a limb's first hangs from the chest or the hips
  const turn = (s: number) => new Quaternion().setFromUnitVectors(Y.set(0, 1, 0), V(armDir(s)));
  const flip = new Quaternion().setFromAxisAngle(Z.set(0, 0, 1), Math.PI);
  for (const [h, s, R] of [["right", -1, "R"], ["left", 1, "L"]] as const) {
    // the hand first: along its fingers (y), its palm's way (z), by what it holds, else as the forearm brings it;
    // its wrist is where that puts it (a thing held lies in the hand's middle, a few centimetres on from the wrist),
    // and the forearm ends there
    const a = p.arm[h], ud = norm(sub(a.elbow, a.shoulder));
    const grip = gripOf(p, h, norm(sub(a.hand, a.elbow)), sx, s, play), fd = norm(sub(grip.wrist, a.elbow));
    const ref = V(armDir(s)).applyQuaternion(chest).toArray() as V3;
    const upper = swing(chest.clone().multiply(turn(s)), ref, ud), fore = swing(upper, ud, fd);
    set(`upper${R}`, a.shoulder, upper, len(sub(a.elbow, a.shoulder))); set(`fore${R}`, a.elbow, fore, len(sub(grip.wrist, a.elbow)));
    // the shoulder's own bone: turned as the chest is, where the pose puts the arm's joint. The shirt's shoulder line
    // and the sleeve's top go with it, so the shoulder is whole however the chest leans or the arm's joint is carried
    // (bound to the chest alone, a leaning singer's and a seated drummer's sleeves stood up off the shirt as pads)
    set(`collar${R}`, a.shoulder, chest);
    set(`hand${R}`, grip.wrist, basis(cross(grip.fingers, grip.palm), grip.fingers, grip.palm));
    // the fingers: each joint turned toward the palm by how far the finger is closed: as a grip closes them (a mic,
    // a stick), else as the part moves them (the pose), else as the role holds them
    const role = CURL[play ?? "none"][s > 0 ? 0 : 1], curls = straight ? STRAIGHT : grip.closed !== undefined ? [grip.closed * 0.85, grip.closed, grip.closed, grip.closed, grip.closed] : p.fingers?.[h] ?? [role * 0.8, role, role, role, role];
    const hm = out[B[`hand${R}`]], side = s > 0 ? 1 : -1, T = HAND.thumb, c0 = clamp01(curls[0] ?? 0);
    const joint = (name: BoneName, m: Matrix4) => { out[B[name]].copy(m); L[name] = 1; return m; };
    const t1 = joint(`thumb${R}1`, hm.clone().multiply(M4.makeTranslation(side * T.at[0], T.at[1], T.at[2])).multiply(M4.makeRotationZ(side * (T.splay[0] + (T.splay[1] - T.splay[0]) * c0))).multiply(M4.makeRotationX(c0 * HAND.thumbBend[0])));
    joint(`thumb${R}2`, t1.clone().multiply(M4.makeTranslation(0, T.l[0], 0)).multiply(M4.makeRotationX(c0 * HAND.thumbBend[1])));
    HAND.finger.forEach((f, i) => {
      const name = FINGER_NAMES[i + 1], c = clamp01(curls[i + 1] ?? 0);
      const k1 = joint(`${name}${R}1`, hm.clone().multiply(M4.makeTranslation(side * f.x, HAND.knuckle + f.y, 0)).multiply(M4.makeRotationX(c * HAND.bend[0])));
      joint(`${name}${R}2`, k1.clone().multiply(M4.makeTranslation(0, f.l[0], 0)).multiply(M4.makeRotationX(c * HAND.bend[1])));
    });
    const l = p.leg[h], td = norm(sub(l.knee, l.hip)), sd = norm(sub(l.ankle, l.knee)), fo = norm(sub(l.toe, l.ankle));
    const legRef = V([0, -1, 0]).applyQuaternion(pelvis).toArray() as V3;
    const thigh = swing(pelvis.clone().multiply(flip), legRef, td), shin = swing(thigh, td, sd);
    set(`thigh${R}`, l.hip, thigh, len(sub(l.knee, l.hip))); set(`shin${R}`, l.knee, shin, len(sub(l.ankle, l.knee)));
    // the foot: as the shin brings it (at rest: forward and a little down), swung onto the pose's own
    const rf = norm([0, -0.05, 0.14]), footRest = new Quaternion().setFromUnitVectors(V([0, -1, 0]), V(rf)).multiply(flip);
    const footRef = V(rf).applyQuaternion(shin.clone().multiply(flip.clone().invert())).toArray() as V3;
    set(`foot${R}`, l.ankle, swing(shin.clone().multiply(flip.clone().invert()).multiply(footRest), footRef, fo));
  }
  return { len: L };
}

/** How a hand is turned and where its wrist is: its fingers' way and its palm's (unit vectors).
 *   a guitar   the left comes round the neck from under it (its palm up to the neck, its fingers out past it); the
 *              right lies over the strings, palm to the face
 *   a stick    (an arm's `dir`) across under the palm, out on the thumb's side and GRIP.stick off the fingers' way,
 *              the palm down to what is struck; the pose's hand is where the stick is held, in the fist's middle
 *   a mic      a hand within GRIP.reach of it closes round it, the thumb toward its head, the palm to it
 *   keys       the palm down, the fingers on along the forearm and a little down (a raised hand: as it comes)
 *   else       as the forearm brings it, palm inward */
function gripOf(p: PersonPose, hand: "right" | "left", fore: V3, across: V3, s: number, play?: Play): { fingers: V3; palm: V3; wrist: V3; /** how far the grip closes the fingers */ closed?: number } {
  const at = p.arm[hand].hand, inward: V3 = [-s * across[0], -s * across[1], -s * across[2]];
  /** the wrist of a hand whose middle holds something at `c`, its fingers closed round it */
  const round = (c: V3, fingers: V3, palm: V3) => ({ fingers, palm, wrist: along(along(c, fingers, -GRIP.along), palm, -GRIP.off), closed: GRIP.closed });
  if (p.guitar) {
    const u = norm(p.guitar.u), f = ortho(p.guitar.f, u, [0, 0, 1]), v = cross(f, u);
    if (hand === "left") return { fingers: f, palm: v, wrist: at };
    const palm: V3 = [-f[0], -f[1], -f[2]];
    return { fingers: ortho(fore, palm, [-v[0], -v[1], -v[2]]), palm, wrist: at };
  }
  const dir = p.arm[hand].dir;
  if (dir) {
    // (a right hand's thumb is on its +x, a left's on its -x: the fingers turn out, away from the thumb)
    const d = norm(dir), palm = ortho([0, -1, 0], d, [0, 0, 1]), q = cross(palm, d), k = Math.sin(GRIP.stick) * -s;
    return round(at, norm([d[0] * Math.cos(GRIP.stick) + q[0] * k, d[1] * Math.cos(GRIP.stick) + q[1] * k, d[2] * Math.cos(GRIP.stick) + q[2] * k]), palm);
  }
  if (p.mic) {
    const span = sub(p.mic.tip, p.mic.back), long = len(span), m = norm(span), t = dot(sub(at, p.mic.back), m), near = along(p.mic.back, m, t), off = sub(near, at);
    if (len(off) < GRIP.reach && t > -0.12 && t < long + 0.04) {
      // round the mic's body (not past its ends), the thumb's side toward its head
      const c = along(p.mic.back, m, Math.max(0.035, Math.min(long - 0.05, t))), palm = len(off) > 0.01 ? ortho(off, m, inward) : ortho(inward, m, [0, 0, 1]);
      const x: V3 = [m[0] * -s, m[1] * -s, m[2] * -s];
      return round(c, cross(palm, x), palm);
    }
  }
  if (play === "keys" && at[1] < p.neck[1]) {
    const fingers = norm([fore[0], Math.min(fore[1], 0) * 0.3 - GRIP.dip, fore[2]]);
    return { fingers, palm: ortho([0, -1, 0], fingers, [0, 0, 1]), wrist: at };
  }
  return { fingers: fore, palm: ortho(inward, fore, [0, 0, 1]), wrist: at };
}

// ---- the skin: rings swept into tubes and rigid pieces, each vertex bound to a bone or two

export interface Ring { c: V3; /** the ring's plane: its across and its front (unit) */ x: V3; z: V3; rx: number; rz: number; /** deeper in front (z > 0) or behind by these much */ front?: number; back?: number; /** its bones: the same all round, or by the angle round it */ w: [number, number][] | ((a: number) => [number, number][]); /** its outline's own shape: a factor on the radius at an angle (0 at +x, a quarter turn at the front) */ shape?: (a: number) => number; /** where a point of it at an angle is turned to round it (an open garment's edges drawn apart: src/figure-wardrobe.ts); as it is without */ turn?: (a: number) => number }
interface Piece { position: number[]; normal: number[]; skinIndex: number[]; skinWeight: number[]; index: number[]; join?: string; /** a point's own tint on its material's colour (the skin's paint: src/head-detail.ts); white without */ color?: number[] }

const bindInto = (si: number[], sw: number[], w: [number, number][]) => { const a = w[0], b = w[1] ?? [0, 0], t = a[1] + b[1] || 1; si.push(a[0], b[0], 0, 0); sw.push(a[1] / t, b[1] / t, 0, 0); };

export class Skin {
  private readonly pieces = new Map<Material, Piece[]>();
  triangles = 0;
  private push(mat: Material, piece: Piece): void { let l = this.pieces.get(mat); if (!l) this.pieces.set(mat, (l = [])); l.push(piece); this.triangles += piece.index.length / 3; }

  /** Rings joined into a tube (`seg` round), closed at an end where asked; `keep`: only the quads it says yes to
   *  (a hairline). */
  tube(mat: Material, rings: Ring[], o: { seg?: number; start?: boolean; end?: boolean; keep?: (ring: number, k: number) => boolean } = {}): void {
    const n = o.seg ?? 16, pos: number[] = [], si: number[] = [], sw: number[] = [], idx: number[] = [];
    const bind = (w: [number, number][]) => bindInto(si, sw, w);
    rings.forEach((r) => {
      for (let k = 0; k < n; k++) {
        const at = (k / n) * Math.PI * 2, a = r.turn ? r.turn(at) : at, c = Math.cos(a), s = Math.sin(a), f = r.shape ? r.shape(a) : 1;
        const dz = s * r.rz * f + (s > 0 ? s * s * (r.front ?? 0) : -s * s * (r.back ?? 0));
        pos.push(r.c[0] + r.x[0] * c * r.rx * f + r.z[0] * dz, r.c[1] + r.x[1] * c * r.rx * f + r.z[1] * dz, r.c[2] + r.x[2] * c * r.rx * f + r.z[2] * dz);
        bind(typeof r.w === "function" ? r.w(a) : r.w);
      }
    });
    for (let i = 0; i + 1 < rings.length; i++) for (let k = 0; k < n; k++) {
      if (o.keep && !o.keep(i, k)) continue;
      const a = i * n + k, b = i * n + ((k + 1) % n), c = a + n, d = b + n;
      idx.push(a, c, b, b, c, d);
    }
    for (const [on, at] of [[o.start, 0], [o.end, rings.length - 1]] as const) {
      if (!on) continue;
      const r = rings[at], v = pos.length / 3;
      pos.push(r.c[0], r.c[1], r.c[2]); bind(typeof r.w === "function" ? r.w(Math.PI / 2) : r.w);
      for (let k = 0; k < n; k++) { const a = at * n + k, b = at * n + ((k + 1) % n); if (at === 0) idx.push(v, a, b); else idx.push(v, b, a); }
    }
    // outward: turn the whole tube inside out if its first face looks at its own middle
    const g = new BufferGeometry();
    g.setAttribute("position", new Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
    const nor = Array.from(g.attributes.normal.array as Float32Array), mid = rings[Math.min(1, rings.length - 1)].c, v0 = idx[0] ?? 0;
    const outward = nor[v0 * 3] * (pos[v0 * 3] - mid[0]) + nor[v0 * 3 + 1] * (pos[v0 * 3 + 1] - mid[1]) + nor[v0 * 3 + 2] * (pos[v0 * 3 + 2] - mid[2]);
    if (outward < 0) { for (let i = 0; i < idx.length; i += 3) { const t = idx[i + 1]; idx[i + 1] = idx[i + 2]; idx[i + 2] = t; } for (let i = 0; i < nor.length; i++) nor[i] = -nor[i]; }
    g.dispose();
    this.push(mat, { position: pos, normal: nor, skinIndex: si, skinWeight: sw, index: idx });
  }

  /** A sheet: `nu` by `nv` points from `f` (each its place and its bones), joined in quads; `loop`: the last column
   *  joined to the first. Its outside is the side away from `mid` (for a closed body: its own outside). A row that is
   *  all one point (a pole) has one normal. `join`: sheets of one name are shaded as one surface where their points
   *  meet (a cap and what goes on from its edge). */
  sheet(mat: Material, nu: number, nv: number, f: (i: number, j: number) => { p: V3; w: [number, number][]; c?: V3 }, o: { loop?: boolean; mid: V3; join?: string }): void {
    const pos: number[] = [], si: number[] = [], sw: number[] = [], idx: number[] = [], col: number[] = [];
    let painted = false;
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const v = f(i, j); pos.push(v.p[0], v.p[1], v.p[2]); bindInto(si, sw, v.w); col.push(...(v.c ?? [1, 1, 1])); painted ||= !!v.c; }
    const at = (v: number): V3 => [pos[v * 3] - o.mid[0], pos[v * 3 + 1] - o.mid[1], pos[v * 3 + 2] - o.mid[2]];
    let volume = 0;
    for (let j = 0; j + 1 < nv; j++) for (let i = 0; i < (o.loop ? nu : nu - 1); i++) {
      const a = j * nu + i, b = j * nu + ((i + 1) % nu), c = a + nu, d = b + nu;
      for (const [p, q, r] of [[a, c, b], [b, c, d]]) { const P = at(p), Q = at(q), R = at(r); volume += dot(P, cross(Q, R)); idx.push(p, q, r); }
    }
    if (volume < 0) for (let i = 0; i < idx.length; i += 3) { const t = idx[i + 1]; idx[i + 1] = idx[i + 2]; idx[i + 2] = t; }
    const g = new BufferGeometry();
    g.setAttribute("position", new Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
    const nor = Array.from(g.attributes.normal.array as Float32Array);
    g.dispose();
    for (let j = 0; j < nv; j++) {
      const v0 = j * nu;
      let pole = true;
      for (let i = 1; i < nu && pole; i++) for (let k = 0; k < 3; k++) if (Math.abs(pos[(v0 + i) * 3 + k] - pos[v0 * 3 + k]) > 1e-7) pole = false;
      if (!pole) continue;
      const sum: V3 = [0, 0, 0];
      for (let i = 0; i < nu; i++) for (let k = 0; k < 3; k++) sum[k] += nor[(v0 + i) * 3 + k];
      const n = norm(sum);
      for (let i = 0; i < nu; i++) for (let k = 0; k < 3; k++) nor[(v0 + i) * 3 + k] = n[k];
    }
    this.push(mat, { position: pos, normal: nor, skinIndex: si, skinWeight: sw, index: idx, join: o.join, color: painted ? col : undefined });
  }

  /** The sheets of one name, shaded as one surface: points in one place share one normal. */
  private joinUp(): void {
    const at = new Map<string, { n: number[]; i: number }[]>();
    for (const list of this.pieces.values()) for (const p of list) {
      if (!p.join) continue;
      for (let i = 0; i < p.position.length; i += 3) { const key = `${p.join}:${Math.round(p.position[i] * 1e5)},${Math.round(p.position[i + 1] * 1e5)},${Math.round(p.position[i + 2] * 1e5)}`; let l = at.get(key); if (!l) at.set(key, (l = [])); l.push({ n: p.normal, i }); }
    }
    for (const l of at.values()) {
      if (l.length < 2) continue;
      const sum = norm(l.reduce<V3>((s, v) => [s[0] + v.n[v.i], s[1] + v.n[v.i + 1], s[2] + v.n[v.i + 2]], [0, 0, 0]));
      for (const v of l) { v.n[v.i] = sum[0]; v.n[v.i + 1] = sum[1]; v.n[v.i + 2] = sum[2]; }
    }
  }

  /** A piece that moves whole with one bone: a geometry, placed by `m`; `tint`: its own tint on its material's colour. */
  rigid(mat: Material, geo: BufferGeometry, bone: number, m?: Matrix4, tint?: V3): void {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    if (m) g.applyMatrix4(m);
    const n = g.attributes.position.count, si: number[] = [], sw: number[] = [], idx: number[] = [];
    for (let i = 0; i < n; i++) { si.push(bone, 0, 0, 0); sw.push(1, 0, 0, 0); idx.push(i); }
    this.push(mat, { position: Array.from(g.attributes.position.array as Float32Array), normal: Array.from(g.attributes.normal.array as Float32Array), skinIndex: si, skinWeight: sw, index: idx, color: tint ? Array.from({ length: n * 3 }, (_, i) => tint[i % 3]) : undefined });
    g.dispose(); geo.dispose();
  }

  /** A skinned mesh a material, on the one skeleton. */
  build(skeleton: Skeleton): SkinnedMesh[] {
    this.joinUp();
    const out: SkinnedMesh[] = [];
    for (const [mat, list] of this.pieces) {
      const pos: number[] = [], nor: number[] = [], si: number[] = [], sw: number[] = [], idx: number[] = [], col: number[] = [];
      for (const p of list) { const base = pos.length / 3; pos.push(...p.position); nor.push(...p.normal); si.push(...p.skinIndex); sw.push(...p.skinWeight); for (const i of p.index) idx.push(base + i); if (p.color) col.push(...p.color); else for (let i = 0; i < p.position.length; i++) col.push(1); }
      const g = new BufferGeometry();
      g.setAttribute("position", new Float32BufferAttribute(pos, 3)); g.setAttribute("normal", new Float32BufferAttribute(nor, 3));
      g.setAttribute("uv", new Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
      g.setAttribute("color", new Float32BufferAttribute(col, 3));
      g.setAttribute("skinIndex", new Uint16BufferAttribute(si, 4)); g.setAttribute("skinWeight", new Float32BufferAttribute(sw, 4));
      g.setIndex(idx);
      const mesh = new SkinnedMesh(g, mat);
      mesh.bind(skeleton, new Matrix4());
      mesh.frustumCulled = false;
      out.push(mesh);
    }
    return out;
  }
}

/** A builder's measures: what differs between a man's and a woman's (metres; the joints are the pose's either way). */
export const BUILD = {
  m: { hip: 0.172, waist: 0.156, ribs: 0.176, chest: 0.196, shoulder: 0.2, depth: 0.118, bust: 0, arm: 1, thigh: 0.088, seat: 0.012, neck: 0.94 },
  f: { hip: 0.184, waist: 0.134, ribs: 0.156, chest: 0.176, shoulder: 0.178, depth: 0.106, bust: 0.036, arm: 0.86, thigh: 0.09, seat: 0.02, neck: 0.84 },
};
/** half the shirt's width over the shoulders, whatever the build: out past the arms' joints (REST: 0.19) by an arm's
 *  own thickness, so the shirt's shoulder is a rounded end over the top of the arm and the sleeve comes out from under
 *  it. (Ending at the joint, the sleeve's own top stood beside the shirt as a ball: a shoulder pad.) */
const YOKE = 0.246;
const X1: V3 = [1, 0, 0], Y1: V3 = [0, 1, 0], Z1: V3 = [0, 0, 1];
const smooth = (t: number) => { const u = Math.max(0, Math.min(1, t)); return u * u * (3 - 2 * u); };

/** A player's rebuilt figure, in its own group (as src/figure-model.ts buildFigure: add the group where the player
 *  stands; `draw` poses it). */
export function buildFigureDetail(M: PersonMaterials, look: PersonLook): Figure & { triangles: number; bones: Bone[]; fine: Group; fineTriangles: number } {
  // (`fine`: the small detail, on the same bones, drawn only where a shot is close: SMALL)
  const group = new Group(), skin = new Skin(), fine = new Skin(), b = BUILD[look.build], R = REST, proud = SMALL.proud;
  const restM = BONES.map(() => new Matrix4()), rest = boneFrames(R, restM, null, undefined, undefined, true);
  // (the rest's own lengths, so a rest bone is not stretched; the fingers straight)
  boneFrames(R, restM, rest, undefined, undefined, true);
  // (what they wear, where it is not the T-shirt, the jeans and the boots: src/figure-wardrobe.ts)
  const o = look.outfit ?? null, plan = o ? planOf(o) : null;

  // ---- the torso: the shirt, from the belt it is tucked in at to the collar; the jeans' seat under it (a hem
  // hanging over the hips went through the jeans as the hips and the thighs moved)
  // (over the shoulders the shirt's ends are the shoulders' own: by how far out a point of a ring is, how high the
  // ring, and not the collar's small rings)
  const yoke = (y: number, w: number) => smooth((y - 1.34) / 0.07) * smooth((w - 0.09) / 0.07);
  const torso = (y: number, w: number, d: number, o: Partial<Ring> = {}): Ring => ({ c: [0, y, 0], x: X1, z: Z1, rx: w, rz: d, w: yoke(y, w) > 0 ? (a: number) => { const k = yoke(y, w) * smooth((Math.abs(Math.cos(a)) - 0.5) / 0.4); return [[B.chest, 1 - k], [Math.cos(a) > 0 ? B.collarL : B.collarR, k]]; } : [[B.pelvis, 1 - smooth((y - 1.0) / 0.2)], [B.chest, smooth((y - 1.0) / 0.2)]], ...o });
  // a woman's chest: the shirt hangs from the fullest ring across to the other side, one drape and not two shapes
  const drape = (y: number) => b.bust * Math.exp(-(((y - 1.3) / 0.075) ** 2));
  const chestShape = (y: number) => (a: number) => 1 + (Math.sin(a) > 0 ? 0.06 * Math.sin(a) ** 2 * Math.cos(a) ** 2 * (drape(y) > 0 ? 3 : 0) : 0);
  const T: Tailor | null = o ? { skin, fine, M, o, fem: look.build === "f", b, yoke: YOKE, torso, drape, B } : null;
  if (o?.top !== "sleeveless") skin.tube(M.shirt, [
    torso(0.95, b.hip - 0.012, b.depth - 0.012), torso(0.992, b.waist + 0.006, b.depth - 0.012), torso(1.012, b.waist + 0.013, b.depth - 0.005), torso(1.06, b.waist, b.depth - 0.012), torso(1.16, (b.waist + b.ribs) / 2, b.depth - 0.006, { front: drape(1.16) }),
    torso(1.23, b.ribs, b.depth, { front: drape(1.23), shape: chestShape(1.23) }), torso(1.3, b.chest, b.depth + 0.004, { front: drape(1.3), shape: chestShape(1.3) }), torso(1.36, (b.chest + b.shoulder) / 2, b.depth, { front: drape(1.36) }),
    torso(1.392, YOKE - 0.014, 0.104), torso(1.42, YOKE, 0.098), torso(1.44, YOKE - 0.018, 0.09), torso(1.455, YOKE - 0.06, 0.082), torso(1.467, 0.115, 0.07), torso(1.476, 0.066, 0.062), torso(1.48, 0.058 * b.neck, 0.058 * b.neck),
  ], { seg: 24, start: true });
  const jeans = !plan || !plan.bare;
  if (jeans) {
    skin.tube(M.jeans, [torso(0.99, b.waist + 0.012, b.depth - 0.006), torso(0.94, b.hip - 0.002, b.depth + b.seat * 0.2, { back: b.seat }), torso(0.875, b.hip - 0.006, b.depth - 0.004, { back: b.seat * 0.5 }), torso(0.84, b.hip * 0.72, b.depth * 0.8)], { seg: 24, end: true });
    skin.tube(M.belt, [torso(0.994, b.waist + 0.016, b.depth - 0.002), torso(0.962, b.hip + 0.001, b.depth + 0.004)], { seg: 24 });
    skin.rigid(M.metal, new RoundedBoxGeometry(0.044, 0.034, 0.008, 2, 0.003), B.pelvis, new Matrix4().makeTranslation(0, 0.978, b.depth + 0.002));
  }
  if (T) { wearTorso(T); wearBody(T); }
  // small detail: the collar's rib round the neck's opening; the belt's loops; the fly's stitching down the front
  const top = 0.058 * b.neck;
  fine.tube(M.trim, [torso(1.4735, 0.0675 + proud, 0.0635 + proud), torso(1.4805, top + 0.009, top + 0.007), torso(1.487, top + proud, top + proud)], { seg: 24 });
  const beltX = (b.waist + 0.016 + b.hip + 0.001) / 2 + proud, beltZ = b.depth + 0.001 + proud;
  if (jeans) for (const a of SMALL.loop.at) {
    const x = Math.cos(a) * beltX, z = Math.sin(a) * beltZ, out = Math.atan2(Math.cos(a) / beltX, Math.sin(a) / beltZ);
    fine.rigid(M.jeans, new BoxGeometry(...SMALL.loop.size), B.pelvis, new Matrix4().makeRotationY(out).setPosition(x, 0.978, z));
  }
  if (jeans) fine.tube(M.stitch, [torso(0.956, b.hip - 0.001, b.depth + b.seat * 0.2 + proud), torso(0.94, b.hip - 0.002 + proud, b.depth + b.seat * 0.2 + proud), torso(0.875, b.hip - 0.006 + proud, b.depth - 0.004 + proud)], { seg: SMALL.fly, keep: (_r, k) => k === SMALL.fly / 4 });

  // ---- the limbs: rings along a bone and the next, their weights crossing at the joint (0 to 1 the first bone, 1 to
  // 2 the second)
  for (const [h, s, Rn] of [["right", -1, "R"], ["left", 1, "L"]] as const) {
    const A = R.arm[h], G = R.leg[h], k = b.arm, ud = norm(sub(A.elbow, A.shoulder));
    const upper = B[`upper${Rn}`], fore = B[`fore${Rn}`], hand = B[`hand${Rn}`], collar = B[`collar${Rn}`], thigh = B[`thigh${Rn}`], shin = B[`shin${Rn}`], foot = B[`foot${Rn}`];
    // the arm: the skin from under the sleeve to the wrist (the forearm's rings go on from the elbow), then the sleeve
    // (the shoulder's top is the shoulder's own bone's: the sleeve's first rings go with it, so a raised arm carries
    // no ball round)
    const armRing = (t: number, rx: number, rz: number): Ring => { const onFore = t > 1, c = onFore ? along(A.elbow, ud, (t - 1) * 0.33) : along(A.shoulder, ud, t * 0.32), w = smooth((t - 0.82) / 0.36), top = 1 - smooth((t + 0.07) / 0.2); return { c, x: ortho(X1, ud, Z1), z: cross(ortho(X1, ud, Z1), ud), rx: rx * k, rz: rz * k, w: top > 0 ? [[collar, top], [upper, 1 - top]] : [[upper, 1 - w], [fore, w]] }; };
    skin.tube(M.skin, [armRing(0.3, 0.046, 0.046), armRing(0.6, 0.045, 0.044), armRing(0.9, 0.04, 0.038), armRing(1.0, 0.039, 0.037), armRing(1.12, 0.041, 0.038), armRing(1.35, 0.043, 0.039), armRing(1.65, 0.036, 0.032), armRing(1.84, 0.029, 0.024), armRing(1.9, 0.028, 0.023)], { seg: 14, end: true });
    if (!plan || plan.teeSleeve) skin.tube(M.shirt, [armRing(-0.032, 0.014, 0.014), armRing(-0.018, 0.031, 0.031), armRing(0.01, 0.045, 0.045), armRing(0.07, 0.054, 0.053), armRing(0.16, 0.057, 0.055), armRing(0.42, 0.056, 0.054), armRing(0.5, 0.057, 0.055)], { seg: 14, start: true });
    // small detail: the sleeve's hem, a band round its end (where the T-shirt's own short sleeve is what shows)
    if (!plan || plan.hem) fine.tube(M.trim, [armRing(SMALL.hem[0], 0.0565 + proud, 0.0545 + proud), armRing(SMALL.hem[0] + 0.015, 0.057 + proud * 1.25, 0.055 + proud * 1.25), armRing(0.5, 0.057 + proud * 1.25, 0.055 + proud * 1.25), armRing(SMALL.hem[1], 0.056, 0.054)], { seg: 14 });
    // the hand: a palm, four fingers curled, a thumb; the fret hand more open round the neck, the other closed on a pick
    handInto(skin, M.skin, { hand, joints: FINGER_NAMES.map((f) => [B[`${f}${Rn}1`], B[`${f}${Rn}2`]] as [number, number]) }, restM);
    // small detail: a nail on each fingertip's back (the side away from the palm), a hair proud of it
    FINGER_NAMES.forEach((f, i) => {
      const m = i === 0 ? HAND.thumb : HAND.finger[i - 1], r = m.r * 0.92, l = m.l[1] - r, bone = B[`${f}${Rn}2`], N = SMALL.nail;
      // (a flattened ball: a nail's own rounded outline, in a few dozen triangles)
      fine.rigid(M.nail, new SphereGeometry(1, 8, 5).scale((r * N.wide) / 2, (r * N.long) / 2, N.thick / 2), bone, restM[bone].clone().multiply(new Matrix4().makeTranslation(0, l - r * N.back, -(r * 0.9 - 0.0006))));
    });
    // the leg: the jeans from the hip to the ankle, a cuff; the boot
    const ld = norm(sub(G.knee, G.hip)), lx = ortho(X1, ld, Z1), lz = cross(lx, ld);
    const legRing = (t: number, rx: number, rz: number): Ring => { const c = t > 1 ? along(G.knee, ld, (t - 1) * 0.42) : along(G.hip, ld, t * 0.44), w = smooth((t - 0.85) / 0.3); return { c, x: lx, z: lz, rx, rz, w: [[thigh, 1 - w], [shin, w]] }; };
    if (jeans) skin.tube(M.jeans, [legRing(-0.12, 0.05, 0.05), legRing(-0.04, b.thigh, b.thigh + 0.006), legRing(0.2, b.thigh - 0.004, b.thigh + 0.004), legRing(0.6, 0.07, 0.074), legRing(0.92, 0.06, 0.063), legRing(1.0, 0.059, 0.062), legRing(1.1, 0.057, 0.06), legRing(1.4, 0.055, 0.057), legRing(1.75, 0.047, 0.049), legRing(1.9, 0.05, 0.052), legRing(1.93, 0.05, 0.052)], { seg: 16, start: true, end: true });
    // small detail: the outer seam down the leg (a strip of the jeans' own rings, on the side away from the other
    // leg), and the hem's stitching round the ankle
    const outer = s > 0 ? 0 : SMALL.seam / 2;
    if (jeans) fine.tube(M.stitch, [legRing(-0.04, b.thigh + proud, b.thigh + 0.006 + proud), legRing(0.2, b.thigh - 0.004 + proud, b.thigh + 0.004 + proud), legRing(0.6, 0.07 + proud, 0.074 + proud), legRing(0.92, 0.06 + proud, 0.063 + proud), legRing(1.0, 0.059 + proud, 0.062 + proud), legRing(1.1, 0.057 + proud, 0.06 + proud), legRing(1.4, 0.055 + proud, 0.057 + proud), legRing(1.75, 0.047 + proud, 0.049 + proud), legRing(1.9, 0.05 + proud, 0.052 + proud)], { seg: SMALL.seam, keep: (_r, k) => k === outer });
    if (jeans) fine.tube(M.stitch, [legRing(SMALL.cuff[0], 0.0494 + proud, 0.0514 + proud), legRing(SMALL.cuff[1], 0.0497 + proud, 0.0517 + proud)], { seg: 16 });
    // the boot: its shaft up the ankle, the foot's own shape and a sole, along the foot's bone
    const fd = norm(sub(G.toe, G.ankle)), fx = ortho(X1, fd, X1), fz = cross(fx, fd);
    const bootRing = (t: number, rx: number, rz: number, lift = 0): Ring => ({ c: along(along(G.ankle, fd, t), fz, lift), x: fx, z: fz, rx, rz, w: [[foot, 1]] });
    const boots = o?.shoes !== "sneakers";
    if (boots) skin.tube(M.boot, [bootRing(-0.075, 0.03, 0.02, -0.012), bootRing(-0.06, 0.042, 0.036, -0.004), bootRing(0, 0.045, 0.043), bootRing(0.07, 0.047, 0.036, -0.004), bootRing(0.13, 0.046, 0.03, -0.006), bootRing(0.17, 0.04, 0.026, -0.008), bootRing(0.195, 0.026, 0.02, -0.01)], { seg: 14, start: true, end: true });
    // (the shaft goes up inside the jeans' leg: a hair wider than the leg, its open top stood round the jeans as a
    // jagged collar, and the jeans came out through it lower down)
    if (boots) skin.tube(M.boot, [{ c: along(G.ankle, [0, 1, 0], 0.11), x: X1, z: Z1, rx: 0.044, rz: 0.046, w: [[shin, 1]] }, { c: along(G.ankle, [0, 1, 0], 0.02), x: X1, z: Z1, rx: 0.047, rz: 0.05, w: [[shin, 0.5], [foot, 0.5]] }, { c: along(G.ankle, [0, 1, 0], -0.03), x: X1, z: Z1, rx: 0.044, rz: 0.046, w: [[foot, 1]] }], { seg: 14 });
    // small detail: the sole (the boot's own rings a hair bigger, their underside only: a ring's front is the
    // foot's underside), and the laces across the instep
    if (boots) fine.tube(M.sole, [bootRing(-0.075, 0.03 + proud, 0.02 + proud, -0.012), bootRing(-0.06, 0.042 + proud, 0.036 + proud, -0.004), bootRing(0, 0.045 + proud, 0.043 + proud), bootRing(0.07, 0.047 + proud, 0.036 + proud, -0.004), bootRing(0.13, 0.046 + proud, 0.03 + proud, -0.006), bootRing(0.17, 0.04 + proud, 0.026 + proud, -0.008), bootRing(0.195, 0.026 + proud, 0.02 + proud, -0.01)], { seg: 14, keep: (_r, k) => k >= 2 && k <= 4 });
    for (const t of boots ? SMALL.laces : []) {
      // (the instep there: between the boot's rings at 0, 0.07 and 0.13 along the foot)
      const u = t < 0.07 ? t / 0.07 : (t - 0.07) / 0.06, rz = t < 0.07 ? 0.043 + (0.036 - 0.043) * u : 0.036 + (0.03 - 0.036) * u, lift = t < 0.07 ? -0.004 * u : -0.004 - 0.002 * u;
      const at = along(along(G.ankle, fd, t), fz, lift - rz - 0.001);
      fine.rigid(M.sole, new BoxGeometry(...SMALL.lace), foot, new Matrix4().makeBasis(V(fx), V(fz).negate(), V(fd)).setPosition(at[0], at[1], at[2]));
    }
    if (T) wearSide(T, { s, armRing, legRing, bootRing, thigh });
  }

  // ---- the neck, and the head on it (src/head-detail.ts)
  const neck = (y: number, z: number, rx: number, rz: number, w: [number, number][]): Ring => ({ c: [0, y, z], x: X1, z: Z1, rx: rx * b.neck, rz: rz * b.neck, w });
  skin.tube(M.skin, [neck(1.44, -0.004, 0.056, 0.056, [[B.chest, 1]]), neck(1.5, 0.002, 0.05, 0.052, [[B.chest, 0.5], [B.neck, 0.5]]), neck(1.56, 0.008, 0.049, 0.053, [[B.neck, 0.4], [B.head, 0.6]]), neck(1.6, 0.01, 0.05, 0.054, [[B.head, 1]])], { seg: 16 });
  buildHead(skin, M, { fem: look.build === "f", hair: look.hair }, R.head, { head: B.head, jaw: B.jaw, hair1: B.hair1, hair2: B.hair2 });
  if (T) wearHead(T, R.head, B.head, look.hair);

  // ---- the skeleton, bound at the rest
  const bones = BONES.map((name) => { const bone = new Bone(); bone.name = name; bone.matrixAutoUpdate = false; group.add(bone); return bone; });
  const skeleton = new Skeleton(bones, restM.map((m) => m.clone().invert()));
  bones.forEach((bone, i) => bone.matrix.copy(restM[i]));
  for (const mesh of skin.build(skeleton)) group.add(mesh);
  const small = new Group();
  small.name = "small-detail";
  for (const mesh of fine.build(skeleton)) small.add(mesh);
  group.add(small);

  // ---- a drummer's sticks, a guitarist's strap: drawn where the pose puts them, each frame
  // (a strap lies on what is worn: further out over a hoodie or a jacket)
  const strap = look.strap ? strapOf(M.strap, o && plan ? plan.top + WEAR.lift[o.over] : 0) : null;
  if (strap) group.add(strap.mesh);
  const sticks = look.stick ? (["right", "left"] as const).map((h) => ({ h, stick: stickOf(M.stick, look.stick!) })) : [];
  for (const s of sticks) group.add(s.stick.group);
  const frames = BONES.map(() => new Matrix4());
  // the hair's swing: two points hanging from the nape, carried by their own speed and pulled down, over the time
  // between one drawing and the next: the song's (so a show drawn frame by frame for a video swings as a played one
  // does), the wall's clock where none is given. A jump in time (a seek, a loop) hangs it straight again; no time
  // gone (a paused show) leaves it where it is.
  const hang: { p: V3[]; v: V3[]; last: number } = { p: [], v: [], last: NaN };
  return {
    group, triangles: skin.triangles, bones, fine: small, fineTriangles: fine.triangles,
    draw(p: FigurePose, t?: number) {
      const pose = p as PersonPose;
      let hair: [V3, V3] | undefined;
      if (hairHangs(look.hair)) {
        // (the frames once without the swing, for where the nape is)
        boneFrames(pose, frames, rest, undefined, look.play);
        const nape = new Vector3().setFromMatrixPosition(frames[B.hair1]).toArray() as V3, now = t ?? performance.now() / 1000, gone = now - hang.last, dt = Math.max(1 / 240, Math.min(1 / 20, gone));
        hang.last = now;
        if (!(gone >= 0 && gone <= SWING.jump)) { hang.p = [along(nape, [0, -1, 0], FACE.hair), along(nape, [0, -1, 0], FACE.hair * 2)]; hang.v = [[0, 0, 0], [0, 0, 0]]; }
        let from = nape;
        for (let i = 0; i < 2 && gone > 0; i++) {
          const q = hang.p[i], v = hang.v[i];
          for (let k = 0; k < 3; k++) { v[k] = v[k] * Math.exp(-dt * 5) + (k === 1 ? -14 * dt : 0); q[k] += v[k] * dt; }
          // held to its length from the point above, and out of the head and the back (behind the nape's own line)
          const d = norm(sub(q, from)), kept = along(from, d, FACE.hair);
          for (let k = 0; k < 3; k++) { v[k] += (kept[k] - q[k]) / dt * 0.5; q[k] = kept[k]; }
          from = q;
        }
        hair = [hang.p[0], hang.p[1]];
      }
      boneFrames(pose, frames, rest, hair, look.play);
      bones.forEach((bone, i) => { bone.matrix.copy(frames[i]); bone.matrixWorldNeedsUpdate = true; });
      if (strap) strap.draw(pose, frames);
      for (const s of sticks) s.stick.draw(pose.arm[s.h].hand, pose.arm[s.h].dir);
    },
  };
}

/** A hand on its bones: a palm on the hand's own, and four fingers and a thumb, each two rounded lengths on its two
 *  joints' bones, built straight at the rest (the pose closes them: boneFrames). A right hand is a left hand's
 *  mirror: its thumb and its first finger on the other side (the owner, 2026-11-20, of the first cut, which built
 *  two left hands: "the bassist and guitarist's right hands are backwards?"). At the rest both thumbs are to the
 *  front. */
function handInto(skin: Skin, mat: Material, bones: { hand: number; joints: [number, number][] }, restM: Matrix4[]): void {
  const frame = restM[bones.hand];
  const X = new Vector3().setFromMatrixColumn(frame, 0).toArray() as V3, Y = new Vector3().setFromMatrixColumn(frame, 1).toArray() as V3, Z = new Vector3().setFromMatrixColumn(frame, 2).toArray() as V3, O = new Vector3().setFromMatrixPosition(frame).toArray() as V3;
  // the palm: narrower at the wrist, broadest at the knuckles, thinner toward them
  const palm = (y: number, rx: number, rz: number): Ring => ({ c: along(O, Y, y), x: X, z: Z, rx, rz, w: [[bones.hand, 1]] });
  skin.tube(mat, [palm(-0.047, 0.02, 0.011), palm(-0.04, 0.027, 0.014), palm(-0.015, 0.034, 0.0155), palm(0.02, 0.039, 0.0145), palm(0.042, 0.04, 0.012), palm(0.05, 0.037, 0.009)], { seg: 14, start: true, end: true });
  // a length of a finger on its bone: round at both ends, its full thickness from its joint to the next (so a
  // finger is whole across a joint, straight or bent: lengths that narrowed to their joints read as a string of
  // beads), a fingertip's round end at the finger's end
  const length = (bone: number, l: number, r: number) => skin.rigid(mat, new CapsuleGeometry(r, l, 3, 8).scale(1, 1, 0.9).translate(0, l / 2, 0), bone, restM[bone]);
  bones.joints.forEach(([one, two], i) => {
    const f = i === 0 ? HAND.thumb : HAND.finger[i - 1];
    length(one, f.l[0], f.r); length(two, f.l[1] - f.r * 0.92, f.r * 0.92);
  });
}

/** A drummer's stick: a tapered shaft and its bead, from a few centimetres behind where it is held to its tip, the
 *  way the pose holds it (none drawn where the pose gives no way). */
export const STICK = { butt: 0.05, thick: 0.0075, thin: 0.0045, bead: 0.0065 };
function stickOf(mat: Material, long: number): { group: Group; draw(hand: V3, dir?: V3): void } {
  const group = new Group(), shaft = new Mesh(new CylinderGeometry(STICK.thin, STICK.thick, long + STICK.butt, 10).translate(0, (long + STICK.butt) / 2 - STICK.butt, 0), mat);
  const bead = new Mesh(new SphereGeometry(STICK.bead, 10, 8).scale(1, 1.5, 1).translate(0, long, 0), mat);
  group.add(shaft, bead);
  const q = new Quaternion(), up = new Vector3(0, 1, 0), d = new Vector3();
  return {
    group,
    draw(hand, dir) {
      group.visible = !!dir;
      if (!dir) return;
      group.position.set(hand[0], hand[1], hand[2]);
      group.quaternion.copy(q.setFromUnitVectors(up, d.set(dir[0], dir[1], dir[2]).normalize()));
    },
  };
}

/** A guitar's strap: a ribbon from the guitar's upper horn, over the left shoulder, round the back to its tail. */
function strapOf(mat: Material, lift = 0): { mesh: Mesh; draw(p: PersonPose, frames: Matrix4[]): void } {
  const N = 28, W = 0.05, g = new BufferGeometry(), pos = new Float32Array((N + 1) * 2 * 3), idx: number[] = [];
  // (one face a quad: its material is drawn on both sides)
  for (let i = 0; i < N; i++) { const a = i * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
  g.setAttribute("position", new Float32BufferAttribute(pos, 3)); g.setAttribute("normal", new Float32BufferAttribute(new Float32Array(pos.length), 3));
  g.setAttribute("uv", new Float32BufferAttribute(new Float32Array((N + 1) * 4), 2)); g.setIndex(idx);
  const plain = new Mesh(g, mat);
  plain.frustumCulled = false;
  const P = new Vector3();
  return {
    mesh: plain,
    draw(p, frames) {
      if (!p.guitar) { plain.visible = false; return; }
      plain.visible = true;
      const u = norm(p.guitar.u), f = ortho(p.guitar.f, u, Z1), v = cross(f, u), on = (x: number, y: number, z: number): V3 => [p.guitar!.at[0] + u[0] * x + v[0] * y + f[0] * z, p.guitar!.at[1] + u[1] * x + v[1] * y + f[1] * z, p.guitar!.at[2] + u[2] * x + v[2] * y + f[2] * z];
      const chest = frames[B.chest], pt = (x: number, y: number, z: number): V3 => P.set(x, y, z).applyMatrix4(chest).toArray() as V3;
      // (the chest's bone is at the spine's middle: its own heights are from there)
      const way: V3[] = [on(0.2, 0.1, -0.01), pt(0.14, 0.17, 0.105), pt(0.125, 0.262, 0.0), pt(0.06, 0.17, -0.128), pt(-0.11, -0.05, -0.128), pt(-0.19, -0.2, -0.05), on(-0.25, 0, -0.012)];
      // a smooth line through them, a ribbon across it, lying flat on the body (its width across the line and the way out from the spine)
      const mid = P.set(0, 0.25, 0).applyMatrix4(chest).clone();
      for (let i = 0; i <= N; i++) {
        const t = (i / N) * (way.length - 1), k = Math.min(way.length - 2, Math.floor(t)), w = t - k;
        const a = way[Math.max(0, k - 1)], b0 = way[k], c = way[k + 1], d = way[Math.min(way.length - 1, k + 2)];
        const cr = (j: number) => 0.5 * (2 * b0[j] + (c[j] - a[j]) * w + (2 * a[j] - 5 * b0[j] + 4 * c[j] - d[j]) * w * w + (3 * b0[j] - a[j] - 3 * c[j] + d[j]) * w * w * w);
        const tan = norm([c[0] - a[0] + (d[0] - b0[0]) * w, c[1] - a[1] + (d[1] - b0[1]) * w, c[2] - a[2] + (d[2] - b0[2]) * w]);
        const at: V3 = [cr(0), cr(1), cr(2)], out = ortho(sub(at, mid.toArray() as V3), tan, Z1), acr = cross(tan, out);
        for (const [j, s] of [[0, -1], [1, 1]] as const) { const o = (i * 2 + j) * 3; pos[o] = at[0] + acr[0] * s * W / 2 + out[0] * (0.006 + lift); pos[o + 1] = at[1] + acr[1] * s * W / 2 + out[1] * (0.006 + lift); pos[o + 2] = at[2] + acr[2] * s * W / 2 + out[2] * (0.006 + lift); }
      }
      (g.attributes.position as Float32BufferAttribute).set(pos); g.attributes.position.needsUpdate = true;
      g.computeVertexNormals();
    },
  };
}
