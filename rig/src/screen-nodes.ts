// The big screens' drawing (src/screens.ts is the choosing): the feed's camera rendering the stage into one of two
// targets in turn (the screens show the one finished, so a screen the camera sees shows the frame before: never the
// target being drawn), and the look the screens and the wall put on it.
import { HalfFloatType, LinearMipmapLinearFilter, PerspectiveCamera, RenderTarget, Vector3, type Object3D, type Scene } from "three";
import * as WEBGPU from "three/webgpu";
import * as TSL_ from "three/tsl";
import type { ScreenLook } from "./screens";

type AnyNode = any;
const TSL = TSL_ as any;
const { Fn, vec3, vec4, float, uniform, texture, luminance, mix, smoothstep, fract, vec2, pow, max, sin, fwidth, uv } = TSL;
const W = WEBGPU as any;

/** The feed's size (a screen 6.4 m across at about 80 LEDs a metre), how often it is drawn (every `every`th frame:
 *  thirty a second at sixty), and its camera's near and far. */
export const FEED_SIZE = { w: 512, h: 288, every: 2, near: 0.3, far: 90 };

// (the placeholder is a render target's picture, as the feed's are: a texture node compiles the turn of a render
// target's rows from the picture it is first given, and a plain one left the feed upside down)
const black = new RenderTarget(1, 1, { type: HalfFloatType }).texture;

/** The look's numbers and the feed's picture as the shaders read them. */
export class ScreenUniforms {
  /** the feed's picture (the target last finished; a black pixel until the first), and every look into it (a texture
   *  node sampled at a place of its own is a copy: each is handed the new picture) */
  private tex: import("three").Texture = black;
  private readonly looks: AnyNode[] = [];
  feedAt(at: AnyNode): AnyNode { const n = texture(this.tex, vec2(at.x, mix(at.y, float(1).sub(at.y), this.flip))); this.looks.push(n); return n; }
  setFeed(tex: import("three").Texture): void { if (tex === this.tex) return; this.tex = tex; for (const n of this.looks) n.value = tex; }
  readonly colour = uniform(1); readonly duo = uniform(0); readonly tint = uniform(0); readonly contrast = uniform(1); readonly lines = uniform(0);
  readonly a = uniform(new Vector3(0.1, 0.3, 1)); readonly b = uniform(new Vector3(0.6, 0.9, 1));
  /** how bright the screens are (their emission, the show's units), and how much the wall shows the feed (0 to 1) */
  readonly level = uniform(1.4); readonly wall = uniform(0);
  /** 1: the feed's rows turned over as they are read (its target's first row is the picture's top on this card: seen
   *  2026-12-08, the singer upside down on the wall; `?screenflip=0` reads them as stored) */
  readonly flip = uniform(1);
  /** the feed's exposure (its camera is exposed for the players in their spots; the stage without the haze is dark) */
  readonly expose = uniform(3);
  set(look: ScreenLook, hues: [[number, number, number], [number, number, number]]): void {
    this.colour.value = look.colour; this.duo.value = look.duo; this.tint.value = look.tint; this.contrast.value = look.contrast; this.lines.value = look.lines;
    (this.a.value as Vector3).set(...hues[0]); (this.b.value as Vector3).set(...hues[1]);
  }
}

/** The feed at `at` (its picture's place, 0 to 1 each way) in the look: exposed as a camera's picture (a soft
 *  shoulder, as a broadcast camera's), its colour, its greys in the show's two colours or its key, its contrast. */
export function screenLook(U: ScreenUniforms, at: AnyNode): AnyNode {
  return Fn(() => {
    const e = U.feedAt(at).rgb.mul(U.expose);
    const c = e.div(e.add(1)).toVar();
    const l = luminance(c).toVar();
    const grey = vec3(l);
    const own = mix(grey, c, U.colour);
    const duo = mix(U.a, U.b, smoothstep(0.15, 0.85, l)).mul(l.mul(1.6).min(1));
    const tinted = grey.mul(U.a.mul(0.7).add(0.3)).mul(1.4);
    const looked = mix(mix(own, duo, U.duo), tinted, U.tint);
    return pow(max(looked, vec3(0)), vec3(U.contrast));
  })();
}

/** The LEDs' dots and rows over a face of `pixels` of them, as a share of the light (about 0.69 at most, LED_MEAN
 *  where they are too small to see): faded to their mean as an LED comes under a pixel across, where they would beat
 *  against the pixels in bands that bend with the zoom (the owner's screenshot of 2026-12-09). */
export const LED_MEAN = 0.4 + 0.6 * 0.49;
function leds(U: ScreenUniforms, at: AnyNode, pixels: [number, number]): AnyNode {
  const cell = at.mul(vec2(pixels[0], pixels[1])).toVar();
  const px = fract(cell);
  const dot = smoothstep(0.0, 0.3, px.x).mul(smoothstep(1.0, 0.7, px.x)).mul(smoothstep(0.0, 0.3, px.y)).mul(smoothstep(1.0, 0.7, px.y));
  const rows = float(1).sub(U.lines.mul(sin(at.y.mul(pixels[1] * Math.PI)).abs().oneMinus()));
  const sharp = dot.mul(0.6).add(0.4).mul(rows);
  const mean = float(LED_MEAN).mul(float(1).sub(U.lines.mul(1 - 2 / Math.PI)));
  // (how many LEDs a pixel spans: from half of one to one and a half the pattern fades out)
  const span = max(fwidth(cell.x), fwidth(cell.y));
  return mix(sharp, mean, smoothstep(0.5, 1.5, span));
}

/** A screen's light at `at` on a face of `pixels` LEDs: the feed in the look, through the LEDs, at the screens' level. */
export function screenColour(U: ScreenUniforms, at: AnyNode, pixels: [number, number]): AnyNode {
  return Fn(() => screenLook(U, at).mul(leds(U, at, pixels)).mul(U.level))();
}

/** The screens' mean light, for the room (src/room-light.ts) and the wall's own light: the feed in its look drawn 64
 *  by 4 (each a 2 x 2 of looks into it), read back now and then (a frame or two late: light about a room changes
 *  slowly), averaged and eased. `mean` is the look's (0 to 1 each, linear), before the LEDs and the screens' level. */
export class ScreenMeter {
  readonly target = new RenderTarget(64, 4);
  readonly mean: [number, number, number] = [0, 0, 0];
  reads = 0;
  private readonly quad = new W.QuadMesh();
  private busy = false;
  constructor(U: ScreenUniforms) {
    const material = new W.NodeMaterial();
    material.fragmentNode = Fn(() => {
      const acc = vec3(0).toVar();
      for (const [dx, dy] of [[-0.25, -0.25], [0.25, -0.25], [-0.25, 0.25], [0.25, 0.25]]) acc.addAssign(screenLook(U, uv().add(vec2(dx / 64, dy / 4))));
      return vec4(acc.mul(0.25), 1);
    })();
    this.quad.material = material;
  }
  /** Draw the small picture and ask for it back (none while the last is still coming). */
  measure(renderer: any): void {
    if (this.busy) return;
    this.busy = true;
    renderer.setRenderTarget(this.target); this.quad.render(renderer); renderer.setRenderTarget(null);
    Promise.resolve(renderer.readRenderTargetPixelsAsync(this.target, 0, 0, 64, 4)).then((px: ArrayLike<number>) => {
      const m = [0, 0, 0], n = Math.floor(px.length / 4);
      for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) m[k] += px[i * 4 + k] / 255;
      for (let k = 0; k < 3; k++) this.mean[k] += (m[k] / Math.max(1, n) - this.mean[k]) * 0.5;
      this.reads++;
    }).catch(() => { /* a lost read: the next one */ }).finally(() => { this.busy = false; });
  }
}

interface Renderer { setRenderTarget(t: RenderTarget | null): void; render(scene: Scene, camera: PerspectiveCamera): unknown; autoClear: boolean }

/** The feed: its camera, and the two targets it draws into in turn. */
export class ScreenFeed {
  // (mipmapped: a screen far off reads its picture from a smaller copy, not a few of its pixels that shimmer)
  readonly targets = [0, 1].map(() => new RenderTarget(FEED_SIZE.w, FEED_SIZE.h, { type: HalfFloatType, generateMipmaps: true, minFilter: LinearMipmapLinearFilter }));
  readonly camera = new PerspectiveCamera(34, FEED_SIZE.w / FEED_SIZE.h, FEED_SIZE.near, FEED_SIZE.far);
  /** the target the screens show */
  cur = 0;
  drawn = 0;
  private n = 0;
  constructor(readonly every = FEED_SIZE.every) {}

  /** Draw the feed this frame (every `every`th call): the scenes from its camera into the other target, `hide` hidden
   *  while it draws (the crowd behind it, as it looks at the stage); then that one is shown. Whether it drew. */
  render(renderer: Renderer, scenes: Scene[], hide: (Object3D | null | undefined)[] = []): boolean {
    if (this.n++ % this.every !== 0) return false;
    const next = 1 - this.cur, was = hide.map((o) => (o ? o.visible : false));
    hide.forEach((o) => { if (o) o.visible = false; });
    const clear = renderer.autoClear;
    renderer.setRenderTarget(this.targets[next]);
    scenes.forEach((s, k) => { renderer.autoClear = k === 0; renderer.render(s, this.camera); });
    renderer.autoClear = clear;
    renderer.setRenderTarget(null);
    hide.forEach((o, k) => { if (o) o.visible = was[k]; });
    this.cur = next; this.drawn++;
    return true;
  }
  get shown() { return this.targets[this.cur].texture; }
}
