// The filmed look (the owner's list of 2026-12-03, "the filmed look": lens streaks, ghosts, dirt, grain, handheld drift;
// 2026-12-08: "the film look should be subtle, and all the looks should match the music style. perhaps a small pool of
// options for each genre that is selected by the seed?"). The show was drawn as a perfect eye sees it; a concert film
// is shot through glass by people holding cameras. What a look is made of:
//
//   ghosts     the lens's reflections of what is brightest: soft blobs on the line through the picture's middle,
//              opposite the source, each its own tint; and a halo, an arc of a ring round the middle
//   streaks    a bright source drawn out sideways (an anamorphic lens's line), in the look's tint
//   dirt       dust, smudges and a hair or two on the front glass, seen only where the picture glows round them
//   halation   film's warm glow round its brightest parts (the bloom again, in the look's tint)
//   grain      the film's grain, coarser or finer, most in the middle tones, a new frame of it 24 times a second
//   vignette   the corners a little darker
//   drift      the operator's hands: the shot's camera turned by a slow, small wander (a held camera the most, the
//              wide shot from the house the least; the free camera and a camera picked from the menu never)
//
// A song gets a look by its family (the palette's read of the tagger's tags, as the finishes and the wardrobe read it)
// and its seed, which picks among the two or three looks a family wears; a rock song in a show band's family takes the
// rock looks. Everything here is subtle on purpose: no look tints the picture (the palette is the show's), and each
// effect is a touch you notice when you look for it. `?film=0` draws the picture as it was; `?film=<name>` any song in
// that look. This file is the choosing and what can be tested without a GPU; the drawing is src/film-nodes.ts.
import { familyFor, type Family } from "../../planner/src/library/palette.ts";

type RGB = [number, number, number];
export type FilmName = "broadcast" | "anamorphic" | "sixteen" | "handheld" | "grit" | "glow" | "gloss";

export interface FilmLook {
  name: FilmName;
  /** the ghosts: how strong (of the bloom over OVER.ghosts), their two tints (alternating along the line), the halo's share */
  ghosts: number; tints: [RGB, RGB]; halo: number;
  /** the streaks: how strong (a streak's middle is about 3.2 / its reach in sixteen-pixel runs of this, of the bloom over
   *  OVER.streaks: at 5 and a third of the picture, a blinder's line reads clearly), their tint, how far they reach each
   *  way (of the picture's width) */
  streaks: number; streakTint: RGB; reach: number;
  /** the dirt on the glass: how much of the glow round it it catches */
  dirt: number;
  /** halation: how much of the bloom comes back in its tint */
  halation: number; haloTint: RGB;
  /** the grain: its strength (of full white, in the middle tones) and its size (pixels at 1440 lines) */
  grain: number; size: number;
  /** the corners: how much darker at the far corner */
  vignette: number;
  /** the operator's hands: how far the camera wanders (degrees, on a held shot) */
  drift: number;
}

/** What the lens effects take of the bloom: only what is over this (the bloom is the picture's glow, strength included:
 *  a truss's lenses reach about 0.3 to 0.6 of it, blinders into the lens many times that). */
export const OVER = { ghosts: 0.2, streaks: 0.3 };
/** The ghosts along the line from the source through the middle: where each sits (0 the mirror image of the source, 1
 *  the middle, toward 2 the source), how big a share, which tint. */
export const GHOSTS: { at: number; share: number; tint: 0 | 1 }[] = [
  { at: -0.35, share: 0.5, tint: 0 }, { at: 0.25, share: 1, tint: 1 }, { at: 0.62, share: 0.7, tint: 0 }, { at: 1.3, share: 0.45, tint: 1 }, { at: 1.62, share: 0.3, tint: 0 },
];
/** The halo's ring: its radius (of the picture's height) and its width. */
export const HALO = { r: 0.42, wide: 0.06 };

const WARM: RGB = [1, 0.72, 0.45], COOL: RGB = [0.45, 0.7, 1], WHITE: RGB = [1, 1, 1], TEAL: RGB = [0.35, 0.85, 1], AMBER: RGB = [1, 0.62, 0.3], ROSE: RGB = [1, 0.55, 0.7], RED: RGB = [1, 0.35, 0.22];

export const FILMS: Record<FilmName, FilmLook> = {
  // the arena's own cameras: clean glass, the finest grain, a camera on a stand
  broadcast: { name: "broadcast", ghosts: 0.25, tints: [WHITE, COOL], halo: 0.25, streaks: 0.8, streakTint: WHITE, reach: 0.12, dirt: 0.1, halation: 0, haloTint: WARM, grain: 0.012, size: 1, vignette: 0.12, drift: 0.06 },
  // an anamorphic lens: long blue lines off every hot source, teal and amber ghosts, fine grain
  anamorphic: { name: "anamorphic", ghosts: 0.4, tints: [TEAL, AMBER], halo: 0.15, streaks: 5, streakTint: [0.3, 0.55, 1], reach: 0.34, dirt: 0.12, halation: 0, haloTint: WARM, grain: 0.014, size: 1.1, vignette: 0.18, drift: 0.1 },
  // sixteen millimetre: coarser, warmer grain, a warm glow round the highlights, a dustier lens, in the hand
  sixteen: { name: "sixteen", ghosts: 0.3, tints: [WARM, AMBER], halo: 0.2, streaks: 0.6, streakTint: WARM, reach: 0.1, dirt: 0.3, halation: 0.12, haloTint: [1, 0.5, 0.3], grain: 0.022, size: 1.8, vignette: 0.28, drift: 0.22 },
  // the documentary: the camera on a shoulder among the band, a little grain and dirt, plain glass
  handheld: { name: "handheld", ghosts: 0.3, tints: [WHITE, WARM], halo: 0.2, streaks: 1, streakTint: WHITE, reach: 0.14, dirt: 0.25, halation: 0.03, haloTint: WARM, grain: 0.016, size: 1.3, vignette: 0.2, drift: 0.26 },
  // metal's: grain you can see, a dirty front element, hard white lines off the sources, a red edge to the highlights
  grit: { name: "grit", ghosts: 0.35, tints: [WHITE, RED], halo: 0.1, streaks: 2.5, streakTint: WHITE, reach: 0.2, dirt: 0.4, halation: 0.06, haloTint: RED, grain: 0.024, size: 1.5, vignette: 0.3, drift: 0.2 },
  // a dream's: a soft rose glow round the highlights, pale ghosts, the finest grain, a slow wander
  glow: { name: "glow", ghosts: 0.45, tints: [ROSE, COOL], halo: 0.35, streaks: 0.8, streakTint: ROSE, reach: 0.12, dirt: 0.12, halation: 0.14, haloTint: ROSE, grain: 0.012, size: 1.2, vignette: 0.2, drift: 0.12 },
  // a music video's: polished glass, warm lines off the hot sources, almost no grain
  gloss: { name: "gloss", ghosts: 0.3, tints: [AMBER, COOL], halo: 0.2, streaks: 3, streakTint: [1, 0.7, 0.4], reach: 0.26, dirt: 0.08, halation: 0.04, haloTint: WARM, grain: 0.01, size: 1, vignette: 0.15, drift: 0.08 },
};
export const FILM_NAMES = Object.keys(FILMS) as FilmName[];

/** The looks each family wears, and how often (a family's shares sum to 1): metal gritty or in the hand; the electric
 *  family anamorphic; a dark folk-rock song on sixteen millimetre or a shoulder; a warm ballad on sixteen or in a glow;
 *  a dream in its glow; hip-hop (the hot family) a music video's gloss; disco and dance (sand) gloss or glow. */
export const FAMILY_FILMS: Record<Family, [FilmName, number][]> = {
  blood: [["grit", 0.5], ["handheld", 0.3], ["broadcast", 0.2]],
  uv: [["anamorphic", 0.5], ["broadcast", 0.3], ["gloss", 0.2]],
  "night-candle": [["sixteen", 0.4], ["handheld", 0.4], ["anamorphic", 0.2]],
  candle: [["sixteen", 0.5], ["glow", 0.3], ["broadcast", 0.2]],
  dream: [["glow", 0.5], ["anamorphic", 0.3], ["sixteen", 0.2]],
  hot: [["gloss", 0.5], ["anamorphic", 0.3], ["broadcast", 0.2]],
  sand: [["gloss", 0.4], ["glow", 0.3], ["anamorphic", 0.3]],
};
/** A rock song in a show band's family (hot: pop-punk shares hip-hop's palette; sand) is shot as a rock show. */
export const ROCK_FILMS: Partial<Record<Family, [FilmName, number][]>> = {
  hot: [["handheld", 0.5], ["broadcast", 0.3], ["grit", 0.2]],
  sand: [["handheld", 0.5], ["broadcast", 0.3], ["anamorphic", 0.2]],
};

/** A number from a seed, 0 to 1, on its own stream (another than the finishes': a song's look does not follow its finish). */
export const draw = (seed: number): number => { let x = (Math.imul((seed | 0) ^ 0x46494c4d, 0x85ebca6b) ^ 0x2f3a91) >>> 0; x ^= x >>> 16; x = Math.imul(x, 0xc2b2ae35) >>> 0; x ^= x >>> 13; x = Math.imul(x, 0x27d4eb2f) >>> 0; x ^= x >>> 16; return (x >>> 0) / 4294967296; };

/** A song's look: one of its family's, by its seed; `rock` takes the family's rock looks where it has them. */
export function filmFor(family: Family, seed: number, rock = false): FilmName {
  const list = (rock && ROCK_FILMS[family]) || FAMILY_FILMS[family];
  let u = draw(seed);
  for (const [name, share] of list) { if (u < share) return name; u -= share; }
  return list[list.length - 1][0];
}

type TaggedMap = { character?: { song_tags?: Record<string, [string, number][]> } } | null | undefined;

/** The look a show draws: none for `0` (the picture as it was), the one named, else the song's by its tags and seed;
 *  a song with no tags the broadcast look. */
export function filmOf(asked: string | null, map: TaggedMap, seed: number, rock = false): FilmLook | null {
  if (asked === "0") return null;
  if (asked && asked in FILMS) return FILMS[asked as FilmName];
  const tags: Record<string, number> = {};
  for (const group of Object.values(map?.character?.song_tags ?? {})) for (const [t, s] of group) tags[t] = s;
  return Object.keys(tags).length ? FILMS[filmFor(familyFor(tags).family, seed, rock)] : FILMS.broadcast;
}

/** How much of a look's drift a shot takes, by its field of view: a long lens is the operator's (all of it), the wide
 *  shot from the house a camera on a stand (about a third). */
export const driftShare = (fov: number): number => Math.min(1, Math.max(0.35, (56 - fov) / 22));

const TAU = Math.PI * 2;
/** The wander's sines: each axis three, slow (the operator's weight shifting, breathing) to a little quicker. */
const WANDER: { yaw: [number, number][]; pitch: [number, number][]; roll: [number, number][] } = {
  yaw: [[0.55, 0.09], [0.3, 0.23], [0.15, 0.61]],
  pitch: [[0.5, 0.07], [0.35, 0.19], [0.15, 0.53]],
  roll: [[0.6, 0.05], [0.4, 0.17]],
};
/** The camera's wander at a shot's time `t` (seconds): yaw, pitch and roll in radians, at most `degrees` on yaw (pitch
 *  four fifths of it, roll a half); the seed sets the sines' phases, so two songs do not wander alike. Smooth (its
 *  fastest sine under 0.7 Hz) and the same for the same time, so an export draws it as the player does. */
export function driftAt(t: number, seed: number, degrees: number): [number, number, number] {
  if (!degrees) return [0, 0, 0];
  const a = (degrees * Math.PI) / 180;
  let k = 0;
  const sum = (sines: [number, number][]) => sines.reduce((s, [amp, hz]) => s + amp * Math.sin(TAU * hz * t + TAU * draw(seed * 31 + ++k)), 0);
  return [sum(WANDER.yaw) * a, sum(WANDER.pitch) * a * 0.8, sum(WANDER.roll) * a * 0.5];
}

/** The grain's frame at a time: a new frame of it 24 times a second (film's), the same for the same time. */
export const grainFrame = (t: number): number => Math.floor(t * 24);

/** The dirt on the front glass, as a picture `w` by `h` (RGBA, 0 to 255; what the glow lights): soft smudges, specks of
 *  dust out of focus, a hair or two; by the seed, so a song's glass is its own. Mostly black: the glass is clean but
 *  for these. */
export function dirtPixels(seed: number, w = 512, h = 288): Uint8Array {
  const v = new Float32Array(w * h);
  let s = (seed ^ 0x9e3779b9) >>> 0;
  const rand = () => { s = (s + 0x6d2b79f5) >>> 0; let x = s; x = Math.imul(x ^ (x >>> 15), x | 1); x ^= x + Math.imul(x ^ (x >>> 7), x | 61); return ((x ^ (x >>> 14)) >>> 0) / 4294967296; };
  const blob = (cx: number, cy: number, r: number, k: number, hard: boolean) => {
    const R = Math.ceil(r * 2.2);
    for (let y = Math.max(0, Math.floor(cy - R)); y <= Math.min(h - 1, Math.ceil(cy + R)); y++)
      for (let x = Math.max(0, Math.floor(cx - R)); x <= Math.min(w - 1, Math.ceil(cx + R)); x++) {
        const d = Math.hypot(x - cx, y - cy) / r;
        // a speck out of focus is a disc with a soft edge; a smudge a broad fall-off
        const f = hard ? Math.max(0, Math.min(1, (1.25 - d) * 3)) : Math.exp(-d * d * 1.6);
        v[y * w + x] += k * f;
      }
  };
  for (let i = 0; i < 12; i++) blob(rand() * w, rand() * h, 14 + rand() * 46, 0.12 + rand() * 0.3, false);
  for (let i = 0; i < 150; i++) blob(rand() * w, rand() * h, 0.7 + rand() * 1.8, 0.25 + rand() * 0.6, true);
  // a hair: a bent line, a pixel across
  for (let i = 0; i < 2; i++) {
    const x0 = rand() * w, y0 = rand() * h, x1 = x0 + (rand() - 0.5) * 140, y1 = y0 + (rand() - 0.5) * 90, cx = (x0 + x1) / 2 + (rand() - 0.5) * 60, cy = (y0 + y1) / 2 + (rand() - 0.5) * 60;
    for (let j = 0; j <= 200; j++) {
      const u = j / 200, x = (1 - u) * (1 - u) * x0 + 2 * u * (1 - u) * cx + u * u * x1, y = (1 - u) * (1 - u) * y0 + 2 * u * (1 - u) * cy + u * u * y1;
      blob(x, y, 0.6, 0.06, true);
    }
  }
  const out = new Uint8Array(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    const g = Math.round(Math.min(1, v[i]) * 255);
    out[i * 4] = g; out[i * 4 + 1] = g; out[i * 4 + 2] = g; out[i * 4 + 3] = 255;
  }
  return out;
}
