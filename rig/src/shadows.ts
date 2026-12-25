// Real shadows (the owner, 2026-11-20, of what was left on the graphics: "lets do the fingers and real shadows").
// Until now a surface was lit by every cone it stood in, whatever stood between (src/shine.ts): a singer threw no
// shadow on the deck, a guitar none on the shirt behind it, an arm none across the chest.
//
// A shadow needs, for each lamp, what the lamp sees: a depth map from its lens along its beam. The room has a hundred
// cones, so only the few that light the band most cast: SHADOW.slots of them, chosen each frame by the light each puts
// on the players (the band's follow spots first, as they are on their players all song), held against a challenger
// until it is clearly brighter, and faded in and out, so a lamp taking a map over is never a pop. Their maps sit side
// by side in one strip of depth texture; a lamp's slot is in the light buffer beside its radiance (lights.ts: the
// fourth number of its third row), so a surface's lamp loop (shine.ts) finds a lamp's map as it finds its colour.
//
//   what casts      the band and what stands on the stage (the players, the kit, the backline, the booth): everything
//                   tagged with SHADOW_LAYER. Not the crowd, the trusses or the room.
//   what is shaded  the deck, the stage's objects and the players (the materials given a ShadowSource). Not the crowd
//                   (nothing of the band's stands between it and a lamp that lights it). The haze only where the
//                   page asks (`?hazeshadows=1`; airSeen, in the haze's own pass: src/volumetrics.ts): a lamp with
//                   a map then lights the air only where it sees it, so its beam ends in the air behind whoever it
//                   hit. Built 2026-11-20 (the owner's go-ahead on the graphics' leftovers) and left off: the lamps
//                   with maps are the ones on the band, whose beams end on the deck a metre or two behind a player,
//                   so there is little air in a shadow to darken, and the looks cost the haze's pass half a
//                   millisecond.
//
// The edge of a shadow is filtered over sixteen texels of the map, weighted so it moves smoothly as its caster does
// (a tent over a grid `stride` texels apart). And it widens with the distance from what casts it, as a real lamp's
// does (its lens has a width: the owner's go-ahead on the graphics' leftovers, 2026-11-20): where a foot meets the
// deck the edge is the map's own fineness (the four texels round the point), and from a head two metres up it is the
// whole of the wide filter, by how far the caster stands before the surface (the sixteen texels' own word on it) and
// the lens's width (SHADOW.lens). Before, every edge was one width, about 2 cm (SHADOW.soft); `widen` off draws it so.
import { DepthTexture, RenderTarget, PerspectiveCamera, Vector3, Vector4, Box3, Sphere, DoubleSide, FloatType, WebGPUCoordinateSystem, type Object3D } from "three";
import { MeshBasicNodeMaterial } from "three/webgpu";
import { uniformArray, texture, If, int, ivec2, float, dot, cross, max, min, clamp, floor, step, mix, smoothstep, sqrt } from "three/tsl";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyNode = any;
export type V3 = [number, number, number];
interface Vec4 { x: number; y: number; z: number; w: number }
/** The lamps as the maps read them (lights.ts LightBuffer): three rows a lamp, the rig's own heads the first
 *  `count` of them, `lit` in the shaders' loop this frame. */
export interface Lamps { readonly data: Vec4[]; readonly count: number; readonly lit: number }

/** The layer of what casts a shadow (tagCasters): the lamps' maps draw this layer alone. */
export const SHADOW_LAYER = 3;

export const SHADOW = {
  /** the lamps that cast at once, and each one's map across (texels) */
  slots: 6, size: 1024,
  /** a map's near and far planes (metres from the lens: a floor lamp stands this near a wedge or an amp) */
  near: 0.3, far: 80,
  /** a map's field over its cone's own: the filter reaches a little past the cone's edge */
  margin: 1.04,
  /** a cone wider than this (the tangent of its half angle) casts none: the wall's light is three lamps standing in
   *  for a whole wall, and their shadows would be three hard ones */
  widest: 1.0,
  /** a shadow's edge: about this wide (metres) where the map is fine enough, three texels at the least, and the
   *  filter's steps `stride` texels at the most (a thing thinner than a step would cast in beads). (`soft`: the one
   *  width every edge had, and has with `widen` off) */
  soft: 0.02, stride: 3,
  /** the widening edge: a lamp's lens is this wide (metres: a moving head's), so an edge cast from `d` metres before
   *  a surface `D` metres down the beam is lens * d / (D - d) wide; the wide filter's steps are as far apart as the
   *  thinnest thing that casts (`thin`: a stick, a stand's tube), `stride` texels at the most, so the widest edge
   *  drawn is three of them: 3.6 cm, about what a spot's lens makes of a head two metres over the deck */
  lens: 0.2, thin: 0.012,
  /** the surface point is lifted this far off its surface before it is looked up (metres, and a texel), and taken to
   *  be this much nearer the lamp, more where the surface turns from it (the filter's reach times the turn's slope,
   *  `slope` at the most) */
  lift: 0.002, bias: 0.004, slope: 4,
  /** a surface takes its lamp's full shadow where it faces it this much (n.l) and none where it lies along the light:
   *  a round thing's own shadow line is its shading's, not the map's facets */
  turn: [0.02, 0.16] as [number, number],
  /** the share of its lamp's light a shadow leaves (the haze's scatter fills a real one a little) */
  fill: 0.04,
  /** the lamps without a map: about thirty light the band at once, and the six with maps carry some four tenths of
   *  it (measured on The Metal, 2026-11-20), so their shadows alone are faint, and nothing is dark where a foot
   *  meets the deck. The rest take the shadows of those with a map: where the mapped lamps' light on a point is
   *  blocked by a share, the rest's is dimmed by `rest` of that share (restDim); `few` keeps a point the mapped
   *  lamps barely light from being ruled by them */
  rest: 0.75, few: 0.15,
  /** a lamp is in the running with this share of the brightest's light on the band, and takes a slot from its
   *  holder when it lights the band this many times more */
  least: 0.12, keep: 1.3,
  /** seconds a lamp's shadows take to come and to go, where the lamp is lit before and after (a map changing hands
   *  between two lit lamps); a lamp that comes on or goes dark brings and takes its shadows with its light, at once */
  fade: 0.25,
  /** the camera's say in which lamps cast: a target counts by its share of the frame's half height (its ball's, 1 at
   *  the most), `least` for one out of the frame or far off, so a close shot's player has the maps (a drummer's
   *  close-up had none: the six lamps brightest on the whole band were all on the front line); `aspect` the frame's */
  view: { least: 0.08, aspect: 16 / 9 },
  /** a camera that moved this far (metres) or turned this far (the cosine of the angle) since the last frame has
   *  cut: its shadows are there at once, no fade */
  cut: [1.5, 0.985] as [number, number],
  /** the balls the casters are drawn by (metres): a player with what they hold, about their chest; the kit and its
   *  drummer; and what earns a lamp its map: a player's chest, a piece of the set (at `piece` of a player's weight) */
  ball: { player: 1.7, kit: 2.1, chest: 0.6, set: 0.8 }, piece: 0.25,
};

/** Something a lamp's light on is what earns it a map: a player's chest, a piece of the set. */
export interface Target { at: readonly number[] | (() => readonly number[] | null | undefined); r: number; /** its weight (1 without) */ w?: number }
/** Something that casts: drawn into a lamp's map while a ball of `r` about `at` touches the lamp's cone. */
export interface Caster { root: { visible: boolean }; at: readonly number[] | (() => readonly number[] | null | undefined); r: number }
const placeOf = (c: { at: Target["at"] }) => (typeof c.at === "function" ? c.at() : c.at);

/** How much of a ball a cone takes in: 0 none of it, 0.5 its middle on the cone's edge, 1 its middle `r` inside.
 *  `L0` [apex, tan(half angle)], `L1` [aim]; `tan` another angle than the lamp's own. */
export function coneCover(L0: Vec4, L1: Vec4, c: readonly number[], r: number, tan = L0.w): number {
  const vx = c[0] - L0.x, vy = c[1] - L0.y, vz = c[2] - L0.z;
  const along = vx * L1.x + vy * L1.y + vz * L1.z;
  if (along <= 0) return 0;
  const perp = Math.sqrt(Math.max(vx * vx + vy * vy + vz * vz - along * along, 0));
  return Math.max(0, Math.min(1, (along * tan + r - perp) / (2 * r)));
}

/** How much a target counts for a camera (SHADOW.view): its ball's share of the frame's half height, 1 at the most;
 *  `least` out of the frame, behind the camera or small in it. `eye`: the camera's place, the way it looks (a unit
 *  vector) and the tangent of half its field (up and down). */
export function viewWeight(eye: { pos: readonly number[]; dir: readonly number[]; tan: number }, c: readonly number[], r: number): number {
  const vx = c[0] - eye.pos[0], vy = c[1] - eye.pos[1], vz = c[2] - eye.pos[2];
  const along = vx * eye.dir[0] + vy * eye.dir[1] + vz * eye.dir[2];
  if (along <= 0) return SHADOW.view.least;
  const off = Math.sqrt(Math.max(vx * vx + vy * vy + vz * vz - along * along, 0));
  if (off - r > along * eye.tan * SHADOW.view.aspect) return SHADOW.view.least;
  return Math.max(SHADOW.view.least, Math.min(1, r / (along * eye.tan)));
}

/** Each lamp's light on the targets (the first `n` lamps of a light buffer's rows): its brightness over the square of
 *  its distance, for as much of each target as its cone takes in, each target at its weight (`weights`: this frame's,
 *  by the camera; its own without). A dark lamp, one that lights none of them, and one too wide to cast
 *  (SHADOW.widest) score nothing. */
export function lampScores(data: readonly Vec4[], n: number, targets: readonly Target[], out: number[] = [], weights: readonly number[] | null = null): number[] {
  out.length = n;
  for (let i = 0; i < n; i++) {
    const L0 = data[i * 3], L1 = data[i * 3 + 1], L2 = data[i * 3 + 2];
    const lum = 0.2126 * L2.x + 0.7152 * L2.y + 0.0722 * L2.z;
    let s = 0;
    if (lum > 0 && L0.w <= SHADOW.widest) {
      for (let j = 0; j < targets.length; j++) {
        const g = targets[j], c = placeOf(g);
        if (!c) continue;
        const cover = coneCover(L0, L1, c, g.r);
        if (cover > 0) s += (cover * (weights ? weights[j] : g.w ?? 1) * lum) / ((c[0] - L0.x) ** 2 + (c[1] - L0.y) ** 2 + (c[2] - L0.z) ** 2 + 1);
      }
    }
    out[i] = s;
  }
  return out;
}

/** The lamps that cast: the `k` that light the band most, a lamp that holds a slot (`held`) counted `keep` times its
 *  light, so it gives way only to one clearly brighter; none under `least` of the brightest's. Brightest first. */
export function chooseLamps(scores: readonly number[], held: readonly number[], k: number, keep = SHADOW.keep, least = SHADOW.least): number[] {
  let top = 0;
  for (const s of scores) if (s > top) top = s;
  if (!(top > 0)) return [];
  const rank = (i: number) => scores[i] * (held.includes(i) ? keep : 1);
  const order: number[] = [];
  for (let i = 0; i < scores.length; i++) if (scores[i] >= top * least) order.push(i);
  order.sort((a, b) => rank(b) - rank(a) || a - b);
  return order.slice(0, k);
}

/** A lamp's map's own right, for a beam along `dir`: level (across the world's up), or across the stage's depth for
 *  a beam straight down. The map's up is right x dir. */
export function mapRight(dir: Vector3, out = new Vector3()): Vector3 {
  if (Math.abs(dir.y) > 0.95) out.set(0, 0, 1); else out.set(0, 1, 0);
  return out.crossVectors(dir, out).normalize();
}

/** Where a point falls in a lamp's map, as the surfaces' shader works it out (shadowOf): its column and row in
 *  texels (the row from the top), its distance along the beam, and the depth the map would hold of it. */
export function mapPoint(apex: readonly number[], dir: Vector3, right: Vector3, tan: number, p: readonly number[], size = SHADOW.size): { x: number; y: number; along: number; depth: number } {
  const vx = p[0] - apex[0], vy = p[1] - apex[1], vz = p[2] - apex[2];
  const along = vx * dir.x + vy * dir.y + vz * dir.z;
  const ux = right.y * dir.z - right.z * dir.y, uy = right.z * dir.x - right.x * dir.z, uz = right.x * dir.y - right.y * dir.x;
  const nx = (vx * right.x + vy * right.y + vz * right.z) / (along * tan), ny = (vx * ux + vy * uy + vz * uz) / (along * tan);
  return { x: (nx * 0.5 + 0.5) * size, y: (0.5 - ny * 0.5) * size, along, depth: depthOf(along) };
}
/** The depth a map holds of a surface `along` metres down its beam (0 at the near plane, 1 at the far). */
export const depthOf = (along: number): number => (SHADOW.far / (SHADOW.far - SHADOW.near)) * (1 - SHADOW.near / along);

/** The filter's steps for a lamp whose band stands `dist` metres down a beam of `tan`: whole texels, 1 to
 *  SHADOW.stride; `was` is kept until the answer is clearly another. `widen` (the edge that widens with distance):
 *  a step as wide as SHADOW.thin; without, SHADOW.soft over three of them. */
export function strideOf(dist: number, tan: number, was = 0, widen = false): number {
  const texel = (dist * 2 * tan) / SHADOW.size, exact = widen ? SHADOW.thin / texel : SHADOW.soft / (3 * texel);
  if (was >= 1 && Math.abs(exact - was) < 0.75) return was;
  return Math.max(1, Math.min(SHADOW.stride, Math.round(exact)));
}

/** How far down a lamp's beam a map's depth is (depthOf, the other way). */
export const alongOf = (depth: number): number => SHADOW.near / (1 - (depth * (SHADOW.far - SHADOW.near)) / SHADOW.far);

/** How wide a shadow's edge is (metres) on a surface `along` metres down a lamp's beam, cast by something `blocker`
 *  metres down it: the lens's width as the surface sees it past the caster's edge. Nothing where the caster is at
 *  the surface. */
export const penumbraOf = (along: number, blocker: number, lens = SHADOW.lens): number => (lens * Math.max(0, along - blocker)) / Math.max(blocker, SHADOW.near);

/** How much of the wide filter an edge of `pen` metres takes, 0 to 1: none of it (the map's own fineness, a texel)
 *  for an edge a texel wide or less, all of it for one as wide as the wide filter (three steps of `stride` texels). */
export const widenOf = (pen: number, texel: number, stride: number): number => Math.max(0, Math.min(1, (pen - texel) / (texel * (stride * 3 - 1))));

/** What the lamps without a map keep of their light on a point (SHADOW.rest): `lit` the mapped lamps' light on it
 *  were nothing in the way, `blocked` what of that the maps hold back, `rest` the other lamps' light on it. 1 where
 *  nothing is blocked, and where the mapped lamps light the point hardly at all. */
export const restDim = (lit: number, blocked: number, rest: number): number => 1 - (SHADOW.rest * blocked) / (lit + SHADOW.few * rest + 1e-6);

/** What a surface's shader reads of the shadows: the strip of maps, and two rows a slot:
 *  [the map's right, tan(its half field)] [the shadow's strength, the map's first column, the filter's stride, the
 *  lens's width where the edge widens with distance (0: one width)]. */
export interface ShadowSource { tex: DepthTexture; node: AnyNode }

/** How much of a lamp's light reaches a surface point, 0 to 1, as statements in the lamp loop (shine.ts): 1 for a
 *  lamp with no map (its third row's fourth number 0; a lamp in slot k carries k + 1). `p` the point, `n` its normal
 *  (world), `L0`, `L1`, `L2` the lamp's rows. */
export function shadowOf(sh: ShadowSource, L0: AnyNode, L1: AnyNode, L2: AnyNode, p: AnyNode, n: AnyNode): AnyNode {
  const size = SHADOW.size, vis = float(1.0).toVar();
  const map = texture(sh.tex);
  If(L2.w.greaterThan(0.5), () => {
    const k = int(L2.w.sub(0.5)).mul(2);
    const S0 = sh.node.element(k), S1 = sh.node.element(k.add(1));
    const tanF = S0.w, stride = S1.z;
    const Lv = p.sub(L0.xyz);
    const dist = max(sqrt(dot(Lv, Lv)), 1e-3);
    const nl = dot(n, Lv).div(dist).negate();
    const turned = smoothstep(SHADOW.turn[0], SHADOW.turn[1], nl).mul(S1.x);
    If(turned.greaterThan(0.0), () => {
      // a texel's width at the surface, and the filter's reach there
      const texel = max(dot(Lv, L1.xyz), SHADOW.near).mul(tanF).mul(2 / size);
      const reach = texel.mul(stride.mul(1.5).add(0.5));
      // the point, lifted off its surface; then where it falls in the map
      const q = Lv.add(n.mul(texel.add(SHADOW.lift))).toVar();
      const along = max(dot(q, L1.xyz), SHADOW.near).toVar();
      const up = cross(S0.xyz, L1.xyz);
      const tx = dot(q, S0.xyz).div(along.mul(tanF)).mul(0.5).add(0.5).mul(size);
      const ty = float(0.5).sub(dot(q, up).div(along.mul(tanF)).mul(0.5)).mul(size);
      // the depth the map would hold of it, taken nearer the lamp by the bias (more where the surface turns away)
      const slope = min(sqrt(max(float(1.0).sub(nl.mul(nl)), 0.0)).div(max(nl, 0.05)), SHADOW.slope);
      const zr = max(along.sub(reach.mul(slope).add(SHADOW.bias)), SHADOW.near);
      const ref = float(1.0).sub(float(SHADOW.near).div(zr)).mul(SHADOW.far / (SHADOW.far - SHADOW.near)).toVar();
      // sixteen texels on a grid `stride` apart, a tent over them: lit where the map holds nothing nearer; and of
      // those that hold something nearer, how much of the filter they are and the depth they hold (the casters')
      const cx = tx.div(stride).sub(0.5).toVar(), cy = ty.div(stride).sub(0.5).toVar();
      const ix = floor(cx).toVar(), iy = floor(cy).toVar();
      const fx = cx.sub(ix).toVar(), fy = cy.sub(iy).toVar();
      const wx = [float(1.0).sub(fx), float(1.0), float(1.0), fx], wy = [float(1.0).sub(fy), float(1.0), float(1.0), fy];
      const col0 = S1.y;
      const lit = float(0.0).toVar(), shut = float(0.0).toVar(), deep = float(0.0).toVar();
      for (let j = 0; j < 4; j++) {
        const py = int(clamp(floor(iy.add(j - 0.5).mul(stride)), 0.0, size - 1)).toVar();
        for (let i = 0; i < 4; i++) {
          const px = int(clamp(floor(ix.add(i - 0.5).mul(stride)), 0.0, size - 1).add(col0));
          const held = float(map.load(ivec2(px, py))).toVar(), open = step(ref, held), w = wx[i].mul(wy[j]);
          lit.addAssign(open.mul(w));
          shut.addAssign(float(1.0).sub(open).mul(w)); deep.addAssign(float(1.0).sub(open).mul(w).mul(held));
        }
      }
      const seen = lit.mul(1 / 9).toVar();
      // the edge widens with the distance from what casts it (S1.w: the lens's width; 0: one width, as it was)
      If(S1.w.greaterThan(0.0), () => {
        // the edge at the map's own fineness: the four texels round the point, each by how near it is (its depth
        // taken nearer the lamp by a texel's reach, not the wide filter's)
        const z1 = max(along.sub(texel.mul(slope).add(SHADOW.bias)), SHADOW.near);
        const ref1 = float(1.0).sub(float(SHADOW.near).div(z1)).mul(SHADOW.far / (SHADOW.far - SHADOW.near)).toVar();
        const gx = tx.sub(0.5).toVar(), gy = ty.sub(0.5).toVar(), jx = floor(gx).toVar(), jy = floor(gy).toVar(), ax = gx.sub(jx), ay = gy.sub(jy);
        const tap = (dx: number, dy: number) => step(ref1, map.load(ivec2(int(clamp(jx.add(dx), 0.0, size - 1).add(col0)), int(clamp(jy.add(dy), 0.0, size - 1)))));
        const hard = mix(mix(tap(0, 0), tap(1, 0), ax), mix(tap(0, 1), tap(1, 1), ax), ay);
        // how wide the edge is here (penumbraOf): the lens's width past the casters, which stand where the mean of
        // the depths that shut the wide filter says (alongOf); none shut: nothing casts near, the fine edge alone
        const before = float(SHADOW.near).div(float(1.0).sub(deep.div(max(shut, 1e-4)).mul((SHADOW.far - SHADOW.near) / SHADOW.far)));
        const pen = S1.w.mul(max(along.sub(before), 0.0)).div(max(before, SHADOW.near));
        // and how much of the wide filter that takes (widenOf)
        const take = clamp(pen.sub(texel).div(texel.mul(stride.mul(3.0).sub(1.0))), 0.0, 1.0).mul(step(1e-4, shut));
        seen.assign(mix(hard, seen, take));
      });
      vis.assign(mix(float(1.0), seen, turned));
    });
  });
  return vis;
}

/** The band's shadows in the air: a froxel's stretch of a camera's ray inside a lamp's cone is looked up at `taps`
 *  depths along it (a player's shadow is narrower than a slab of the haze's grid is deep: one look a slab would
 *  flicker as they moved), each a single texel of the lamp's map (the grid is far coarser than the map), the point
 *  taken `bias` metres nearer the lamp (the air at a caster's own surface is lit). */
export const AIR = { taps: 3, bias: 0.05 };

/** The view depths a stretch of a ray from `lo` to `hi` is looked up at: the middles of `n` equal parts of it. */
export const airDepths = (lo: number, hi: number, n = AIR.taps): number[] => Array.from({ length: n }, (_, j) => lo + ((hi - lo) * (j + 0.5)) / n);

/** Whether a lamp lights a point of the air `along` metres down its beam, where its map holds the depth `held`
 *  there: nothing nearer the lamp than the point (less AIR.bias). */
export const airLit = (along: number, held: number): boolean => depthOf(Math.max(along - AIR.bias, SHADOW.near)) <= held;

/** How much of a lamp's light reaches the air along a stretch of a camera's ray, 0 to 1, as statements in the haze's
 *  scatter pass (volumetrics.ts; for a lamp with a map: its third row's fourth number k + 1). The ray is
 *  `cam` + `D` z (z the view depth), the stretch `lo` to `hi`; `L0`, `L1`, `L2` the lamp's rows. The mean of
 *  AIR.taps looks (airDepths, airLit), by the slot's strength as the surfaces' shadows are (a map fading in). */
export function airSeen(sh: ShadowSource, L0: AnyNode, L1: AnyNode, L2: AnyNode, cam: AnyNode, D: AnyNode, lo: AnyNode, hi: AnyNode): AnyNode {
  const size = SHADOW.size, map = texture(sh.tex);
  const k = int(L2.w.sub(0.5)).mul(2);
  const S0 = sh.node.element(k), S1 = sh.node.element(k.add(1));
  const up = cross(S0.xyz, L1.xyz);
  const open = float(0.0).toVar();
  for (let j = 0; j < AIR.taps; j++) {
    const q = cam.add(D.mul(mix(lo, hi, (j + 0.5) / AIR.taps))).sub(L0.xyz);
    const along = max(dot(q, L1.xyz), SHADOW.near);
    const tx = dot(q, S0.xyz).div(along.mul(S0.w)).mul(0.5).add(0.5).mul(size);
    const ty = float(0.5).sub(dot(q, up).div(along.mul(S0.w)).mul(0.5)).mul(size);
    const ref = float(1.0).sub(float(SHADOW.near).div(max(along.sub(AIR.bias), SHADOW.near))).mul(SHADOW.far / (SHADOW.far - SHADOW.near));
    open.addAssign(step(ref, map.load(ivec2(int(clamp(floor(tx), 0.0, size - 1).add(S1.y)), int(clamp(floor(ty), 0.0, size - 1))))));
  }
  return mix(float(1.0), open.mul(1 / AIR.taps), S1.x);
}

const NONE: readonly number[] = [];
interface Slot { light: number; strength: number; leaving: boolean; stride: number; camera: PerspectiveCamera; /** the casters in its map at the last render */ cast: number }
/** What the maps are drawn with: the page's renderer, and its scene (what of a Scene the maps touch). */
export interface MapScene { overrideMaterial: unknown; background: unknown; matrixWorldAutoUpdate: boolean; updateMatrixWorld(force?: boolean): void }
export interface MapRenderer { setRenderTarget(t: RenderTarget | null): void; getRenderTarget?(): RenderTarget | null; render(scene: never, camera: PerspectiveCamera): unknown; clear(color?: boolean, depth?: boolean, stencil?: boolean): unknown; autoClear: boolean }

/** Tag what casts under `root` (every mesh that hides what is behind it: not a see-through one, a guitar's strings). */
export function tagCasters(root: Object3D): void {
  root.traverse((o) => {
    const m = (o as { isMesh?: boolean; material?: { transparent?: boolean } | { transparent?: boolean }[] });
    if (!m.isMesh) return;
    const mats = Array.isArray(m.material) ? m.material : [m.material];
    if (mats.some((x) => x?.transparent)) return;
    o.layers.enable(SHADOW_LAYER);
  });
}

/** A still thing as a caster: the ball about its meshes as they stand now. */
export function stillCaster(root: Object3D): Caster & { root: Object3D } {
  root.updateMatrixWorld(true);
  const ball = new Box3().setFromObject(root).getBoundingSphere(new Sphere());
  return { root, at: [ball.center.x, ball.center.y, ball.center.z], r: Math.max(ball.radius, 0.1) };
}

export class ShadowMaps implements ShadowSource {
  /** the strip: SHADOW.slots maps side by side, slot k's columns from k * SHADOW.size */
  readonly target: RenderTarget;
  readonly tex: DepthTexture;
  readonly data: Vector4[] = [];
  readonly node: AnyNode;
  readonly slots: Slot[] = [];
  readonly targets: Target[] = [];
  readonly casters: Caster[] = [];
  /** maps drawn at the last render (a slot whose cone no caster touches is cleared and not drawn) */
  drawn = 0;
  /** false: no lamp casts (the bench's row, the page's switch); the slots empty at the next frame */
  enabled = true;
  /** a shadow's edge widens with the distance from what casts it (SHADOW.lens); false: every edge the one width it
   *  had (SHADOW.soft), the page's `?penumbra=0` */
  widen = true;
  private readonly scores: number[] = [];
  /** the frame before's scores (a lamp dark then and lit now has just come on), and this frame's holders */
  private readonly before: number[] = [];
  private readonly held: number[] = [];
  private readonly depthMaterial: MeshBasicNodeMaterial;
  private readonly dir = new Vector3(); private readonly right = new Vector3(); private readonly up = new Vector3(); private readonly back = new Vector3();
  private readonly shown: boolean[] = [];
  private dirty = false;
  /** the camera the shadows are for (look), and whether it cut since the last frame */
  private readonly eye = { pos: [0, 0, 0], dir: [0, 0, 1], tan: 0.4, set: false };
  private readonly weights: number[] = [];
  private jumped = false;

  constructor() {
    const w = SHADOW.slots * SHADOW.size, h = SHADOW.size;
    this.tex = new DepthTexture(w, h, FloatType);
    // (its colour is never written, but it keeps its alpha: three draws an override material with blending on, as its
    // `transparent` comes out undefined, and a target without alpha is then no valid pipeline)
    this.target = new RenderTarget(w, h, { depthBuffer: true, depthTexture: this.tex });
    for (let k = 0; k < SHADOW.slots; k++) {
      this.data.push(new Vector4(1, 0, 0, 0.1), new Vector4(0, k * SHADOW.size, 1, 0));
      const camera = new PerspectiveCamera(10, 1, SHADOW.near, SHADOW.far);
      camera.layers.set(SHADOW_LAYER);
      camera.matrixAutoUpdate = false; camera.matrixWorldAutoUpdate = false;
      (camera as { coordinateSystem: number }).coordinateSystem = WebGPUCoordinateSystem;
      this.slots.push({ light: -1, strength: 0, leaving: false, stride: 0, camera, cast: 0 });
    }
    this.node = uniformArray(this.data, "vec4");
    // (drawn white on the strip's colour as well as into its depth: the colour is what the page's `shadowStrip`
    // saves, each lamp's view of what casts, to check a map by eye)
    this.depthMaterial = new MeshBasicNodeMaterial();
    this.depthMaterial.side = DoubleSide;
  }

  /** Something that casts, tagged for the maps; `target`: a lamp's light on it earns the lamp a map (at this weight). */
  cast(c: Caster & { root: Object3D }, target?: { r?: number; w?: number }): void {
    tagCasters(c.root);
    this.casters.push(c);
    if (target) this.targets.push({ at: c.at, r: target.r ?? c.r, w: target.w });
  }

  /** The camera this frame's shadows are for: where it is, what it looks at, its field (degrees, up and down). What
   *  it frames large earns its lamps their maps first (SHADOW.view); a jump from the last one is a cut (SHADOW.cut). */
  look(pos: readonly number[], at: readonly number[], fov: number): void {
    const e = this.eye, dx = at[0] - pos[0], dy = at[1] - pos[1], dz = at[2] - pos[2], l = Math.hypot(dx, dy, dz) || 1;
    const x = dx / l, y = dy / l, z = dz / l;
    if (e.set && (Math.hypot(pos[0] - e.pos[0], pos[1] - e.pos[1], pos[2] - e.pos[2]) > SHADOW.cut[0] || x * e.dir[0] + y * e.dir[1] + z * e.dir[2] < SHADOW.cut[1])) this.jumped = true;
    e.pos[0] = pos[0]; e.pos[1] = pos[1]; e.pos[2] = pos[2]; e.dir[0] = x; e.dir[1] = y; e.dir[2] = z; e.tan = Math.tan((fov * Math.PI) / 360); e.set = true;
  }

  /** This frame's lamps (call once a frame, after the lights are written): each lamp's light on the targets, who
   *  holds a slot, the fades (`dt` seconds on; `snap`: at once, a still picture), each slot's map and what the
   *  surfaces read of it; then the lamps are marked (mark). Only the rig's own heads cast: not the wall's light, not
   *  the stress mode's copies. */
  frame(lights: Lamps, dt: number, snap = false): void {
    const n = lights.count, slots = this.slots, scores = this.scores, before = this.before, held = this.held;
    if (this.jumped) { snap = true; this.jumped = false; }
    for (let j = 0; j < this.targets.length; j++) { const g = this.targets[j], c = placeOf(g); this.weights[j] = (g.w ?? 1) * (this.eye.set && c ? viewWeight(this.eye, c, g.r) : 1); }
    this.weights.length = this.targets.length;
    lampScores(lights.data, n, this.targets, scores, this.weights);
    held.length = 0;
    for (const s of slots) if (s.light >= 0 && !s.leaving) held.push(s.light);
    const want = this.enabled ? chooseLamps(scores, held, SHADOW.slots) : NONE;
    // a lamp no longer wanted leaves: over the fade, or at once in a still picture or where the lamp has gone dark
    for (const s of slots) if (s.light >= 0) { s.leaving = !want.includes(s.light); if (s.leaving && (snap || !(scores[s.light] > 0))) { s.light = -1; s.strength = 0; } }
    // a wanted lamp takes a free slot: its shadows come over the fade, or at once where the lamp has just come on
    for (const i of want) {
      let has = false, free: Slot | null = null;
      for (const s of slots) { if (s.light === i) has = true; else if (s.light < 0 && !free) free = s; }
      if (!has && free) { free.light = i; free.strength = before[i] > 0 ? 0 : 1; free.leaving = false; free.stride = 0; }
    }
    for (let i = 0; i < n; i++) before[i] = scores[i];
    before.length = n;
    const by = snap ? 1 : Math.max(0, dt) / SHADOW.fade;
    slots.forEach((s, k) => {
      const S1 = this.data[k * 2 + 1];
      if (s.light >= 0) {
        s.strength = Math.max(0, Math.min(1, s.strength + (s.leaving ? -by : by)));
        if (s.leaving && s.strength <= 0) s.light = -1;
      }
      if (s.light < 0) { S1.x = 0; return; }
      const L0 = lights.data[s.light * 3], L1 = lights.data[s.light * 3 + 1];
      const dir = this.dir.set(L1.x, L1.y, L1.z), right = mapRight(dir, this.right), up = this.up.crossVectors(right, dir);
      const tan = L0.w * SHADOW.margin;
      // the filter's steps, by how far down the beam its band stands
      let sum = 0, far = 0;
      for (const g of this.targets) { const c = placeOf(g); if (!c) continue; const cover = coneCover(L0, L1, c, g.r); if (cover > 0) { sum += cover; far += cover * ((c[0] - L0.x) * dir.x + (c[1] - L0.y) * dir.y + (c[2] - L0.z) * dir.z); } }
      s.stride = strideOf(sum > 0 ? far / sum : 10, tan, s.stride, this.widen);
      this.data[k * 2].set(right.x, right.y, right.z, tan);
      S1.set(s.strength * (1 - SHADOW.fill), k * SHADOW.size, s.stride, this.widen ? SHADOW.lens : 0);
      const cam = s.camera;
      cam.matrixWorld.makeBasis(right, up, this.back.copy(dir).negate()).setPosition(L0.x, L0.y, L0.z);
      cam.matrixWorldInverse.copy(cam.matrixWorld).invert();
      cam.fov = (2 * Math.atan(tan) * 180) / Math.PI;
      cam.updateProjectionMatrix();
    });
    this.mark(lights);
  }

  /** Each casting lamp's slot beside its radiance (k + 1; 0 for every other lamp): call after the lights are written,
   *  each time they are (a head's `set` clears it). */
  mark(lights: Lamps): void {
    const n = lights.lit;
    for (let i = 0; i < n; i++) lights.data[i * 3 + 2].w = 0;
    this.slots.forEach((s, k) => { if (s.light >= 0 && s.light < n) lights.data[s.light * 3 + 2].w = k + 1; });
  }

  /** Draw the lamps' maps: each slot's, of the casters its cone touches (the rest hidden for it), into its own
   *  columns of the strip. */
  render(renderer: MapRenderer, scene: MapScene, lights: Lamps): void {
    const live = this.slots.some((s) => s.light >= 0);
    this.drawn = 0;
    if (!live && !this.dirty) return;
    // (the scene's background is put by while the maps are drawn: three clears the whole target for a scene with a
    // background colour whatever `autoClear` says, and each lamp's map would wipe the ones before it)
    const was = { target: renderer.getRenderTarget?.() ?? null, clear: renderer.autoClear, over: scene.overrideMaterial, background: scene.background, auto: scene.matrixWorldAutoUpdate };
    const T = this.target;
    // (the scene's matrices worked out once for all the maps, not once a map)
    scene.updateMatrixWorld();
    scene.matrixWorldAutoUpdate = false;
    renderer.setRenderTarget(T);
    T.viewport.set(0, 0, T.width, T.height);
    renderer.clear(true, true, false);
    renderer.autoClear = false;
    scene.background = null;
    scene.overrideMaterial = this.depthMaterial;
    this.casters.forEach((c, i) => { this.shown[i] = c.root.visible; });
    this.slots.forEach((s, k) => {
      if (s.light < 0) return;
      const L0 = lights.data[s.light * 3], L1 = lights.data[s.light * 3 + 1], tan = L0.w * SHADOW.margin * Math.SQRT2;
      s.cast = 0;
      this.casters.forEach((c, i) => {
        const at = placeOf(c);
        const inside = this.shown[i] && !!at && coneCover(L0, L1, at, c.r, tan) > 0;
        c.root.visible = inside;
        if (inside) s.cast++;
      });
      if (!s.cast) return;
      T.viewport.set(k * SHADOW.size, 0, SHADOW.size, SHADOW.size);
      renderer.render(scene as never, s.camera);
      this.drawn++;
    });
    this.casters.forEach((c, i) => { c.root.visible = this.shown[i]; });
    T.viewport.set(0, 0, T.width, T.height);
    scene.overrideMaterial = was.over;
    scene.background = was.background;
    scene.matrixWorldAutoUpdate = was.auto;
    renderer.autoClear = was.clear;
    renderer.setRenderTarget(was.target);
    this.dirty = live;
  }

  /** The slots now, for the page's readout: each one's lamp (-1 none), strength and stride. */
  state(): { light: number; strength: number; stride: number; cast: number }[] { return this.slots.map((s) => ({ light: s.light, strength: +s.strength.toFixed(3), stride: s.stride, cast: s.light >= 0 ? s.cast : 0 })); }

  /** The lamps' light on the band at the last frame, brightest first: [lamp, its score], the first `n`; and the
   *  share of all of it the casting lamps carry. */
  top(n = 12): { lamps: [number, number][]; lit: number; share: number } {
    const order = this.scores.map((s, i) => [i, s] as [number, number]).filter((x) => x[1] > 0).sort((a, b) => b[1] - a[1]);
    const all = order.reduce((a, x) => a + x[1], 0), held = this.slots.reduce((a, s) => a + (s.light >= 0 ? this.scores[s.light] ?? 0 : 0), 0);
    return { lamps: order.slice(0, n).map(([i, s]) => [i, +s.toFixed(3)]), lit: order.length, share: all > 0 ? +(held / all).toFixed(3) : 0 };
  }
}
