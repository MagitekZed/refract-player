// The filmed look's drawing (src/film.ts is the choosing): the lens's ghosts and streaks drawn small from the bloom
// (each a pass of its own at a fraction of the picture's size, once a frame), the dirt and the halation over the
// picture before its tone map (they are light), and the grain and the vignette after it, over both shots of a dissolve
// (`finish` is 0 while the outgoing shot's picture is drawn, so it is not grained twice).
import { DataTexture, HalfFloatType, LinearFilter, NoColorSpace, RGBAFormat, RenderTarget, UnsignedByteType, Vector2, Vector3 } from "three";
import * as WEBGPU from "three/webgpu";
import * as TSL_ from "three/tsl";
import { GHOSTS, HALO, OVER, dirtPixels, type FilmLook } from "./film";

type AnyNode = any;
const TSL = TSL_ as any;
const W = WEBGPU as any;
const { Fn, uv, vec2, vec3, vec4, float, uniform, max, clamp, length, dot, normalize, exp, floor, fract, mix, screenCoordinate, screenSize, hash, luminance, texture, convertToTexture, passTexture, context, nodeObject } = TSL;

const _size = new Vector2();
/** the drawing buffer's size, as the passes are drawn (each pass sets it) */
const FULL = uniform(new Vector2(1, 1));

/** A picture drawn by a fragment node into its own target, `rx` by `ry` times smaller than the drawing buffer, once a
 *  frame (as three's own lens flare node is). */
class LowPass extends (W.Node as { new (type: string): any }) {
  readonly target = new RenderTarget(1, 1, { depthBuffer: false, type: HalfFloatType });
  private readonly material = new W.NodeMaterial();
  private readonly quad = new W.QuadMesh();
  private readonly out: AnyNode;
  /** the renderer's state while this pass draws (its own: a pass drawn inside another's draw must not overwrite it) */
  private state: unknown;
  constructor(private readonly fragment: () => AnyNode, private readonly rx: number, private readonly ry: number) {
    super("vec4");
    this.updateBeforeType = W.NodeUpdateType.FRAME;
    this.out = passTexture(this, this.target.texture);
  }
  getTextureNode(): AnyNode { return this.out; }
  updateBefore(frame: { renderer: any }): void {
    const r = frame.renderer, s = r.getDrawingBufferSize(_size);
    (FULL.value as Vector2).copy(s);
    this.target.setSize(Math.max(1, Math.round(s.width / this.rx)), Math.max(1, Math.round(s.height / this.ry)));
    this.state = W.RendererUtils.resetRendererState(r, this.state);
    this.quad.material = this.material;
    r.setMRT(null);
    r.setRenderTarget(this.target);
    this.quad.render(r);
    W.RendererUtils.restoreRendererState(r, this.state);
  }
  setup(builder: any): AnyNode {
    this.material.contextNode = context(builder.getSharedContext());
    this.material.fragmentNode = this.fragment();
    this.material.needsUpdate = true;
    return this.out;
  }
  dispose(): void { super.dispose(); this.target.dispose(); this.material.dispose(); }
}

/** The look's numbers as the shaders read them (set by `set`, so a look can change without a rebuild). */
export class FilmUniforms {
  readonly ghosts = uniform(0); readonly tintA = uniform(new Vector3(1, 1, 1)); readonly tintB = uniform(new Vector3(1, 1, 1)); readonly halo = uniform(0);
  readonly streaks = uniform(0); readonly streakTint = uniform(new Vector3(1, 1, 1)); readonly reach = uniform(0.2);
  readonly dirt = uniform(0); readonly halation = uniform(0); readonly haloTint = uniform(new Vector3(1, 1, 1));
  readonly grain = uniform(0); readonly size = uniform(1); readonly vignette = uniform(0);
  /** what the ghosts and the streaks take of the glow: only what is over these (film.ts OVER) */
  readonly overGhosts = uniform(OVER.ghosts); readonly overStreaks = uniform(OVER.streaks);
  /** the grain's frame (film.ts grainFrame); 0 or 1: whether the grain and the vignette go on (0 while a dissolve's
   *  outgoing shot is drawn) */
  readonly frame = uniform(0); readonly finish = uniform(1);
  set(look: FilmLook | null): void {
    const l = look;
    this.ghosts.value = l?.ghosts ?? 0; this.halo.value = l?.halo ?? 0;
    if (l) { this.tintA.value.set(...l.tints[0]); this.tintB.value.set(...l.tints[1]); this.streakTint.value.set(...l.streakTint); this.haloTint.value.set(...l.haloTint); }
    this.streaks.value = l?.streaks ?? 0; this.reach.value = l?.reach ?? 0.2;
    this.dirt.value = l?.dirt ?? 0; this.halation.value = l?.halation ?? 0;
    this.grain.value = l?.grain ?? 0; this.size.value = l?.size ?? 1; this.vignette.value = l?.vignette ?? 0;
  }
}

/** The glass's dirt as a texture (film.ts dirtPixels). */
export function dirtTexture(seed: number): DataTexture {
  const w = 512, h = 288, t = new DataTexture(dirtPixels(seed, w, h), w, h, RGBAFormat, UnsignedByteType);
  t.minFilter = LinearFilter; t.magFilter = LinearFilter; t.colorSpace = NoColorSpace; t.needsUpdate = true;
  return t;
}

/** The lens's light from the bloom (a node whose texture is the picture's glow): the ghosts and the halo, the streaks,
 *  the dirt it lights and the halation; added to the picture before its tone map. */
export function filmLens(bloomNode: AnyNode, dirt: DataTexture, U: FilmUniforms): AnyNode {
  const glow = convertToTexture(bloomNode);
  const aspect = screenSize.x.div(screenSize.y);
  // the ghosts and the halo: drawn a quarter of the picture's size each way
  const ghosts = new LowPass(() => Fn(() => {
    const tc = vec2(1).sub(uv()).toVar();   // the mirror image through the middle
    const toMid = vec2(0.5).sub(tc).toVar();
    const acc = vec3(0).toVar();
    for (const g of GHOSTS) {
      const p = tc.add(toMid.mul(g.at)).toVar();
      const w = clamp(float(1).sub(length(p.sub(0.5)).mul(1.7)), 0, 1);
      const s = max(glow.sample(p).rgb.sub(U.overGhosts), vec3(0));
      acc.addAssign(s.mul(w.mul(w).mul(g.share)).mul(g.tint ? U.tintB : U.tintA));
    }
    // the halo: what is bright at the ring's radius toward the middle from here, on an arc
    const dir = normalize(toMid.mul(vec2(aspect, 1)).add(vec2(1e-5, 0)));
    const hp = tc.add(dir.div(vec2(aspect, 1)).mul(HALO.r)).toVar();
    const hd = length(uv().sub(0.5).mul(vec2(aspect, 1)));
    const ring = exp(hd.sub(HALO.r).div(HALO.wide).pow(2).negate());
    acc.addAssign(max(glow.sample(hp).rgb.sub(U.overGhosts), vec3(0)).mul(ring).mul(U.halo).mul(mix(U.tintA, U.tintB, 0.5)));
    return vec4(acc.mul(U.ghosts), 1);
  })(), 4, 4);
  // the streaks: first the glow over its cut-off summed across runs of ACROSS pixels (a sixteenth of the picture
  // across, half of it down: a streak is thin), then each of those its neighbours along the row, fading with distance
  // (TAPS a side, a run apart: as far as a third of a 1440p picture); drawn back over the picture smooth
  const ACROSS = 16, TAPS = 48;
  const rows = new LowPass(() => Fn(() => {
    const p = uv().toVar();
    const acc = vec3(0).toVar();
    for (let k = 0; k < ACROSS; k++) acc.addAssign(max(glow.sample(p.add(vec2(FULL.x.reciprocal().mul(k + 0.5 - ACROSS / 2), 0))).rgb.sub(U.overStreaks), vec3(0)));
    return vec4(acc.div(ACROSS), 1);
  })(), ACROSS, 2);
  const rowsTex = rows.getTextureNode();
  const streaks = new LowPass(() => Fn(() => {
    const p = uv().toVar();
    const step = FULL.x.reciprocal().mul(ACROSS);
    // the fall-off: e^-3.2 at the look's reach (of the picture's width), in runs
    const fall = FULL.x.mul(U.reach).div(ACROSS).max(1).reciprocal().mul(3.2).toVar();
    const acc = vec3(0).toVar();
    for (let j = -TAPS; j <= TAPS; j++) acc.addAssign(rowsTex.sample(p.add(vec2(step.mul(j), 0))).rgb.mul(exp(fall.mul(-Math.abs(j)))));
    return vec4(acc.mul(fall).mul(U.streaks).mul(U.streakTint), 1);
  })(), ACROSS, 2);
  const here = glow.sample(uv()).rgb;
  const dirtLit = texture(dirt, uv()).rgb.mul(here).mul(U.dirt);
  const halation = here.mul(U.halation).mul(U.haloTint);
  return nodeObject(ghosts).rgb.add(nodeObject(streaks).rgb).add(dirtLit).add(halation);
}

/** The grain and the vignette over a finished picture (display values, 0 to 1). */
export function filmFinish(color: AnyNode, U: FilmUniforms): AnyNode {
  return Fn(() => {
    const aspect = screenSize.x.div(screenSize.y);
    const q = uv().sub(0.5).mul(vec2(aspect, 1));
    const corner = dot(q, q).div(aspect.mul(aspect).add(1).mul(0.25));   // 1 at a corner
    const c = color.mul(float(1).sub(corner.mul(corner.sqrt()).mul(U.vignette).mul(U.finish))).toVar();
    // the grain: a value per cell (the look's size, in pixels at 1440 lines), smooth between cells, new each frame
    const cell = screenCoordinate.xy.div(U.size.mul(screenSize.y.div(1440))).toVar();
    const i = floor(cell), f = fract(cell), sm = f.mul(f).mul(f.mul(-2).add(3));
    const off = U.frame.mul(7919);
    const n = (dx: number, dy: number) => hash(i.x.add(dx).add(hash(i.y.add(dy).add(off)).mul(65536)));
    const g = mix(mix(n(0, 0), n(1, 0), sm.x), mix(n(0, 1), n(1, 1), sm.x), sm.y).sub(0.5).mul(2);
    const l = clamp(luminance(c), 0, 1);
    const amount = U.grain.mul(U.finish).mul(l.mul(float(1).sub(l)).mul(2.8).add(0.3));
    return c.add(g.mul(amount));
  })();
}
