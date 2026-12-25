// Finishes by the kind of music (the owner's list, 2026-11-20: "finishes and fixing spikes and stuff"). Every band, in
// every kind of song, played the one cherry-red kit and the one cherry sunburst guitar in the one set of T-shirts:
// what a metal band, a folk singer and a disco act were all handed.
//
// A finish is what the band's things are finished in: the kit's lacquer, the guitar's face, the bass's body, each
// player's shirt and the band's trousers; and, since 2026-11-20 (the owner, of what was left: "everything in both
// lists sounds good"), the rest of the gear: the amps' covering, cloth, piping and panel, a keyboard's case and a
// grand's, the kit's rug, the DJ booth's body. A song gets one by its family (the planner's read of the tagger's tags, the
// one its palette starts from: planner/src/library/palette.ts familyFor) and its seed, which picks among the two or
// three finishes a family wears, so two metal songs are not always in the same black. `cherry` is the look every show
// had: `?finish=cherry` (or `0`) draws any song as it was, `?finish=<name>` any song in that finish.
//
// The colours here are what the painters paint with (src/prop-textures.ts, 0 to 255) and the wardrobe's shirts
// (sRGB hex, as band-rig.ts CLOTHES); how each finish looks is judged by eye, from captures.
import { familyFor, type Family } from "../../planner/src/library/palette.ts";
import type { Role } from "./stage";

type RGB = [number, number, number];
export type FinishName = "cherry" | "black" | "natural" | "white" | "sparkle" | "blue";

export interface Finish {
  name: FinishName;
  /** the kit's shells: the lacquer, the grain's dark and light streaks, the wood's figure across it, the shade toward
   *  the hoops; `sparkle`: flecks in it, 0 to 1 (a glitter wrap) */
  wrap: { base: RGB; dark: RGB; light: RGB; figure: RGB; edge: RGB; sparkle?: number };
  /** a guitar's face: four colours from its middle to its rim, the body's edge, the grain's streaks, the dark line
   *  round the outline */
  burst: { stops: [RGB, RGB, RGB, RGB]; rim: RGB; grain: RGB; line: RGB };
  /** the bass's body (its colour under white light, linear) */
  bass: RGB;
  /** each player's shirt (sRGB), and the band's trousers' tones (null: the wardrobe's own jeans) */
  shirts: Record<Role, number>; jeans: number[] | null;
  /** an amp: its covering (its colour under white light, linear; how rough), its cloth (the ground and the two
   *  threads of its weave, 0 to 255), its piping (linear), its control panel (the ground, and its lines and marks);
   *  `flat`: a picture's colour where it is drawn without it (linear) */
  amp: { cover: RGB; rough: number; cloth: { ground: RGB; over: RGB; under: RGB; flat: RGB }; piping: RGB; panel: { ground: RGB; line: RGB; flat: RGB } };
  /** a keyboard's case, and a grand's with its lid, legs and bench (linear; how rough) */
  keys: { body: RGB; rough: number }; grand: { body: RGB; rough: number };
  /** the kit's rug (0 to 255): its field, its border's three bands from the edge in and the pale line between them,
   *  the border's diamonds (the big, the small in it), the field's motifs (likewise), the medallion's six from the
   *  outside in */
  rug: { field: RGB; bands: [RGB, RGB, RGB]; line: RGB; gems: [RGB, RGB]; motifs: [RGB, RGB]; medallion: [RGB, RGB, RGB, RGB, RGB, RGB]; flat: RGB };
  /** the DJ booth's body (linear) */
  booth: RGB;
}

/** The shirts every show wore (band-rig.ts CLOTHES's first column). */
const AS_BUILT: Record<Role, number> = { vocals: 0xd8d4cc, guitar: 0x1c1c22, bass: 0x5a1a1e, keys: 0x2a3a52, piano: 0x14141a, synth: 0x3a2a52, drums: 0x22232a, dj: 0x202024 };

export const FINISHES: Record<FinishName, Finish> = {
  // as built: a deep red lacquer, a cherry sunburst, a black bass
  cherry: {
    name: "cherry",
    wrap: { base: [150, 34, 40], dark: [40, 4, 8], light: [235, 120, 110], figure: [20, 0, 4], edge: [10, 0, 2] },
    burst: { stops: [[216, 132, 44], [196, 84, 30], [150, 28, 22], [80, 12, 12]], rim: [24, 7, 6], grain: [60, 14, 6], line: [22, 6, 6] },
    bass: [0.012, 0.012, 0.014], shirts: AS_BUILT, jeans: null,
    // (the gear as every show had it: black amps with grey cloth and cream piping, a black keyboard and a black
    // grand, the red rug with its navy borders, a black booth)
    amp: { cover: [0.016, 0.016, 0.018], rough: 0.55, cloth: { ground: [24, 24, 26], over: [150, 150, 156], under: [70, 70, 76], flat: [0.03, 0.03, 0.032] }, piping: [0.6, 0.58, 0.52], panel: { ground: [20, 20, 22], line: [198, 170, 112], flat: [0.03, 0.03, 0.032] } },
    keys: { body: [0.012, 0.012, 0.014], rough: 0.24 }, grand: { body: [0.012, 0.012, 0.014], rough: 0.24 },
    rug: { field: [74, 18, 22], bands: [[20, 22, 44], [28, 30, 58], [96, 28, 30]], line: [176, 160, 128], gems: [[150, 54, 44], [190, 172, 136]], motifs: [[34, 32, 60], [170, 130, 84]], medallion: [[24, 26, 52], [170, 152, 120], [110, 30, 32], [24, 26, 52], [176, 136, 88], [92, 22, 26]], flat: [0.07, 0.012, 0.014] },
    booth: [0.016, 0.016, 0.018],
  },
  // a band in black: a piano-black kit, black guitars, black and charcoal shirts, black jeans
  black: {
    name: "black",
    wrap: { base: [17, 17, 19], dark: [0, 0, 0], light: [84, 84, 94], figure: [0, 0, 0], edge: [0, 0, 0] },
    burst: { stops: [[40, 40, 45], [28, 28, 32], [18, 18, 21], [9, 9, 11]], rim: [5, 5, 6], grain: [0, 0, 0], line: [3, 3, 4] },
    bass: [0.012, 0.012, 0.014],
    shirts: { vocals: 0x1b1b20, guitar: 0x101013, bass: 0x341418, keys: 0x1c1c24, piano: 0x121215, synth: 0x241a2e, drums: 0x17171b, dj: 0x101013 },
    jeans: [0x121316, 0x1a1c20, 0x0e0e11],
    // all black: black cloth and black piping on the amps, a charcoal rug with dark red in it
    amp: { cover: [0.014, 0.014, 0.016], rough: 0.55, cloth: { ground: [9, 9, 10], over: [64, 64, 70], under: [26, 26, 30], flat: [0.012, 0.012, 0.014] }, piping: [0.04, 0.04, 0.045], panel: { ground: [12, 12, 13], line: [150, 150, 158], flat: [0.02, 0.02, 0.022] } },
    keys: { body: [0.012, 0.012, 0.014], rough: 0.24 }, grand: { body: [0.012, 0.012, 0.014], rough: 0.24 },
    rug: { field: [26, 26, 30], bands: [[8, 8, 10], [14, 14, 18], [60, 14, 18]], line: [112, 112, 120], gems: [[92, 22, 26], [140, 140, 148]], motifs: [[10, 10, 13], [96, 96, 104]], medallion: [[8, 8, 10], [120, 120, 128], [70, 16, 20], [8, 8, 10], [132, 132, 140], [34, 10, 12]], flat: [0.012, 0.012, 0.014] },
    booth: [0.012, 0.012, 0.014],
  },
  // wood left as wood: a maple kit, a tobacco sunburst, a natural bass, the colours of earth
  natural: {
    name: "natural",
    wrap: { base: [190, 144, 86], dark: [112, 72, 30], light: [238, 204, 152], figure: [92, 58, 22], edge: [72, 42, 14] },
    burst: { stops: [[224, 164, 74], [192, 122, 48], [122, 68, 26], [54, 28, 11]], rim: [20, 10, 5], grain: [72, 38, 11], line: [18, 9, 4] },
    bass: [0.36, 0.2, 0.08],
    shirts: { vocals: 0xd9cdb8, guitar: 0x5a6a48, bass: 0x8a4a2a, keys: 0x3a4a5a, piano: 0x2a2622, synth: 0x6a5a3a, drums: 0x4a3a2a, dj: 0x2a2a2a },
    jeans: null,
    // tweed amps with wheat cloth and a chrome panel, a wooden keyboard and a walnut grand, a rug in earth and olive
    amp: { cover: [0.4, 0.28, 0.12], rough: 0.8, cloth: { ground: [70, 46, 24], over: [196, 164, 112], under: [118, 86, 48], flat: [0.2, 0.13, 0.06] }, piping: [0.16, 0.085, 0.035], panel: { ground: [150, 148, 140], line: [36, 34, 32], flat: [0.3, 0.29, 0.26] } },
    keys: { body: [0.19, 0.1, 0.045], rough: 0.45 }, grand: { body: [0.15, 0.07, 0.03], rough: 0.28 },
    rug: { field: [104, 62, 34], bands: [[40, 46, 34], [56, 40, 26], [128, 70, 34]], line: [204, 186, 150], gems: [[156, 88, 42], [212, 194, 156]], motifs: [[50, 56, 40], [190, 150, 96]], medallion: [[40, 46, 34], [204, 186, 150], [136, 74, 36], [40, 46, 34], [196, 156, 100], [88, 50, 28]], flat: [0.13, 0.05, 0.016] },
    booth: [0.19, 0.1, 0.045],
  },
  // white: a white pearl kit, ivory guitars, pale shirts, light denim
  white: {
    name: "white",
    wrap: { base: [226, 222, 212], dark: [152, 148, 140], light: [255, 255, 250], figure: [150, 146, 138], edge: [124, 120, 112] },
    burst: { stops: [[238, 232, 216], [234, 228, 210], [226, 218, 198], [204, 194, 172]], rim: [152, 142, 122], grain: [176, 166, 146], line: [142, 132, 114] },
    bass: [0.6, 0.57, 0.5],
    shirts: { vocals: 0xf0ece4, guitar: 0xb8c8dc, bass: 0xd8c0d0, keys: 0xe0d8c0, piano: 0xf0ece4, synth: 0xc0d8d0, drums: 0xd0d0d8, dj: 0xe8e8e8 },
    jeans: [0x8a98b0, 0xb0b4bc, 0x6a7890],
    // cream amps with wheat cloth and gold piping, a white keyboard and a white grand, a pale rug in dusty blue and rose
    amp: { cover: [0.55, 0.53, 0.47], rough: 0.6, cloth: { ground: [124, 114, 96], over: [222, 212, 190], under: [160, 150, 130], flat: [0.3, 0.27, 0.21] }, piping: [0.5, 0.38, 0.16], panel: { ground: [20, 20, 22], line: [198, 170, 112], flat: [0.03, 0.03, 0.032] } },
    keys: { body: [0.6, 0.58, 0.54], rough: 0.3 }, grand: { body: [0.62, 0.6, 0.56], rough: 0.2 },
    rug: { field: [198, 188, 168], bands: [[104, 116, 142], [128, 138, 160], [172, 138, 128]], line: [240, 232, 214], gems: [[168, 124, 114], [244, 238, 224]], motifs: [[132, 142, 164], [188, 160, 118]], medallion: [[104, 116, 142], [240, 232, 214], [172, 132, 122], [104, 116, 142], [196, 168, 124], [214, 204, 186]], flat: [0.56, 0.5, 0.39] },
    booth: [0.55, 0.53, 0.5],
  },
  // a show band: a silver glitter kit, a seafoam guitar, a pink bass, bold shirts
  sparkle: {
    name: "sparkle",
    wrap: { base: [150, 152, 162], dark: [70, 72, 82], light: [250, 250, 255], figure: [96, 96, 106], edge: [42, 42, 50], sparkle: 1 },
    burst: { stops: [[152, 216, 198], [112, 192, 178], [62, 142, 136], [26, 72, 72]], rim: [10, 30, 30], grain: [32, 82, 78], line: [8, 26, 26] },
    bass: [0.5, 0.05, 0.2],
    shirts: { vocals: 0xe83a8a, guitar: 0x22c0b0, bass: 0xf0b020, keys: 0x7a3ad8, piano: 0xf0f0f0, synth: 0x2a7af0, drums: 0x101014, dj: 0x101014 },
    jeans: null,
    // seafoam amps with silver cloth (the guitar's colour), a red keyboard, a white grand, a rug in purple, teal and pink
    amp: { cover: [0.2, 0.42, 0.36], rough: 0.5, cloth: { ground: [96, 98, 104], over: [236, 238, 244], under: [156, 158, 166], flat: [0.25, 0.26, 0.28] }, piping: [0.62, 0.62, 0.65], panel: { ground: [20, 20, 22], line: [224, 224, 230], flat: [0.03, 0.03, 0.032] } },
    keys: { body: [0.42, 0.025, 0.035], rough: 0.3 }, grand: { body: [0.62, 0.6, 0.56], rough: 0.2 },
    rug: { field: [66, 28, 92], bands: [[16, 54, 64], [40, 18, 60], [150, 40, 104]], line: [226, 204, 150], gems: [[214, 72, 146], [236, 216, 164]], motifs: [[22, 70, 80], [226, 184, 92]], medallion: [[16, 54, 64], [226, 204, 150], [176, 48, 120], [16, 54, 64], [226, 184, 92], [84, 34, 112]], flat: [0.055, 0.012, 0.11] },
    booth: [0.55, 0.53, 0.5],
  },
  // blue: a deep blue lacquer, a blue burst, the shirts as built
  blue: {
    name: "blue",
    wrap: { base: [28, 54, 130], dark: [4, 10, 42], light: [122, 152, 236], figure: [2, 6, 26], edge: [2, 4, 18] },
    burst: { stops: [[72, 132, 222], [42, 92, 192], [20, 52, 132], [8, 18, 62]], rim: [4, 8, 24], grain: [8, 20, 72], line: [4, 8, 22] },
    bass: [0.012, 0.012, 0.014], shirts: AS_BUILT, jeans: null,
    // navy amps with silver-blue cloth, a rug the other way round from the one every show had: a blue field, red borders
    amp: { cover: [0.02, 0.035, 0.11], rough: 0.55, cloth: { ground: [38, 44, 58], over: [172, 180, 198], under: [92, 100, 120], flat: [0.05, 0.06, 0.09] }, piping: [0.6, 0.6, 0.63], panel: { ground: [20, 20, 22], line: [204, 204, 210], flat: [0.03, 0.03, 0.032] } },
    keys: { body: [0.012, 0.012, 0.014], rough: 0.24 }, grand: { body: [0.012, 0.012, 0.014], rough: 0.24 },
    rug: { field: [22, 30, 74], bands: [[92, 22, 26], [112, 30, 32], [16, 20, 50]], line: [176, 160, 128], gems: [[40, 56, 120], [190, 172, 136]], motifs: [[110, 30, 34], [170, 130, 84]], medallion: [[92, 22, 26], [170, 152, 120], [30, 42, 96], [92, 22, 26], [176, 136, 88], [16, 22, 56]], flat: [0.008, 0.013, 0.07] },
    booth: [0.02, 0.035, 0.11],
  },
};
export const FINISH_NAMES = Object.keys(FINISHES) as FinishName[];

/** The finishes each family wears, and how often (a family's shares sum to 1): metal in black; the electric family
 *  black or blue; a dark folk-rock song wood, cherry or blue; a warm ballad wood or white; a dream white or blue; the
 *  hot family (hip-hop) and the sand (disco, dance) a show band's glitter. */
export const FAMILY_FINISHES: Record<Family, [FinishName, number][]> = {
  blood: [["black", 0.8], ["cherry", 0.2]],
  uv: [["black", 0.5], ["blue", 0.5]],
  "night-candle": [["natural", 0.4], ["cherry", 0.3], ["blue", 0.3]],
  candle: [["natural", 0.7], ["white", 0.3]],
  dream: [["white", 0.6], ["blue", 0.4]],
  hot: [["sparkle", 0.6], ["white", 0.2], ["black", 0.2]],
  sand: [["sparkle", 0.7], ["natural", 0.3]],
};

/** A rock song in a family whose finishes are a show band's wears these instead. The hot family is hip-hop's and
 *  pop-punk's alike (its palette is right for both), and the first table put Bring Me to Life, Move Along and
 *  Teenagers behind a silver glitter kit in pink and teal shirts. A song is a rock song here where the tagger's rock
 *  genres reach `ROCK` (the planner's own line, reading/energy.ts ROCK_TAG, is 0.4 with force beside it; this one
 *  is the tags alone, a little lower: of the owner's library it takes those three in and leaves Too Close, Extreme
 *  Ways and the hip-hop and dance songs out). */
export const ROCK = 0.36;
export const ROCK_FINISHES: Partial<Record<Family, [FinishName, number][]>> = {
  hot: [["black", 0.4], ["cherry", 0.3], ["blue", 0.3]],
  sand: [["cherry", 0.4], ["blue", 0.3], ["natural", 0.3]],
};

/** A number from a seed, 0 to 1 (its own stream: the finish does not move when another draw is added elsewhere). */
const draw = (seed: number): number => { let x = (Math.imul(seed | 0, 0x9e3779b1) ^ 0x51f15e) >>> 0; x ^= x >>> 15; x = Math.imul(x, 0x2c1b3c6d) >>> 0; x ^= x >>> 12; return (x >>> 0) / 4294967296; };

/** A song's finish: one of its family's, by its seed; `rock`: a rock song (rockOf at ROCK or more), which takes its
 *  family's rock finishes where the family has them. */
export function finishFor(family: Family, seed: number, rock = false): FinishName {
  const list = (rock && ROCK_FINISHES[family]) || FAMILY_FINISHES[family];
  let u = draw(seed);
  for (const [name, share] of list) { if (u < share) return name; u -= share; }
  return list[list.length - 1][0];
}

/** A song's family as the planner reads its tags (the map's `character.song_tags`); null for a map without tags. */
export function familyOf(map: { character?: { song_tags?: Record<string, [string, number][]> } } | null | undefined): Family | null {
  const tags: Record<string, number> = {};
  for (const group of Object.values(map?.character?.song_tags ?? {})) for (const [t, s] of group) tags[t] = s;
  return Object.keys(tags).length ? familyFor(tags).family : null;
}

/** How much of a rock song the tagger hears in a map: the most of its rock genres (as the planner's energy reading). */
export function rockOf(map: Parameters<typeof familyOf>[0]): number {
  const genre = map?.character?.song_tags?.genre ?? [];
  return Math.max(0, ...["alternative rock", "heavy metal", "thrash metal"].map((n) => genre.find((t) => t[0].startsWith(n))?.[1] ?? 0));
}

/** The finish a show draws: the one asked for on the address (`cherry` or `0`: as built; a name: that one), else the
 *  song's own by its tags and seed; as built for a song with no tags. */
export function finishOf(asked: string | null, map: Parameters<typeof familyOf>[0], seed: number): Finish {
  if (asked === "0") return FINISHES.cherry;
  if (asked && asked in FINISHES) return FINISHES[asked as FinishName];
  const family = familyOf(map);
  return family ? FINISHES[finishFor(family, seed, rockOf(map) >= ROCK)] : FINISHES.cherry;
}
