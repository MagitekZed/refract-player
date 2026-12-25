// The stage's objects' surfaces, painted in code when a page loads (the fidelity pass, 2026-11-19): nothing drawn by
// hand and nothing downloaded, the same picture every time (a seeded draw). Each is a canvas the size its object
// needs at a close shot's three pixels a centimetre:
//
//   wrap     a shell's finish: a deep red lacquer over the wood's grain, running round the drum, darker toward its edges
//   head     a coated batter head from its collar to its middle: off-white, worn grey where the sticks land
//   front    the kick's front head: black, a pale ring near its edge, the port
//   cymbal   a cymbal's bronze from its edge over the bow and the bell and back along its underside: the lathe's rings,
//            the hammer's marks on the bow, a brighter bell
//   rug      the kit's rug: a dark field, borders and a medallion; the kit's contact shadows are painted into it once
//            the kit is built (rugShadows: a soft dark patch under every drum, stand and foot: what makes the kit sit
//            on it; the show's light casts no shadows)
//   paper    a set list: lines, no words
//   deck     a stage deck: black-painted boards, their seams, scuffs
//   burst    a guitar's face: a sunburst, amber at the middle through cherry to near black at the body's edge (painted
//            inside the body's own outline, in the box round it)
//   strings  a guitar's six strings (a bass's four) as lines on a clear sheet, the wound ones thicker
//   grille   an amp's cloth, a speaker's shadow behind it (a tile a speaker); weave: the cloth alone
//   mesh     a wedge's steel: holes in rows, a tile ten centimetres
//   panel    a control panel's strip: black, a pale line along each edge, marks along the lower one
import { CanvasTexture, RepeatWrapping, SRGBColorSpace, type Texture } from "three";
import { PORT, RUG, type Shadow } from "./kit-detail";
import { guitarShape } from "./set-detail";
import { blackAfter } from "./set-pieces";
import { outline } from "./prop-geo";
import { FINISHES, type Finish } from "./finishes";

/** A seeded draw: the same numbers every time (mulberry32). */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

type Ctx = CanvasRenderingContext2D;
function paint(w: number, h: number, draw: (c: Ctx, w: number, h: number) => void, o: { around?: boolean; tile?: boolean } = {}): Texture {
  const canvas = document.createElement("canvas");
  canvas.width = w; canvas.height = h;
  draw(canvas.getContext("2d")!, w, h);
  const t = new CanvasTexture(canvas);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 8;
  if (o.around || o.tile) t.wrapS = RepeatWrapping;
  if (o.tile) t.wrapT = RepeatWrapping;
  return t;
}

export interface KitTextures { wrap: Texture; head: Texture; front: Texture; cymbal: Texture; rug: Texture; paper: Texture; deck: Texture }

/** The kit's shadows painted into its rug's picture (src/kit-detail.ts lists them as it builds): the picture's left
 *  edge is the rug's left, its top edge the drummer's back. Once a rug. */
export function rugShadows(rug: Texture, shadows: readonly Shadow[]): void {
  const canvas = rug.image as HTMLCanvasElement, c = canvas.getContext("2d")!;
  if (rug.userData.shadowed) return;
  rug.userData.shadowed = true;
  const px = canvas.width / (RUG.x[1] - RUG.x[0]);
  for (const s of shadows) {
    const x = (s.x - RUG.x[0]) * px, y = (s.z - RUG.z[0]) * px, rad = s.r * px;
    c.save(); c.translate(x, y); c.scale(1, s.long ?? 1);
    const g = c.createRadialGradient(0, 0, 0, 0, 0, rad);
    g.addColorStop(0, `rgba(0, 0, 0, ${s.k})`); g.addColorStop(0.55, `rgba(0, 0, 0, ${s.k * 0.6})`); g.addColorStop(1, "rgba(0, 0, 0, 0)");
    c.fillStyle = g; c.fillRect(-rad, -rad, 2 * rad, 2 * rad);
    c.restore();
  }
  rug.needsUpdate = true;
}

/** a painter's colour from a finish's (0 to 255 a channel), solid or at an alpha */
const rgb = (c: readonly number[]) => `rgb(${c[0]}, ${c[1]}, ${c[2]})`;
const rgba = (c: readonly number[], a: number) => `rgba(${c[0]}, ${c[1]}, ${c[2]}, ${a})`;

/** `finish`: what the shells are lacquered in (src/finishes.ts; the cherry every show had without). */
export function kitTextures(finish: Finish = FINISHES.cherry): KitTextures {
  const W = finish.wrap, R = finish.rug;
  return {
    wrap: paint(1024, 256, (c, w, h) => {
      const r = rng(11);
      c.fillStyle = rgb(W.base); c.fillRect(0, 0, w, h);
      // the grain, round the shell: long thin streaks, darker and lighter
      for (let i = 0; i < 520; i++) {
        const y = r() * h, len = 80 + r() * 520, x = r() * w, dark = r() < 0.7;
        c.strokeStyle = dark ? rgba(W.dark, 0.03 + r() * 0.09) : rgba(W.light, 0.02 + r() * 0.04);
        c.lineWidth = 0.6 + r() * 1.8;
        const wob = (r() - 0.5) * 5;
        for (const off of [0, -w]) { c.beginPath(); c.moveTo(x + off, y); c.bezierCurveTo(x + off + len * 0.3, y + wob, x + off + len * 0.7, y - wob, x + off + len, y + wob * 0.4); c.stroke(); }
      }
      // the figure of the wood across the grain, faint
      for (let x = 0; x < w; x += 2) { c.fillStyle = rgba(W.figure, 0.04 + 0.04 * Math.sin(x * 0.045 + Math.sin(x * 0.011) * 3)); c.fillRect(x, 0, 2, h); }
      // a glitter wrap: flecks through the lacquer, most bright, some dark (after the grain, so the finishes without
      // them are painted from the same draws as ever)
      if (W.sparkle) for (let i = 0; i < 9000 * W.sparkle; i++) { const x = r() * w, y = r() * h, s = 0.6 + r() * 1.6, a = 0.25 + r() * 0.7; c.fillStyle = r() < 0.75 ? `rgba(255, 255, 255, ${a})` : `rgba(40, 42, 50, ${a * 0.6})`; c.fillRect(x, y, s, s); }
      // a burst: darker toward the hoops
      const g = c.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, rgba(W.edge, 0.6)); g.addColorStop(0.22, rgba(W.edge, 0)); g.addColorStop(0.78, rgba(W.edge, 0)); g.addColorStop(1, rgba(W.edge, 0.6));
      c.fillStyle = g; c.fillRect(0, 0, w, h);
    }, { around: true }),

    // the head's profile is four points (src/kit-detail.ts headOf): the picture's bottom third and a bit is the collar,
    // from a third down to its top the flat of the head, the middle at the top
    head: paint(64, 384, (c, w, h) => {
      const r = rng(23), flat = h * (1 / 3);
      c.fillStyle = "rgb(202, 198, 188)"; c.fillRect(0, 0, w, h);
      const g = c.createLinearGradient(0, 0, 0, flat);
      g.addColorStop(0, "rgba(120, 116, 110, 0.6)"); g.addColorStop(0.3, "rgba(130, 126, 120, 0.42)"); g.addColorStop(0.55, "rgba(150, 146, 140, 0.08)"); g.addColorStop(1, "rgba(150, 146, 140, 0)");
      c.fillStyle = g; c.fillRect(0, 0, w, flat);
      for (let i = 0; i < 260; i++) { c.fillStyle = `rgba(90, 86, 80, ${r() * 0.12})`; c.fillRect(r() * w, r() * flat * 0.5, 1 + r() * 3, 1 + r() * 2); }
      // the collar: the head's film bare of its coating at the bend, in the hoop's shade
      c.fillStyle = "rgba(60, 58, 54, 0.45)"; c.fillRect(0, flat * 1.02, w, h);
      c.fillStyle = "rgba(30, 28, 26, 0.5)"; c.fillRect(0, h * 0.7, w, h);
    }, { around: true }),

    front: paint(512, 512, (c, w, h) => {
      c.fillStyle = "rgb(13, 13, 15)"; c.fillRect(0, 0, w, h);
      c.strokeStyle = "rgba(214, 206, 188, 0.85)"; c.lineWidth = 5;
      c.beginPath(); c.arc(w / 2, h / 2, w * 0.435, 0, Math.PI * 2); c.stroke();
      c.strokeStyle = "rgba(214, 206, 188, 0.4)"; c.lineWidth = 1.5;
      c.beginPath(); c.arc(w / 2, h / 2, w * 0.415, 0, Math.PI * 2); c.stroke();
      // the port: the dark inside of the drum (the picture's top is the head's top)
      const reach = 0.5 / 0.274;   // the picture's half is the head's radius (KICK.r - 0.006)
      c.fillStyle = "rgb(2, 2, 2)";
      c.beginPath(); c.arc(PORT.u * w, (1 - PORT.v) * h, PORT.r * reach * w, 0, Math.PI * 2); c.fill();
    }),

    // 39 points along the profile (src/kit-detail.ts cymbalProfile): the top from the edge (1) over the bow (to 13) and
    // the bell (to 19), then the underside back out; the picture's top row is the last point
    cymbal: paint(512, 390, (c, w, h) => {
      const r = rng(37), row = (j: number) => h - (j / 38) * h;
      c.fillStyle = "rgb(205, 164, 92)"; c.fillRect(0, 0, w, h);
      // the lathe's rings: every row its own tone, in bands
      let band = 0;
      for (let y = 0; y < h; y++) { if (y % 7 === 0) band = (r() - 0.5) * 0.16; const v = band + (r() - 0.5) * 0.14; c.fillStyle = v > 0 ? `rgba(255, 236, 190, ${v})` : `rgba(60, 36, 8, ${-v})`; c.fillRect(0, y, w, 1); }
      // the bell: brighter, less turned
      c.fillStyle = "rgba(255, 226, 150, 0.22)"; c.fillRect(0, row(19), w, row(13) - row(19));
      // the hammer's marks on the bow: shallow dents, a little darker, a bright rim under each
      for (let i = 0; i < 520; i++) {
        const x = r() * w, y = row(1.5 + r() * 10.5), rx = 4 + r() * 6, ry = 3 + r() * 3;
        c.fillStyle = `rgba(70, 44, 12, ${0.08 + r() * 0.1})`; c.beginPath(); c.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); c.fill();
        c.fillStyle = `rgba(255, 240, 200, ${0.05 + r() * 0.06})`; c.beginPath(); c.ellipse(x, y + ry * 0.7, rx * 0.8, ry * 0.35, 0, 0, Math.PI * 2); c.fill();
      }
      // the underside: duller
      c.fillStyle = "rgba(60, 40, 14, 0.25)"; c.fillRect(0, 0, w, row(19.5));
    }, { around: true }),

    rug: paint(1024, Math.round((1024 * (RUG.z[1] - RUG.z[0])) / (RUG.x[1] - RUG.x[0])), (c, w, h) => {
      const r = rng(53);
      c.fillStyle = rgb(R.field); c.fillRect(0, 0, w, h);
      // the borders: a dark band, a pale line, a band of small diamonds, a pale line
      const band = (inset: number, width: number, style: string) => { c.strokeStyle = style; c.lineWidth = width; c.strokeRect(inset + width / 2, inset + width / 2, w - 2 * inset - width, h - 2 * inset - width); };
      band(0, 26, rgb(R.bands[0])); band(26, 4, rgb(R.line)); band(30, 44, rgb(R.bands[1])); band(74, 4, rgb(R.line)); band(78, 10, rgb(R.bands[2]));
      const diamond = (x: number, y: number, s: number, style: string) => { c.fillStyle = style; c.beginPath(); c.moveTo(x, y - s); c.lineTo(x + s * 0.7, y); c.lineTo(x, y + s); c.lineTo(x - s * 0.7, y); c.closePath(); c.fill(); };
      for (let x = 60; x < w - 40; x += 46) for (const y of [52, h - 52]) { diamond(x, y, 15, rgb(R.gems[0])); diamond(x, y, 7, rgb(R.gems[1])); }
      for (let y = 98; y < h - 80; y += 46) for (const x of [52, w - 52]) { diamond(x, y, 15, rgb(R.gems[0])); diamond(x, y, 7, rgb(R.gems[1])); }
      // the field: a lattice of small motifs, and a medallion in the middle
      for (let j = 0, y = 130; y < h - 110; y += 58, j++) for (let x = 130 + (j % 2) * 34; x < w - 110; x += 68) { diamond(x, y, 12, rgb(R.motifs[0])); diamond(x, y, 5, rgb(R.motifs[1])); }
      [190, 168, 160, 108, 60, 28].forEach((s, k) => diamond(w / 2, h / 2, s, rgb(R.medallion[k])));
      // the weave: every row and column a hair lighter or darker, and the wear of years
      for (let y = 0; y < h; y += 2) { c.fillStyle = `rgba(0, 0, 0, ${r() * 0.1})`; c.fillRect(0, y, w, 1); }
      for (let x = 0; x < w; x += 2) { c.fillStyle = `rgba(255, 240, 220, ${r() * 0.035})`; c.fillRect(x, 0, 1, h); }
      for (let i = 0; i < 60; i++) { const x = r() * w, y = r() * h, s = 30 + r() * 90; const g = c.createRadialGradient(x, y, 0, x, y, s); g.addColorStop(0, `rgba(120, 104, 90, ${0.03 + r() * 0.05})`); g.addColorStop(1, "rgba(120, 104, 90, 0)"); c.fillStyle = g; c.fillRect(x - s, y - s, 2 * s, 2 * s); }
      // (the kit's shadows go on it once the kit is built: rugShadows)
    }),

    paper: paint(128, 180, (c, w, h) => {
      const r = rng(71);
      c.fillStyle = "rgb(206, 204, 196)"; c.fillRect(0, 0, w, h);
      c.fillStyle = "rgb(40, 40, 44)";
      for (let i = 0, y = 16; y < h - 14; y += 11, i++) c.fillRect(12, y, 30 + r() * 72, i % 5 === 4 ? 0 : 5);
    }),

    deck: paint(1024, 1024, (c, w, h) => {
      const r = rng(89);
      // (the show's deck is a quarter grey in the beams: src/stage.ts STAGE_SURFACES)
      c.fillStyle = "rgb(137, 137, 142)"; c.fillRect(0, 0, w, h);
      for (let i = 0; i < 9000; i++) { c.fillStyle = r() < 0.5 ? `rgba(0, 0, 0, ${r() * 0.09})` : `rgba(255, 255, 255, ${r() * 0.05})`; c.fillRect(r() * w, r() * h, 1 + r() * 26, 1 + r() * 2); }
      // the boards' seams (a board a quarter of the picture wide, its ends staggered), then scuffs across them
      c.fillStyle = "rgba(0, 0, 0, 0.55)";
      for (let k = 0; k < 4; k++) { c.fillRect((k * w) / 4, 0, 2, h); c.fillRect((k * w) / 4, ((k * 0.37 + 0.2) % 1) * h, w / 4, 2); }
      for (let i = 0; i < 70; i++) { const x = r() * w, y = r() * h, a = r() * Math.PI, l = 20 + r() * 120; c.strokeStyle = `rgba(190, 190, 196, ${0.04 + r() * 0.1})`; c.lineWidth = 0.7 + r() * 2; c.beginPath(); c.moveTo(x, y); c.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); c.stroke(); }
    }, { tile: true }),
  };
}

export interface SetTextures { burst: Texture; strings: Texture; bassStrings: Texture; grille: Texture; weave: Texture; mesh: Texture; panel: Texture; skirt: Texture; keys76: Texture; keys61: Texture; keys88: Texture; harp: Texture }

/** A keyboard's keys from above, its low end at the picture's left and its player's edge at the bottom: the white
 *  keys with the gaps between them, the black keys painted where they stand (what a far shot reads; up close they
 *  stand on it: src/set-pieces.ts keysBed). */
function keysPicture(whites: number, from: number): Texture {
  return paint(whites * 16, 96, (c, w, h) => {
    c.fillStyle = "rgb(226, 222, 212)"; c.fillRect(0, 0, w, h);
    const edge = c.createLinearGradient(0, h - 10, 0, h);
    edge.addColorStop(0, "rgba(0, 0, 0, 0)"); edge.addColorStop(1, "rgba(0, 0, 0, 0.18)");
    c.fillStyle = edge; c.fillRect(0, h - 10, w, 10);
    for (let j = 0; j < whites; j++) {
      c.fillStyle = "rgba(20, 18, 16, 0.75)"; c.fillRect(j * 16 + 15, 0, 1.2, h);
      if (j + 1 < whites && blackAfter(from, j)) { c.fillStyle = "rgb(14, 14, 16)"; c.fillRect((j + 1) * 16 - 4.7, 0, 9.4, h * 0.62); }
    }
  });
}
export type PropTextures = KitTextures & SetTextures;

/** An amp's cloth: a basket weave, light threads over dark, in the finish's colours (`C`); `cone`: a speaker's
 *  shadow behind it. */
function cloth(cone: boolean, C: Finish["amp"]["cloth"]): Texture {
  return paint(256, 256, (c, w, h) => {
    const r = rng(cone ? 101 : 103);
    c.fillStyle = rgb(C.ground); c.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 4) for (let x = 0; x < w; x += 4) {
      const over = ((x >> 2) + (y >> 2)) % 2 === 0;
      c.fillStyle = rgba(over ? C.over : C.under, 0.16 + r() * 0.16);
      c.fillRect(x + (over ? 0 : 1), y + (over ? 1 : 0), over ? 4 : 2, over ? 2 : 4);
    }
    if (!cone) return;
    // the speaker behind it: its hole in the baffle darker, the cone's cap a touch lighter
    const g = c.createRadialGradient(w / 2, h / 2, w * 0.3, w / 2, h / 2, w * 0.43);
    g.addColorStop(0, "rgba(0, 0, 0, 0.42)"); g.addColorStop(0.85, "rgba(0, 0, 0, 0.42)"); g.addColorStop(1, "rgba(0, 0, 0, 0)");
    c.fillStyle = g; c.fillRect(0, 0, w, h);
    const cap = c.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w * 0.1);
    cap.addColorStop(0, "rgba(120, 120, 126, 0.16)"); cap.addColorStop(1, "rgba(120, 120, 126, 0)");
    c.fillStyle = cap; c.fillRect(0, 0, w, h);
  }, { tile: true });
}
/** Strings as lines along a clear sheet: the low ones wound and thicker, at the top of the picture's... the sheet's
 *  low side (v 0) is the string nearest the player's chin (the lowest note), as a guitar is strung. */
function stringSheet(n: number, spread: number): Texture {
  return paint(8, 256, (c, w, h) => {
    const pad = (0.003 / (spread + 0.006)) * h;
    for (let k = 0; k < n; k++) {
      // (the picture's top row is v 1: the high strings)
      const y = pad + ((h - 2 * pad) * (n - 1 - k)) / (n - 1), thick = n === 4 ? 5.5 - k * 0.8 : 3.4 - k * 0.42;
      c.fillStyle = k < n / 2 ? "rgba(196, 180, 150, 0.95)" : "rgba(214, 214, 220, 0.95)";
      c.fillRect(0, y - thick / 2, w, thick);
    }
  });
}

/** `finish`: what the guitar's face is finished in, and the amps' cloth and panel (src/finishes.ts; the cherry
 *  sunburst and the black amps without). */
export function setTextures(finish: Finish = FINISHES.cherry): SetTextures {
  const g = guitarShape(false), [x0, y0, x1, y1] = g.box, B = finish.burst, A = finish.amp;
  return {
    burst: paint(512, Math.round((512 * (y1 - y0)) / (x1 - x0)), (c, w, h) => {
      const r = rng(113), X = (x: number) => ((x - x0) / (x1 - x0)) * w, Y = (y: number) => (1 - (y - y0) / (y1 - y0)) * h;
      // (the body's edges take the picture's rim: near black)
      c.fillStyle = rgb(B.rim); c.fillRect(0, 0, w, h);
      const path = () => { const pts = outline(g.body).getPoints(8); c.beginPath(); pts.forEach((p, i) => (i ? c.lineTo(X(p.x), Y(p.y)) : c.moveTo(X(p.x), Y(p.y)))); c.closePath(); };
      c.save(); path(); c.clip();
      const cx = X(-0.03), cy = Y(0), rad = w * 0.5;
      const burst = c.createRadialGradient(cx, cy, 0, cx, cy, rad);
      burst.addColorStop(0, rgb(B.stops[0])); burst.addColorStop(0.38, rgb(B.stops[1])); burst.addColorStop(0.7, rgb(B.stops[2])); burst.addColorStop(1, rgb(B.stops[3]));
      c.fillStyle = burst; c.fillRect(0, 0, w, h);
      // the grain under the lacquer, along the body
      for (let i = 0; i < 220; i++) { const y = r() * h, x = r() * w, len = 60 + r() * 260; c.strokeStyle = rgba(B.grain, 0.03 + r() * 0.08); c.lineWidth = 0.6 + r() * 1.4; c.beginPath(); c.moveTo(x, y); c.bezierCurveTo(x + len * 0.3, y + (r() - 0.5) * 6, x + len * 0.7, y + (r() - 0.5) * 6, x + len, y + (r() - 0.5) * 4); c.stroke(); }
      // the burst's dark rim, following the outline
      for (const [width, blur, alpha] of [[70, 26, 0.55], [34, 12, 0.7], [12, 4, 0.85]] as [number, number, number][]) { c.filter = `blur(${blur}px)`; c.strokeStyle = rgba(B.line, alpha); c.lineWidth = width; path(); c.stroke(); }
      c.filter = "none";
      c.restore();
    }),
    strings: stringSheet(6, g.spread[0]),
    bassStrings: stringSheet(4, guitarShape(true).spread[0]),
    grille: cloth(true, A.cloth),
    weave: cloth(false, A.cloth),
    mesh: paint(128, 128, (c, w, h) => {
      c.fillStyle = "rgb(52, 52, 56)"; c.fillRect(0, 0, w, h);
      c.fillStyle = "rgb(5, 5, 6)";
      for (let j = 0; j < 8; j++) for (let i = 0; i < 8; i++) { c.beginPath(); c.arc(i * 16 + (j % 2 ? 12 : 4), j * 16 + 8, 5.4, 0, Math.PI * 2); c.fill(); }
    }, { tile: true }),
    // a deck's skirt: black cloth in pleats, a tile half a metre
    skirt: paint(256, 64, (c, w, h) => {
      for (let x = 0; x < w; x++) { const v = Math.round(34 + 22 * Math.sin((x / w) * Math.PI * 2 * 4) + 6 * Math.sin((x / w) * Math.PI * 2 * 13)); c.fillStyle = `rgb(${v}, ${v}, ${v + 2})`; c.fillRect(x, 0, 1, h); }
      const fade = c.createLinearGradient(0, 0, 0, h);
      fade.addColorStop(0, "rgba(0, 0, 0, 0.35)"); fade.addColorStop(0.15, "rgba(0, 0, 0, 0)"); fade.addColorStop(1, "rgba(0, 0, 0, 0.25)");
      c.fillStyle = fade; c.fillRect(0, 0, w, h);
    }, { tile: true }),
    keys76: keysPicture(45, 2),
    keys61: keysPicture(36, 0),
    keys88: keysPicture(52, 5),
    // a grand's inside from above (its keys at the picture's left, its straight side at the bottom): the soundboard,
    // the gold frame's rim and struts, the strings fanning to the tail, the dampers in a row behind the keys
    harp: paint(512, 384, (c, w, h) => {
      const r = rng(131), X = (u: number) => (u / 2) * w, Y = (v: number) => (1 - v / 1.5) * h;
      c.fillStyle = "rgb(150, 100, 48)"; c.fillRect(0, 0, w, h);
      for (let i = 0; i < 140; i++) { c.strokeStyle = `rgba(70, 40, 14, ${0.05 + r() * 0.1})`; c.lineWidth = 0.6 + r(); const y = r() * h; c.beginPath(); c.moveTo(0, y); c.lineTo(w, y + (r() - 0.5) * 10); c.stroke(); }
      // the strings: from the pins behind the keys out toward the tail, the bass ones (the straight side) longest
      for (let k = 0; k < 110; k++) { const v = 0.08 + (k / 109) * 1.3, far = 1.9 - (k / 109) * 1.35; c.strokeStyle = k < 26 ? "rgba(214, 150, 96, 0.85)" : "rgba(226, 226, 232, 0.6)"; c.lineWidth = k < 26 ? 1.5 : 0.7; c.beginPath(); c.moveTo(X(0.22), Y(v)); c.lineTo(X(far), Y(Math.min(1.42, v * 0.8 + 0.12))); c.stroke(); }
      // the frame: gold, round the rim and in struts along it
      c.strokeStyle = "rgb(204, 160, 70)"; c.lineWidth = 16; c.strokeRect(8, 8, w - 16, h - 16);
      c.lineWidth = 9;
      for (const [v0, v1, u1] of [[0.3, 0.2, 1.85], [0.62, 0.52, 1.7], [0.95, 0.85, 1.35], [1.25, 1.2, 0.95]]) { c.beginPath(); c.moveTo(X(0.12), Y(v0)); c.lineTo(X(u1), Y(v1)); c.stroke(); }
      c.fillStyle = "rgb(196, 152, 66)"; c.fillRect(X(0.03), 0, X(0.16), h);
      for (let k = 0; k < 150; k++) { c.fillStyle = "rgba(60, 40, 12, 0.7)"; c.beginPath(); c.arc(X(0.05 + r() * 0.12), r() * h, 1.6, 0, Math.PI * 2); c.fill(); }
      // the dampers
      c.fillStyle = "rgb(18, 16, 16)"; c.fillRect(X(0.25), Y(1.36), X(0.035), Y(0.1) - Y(1.36));
    }),
    panel: paint(256, 64, (c, w, h) => {
      c.fillStyle = rgb(A.panel.ground); c.fillRect(0, 0, w, h);
      // brushed: fine streaks along it
      const r = rng(127);
      for (let y = 0; y < h; y++) { c.fillStyle = `rgba(255, 255, 255, ${r() * 0.05})`; c.fillRect(0, y, w, 1); }
      c.fillStyle = rgb(A.panel.line);
      c.fillRect(0, 5, w, 2); c.fillRect(0, h - 7, w, 2);
      for (let x = 4; x < w; x += 8) c.fillRect(x, h - 15, 1, x % 32 === 4 ? 7 : 4);
    }, { tile: true }),
  };
}

/** Every rebuilt object's pictures. */
export const propTextures = (finish: Finish = FINISHES.cherry): PropTextures => ({ ...kitTextures(finish), ...setTextures(finish) });
