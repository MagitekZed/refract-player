// The DJ riser's LED strip (the owner's stage spec, 2026-11-16, put off then: "lets see how the booth looks first";
// 2026-11-20, of one thin strip along the riser's top front edge, in the show's colours, pulsing on the kick like the
// deck LEDs: "i agree, that sounds good"). A row of LEDs on the riser's face to the house, just under its edge:
//   - lit low in the big wall's colour while the song plays, a little higher the louder the song is;
//   - on each kick a pulse leaves the middle and runs out to both ends, whiter at its crest, fading as it goes.
// Dark before the song. `stripColours` is the pure part (each LED's colour at t), the drawing the class; the kick's
// hits and the loudness are the deck LEDs' own (src/booth-decks.ts DeckInputs).
import { BoxGeometry, Color, Group, InstancedMesh, Matrix4, type Material } from "three";
import { lastHit, meterLevel, type DeckInputs } from "./booth-decks";
import type { RGB } from "./cues";

type V3 = [number, number, number];

export const STRIP = {
  /** LEDs along the riser's front; one's size (m: along, up, proud of the skirt); the gap left at each end; its middle
   *  under the riser's top (the edge's steel trim is the top 41 mm: set-pieces.ts) */
  n: 96, led: [0.042, 0.04, 0.008] as V3, margin: 0.06, drop: 0.075,
  /** its level between kicks (of an LED's full), and what the song's loudness adds at the most */
  idle: 0.16, loud: 0.3,
  /** a kick's pulse: how fast it runs out (half strips a second: 4 is the ends in a quarter second, inside a beat at
   *  any tempo the shows play), its width (of a half strip), how much of its crest is white, how much is left of it
   *  at the ends */
  speed: 4, width: 0.14, white: 0.55, ends: 0.45,
  /** all of it against the deck LEDs' own brightness: a strip is 96 of them in a row, and never the brightest thing
   *  on the stage */
  gain: 0.8,
};

/** Each LED's place on a riser of `size` (its own frame: the foot's middle at the origin, its face to the house +z). */
export function stripLayout(size: readonly [number, number, number]): V3[] {
  const [w, h, d] = size, span = w - STRIP.margin * 2;
  return Array.from({ length: STRIP.n }, (_, i) => [-span / 2 + ((i + 0.5) / STRIP.n) * span, h - STRIP.drop, d / 2 + STRIP.led[2] / 2] as V3);
}

/** Each LED's colour at t (r, g, b in `out`, three a LED, from the left): `colour` the big wall's; all dark before
 *  the song (`on` false). */
export function stripColours(t: number, n: number, src: DeckInputs, colour: RGB, on: boolean, out: Float32Array): void {
  if (!on) { out.fill(0, 0, n * 3); return; }
  const base = STRIP.idle + STRIP.loud * meterLevel(0, t, src);
  // how far out from the middle the last kick's pulse has run (0 the middle, 1 an end; no kick yet: no pulse)
  const front = (t - lastHit(src.lanes?.kick, t)) * STRIP.speed;
  const live = front < 1 + STRIP.width * 3;
  for (let i = 0; i < n; i++) {
    const u = Math.abs(((i + 0.5) / n) * 2 - 1), d = (u - front) / STRIP.width;
    const pulse = live ? Math.exp(-d * d) * (1 - (1 - STRIP.ends) * Math.min(1, front)) : 0;
    const v = Math.min(1, base + pulse * (1 - base)) * STRIP.gain, w = pulse * STRIP.white;
    out[i * 3] = (colour[0] * (1 - w) + w) * v; out[i * 3 + 1] = (colour[1] * (1 - w) + w) * v; out[i * 3 + 2] = (colour[2] * (1 - w) + w) * v;
  }
}

/** The strip: its LEDs one instanced mesh, at the riser (its foot and turn); `led` an unlit material that takes each
 *  instance's colour (the deck LEDs': scene.ts boothLedMaterial). */
export class BoothStrip {
  readonly group = new Group();
  readonly layout: V3[];
  private readonly leds: InstancedMesh;
  private readonly colours: Float32Array;
  private readonly c = new Color();

  constructor(riser: { at: V3; yaw: number; size: readonly [number, number, number] }, led: Material, private readonly src: DeckInputs) {
    this.group.position.set(riser.at[0], riser.at[1], riser.at[2]); this.group.rotation.y = riser.yaw;
    this.layout = stripLayout(riser.size);
    this.leds = new InstancedMesh(new BoxGeometry(...STRIP.led), led, this.layout.length);
    const m = new Matrix4();
    this.layout.forEach((p, k) => { this.leds.setMatrixAt(k, m.makeTranslation(p[0], p[1], p[2])); this.leds.setColorAt(k, this.c.setRGB(0, 0, 0)); });
    this.leds.frustumCulled = false;
    this.group.add(this.leds);
    this.colours = new Float32Array(this.layout.length * 3);
  }

  /** The strip lit at t in the big wall's `colour` (dark before the song: `on` false). */
  update(t: number, colour: RGB, on: boolean): void {
    stripColours(t, this.layout.length, this.src, colour, on, this.colours);
    for (let k = 0; k < this.layout.length; k++) this.leds.setColorAt(k, this.c.setRGB(this.colours[k * 3], this.colours[k * 3 + 1], this.colours[k * 3 + 2]));
    if (this.leds.instanceColor) this.leds.instanceColor.needsUpdate = true;
  }
}
