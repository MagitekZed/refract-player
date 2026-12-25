// The DJ's gear lit (the owner, 2026-11-16: "we could add some LED lights, etc. to the turn tables too", then of four
// suggestions, "all four"): on the booth's table (stage.ts: two decks either side of a mixer, a laptop on the right),
//   - a ring of LEDs round each deck's platter, one lit chasing round as the platter turns at 33 1/3, a short tail
//     behind it, the whole ring flashing on each kick;
//   - the mixer's two level meters, eight segments each (green, amber, red): the song's loudness on the left, the drums'
//     on the right;
//   - four pads by two on each deck's front edge, each lit by a lane's hits (the kick, the snare, the hats, the toms on
//     the first row; the cymbals, the bass, the catch-all and the voice on the second), dim between;
//   - the laptop's screen, toward the DJ, the song's waveform scrolling past a playhead.
// The rings and the pads in the big wall's colour; the meters their own. Lit whatever the show does (the gear is on
// while the song plays), dark before it. `deckColours` is the pure part (each LED's colour at t), the drawing the class.
import { BoxGeometry, Group, InstancedMesh, Matrix4, Mesh, PlaneGeometry, Quaternion, Vector3, Euler, Color, DataTexture, RGBAFormat, UnsignedByteType, LinearFilter, ClampToEdgeWrapping, LinearSRGBColorSpace, type Material } from "three";
import { makeCanvas, clamp01 } from "./wall-util";
import type { RGB } from "./cues";

type V3 = [number, number, number];

export const DECKS = {
  /** the booth's table top and the decks' tops over the booth's foot (stage.ts: the table 0.95 + its metal top 0.03,
   *  the players and the mixer 0.1 on it) */
  top: 1.081,
  /** the decks' and the mixer's middles across, the platters' middle in depth, their rings' radius, LEDs a ring */
  deck: 0.55, platterZ: -0.13, ringR: 0.13, ringN: 24,
  /** turns a second (33 1/3 rpm), the tail's LEDs, a kick's flash (s) */
  turns: 33.333 / 60, tail: 4, kick: 0.12,
  /** the pads: four across (x from the deck's middle), two rows (z), a hit's glow (s) */
  padX: [-0.12, -0.04, 0.04, 0.12], padZ: [0.045, 0.085], pad: 0.15,
  /** the lanes each pad answers, deck by deck, row by row */
  padLanes: [["kick", "snare", "hihat", "toms"], ["cymbals", "bass", "other", "vocals"]],
  /** the meters: their x, the segments' z from the back, eight a meter */
  meterX: [-0.05, 0.05], meterZ: -0.28, meterStep: 0.03, meterN: 8,
  /** loudness (LUFS) and envelope (dBFS) spans read as an empty and a full meter */
  lufs: [-38, -6] as [number, number], db: [-40, -4] as [number, number],
  /** an LED's size (m) and an unlit one's glow */
  led: 0.016, idle: 0.025,
  /** the laptop's screen (stage.ts: at (0.95, 1.0, 0) tipped 0.35 back, 0.34 x 0.23) and its texture's size */
  laptop: { at: [0.95, 1.0, 0.0] as V3, tilt: -0.35, size: [0.32, 0.21] as [number, number], tex: [48, 30] as [number, number] },
};

export type DeckLedKind = "ring" | "pad" | "meter";
export interface DeckLed { kind: DeckLedKind; pos: V3; deck: number; i: number; row?: number }

/** Every LED's place on the booth's table (the booth's own frame, its foot at the origin) and what it is. */
export function deckLayout(): DeckLed[] {
  const out: DeckLed[] = [];
  for (let d = 0; d < 2; d++) {
    const cx = d ? DECKS.deck : -DECKS.deck;
    for (let i = 0; i < DECKS.ringN; i++) {
      const a = (i / DECKS.ringN) * Math.PI * 2;
      out.push({ kind: "ring", pos: [cx + Math.sin(a) * DECKS.ringR, DECKS.top, DECKS.platterZ + Math.cos(a) * DECKS.ringR], deck: d, i });
    }
    DECKS.padZ.forEach((z, row) => DECKS.padX.forEach((x, i) => out.push({ kind: "pad", pos: [cx + x, DECKS.top, z], deck: d, i, row })));
  }
  DECKS.meterX.forEach((x, m) => { for (let i = 0; i < DECKS.meterN; i++) out.push({ kind: "meter", pos: [x, DECKS.top, DECKS.meterZ + i * DECKS.meterStep], deck: m, i }); });
  return out;
}

/** What the gear reads for the song: the lanes' hits (time, velocity) sorted, the loudness and the envelopes. */
export interface DeckInputs {
  lanes: Record<string, [number, number][]> | null;
  loudness: number[] | null; envelopes: Record<string, number[]> | null; hop: number;
}

/** The latest hit of a sorted lane at or before t, or -Infinity. */
export function lastHit(hits: readonly [number, number][] | undefined, t: number): number {
  if (!hits?.length) return -Infinity;
  let lo = 0, hi = hits.length;
  while (lo < hi) { const m = (lo + hi) >> 1; if (hits[m][0] <= t) lo = m + 1; else hi = m; }
  return lo ? hits[lo - 1][0] : -Infinity;
}
const at = (xs: number[] | null | undefined, hop: number, t: number) => (xs?.length ? xs[Math.max(0, Math.min(xs.length - 1, Math.round(t / hop)))] : -Infinity);

/** A meter's level (0 to 1): the song's loudness on the left, the drums' envelope on the right. */
export function meterLevel(m: number, t: number, src: DeckInputs): number {
  if (m === 0) { const v = at(src.loudness, src.hop, t); return clamp01((v - DECKS.lufs[0]) / (DECKS.lufs[1] - DECKS.lufs[0])); }
  const v = at(src.envelopes?.drums ?? src.envelopes?.mix, src.hop, t);
  return clamp01((v - DECKS.db[0]) / (DECKS.db[1] - DECKS.db[0]));
}

/** Each LED's colour at t (r, g, b in `out`, three a LED, in `layout`'s order): `colour` the big wall's; all dark
 *  before the song (`on` false). */
export function deckColours(t: number, layout: readonly DeckLed[], src: DeckInputs, colour: RGB, on: boolean, out: Float32Array): void {
  const kickAgo = t - lastHit(src.lanes?.kick, t);
  const flash = kickAgo < DECKS.kick ? 1 - kickAgo / DECKS.kick : 0;
  const levels = [meterLevel(0, t, src), meterLevel(1, t, src)];
  layout.forEach((l, k) => {
    let c: RGB = [0, 0, 0], v = 0;
    if (!on) { out.set([0, 0, 0], k * 3); return; }
    if (l.kind === "ring") {
      // the lit LED where the platter has turned to (the right deck half a turn on), its tail behind it
      const pos = (t * DECKS.turns + l.deck * 0.5) * DECKS.ringN;
      const lead = ((Math.floor(pos) % DECKS.ringN) + DECKS.ringN) % DECKS.ringN;
      const behind = (lead - l.i + DECKS.ringN) % DECKS.ringN;
      v = behind <= DECKS.tail ? 1 - behind / (DECKS.tail + 1) : DECKS.idle;
      c = colour;
      v = Math.max(v, flash * 0.8);
      if (flash > 0.5 && behind > DECKS.tail) c = [1, 1, 1];
    } else if (l.kind === "pad") {
      const lane = DECKS.padLanes[l.row!][(l.i + l.deck * 2) % 4];
      const ago = t - lastHit(src.lanes?.[lane], t);
      v = ago < DECKS.pad ? 1 - ago / DECKS.pad : DECKS.idle;
      c = ago < DECKS.pad * 0.3 ? [1, 1, 1] : colour;
    } else {
      const lit = (l.i + 0.5) / DECKS.meterN <= levels[l.deck];
      c = l.i >= DECKS.meterN - 1 ? [1, 0.08, 0.05] : l.i >= DECKS.meterN - 3 ? [1, 0.6, 0.05] : [0.2, 1, 0.25];
      v = lit ? 1 : DECKS.idle;
    }
    out[k * 3] = c[0] * v; out[k * 3 + 1] = c[1] * v; out[k * 3 + 2] = c[2] * v;
  });
}

/** The gear's lights: the LEDs as one instanced mesh, the laptop's screen a plane with its own small texture. Placed
 *  at the booth (its foot and turn); `mats.led` an unlit material that takes each instance's colour, `mats.screen`
 *  one that shows a texture. */
export class BoothDecks {
  readonly group = new Group();
  readonly layout = deckLayout();
  private readonly leds: InstancedMesh;
  private readonly colours: Float32Array;
  private readonly screen: { canvas: HTMLCanvasElement | OffscreenCanvas; ctx: CanvasRenderingContext2D; tex: DataTexture; pixels: Uint8Array } | null = null;
  private readonly c = new Color();

  constructor(booth: { at: V3; yaw: number }, mats: { led: Material; screen?: (tex: DataTexture) => Material }, private readonly src: DeckInputs) {
    this.group.position.set(booth.at[0], booth.at[1], booth.at[2]); this.group.rotation.y = booth.yaw;
    this.leds = new InstancedMesh(new BoxGeometry(DECKS.led, 0.004, DECKS.led), mats.led, this.layout.length);
    const m = new Matrix4();
    this.layout.forEach((l, k) => { this.leds.setMatrixAt(k, m.makeTranslation(l.pos[0], l.pos[1], l.pos[2])); this.leds.setColorAt(k, this.c.setRGB(0, 0, 0)); });
    this.leds.frustumCulled = false;
    this.group.add(this.leds);
    this.colours = new Float32Array(this.layout.length * 3);
    if (mats.screen && (typeof OffscreenCanvas !== "undefined" || typeof document !== "undefined")) {
      const [w, h] = DECKS.laptop.tex, pixels = new Uint8Array(w * h * 4);
      const tex = new DataTexture(pixels, w, h, RGBAFormat, UnsignedByteType);
      tex.minFilter = LinearFilter; tex.magFilter = LinearFilter; tex.wrapS = ClampToEdgeWrapping; tex.wrapT = ClampToEdgeWrapping; tex.colorSpace = LinearSRGBColorSpace;
      const { canvas, ctx } = makeCanvas(w, h);
      this.screen = { canvas, ctx, tex, pixels };
      // the screen faces the DJ (the booth's back, -z), on the laptop's lid tipped back
      const L = DECKS.laptop, plane = new Mesh(new PlaneGeometry(L.size[0], L.size[1]), mats.screen(tex));
      plane.matrixAutoUpdate = false;
      plane.matrix.compose(new Vector3(...L.at), new Quaternion().setFromEuler(new Euler(L.tilt, 0, 0)), new Vector3(1, 1, 1))
        .multiply(new Matrix4().makeTranslation(0, 0.115, -0.007)).multiply(new Matrix4().makeRotationY(Math.PI));
      this.group.add(plane);
    }
  }

  /** The gear lit at t in the big wall's `colour` (dark before the song: `on` false). */
  update(t: number, colour: RGB, on: boolean): void {
    deckColours(t, this.layout, this.src, colour, on, this.colours);
    for (let k = 0; k < this.layout.length; k++) this.leds.setColorAt(k, this.c.setRGB(this.colours[k * 3], this.colours[k * 3 + 1], this.colours[k * 3 + 2]));
    if (this.leds.instanceColor) this.leds.instanceColor.needsUpdate = true;
    if (this.screen) this.drawScreen(t, colour, on);
  }

  /** The laptop: the mix's envelope scrolling past a playhead a third in, the beats it has passed dimmer. */
  private drawScreen(t: number, colour: RGB, on: boolean): void {
    const { ctx, tex, pixels } = this.screen!, [W, H] = DECKS.laptop.tex, env = this.src.envelopes?.mix;
    ctx.fillStyle = on ? "#0b1020" : "#000"; ctx.fillRect(0, 0, W, H);
    if (on && env) {
      const P = Math.round(W / 3), per = 0.08;
      for (let x = 0; x < W; x++) {
        const v = clamp01((at(env, this.src.hop, t + (x - P) * per) + 60) / 60), h = Math.round(v * (H / 2 - 3));
        ctx.fillStyle = x < P ? "rgba(120,140,190,0.8)" : `rgb(${Math.round(80 + 175 * colour[0])},${Math.round(80 + 175 * colour[1])},${Math.round(80 + 175 * colour[2])})`;
        ctx.fillRect(x, H / 2 - h, 1, h * 2 + 1);
      }
      ctx.fillStyle = "#fff"; ctx.fillRect(P, 2, 1, H - 4);
    }
    const img = ctx.getImageData(0, 0, W, H).data;
    for (let y = 0; y < H; y++) { const s = (H - 1 - y) * W * 4, d = y * W * 4; for (let x = 0; x < W * 4; x++) pixels[d + x] = img[s + x]; }
    tex.needsUpdate = true;
  }
}
